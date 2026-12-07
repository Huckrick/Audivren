//! WP00 authoring/IR validation only. No media, compiler or audio implementation.
use serde::Serialize;
use serde_json::Value;
use std::{
    collections::{HashMap, HashSet},
    sync::OnceLock,
};

pub mod generated {
    pub mod bank;
    pub mod manifest;
    pub mod project;
}
pub use generated::{bank::RuntimeBank, manifest::RuntimeManifest, project::AuthoringProject};

pub const MAX_DOCUMENT_BYTES: usize = 1_048_576;
pub const RUNTIME_VERSION: &str = "0.1.0";
const FEATURES: &[&str] = &[
    "buffer",
    "events",
    "bus",
    "spatial",
    "random",
    "sequence",
    "layer",
    "state",
    "switch",
    "rtpc",
    "filter",
    "loop",
    "media",
    "asset-trim",
];

#[derive(Clone, Copy)]
pub enum DocumentKind {
    Project,
    Manifest,
    Bank,
}
impl DocumentKind {
    fn definition(self) -> &'static str {
        match self {
            Self::Project => "AuthoringProject",
            Self::Manifest => "RuntimeManifest",
            Self::Bank => "RuntimeBank",
        }
    }
}
#[derive(Debug, Serialize)]
pub struct ValidationIssue {
    pub code: &'static str,
    pub path: String,
    pub detail: String,
}
fn issue(code: &'static str, path: &str, detail: &str) -> ValidationIssue {
    ValidationIssue {
        code,
        path: path.to_owned(),
        detail: detail.to_owned(),
    }
}
fn fail(code: &'static str, path: &str, detail: &str) -> Vec<ValidationIssue> {
    vec![issue(code, path, detail)]
}
fn key(v: &Value) -> String {
    v.as_str()
        .map(str::to_owned)
        .unwrap_or_else(|| v.to_string())
}
fn array<'a>(v: &'a Value, field: &str) -> &'a [Value] {
    v[field].as_array().map(Vec::as_slice).unwrap_or(&[])
}
fn schema_validator(kind: DocumentKind) -> &'static jsonschema::Validator {
    static PROJECT: OnceLock<jsonschema::Validator> = OnceLock::new();
    static MANIFEST: OnceLock<jsonschema::Validator> = OnceLock::new();
    static BANK: OnceLock<jsonschema::Validator> = OnceLock::new();
    let cell = match kind {
        DocumentKind::Project => &PROJECT,
        DocumentKind::Manifest => &MANIFEST,
        DocumentKind::Bank => &BANK,
    };
    cell.get_or_init(|| {
        let mut schema: Value = serde_json::from_str(include_str!(
            "../../../packages/contracts/schema/protocol.schema.json"
        ))
        .expect("trusted schema JSON");
        schema["$ref"] = Value::String(format!("#/definitions/{}", kind.definition()));
        jsonschema::draft7::options()
            .should_validate_formats(true)
            .build(&schema)
            .expect("trusted Draft 7 schema")
    })
}

pub fn normalize_safe_integers(value: &mut Value) {
    // JSON Schema integers are mathematical values, not lexical spellings.
    // JS serializes 1.0/1e2 as 1/100; serde's integer visitor otherwise rejects them.
    match value {
        Value::Number(number) if number.is_f64() => {
            if let Some(n) = number
                .as_f64()
                .filter(|n| n.fract() == 0.0 && n.abs() <= 9_007_199_254_740_991.0)
            {
                *value = Value::Number((n as i64).into());
            }
        }
        Value::Array(values) => values.iter_mut().for_each(normalize_safe_integers),
        Value::Object(values) => values.values_mut().for_each(normalize_safe_integers),
        _ => {}
    }
}

