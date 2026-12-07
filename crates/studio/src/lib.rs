//! Project-scoped editor host; shared by Tauri and the loopback development UI.
pub mod aapi;
use audivren_compiler::{registry::synchronize_registry, BuildOptions, CompilerHost};
use audivren_media::{
    convert_channels, decode_lossless, encode_wav_bytes, probe, project_path, read_bounded, sha256,
    ChannelMixMode,
};
use audivren_project::{validate_document, DocumentKind, MAX_DOCUMENT_BYTES};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::BTreeMap,
    fs,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
};

pub type Outcome<T> = Result<T, String>;
pub const MAX_IMPORT: u64 = 256 * 1024 * 1024;
pub fn import_file(path: &Path) -> Outcome<Vec<u8>> {
    if fs::symlink_metadata(path)
        .map_err(|_| "READ_FAILED")?
        .file_type()
        .is_symlink()
    {
        return Err("SYMLINK_REJECTED".into());
    }
    read_bounded(path, MAX_IMPORT)
}
pub fn uuid() -> Outcome<String> {
    let mut b = [0u8; 16];
    getrandom::fill(&mut b).map_err(|_| "ENTROPY_FAILED")?;
    b[6] = (b[6] & 15) | 64;
    b[8] = (b[8] & 63) | 128;
    let h: String = b.iter().map(|v| format!("{v:02x}")).collect();
    Ok(format!(
        "{}-{}-{}-{}-{}",
        &h[..8],
        &h[8..12],
        &h[12..16],
        &h[16..20],
        &h[20..]
    ))
}
fn lock<T>(m: &Mutex<T>) -> Outcome<std::sync::MutexGuard<'_, T>> {
    m.lock().map_err(|_| "HOST_STATE_FAILED".into())
}
fn bytes(v: &Value) -> Outcome<Vec<u8>> {
    serde_json::to_vec_pretty(v).map_err(|_| "SERIALIZE_FAILED".into())
}
fn leaf(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 160
        && s.chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.')
        && !s.starts_with('.')
}
fn atomic(root: &Path, relative: &str, data: &[u8]) -> Outcome<()> {
    let (directory, name) = relative.rsplit_once('/').unwrap_or(("", relative));
    if !leaf(name) {
        return Err("INVALID_PATH".into());
    }
    let parent = if directory.is_empty() {
        root.to_path_buf()
    } else {
        project_path(root, directory, true)?
    };
    let target = parent.join(name);
    if fs::symlink_metadata(&target).is_ok_and(|m| m.file_type().is_symlink()) {
        return Err("SYMLINK_REJECTED".into());
    }
    let temp = parent.join(format!(".save-{}", uuid()?));
    let result = (|| {
        use std::io::Write;
        let mut f = fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temp)
            .map_err(|_| "SAVE_FAILED")?;
        f.write_all(data).map_err(|_| "SAVE_FAILED")?;
        f.sync_all().map_err(|_| "SAVE_FAILED")?;
        fs::rename(&temp, &target).map_err(|_| "SAVE_FAILED")
    })();
    if result.is_err() {
        let _ = fs::remove_file(temp);
    }
    result.map_err(str::to_string)
}
fn empty_project(name: &str) -> Outcome<Value> {
    let master = uuid()?;
    let buses: Vec<Value> = ["Master", "SFX", "Music", "UI"].iter().enumerate().map(|(i,n)| Ok(json!({"uuid":if i==0 { master.clone() } else { uuid()? },"name":n,"parentId":if i==0 {Value::Null} else {json!(master)},"gainDb":0,"mute":false}))).collect::<Outcome<_>>()?;
    let mut p = json!({"schemaVersion":1,"projectId":uuid()?,"name":name,"settings":{"sampleRateHz":48000,"maxContainerDepth":16},"registry":{"nextId":1,"entries":[]},"workUnits":[],"assets":[],"sounds":[],"events":[],"params":[],"buses":buses,"banks":[],"licenses":[]});
    synchronize_registry(&mut p).map_err(|e| e.code)?;
    Ok(p)
}
struct Session {
    root: PathBuf,
    project: Value,
    revision: u64,
    saved_revision: u64,
}
type BuildObserver = Arc<dyn Fn(&str, Value) + Send + Sync>;
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub project: Value,
    pub revision: u64,
    pub project_name: String,
    pub recovery_available: bool,
    pub missing_assets: Vec<Value>,
}
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildJob {
    pub id: String,
    pub status: String,
    pub stage: String,
    pub completed: usize,
    pub total: usize,
    pub result: Option<Value>,
    pub error: Option<String>,
    pub revision: u64,
}
#[derive(Debug, Deserialize)]
#[serde(tag = "command", rename_all = "snake_case", deny_unknown_fields)]
pub enum Request {
    ProjectOpen,
    ProjectExample,
    ProjectNew {
        name: String,
    },
    ProjectSave {
        project: Value,
        revision: u64,
        autosave: bool,
    },
    ProjectRecover,
    AapiValidate {
        project: Value,
    },
    ProjectPreflight {
        project: Value,
        codec: String,
    },
    ProjectValidate {
        project: Value,
    },
    MediaProbe {
        asset_id: String,
    },
    MediaPeaks {
        asset_id: String,
        path: Option<String>,
        source_hash: Option<String>,
    },
    MediaConvertChannels {
        path: String,
        source_hash: String,
        target_channels: u16,
        mode: Option<ChannelMixMode>,
    },
    CompilerBuild {
        codec: String,
        bitrate_kbps: u16,
    },
    CompilerStatus,
    CompilerCancel,
    AapiCancel {
        job_id: String,
    },
}
pub struct StudioHost {
    base: PathBuf,
    toolchain: PathBuf,
    export_site: PathBuf,
    session: Arc<Mutex<Session>>,
    job: Arc<Mutex<Option<BuildJob>>>,
    cancelled: Arc<AtomicBool>,
}
impl StudioHost {
    /// Removes recovery for the active draft when the editor explicitly chooses to discard it.
    pub fn discard_autosave(&self, project_id: &str, revision: u64) -> Outcome<()> {
        let s = lock(&self.session)?;
        if s.revision != revision || s.project["projectId"].as_str() != Some(project_id) {
            return Err("STALE_REVISION".into());
        }
        let relative = ".audivren/autosave.json";
        match fs::symlink_metadata(s.root.join(relative)) {
            Ok(_) => {
                let path = project_path(&s.root, relative, false)?;
                fs::remove_file(path).map_err(|_| "DISCARD_FAILED".into())
            }
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(_) => Err("DISCARD_FAILED".into()),
        }
    }

