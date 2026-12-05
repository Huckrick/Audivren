//! Project-scoped authoring transport. The renderer owns the live draft.
mod discovery;

use super::{bytes, leaf, lock, sha256, uuid, Outcome, StudioHost};
use discovery::Discovery;
use http_body_util::{BodyExt, Full, Limited};
use hyper::{
    body::{Bytes, Incoming},
    header,
    server::conn::http1,
    service::service_fn,
    Method, Request, Response, StatusCode,
};
use hyper_util::rt::{TokioIo, TokioTimer};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::{BTreeMap, VecDeque},
    convert::Infallible,
    fs,
    net::TcpListener,
    path::PathBuf,
    sync::{mpsc, Arc, Mutex, OnceLock},
    time::{Duration, Instant},
};
use tokio::sync::{watch, Notify, OwnedSemaphorePermit, Semaphore};

const JSON_LIMIT: usize = 1024 * 1024;
const MEDIA_LIMIT: usize = 64 * 1024 * 1024;
const MAX_UPLOADS: usize = 4;
const MAX_REQUESTS: usize = 32;
const MAX_OPERATIONS: usize = 1024;
const MAX_EVENTS: usize = 256;
const UPLOAD_TTL: Duration = Duration::from_secs(600);
const PORTS: [u16; 3] = [53871, 53873, 53879];
const MAX_CLIENTS: usize = 64;
const MAX_GRANTS: usize = 16;
const AAPI_SCHEMA: &str = include_str!("../../../docs/public/AAPI.schema.json");
static REQUEST_SCHEMA: OnceLock<Result<jsonschema::Validator, String>> = OnceLock::new();

fn valid_request(value: &Value) -> bool {
    REQUEST_SCHEMA
        .get_or_init(|| {
            let schema = serde_json::from_str::<Value>(AAPI_SCHEMA).map_err(|e| e.to_string())?;
            jsonschema::draft7::new(&schema).map_err(|e| e.to_string())
        })
        .as_ref()
        .is_ok_and(|schema| schema.is_valid(value))
}
const WAIT: Duration = Duration::from_secs(20);
const METHODS: &[&str] = &[
    "api.discover",
    "project.get",
    "object.list",
    "object.get",
    "edit.apply",
    "project.validate",
    "project.save",
    "build.start",
    "build.status",
    "build.cancel",
    "events.poll",
];
const WRITE_METHODS: &[&str] = &["edit.apply", "project.save", "build.start", "build.cancel"];

#[derive(Debug, Deserialize)]
#[serde(tag = "command", rename_all = "snake_case", deny_unknown_fields)]
pub enum Control {
    Status,
    Start {
        project_id: String,
        preferred_port: Option<u16>,
        local_writes: bool,
    },
    Stop,
    Issue {
        label: String,
        write: bool,
    },
    Revoke {
        grant_id: String,
    },
    Next {
        session_id: String,
    },
    UploadInfo {
        session_id: String,
        id: String,
        upload_id: String,
    },
    Claim {
        session_id: String,
        id: String,
        upload_ids: Vec<String>,
    },
    Finish {
        session_id: String,
        id: String,
        reply: Reply,
    },
    Event {
        session_id: String,
        topic: String,
        data: Value,
    },
    Build {
        session_id: String,
        id: String,
        saved_revision: u64,
        codec: String,
        bitrate_kbps: u16,
    },
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum Reply {
    Ok { value: Value },
    Error { code: String, data: Option<Value> },
}
impl Reply {
    fn error(code: impl Into<String>) -> Self {
        Self::Error {
            code: code.into(),
            data: None,
        }
    }
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Dispatch {
    id: String,
    method: String,
    params: Value,
}

struct Grant {
    fingerprint: String,
    label: String,
    write: bool,
}

#[derive(Clone, Serialize)]
struct GrantReceipt {
    id: String,
    token: String,
    write: bool,
}

struct Registration {
    label: String,
    requested_write: bool,
    receipt: GrantReceipt,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct RegisterRequest {
    session_id: String,
    client_id: String,
    label: String,
    #[serde(default)]
    write: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ReadSource {
    asset_id: String,
    expected_source_hash: String,
}

struct SourceBytes {
    data: Vec<u8>,
    _slot: OwnedSemaphorePermit,
}

impl AsRef<[u8]> for SourceBytes {
    fn as_ref(&self) -> &[u8] {
        &self.data
    }
}

struct Upload {
    grant: String,
    temp: PathBuf,
    expires: Instant,
    asset: Value,
}
impl Drop for Upload {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.temp);
    }
}

struct Pending {
    grant: String,
    expires: Instant,
    claimed: bool,
    reply: watch::Sender<Option<Reply>>,
}

struct Operation {
    grant: String,
    key: String,
    method: String,
    fingerprint: String,
    reply: watch::Receiver<Option<Reply>>,
}

#[derive(Default)]
struct State {
    closed: bool,
    grants: BTreeMap<String, Grant>,
    registrations: BTreeMap<String, Registration>,
    pending: BTreeMap<String, Pending>,
    queue: VecDeque<Dispatch>,
    operations: VecDeque<Operation>,
    uploads: BTreeMap<String, Upload>,
    sequence: u64,
    events: VecDeque<Value>,
}

struct Live {
    id: String,
    project_id: String,
    root: PathBuf,
    address: String,
    preferred_port: Option<u16>,
    local_writes: bool,
    discovery: Discovery,
    host: Arc<StudioHost>,
    state: Mutex<State>,
    changed: Notify,
    shutdown: watch::Sender<bool>,
    stopped: Mutex<mpsc::Receiver<()>>,
    media_slot: Arc<Semaphore>,
}

pub struct Aapi {
    host: Arc<StudioHost>,
    registry: PathBuf,
    live: Mutex<Option<Arc<Live>>>,
    configuration: Mutex<()>,
}

impl Aapi {
    pub fn new(host: Arc<StudioHost>, registry: PathBuf) -> Self {
        Self {
            host,
            registry,
            live: Mutex::new(None),
            configuration: Mutex::new(()),
        }
    }

