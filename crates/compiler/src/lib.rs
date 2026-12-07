//! AOT data/asset compiler. Host capabilities are explicit; no shell or network.
mod files;
pub mod registry;
use audivren_media::{
    build_with_toolchain, project_path, read_bounded, sha256, BuildRequest, Codec, LoopFrames,
};
use audivren_project::{validate_bank_against_manifest, validate_document, DocumentKind};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::{BTreeMap, BTreeSet},
    fs,
    path::Path,
    sync::atomic::{AtomicBool, Ordering},
};
pub type Outcome<T> = Result<T, BuildError>;
#[derive(Debug, Serialize)]
pub struct BuildError {
    pub code: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detail: Option<String>,
}
pub fn err(code: &str) -> BuildError {
    BuildError {
        code: code.to_string(),
        detail: None,
    }
}
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(default, rename_all = "camelCase", deny_unknown_fields)]
pub struct BuildOptions {
    pub output_dir: String,
    pub codec: String,
    pub bitrate_kbps: u16,
    pub max_file_bytes: u64,
    pub max_files: usize,
}
impl Default for BuildOptions {
    fn default() -> Self {
        Self {
            output_dir: ".audivren/builds".into(),
            codec: "opus".into(),
            bitrate_kbps: 256,
            max_file_bytes: 26214400,
            max_files: 20000,
        }
    }
}
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildOutput {
    pub build_id: String,
    pub relative_path: String,
    pub project: Value,
    pub report: Value,
}
pub struct CompilerHost<'a> {
    pub project_root: &'a Path,
    pub toolchain_root: &'a Path,
    pub cancelled: &'a AtomicBool,
    /// Trusted complete-site files supplied by the application, never arbitrary UI paths.
    pub site_files: &'a BTreeMap<String, Vec<u8>>,
    pub progress: &'a dyn Fn(&str, usize, usize),
}
fn array<'a>(value: &'a Value, field: &str) -> &'a [Value] {
    value[field].as_array().map(Vec::as_slice).unwrap_or(&[])
}
fn text(value: &Value) -> &str {
    value.as_str().unwrap_or("")
}
fn json_bytes(value: &impl Serialize) -> Outcome<Vec<u8>> {
    serde_json::to_vec_pretty(value).map_err(|_| err("SERIALIZE_FAILED"))
}
fn validate(kind: DocumentKind, value: &Value) -> Outcome<()> {
    validate_document(kind, &json_bytes(value)?).map_err(|issues| BuildError {
        code: "INVALID_PROJECT_OR_IR".into(),
        detail: issues.first().map(|i| {
            if i.path.is_empty() {
                format!("{}: {}", i.code, i.detail)
            } else {
                format!("{}: {} ({})", i.code, i.detail, i.path)
            }
        }),
    })
}

/// Computes the exact set of reachable action indices from On Event roots (excluding unwired nodes and disconnected islands).
fn reachable_action_indices(actions: &[Value]) -> Vec<usize> {
    let mut legacy_gate: Option<usize> = None;
    let mut children = vec![Vec::new(); actions.len()];
    let mut queue = Vec::new();
    let mut visited = vec![false; actions.len()];
    for (idx, a) in actions.iter().enumerate() {
        if a["unwired"] == true {
            continue;
        }
        let parent = a["after"]["index"]
            .as_u64()
            .map(|i| i as usize)
            .or(legacy_gate);
        if let Some(parent) = parent {
            if let Some(branch) = children.get_mut(parent) {
                branch.push(idx);
            }
        } else {
            visited[idx] = true;
            queue.push(idx);
        }
        if a["op"] == "delay" {
            legacy_gate = Some(idx);
        }
    }
    while let Some(parent) = queue.pop() {
        for &child in &children[parent] {
            if !visited[child] {
                visited[child] = true;
                queue.push(child);
            }
        }
    }
    (0..actions.len()).filter(|&i| visited[i]).collect()
}
fn id(ids: &BTreeMap<String, u32>, value: &Value) -> Outcome<u32> {
    ids.get(text(value))
        .copied()
        .ok_or_else(|| err("UNKNOWN_ID"))
}
fn sorted(mut values: Vec<Value>) -> Value {
    values.sort_by_key(|v| v["id"].as_u64().unwrap_or(0));
    json!(values)
}
fn reached_sound(
    key: &str,
    sounds: &BTreeMap<String, Value>,
    reached: &mut BTreeSet<String>,
    assets: &mut BTreeSet<String>,
) -> Outcome<()> {
    if !reached.insert(key.to_string()) {
        return Ok(());
    }
    let sound = sounds.get(key).ok_or_else(|| err("UNKNOWN_ID"))?;
    if sound["type"] == "single" {
        assets.insert(text(&sound["assetId"]).to_string());
    } else if sound["type"] == "switch" {
        for branch in array(sound, "branches") {
            reached_sound(text(&branch["soundId"]), sounds, reached, assets)?;
        }
    } else {
        for child in array(sound, "children") {
            reached_sound(text(child), sounds, reached, assets)?;
        }
    }
    Ok(())
}
#[derive(Default)]
struct BankClosure {
    assets: BTreeSet<String>,
    events: BTreeSet<String>,
    sounds: BTreeSet<String>,
}