    pub fn new(base: PathBuf, toolchain: PathBuf, export_site: PathBuf) -> Outcome<Self> {
        fs::create_dir_all(&base).map_err(|_| "CREATE_FAILED")?;
        let root = base.join("Untitled");
        fs::create_dir_all(&root).map_err(|_| "CREATE_FAILED")?;
        let session = match Self::read_session(root.clone()) {
            Ok(s) => s,
            Err(_) => {
                // Never let a corrupted default Untitled project brick Studio launch; quarantine and recover cleanly.
                let broken = root.join("project.audivren.json");
                if broken.is_file() {
                    let _ = fs::rename(&broken, root.join("project.audivren.corrupt.json"));
                }
                Self::read_session(root)?
            }
        };
        Ok(Self {
            base,
            toolchain,
            export_site,
            session: Arc::new(Mutex::new(session)),
            job: Arc::new(Mutex::new(None)),
            cancelled: Arc::new(AtomicBool::new(false)),
        })
    }
    fn read_session(root: PathBuf) -> Outcome<Session> {
        let root = root.canonicalize().map_err(|_| "INVALID_ROOT")?;
        let path = root.join("project.audivren.json");
        let project = if path.exists() {
            let file = project_path(&root, "project.audivren.json", false)?;
            let b = read_bounded(&file, MAX_DOCUMENT_BYTES as u64)?;
            validate_document(DocumentKind::Project, &b).map_err(|_| "INVALID_PROJECT")?;
            serde_json::from_slice(&b).map_err(|_| "INVALID_PROJECT")?
        } else {
            let p = empty_project(
                root.file_name()
                    .and_then(|s| s.to_str())
                    .unwrap_or("Untitled"),
            )?;
            atomic(&root, "project.audivren.json", &bytes(&p)?)?;
            p
        };
        Ok(Session {
            root,
            project,
            revision: 1,
            saved_revision: 1,
        })
    }
    pub fn choose_root(&self, root: PathBuf) -> Outcome<Snapshot> {
        self.ensure_idle()?;
        let next = Self::read_session(root)?;
        *lock(&self.session)? = next;
        self.snapshot()
    }
    fn ensure_idle(&self) -> Outcome<()> {
        if lock(&self.job)?
            .as_ref()
            .is_some_and(|j| j.status == "running")
        {
            Err("BUILD_BUSY".into())
        } else {
            Ok(())
        }
    }
    pub fn snapshot(&self) -> Outcome<Snapshot> {
        let s = lock(&self.session)?;
        let missing_assets = s.project["assets"]
            .as_array()
            .into_iter()
            .flatten()
            .filter(|a| project_path(&s.root, a["path"].as_str().unwrap_or(""), false).is_err())
            .map(|a| json!({"uuid":a["uuid"],"path":a["path"]}))
            .collect();
        Ok(Snapshot {
            project: s.project.clone(),
            revision: s.revision,
            project_name: s.project["name"].as_str().unwrap_or("Untitled").to_string(),
            recovery_available: s.root.join(".audivren/autosave.json").exists(),
            missing_assets,
        })
    }
    pub fn call(&self, request: Request) -> Outcome<Value> {
        match request {
            Request::ProjectOpen => {
                serde_json::to_value(self.snapshot()?).map_err(|_| "SERIALIZE_FAILED".into())
            }
            Request::ProjectExample => self.create_example(),
            Request::ProjectNew { name } => {
                self.ensure_idle()?;
                if name.trim().is_empty() || name.len() > 128 {
                    return Err("INVALID_NAME".into());
                }
                let root = self.base.join(uuid()?);
                fs::create_dir(&root).map_err(|_| "CREATE_FAILED")?;
                let p = empty_project(&name)?;
                atomic(&root, "project.audivren.json", &bytes(&p)?)?;
                *lock(&self.session)? = Session {
                    root,
                    project: p,
                    revision: 1,
                    saved_revision: 1,
                };
                Ok(json!(self.snapshot()?))
            }
            Request::ProjectSave {
                mut project,
                revision,
                autosave,
            } => {
                let mut s = lock(&self.session)?;
                if revision != s.revision || project["projectId"] != s.project["projectId"] {
                    return Err("STALE_REVISION".into());
                }
                project["registry"] = s.project["registry"].clone();
                synchronize_registry(&mut project).map_err(|e| e.code)?;
                let data = bytes(&project)?;
                validate_document(DocumentKind::Project, &data).map_err(|issues| {
                    issues
                        .first()
                        .map(|i| format!("INVALID_PROJECT: {} ({})", i.detail, i.path))
                        .unwrap_or_else(|| "INVALID_PROJECT".into())
                })?;
                if autosave {
                    atomic(&s.root, ".audivren/autosave.json", &data)?;
                } else {
                    let old = project_path(&s.root, "project.audivren.json", false)?;
                    atomic(
                        &s.root,
                        ".audivren/recovery.previous.json",
                        &read_bounded(&old, MAX_DOCUMENT_BYTES as u64)?,
                    )?;
                    atomic(&s.root, "project.audivren.json", &data)?;
                    let auto = s.root.join(".audivren/autosave.json");
                    if auto.exists() {
                        fs::remove_file(auto).map_err(|_| "SAVE_FAILED")?;
                    }
                }
                s.project = project;
                s.revision += 1;
                if !autosave {
                    s.saved_revision = s.revision;
                }
                drop(s);
                Ok(json!(self.snapshot()?))
            }
            Request::ProjectRecover => {
                self.ensure_idle()?;
                let mut s = lock(&self.session)?;
                let path = project_path(&s.root, ".audivren/autosave.json", false)?;
                let data = read_bounded(&path, MAX_DOCUMENT_BYTES as u64)?;
                validate_document(DocumentKind::Project, &data).map_err(|_| "INVALID_RECOVERY")?;
                let recovered: Value =
                    serde_json::from_slice(&data).map_err(|_| "INVALID_RECOVERY")?;
                if let Ok(old) = project_path(&s.root, "project.audivren.json", false) {
                    if let Ok(old_bytes) = read_bounded(&old, MAX_DOCUMENT_BYTES as u64) {
                        let _ = atomic(&s.root, ".audivren/recovery.previous.json", &old_bytes);
                    }
                }
                atomic(&s.root, "project.audivren.json", &data)?;
                let _ = fs::remove_file(&path);
                s.project = recovered;
                s.revision += 1;
                s.saved_revision = s.revision;
                drop(s);
                Ok(json!(self.snapshot()?))
            }
            Request::AapiValidate { mut project } => {
                let s = lock(&self.session)?;
                if project["projectId"] != s.project["projectId"] {
                    return Err("STALE_REVISION".into());
                }
                project["registry"] = s.project["registry"].clone();
                drop(s);
                synchronize_registry(&mut project).map_err(|e| e.code)?;
                self.call(Request::ProjectValidate { project })
            }
            Request::ProjectPreflight { project, codec } => {
                audivren_compiler::preflight(project, &codec).map_err(|e| e.code)
            }
            Request::ProjectValidate { mut project } => {
                if let Ok(s) = lock(&self.session) {
                    if project["projectId"] == s.project["projectId"] {
                        project["registry"] = s.project["registry"].clone();
                        drop(s);
                        let _ = synchronize_registry(&mut project);
                    }
                }
                Ok(
                    match validate_document(DocumentKind::Project, &bytes(&project)?) {
                        Ok(()) => json!({"valid":true,"issues":[]}),
                        Err(issues) => json!({"valid":false,"issues":issues}),
                    },
                )
            }
            Request::MediaProbe { asset_id } => {
                let (_, _, data) = self.source(&asset_id)?;
                Ok(json!(probe(&decode_lossless(&data)?)))
            }
            Request::MediaPeaks {
                asset_id,
                path,
                source_hash,
            } => {
                let (root, hash, data) = if let (Some(rel), Some(expected)) = (path, source_hash) {
                    let lower = rel.to_ascii_lowercase();
                    if !lower.ends_with(".wav") && !lower.ends_with(".flac") {
                        return Err("INVALID_PATH".into());
                    }
                    let root = lock(&self.session)?.root.clone();
                    let file = project_path(&root, &rel, false)?;
                    let bytes = read_bounded(&file, MAX_IMPORT)?;
                    let actual = sha256(&bytes);
                    if actual != expected {
                        return Err("SOURCE_HASH_MISMATCH".into());
                    }
                    (root, actual, bytes)
                } else {
                    let (root, asset, bytes) = self.source(&asset_id)?;
                    let actual = sha256(&bytes);
                    if asset["sourceHash"] != actual {
                        return Err("SOURCE_HASH_MISMATCH".into());
                    }
                    (root, actual, bytes)
                };
                let cache = format!(".audivren/peaks/{hash}.json");
                if let Ok(path) = project_path(&root, &cache, false) {
                    let v = read_bounded(&path, 2 * 1024 * 1024)?;
                    return serde_json::from_slice(&v).map_err(|_| "CACHE_INVALID".into());
                }
                let audio = decode_lossless(&data)?;
                let bins = 1024usize
                    .min(audio.samples.len() / audio.channels as usize)
                    .max(1);
                let frames = audio.samples.len() / audio.channels as usize;
                let channels: Vec<Vec<[f32; 2]>> = (0..audio.channels as usize)
                    .map(|ch| {
                        (0..bins)
                            .map(|b| {
                                let mut lo = 0.0f32;
                                let mut hi = 0.0f32;
                                for frame in b * frames / bins..(b + 1) * frames / bins {
                                    let v = audio.samples[frame * audio.channels as usize + ch];
                                    lo = lo.min(v);
                                    hi = hi.max(v);
                                }
                                [lo, hi]
                            })
                            .collect()
                    })
                    .collect();
                let v = json!({"sourceHash":hash,"frames":frames,"sampleRateHz":audio.rate,"channels":channels,"bins":bins});
                atomic(&root, &cache, &bytes(&v)?)?;
                Ok(v)
            }
            Request::MediaConvertChannels {
                path,
                source_hash,
                target_channels,
                mode,
            } => {
                let lower = path.to_ascii_lowercase();
                if !lower.ends_with(".wav") && !lower.ends_with(".flac") {
                    return Err("INVALID_PATH".into());
                }
                let root = lock(&self.session)?.root.clone();
                let source_file = project_path(&root, &path, false)?;
                let data = read_bounded(&source_file, MAX_IMPORT)?;
                if sha256(&data) != source_hash {
                    return Err("SOURCE_HASH_MISMATCH".into());
                }
                let audio = decode_lossless(&data)?;
                if audio.channels == target_channels {
                    let meta = probe(&audio);
                    return Ok(json!({
                        "path": path,
                        "sourceHash": source_hash,
                        "channels": meta.channels,
                        "sampleRateHz": meta.sample_rate_hz,
                        "frames": meta.frames,
                        "probe": meta
                    }));
                }
                let mix_mode = mode.unwrap_or(if target_channels == 1 {
                    ChannelMixMode::Average
                } else {
                    ChannelMixMode::DualMono
                });
                let converted = convert_channels(&audio, target_channels, mix_mode)?;
                let wav_bytes = encode_wav_bytes(&converted)?;
                if wav_bytes.len() as u64 > MAX_IMPORT {
                    return Err("INPUT_TOO_LARGE".into());
                }
                let new_hash = sha256(&wav_bytes);
                let new_path = format!("sources/{new_hash}.wav");
                let meta = probe(&converted);
                let asset_stub = json!({"path": new_path, "sourceHash": new_hash});
                store_source(&root, &asset_stub, &wav_bytes)?;
                Ok(json!({
                    "path": new_path,
                    "sourceHash": new_hash,
                    "channels": meta.channels,
                    "sampleRateHz": meta.sample_rate_hz,
                    "frames": meta.frames,
                    "probe": meta
                }))
            }
            Request::CompilerBuild {
                codec,
                bitrate_kbps,
            } => self.start_build(codec, bitrate_kbps),
            Request::CompilerStatus => Ok(json!(*lock(&self.job)?)),
            Request::AapiCancel { job_id } => {
                let job = lock(&self.job)?;
                let job = job
                    .as_ref()
                    .filter(|job| job.id == job_id)
                    .ok_or("JOB_NOT_FOUND")?;
                if job.status == "running" {
                    self.cancelled.store(true, Ordering::SeqCst);
                }
                Ok(json!({"requested":job.status == "running"}))
            }
            Request::CompilerCancel => {
                self.cancelled.store(true, Ordering::SeqCst);
                Ok(json!({"requested":true}))
            }
        }
    }
    fn source(&self, id: &str) -> Outcome<(PathBuf, Value, Vec<u8>)> {
        let (root, asset, path) = {
            let s = lock(&self.session)?;
            let a = s.project["assets"]
                .as_array()
                .and_then(|xs| xs.iter().find(|a| a["uuid"] == id))
                .ok_or("UNKNOWN_ASSET")?;
            let path = project_path(&s.root, a["path"].as_str().ok_or("INVALID_PATH")?, false)?;
            (s.root.clone(), a.clone(), path)
        };
        Ok((root, asset, read_bounded(&path, MAX_IMPORT)?))
    }
    pub fn import_bytes(&self, name: &str, data: &[u8]) -> Outcome<Value> {
        let result = describe_import(name, data)?;
        let root = lock(&self.session)?.root.clone();
        store_source(&root, &result["asset"], data)?;
        Ok(result)
    }