    pub fn stop(&self) -> Outcome<()> {
        let _configuration = lock(&self.configuration)?;
        self.stop_listener()
    }

    fn stop_listener(&self) -> Outcome<()> {
        if let Some(live) = lock(&self.live)?.take() {
            let mut state = lock(&live.state)?;
            state.closed = true;
            state.grants.clear();
            state.registrations.clear();
            live.discovery.remove();
            for (_, pending) in std::mem::take(&mut state.pending) {
                pending
                    .reply
                    .send_replace(Some(Reply::error("SESSION_REVOKED")));
            }
            state.queue.clear();
            state.uploads.clear();
            live.shutdown.send_replace(true);
            live.changed.notify_waiters();
            drop(state);
            let _ = lock(&live.stopped)?.recv_timeout(Duration::from_millis(350));
        }
        Ok(())
    }

    fn session(&self, id: &str) -> Outcome<Arc<Live>> {
        lock(&self.live)?
            .as_ref()
            .filter(|live| live.id == id)
            .cloned()
            .ok_or_else(|| "SESSION_REVOKED".into())
    }

    fn status(&self) -> Outcome<Value> {
        let live = lock(&self.live)?.clone();
        let Some(live) = live else {
            return Ok(json!({"enabled": false}));
        };
        let state = lock(&live.state)?;
        let requests: Vec<_> = state
            .registrations
            .values()
            .map(|client| {
                json!({"id":client.receipt.id,"label":client.label,"write":client.receipt.write,
                "revoked":!state.grants.contains_key(&client.receipt.id)})
            })
            .collect();
        let grants: Vec<_> = state
            .grants
            .iter()
            .filter(|(id, _)| {
                !state
                    .registrations
                    .values()
                    .any(|client| &client.receipt.id == *id)
            })
            .map(|(id, grant)| json!({"id":id,"label":grant.label,"write":grant.write}))
            .collect();
        Ok(
            json!({"enabled":true,"sessionId":live.id,"endpoint":format!("http://{}/aapi/v1", live.address),"grants":grants,"requests":requests}),
        )
    }

    fn start(
        &self,
        project_id: String,
        preferred_port: Option<u16>,
        local_writes: bool,
    ) -> Outcome<Value> {
        let _configuration = lock(&self.configuration)?;
        if preferred_port.is_some_and(|port| !PORTS.contains(&port)) {
            return Err("AAPI_INVALID_PORT".into());
        }
        let root = self.host.aapi_root(&project_id)?;
        let unchanged = lock(&self.live)?.as_ref().is_some_and(|live| {
            live.project_id == project_id
                && live.root == root
                && live.preferred_port == preferred_port
                && live.local_writes == local_writes
        });
        if unchanged {
            return self.status();
        }
        self.stop_listener()?;
        let listener = preferred_port
            .into_iter()
            .chain(
                PORTS
                    .into_iter()
                    .filter(|port| Some(*port) != preferred_port),
            )
            .chain([0])
            .find_map(|port| TcpListener::bind(("127.0.0.1", port)).ok())
            .ok_or("AAPI_BIND_FAILED")?;
        listener
            .set_nonblocking(true)
            .map_err(|_| "AAPI_BIND_FAILED")?;
        let address = listener
            .local_addr()
            .map_err(|_| "AAPI_BIND_FAILED")?
            .to_string();
        let (shutdown, rx) = watch::channel(false);
        let (finished, stopped) = mpsc::sync_channel(1);
        let runtime = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .map_err(|_| "AAPI_BIND_FAILED")?;
        let id = uuid()?;
        let discovery = Discovery::publish(&self.registry, &id, &address)?;
        let live = Arc::new(Live {
            id,
            project_id,
            root,
            address,
            preferred_port,
            local_writes,
            discovery,
            host: self.host.clone(),
            state: Mutex::default(),
            shutdown,
            stopped: Mutex::new(stopped),
            changed: Notify::new(),
            media_slot: Arc::new(Semaphore::new(1)),
        });
        let server = live.clone();
        std::thread::Builder::new()
            .name("audivren-aapi".into())
            .spawn(move || {
                runtime.block_on(server.serve(listener, rx));
                let _ = finished.send(());
            })
            .map_err(|_| "AAPI_BIND_FAILED")?;
        *lock(&self.live)? = Some(live);
        self.status()
    }