fn bank_closures(
    project: &Value,
    sounds: &BTreeMap<String, Value>,
) -> Outcome<BTreeMap<String, BankClosure>> {
    let events: BTreeMap<_, _> = array(project, "events")
        .iter()
        .map(|e| (text(&e["uuid"]).to_string(), e.clone()))
        .collect();
    let mut closures = BTreeMap::new();
    for bank in array(project, "banks") {
        let mut bank_sounds = BTreeSet::new();
        let mut bank_assets: BTreeSet<_> = array(bank, "dynamicKeep")
            .iter()
            .map(|v| text(v).to_string())
            .collect();
        let mut bank_events = BTreeSet::new();
        for uuid in array(bank, "entryEvents") {
            let key = text(uuid);
            let event = events.get(key).ok_or_else(|| err("UNKNOWN_ID"))?;
            bank_events.insert(key.to_string());
            let actions = array(event, "actions");
            for idx in reachable_action_indices(actions) {
                let action = &actions[idx];
                if action["op"] == "play" {
                    reached_sound(
                        text(&action["soundId"]),
                        sounds,
                        &mut bank_sounds,
                        &mut bank_assets,
                    )?;
                }
            }
        }
        closures.insert(
            text(&bank["uuid"]).to_owned(),
            BankClosure {
                assets: bank_assets,
                events: bank_events,
                sounds: bank_sounds,
            },
        );
    }
    Ok(closures)
}

fn pcm_bytes(asset: &Value, rate: u64) -> u64 {
    let frames = asset["frames"].as_u64().unwrap_or(0);
    let source_rate = asset["sampleRateHz"].as_u64().unwrap_or(1);
    let resampled = (u128::from(frames) * u128::from(rate)).div_ceil(u128::from(source_rate));
    u64::try_from((resampled + 2) * u128::from(asset["channels"].as_u64().unwrap_or(1)) * 4)
        .unwrap_or(u64::MAX)
}

/// Read-only preflight of an authoring revision. Actual encoded identity is known after build.
pub fn preflight(mut project: Value, codec: &str) -> Outcome<Value> {
    if !matches!(codec, "opus" | "pcm") {
        return Err(err("INVALID_BUILD_OPTIONS"));
    }
    audivren_project::normalize_safe_integers(&mut project);
    registry::synchronize_registry(&mut project)?;
    validate(DocumentKind::Project, &project)?;
    let sounds = array(&project, "sounds")
        .iter()
        .map(|s| (text(&s["uuid"]).to_owned(), s.clone()))
        .collect();
    let closures = bank_closures(&project, &sounds)?;
    let assets: BTreeMap<_, _> = array(&project, "assets")
        .iter()
        .map(|a| (text(&a["uuid"]), a))
        .collect();
    let rights: BTreeMap<_, _> = array(&project, "licenses")
        .iter()
        .map(|r| (text(&r["id"]), text(&r["rights"])))
        .collect();
    let banks: BTreeMap<_, _> = array(&project, "banks")
        .iter()
        .map(|b| (text(&b["uuid"]), b))
        .collect();
    let rate = project["settings"]["sampleRateHz"]
        .as_u64()
        .unwrap_or(48000);
    let mut reached = BTreeSet::new();
    let mut reports = Vec::new();
    for bank in array(&project, "banks") {
        let uuid = text(&bank["uuid"]);
        let own = &closures[uuid];
        reached.extend(own.assets.iter().cloned());
        let mut scene = BTreeSet::new();
        let mut visited = BTreeSet::new();
        let mut stack = vec![uuid];
        while let Some(next) = stack.pop() {
            if visited.insert(next) {
                scene.extend(closures[next].assets.iter().cloned());
                stack.extend(array(banks[next], "dependencies").iter().map(text));
            }
        }
        let totals = |ids: &BTreeSet<String>| {
            let mut estimates = BTreeMap::new();
            for key in ids {
                let a = assets[key.as_str()];
                if a["playbackMode"] == "media" {
                    continue;
                }
                let variant = if a["loop"].is_null() { codec } else { "pcm" };
                let entry = estimates
                    .entry((text(&a["sourceHash"]), variant))
                    .or_insert((0, false));
                entry.0 = entry.0.max(pcm_bytes(a, rate));
                entry.1 |= a["loadPolicy"] == "resident";
            }
            estimates
                .values()
                .fold((0u64, 0u64), |(resident, demand), &(n, pinned)| {
                    if pinned {
                        (resident.saturating_add(n), demand)
                    } else {
                        (resident, demand.saturating_add(n))
                    }
                })
        };
        let (resident, demand) = totals(&own.assets);
        let (scene_resident, scene_demand) = totals(&scene);
        let budget = bank["budgetBytes"].as_u64().unwrap_or(0);
        reports.push(json!({
            "uuid": uuid, "name": bank["name"], "unloadPolicy": bank["unloadPolicy"],
            "eventIds": own.events, "soundIds": own.sounds, "assetIds": own.assets,
            "eventCount": own.events.len(), "assetCount": own.assets.len(),
            "mediaAssetCount": own.assets.iter().filter(|key| assets[key.as_str()]["playbackMode"] == "media").count(),
            "residentPcmBytes": resident, "onDemandPcmBytes": demand, "totalBufferPcmBytes": resident.saturating_add(demand),
            "sceneResidentPcmBytes": scene_resident, "sceneAllPreparedPcmBytes": scene_resident.saturating_add(scene_demand),
            "budgetBytes": budget, "utilization": resident as f64 / budget.max(1) as f64,
            "overBudget": resident > budget
        }));
    }
    let mut unused = Vec::new();
    let mut prohibited = Vec::new();
    let mut unreviewed = Vec::new();
    for (key, a) in assets {
        let row = json!({"uuid":key,"path":a["path"],"licenseRef":a["licenseRef"],"playbackMode":a["playbackMode"]});
        if !reached.contains(key) {
            unused.push(row);
            continue;
        }
        match rights.get(text(&a["licenseRef"])).copied() {
            Some("redistributable") => {}
            Some("prohibited") => prohibited.push(row),
            _ => unreviewed.push(row),
        }
    }
    Ok(
        json!({"banks":reports,"unusedAssets":unused,"prohibitedLicenses":prohibited,"unreviewedLicenses":unreviewed,"estimateBasis":"source-hash and planned codec; exact target hashes in build report"}),
    )
}

