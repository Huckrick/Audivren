use audivren_media::{project_path, read_bounded};
use audivren_studio::{
    aapi::{Aapi, Control},
    mime, uuid, Request, StudioHost, MAX_IMPORT,
};
use serde_json::{json, Value};
use std::{
    io::Read,
    path::PathBuf,
    sync::{
        atomic::{AtomicUsize, Ordering},
        Arc,
    },
};
use tiny_http::{Header, Method, Response, Server};

struct ActiveGuard(Arc<AtomicUsize>);
impl Drop for ActiveGuard {
    fn drop(&mut self) {
        self.0.fetch_sub(1, Ordering::SeqCst);
    }
}

fn percent_decode_utf8(raw: &str) -> String {
    let bytes = raw.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(hex) = std::str::from_utf8(&bytes[i + 1..i + 3]) {
                if let Ok(byte) = u8::from_str_radix(hex, 16) {
                    out.push(byte);
                    i += 3;
                    continue;
                }
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8(out).unwrap_or_else(|_| raw.to_string())
}

fn main() -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
    let repo = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../..")
        .canonicalize()?;
    let base = std::env::var_os("AUDIVREN_STUDIO_PROJECTS")
        .map(PathBuf::from)
        .unwrap_or(repo.join(".tools/studio-projects"));
    let frontend = repo.join("apps/studio-ui/dist");
    let registry = base.join(".aapi");
    let host = Arc::new(StudioHost::new(
        base,
        repo.clone(),
        repo.join(".tools/studio-export"),
    )?);
    let aapi = (std::env::var_os("AUDIVREN_AAPI_TEST").is_some())
        .then(|| Arc::new(Aapi::new(host.clone(), registry)));
    let port: u16 = std::env::var("AUDIVREN_STUDIO_PORT")
        .unwrap_or("4399".into())
        .parse()?;
    if port < 1024 {
        return Err("INVALID_PORT".into());
    }
    let address = format!("127.0.0.1:{port}");
    let origin = format!("http://{address}");
    let token = uuid()?;
    let server = Server::http(&address)?;
    let active = Arc::new(AtomicUsize::new(0));
    println!(
        "Audivren Studio ready: {origin} (loopback editor host; exported sites need no server API)"
    );
    for mut request in server.incoming_requests() {
        let active = active.clone();
        if active.fetch_add(1, Ordering::SeqCst) >= 8 {
            active.fetch_sub(1, Ordering::SeqCst);
            let _ = request.respond(Response::empty(503));
            continue;
        }
        let host = host.clone();
        let frontend = frontend.clone();
        let aapi = aapi.clone();
        let origin = origin.clone();
        let token = token.clone();
        let address = address.clone();
        std::thread::spawn(move || {
            let _guard = ActiveGuard(active);
            let mut handle = || -> Result<(Vec<u8>, String), String> {
                let header = |name: &'static str| {
                    request
                        .headers()
                        .iter()
                        .find(|h| h.field.equiv(name))
                        .map(|h| h.value.as_str())
                };
                if header("Host") != Some(address.as_str())
                    || header("Sec-Fetch-Site") == Some("cross-site")
                {
                    return Err("FORBIDDEN_ORIGIN".into());
                }
                if header("Origin").is_some_and(|o| o != origin) {
                    return Err("FORBIDDEN_ORIGIN".into());
                }
                let path = request.url().split('?').next().unwrap_or("").to_string();
                if request.method() == &Method::Post {
                    if header("Origin") != Some(origin.as_str())
                        || header("X-Audivren-Session") != Some(token.as_str())
                    {
                        return Err("FORBIDDEN_CAPABILITY".into());
                    }
                    let limit = if path == "/api/import" {
                        MAX_IMPORT
                    } else {
                        audivren_project::MAX_DOCUMENT_BYTES as u64
                    };
                    if request.body_length().is_none_or(|n| n as u64 > limit) {
                        return Err("INPUT_TOO_LARGE".into());
                    }
                    let name = percent_decode_utf8(header("X-File-Name").unwrap_or("import.wav"));
                    let mut body = Vec::new();
                    request
                        .as_reader()
                        .take(limit + 1)
                        .read_to_end(&mut body)
                        .map_err(|_| "READ_FAILED")?;
                    if body.len() as u64 > limit {
                        return Err("INPUT_TOO_LARGE".into());
                    }
                    let value: Value = match path.as_str() {
                        "/api/command" => {
                            let call = serde_json::from_slice::<Request>(&body)
                                .map_err(|_| "INVALID_COMMAND")?;
                            if matches!(
                                &call,
                                Request::ProjectNew { .. }
                                    | Request::ProjectExample
                                    | Request::ProjectRecover
                            ) {
                                if let Some(api) = &aapi {
                                    api.stop()?;
                                }
                            }
                            host.call(call)?
                        }
                        "/api/aapi-control" => {
                            let api = aapi.as_ref().ok_or("UNKNOWN_COMMAND")?;
                            let control = serde_json::from_slice::<Control>(&body)
                                .map_err(|_| "INVALID_COMMAND")?;
                            tokio::runtime::Builder::new_current_thread()
                                .enable_time()
                                .build()
                                .map_err(|_| "HOST_TASK_FAILED")?
                                .block_on(api.control(control))?
                        }
                        "/api/import" => host.import_bytes(&name, &body)?,
                        _ => return Err("UNKNOWN_COMMAND".into()),
                    };
                    return Ok((
                        serde_json::to_vec(&json!({"ok":true,"value":value}))
                            .map_err(|_| "SERIALIZE_FAILED")?,
                        "application/json".into(),
                    ));
                }
                if request.method() != &Method::Get && request.method() != &Method::Head {
                    return Err("METHOD_NOT_ALLOWED".into());
                }
                if let Some(relative) = path.strip_prefix("/api/assets/") {
                    return host.read_asset(relative);
                }
                let selected = if path == "/" {
                    "index.html"
                } else {
                    path.strip_prefix('/').ok_or("INVALID_PATH")?
                };
                let file = project_path(&frontend, selected, false)?;
                let mut body = read_bounded(&file, 25 * 1024 * 1024)?;
                if selected == "index.html" {
                    let mut html = String::from_utf8(body)
                        .map_err(|_| "INVALID_UTF8")?
                        .replace("__SESSION_TOKEN__", &token);
                    if aapi.is_some() {
                        html = html.replace(
                            "</head>",
                            "<meta name=\"audivren-aapi-test\" content=\"enabled\"></head>",
                        );
                    }
                    body = html.into_bytes();
                }
                Ok((body, mime(selected).into()))
            };
            let (status, body, content_type) = match handle() {
                Ok((b, m)) => (200, b, m),
                Err(code) => (
                    if code.starts_with("FORBIDDEN") {
                        403
                    } else {
                        400
                    },
                    serde_json::to_vec(&json!({"ok":false,"error":{"code":code}}))
                        .unwrap_or_default(),
                    "application/json".into(),
                ),
            };
            let mut response = Response::from_data(if request.method() == &Method::Head {
                Vec::new()
            } else {
                body
            })
            .with_status_code(status);
            for (k,v) in [("Content-Type",content_type.as_str()),("Cache-Control","no-store"),("X-Content-Type-Options","nosniff"),("X-Frame-Options","DENY"),("Content-Security-Policy","default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; media-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'self'")]{if let Ok(h)=Header::from_bytes(k,v){response.add_header(h);}}
            let _ = request.respond(response);
        });
    }
    Ok(())
}