    pub async fn control(&self, control: Control) -> Outcome<Value> {
        match control {
            Control::Status => self.status(),
            Control::Start {
                project_id,
                preferred_port,
                local_writes,
            } => self.start(project_id, preferred_port, local_writes),
            Control::Stop => {
                self.stop()?;
                self.status()
            }
            Control::Issue { label, write } => {
                let live = lock(&self.live)?.clone().ok_or("AAPI_DISABLED")?;
                let mut state = lock(&live.state)?;
                Ok(json!(state.issue(&label, write)?))
            }
            Control::Revoke { grant_id } => {
                let live = lock(&self.live)?.clone().ok_or("AAPI_DISABLED")?;
                {
                    let mut state = lock(&live.state)?;
                    state.grants.remove(&grant_id);
                    if let Some(client) = state
                        .registrations
                        .values_mut()
                        .find(|client| client.receipt.id == grant_id)
                    {
                        client.receipt.token.clear();
                    }
                    state.uploads.retain(|_, upload| upload.grant != grant_id);
                    state.operations.retain(|op| op.grant != grant_id);
                    state.pending.retain(|_, pending| {
                        if pending.grant == grant_id && !pending.claimed {
                            pending
                                .reply
                                .send_replace(Some(Reply::error("SESSION_REVOKED")));
                            false
                        } else {
                            true
                        }
                    });
                }
                live.changed.notify_waiters();
                self.status()
            }
            Control::Next { session_id } => {
                let live = self.session(&session_id)?;
                let deadline = tokio::time::Instant::now() + WAIT;
                loop {
                    let notified = live.changed.notified();
                    {
                        let mut state = lock(&live.state)?;
                        if state.closed {
                            return Err("SESSION_REVOKED".into());
                        }
                        state.expire();
                        if let Some(request) = state.queue.pop_front() {
                            return Ok(json!(request));
                        }
                    }
                    if tokio::time::timeout_at(deadline, notified).await.is_err() {
                        return Ok(Value::Null);
                    }
                }
            }
            Control::UploadInfo {
                session_id,
                id,
                upload_id,
            } => {
                let live = self.session(&session_id)?;
                let state = lock(&live.state)?;
                let pending = state.pending.get(&id).ok_or("REQUEST_EXPIRED")?;
                let upload = state
                    .uploads
                    .get(&upload_id)
                    .filter(|u| u.grant == pending.grant)
                    .ok_or("UPLOAD_NOT_FOUND")?;
                Ok(upload.asset.clone())
            }
            Control::Claim {
                session_id,
                id,
                upload_ids,
            } => {
                let live = self.session(&session_id)?;
                let uploads = {
                    let mut state = lock(&live.state)?;
                    let pending = state.pending.get(&id).ok_or("REQUEST_EXPIRED")?;
                    if pending.expires <= Instant::now()
                        || pending.claimed
                        || !state.grants.contains_key(&pending.grant)
                    {
                        return Err("REQUEST_EXPIRED".into());
                    }
                    let mut uploads = Vec::new();
                    for upload_id in &upload_ids {
                        let upload = state
                            .uploads
                            .get(upload_id)
                            .filter(|u| u.grant == pending.grant)
                            .ok_or("UPLOAD_NOT_FOUND")?;
                        uploads.push((upload.temp.clone(), upload.asset.clone()));
                    }
                    state.pending.get_mut(&id).ok_or("REQUEST_EXPIRED")?.claimed = true;
                    uploads
                };
                if !uploads.is_empty() {
                    let root = live.root.clone();
                    tokio::task::spawn_blocking(move || {
                        for (path, asset) in uploads {
                            let data = audivren_media::read_bounded(&path, MEDIA_LIMIT as u64)?;
                            super::store_source(&root, &asset, &data)?;
                        }
                        Ok::<_, String>(())
                    })
                    .await
                    .map_err(|_| "HOST_TASK_FAILED")??;
                    let mut state = lock(&live.state)?;
                    for upload_id in upload_ids {
                        state.uploads.remove(&upload_id);
                    }
                }
                Ok(Value::Null)
            }
            Control::Finish {
                session_id,
                id,
                reply,
            } => {
                let live = self.session(&session_id)?;
                if let Some(pending) = lock(&live.state)?.pending.remove(&id) {
                    pending.reply.send_replace(Some(reply));
                }
                Ok(Value::Null)
            }
            Control::Event {
                session_id,
                topic,
                data,
            } => {
                let live = self.session(&session_id)?;
                if topic == "project.changed" {
                    live.event(&topic, data)?;
                }
                Ok(Value::Null)
            }
            Control::Build {
                session_id,
                id,
                saved_revision,
                codec,
                bitrate_kbps,
            } => {
                let live = self.session(&session_id)?;
                live.check_claim(&id)?;
                let host = live.host.clone();
                let project_id = live.project_id.clone();
                let report = live.clone();
                tokio::task::spawn_blocking(move || {
                    host.start_aapi_build(
                        &project_id,
                        saved_revision,
                        codec,
                        bitrate_kbps,
                        Arc::new(move |topic, data| {
                            let _ = report.event(topic, data);
                        }),
                    )
                })
                .await
                .map_err(|_| "HOST_TASK_FAILED")?
            }
        }
    }
}

impl Drop for Aapi {
    fn drop(&mut self) {
        let _ = self.stop();
    }
}

fn random_token() -> Outcome<String> {
    let mut secret = [0u8; 32];
    getrandom::fill(&mut secret).map_err(|_| "ENTROPY_FAILED")?;
    Ok(secret.iter().map(|byte| format!("{byte:02x}")).collect())
}

fn is_token(text: &str, length: usize) -> bool {
    text.len() == length
        && text
            .bytes()
            .all(|byte| byte.is_ascii_hexdigit() && !byte.is_ascii_uppercase())
}

impl State {
    fn issue(&mut self, label: &str, write: bool) -> Outcome<GrantReceipt> {
        if self.closed {
            return Err("SESSION_REVOKED".into());
        }
        let label = label.trim();
        if label.is_empty() || label.len() > 64 || label.chars().any(char::is_control) {
            return Err("AAPI_INVALID_LABEL".into());
        }
        if self.grants.len() >= MAX_GRANTS {
            return Err("AAPI_GRANT_LIMIT".into());
        }
        let token = random_token()?;
        let id = uuid()?;
        self.grants.insert(
            id.clone(),
            Grant {
                fingerprint: sha256(token.as_bytes()),
                label: label.into(),
                write,
            },
        );
        Ok(GrantReceipt { id, token, write })
    }

