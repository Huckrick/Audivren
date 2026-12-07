use audivren_compiler::{BuildOptions, CompilerHost};
use audivren_media::sha256;
use serde_json::{json, Value};
use std::{
    collections::BTreeMap,
    fs,
    path::{Path, PathBuf},
    sync::atomic::{AtomicBool, AtomicU64, Ordering},
};
struct Temp(PathBuf);
static NEXT_TEMP: AtomicU64 = AtomicU64::new(0);
impl Temp {
    fn new() -> Self {
        let path = std::env::temp_dir().join(format!(
            "audivren-compiler-{}-{}-{}",
            std::process::id(),
            NEXT_TEMP.fetch_add(1, Ordering::Relaxed),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir(&path).unwrap();
        Self(path)
    }
}
impl Drop for Temp {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}
fn fixture(root: &Path) -> Value {
    let bytes = include_bytes!("../../../tests/audio-golden/loop.wav");
    fs::write(root.join("source.wav"), bytes).unwrap();
    let mut project: Value =
        serde_json::from_slice(include_bytes!("../../../tests/fixtures/project.valid.json"))
            .unwrap();
    for asset in project["assets"].as_array_mut().unwrap() {
        asset["path"] = json!("source.wav");
        asset["sourceHash"] = json!(sha256(bytes));
    }
    project["licenses"] = json!([{"id":"synthetic-metadata-only","name":"Repository generated test signal","rights":"redistributable","source":"tests/audio-golden/generate.py"}]);
    project
}
fn pcm() -> BuildOptions {
    BuildOptions {
        codec: "pcm".into(),
        ..BuildOptions::default()
    }
}
fn compile(
    root: &Path,
    project: Value,
) -> audivren_compiler::Outcome<audivren_compiler::BuildOutput> {
    let flag = AtomicBool::new(false);
    let site = BTreeMap::new();
    CompilerHost {
        project_root: root,
        toolchain_root: root,
        cancelled: &flag,
        site_files: &site,
        progress: &|_, _, _| {},
    }
    .compile(project, &pcm())
}
fn pointer(root: &Path) -> Vec<u8> {
    fs::read(root.join(".audivren/builds/current.json")).unwrap()
}
#[test]
fn real_recording_qc_float_values_roundtrip_without_changing_published_report() {
    let temp = Temp::new();
    let mut project = fixture(&temp.0);
    let bytes = include_bytes!("../../../tests/audio-golden/kenney/click1.wav");
    fs::write(temp.0.join("source.wav"), bytes).unwrap();
    for asset in project["assets"].as_array_mut().unwrap() {
        asset["sourceHash"] = json!(sha256(bytes));
        asset["frames"] = json!(4138);
        asset["sampleRateHz"] = json!(44100);
        asset["channels"] = json!(2);
    }
    let first = compile(&temp.0, project).unwrap();
    let second = compile(&temp.0, first.project.clone()).unwrap();
    assert_eq!(first.build_id, second.build_id);
    assert_eq!(second.report["encodedAssets"], 0);
}
#[test]
fn stable_id_tombstones_reachability_all_branches_cache_and_reproducible_versions() {
    let temp = Temp::new();
    let mut project = fixture(&temp.0);
    // Containers operate on Buffer voices; ordinary Media is exercised separately.
    project["assets"][2]["loadPolicy"] = json!("on-demand");
    project["assets"][2]["playbackMode"] = json!("buffer");
    let unused = "00000000-0000-4000-8000-000000000888";
    let mut orphan = project["assets"][0].clone();
    orphan["uuid"] = json!(unused);
    orphan["path"] = json!("never-read.wav");
    project["assets"].as_array_mut().unwrap().push(orphan);
    project["sounds"][0] = json!({"uuid":"00000000-0000-4000-8000-000000000020","type":"random","children":["00000000-0000-4000-8000-000000000021","00000000-0000-4000-8000-000000000022"],"weights":[1,1],"noRepeat":true,"gainDb":0,"pitchSemitones":0,"randomGainDb":{"min":0,"max":0},"randomPitchSemitones":{"min":0,"max":0},"editorPrivate":"do-not-export"});
    let first = compile(&temp.0, project).unwrap();
    assert_eq!(first.report["prunedAssets"], 1);
    assert_eq!(first.report["encodedAssets"], 1);
    assert_eq!(first.report["cacheHits"], 2);
    let manifest = fs::read(temp.0.join(&first.relative_path).join("manifest.json")).unwrap();
    assert!(!String::from_utf8_lossy(&manifest).contains("do-not-export"));
    assert!(!String::from_utf8_lossy(&manifest).contains("source.wav"));
    let second = compile(&temp.0, first.project.clone()).unwrap();
    assert_eq!(second.build_id, first.build_id);
    assert_eq!(second.report["encodedAssets"], 0);
    assert_eq!(second.report["cacheHits"], 3);
    let mut edited = first.project;
    let original_id = edited["registry"]["entries"]
        .as_array()
        .unwrap()
        .iter()
        .find(|e| e["uuid"] == edited["events"][0]["uuid"])
        .unwrap()["id"]
        .clone();
    edited["events"][0]["uniqueName"] = json!("ui.renamed");
    edited["assets"]
        .as_array_mut()
        .unwrap()
        .retain(|a| a["uuid"] != unused);
    let changed = compile(&temp.0, edited).unwrap();
    assert_ne!(changed.build_id, first.build_id);
    assert_eq!(changed.report["encodedAssets"], 0);
    assert!(changed.project["registry"]["entries"]
        .as_array()
        .unwrap()
        .iter()
        .any(|e| e["uuid"] == unused && e["deleted"] == true));
    assert!(changed.project["registry"]["entries"]
        .as_array()
        .unwrap()
        .iter()
        .any(|e| e["uuid"] == changed.project["events"][0]["uuid"] && e["id"] == original_id));
    assert!(temp.0.join(first.relative_path).is_dir());
}
#[test]
fn failure_cancellation_permissions_paths_and_limits_preserve_last_good_pointer() {
    let temp = Temp::new();
    let project = fixture(&temp.0);
    let first = compile(&temp.0, project.clone()).unwrap();
    let old = pointer(&temp.0);
    let mut invalid = project.clone();
    invalid["licenses"][0]["rights"] = json!("unreviewed");
    assert_eq!(
        compile(&temp.0, invalid).unwrap_err().code,
        "LICENSE_NOT_REDISTRIBUTABLE"
    );
    let mut invalid = project.clone();
    invalid["assets"][0]["sourceHash"] = json!("0".repeat(64));
    assert_eq!(
        compile(&temp.0, invalid).unwrap_err().code,
        "SOURCE_HASH_MISMATCH"
    );
    let mut invalid = project.clone();
    invalid["assets"][0]["path"] = json!("../outside.wav");
    assert!(compile(&temp.0, invalid).is_err());
    let flag = AtomicBool::new(false);
    let files = BTreeMap::new();
    let host = CompilerHost {
        project_root: &temp.0,
        toolchain_root: &temp.0,
        cancelled: &flag,
        site_files: &files,
        progress: &|phase, _, _| {
            if phase == "publish" {
                flag.store(true, Ordering::Relaxed)
            }
        },
    };
    let mut changed = project.clone();
    changed["events"][0]["uniqueName"] = json!("new-build.cancelled");
    assert_eq!(host.compile(changed, &pcm()).unwrap_err().code, "CANCELLED");
    assert_eq!(pointer(&temp.0), old);
    flag.store(false, Ordering::Relaxed);
    let passive = CompilerHost {
        project_root: &temp.0,
        toolchain_root: &temp.0,
        cancelled: &flag,
        site_files: &files,
        progress: &|_, _, _| {},
    };
    let mut superseded = project.clone();
    superseded["events"][0]["uniqueName"] = json!("superseded-revision");
    assert_eq!(
        passive
            .compile_checked(superseded, &pcm(), &|_| Err(audivren_compiler::err(
                "STALE_REVISION"
            )))
            .unwrap_err()
            .code,
        "STALE_REVISION"
    );
    assert_eq!(pointer(&temp.0), old);
    let mut small = pcm();
    small.max_files = 1;
    assert_eq!(
        passive.compile(project.clone(), &small).unwrap_err().code,
        "STATIC_DEPLOYMENT_LIMIT"
    );
    small = pcm();
    small.max_file_bytes = 100;
    assert_eq!(
        passive.compile(project, &small).unwrap_err().code,
        "STATIC_FILE_LIMIT"
    );
    assert_eq!(pointer(&temp.0), old);
    assert!(temp.0.join(first.relative_path).exists());
    assert!(!fs::read_dir(temp.0.join(".audivren/builds"))
        .unwrap()
        .any(|e| e
            .unwrap()
            .file_name()
            .to_string_lossy()
            .starts_with(".build-")));
}
#[test]
fn file_build_persists_registry_and_runtime_limits_include_deduplicated_resident_alias() {
    let temp = Temp::new();
    let mut project = fixture(&temp.0);
    project["registry"] = json!({"nextId":1,"entries":[]});
    fs::write(
        temp.0.join("project.json"),
        serde_json::to_vec(&project).unwrap(),
    )
    .unwrap();
    let flag = AtomicBool::new(false);
    let files = BTreeMap::new();
    let host = CompilerHost {
        project_root: &temp.0,
        toolchain_root: &temp.0,
        cancelled: &flag,
        site_files: &files,
        progress: &|_, _, _| {},
    };
    let first = host.compile_file("project.json", &pcm()).unwrap();
    let saved: Value =
        serde_json::from_slice(&fs::read(temp.0.join("project.json")).unwrap()).unwrap();
    assert_eq!(saved["registry"], first.project["registry"]);
    let second = host.compile_file("project.json", &pcm()).unwrap();
    assert_eq!(first.build_id, second.build_id);
    let mut bad = second.project;
    bad["banks"][1]["budgetBytes"] = json!(100);
    assert_eq!(
        compile(&temp.0, bad).unwrap_err().code,
        "BANK_PCM_BUDGET_EXCEEDED"
    );
    // A crash releases the OS lock; there is no stale lock-directory recovery step.
    assert!(temp.0.join(".audivren/compiler.lock").is_file());
}
#[test]
fn site_files_are_counted_in_complete_scope_and_immutable_versions_reject_extra_files() {
    let temp = Temp::new();
    let project = fixture(&temp.0);
    let flag = AtomicBool::new(false);
    let mut files = BTreeMap::new();
    files.insert(
        "index.html".to_string(),
        b"<!doctype html><h1>Fixture</h1>".to_vec(),
    );
    let host = CompilerHost {
        project_root: &temp.0,
        toolchain_root: &temp.0,
        cancelled: &flag,
        site_files: &files,
        progress: &|_, _, _| {},
    };
    let result = host.compile(project.clone(), &pcm()).unwrap();
    assert_eq!(result.report["scope"], "complete-site");
    fs::write(
        temp.0
            .join(result.relative_path)
            .join("unexpected-secret.txt"),
        b"private",
    )
    .unwrap();
    assert_eq!(
        host.compile(project, &pcm()).unwrap_err().code,
        "BUILD_ID_COLLISION"
    );
}
#[cfg(unix)]
#[test]
fn symlinked_source_and_shared_lock_are_rejected_without_changing_output() {
    let temp = Temp::new();
    let mut project = fixture(&temp.0);
    let first = compile(&temp.0, project.clone()).unwrap();
    let old = pointer(&temp.0);
    std::os::unix::fs::symlink(temp.0.join("source.wav"), temp.0.join("link.wav")).unwrap();
    project["assets"][0]["path"] = json!("link.wav");
    assert_eq!(
        compile(&temp.0, project.clone()).unwrap_err().code,
        "INVALID_PATH"
    );
    let lock = fs::File::options()
        .read(true)
        .write(true)
        .open(temp.0.join(".audivren/compiler.lock"))
        .unwrap();
    lock.try_lock().unwrap();
    assert_eq!(compile(&temp.0, project).unwrap_err().code, "BUILD_BUSY");
    assert_eq!(pointer(&temp.0), old);
    assert!(temp.0.join(first.relative_path).exists());
}
#[test]
fn unwired_actions_are_pruned_from_manifest_and_failed_compile_file_does_not_mutate_project() {
    let temp = Temp::new();
    let mut project = fixture(&temp.0);
    // Add an unwired Play node pointing to asset[1] (sound[1]) + downstream island, before the wired action on event[0]
    let wired_sound = project["events"][0]["actions"][0]["soundId"].clone();
    let unwired_sound = project["sounds"][1]["uuid"].clone();
    project["events"][0]["actions"] = json!([
        {"op": "play", "soundId": unwired_sound, "unwired": true},
        {"op": "play", "soundId": unwired_sound, "after": {"index": 0, "on": "end"}},
        {"op": "play", "soundId": wired_sound},
        {"op": "stopSelf", "fadeMs": 20, "after": {"index": 2, "on": "end"}}
    ]);
    // Keep only bank 0's entry event (event[0]) across banks so unwired_sound is ONLY referenced by unwired actions!
    project["banks"][1]["entryEvents"] = json!([]);
    project["banks"][1]["dynamicKeep"] = json!([]);

    let built = compile(&temp.0, project.clone()).unwrap();
    let manifest: Value = serde_json::from_slice(
        &fs::read(temp.0.join(&built.relative_path).join("manifest.json")).unwrap(),
    )
    .unwrap();
    // Only the 1 reachable wired asset is compiled; unwired actions pruned & after.index remapped 2 -> 0!
    assert_eq!(manifest["assets"].as_array().unwrap().len(), 1);
    let actions = manifest["events"][0]["actions"].as_array().unwrap();
    assert_eq!(actions.len(), 2);
    assert_eq!(actions[0]["op"], "play");
    assert_eq!(actions[1]["op"], "stopSelf");
    assert_eq!(actions[1]["after"]["index"], 0);

    // Failed compile_file must NOT overwrite project.json on disk!
    let mut failing = project;
    failing["registry"] = json!({"nextId": 1, "entries": []});
    failing["banks"][0]["budgetBytes"] = json!(10);
    let original_bytes = serde_json::to_vec(&failing).unwrap();
    fs::write(temp.0.join("project.json"), &original_bytes).unwrap();
    let flag = AtomicBool::new(false);
    let files = BTreeMap::new();
    let host = CompilerHost {
        project_root: &temp.0,
        toolchain_root: &temp.0,
        cancelled: &flag,
        site_files: &files,
        progress: &|_, _, _| {},
    };
    assert_eq!(
        host.compile_file("project.json", &pcm()).unwrap_err().code,
        "BANK_PCM_BUDGET_EXCEEDED"
    );
    assert_eq!(
        fs::read(temp.0.join("project.json")).unwrap(),
        original_bytes
    );
}

#[test]
fn preflight_uses_compiler_closure_resampling_and_reviewed_rights() {
    let temp = Temp::new();
    let mut project = fixture(&temp.0);
    // The fixture aliases one file in three roles; only one copy is charged.
    let first = project["assets"][0]["uuid"].clone();
    project["banks"][1]["dynamicKeep"] = json!([first]);
    project["settings"]["sampleRateHz"] = json!(44100);
    let built = compile(&temp.0, project.clone()).unwrap();
    let report = audivren_compiler::preflight(project.clone(), "pcm").unwrap();
    for (actual, predicted) in built.report["banks"]
        .as_array()
        .unwrap()
        .iter()
        .zip(report["banks"].as_array().unwrap())
    {
        assert_eq!(actual["residentPcmEstimate"], predicted["residentPcmBytes"]);
    }
    project["licenses"][0]["rights"] = json!("prohibited");
    let bad = audivren_compiler::preflight(project.clone(), "pcm").unwrap();
    assert_eq!(bad["prohibitedLicenses"].as_array().unwrap().len(), 3);
    assert_eq!(
        compile(&temp.0, project.clone()).unwrap_err().code,
        "LICENSE_NOT_REDISTRIBUTABLE"
    );
    let mut long_draft = project.clone();
    long_draft["assets"][0]["frames"] = json!(9_007_199_254_740_991u64);
    let invalid = audivren_compiler::preflight(long_draft, "pcm").unwrap_err();
    assert_eq!(invalid.code, "INVALID_PROJECT_OR_IR");
    assert!(invalid.detail.unwrap().contains("30s"));
    project["licenses"][0]["rights"] = json!("unreviewed");
    assert_eq!(
        audivren_compiler::preflight(project, "pcm").unwrap()["unreviewedLicenses"]
            .as_array()
            .unwrap()
            .len(),
        3
    );
}

#[test]
fn unwired_loop_does_not_leak_feature_and_zero_db_state_groups_are_pruned() {
    let temp = Temp::new();
    let mut project = fixture(&temp.0);
    // Clear existing loop markers on all assets so only an unwired event play has loop=true
    for asset in project["assets"].as_array_mut().unwrap() {
        asset["loop"] = Value::Null;
    }
    let state_uuid = "00000000-0000-4000-8000-000000000999";
    project["params"].as_array_mut().unwrap().push(json!({
        "uuid": state_uuid,
        "name": "State_Test",
        "type": "state",
        "scope": "global",
        "smoothingMs": 500,
        "default": "A",
        "values": ["A", "B"]
    }));
    // Inert 0 dB-only state group on sound 0 should be pruned; event 0 gets an unwired loop=true play + instance setGain with stale busId
    project["sounds"][0]["stateOffsets"] = json!([
        { "parameterId": state_uuid, "value": "B", "gainDb": 0.0 }
    ]);
    let first_sound = project["sounds"][0]["uuid"].clone();
    project["events"][0]["actions"]
        .as_array_mut()
        .unwrap()
        .push(json!({
            "op": "play",
            "soundId": first_sound,
            "loop": true,
            "unwired": true
        }));
    project["events"][0]["actions"]
        .as_array_mut()
        .unwrap()
        .push(json!({
            "op": "setGain",
            "target": "instance",
            "busId": "00000000-0000-4000-8000-999999999999",
            "gainDb": -3.0,
            "fadeMs": 20
        }));

    let built = compile(&temp.0, project).unwrap();
    let manifest: Value = serde_json::from_slice(
        &fs::read(temp.0.join(&built.relative_path).join("manifest.json")).unwrap(),
    )
    .unwrap();
    let features: Vec<&str> = manifest["requiredFeatures"]
        .as_array()
        .unwrap()
        .iter()
        .filter_map(Value::as_str)
        .collect();
    assert!(!features.contains(&"loop"));
    let compiled_sound = manifest["sounds"]
        .as_array()
        .unwrap()
        .iter()
        .find(|s| s.get("stateOffsets").is_some())
        .unwrap();
    assert!(compiled_sound["stateOffsets"]
        .as_array()
        .unwrap()
        .is_empty());
}