    fn aapi_root(&self, project_id: &str) -> Outcome<PathBuf> {
        let s = lock(&self.session)?;
        if s.project["projectId"].as_str() != Some(project_id) {
            return Err("STALE_REVISION".into());
        }
        Ok(s.root.clone())
    }

    fn start_aapi_build(
        &self,
        project_id: &str,
        saved_revision: u64,
        codec: String,
        bitrate: u16,
        observer: BuildObserver,
    ) -> Outcome<Value> {
        self.start_build_inner(
            codec,
            bitrate,
            Some((project_id, saved_revision)),
            Some(observer),
        )
    }

    fn start_build(&self, codec: String, bitrate: u16) -> Outcome<Value> {
        self.start_build_inner(codec, bitrate, None, None)
    }

    fn start_build_inner(
        &self,
        codec: String,
        bitrate: u16,
        aapi: Option<(&str, u64)>,
        observer: Option<BuildObserver>,
    ) -> Outcome<Value> {
        if !["pcm", "opus"].contains(&codec.as_str()) || ![192, 256, 320].contains(&bitrate) {
            return Err("INVALID_BUILD_OPTIONS".into());
        }
        let mut job = lock(&self.job)?;
        if job.as_ref().is_some_and(|j| j.status == "running") {
            return Err("BUILD_BUSY".into());
        }
        let mut s = lock(&self.session)?;
        let saved_build = aapi.is_some();
        let project = if let Some((project_id, saved_revision)) = aapi {
            if s.project["projectId"].as_str() != Some(project_id)
                || s.saved_revision != saved_revision
            {
                return Err("STALE_REVISION".into());
            }
            let source = project_path(&s.root, "project.audivren.json", false)?;
            serde_json::from_slice(&read_bounded(&source, MAX_DOCUMENT_BYTES as u64)?)
                .map_err(|_| "INVALID_PROJECT")?
        } else {
            synchronize_registry(&mut s.project).map_err(|e| e.code)?;
            s.project.clone()
        };
        let data = bytes(&project)?;
        validate_document(DocumentKind::Project, &data).map_err(|issues| {
            issues
                .first()
                .map(|i| format!("INVALID_PROJECT: {} ({})", i.detail, i.path))
                .unwrap_or_else(|| "INVALID_PROJECT".into())
        })?;
        if !saved_build {
            atomic(&s.root, "project.audivren.json", &data)?;
            s.saved_revision = s.revision;
            let _ = fs::remove_file(s.root.join(".audivren/autosave.json"));
        }
        let root = s.root.clone();
        let revision = s.saved_revision;
        let session = self.session.clone();
        let site_root = self.export_site.clone();
        let toolchain = self.toolchain.clone();
        let jobs = self.job.clone();
        let cancel = self.cancelled.clone();
        cancel.store(false, Ordering::SeqCst);
        let new = BuildJob {
            id: uuid()?,
            status: "running".into(),
            stage: "validate".into(),
            completed: 0,
            total: 0,
            result: None,
            error: None,
            revision,
        };
        let response = json!(new);
        *job = Some(new);
        drop(job);
        drop(s);
        std::thread::spawn(move || {
            let execute = || -> Outcome<Value> {
                let mut site = BTreeMap::new();
                site.insert(
                    "THREE-LICENSE.txt".to_string(),
                    include_bytes!("../../../docs/third-party/licenses/npm/three-0.187.0/LICENSE")
                        .to_vec(),
                );
                for name in ["index.html", "app.js", "style.css"] {
                    let path = project_path(&site_root, name, false)?;
                    site.insert(name.to_string(), read_bounded(&path, 25 * 1024 * 1024)?);
                }
                if let Ok(favicon) = project_path(&site_root, "favicon.svg", false) {
                    if let Ok(bytes) = read_bounded(&favicon, 1024 * 1024) {
                        site.insert("favicon.svg".to_string(), bytes);
                    }
                }
                let host = CompilerHost {
                    project_root: &root,
                    toolchain_root: &toolchain,
                    cancelled: &cancel,
                    site_files: &site,
                    progress: &|stage, n, total| {
                        if let Ok(mut slot) = jobs.lock() {
                            if let Some(j) = slot.as_mut() {
                                j.stage = stage.into();
                                j.completed = n;
                                j.total = total;
                                if let Some(notify) = &observer {
                                    notify(
                                        "build.progress",
                                        json!({"id":j.id,"stage":stage,"completed":n,"total":total}),
                                    );
                                }
                            }
                        }
                    },
                };
                let options = BuildOptions {
                    codec,
                    bitrate_kbps: bitrate,
                    ..BuildOptions::default()
                };
                let output = if saved_build {
                    host.compile_checked(project, &options, &|publish| {
                        let active = session
                            .lock()
                            .map_err(|_| audivren_compiler::err("HOST_STATE_FAILED"))?;
                        if active.root != root || active.saved_revision != revision {
                            return Err(audivren_compiler::err("STALE_REVISION"));
                        }
                        publish()
                    })
                } else {
                    host.compile(project, &options)
                }
                .map_err(|e| match e.detail {
                    Some(detail) => format!("{}: {detail}", e.code),
                    None => e.code,
                })?;
                Ok(json!(output))
            };
            let result = execute();
            if let Ok(mut slot) = jobs.lock() {
                if let Some(j) = slot.as_mut() {
                    match result {
                        Ok(v) => {
                            j.status = "succeeded".into();
                            j.stage = "complete".into();
                            j.result = Some(v);
                        }
                        Err(e) => {
                            j.status = if cancel.load(Ordering::SeqCst) {
                                "cancelled"
                            } else {
                                "failed"
                            }
                            .into();
                            j.error = Some(e);
                        }
                    }
                    if let Some(notify) = &observer {
                        notify(
                            "build.finished",
                            json!({"id":j.id,"status":j.status,"revision":j.revision}),
                        );
                    }
                }
            }
        });
        Ok(response)
    }
    /// Source files are addressed by known asset UUID or content-addressed hash; builds by immutable version + safe relative path.
    pub fn read_asset(&self, relative: &str) -> Outcome<(Vec<u8>, String)> {
        if let Some(id) = relative.strip_prefix("source/") {
            let (_, a, b) = self.source(id)?;
            let mime = if a["path"].as_str().unwrap_or("").ends_with(".flac") {
                "audio/flac"
            } else {
                "audio/wav"
            };
            return Ok((b, mime.into()));
        }
        if let Some(file_name) = relative.strip_prefix("sources/") {
            let Some((stem, ext)) = file_name.split_once('.') else {
                return Err("INVALID_PATH".into());
            };
            if stem.len() != 64
                || !stem.bytes().all(|c| matches!(c, b'0'..=b'9' | b'a'..=b'f'))
                || !matches!(ext, "wav" | "flac")
            {
                return Err("INVALID_PATH".into());
            }
            let root = lock(&self.session)?.root.clone();
            let path = project_path(&root, relative, false)?;
            let data = read_bounded(&path, MAX_IMPORT)?;
            if sha256(&data) != stem {
                return Err("SOURCE_HASH_MISMATCH".into());
            }
            let mime = if ext == "flac" {
                "audio/flac"
            } else {
                "audio/wav"
            };
            return Ok((data, mime.into()));
        }
        let rest = relative.strip_prefix("build/").ok_or("INVALID_RESOURCE")?;
        let (id, path) = rest.split_once('/').ok_or("INVALID_RESOURCE")?;
        if !leaf(id) {
            return Err("INVALID_PATH".into());
        }
        let root = lock(&self.session)?.root.clone();
        let published = project_path(
            &root,
            &format!(".audivren/builds/{id}/manifest.json"),
            false,
        )?;
        if !published.is_file() {
            return Err("UNKNOWN_BUILD".into());
        }
        let file = project_path(&root, &format!(".audivren/builds/{id}/{path}"), false)?;
        let mime = mime(path);
        Ok((read_bounded(&file, MAX_IMPORT)?, mime.into()))
    }
    pub fn export_to(&self, parent: &Path) -> Outcome<String> {
        self.ensure_idle()?;
        let src = {
            let s = lock(&self.session)?;
            let pointer = project_path(&s.root, ".audivren/builds/current.json", false)?;
            let v: Value = serde_json::from_slice(&read_bounded(&pointer, 4096)?)
                .map_err(|_| "INVALID_BUILD_POINTER")?;
            let id = v["buildId"].as_str().ok_or("INVALID_BUILD_POINTER")?;
            if !leaf(id) {
                return Err("INVALID_PATH".into());
            }
            project_path(&s.root, &format!(".audivren/builds/{id}"), false)?
        };
        let id = src
            .file_name()
            .and_then(|s| s.to_str())
            .ok_or("INVALID_BUILD_POINTER")?;
        let canonical_parent = parent.canonicalize().map_err(|_| "INVALID_PATH")?;
        if canonical_parent.starts_with(&src) {
            return Err("EXPORT_TARGET_INSIDE_SOURCE".into());
        }
        let dst = canonical_parent.join(format!("Audivren-{id}"));
        if dst.exists() {
            return Err("EXPORT_EXISTS".into());
        }
        if let Err(err) = copy_tree(&src, &dst) {
            let _ = fs::remove_dir_all(&dst);
            return Err(err);
        }
        Ok(dst
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("Export")
            .to_string())
    }
    fn create_example(&self) -> Outcome<Value> {
        self.ensure_idle()?;
        let golden = project_path(&self.toolchain, "tests/audio-golden", false)?;
        let root = self.base.join(uuid()?);
        fs::create_dir(&root).map_err(|_| "CREATE_FAILED")?;
        let import_golden = |rel: &str,
                             name: &str,
                             quality: &str,
                             license: &str,
                             with_loop: bool,
                             is_spatial: bool|
         -> Outcome<Value> {
            let src = project_path(&golden, rel, false)?;
            let data = read_bounded(&src, MAX_IMPORT)?;
            let audio = decode_lossless(&data)?;
            let meta = probe(&audio);
            let hash = sha256(&data);
            let dest = format!("sources/{hash}.wav");
            atomic(&root, &dest, &data)?;
            let loop_val = if with_loop {
                json!({"startFrame": 0, "endFrame": meta.frames})
            } else {
                Value::Null
            };
            Ok(json!({
                "uuid": uuid()?,
                "name": name,
                "path": dest,
                "sourceHash": hash,
                "channels": meta.channels,
                "sampleRateHz": meta.sample_rate_hz,
                "frames": meta.frames,
                "loop": loop_val,
                "loadPolicy": "resident",
                "playbackMode": "buffer",
                "qualityClass": quality,
                "licenseRef": license,
                "trimDb": 0,
                "spatial": is_spatial
            }))
        };
        let a_click1 = import_golden(
            "kenney/click1.wav",
            "UI_Click_01.wav",
            "ui",
            "kenney-cc0",
            false,
            false,
        )?;
        let a_click2 = import_golden(
            "kenney/click2.wav",
            "UI_Click_02.wav",
            "ui",
            "kenney-cc0",
            false,
            false,
        )?;
        let a_switch = import_golden(
            "kenney/switch1.wav",
            "SFX_Switch_01.wav",
            "ordinary-sfx",
            "kenney-cc0",
            false,
            false,
        )?;
        let a_loop = import_golden(
            "loop.wav",
            "Amb_Station_Hum.wav",
            "critical-ambience",
            "audivren-golden-cc0",
            true,
            false,
        )?;
        let a_stereo = import_golden(
            "stereo.wav",
            "SFX_Spatial_Ping.wav",
            "critical-sfx",
            "audivren-golden-cc0",
            false,
            true,
        )?;

        let master_id = uuid()?;
        let sfx_id = uuid()?;
        let music_id = uuid()?;
        let ui_id = uuid()?;
        let buses = json!([
            {"uuid": master_id, "name": "Master", "parentId": Value::Null, "gainDb": 0, "mute": false},
            {"uuid": sfx_id, "name": "SFX", "parentId": master_id, "gainDb": 0, "mute": false},
            {"uuid": music_id, "name": "Music", "parentId": master_id, "gainDb": -2, "mute": false},
            {"uuid": ui_id, "name": "UI", "parentId": master_id, "gainDb": -1, "mute": false}
        ]);

        let p_rtpc_id = uuid()?;
        let p_switch_id = uuid()?;
        let p_state_id = uuid()?;
        let params = json!([
            {
                "uuid": p_rtpc_id,
                "name": "RTPC_Distance",
                "type": "rtpc",
                "scope": "global",
                "default": 15,
                "smoothingMs": 80,
                "range": {"min": 0, "max": 100},
                "unit": "m",
                "curve": [
                    {"input": 0, "output": 0},
                    {"input": 35, "output": -6},
                    {"input": 100, "output": -24}
                ]
            },
            {
                "uuid": p_switch_id,
                "name": "Switch_Surface",
                "type": "switch",
                "scope": "emitter",
                "default": "Metal",
                "values": ["Metal", "Stone"],
                "smoothingMs": 0
            },
            {
                "uuid": p_state_id,
                "name": "State_Gameplay",
                "type": "state",
                "scope": "global",
                "default": "Explore",
                "values": ["Explore", "Combat"],
                "smoothingMs": 0
            }
        ]);

        let s_click1 = uuid()?;
        let s_click2 = uuid()?;
        let s_switch = uuid()?;
        let s_loop = uuid()?;
        let s_stereo = uuid()?;
        let s_rand = uuid()?;
        let s_seq = uuid()?;
        let s_layer = uuid()?;
        let s_surf = uuid()?;
        let sounds = json!([
            {"uuid": s_click1, "name": "UI_Click_01", "type": "single", "assetId": a_click1["uuid"], "gainDb": 0, "pitchSemitones": 0, "busId": ui_id, "maxInstances": 8},
            {"uuid": s_click2, "name": "UI_Click_02", "type": "single", "assetId": a_click2["uuid"], "gainDb": 0, "pitchSemitones": 0, "busId": ui_id, "maxInstances": 8},
            {"uuid": s_switch, "name": "SFX_Switch_01", "type": "single", "assetId": a_switch["uuid"], "gainDb": 0, "pitchSemitones": 0, "busId": sfx_id, "maxInstances": 6},
            {"uuid": s_loop, "name": "Amb_Station_Hum", "type": "single", "assetId": a_loop["uuid"], "gainDb": -3, "pitchSemitones": 0, "busId": music_id, "maxInstances": 2, "bindings": [{"parameterId": p_rtpc_id, "target": "gain"}], "stateOffsets": [{"parameterId": p_state_id, "value": "Combat", "gainDb": -6}]},
            {"uuid": s_stereo, "name": "SFX_Spatial_Ping", "type": "single", "assetId": a_stereo["uuid"], "gainDb": 0, "pitchSemitones": 0, "busId": sfx_id, "maxInstances": 8},
            {"uuid": s_rand, "name": "UI_Click_Random", "type": "random", "children": [s_click1, s_click2], "weights": [1, 1], "noRepeat": true, "randomGainDb": {"min": -1.5, "max": 0.5}, "randomPitchSemitones": {"min": -1, "max": 1}, "gainDb": 0, "pitchSemitones": 0, "busId": ui_id, "maxInstances": 8},
            {"uuid": s_seq, "name": "SFX_Combo_Playlist", "type": "sequence", "children": [s_click1, s_click2, s_switch], "gainDb": 0, "pitchSemitones": 0, "busId": sfx_id, "maxInstances": 6},
            {"uuid": s_layer, "name": "SFX_Impact_Layer", "type": "layer", "children": [s_switch, s_stereo], "gainDb": -1, "pitchSemitones": 0, "busId": sfx_id, "maxInstances": 4, "stateOffsets": [{"parameterId": p_state_id, "value": "Combat", "gainDb": 2}]},
            {"uuid": s_surf, "name": "Surface_Step", "type": "switch", "parameterId": p_switch_id, "branches": [{"value": "Metal", "soundId": s_switch}, {"value": "Stone", "soundId": s_click1}], "gainDb": 0, "pitchSemitones": 0, "busId": sfx_id, "maxInstances": 6}
        ]);

        let e_click = uuid()?;
        let e_step = uuid()?;
        let e_combo = uuid()?;
        let e_hum = uuid()?;
        let e_ping = uuid()?;
        let events = json!([
            {"uuid": e_click, "uniqueName": "ui.confirm", "busId": ui_id, "actions": [{"op": "play", "soundId": s_rand}], "priority": 50, "maxInstances": 8, "cooldownMs": 20},
            {"uuid": e_step, "uniqueName": "sfx.footstep", "busId": sfx_id, "actions": [{"op": "play", "soundId": s_surf}], "priority": 50, "maxInstances": 8, "cooldownMs": 0},
            {"uuid": e_combo, "uniqueName": "sfx.combo_hit", "busId": sfx_id, "actions": [
                {"op": "play", "soundId": s_seq, "fadeInMs": 10},
                {"op": "play", "soundId": s_layer, "delayMs": 120, "fadeInMs": 25},
                {"op": "setGain", "target": "bus", "busId": music_id, "gainDb": -6, "fadeMs": 150},
                {"op": "play", "soundId": s_stereo, "delayMs": 40, "fadeInMs": 15, "after": {"index": 1, "on": "end"}},
                {"op": "setGain", "target": "bus", "busId": music_id, "gainDb": 0, "fadeMs": 250, "after": {"index": 3, "on": "end"}}
            ], "priority": 50, "maxInstances": 6, "cooldownMs": 0},
            {"uuid": e_hum, "uniqueName": "amb.station_hum", "busId": music_id, "actions": [{"op": "play", "soundId": s_loop, "loop": true, "fadeInMs": 120}], "priority": 50, "maxInstances": 2, "cooldownMs": 0},
            {"uuid": e_ping, "uniqueName": "sfx.spatial_ping", "busId": sfx_id, "actions": [{"op": "play", "soundId": s_stereo}], "priority": 50, "maxInstances": 8, "cooldownMs": 0}
        ]);

        let bank_gameplay = uuid()?;
        let bank_atmo = uuid()?;
        let banks = json!([
            {
                "uuid": bank_gameplay,
                "name": "Bank_Gameplay",
                "entryEvents": [e_click, e_step, e_combo],
                "dynamicKeep": [],
                "dependencies": [],
                "budgetBytes": 64 * 1024 * 1024,
                "unloadPolicy": "stop"
            },
            {
                "uuid": bank_atmo,
                "name": "Bank_Atmosphere",
                "entryEvents": [e_hum, e_ping],
                "dynamicKeep": [],
                "dependencies": [],
                "budgetBytes": 64 * 1024 * 1024,
                "unloadPolicy": "stop"
            }
        ]);

        let work_units = json!([
            {"uuid": uuid()?, "name": "WU_Gameplay", "objects": [a_click1["uuid"], a_click2["uuid"], a_switch["uuid"], s_click1, s_click2, s_switch, s_rand, s_seq, s_layer, s_surf, e_click, e_step, e_combo, bank_gameplay], "dependencies": []},
            {"uuid": uuid()?, "name": "WU_Atmosphere", "objects": [a_loop["uuid"], a_stereo["uuid"], s_loop, s_stereo, e_hum, e_ping, bank_atmo], "dependencies": []}
        ]);

        let licenses = json!([
            {"id": "kenney-cc0", "name": "Kenney UI Audio", "rights": "redistributable", "source": "Kenney.nl CC0 1.0 Universal"},
            {"id": "audivren-golden-cc0", "name": "Audivren Test Signals", "rights": "redistributable", "source": "Audivren synthetic WAV fixtures (CC0 1.0)"}
        ]);

        let mut project = json!({
            "schemaVersion": 1,
            "projectId": uuid()?,
            "name": "Station_01",
            "settings": {"sampleRateHz": 48000, "maxContainerDepth": 16},
            "registry": {"nextId": 1, "entries": []},
            "workUnits": work_units,
            "assets": [a_click1, a_click2, a_switch, a_loop, a_stereo],
            "sounds": sounds,
            "events": events,
            "params": params,
            "buses": buses,
            "banks": banks,
            "licenses": licenses
        });
        synchronize_registry(&mut project).map_err(|e| e.code)?;
        let data = bytes(&project)?;
        validate_document(DocumentKind::Project, &data).map_err(|_| "INVALID_PROJECT")?;
        atomic(&root, "project.audivren.json", &data)?;
        *lock(&self.session)? = Session {
            root,
            project,
            revision: 1,
            saved_revision: 1,
        };
        Ok(json!(self.snapshot()?))
    }
}
fn describe_import(name: &str, data: &[u8]) -> Outcome<Value> {
    if data.len() as u64 > MAX_IMPORT {
        return Err("INPUT_TOO_LARGE".into());
    }
    let extension = name.rsplit('.').next().unwrap_or("").to_ascii_lowercase();
    if !["wav", "flac"].contains(&extension.as_str()) {
        return Err("LOSSLESS_WAV_FLAC_REQUIRED".into());
    }
    let audio = decode_lossless(data)?;
    let metadata = probe(&audio);
    let hash = sha256(data);
    let path = format!("sources/{hash}.{extension}");
    Ok(
        json!({"asset":{"uuid":uuid()?,"name":name.rsplit(['/', '\\']).next().unwrap_or("Audio"),"path":path,"sourceHash":hash,"channels":metadata.channels,"sampleRateHz":metadata.sample_rate_hz,"frames":metadata.frames,"loop":null,"loadPolicy":if metadata.duration_sec>30.0{"media"}else{"on-demand"},"playbackMode":if metadata.duration_sec>30.0{"media"}else{"buffer"},"qualityClass":if metadata.duration_sec>30.0{"music"}else{"ordinary-sfx"},"licenseRef":"owner-import-unreviewed","trimDb":0,"spatial":false},"probe":metadata}),
    )
}
fn store_source(root: &Path, asset: &Value, data: &[u8]) -> Outcome<()> {
    let path = asset["path"].as_str().ok_or("INVALID_PATH")?;
    let hash = asset["sourceHash"].as_str().ok_or("SOURCE_HASH_MISMATCH")?;
    if sha256(data) != hash {
        return Err("SOURCE_HASH_MISMATCH".into());
    }
    if let Ok(existing) = project_path(root, path, false) {
        if sha256(&read_bounded(&existing, MAX_IMPORT)?) != hash {
            return Err("SOURCE_HASH_MISMATCH".into());
        }
    } else {
        atomic(root, path, data)?;
    }
    Ok(())
}