    fn register(&mut self, request: RegisterRequest, local_writes: bool) -> Outcome<GrantReceipt> {
        if self.closed {
            return Err("SESSION_REVOKED".into());
        }
        if !is_token(&request.client_id, 32) {
            return Err("INVALID_PARAMS".into());
        }
        let label = request.label.trim();
        if let Some(client) = self.registrations.get(&request.client_id) {
            if client.receipt.token.is_empty() {
                return Err("AAPI_ACCESS_REVOKED".into());
            }
            if client.label != label || client.requested_write != request.write {
                return Err("AAPI_CLIENT_ID_REUSED".into());
            }
            return Ok(client.receipt.clone());
        }
        if self.registrations.len() >= MAX_CLIENTS {
            return Err("AAPI_GRANT_LIMIT".into());
        }
        let receipt = self.issue(label, request.write && local_writes)?;
        self.registrations.insert(
            request.client_id,
            Registration {
                label: label.into(),
                requested_write: request.write,
                receipt: receipt.clone(),
            },
        );
        Ok(receipt)
    }

    fn expire(&mut self) {
        let now = Instant::now();
        self.uploads.retain(|_, upload| upload.expires > now);
        self.pending.retain(|_, pending| {
            if pending.expires <= now && !pending.claimed {
                pending
                    .reply
                    .send_replace(Some(Reply::error("REQUEST_EXPIRED")));
                false
            } else {
                true
            }
        });
        self.queue
            .retain(|entry| self.pending.contains_key(&entry.id));
    }
}

impl Live {
    async fn serve(self: Arc<Self>, listener: TcpListener, shutdown: watch::Receiver<bool>) {
        let Ok(listener) = tokio::net::TcpListener::from_std(listener) else {
            return;
        };
        let slots = Arc::new(Semaphore::new(16));
        while !*shutdown.borrow() {
            let Ok(accepted) =
                tokio::time::timeout(Duration::from_millis(100), listener.accept()).await
            else {
                continue;
            };
            let Ok((stream, peer)) = accepted else {
                break;
            };
            if !peer.ip().is_loopback() {
                continue;
            }
            let Ok(slot) = slots.clone().try_acquire_owned() else {
                continue;
            };
            let live = self.clone();
            tokio::spawn(async move {
                let _slot = slot;
                let server = http1::Builder::new()
                    .timer(TokioTimer::new())
                    .header_read_timeout(Duration::from_secs(5))
                    .max_headers(32)
                    .keep_alive(false)
                    .serve_connection(
                        TokioIo::new(stream),
                        service_fn(move |req| {
                            let live = live.clone();
                            async move { Ok::<_, Infallible>(live.http(req).await) }
                        }),
                    );
                let _ = tokio::time::timeout(Duration::from_secs(90), server).await;
            });
        }
    }