pub fn validate_document(kind: DocumentKind, input: &[u8]) -> Result<(), Vec<ValidationIssue>> {
    if input.len() > MAX_DOCUMENT_BYTES {
        return Err(fail("INVALID_ARGUMENT", "", "Document exceeds 1 MiB limit"));
    }
    let mut value: Value = serde_json::from_slice(input).map_err(|_| {
        fail(
            "INVALID_ARGUMENT",
            "",
            "Invalid UTF-8 JSON or excessive nesting",
        )
    })?;
    normalize_safe_integers(&mut value);
    if value.get("schemaVersion").is_some_and(|v| v != 1) {
        return Err(fail(
            "INCOMPATIBLE_BUILD",
            "/schemaVersion",
            "Unsupported schema version",
        ));
    }
    let errors: Vec<_> = schema_validator(kind)
        .iter_errors(&value)
        .take(32)
        .map(|e| {
            let detail: String = e.to_string().chars().take(240).collect();
            issue("INVALID_ARGUMENT", &e.instance_path.to_string(), &detail)
        })
        .collect();
    if !errors.is_empty() {
        return Err(errors);
    }
    // Compile-time generated model parity is exercised on every accepted schema instance.
    let typed = match kind {
        DocumentKind::Project => {
            serde_json::from_value::<AuthoringProject>(value.clone()).map(|_| ())
        }
        DocumentKind::Manifest => {
            serde_json::from_value::<RuntimeManifest>(value.clone()).map(|_| ())
        }
        DocumentKind::Bank => serde_json::from_value::<RuntimeBank>(value.clone()).map(|_| ()),
    };
    typed.map_err(|_| {
        fail(
            "INVALID_ARGUMENT",
            "",
            "Generated Rust type rejected schema instance",
        )
    })?;
    validate_semantics(kind, &value)
}

fn valid_path(value: &str) -> bool {
    !value.is_empty()
        && value.trim() == value
        && !value.starts_with('/')
        && !value
            .chars()
            .any(|c| c == '\\' || c == ':' || c == '%' || c == '?' || c == '#' || c.is_control())
        && value
            .split('/')
            .all(|s| !s.is_empty() && s != "." && s != "..")
}
fn reference(v: &Value, set: &HashSet<String>, path: &str, errors: &mut Vec<ValidationIssue>) {
    if !set.contains(&key(v)) {
        errors.push(issue("UNKNOWN_ID", path, "Dangling reference"));
    }
}
fn check_graph(
    graph: &HashMap<String, Vec<String>>,
    limit: usize,
    path: &str,
    errors: &mut Vec<ValidationIssue>,
) {
    // Iterative traversal bounds untrusted graphs without recursive stack growth.
    let mut heights: HashMap<String, usize> = HashMap::new();
    for root in graph.keys() {
        if heights.contains_key(root) {
            continue;
        }
        let mut stack = vec![(root.clone(), false)];
        let mut active = HashSet::new();
        while let Some((node, exiting)) = stack.pop() {
            if exiting {
                let height = 1 + graph
                    .get(&node)
                    .into_iter()
                    .flatten()
                    .filter_map(|c| heights.get(c))
                    .copied()
                    .max()
                    .unwrap_or(0);
                if height > limit {
                    errors.push(issue(
                        "INVALID_ARGUMENT",
                        path,
                        "Graph nesting limit exceeded",
                    ));
                    return;
                }
                active.remove(&node);
                heights.insert(node, height);
                continue;
            }
            if heights.contains_key(&node) {
                continue;
            }
            if active.contains(&node) {
                errors.push(issue("INVALID_ARGUMENT", path, "Graph cycle"));
                return;
            }
            if active.len() >= limit {
                errors.push(issue(
                    "INVALID_ARGUMENT",
                    path,
                    "Graph nesting limit exceeded",
                ));
                return;
            }
            active.insert(node.clone());
            stack.push((node.clone(), true));
            if let Some(children) = graph.get(&node) {
                for child in children.iter().rev() {
                    stack.push((child.clone(), false));
                }
            }
        }
    }
}

