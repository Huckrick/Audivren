use crate::{err, Outcome};
use serde_json::{json, Value};
use std::collections::{BTreeMap, BTreeSet};

/// IDs survive rename/removal. A restored UUID regains its own ID, never another's.
pub fn synchronize_registry(project: &mut Value) -> Outcome<BTreeMap<String, u32>> {
    let mut live = BTreeSet::new();
    for field in ["assets", "sounds", "events", "params", "buses", "banks"] {
        for item in project[field]
            .as_array()
            .ok_or_else(|| err("INVALID_PROJECT"))?
        {
            let uuid = item["uuid"]
                .as_str()
                .ok_or_else(|| err("INVALID_PROJECT"))?;
            if !live.insert(uuid.to_string()) {
                return Err(err("DUPLICATE_UUID"));
            }
        }
    }
    let mut ids = BTreeMap::new();
    let mut used = BTreeSet::new();
    let mut entries = project["registry"]["entries"]
        .as_array()
        .ok_or_else(|| err("INVALID_REGISTRY"))?
        .clone();
    let mut next = project["registry"]["nextId"]
        .as_u64()
        .ok_or_else(|| err("INVALID_REGISTRY"))?;
    if next == 0 || next > u32::MAX as u64 {
        return Err(err("INVALID_REGISTRY"));
    }
    for entry in &mut entries {
        let uuid = entry["uuid"]
            .as_str()
            .ok_or_else(|| err("INVALID_REGISTRY"))?
            .to_string();
        let id = entry["id"]
            .as_u64()
            .filter(|id| *id > 0 && *id < next)
            .ok_or_else(|| err("INVALID_REGISTRY"))? as u32;
        if ids.insert(uuid.clone(), id).is_some()
            || !used.insert(id)
            || !entry["deleted"].is_boolean()
        {
            return Err(err("INVALID_REGISTRY"));
        }
        entry["deleted"] = json!(!live.contains(&uuid));
    }
    for uuid in live {
        if !ids.contains_key(&uuid) {
            if next >= u32::MAX as u64 {
                return Err(err("ID_EXHAUSTED"));
            }
            ids.insert(uuid.clone(), next as u32);
            entries.push(json!({"uuid":uuid,"id":next,"deleted":false}));
            next += 1;
        }
    }
    entries.sort_by_key(|e| e["id"].as_u64().unwrap_or(0));
    project["registry"] = json!({"nextId":next,"entries":entries});
    Ok(ids)
}