    fn authenticate(&self, request: &Request<Incoming>) -> Result<(String, bool), StatusCode> {
        let token = request
            .headers()
            .get(header::AUTHORIZATION)
            .and_then(|h| h.to_str().ok())
            .and_then(|h| h.strip_prefix("Bearer "))
            .filter(|s| s.len() == 64)
            .ok_or(StatusCode::UNAUTHORIZED)?;
        let fingerprint = sha256(token.as_bytes());
        let state = lock(&self.state).map_err(|_| StatusCode::SERVICE_UNAVAILABLE)?;
        if state.closed {
            return Err(StatusCode::UNAUTHORIZED);
        }
        state
            .grants
            .iter()
            .find(|(_, grant)| grant.fingerprint == fingerprint)
            .map(|(id, grant)| (id.clone(), grant.write))
            .ok_or(StatusCode::UNAUTHORIZED)
    }

    async fn http(self: Arc<Self>, request: Request<Incoming>) -> Response<Full<Bytes>> {
        let headers = request.headers();
        if headers.get(header::HOST).and_then(|h| h.to_str().ok()) != Some(self.address.as_str())
            || headers.contains_key(header::ORIGIN)
            || headers.contains_key("sec-fetch-site")
        {
            return response(
                StatusCode::FORBIDDEN,
                json!({"error":{"code":"FORBIDDEN_CAPABILITY"}}),
            );
        }
        if request.method() != Method::POST {
            return response(StatusCode::METHOD_NOT_ALLOWED, Value::Null);
        }
        match request.uri().path() {
            "/aapi/v1/hello" => {
                return response(
                    StatusCode::OK,
                    json!({"service":"audivren-aapi","version":1}),
                );
            }
            "/aapi/v1/connect" => {
                let registration_token = headers
                    .get(header::AUTHORIZATION)
                    .and_then(|value| value.to_str().ok())
                    .and_then(|value| value.strip_prefix("Bearer "));
                if !registration_token.is_some_and(|token| {
                    is_token(token, 64) && sha256(token.as_bytes()) == self.discovery.fingerprint
                }) {
                    return response(
                        StatusCode::UNAUTHORIZED,
                        json!({"error":{"code":"FORBIDDEN_CAPABILITY"}}),
                    );
                }
                if content_type(&request) != Some("application/json") {
                    return response(StatusCode::UNSUPPORTED_MEDIA_TYPE, Value::Null);
                }
                let Some(body) = read_body(request, 1024, Duration::from_secs(3)).await else {
                    return response(StatusCode::BAD_REQUEST, Value::Null);
                };
                let Ok(registration) = serde_json::from_slice::<RegisterRequest>(&body) else {
                    return response(StatusCode::BAD_REQUEST, Value::Null);
                };
                if registration.session_id != self.id {
                    return response(
                        StatusCode::CONFLICT,
                        json!({"error":{"code":"SESSION_REVOKED"}}),
                    );
                }
                return match lock(&self.state) {
                    Ok(mut state) => match state.register(registration, self.local_writes) {
                        Ok(receipt) => response(StatusCode::OK, json!(receipt)),
                        Err(code) => response(StatusCode::CONFLICT, json!({"error":{"code":code}})),
                    },
                    Err(_) => response(StatusCode::SERVICE_UNAVAILABLE, Value::Null),
                };
            }
            _ => {}
        }
        let (grant, write) = match self.authenticate(&request) {
            Ok(client) => client,
            Err(status) => {
                return response(status, json!({"error":{"code":"FORBIDDEN_CAPABILITY"}}))
            }
        };
        match request.uri().path() {
            "/aapi/v1/rpc" => {
                if content_type(&request) != Some("application/json") {
                    return response(StatusCode::UNSUPPORTED_MEDIA_TYPE, Value::Null);
                }
                let Some(body) = read_body(request, JSON_LIMIT, Duration::from_secs(10)).await
                else {
                    return response(StatusCode::BAD_REQUEST, Value::Null);
                };
                let doc = serde_json::from_slice::<Value>(&body);
                match doc {
                    Err(_) => response(
                        StatusCode::OK,
                        rpc_error(Value::Null, -32700, "PARSE_ERROR", None),
                    ),
                    Ok(Value::Array(batch)) if !batch.is_empty() && batch.len() <= 16 => {
                        let mut replies = Vec::new();
                        for call in batch {
                            if let Some(reply) = self.rpc(&grant, write, call).await {
                                replies.push(reply);
                            }
                        }
                        if replies.is_empty() {
                            response(StatusCode::NO_CONTENT, Value::Null)
                        } else {
                            response(StatusCode::OK, json!(replies))
                        }
                    }
                    Ok(call) => match self.rpc(&grant, write, call).await {
                        Some(reply) => response(StatusCode::OK, reply),
                        None => response(StatusCode::NO_CONTENT, Value::Null),
                    },
                }
            }
            "/aapi/v1/media" => {
                if !write {
                    return response(StatusCode::FORBIDDEN, json!({"error":{"code":"READ_ONLY"}}));
                }
                match self.upload(grant, request).await {
                    Ok(value) => response(StatusCode::OK, value),
                    Err(code) => response(StatusCode::BAD_REQUEST, json!({"error":{"code":code}})),
                }
            }
            "/aapi/v1/media/read" => match self.read_source(&grant, request).await {
                Ok((media, mime)) => {
                    let mut reply = Response::new(Full::new(media));
                    reply
                        .headers_mut()
                        .insert(header::CONTENT_TYPE, header::HeaderValue::from_static(mime));
                    reply.headers_mut().insert(
                        header::CACHE_CONTROL,
                        header::HeaderValue::from_static("no-store"),
                    );
                    reply
                }
                Err(code) => response(StatusCode::BAD_REQUEST, json!({"error":{"code":code}})),
            },
            _ => response(StatusCode::NOT_FOUND, Value::Null),
        }
    }