fn validate_semantics(kind: DocumentKind, v: &Value) -> Result<(), Vec<ValidationIssue>> {
    let mut errors = Vec::new();
    if matches!(kind, DocumentKind::Bank) {
        for field in ["assets", "events", "dependencies"] {
            let mut seen = HashSet::new();
            for id in array(v, field) {
                if !seen.insert(key(id)) {
                    errors.push(issue("INVALID_ARGUMENT", field, "Duplicate bank reference"));
                }
            }
        }
        if array(v, "dependencies").contains(&v["id"]) {
            errors.push(issue(
                "INVALID_ARGUMENT",
                "/dependencies",
                "Bank cannot depend on itself",
            ));
        }
        return if errors.is_empty() {
            Ok(())
        } else {
            Err(errors)
        };
    }
    let authoring = matches!(kind, DocumentKind::Project);
    if !authoring {
        let range = v["runtimeRange"].as_str().unwrap_or_default();
        // Wire comparator intersections use the specification's space-separated form.
        let normalized = range.split_whitespace().collect::<Vec<_>>().join(", ");
        if !semver::VersionReq::parse(&normalized)
            .is_ok_and(|r| r.matches(&semver::Version::new(0, 1, 0)))
        {
            errors.push(issue(
                "INCOMPATIBLE_BUILD",
                "/runtimeRange",
                "Runtime version does not satisfy range",
            ));
        }
        for feature in array(v, "requiredFeatures") {
            if !FEATURES.contains(&feature.as_str().unwrap_or_default()) {
                errors.push(issue(
                    "UNSUPPORTED_FEATURE",
                    "/requiredFeatures",
                    "Unknown required feature",
                ));
            }
        }
        for bank in array(v, "banks") {
            if bank["buildId"] != v["buildId"] {
                errors.push(issue("INCOMPATIBLE_BUILD", "/banks", "Mixed build IDs"));
            }
            if !valid_path(bank["url"].as_str().unwrap_or_default()) {
                errors.push(issue(
                    "INVALID_ARGUMENT",
                    "/banks/url",
                    "Invalid relative URL",
                ));
            }
        }
    }
    let id_field = if authoring { "uuid" } else { "id" };
    let groups = ["assets", "sounds", "events", "params", "buses", "banks"];
    let mut global = HashSet::new();
    let mut sets = HashMap::new();
    for field in groups {
        let mut ids = HashSet::new();
        let mut names = HashSet::new();
        for entity in array(v, field) {
            let id = key(&entity[id_field]);
            if !global.insert(id.clone()) {
                errors.push(issue(
                    "INVALID_ARGUMENT",
                    field,
                    "Duplicate ID in unified namespace",
                ));
            }
            ids.insert(id);
            if let Some(name) = entity.get("uniqueName").or_else(|| entity.get("name")) {
                if !names.insert(key(name)) {
                    errors.push(issue("INVALID_ARGUMENT", field, "Duplicate name"));
                }
            }
        }
        sets.insert(field, ids);
    }
    for (idx, asset) in array(v, "assets").iter().enumerate() {
        let is_media = asset["playbackMode"] == "media";
        let frames = asset["frames"].as_u64().unwrap_or(0);
        let rate = asset["sampleRateHz"].as_u64().unwrap_or(0);
        if rate > 0 {
            let max_sec = if is_media { 3600 } else { 30 };
            if frames > rate.saturating_mul(max_sec) {
                errors.push(issue(
                    "BUDGET_EXCEEDED",
                    &format!("/assets/{idx}/frames"),
                    if is_media {
                        "Media asset exceeds 3600s duration limit"
                    } else {
                        "Buffer asset exceeds 30s duration limit; switch to Media playbackMode"
                    },
                ));
            }
        }
        if let Some(region) = asset.get("loop").filter(|r| !r.is_null()) {
            let start = region["startFrame"].as_u64().unwrap_or(0);
            let end = region["endFrame"].as_u64().unwrap_or(0);
            if is_media {
                errors.push(issue(
                    "UNSUPPORTED_FEATURE",
                    &format!("/assets/{idx}/loop"),
                    "Media assets do not support frame-accurate loop regions",
                ));
            } else if start >= end || end > frames {
                errors.push(issue(
                    "INVALID_ARGUMENT",
                    &format!("/assets/{idx}/loop"),
                    "Invalid source frame interval",
                ));
            }
        }
        if (asset["loadPolicy"] == "media") != is_media {
            errors.push(issue(
                "INVALID_ARGUMENT",
                &format!("/assets/{idx}/loadPolicy"),
                "Media policy/mode mismatch",
            ));
        }
        if is_media && asset["spatial"] == true {
            errors.push(issue(
                "UNSUPPORTED_FEATURE",
                &format!("/assets/{idx}/spatial"),
                "Media assets are 2D-only and do not support 3D spatialization",
            ));
        }
        if authoring {
            if !valid_path(asset["path"].as_str().unwrap_or_default()) {
                errors.push(issue(
                    "INVALID_ARGUMENT",
                    &format!("/assets/{idx}/path"),
                    "Invalid project relative path",
                ));
            }
        } else {
            for (vidx, variant) in array(asset, "variants").iter().enumerate() {
                if !valid_path(variant["url"].as_str().unwrap_or_default()) {
                    errors.push(issue(
                        "INVALID_ARGUMENT",
                        &format!("/assets/{idx}/variants/{vidx}/url"),
                        "Invalid relative URL",
                    ));
                }
            }
        }
    }
    let mut sound_graph = HashMap::new();
    for sound in array(v, "sounds") {
        let mut children: Vec<Value> = array(sound, "children").to_vec();
        if sound["type"] == "switch" {
            reference(
                &sound["parameterId"],
                &sets["params"],
                "/sounds/parameterId",
                &mut errors,
            );
            let param = array(v, "params")
                .iter()
                .find(|p| p[id_field] == sound["parameterId"]);
            let branches = array(sound, "branches");
            let values: HashSet<_> = branches.iter().map(|b| key(&b["value"])).collect();
            if param.is_none_or(|p| {
                !matches!(p["type"].as_str(), Some("state" | "switch"))
                    || values != array(p, "values").iter().map(key).collect()
            }) || values.len() != branches.len()
            {
                errors.push(issue(
                    "INVALID_ARGUMENT",
                    "/sounds/branches",
                    "Switch branches must uniquely cover all discrete parameter values",
                ));
            }
            children.extend(branches.iter().map(|b| b["soundId"].clone()));
        }
        for child in &children {
            reference(child, &sets["sounds"], "/sounds/children", &mut errors);
        }
        sound_graph.insert(key(&sound[id_field]), children.iter().map(key).collect());
        if let Some(asset) = sound.get("assetId") {
            reference(asset, &sets["assets"], "/sounds/assetId", &mut errors);
        }
        if let Some(bus) = sound.get("busId").filter(|v| !v.is_null()) {
            reference(bus, &sets["buses"], "/sounds/busId", &mut errors);
        }
        let mut seen_state_offsets = HashSet::new();
        for offset in array(sound, "stateOffsets") {
            reference(
                &offset["parameterId"],
                &sets["params"],
                "/sounds/stateOffsets/parameterId",
                &mut errors,
            );
            let param = array(v, "params")
                .iter()
                .find(|p| p[id_field] == offset["parameterId"]);
            if param.is_none_or(|p| {
                p["type"] != "state" || !array(p, "values").contains(&offset["value"])
            }) {
                errors.push(issue(
                    "INVALID_ARGUMENT",
                    "/sounds/stateOffsets",
                    "State offset requires a state parameter and declared value",
                ));
            }
            if !seen_state_offsets.insert((key(&offset["parameterId"]), key(&offset["value"]))) {
                errors.push(issue(
                    "INVALID_ARGUMENT",
                    "/sounds/stateOffsets",
                    "Duplicate state offset for parameter value",
                ));
            }
        }
        if sound["type"] == "random" {
            let weights = array(sound, "weights");
            if weights.len() != children.len()
                || weights.iter().any(|w| {
                    !w.as_f64()
                        .is_some_and(|x| x.is_finite() && (0.0..=1e9).contains(&x))
                })
                || !weights.iter().any(|w| w.as_f64().is_some_and(|x| x > 0.0))
            {
                errors.push(issue(
                    "INVALID_ARGUMENT",
                    "/sounds/weights",
                    "Invalid random weights",
                ));
            }
            for (field, lo, hi) in [
                ("randomGainDb", -120.0, 24.0),
                ("randomPitchSemitones", -48.0, 48.0),
            ] {
                let min = sound[field]["min"].as_f64();
                let max = sound[field]["max"].as_f64();
                if !min.is_some_and(|x| x.is_finite() && (lo..=hi).contains(&x))
                    || !max.is_some_and(|x| x.is_finite() && (lo..=hi).contains(&x))
                    || min > max
                {
                    errors.push(issue(
                        "INVALID_ARGUMENT",
                        "/sounds",
                        "Invalid or reversed random range",
                    ));
                }
            }
        }
    }
    let depth = if authoring {
        v["settings"]["maxContainerDepth"].as_u64().unwrap_or(16) as usize
    } else {
        16
    };
    check_graph(&sound_graph, depth, "/sounds", &mut errors);
    for entity in array(v, "sounds").iter().chain(array(v, "events")) {
        for binding in array(entity, "bindings") {
            reference(
                &binding["parameterId"],
                &sets["params"],
                "/bindings/parameterId",
                &mut errors,
            );
            let p = array(v, "params")
                .iter()
                .find(|p| p[id_field] == binding["parameterId"]);
            let limits = match binding["target"].as_str() {
                Some("gain") => (-120.0, 24.0),
                Some("pitch") => (-48.0, 48.0),
                _ => (20.0, 24000.0),
            };
            if p.is_none_or(|p| {
                p["type"] != "rtpc"
                    || array(p, "curve").iter().any(|point| {
                        point["output"]
                            .as_f64()
                            .is_none_or(|n| n < limits.0 || n > limits.1)
                    })
            }) {
                errors.push(issue(
                    "INVALID_ARGUMENT",
                    "/bindings",
                    "Binding requires RTPC with outputs in target units/range",
                ));
            }
        }
    }
    let sound_map: HashMap<_, _> = array(v, "sounds")
        .iter()
        .map(|s| (key(&s[id_field]), s))
        .collect();
    let asset_map: HashMap<_, _> = array(v, "assets")
        .iter()
        .map(|a| (key(&a[id_field]), a))
        .collect();
    for event in array(v, "events") {
        let filters = array(event, "bindings")
            .iter()
            .filter(|b| b["target"] == "filter")
            .count();
        let pitch = array(event, "bindings")
            .iter()
            .any(|b| b["target"] == "pitch");
        let mut seen = HashSet::new();
        for action in array(event, "actions").iter().filter(|a| a["op"] == "play") {
            validate_voice_path(
                &key(&action["soundId"]),
                filters,
                pitch,
                action.get("loop").and_then(Value::as_bool),
                &sound_map,
                &asset_map,
                &mut seen,
                &mut errors,
                0,
            );
            let sound = sound_map.get(&key(&action["soundId"]));
            if sound.is_some_and(|s| {
                s["type"] == "single"
                    && asset_map
                        .get(&key(&s["assetId"]))
                        .is_some_and(|a| a["playbackMode"] == "media")
            }) && (array(event, "actions").len() != 1
                || action.get("delayMs").and_then(Value::as_f64).unwrap_or(0.0) > 0.0
                || event
                    .get("pitchSemitones")
                    .and_then(Value::as_f64)
                    .unwrap_or(0.0)
                    != 0.0)
            {
                errors.push(issue(
                    "UNSUPPORTED_FEATURE",
                    "/events/actions",
                    "Media supports a single ordinary Play event without Delay or Pitch",
                ));
            }
        }
    }
    for event in array(v, "events") {
        reference(
            &event["busId"],
            &sets["buses"],
            "/events/busId",
            &mut errors,
        );
        for action in array(event, "actions") {
            match action["op"].as_str() {
                Some("play") => {
                    reference(
                        &action["soundId"],
                        &sets["sounds"],
                        "/events/actions/soundId",
                        &mut errors,
                    );
                }
                Some("setGain") => {
                    if action["target"] == "bus" {
                        if let Some(bus) = action.get("busId").filter(|v| !v.is_null()) {
                            reference(bus, &sets["buses"], "/events/actions/busId", &mut errors);
                        } else {
                            errors.push(issue(
                                "INVALID_ARGUMENT",
                                "/events/actions/busId",
                                "setGain targeting bus requires busId",
                            ));
                        }
                    }
                }
                Some("setState") => {
                    reference(
                        &action["parameterId"],
                        &sets["params"],
                        "/events/actions/parameterId",
                        &mut errors,
                    );
                    let param = array(v, "params")
                        .iter()
                        .find(|p| p[id_field] == action["parameterId"]);
                    if param.is_none_or(|p| {
                        p["type"] != "state" || !array(p, "values").contains(&action["value"])
                    }) {
                        errors.push(issue(
                            "INVALID_ARGUMENT",
                            "/events/actions/value",
                            "setState requires a state parameter and declared value",
                        ));
                    }
                }
                Some("setRTPC") => {
                    reference(
                        &action["parameterId"],
                        &sets["params"],
                        "/events/actions/parameterId",
                        &mut errors,
                    );
                    let param = array(v, "params")
                        .iter()
                        .find(|p| p[id_field] == action["parameterId"]);
                    let val = action["value"].as_f64();
                    if param.is_none_or(|p| {
                        p["type"] != "rtpc"
                            || val.is_none_or(|n| {
                                n < p["range"]["min"].as_f64().unwrap_or(0.0)
                                    || n > p["range"]["max"].as_f64().unwrap_or(0.0)
                            })
                    }) {
                        errors.push(issue(
                            "INVALID_ARGUMENT",
                            "/events/actions/value",
                            "setRTPC requires an RTPC parameter and value in range",
                        ));
                    }
                }
                _ => {}
            }
        }
        let actions = array(event, "actions");
        let mut dag: HashMap<String, Vec<String>> = HashMap::new();
        for (idx, action) in actions.iter().enumerate() {
            let is_unwired = action.get("unwired").and_then(Value::as_bool) == Some(true);
            if let Some(after) = action.get("after").filter(|v| !v.is_null()) {
                if is_unwired {
                    errors.push(issue(
                        "INVALID_ARGUMENT",
                        "/events/actions/unwired",
                        "Action cannot be both unwired and triggered by an upstream action",
                    ));
                }
                let upstream = after["index"].as_u64().map(|n| n as usize);
                if upstream.is_none_or(|u| u >= actions.len() || u == idx) {
                    errors.push(issue(
                        "INVALID_ARGUMENT",
                        "/events/actions/after",
                        "Action trigger reference is out of bounds or self-referential",
                    ));
                } else if let Some(u) = upstream {
                    if actions[u]["op"] == "stopSelf" {
                        errors.push(issue(
                            "INVALID_ARGUMENT",
                            "/events/actions/after",
                            "Cannot trigger downstream action after stopSelf",
                        ));
                    }
                    dag.entry(idx.to_string()).or_default().push(u.to_string());
                }
            }
        }
        if !dag.is_empty() {
            check_graph(
                &dag,
                actions.len() + 1,
                "/events/actions/after",
                &mut errors,
            );
        }
    }
    let mut bus_graph = HashMap::new();
    let mut masters = 0;
    for bus in array(v, "buses") {
        let parent = &bus["parentId"];
        if parent.is_null() {
            masters += 1;
        } else {
            reference(parent, &sets["buses"], "/buses/parentId", &mut errors);
        }
        bus_graph.insert(
            key(&bus[id_field]),
            if parent.is_null() {
                vec![]
            } else {
                vec![key(parent)]
            },
        );
    }
    if masters != 1 {
        errors.push(issue(
            "INVALID_ARGUMENT",
            "/buses",
            "Exactly one master bus is required",
        ));
    }
    check_graph(&bus_graph, 256, "/buses", &mut errors);
    for param in array(v, "params") {
        if param["type"] == "rtpc" {
            let lo = param["range"]["min"].as_f64().unwrap_or(0.0);
            let hi = param["range"]["max"].as_f64().unwrap_or(0.0);
            let default = param["default"].as_f64().unwrap_or(0.0);
            if lo >= hi || default < lo || default > hi {
                errors.push(issue(
                    "INVALID_ARGUMENT",
                    "/params/range",
                    "Invalid RTPC range/default",
                ));
            }
            let mut previous = None;
            for point in array(param, "curve") {
                let input = point["input"].as_f64().unwrap_or(0.0);
                if input < lo || input > hi || previous.is_some_and(|p| input <= p) {
                    errors.push(issue(
                        "INVALID_ARGUMENT",
                        "/params/curve",
                        "Curve inputs must increase within authored range",
                    ));
                    break;
                }
                previous = Some(input);
            }
        } else {
            let vals = array(param, "values");
            let mut seen_vals = HashSet::new();
            let dup = vals
                .iter()
                .any(|v| v.as_str().map(|s| !seen_vals.insert(s)).unwrap_or(true));
            if dup
                || !vals.contains(&param["default"])
                || (param["type"] == "state" && param["scope"] != "global")
            {
                errors.push(issue(
                    "INVALID_ARGUMENT",
                    "/params",
                    "Invalid discrete parameter values/default/scope",
                ));
            }
        }
    }
    if authoring {
        let mut registry_ids = HashSet::new();
        let mut registry_uuids = HashSet::new();
        let mut live = HashSet::new();
        let mut max = 0;
        for entry in array(&v["registry"], "entries") {
            let id = entry["id"].as_u64().unwrap_or(0);
            let uuid = key(&entry["uuid"]);
            if !registry_ids.insert(id) || !registry_uuids.insert(uuid.clone()) {
                errors.push(issue(
                    "INVALID_ARGUMENT",
                    "/registry",
                    "Registry ID/UUID reuse",
                ));
            }
            if entry["deleted"] == false {
                live.insert(uuid.clone());
            } else if global.contains(&uuid) {
                errors.push(issue(
                    "INVALID_ARGUMENT",
                    "/registry",
                    "Tombstoned entity is still live",
                ));
            }
            max = max.max(id);
        }
        if live != global || v["registry"]["nextId"].as_u64().unwrap_or(0) <= max {
            errors.push(issue(
                "INVALID_ARGUMENT",
                "/registry",
                "Registry/live entity mismatch or nextId reused",
            ));
        }
        let mut bank_graph = HashMap::new();
        for bank in array(v, "banks") {
            for id in array(bank, "entryEvents") {
                reference(id, &sets["events"], "/banks/entryEvents", &mut errors);
            }
            for id in array(bank, "dynamicKeep") {
                reference(id, &sets["assets"], "/banks/dynamicKeep", &mut errors);
            }
            for id in array(bank, "dependencies") {
                reference(id, &sets["banks"], "/banks/dependencies", &mut errors);
            }
            bank_graph.insert(
                key(&bank["uuid"]),
                array(bank, "dependencies").iter().map(key).collect(),
            );
        }
        check_graph(&bank_graph, 256, "/banks", &mut errors);
        let mut work_ids = HashSet::new();
        for unit in array(v, "workUnits") {
            let id = key(&unit["uuid"]);
            if !work_ids.insert(id.clone())
                || global.contains(&id)
                || unit["uuid"] == v["projectId"]
            {
                errors.push(issue(
                    "INVALID_ARGUMENT",
                    "/workUnits",
                    "Duplicate organization UUID",
                ));
            }
        }
        if global.contains(&key(&v["projectId"])) {
            errors.push(issue(
                "INVALID_ARGUMENT",
                "/projectId",
                "Project UUID reused",
            ));
        }
        let mut work_graph = HashMap::new();
        for unit in array(v, "workUnits") {
            for id in array(unit, "objects") {
                reference(id, &global, "/workUnits/objects", &mut errors);
            }
            for id in array(unit, "dependencies") {
                reference(id, &work_ids, "/workUnits/dependencies", &mut errors);
            }
            work_graph.insert(
                key(&unit["uuid"]),
                array(unit, "dependencies").iter().map(key).collect(),
            );
        }
        check_graph(&work_graph, 256, "/workUnits", &mut errors);
    }
    if errors.is_empty() {
        Ok(())
    } else {
        Err(errors)
    }
}

