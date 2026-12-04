use audivren_project::{validate_bundle, validate_document, DocumentKind, MAX_DOCUMENT_BYTES};
use serde_json::{json, Value};
use std::{fs, path::PathBuf};
fn fixture(file: &str) -> Vec<u8> {
    fs::read(
        PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("../../tests/fixtures")
            .join(file),
    )
    .expect("fixture file")
}
fn kind(name: &str) -> DocumentKind {
    match name {
        "project" => DocumentKind::Project,
        "manifest" => DocumentKind::Manifest,
        "bank" => DocumentKind::Bank,
        _ => panic!("fixture kind"),
    }
}
fn check_value(
    kind: DocumentKind,
    value: Value,
) -> Result<(), Vec<audivren_project::ValidationIssue>> {
    validate_document(kind, &serde_json::to_vec(&value).unwrap())
}
#[test]
fn valid_documents_and_generated_types() {
    for name in ["project", "manifest", "bank"] {
        validate_document(kind(name), &fixture(&format!("{name}.valid.json"))).unwrap();
    }
    validate_bundle(&fixture("manifest.valid.json"), &fixture("bank.valid.json")).unwrap();
}
#[test]
fn shared_negative_and_extension_fixtures() {
    let cases: Value = serde_json::from_slice(&fixture("cases.json")).unwrap();
    for case in cases.as_array().unwrap() {
        let result = validate_document(
            kind(case["kind"].as_str().unwrap()),
            &fixture(case["file"].as_str().unwrap()),
        );
        if let Some(code) = case["expected"].as_str() {
            assert!(
                result
                    .as_ref()
                    .is_err_and(|errors| errors.iter().any(|error| error.code == code)),
                "{}: {result:?}",
                case["name"]
            );
        } else {
            assert!(result.is_ok(), "{}: {result:?}", case["name"]);
        }
    }
}
#[test]
fn bounds_utf8_numbers_and_malformed_input() {
    for bytes in [
        vec![b' '; MAX_DOCUMENT_BYTES + 1],
        vec![0xff],
        b"{broken".to_vec(),
        b"{\"schemaVersion\":1,\"n\":1e9999}".to_vec(),
    ] {
        assert!(validate_document(DocumentKind::Project, &bytes).is_err());
    }
}

#[test]
fn integer_json_spellings_match_javascript_and_schema() {
    let bytes = fixture("manifest.valid.json");
    let text = String::from_utf8(bytes)
        .unwrap()
        .replace("\"schemaVersion\": 1,", "\"schemaVersion\": 1.0,")
        .replace("\"id\": 1,", "\"id\": 1e0,")
        .replace("\"frames\": 4800,", "\"frames\": 4.8e3,");
    validate_document(DocumentKind::Manifest, text.as_bytes()).unwrap();
    validate_bundle(text.as_bytes(), &fixture("bank.valid.json")).unwrap();
}
#[test]
fn manifest_bank_context_rejects_foreign_versions_and_unknown_ids() {
    let manifest = fixture("manifest.valid.json");
    let bank: Value = serde_json::from_slice(&fixture("bank.valid.json")).unwrap();
    for field in ["id", "assets", "events", "dependencies", "buildId"] {
        let mut invalid = bank.clone();
        invalid[field] = match field {
            "id" => json!(9999),
            "buildId" => json!("other-build"),
            _ => json!([9999]),
        };
        assert!(
            validate_bundle(&manifest, &serde_json::to_vec(&invalid).unwrap()).is_err(),
            "{field}"
        );
    }
}
#[test]
fn container_cycles_weights_and_depth_are_checked() {
    let base: Value = serde_json::from_slice(&fixture("manifest.valid.json")).unwrap();
    let mut random = base.clone();
    random["sounds"][0] = json!({"id":8,"type":"random","gainDb":0,"pitchSemitones":0,"children":[8],"weights":[1],"noRepeat":true,"randomGainDb":{"min":0,"max":0},"randomPitchSemitones":{"min":0,"max":0}});
    assert!(check_value(DocumentKind::Manifest, random).is_err());
    let mut deep = base.clone();
    for i in 100..117 {
        deep["sounds"].as_array_mut().unwrap().push(json!({"id":i,"type":"layer","gainDb":0,"pitchSemitones":0,"children":[if i == 116 {8} else {i+1}]}));
    }
    assert!(check_value(DocumentKind::Manifest, deep).is_err());
    let mut good = base;
    good["sounds"].as_array_mut().unwrap().push(json!({"id":100,"type":"random","gainDb":0,"pitchSemitones":0,"children":[8,9],"weights":[1,2],"noRepeat":true,"randomGainDb":{"min":-1,"max":1},"randomPitchSemitones":{"min":0,"max":0}}));
    good["sounds"].as_array_mut().unwrap().push(
        json!({"id":101,"type":"sequence","gainDb":0,"pitchSemitones":0,"children":[100,10]}),
    );
    good["sounds"]
        .as_array_mut()
        .unwrap()
        .push(json!({"id":102,"type":"layer","gainDb":0,"pitchSemitones":0,"children":[101,8]}));
    check_value(DocumentKind::Manifest, good.clone()).unwrap();
    good["sounds"][3]["weights"] = json!([0, 0]);
    assert!(check_value(DocumentKind::Manifest, good).is_err());
}
#[test]
fn parameters_registry_and_master_bus_invariants() {
    let project: Value = serde_json::from_slice(&fixture("project.valid.json")).unwrap();
    for field in ["default", "range", "curve"] {
        let mut value = project.clone();
        value["params"][0][field] = match field {
            "default" => json!(101),
            "range" => json!({"min":10,"max":1}),
            _ => json!([{"input":0,"output":0},{"input":0,"output":1}]),
        };
        assert!(
            check_value(DocumentKind::Project, value).is_err(),
            "{field}"
        );
    }
    let mut tombstone = project.clone();
    tombstone["registry"]["nextId"] = json!(99);
    assert!(check_value(DocumentKind::Project, tombstone).is_err());
    let mut masters = project;
    masters["buses"][1]["parentId"] = Value::Null;
    assert!(check_value(DocumentKind::Project, masters).is_err());
}