fn map_entity(value: &Value, ids: &BTreeMap<String, u32>) -> Outcome<Value> {
    let allowed = [
        "type",
        "gainDb",
        "pitchSemitones",
        "assetId",
        "children",
        "weights",
        "noRepeat",
        "randomGainDb",
        "randomPitchSemitones",
        "uniqueName",
        "actions",
        "busId",
        "priority",
        "maxInstances",
        "cooldownMs",
        "name",
        "parentId",
        "mute",
        "default",
        "scope",
        "smoothingMs",
        "values",
        "range",
        "unit",
        "curve",
        "bindings",
        "stateOffsets",
        "parameterId",
        "branches",
    ];
    let mut v = json!({});
    let object = v.as_object_mut().unwrap();
    for key in allowed {
        if let Some(item) = value.get(key) {
            object.insert(key.into(), item.clone());
        }
    }
    object.insert("id".into(), json!(id(ids, &value["uuid"])?));
    for key in ["assetId", "busId", "soundId", "parentId", "parameterId"] {
        if let Some(value) = object.get_mut(key).filter(|v| !v.is_null()) {
            *value = json!(id(ids, value)?);
        }
    }
    if let Some(children) = object.get_mut("children").and_then(Value::as_array_mut) {
        for child in children {
            *child = json!(id(ids, child)?);
        }
    }
    if let Some(branches) = object.get_mut("branches").and_then(Value::as_array_mut) {
        for branch in branches {
            let source = branch.clone();
            *branch = json!({"value":source["value"],"soundId":id(ids,&source["soundId"])?});
        }
    }
    if let Some(bindings) = object.get_mut("bindings").and_then(Value::as_array_mut) {
        for binding in bindings {
            let source = binding.clone();
            *binding =
                json!({"parameterId":id(ids,&source["parameterId"])?,"target":source["target"]});
        }
    }
    if let Some(offsets) = object.get_mut("stateOffsets").and_then(Value::as_array_mut) {
        let mut active_groups = BTreeSet::new();
        for offset in offsets.iter() {
            if offset["gainDb"].as_f64().unwrap_or(0.0) != 0.0 {
                active_groups.insert(text(&offset["parameterId"]).to_string());
            }
        }
        let mut mapped = Vec::with_capacity(offsets.len());
        for offset in offsets.iter() {
            if !active_groups.contains(text(&offset["parameterId"])) {
                continue;
            }
            mapped.push(json!({
                "parameterId": id(ids, &offset["parameterId"])?,
                "value": offset["value"],
                "gainDb": offset["gainDb"]
            }));
        }
        *offsets = mapped;
    }
    if let Some(actions) = object.get_mut("actions").and_then(Value::as_array_mut) {
        let kept = reachable_action_indices(actions);
        let mut remap = BTreeMap::new();
        for (new_idx, &old_idx) in kept.iter().enumerate() {
            remap.insert(old_idx, new_idx);
        }
        let mut compiled = Vec::with_capacity(kept.len().max(1));
        for &old_idx in &kept {
            let source = &actions[old_idx];
            let mut action = match text(&source["op"]) {
                "play" => json!({"op":"play","soundId":source["soundId"]}),
                "delay" => json!({"op":"delay","ms":source["ms"]}),
                "stopSelf" => json!({"op":"stopSelf","fadeMs":source["fadeMs"]}),
                "setGain" => {
                    let mut obj = json!({"op":"setGain","target":source["target"],"gainDb":source["gainDb"],"fadeMs":source["fadeMs"]});
                    if source["target"] == "bus" {
                        if let Some(bus) = source.get("busId").filter(|v| !v.is_null()) {
                            obj["busId"] = json!(id(ids, bus)?);
                        }
                    }
                    obj
                }
                "setState" => {
                    json!({"op":"setState","parameterId":id(ids,&source["parameterId"])?,"value":source["value"]})
                }
                "setRTPC" => {
                    json!({"op":"setRTPC","parameterId":id(ids,&source["parameterId"])?,"value":source["value"]})
                }
                _ => return Err(err("INVALID_ACTION")),
            };
            if source["op"] == "play" {
                if let Some(l) = source.get("loop").filter(|v| !v.is_null()) {
                    action["loop"] = l.clone();
                }
                if let Some(f) = source.get("fadeInMs").filter(|v| !v.is_null()) {
                    action["fadeInMs"] = f.clone();
                }
            }
            if let Some(d) = source.get("delayMs").filter(|v| !v.is_null()) {
                action["delayMs"] = d.clone();
            }
            if let Some(after) = source.get("after").filter(|v| !v.is_null()) {
                let old_parent = after["index"]
                    .as_u64()
                    .ok_or_else(|| err("INVALID_ACTION"))?
                    as usize;
                let new_parent = *remap
                    .get(&old_parent)
                    .ok_or_else(|| err("INVALID_ACTION"))?;
                action["after"] = json!({"index": new_parent, "on": after["on"]});
            }
            if let Some(sound) = action.get_mut("soundId") {
                *sound = json!(id(ids, sound)?);
            }
            compiled.push(action);
        }
        if compiled.is_empty() {
            compiled.push(json!({"op":"delay","ms":0}));
        }
        *actions = compiled;
    }
    Ok(v)
}
type PublicationGuard<'a> = dyn Fn(&dyn Fn() -> Outcome<()>) -> Outcome<()> + 'a;