#[allow(clippy::too_many_arguments)]
fn validate_voice_path(
    id: &str,
    inherited_filters: usize,
    inherited_pitch: bool,
    loop_override: Option<bool>,
    sounds: &HashMap<String, &Value>,
    assets: &HashMap<String, &Value>,
    seen: &mut HashSet<(String, usize, bool, Option<bool>)>,
    errors: &mut Vec<ValidationIssue>,
    depth: usize,
) {
    if depth >= 16
        || !seen.insert((
            id.to_string(),
            inherited_filters,
            inherited_pitch,
            loop_override,
        ))
    {
        return;
    }
    let Some(sound) = sounds.get(id) else {
        return;
    };
    let filters = inherited_filters
        + array(sound, "bindings")
            .iter()
            .filter(|b| b["target"] == "filter")
            .count();
    let pitch = inherited_pitch
        || array(sound, "bindings")
            .iter()
            .any(|b| b["target"] == "pitch");
    if filters > 1 {
        errors.push(issue(
            "INVALID_ARGUMENT",
            "/bindings",
            "Multiple dynamic Filter sources on one voice path",
        ));
        return;
    }
    if sound["type"] == "single" {
        if let Some(asset) = assets.get(&key(&sound["assetId"])) {
            if pitch && loop_override.unwrap_or(!asset["loop"].is_null()) {
                errors.push(issue(
                    "UNSUPPORTED_FEATURE",
                    "/bindings",
                    "Dynamic Pitch with Loop is not supported by P0 pause/resume",
                ));
            }
            if asset["playbackMode"] == "media"
                && (depth > 0
                    || pitch
                    || filters > 0
                    || sound["pitchSemitones"].as_f64() != Some(0.0))
            {
                errors.push(issue(
                    "UNSUPPORTED_FEATURE",
                    "/sounds",
                    "Media requires an ordinary single sound without Pitch/Filter",
                ));
            }
        }
    } else {
        for child in array(sound, "children") {
            validate_voice_path(
                &key(child),
                filters,
                pitch,
                loop_override,
                sounds,
                assets,
                seen,
                errors,
                depth + 1,
            );
        }
        for branch in array(sound, "branches") {
            validate_voice_path(
                &key(&branch["soundId"]),
                filters,
                pitch,
                loop_override,
                sounds,
                assets,
                seen,
                errors,
                depth + 1,
            );
        }
    }
}