#[test]
fn switch_coverage_bindings_filter_conflicts_and_media_pitch_are_rejected() {
    let base: Value = serde_json::from_slice(&fixture("manifest.valid.json")).unwrap();
    let mut value = base.clone();
    value["params"].as_array_mut().unwrap().push(json!({"id":200,"name":"Surface","type":"switch","scope":"emitter","default":"stone","values":["stone","wood"],"smoothingMs":0}));
    value["sounds"].as_array_mut().unwrap().push(json!({"id":201,"type":"switch","parameterId":200,"branches":[{"value":"stone","soundId":8},{"value":"wood","soundId":9}],"gainDb":0,"pitchSemitones":0}));
    check_value(DocumentKind::Manifest, value.clone()).unwrap();
    value["sounds"][3]["branches"][1]["value"] = json!("stone");
    assert!(check_value(DocumentKind::Manifest, value).is_err());
    let mut media = base.clone();
    media["events"][2]["pitchSemitones"] = json!(1);
    assert!(check_value(DocumentKind::Manifest, media)
        .unwrap_err()
        .iter()
        .any(|i| i.code == "UNSUPPORTED_FEATURE"));
    let mut filter = base;
    filter["params"][0]["curve"] = json!([{"input":0,"output":20},{"input":100,"output":20000}]);
    filter["sounds"][0]["bindings"] = json!([{"parameterId":14,"target":"filter"}]);
    filter["events"][0]["bindings"] = json!([{"parameterId":14,"target":"filter"}]);
    assert!(check_value(DocumentKind::Manifest, filter).is_err());
}

#[test]
fn buffer_duration_cap_media_loop_delay_and_indexed_diagnostics() {
    let base: Value = serde_json::from_slice(&fixture("manifest.valid.json")).unwrap();

    // 1. Buffer > 30s rejected with BUDGET_EXCEEDED and indexed /assets/0 path
    let mut long_buf = base.clone();
    long_buf["assets"][0]["frames"] = json!(48000 * 31);
    let errs = check_value(DocumentKind::Manifest, long_buf).unwrap_err();
    assert!(errs
        .iter()
        .any(|e| e.code == "BUDGET_EXCEEDED" && e.path.starts_with("/assets/0")));

    // 2. Media asset with sample-accurate loop rejected with UNSUPPORTED_FEATURE
    let mut media_loop = base.clone();
    media_loop["assets"][2]["loop"] = json!({"startFrame": 0, "endFrame": 4800});
    let errs = check_value(DocumentKind::Manifest, media_loop).unwrap_err();
    assert!(errs.iter().any(|e| e.code == "UNSUPPORTED_FEATURE"));

    // 3. Media event with delayMs > 0 rejected with UNSUPPORTED_FEATURE
    let mut media_delay = base.clone();
    media_delay["events"][2]["actions"][0]["delayMs"] = json!(50);
    let errs = check_value(DocumentKind::Manifest, media_delay).unwrap_err();
    assert!(errs.iter().any(|e| e.code == "UNSUPPORTED_FEATURE"));

    // 4. Schema validation preserves real diagnostic detail text
    let mut bad_schema = base;
    bad_schema["buildId"] = json!("");
    let errs = check_value(DocumentKind::Manifest, bad_schema).unwrap_err();
    assert!(errs.iter().any(|e| {
        e.code == "INVALID_ARGUMENT"
            && e.path == "/buildId"
            && !e.detail.is_empty()
            && e.detail != "Schema validation failed"
    }));
}