    async fn rpc(&self, grant: &str, write: bool, call: Value) -> Option<Value> {
        let id = call.get("id").cloned().unwrap_or(Value::Null);
        let method = call.get("method").and_then(Value::as_str);
        if call.get("jsonrpc").and_then(Value::as_str) != Some("2.0")
            || method.is_none()
            || !(id.is_string() || id.is_number() || id.is_null())
        {
            return Some(rpc_error(Value::Null, -32600, "INVALID_REQUEST", None));
        }
        // Authoring actions require a request ID. A notification never executes a write.
        call.get("id")?;
        let method = method?;
        let params = call.get("params").cloned().unwrap_or_else(|| json!({}));
        if !METHODS.contains(&method) {
            return Some(rpc_error(id, -32601, "METHOD_NOT_FOUND", None));
        }
        if !valid_request(&call) {
            return Some(rpc_error(id, -32602, "INVALID_PARAMS", None));
        }
        if WRITE_METHODS.contains(&method) && !write {
            return Some(rpc_error(id, -32000, "READ_ONLY", None));
        }
        let reply = match method {
            "api.discover" => Reply::Ok {
                value: json!({"version":1,"methods":METHODS,"media":"/aapi/v1/media","mediaRead":"/aapi/v1/media/read","write":write}),
            },
            "events.poll" => self.poll(grant, params).await.unwrap_or_else(Reply::error),
            _ => self
                .dispatch(grant, method, params)
                .await
                .unwrap_or_else(Reply::error),
        };
        Some(match reply {
            Reply::Ok { value } => json!({"jsonrpc":"2.0","id":id,"result":value}),
            Reply::Error { code, data } => rpc_error(
                id,
                if code == "INVALID_PARAMS" {
                    -32602
                } else {
                    -32000
                },
                &code,
                data,
            ),
        })
    }

    async fn dispatch(&self, grant: &str, method: &str, params: Value) -> Outcome<Reply> {
        let mut rx = {
            let mut state = lock(&self.state)?;
            if state.closed || !state.grants.contains_key(grant) {
                return Err("SESSION_REVOKED".into());
            }
            state.expire();
            let operation = if WRITE_METHODS.contains(&method) {
                Some(
                    params["operationId"]
                        .as_str()
                        .filter(|id| id.len() >= 8 && leaf(id))
                        .ok_or("INVALID_PARAMS")?,
                )
            } else {
                None
            };
            let fingerprint = sha256(&bytes(&params)?);
            if let Some(existing) = state
                .operations
                .iter()
                .find(|op| op.grant == grant && Some(op.key.as_str()) == operation)
            {
                if existing.method != method || existing.fingerprint != fingerprint {
                    return Err("OPERATION_ID_REUSED".into());
                }
                existing.reply.clone()
            } else {
                if state.pending.len() >= MAX_REQUESTS {
                    return Err("AAPI_BUSY".into());
                }
                if operation.is_some() && state.operations.len() >= MAX_OPERATIONS {
                    return Err("AAPI_OPERATION_LIMIT".into());
                }
                let id = uuid()?;
                let (tx, rx) = watch::channel(None);
                if let Some(key) = operation {
                    state.operations.push_back(Operation {
                        grant: grant.into(),
                        key: key.into(),
                        method: method.into(),
                        fingerprint,
                        reply: rx.clone(),
                    });
                }
                state.pending.insert(
                    id.clone(),
                    Pending {
                        grant: grant.into(),
                        expires: Instant::now() + WAIT,
                        claimed: false,
                        reply: tx,
                    },
                );
                state.queue.push_back(Dispatch {
                    id,
                    method: method.into(),
                    params,
                });
                self.changed.notify_waiters();
                rx
            }
        };
        let reply =
            tokio::time::timeout(WAIT + Duration::from_secs(10), rx.wait_for(Option::is_some))
                .await
                .map_err(|_| "REQUEST_TIMEOUT")?
                .map_err(|_| "SESSION_REVOKED")?
                .clone();
        reply.ok_or_else(|| "REQUEST_EXPIRED".into())
    }