pub fn validate_bank_against_manifest(
    manifest: &Value,
    bank: &[u8],
) -> Result<(), Vec<ValidationIssue>> {
    validate_document(DocumentKind::Bank, bank)?;
    let mut b: Value =
        serde_json::from_slice(bank).map_err(|_| fail("INVALID_ARGUMENT", "", "Invalid bank"))?;
    normalize_safe_integers(&mut b);
    if b["buildId"] != manifest["buildId"] {
        return Err(fail("INCOMPATIBLE_BUILD", "/buildId", "Mixed build IDs"));
    }
    let mut errors = Vec::new();
    let banks: HashSet<_> = array(manifest, "banks")
        .iter()
        .map(|v| key(&v["id"]))
        .collect();
    reference(&b["id"], &banks, "/id", &mut errors);
    for field in ["events", "assets", "dependencies"] {
        let target = if field == "dependencies" {
            "banks"
        } else {
            field
        };
        let ids: HashSet<_> = array(manifest, target)
            .iter()
            .map(|v| key(&v["id"]))
            .collect();
        for id in array(&b, field) {
            reference(id, &ids, field, &mut errors);
        }
    }
    if errors.is_empty() {
        Ok(())
    } else {
        Err(errors)
    }
}

pub fn validate_bundle(manifest: &[u8], bank: &[u8]) -> Result<(), Vec<ValidationIssue>> {
    validate_document(DocumentKind::Manifest, manifest)?;
    let mut m: Value = serde_json::from_slice(manifest)
        .map_err(|_| fail("INVALID_ARGUMENT", "", "Invalid manifest"))?;
    normalize_safe_integers(&mut m);
    validate_bank_against_manifest(&m, bank)
}