impl CompilerHost<'_> {
    fn cancel(&self) -> Outcome<()> {
        if self.cancelled.load(Ordering::Relaxed) {
            Err(err("CANCELLED"))
        } else {
            Ok(())
        }
    }
    pub fn compile_file(&self, project_file: &str, options: &BuildOptions) -> Outcome<BuildOutput> {
        let bytes = files::checked_read(
            self.project_root,
            project_file,
            audivren_project::MAX_DOCUMENT_BYTES as u64,
        )?;
        let project = serde_json::from_slice(&bytes).map_err(|_| err("INVALID_PROJECT"))?;
        self.compile_inner(project, options, Some(project_file), None)
    }
    pub fn compile(&self, project: Value, options: &BuildOptions) -> Outcome<BuildOutput> {
        self.compile_inner(project, options, None, None)
    }
    pub fn compile_checked(
        &self,
        project: Value,
        options: &BuildOptions,
        guard: &PublicationGuard<'_>,
    ) -> Outcome<BuildOutput> {
        self.compile_inner(project, options, None, Some(guard))
    }
    fn compile_inner(
        &self,
        mut project: Value,
        options: &BuildOptions,
        project_file: Option<&str>,
        publication_guard: Option<&PublicationGuard<'_>>,
    ) -> Outcome<BuildOutput> {
        self.cancel()?;
        if !["pcm", "opus"].contains(&options.codec.as_str())
            || !(32..=320).contains(&options.bitrate_kbps)
            || options.max_files == 0
            || options.max_files > 20000
            || options.max_file_bytes == 0
            || options.max_file_bytes > 26214400
        {
            return Err(err("INVALID_BUILD_OPTIONS"));
        }
        if json_bytes(&project)?.len() > audivren_project::MAX_DOCUMENT_BYTES {
            return Err(err("PROJECT_TOO_LARGE"));
        }
        let lock_parent =
            project_path(self.project_root, ".audivren", true).map_err(|_| err("INVALID_PATH"))?;
        let lock_path = lock_parent.join("compiler.lock");
        if fs::symlink_metadata(&lock_path)
            .is_ok_and(|m| !m.is_file() || m.file_type().is_symlink())
        {
            return Err(err("INVALID_PATH"));
        }
        let lock = fs::OpenOptions::new()
            .read(true)
            .write(true)
            .create(true)
            .truncate(false)
            .open(&lock_path)
            .map_err(|_| err("BUILD_LOCK_FAILED"))?;
        lock.try_lock().map_err(|_| err("BUILD_BUSY"))?;
        if let Some(path) = project_file {
            project = serde_json::from_slice(&files::checked_read(
                self.project_root,
                path,
                audivren_project::MAX_DOCUMENT_BYTES as u64,
            )?)
            .map_err(|_| err("INVALID_PROJECT"))?;
        }
        audivren_project::normalize_safe_integers(&mut project);
        let ids = registry::synchronize_registry(&mut project)?;
        validate(DocumentKind::Project, &project)?;
        if array(&project, "banks").is_empty() {
            return Err(err("NO_BANKS"));
        }
        let output_root = project_path(self.project_root, &options.output_dir, true)
            .map_err(|_| err("INVALID_OUTPUT_PATH"))?;
        let sounds: BTreeMap<_, _> = array(&project, "sounds")
            .iter()
            .map(|s| (text(&s["uuid"]).to_string(), s.clone()))
            .collect();
        let closures = bank_closures(&project, &sounds)?;
        let all_assets: BTreeSet<_> = closures
            .values()
            .flat_map(|c| c.assets.iter().cloned())
            .collect();
        let all_sounds: BTreeSet<_> = closures
            .values()
            .flat_map(|c| c.sounds.iter().cloned())
            .collect();
        let all_events: BTreeSet<_> = closures
            .values()
            .flat_map(|c| c.events.iter().cloned())
            .collect();
        let mut licenses = BTreeMap::new();
        for license in array(&project, "licenses") {
            let key = text(&license["id"]);
            if licenses.insert(key.to_string(), license.clone()).is_some() {
                return Err(err("DUPLICATE_LICENSE"));
            }
        }
        let stage_path = files::unique(&output_root, "build");
        fs::create_dir(&stage_path).map_err(|_| err("STAGING_FAILED"))?;
        let stage = files::OwnedDirectory(stage_path);
        fs::create_dir(stage.0.join("media")).map_err(|_| err("STAGING_FAILED"))?;
        fs::create_dir(stage.0.join("banks")).map_err(|_| err("STAGING_FAILED"))?;
        fs::create_dir(stage.0.join("sdk")).map_err(|_| err("STAGING_FAILED"))?;
        let mut runtime_assets = Vec::new();
        let mut media_reports = Vec::new();
        let mut copied = BTreeSet::new();
        let mut cache_hits = 0;
        let mut cache_misses = 0;
        for asset in array(&project, "assets")
            .iter()
            .filter(|a| all_assets.contains(text(&a["uuid"])))
        {
            self.cancel()?;
            (self.progress)("media", runtime_assets.len(), all_assets.len());
            let permission = licenses
                .get(text(&asset["licenseRef"]))
                .ok_or_else(|| err("LICENSE_NOT_REVIEWED"))?;
            if permission["rights"] != "redistributable" {
                return Err(err("LICENSE_NOT_REDISTRIBUTABLE"));
            }
            let source =
                files::checked_read(self.project_root, text(&asset["path"]), 256 * 1024 * 1024)?;
            if sha256(&source) != text(&asset["sourceHash"]) {
                return Err(err("SOURCE_HASH_MISMATCH"));
            }
            let codec = if !asset["loop"].is_null() {
                "pcm"
            } else {
                options.codec.as_str()
            };
            let tools = if codec == "opus" {
                sha256(&files::checked_read(
                    self.toolchain_root,
                    ".tools/media/receipt.json",
                    65536,
                )?)
            } else {
                "hound-3.5.1-float32".into()
            };
            let cache_key = sha256(&json_bytes(
                &json!({"sourceHash":asset["sourceHash"],"loop":asset["loop"],"codec":codec,"bitrateKbps":if codec=="opus" { json!(options.bitrate_kbps) } else { Value::Null },"tools":tools,"pipeline":sha256(include_bytes!("../../media/src/lib.rs"))}),
            )?);
            let cache_file = format!(".audivren/cache/entries/{cache_key}.json");
            let cached = files::checked_read(self.project_root, &cache_file, 1048576)
                .ok()
                .and_then(|b| serde_json::from_slice::<Value>(&b).ok());
            let mut report = cached.filter(|r| {
                r["sourceHash"] == asset["sourceHash"]
                    && files::checked_read(self.project_root, text(&r["target"]), 256 * 1024 * 1024)
                        .is_ok_and(|data| {
                            sha256(&data) == text(&r["targetHash"])
                                && data.len() as u64 == r["targetBytes"].as_u64().unwrap_or(0)
                        })
            });
            if report.is_some() {
                cache_hits += 1;
            } else {
                self.cancel()?;
                let loop_frames = if asset["loop"].is_null() {
                    None
                } else {
                    Some(
                        serde_json::from_value::<LoopFrames>(asset["loop"].clone())
                            .map_err(|_| err("INVALID_LOOP"))?,
                    )
                };
                let built = build_with_toolchain(
                    self.project_root,
                    self.toolchain_root,
                    BuildRequest {
                        source: text(&asset["path"]).into(),
                        output_dir: ".audivren/cache/media".into(),
                        codec: if codec == "opus" {
                            Codec::Opus
                        } else {
                            Codec::Pcm
                        },
                        bitrate_kbps: if codec == "opus" {
                            Some(options.bitrate_kbps)
                        } else {
                            None
                        },
                        loop_frames,
                        trim_frames: None,
                        license_ref: text(&asset["licenseRef"]).into(),
                    },
                    Some(self.cancelled),
                )
                .map_err(|code| err(&code))?;
                files::atomic(
                    self.project_root,
                    ".audivren/cache/entries",
                    &format!("{cache_key}.json"),
                    &json_bytes(&built)?,
                )?;
                cache_misses += 1;
                report = Some(built);
            }
            self.cancel()?;
            let r = report.unwrap();
            for (field, actual) in [
                ("frames", &r["sourcePcm"]["frames"]),
                ("channels", &r["sourcePcm"]["channels"]),
                ("sampleRateHz", &r["sourcePcm"]["sampleRateHz"]),
            ] {
                if &asset[field] != actual {
                    return Err(err("SOURCE_METADATA_MISMATCH"));
                }
            }
            if r["qc"]["metadataMatch"] != true || r["qc"]["finitePcm"] != true {
                return Err(err("MEDIA_QC_FAILED"));
            }
            let target =
                files::checked_read(self.project_root, text(&r["target"]), 256 * 1024 * 1024)?;
            if target.len() as u64 > options.max_file_bytes {
                return Err(err("STATIC_FILE_LIMIT"));
            }
            let extension = if codec == "opus" { "opus" } else { "wav" };
            let url = format!("media/{}.{}", text(&r["targetHash"]), extension);
            if copied.insert(url.clone()) {
                files::bytes(&stage.0.join(&url), &target)?;
            }
            let runtime_id = id(&ids, &asset["uuid"])?;
            let is_spatial = asset["spatial"] == true;
            runtime_assets.push(json!({"id":runtime_id,"targetHash":r["targetHash"],"channels":asset["channels"],"frames":asset["frames"],"sampleRateHz":asset["sampleRateHz"],"loop":asset["loop"],"trimDb":asset["trimDb"],"spatial":is_spatial,"loadPolicy":asset["loadPolicy"],"playbackMode":asset["playbackMode"],"variants":[{"url":url,"mime":r["mime"],"bytes":r["targetBytes"],"codec":codec}]}));
            media_reports.push(json!({"id":runtime_id,"codec":codec,"targetHash":r["targetHash"],"bytes":r["targetBytes"],"sourcePcm":r["sourcePcm"],"levelDeltaDb":r["levelDeltaDb"],"qc":r["qc"],"licenseRef":asset["licenseRef"]}));
        }
        let mut features: BTreeSet<String> =
            ["events", "bus"].into_iter().map(str::to_string).collect();
        for a in &runtime_assets {
            features.insert(
                if a["playbackMode"] == "media" {
                    "media"
                } else {
                    "buffer"
                }
                .into(),
            );
            if !a["loop"].is_null() {
                features.insert("loop".into());
            }
            if a["trimDb"].as_f64().unwrap_or(0.0) != 0.0 {
                features.insert("asset-trim".into());
            }
        }
        let runtime_sounds: Vec<_> = array(&project, "sounds")
            .iter()
            .filter(|s| all_sounds.contains(text(&s["uuid"])))
            .map(|s| {
                if s["type"] != "single" {
                    features.insert(text(&s["type"]).into());
                }
                map_entity(s, &ids)
            })
            .collect::<Outcome<_>>()?;
        let runtime_events: Vec<_> = array(&project, "events")
            .iter()
            .filter(|e| all_events.contains(text(&e["uuid"])))
            .map(|e| map_entity(e, &ids))
            .collect::<Outcome<_>>()?;
        for p in array(&project, "params") {
            features.insert(text(&p["type"]).into());
        }
        for entity in runtime_sounds.iter().chain(runtime_events.iter()) {
            for binding in array(entity, "bindings") {
                features.insert("rtpc".into());
                if binding["target"] == "filter" {
                    features.insert("filter".into());
                }
            }
            if array(entity, "actions")
                .iter()
                .any(|a| a["op"] == "play" && a["loop"] == true)
            {
                features.insert("loop".into());
            }
        }
        let mut manifest = json!({"schemaVersion":1,"runtimeRange":">=0.1.0 <0.2.0","buildId":"pending","requiredFeatures":features,"idMapVersion":1,"mediaVariants":runtime_assets.iter().map(|a|text(&a["variants"][0]["mime"]).to_string()).collect::<BTreeSet<_>>(),"assets":sorted(runtime_assets),"sounds":sorted(runtime_sounds),"events":sorted(runtime_events),"params":sorted(array(&project,"params").iter().map(|p|map_entity(p,&ids)).collect::<Outcome<_>>()?),"buses":sorted(array(&project,"buses").iter().map(|b|map_entity(b,&ids)).collect::<Outcome<_>>()?),"banks":[]});
        let site_identity: BTreeMap<_, _> = self
            .site_files
            .iter()
            .map(|(p, b)| (p, sha256(b)))
            .collect();
        let brand: Value = serde_json::from_str(include_str!("../../../config/brand.json"))
            .expect("trusted brand config");
        let identity = json!({"compilerVersion":env!("CARGO_PKG_VERSION"),"compilerSource":sha256(include_bytes!("lib.rs")),"productLicense":sha256(include_bytes!("../../../LICENSE")),"runtimeNotices":sha256(include_bytes!("../../../docs/third-party/RUNTIME_NOTICES.txt")),"workspaceOptions":sha256(include_bytes!("../../../Cargo.toml")),"lockedDependencies":sha256(include_bytes!("../../../Cargo.lock")),"brand":brand,"project":project,"options":options,"assets":manifest["assets"],"site":site_identity});
        let build_id = format!("build-{}", &sha256(&json_bytes(&identity)?)[..24]);
        manifest["buildId"] = json!(build_id);
        let mut bank_reports = Vec::new();
        for bank in array(&project, "banks") {
            let BankClosure { assets, events, .. } = &closures[text(&bank["uuid"])];
            let bank_id = id(&ids, &bank["uuid"])?;
            let mut unique = BTreeSet::new();
            let mut resident_hashes = BTreeSet::new();
            let mut resident_pcm = 0u64;
            let mut encoded = 0u64;
            for a in array(&manifest, "assets").iter().filter(|a| {
                assets
                    .iter()
                    .any(|uuid| ids[uuid] as u64 == a["id"].as_u64().unwrap_or(0))
            }) {
                if unique.insert(text(&a["targetHash"]).to_string()) {
                    encoded += a["variants"][0]["bytes"].as_u64().unwrap_or(0);
                }
                if a["loadPolicy"] == "resident"
                    && resident_hashes.insert(text(&a["targetHash"]).to_string())
                {
                    resident_pcm = resident_pcm.saturating_add(pcm_bytes(
                        a,
                        project["settings"]["sampleRateHz"]
                            .as_u64()
                            .unwrap_or(48000),
                    ));
                }
            }
            if resident_pcm > bank["budgetBytes"].as_u64().unwrap_or(0) {
                return Err(err("BANK_PCM_BUDGET_EXCEEDED"));
            }
            let ir = json!({"schemaVersion":1,"buildId":build_id,"id":bank_id,"assets":assets.iter().map(|a|ids[a]).collect::<Vec<_>>(),"events":events.iter().map(|e|ids[e]).collect::<Vec<_>>(),"dependencies":array(bank,"dependencies").iter().map(|d|id(&ids,d)).collect::<Outcome<Vec<_>>>()?,"budgetBytes":bank["budgetBytes"],"unloadPolicy":bank["unloadPolicy"]});
            let url = format!("banks/{bank_id}.json");
            files::bytes(&stage.0.join(&url), &json_bytes(&ir)?)?;
            manifest["banks"]
                .as_array_mut()
                .unwrap()
                .push(json!({"id":bank_id,"buildId":build_id,"url":url,"name":bank["name"]}));
            bank_reports.push(json!({"id":bank_id,"residentPcmEstimate":resident_pcm,"uniqueEncodedBytes":encoded,"assets":assets.len(),"events":events.len()}));
        }
        validate(DocumentKind::Manifest, &manifest)?;
        let manifest_bytes = json_bytes(&manifest)?;
        for reference in array(&manifest, "banks") {
            let bank = read_bounded(&stage.0.join(text(&reference["url"])), 1048576)
                .map_err(|_| err("READ_FAILED"))?;
            validate_bank_against_manifest(&manifest, &bank).map_err(|issues| BuildError {
                code: "INVALID_BANK_IR".into(),
                detail: issues.first().map(|i| format!("{}: {}", i.code, i.detail)),
            })?;
        }
        files::bytes(&stage.0.join("manifest.json"), &manifest_bytes)?;
        let mut sdk = String::new();
        for (field, name) in [
            ("events", "Events"),
            ("banks", "Banks"),
            ("params", "Parameters"),
        ] {
            let entries = array(&project, field)
                .iter()
                .filter(|v| field != "events" || all_events.contains(text(&v["uuid"])))
                .map(|v| {
                    let label = v.get("uniqueName").unwrap_or(&v["name"]);
                    Ok(format!(
                        "[{}]:{}",
                        serde_json::to_string(label).map_err(|_| err("SERIALIZE_FAILED"))?,
                        id(&ids, &v["uuid"])?
                    ))
                })
                .collect::<Outcome<Vec<_>>>()?;
            sdk.push_str(&format!(
                "export const {name} = Object.freeze({{{}}});\n",
                entries.join(",")
            ));
        }
        files::bytes(&stage.0.join("sdk/events.js"), sdk.as_bytes())?;
        files::bytes(&stage.0.join("sdk/events.ts"), sdk.as_bytes())?;
        files::bytes(&stage.0.join("sdk/events.d.ts"),b"export declare const Events: Readonly<Record<string, number>>;\nexport declare const Banks: Readonly<Record<string, number>>;\nexport declare const Parameters: Readonly<Record<string, number>>;\n")?;
        let credit = text(&brand["creditTemplate"])
            .replace("{productName}", text(&brand["productName"]))
            .replace("{ownerName}", text(&brand["ownerName"]));
        files::bytes(
            &stage.0.join("credit.txt"),
            format!("{credit}\n").as_bytes(),
        )?;
        let notices = array(&project, "licenses")
            .iter()
            .filter(|l| media_reports.iter().any(|r| r["licenseRef"] == l["id"]))
            .map(|l| format!("{}: {}", text(&l["id"]), text(&l["name"])))
            .collect::<Vec<_>>()
            .join("\n");
        files::bytes(
            &stage.0.join("LICENSE.txt"),
            include_bytes!("../../../LICENSE"),
        )?;
        let notices = format!(
            "{notices}\n\n{}",
            include_str!("../../../docs/third-party/RUNTIME_NOTICES.txt")
        );
        files::bytes(&stage.0.join("THIRD_PARTY_NOTICES.txt"), notices.as_bytes())?;
        let headers=b"/*\n  Cache-Control: no-cache\n  X-Content-Type-Options: nosniff\n/media/*.opus\n  Content-Type: audio/ogg; codecs=opus\n  Cache-Control: public, max-age=31536000, immutable\n/media/*.wav\n  Content-Type: audio/wav\n  Cache-Control: public, max-age=31536000, immutable\n";
        files::bytes(&stage.0.join("_headers"), headers)?;
        files::bytes(&stage.0.join("404.html"),b"<!doctype html><meta charset=utf-8><title>404</title><h1>404 - Asset not found. Reload the current build.</h1>")?;
        for (path, data) in self.site_files {
            if path.starts_with('.')
                || path
                    .split('/')
                    .any(|p| p.is_empty() || p == ".." || p == ".")
                || path.contains(['\\', ':', '%'])
            {
                return Err(err("INVALID_SITE_ARTIFACT"));
            }
            let target = stage.0.join(path);
            if let Some(parent) = target.parent() {
                fs::create_dir_all(parent).map_err(|_| err("WRITE_FAILED"))?;
            }
            files::bytes(&target, data)?;
        }
        let mut report = json!({"schemaVersion":1,"buildId":build_id,"scope":if self.site_files.contains_key("index.html") {"complete-site"} else {"audio-only"},"cacheHits":cache_hits,"encodedAssets":cache_misses,"reachableAssets":all_assets.len(),"prunedAssets":array(&project,"assets").len()-all_assets.len(),"banks":bank_reports,"media":media_reports,"requiresRange":false,"requiresDynamicServer":false,"humanListening":"PENDING OWNER","limits":{"maxFiles":options.max_files,"maxFileBytes":options.max_file_bytes}});
        // Deterministic report bytes exclude timing/cache counters; those stay in the host result.
        let mut published = report.clone();
        published.as_object_mut().unwrap().remove("cacheHits");
        published.as_object_mut().unwrap().remove("encodedAssets");
        files::bytes(&stage.0.join("build-report.json"), &json_bytes(&published)?)?;
        let mut inventory = Vec::new();
        collect_files(&stage.0, &stage.0, &mut inventory)?;
        if inventory.len() > options.max_files
            || inventory
                .iter()
                .any(|f| f["bytes"].as_u64().unwrap_or(u64::MAX) > options.max_file_bytes)
        {
            return Err(err("STATIC_DEPLOYMENT_LIMIT"));
        }
        inventory.sort_by_key(|v| text(&v["path"]).to_string());
        report["fileCount"] = json!(inventory.len());
        report["totalBytes"] = json!(inventory
            .iter()
            .map(|f| f["bytes"].as_u64().unwrap_or(0))
            .sum::<u64>());
        report["files"] = json!(inventory);
        self.cancel()?;
        (self.progress)("publish", all_assets.len(), all_assets.len());
        self.cancel()?;
        let destination = output_root.join(&build_id);
        if destination.exists() {
            if fs::symlink_metadata(&destination)
                .map_err(|_| err("READ_FAILED"))?
                .file_type()
                .is_symlink()
            {
                return Err(err("INVALID_PATH"));
            }
            let mut existing = Vec::new();
            collect_files(&destination, &destination, &mut existing)?;
            existing.sort_by_key(|v| text(&v["path"]).to_string());
            if json!(existing) != report["files"] {
                let file = report["files"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .find(|f| !existing.contains(f))
                    .map(|f| text(&f["path"]))
                    .unwrap_or("unexpected extra file");
                return Err(BuildError {
                    code: "BUILD_ID_COLLISION".into(),
                    detail: Some(format!("Immutable output differs: {file}")),
                });
            }
        } else {
            fs::rename(&stage.0, &destination).map_err(|_| err("PUBLISH_FAILED"))?;
        }
        // The old version remains available. Only this small pointer changes atomically.
        self.cancel()?;
        if let Some(path) = project_file {
            files::atomic_existing(self.project_root, path, &json_bytes(&project)?)?;
        }
        let publish = || {
            self.cancel()?;
            files::atomic(
                self.project_root,
                &options.output_dir,
                "current.json",
                &json_bytes(
                    &json!({"buildId":build_id,"manifest":format!("{build_id}/manifest.json")}),
                )?,
            )
        };
        if let Some(guard) = publication_guard {
            guard(&publish)?;
        } else {
            publish()?;
        }
        Ok(BuildOutput {
            relative_path: format!("{}/{build_id}", options.output_dir),
            build_id,
            project,
            report,
        })
    }
}
fn collect_files(root: &Path, path: &Path, out: &mut Vec<Value>) -> Outcome<()> {
    for entry in fs::read_dir(path).map_err(|_| err("READ_FAILED"))? {
        let entry = entry.map_err(|_| err("READ_FAILED"))?;
        let kind = entry.file_type().map_err(|_| err("READ_FAILED"))?;
        if kind.is_dir() {
            collect_files(root, &entry.path(), out)?;
        } else if kind.is_file() {
            let data =
                read_bounded(&entry.path(), 256 * 1024 * 1024).map_err(|_| err("READ_FAILED"))?;
            out.push(json!({"path":entry.path().strip_prefix(root).map_err(|_|err("INVALID_PATH"))?.to_string_lossy().replace('\\',"/"),"bytes":data.len(),"sha256":sha256(&data)}));
        } else {
            return Err(err("INVALID_PATH"));
        }
    }
    Ok(())
}