    fn check_claim(&self, id: &str) -> Outcome<()> {
        let state = lock(&self.state)?;
        let pending = state.pending.get(id).ok_or("REQUEST_EXPIRED")?;
        if !pending.claimed || !state.grants.contains_key(&pending.grant) {
            return Err("SESSION_REVOKED".into());
        }
        Ok(())
    }

    fn event(&self, topic: &str, data: Value) -> Outcome<()> {
        let mut state = lock(&self.state)?;
        if state.closed {
            return Ok(());
        }
        state.sequence += 1;
        let sequence = state.sequence;
        state
            .events
            .push_back(json!({"cursor":sequence,"topic":topic,"data":data}));
        if state.events.len() > MAX_EVENTS {
            state.events.pop_front();
        }
        self.changed.notify_waiters();
        Ok(())
    }

    async fn poll(&self, grant: &str, params: Value) -> Outcome<Reply> {
        let requested = params
            .get("cursor")
            .map(|v| v.as_u64().ok_or("INVALID_PARAMS"))
            .transpose()?;
        let wait_ms = params
            .get("waitMs")
            .map(|v| v.as_u64().filter(|n| *n <= 15000).ok_or("INVALID_PARAMS"))
            .transpose()?
            .unwrap_or(15000);
        let deadline = tokio::time::Instant::now() + Duration::from_millis(wait_ms);
        loop {
            let notified = self.changed.notified();
            {
                let state = lock(&self.state)?;
                if state.closed || !state.grants.contains_key(grant) {
                    return Err("SESSION_REVOKED".into());
                }
                let cursor = requested.unwrap_or(state.sequence);
                if cursor > state.sequence || cursor + (MAX_EVENTS as u64) < state.sequence {
                    return Err("CURSOR_EXPIRED".into());
                }
                let events: Vec<_> = state
                    .events
                    .iter()
                    .filter(|e| e["cursor"].as_u64().is_some_and(|n| n > cursor))
                    .take(64)
                    .collect();
                if !events.is_empty()
                    || requested.is_none()
                    || tokio::time::Instant::now() >= deadline
                {
                    return Ok(Reply::Ok {
                        value: json!({"events":events,"cursor":events.last().and_then(|e|e["cursor"].as_u64()).unwrap_or(cursor)}),
                    });
                }
            }
            let _ = tokio::time::timeout_at(deadline, notified).await;
        }
    }

    async fn read_source(
        &self,
        grant: &str,
        request: Request<Incoming>,
    ) -> Outcome<(Bytes, &'static str)> {
        if content_type(&request) != Some("application/json") {
            return Err("INVALID_CONTENT_TYPE".into());
        }
        let body = read_body(request, 1024, Duration::from_secs(3))
            .await
            .ok_or("INVALID_PARAMS")?;
        let source: ReadSource = serde_json::from_slice(&body).map_err(|_| "INVALID_PARAMS")?;
        if source.asset_id.len() != 36 || !is_token(&source.expected_source_hash, 64) {
            return Err("INVALID_PARAMS".into());
        }
        let slot = self
            .media_slot
            .clone()
            .try_acquire_owned()
            .map_err(|_| "AAPI_BUSY")?;
        let asset = match self
            .dispatch(
                grant,
                "object.get",
                json!({"kind":"assets","uuid":source.asset_id}),
            )
            .await?
        {
            Reply::Ok { value } => value,
            Reply::Error { code, .. } => return Err(code),
        };
        if asset["object"]["sourceHash"].as_str() != Some(&source.expected_source_hash) {
            return Err("SOURCE_CHANGED".into());
        }
        let root = self.root.clone();
        let (media, mime) = tokio::task::spawn_blocking(move || {
            let relative = asset["object"]["path"].as_str().ok_or("INVALID_PATH")?;
            let path =
                super::project_path(&root, relative, false).map_err(|_| "SOURCE_UNAVAILABLE")?;
            let data = super::read_bounded(&path, super::MAX_IMPORT)?;
            if sha256(&data) != source.expected_source_hash {
                return Err("SOURCE_HASH_MISMATCH".into());
            }
            let mime = if data.starts_with(b"RIFF") && data.get(8..12) == Some(b"WAVE") {
                "audio/wav"
            } else if data.starts_with(b"fLaC") {
                "audio/flac"
            } else {
                return Err("LOSSLESS_WAV_FLAC_REQUIRED".into());
            };
            Ok::<_, String>((Bytes::from_owner(SourceBytes { data, _slot: slot }), mime))
        })
        .await
        .map_err(|_| "HOST_TASK_FAILED")??;
        let state = lock(&self.state)?;
        if state.closed || !state.grants.contains_key(grant) {
            return Err("SESSION_REVOKED".into());
        }
        Ok((media, mime))
    }