fn copy_tree(src: &Path, dst: &Path) -> Outcome<()> {
    fs::create_dir(dst).map_err(|_| "EXPORT_FAILED")?;
    for item in fs::read_dir(src).map_err(|_| "EXPORT_FAILED")? {
        let entry = item.map_err(|_| "EXPORT_FAILED")?;
        let kind = entry.file_type().map_err(|_| "EXPORT_FAILED")?;
        if kind.is_symlink() {
            return Err("SYMLINK_REJECTED".into());
        }
        let to = dst.join(entry.file_name());
        if kind.is_dir() {
            copy_tree(&entry.path(), &to)?;
        } else if kind.is_file() {
            fs::copy(entry.path(), to).map_err(|_| "EXPORT_FAILED")?;
        } else {
            return Err("INVALID_FILE".into());
        }
    }
    Ok(())
}
pub fn mime(path: &str) -> &'static str {
    match path.rsplit('.').next().unwrap_or("") {
        "html" => "text/html; charset=utf-8",
        "js" => "text/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "txt" => "text/plain; charset=utf-8",
        "pdf" => "application/pdf",
        "woff2" => "font/woff2",
        "json" => "application/json; charset=utf-8",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "ico" => "image/x-icon",
        "opus" => "audio/ogg; codecs=opus",
        "wav" => "audio/wav",
        "flac" => "audio/flac",
        _ => "application/octet-stream",
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::AtomicU64;

    static SEQ: AtomicU64 = AtomicU64::new(0);

    fn temp_host() -> (StudioHost, PathBuf) {
        let repo = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("../..")
            .canonicalize()
            .unwrap();
        let dir = std::env::temp_dir().join(format!(
            "audivren-studio-test-{}-{}",
            std::process::id(),
            SEQ.fetch_add(1, Ordering::SeqCst)
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let host = StudioHost::new(dir.join("projects"), repo.clone(), dir.join("export")).unwrap();
        (host, dir)
    }

    #[test]
    fn example_project_peaks_save_and_recovery_work() {
        let (host, dir) = temp_host();
        let snap = host.call(Request::ProjectExample).unwrap();
        assert_eq!(snap["projectName"], "Station_01");
        assert_eq!(snap["revision"], 1);
        assert!(snap["missingAssets"].as_array().unwrap().is_empty());

        let asset_id = snap["project"]["assets"][0]["uuid"]
            .as_str()
            .unwrap()
            .to_string();
        let peaks = host
            .call(Request::MediaPeaks {
                asset_id: asset_id.clone(),
                path: None,
                source_hash: None,
            })
            .unwrap();
        assert!(peaks["bins"].as_u64().unwrap() >= 1);
        // Second call reads peak cache
        let peaks2 = host
            .call(Request::MediaPeaks {
                asset_id: asset_id.clone(),
                path: None,
                source_hash: None,
            })
            .unwrap();
        assert_eq!(peaks["sourceHash"], peaks2["sourceHash"]);

        // Stale revision rejected
        let mut edited = snap["project"].clone();
        edited["name"] = json!("Station_Edited");
        assert_eq!(
            host.call(Request::ProjectSave {
                project: edited.clone(),
                revision: 99,
                autosave: false,
            })
            .unwrap_err(),
            "STALE_REVISION"
        );

        // Autosave creates recovery without overwriting project.audivren.json
        let auto_snap = host
            .call(Request::ProjectSave {
                project: edited.clone(),
                revision: 1,
                autosave: true,
            })
            .unwrap();
        assert_eq!(auto_snap["recoveryAvailable"], true);
        assert_eq!(auto_snap["revision"], 2);

        // Recover loads autosave
        let rec = host.call(Request::ProjectRecover).unwrap();
        assert_eq!(rec["projectName"], "Station_Edited");

        // Asset reading works for known source and rejects traversal
        let (wav, content_type) = host.read_asset(&format!("source/{asset_id}")).unwrap();
        assert!(!wav.is_empty());
        assert_eq!(content_type, "audio/wav");
        assert!(host.read_asset("build/../project.audivren.json").is_err());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn discarding_the_current_draft_removes_only_its_recovery_file() {
        let dir = std::env::temp_dir().join(format!("audivren-discard-{}", uuid().unwrap()));
        let host = StudioHost::new(dir.clone(), dir.clone(), dir.clone()).unwrap();
        let saved = host.snapshot().unwrap();
        let saved_id = saved.project["projectId"].as_str().unwrap();
        let mut edited = saved.project.clone();
        edited["name"] = json!("Unsaved title");
        let auto = host
            .call(Request::ProjectSave {
                project: edited,
                revision: saved.revision,
                autosave: true,
            })
            .unwrap();
        let draft_revision = auto["revision"].as_u64().unwrap();

        assert_eq!(
            host.discard_autosave(saved_id, saved.revision),
            Err("STALE_REVISION".into())
        );
        assert_eq!(
            host.discard_autosave("different-project", draft_revision),
            Err("STALE_REVISION".into())
        );
        assert!(host.snapshot().unwrap().recovery_available);
        host.discard_autosave(saved_id, draft_revision).unwrap();
        host.discard_autosave(saved_id, draft_revision).unwrap();
        let reopened = StudioHost::new(dir.clone(), dir.clone(), dir.clone())
            .unwrap()
            .snapshot()
            .unwrap();
        assert_eq!(reopened.project, saved.project);
        assert!(!reopened.recovery_available);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn corrupted_default_project_quarantined_recovery_clears_autosave_and_export_guards_recursion()
    {
        // 1. Corrupted Untitled/project.audivren.json is quarantined on startup instead of bricking launch
        let repo = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("../..")
            .canonicalize()
            .unwrap();
        let dir = std::env::temp_dir().join(format!(
            "audivren-studio-corrupt-{}-{}",
            std::process::id(),
            SEQ.fetch_add(1, Ordering::SeqCst)
        ));
        let _ = fs::remove_dir_all(&dir);
        let untitled = dir.join("projects/Untitled");
        fs::create_dir_all(&untitled).unwrap();
        fs::write(untitled.join("project.audivren.json"), b"{broken json!!!").unwrap();

        let host = StudioHost::new(dir.join("projects"), repo, dir.join("export")).unwrap();
        assert!(untitled.join("project.audivren.json").is_file());
        let has_quarantined = fs::read_dir(&untitled)
            .unwrap()
            .filter_map(|e| e.ok())
            .any(|e| e.file_name().to_string_lossy().contains(".corrupt."));
        assert!(has_quarantined, "expected corrupt project quarantine copy");

        // 2. ProjectRecover persists recovered state, writes recovery.previous.json, and removes autosave.json
        let snap = host.call(Request::ProjectExample).unwrap();
        let mut edited = snap["project"].clone();
        edited["name"] = json!("Recovered_Station");
        host.call(Request::ProjectSave {
            project: edited,
            revision: 1,
            autosave: true,
        })
        .unwrap();
        let rec = host.call(Request::ProjectRecover).unwrap();
        assert_eq!(rec["projectName"], "Recovered_Station");
        assert_eq!(rec["recoveryAvailable"], false);

        // 3. Unicode display name import preserves UTF-8 filename cleanly
        let wav_bytes = include_bytes!("../../../tests/audio-golden/loop.wav");
        let imported = host.import_bytes("脚步声_C#4.wav", wav_bytes).unwrap();
        assert_eq!(imported["asset"]["name"], "脚步声_C#4.wav");

        // 4. export_to rejects destination inside build source directory
        let project_root = host.session.lock().unwrap().root.clone();
        let build_dir = project_root.join(".audivren/builds/build-test");
        let nested_dir = build_dir.join("nested");
        fs::create_dir_all(&nested_dir).unwrap();
        fs::write(build_dir.join("index.html"), b"ok").unwrap();
        fs::write(
            project_root.join(".audivren/builds/current.json"),
            serde_json::to_vec(&json!({ "buildId": "build-test" })).unwrap(),
        )
        .unwrap();
        assert_eq!(
            host.export_to(&nested_dir).unwrap_err(),
            "EXPORT_TARGET_INSIDE_SOURCE"
        );

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn converts_asset_channels_losslessly_and_preserves_spatial_defaults() {
        let (host, dir) = temp_host();
        let snap = host.call(Request::ProjectExample).unwrap();
        let assets = snap["project"]["assets"].as_array().unwrap();
        let click = assets
            .iter()
            .find(|a| a["name"] == "UI_Click_01.wav")
            .unwrap();
        let spatial_ping = assets
            .iter()
            .find(|a| a["name"] == "SFX_Spatial_Ping.wav")
            .unwrap();
        assert_eq!(click["spatial"], false);
        assert_eq!(spatial_ping["spatial"], true);
        assert_eq!(spatial_ping["channels"], 2);

        // Convert 2ch Stereo -> 1ch Mono (Average)
        let orig_path = spatial_ping["path"].as_str().unwrap().to_string();
        let orig_hash = spatial_ping["sourceHash"].as_str().unwrap().to_string();
        let mono = host
            .call(Request::MediaConvertChannels {
                path: orig_path.clone(),
                source_hash: orig_hash.clone(),
                target_channels: 1,
                mode: Some(ChannelMixMode::Average),
            })
            .unwrap();
        assert_eq!(mono["channels"], 1);
        assert_eq!(mono["frames"], spatial_ping["frames"]);
        let mono_path = mono["path"].as_str().unwrap().to_string();
        let mono_hash = mono["sourceHash"].as_str().unwrap().to_string();
        assert_ne!(mono_hash, orig_hash);

        // Converted file is immediately readable via content-addressed path AND peaks, while original stays intact for Undo
        let (mono_wav, mime) = host.read_asset(&mono_path).unwrap();
        assert_eq!(mime, "audio/wav");
        assert_eq!(sha256(&mono_wav), mono_hash);
        let (orig_wav, _) = host.read_asset(&orig_path).unwrap();
        assert_eq!(sha256(&orig_wav), orig_hash);
        let mono_peaks = host
            .call(Request::MediaPeaks {
                asset_id: spatial_ping["uuid"].as_str().unwrap().to_string(),
                path: Some(mono_path.clone()),
                source_hash: Some(mono_hash.clone()),
            })
            .unwrap();
        assert_eq!(mono_peaks["channels"].as_array().unwrap().len(), 1);

        // Convert 1ch Mono -> 2ch Stereo (DualMono)
        let back_stereo = host
            .call(Request::MediaConvertChannels {
                path: mono_path,
                source_hash: mono_hash,
                target_channels: 2,
                mode: Some(ChannelMixMode::DualMono),
            })
            .unwrap();
        assert_eq!(back_stereo["channels"], 2);
        assert_eq!(back_stereo["frames"], spatial_ping["frames"]);

        // Media asset rejects spatial=true in validator
        let mut invalid = snap["project"].clone();
        invalid["assets"][0]["loadPolicy"] = json!("media");
        invalid["assets"][0]["playbackMode"] = json!("media");
        invalid["assets"][0]["spatial"] = json!(true);
        let validation = host
            .call(Request::ProjectValidate { project: invalid })
            .unwrap();
        assert_eq!(validation["valid"], false);

        // ProjectValidate synchronizes registry on unsaved session drafts so new objects pass without false /registry failures
        let mut draft_with_new_state = snap["project"].clone();
        draft_with_new_state["params"]
            .as_array_mut()
            .unwrap()
            .push(json!({
                "uuid": "00000000-0000-4000-8000-000000000998",
                "name": "State_Unsaved",
                "type": "state",
                "scope": "global",
                "smoothingMs": 150,
                "default": "Off",
                "values": ["Off", "On"]
            }));
        let draft_validation = host
            .call(Request::ProjectValidate {
                project: draft_with_new_state,
            })
            .unwrap();
        assert_eq!(draft_validation["valid"], true);

        // MediaPeaks & MediaConvertChannels accept valid custom relative paths outside `sources/` and no-op same-channel requests
        let project_root = host.session.lock().unwrap().root.clone();
        fs::create_dir_all(project_root.join("audio")).unwrap();
        let src_bytes =
            fs::read(project_root.join(spatial_ping["path"].as_str().unwrap())).unwrap();
        let custom_hash = sha256(&src_bytes);
        fs::write(project_root.join("audio/custom.wav"), &src_bytes).unwrap();
        let custom_peaks = host
            .call(Request::MediaPeaks {
                asset_id: spatial_ping["uuid"].as_str().unwrap().into(),
                path: Some("audio/custom.wav".into()),
                source_hash: Some(custom_hash.clone()),
            })
            .unwrap();
        assert_eq!(custom_peaks["sourceHash"], custom_hash);
        let noop_convert = host
            .call(Request::MediaConvertChannels {
                path: "audio/custom.wav".into(),
                source_hash: custom_hash.clone(),
                target_channels: 2,
                mode: Some(ChannelMixMode::DualMono),
            })
            .unwrap();
        assert_eq!(noop_convert["path"], "audio/custom.wav");
        assert_eq!(noop_convert["sourceHash"], custom_hash);

        let _ = fs::remove_dir_all(&dir);
    }
}