    async fn upload(&self, grant: String, request: Request<Incoming>) -> Outcome<Value> {
        if !matches!(
            content_type(&request),
            Some("audio/wav" | "audio/flac" | "application/octet-stream")
        ) {
            return Err("INVALID_CONTENT_TYPE".into());
        }
        let name = request
            .headers()
            .get("x-audivren-filename")
            .and_then(|v| v.to_str().ok())
            .filter(|s| leaf(s))
            .ok_or("INVALID_NAME")?
            .to_string();
        let length = request
            .headers()
            .get(header::CONTENT_LENGTH)
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.parse::<usize>().ok())
            .filter(|n| *n > 0 && *n <= MEDIA_LIMIT)
            .ok_or("INPUT_TOO_LARGE")?;
        let _slot = self.media_slot.try_acquire().map_err(|_| "AAPI_BUSY")?;
        {
            let mut state = lock(&self.state)?;
            state.expire();
            if state.uploads.len() >= MAX_UPLOADS {
                return Err("UPLOAD_LIMIT".into());
            }
        }
        let data = read_body(request, MEDIA_LIMIT, Duration::from_secs(60))
            .await
            .ok_or("UPLOAD_INCOMPLETE")?;
        if data.len() != length {
            return Err("UPLOAD_INCOMPLETE".into());
        }
        let name_lower = name.to_ascii_lowercase();
        let wav = data.starts_with(b"RIFF") && data.get(8..12) == Some(b"WAVE");
        let flac = data.starts_with(b"fLaC");
        if !(wav && name_lower.ends_with(".wav") || flac && name_lower.ends_with(".flac")) {
            return Err("LOSSLESS_WAV_FLAC_REQUIRED".into());
        }
        let upload_id = uuid()?;
        let root = self.root.clone();
        let stage = format!(".audivren/aapi-{}-{}.part", self.id, upload_id);
        let upload = tokio::task::spawn_blocking(move || {
            let asset = super::describe_import(&name, &data)?["asset"].clone();
            let temp = root.join(&stage);
            super::atomic(&root, &stage, &data)?;
            Ok::<_, String>(Upload {
                grant,
                temp,
                asset,
                expires: Instant::now() + UPLOAD_TTL,
            })
        })
        .await
        .map_err(|_| "HOST_TASK_FAILED")??;
        let mut state = lock(&self.state)?;
        if state.closed || !state.grants.contains_key(&upload.grant) {
            return Err("SESSION_REVOKED".into());
        }
        let result = json!({"uploadId":upload_id,"sourceHash":upload.asset["sourceHash"],"sampleRateHz":upload.asset["sampleRateHz"],"channels":upload.asset["channels"],"frames":upload.asset["frames"]});
        state.uploads.insert(upload_id, upload);
        Ok(result)
    }
}

fn content_type(request: &Request<Incoming>) -> Option<&str> {
    request
        .headers()
        .get(header::CONTENT_TYPE)?
        .to_str()
        .ok()?
        .split(';')
        .next()
}
async fn read_body(request: Request<Incoming>, limit: usize, timeout: Duration) -> Option<Bytes> {
    Some(
        tokio::time::timeout(timeout, Limited::new(request.into_body(), limit).collect())
            .await
            .ok()?
            .ok()?
            .to_bytes(),
    )
}
fn rpc_error(id: Value, number: i32, code: &str, data: Option<Value>) -> Value {
    json!({"jsonrpc":"2.0","id":id,"error":{"code":number,"message":code,"data":{"code":code,"detail":data}}})
}
fn response(status: StatusCode, body: Value) -> Response<Full<Bytes>> {
    let payload = if status == StatusCode::NO_CONTENT {
        Vec::new()
    } else {
        bytes(&body).unwrap_or_default()
    };
    let mut reply = Response::new(Full::new(Bytes::from(payload)));
    *reply.status_mut() = status;
    reply.headers_mut().insert(
        header::CONTENT_TYPE,
        header::HeaderValue::from_static("application/json"),
    );
    reply.headers_mut().insert(
        header::CACHE_CONTROL,
        header::HeaderValue::from_static("no-store"),
    );
    reply
}
