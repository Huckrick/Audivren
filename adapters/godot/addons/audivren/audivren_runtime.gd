class_name AudivrenRuntime
extends Node
## Lightweight Godot 4 runtime for compiled Audivren v1 builds (manifest.json + banks/*.json).
## - On Godot Web (HTML5) exports: delegates via JavaScriptBridge to the bundled Web Audio
##   runtime (no SharedArrayBuffer / COOP / COEP headers required; avoids Godot Web audio quirks).
## - On Godot Native (macOS/Windows/Linux/iOS/Android): executes the v1 Event/Container/RTPC/Bank
##   graph natively on Godot's AudioServer using pooled AudioStreamPlayer / AudioStreamPlayer3D nodes.

signal bank_loaded(bank_name: String)
signal bank_unloaded(bank_name: String)
signal event_posted(event_name: String, instance_id: int)
signal runtime_error(code: String, detail: String)

@export var max_voices: int = 32
@export var base_dir: String = "res://audio"
@export var use_web_bridge_on_html5: bool = true

var _manifest: Dictionary = {}
var _assets_by_id: Dictionary = {}
var _sounds_by_id: Dictionary = {}
var _events_by_name: Dictionary = {}
var _events_by_id: Dictionary = {}
var _params_by_id: Dictionary = {}
var _params_by_name: Dictionary = {}
var _buses_by_id: Dictionary = {}
var _banks_by_name: Dictionary = {}
var _banks_by_id: Dictionary = {}

var _loaded_banks: Dictionary = {} # bank_id -> { "refs": int, "data": Dictionary }
var _live_players: Dictionary = {}
var _prepared: Dictionary = {}
var _rng: int = 0x9e3779b9
var _stream_cache: Dictionary = {} # asset_id -> AudioStream
var _asset_pins: Dictionary = {}   # asset_id -> int

var _global_rtpc: Dictionary = {}
var _emitter_rtpc: Dictionary = {}
var _instance_rtpc: Dictionary = {}
var _global_state: Dictionary = {}
var _emitter_switch: Dictionary = {}
var _global_switch: Dictionary = {}

var _seq_cursors: Dictionary = {}
var _random_last: Dictionary = {}
var _last_post_ms: Dictionary = {}
var _next_instance_id: int = 1
var _next_emitter_id: int = 1
var _emitters: Dictionary = {}     # emitter_id -> { "position": Vector3, "forward": Vector3, "up": Vector3, "config": Dictionary }
var _instances: Dictionary = {}    # instance_id -> Dictionary
var _pool_2d: Array[AudioStreamPlayer] = []
var _pool_3d: Array[AudioStreamPlayer3D] = []
var _user_volume_db: float = 0.0
var _web_mode: bool = false
var _web_handle_js: Variant = null

func _ready() -> void:
	_web_mode = use_web_bridge_on_html5 and OS.has_feature("web") and Engine.has_singleton("JavaScriptBridge")

## Initialize runtime from a compiled Audivren output directory containing manifest.json.
func initialize(build_dir: String = "") -> Error:
	if not build_dir.is_empty():
		base_dir = build_dir
	var manifest_path := base_dir.path_join("manifest.json")
	if _web_mode:
		return await _web_async("initialize", [manifest_path.trim_prefix("res://")])

	if not FileAccess.file_exists(manifest_path):
		runtime_error.emit("LOAD_FAILED", "Missing manifest: " + manifest_path)
		return ERR_FILE_NOT_FOUND
	var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string(manifest_path))
	if typeof(parsed) != TYPE_DICTIONARY or int(parsed.get("schemaVersion", 0)) != 1:
		runtime_error.emit("INCOMPATIBLE_BUILD", "Unsupported manifest schemaVersion")
		return ERR_PARSE_ERROR

	for iid in _instances.keys():
		stop_instance(int(iid), 0)
	_rng = 0x9e3779b9
	for table in [_prepared, _loaded_banks, _asset_pins, _stream_cache, _seq_cursors, _random_last, _last_post_ms, _global_state, _global_rtpc, _global_switch, _emitter_rtpc, _emitter_switch, _emitters]:
		table.clear()
	_manifest = parsed
	_assets_by_id.clear()
	_sounds_by_id.clear()
	_events_by_name.clear()
	_events_by_id.clear()
	_params_by_id.clear()
	_params_by_name.clear()
	_buses_by_id.clear()
	_banks_by_name.clear()
	_banks_by_id.clear()

	for a in _manifest.get("assets", []):
		_assets_by_id[int(a["id"])] = a
	for s in _manifest.get("sounds", []):
		_sounds_by_id[int(s["id"])] = s
	for ev in _manifest.get("events", []):
		_events_by_id[int(ev["id"])] = ev
		_events_by_name[String(ev["uniqueName"])] = ev
	for pr in _manifest.get("params", []):
		var pid := int(pr["id"])
		_params_by_id[pid] = pr
		_params_by_name[String(pr["name"])] = pr
		match String(pr.get("type", "")):
			"rtpc":
				_global_rtpc[pid] = float(pr.get("default", 0.0))
			"state":
				_global_state[pid] = String(pr.get("default", ""))
			"switch":
				_global_switch[pid] = String(pr.get("default", ""))
	for b in _manifest.get("buses", []):
		_buses_by_id[int(b["id"])] = b
		_ensure_audio_bus(b)
	for bk in _manifest.get("banks", []):
		_banks_by_id[int(bk["id"])] = bk
		var bname := String(bk.get("url", "")).get_file().get_basename()
		_banks_by_name[bname] = bk
		_banks_by_name[String(bk.get("name", bname))] = bk
	return OK

func load_bank(bank_name_or_id: Variant) -> Error:
	if _web_mode:
		return await _web_async("loadBank", [bank_name_or_id])
	return _load_native(bank_name_or_id, {})

func _load_native(bank_name_or_id: Variant, visiting: Dictionary) -> Error:
	var ref: Dictionary = _resolve_bank_ref(bank_name_or_id)
	if ref.is_empty():
		runtime_error.emit("UNKNOWN_ID", "Unknown bank: " + str(bank_name_or_id))
		return ERR_DOES_NOT_EXIST
	var bid := int(ref["id"])
	if visiting.has(bid):
		return ERR_CYCLIC_LINK
	if _loaded_banks.has(bid):
		_loaded_banks[bid]["refs"] = int(_loaded_banks[bid]["refs"]) + 1
		return OK
	var path := base_dir.path_join(String(ref["url"]))
	if not FileAccess.file_exists(path):
		runtime_error.emit("LOAD_FAILED", "Missing bank file: " + path)
		return ERR_FILE_NOT_FOUND
	var bank_doc: Variant = JSON.parse_string(FileAccess.get_file_as_string(path))
	if typeof(bank_doc) != TYPE_DICTIONARY or int(bank_doc.get("id",-1)) != bid or int(bank_doc.get("schemaVersion", 0)) != 1 or String(bank_doc.get("buildId", "")) != String(_manifest.get("buildId", "")):
		runtime_error.emit("INCOMPATIBLE_BUILD", "Bank buildId mismatch")
		return ERR_PARSE_ERROR
	visiting[bid] = true
	var acquired: Array[int] = []
	for dep_id in bank_doc.get("dependencies", []):
		var error := _load_native(int(dep_id), visiting)
		if error != OK:
			for dep in acquired:
				_unload_native(dep)
			visiting.erase(bid)
			return error
		acquired.append(int(dep_id))
	visiting.erase(bid)
	var staged: Array[int] = []
	for raw_aid in bank_doc.get("assets", []):
		var aid := int(raw_aid)
		var asset: Dictionary = _assets_by_id.get(aid, {})
		if asset.is_empty() or (asset.get("loadPolicy") == "resident" and _load_asset_stream(aid) == null):
			for dep in acquired:
				_unload_native(dep)
			for item in staged:
				if not _asset_pins.has(item):
					_stream_cache.erase(item)
			runtime_error.emit("LOAD_FAILED", "Cannot load asset " + str(aid))
			return ERR_CANT_OPEN
		staged.append(aid)
	for aid in staged:
		_asset_pins[aid] = int(_asset_pins.get(aid, 0)) + 1
	_loaded_banks[bid] = {"refs": 1, "data": bank_doc}
	bank_loaded.emit(String(ref.get("name", String(ref["url"]).get_file().get_basename())))
	return OK

func unload_bank(bank_name_or_id: Variant) -> Error:
	if _web_mode:
		return await _web_async("unloadBank", [bank_name_or_id])
	return _unload_native(bank_name_or_id)

func _unload_native(bank_name_or_id: Variant) -> Error:
	var ref: Dictionary = _resolve_bank_ref(bank_name_or_id)
	if ref.is_empty():
		return ERR_DOES_NOT_EXIST
	var bid := int(ref["id"])
	if not _loaded_banks.has(bid):
		return OK
	var entry: Dictionary = _loaded_banks[bid]
	entry["refs"] = int(entry["refs"]) - 1
	if int(entry["refs"]) > 0:
		return OK
	if entry["data"].get("unloadPolicy", "stop") == "stop":
		for iid in _instances.keys():
			if _instances[iid]["owner"] == bid:
				stop_instance(iid,0)
	_loaded_banks.erase(bid)
	var bank_doc: Dictionary = entry["data"]
	for name in _prepared.keys():
		if _owner(int(_events_by_name[name].id)) < 0:
			release_event(name)
	for raw_aid in bank_doc.get("assets", []):
		var aid := int(raw_aid)
		var next_pins := int(_asset_pins.get(aid, 1)) - 1
		if next_pins <= 0:
			_asset_pins.erase(aid)
			_stream_cache.erase(aid)
		else:
			_asset_pins[aid] = next_pins
	for dep_id in bank_doc.get("dependencies", []):
		_unload_native(int(dep_id))
	bank_unloaded.emit(String(ref.get("name", String(ref["url"]).get_file().get_basename())))
	return OK

func create_emitter(config: Dictionary = {}) -> int:
	var eid := _next_emitter_id
	if _web_mode:
		var result := _web_call("createEmitter", [config])
		if not result.get("ok", false):
			return -1
		eid = int(result.value)
	_next_emitter_id += 1
	_emitters[eid] = {
		"position": Vector3.ZERO,
		"forward": Vector3.FORWARD,
		"up": Vector3.UP,
		"config": config,
	}
	return eid

func set_emitter_pose(emitter_id: int, position: Vector3, forward: Vector3 = Vector3.FORWARD, up: Vector3 = Vector3.UP) -> void:
	if _emitters.has(emitter_id):
		_emitters[emitter_id]["position"] = position
		_emitters[emitter_id]["forward"] = forward
		_emitters[emitter_id]["up"] = up
		for inst in _instances.values():
			if int(inst.get("emitter_id", -1)) == emitter_id:
				for p in inst.get("players", []):
					if p is AudioStreamPlayer3D:
						p.global_position = position
	if _web_mode:
		var pose := {
			"position": [position.x, position.y, position.z],
			"forward": [forward.x, forward.y, forward.z],
			"up": [up.x, up.y, up.z],
		}
		_web_call("setEmitter", [emitter_id, pose])

func remove_emitter(emitter_id: int) -> void:
	stop_emitter(emitter_id)
	_emitters.erase(emitter_id)
	_emitter_rtpc.erase(emitter_id)
	_emitter_switch.erase(emitter_id)
	if _web_mode:
		_web_call("removeEmitter", [emitter_id])

func set_listener_pose(position: Vector3, forward: Vector3, up: Vector3 = Vector3.UP) -> void:
	if _web_mode:
		var pose := {
			"position": [position.x, position.y, position.z],
			"forward": [forward.x, forward.y, forward.z],
			"up": [up.x, up.y, up.z],
		}
		_web_call("setListener", [pose])

func set_user_volume_db(db: float) -> void:
	_user_volume_db = clampf(db, -120.0, 12.0)
	if _web_mode:
		_web_call("setUserVolume", [_user_volume_db])
	else:
		_refresh_all_voices()

func set_state(param_name: String, value: String) -> void:
	if _web_mode:
		_web_call("setState", [param_name, value])
		return
	var pr: Dictionary = _params_by_name.get(param_name, {})
	if pr.is_empty():
		return
	_global_state[int(pr["id"])] = value
	_refresh_all_voices()

func set_switch(param_name: String, value: String, emitter_id: int = -1) -> void:
	if _web_mode:
		var opts := {"emitterId": emitter_id} if emitter_id > 0 else {}
		_web_call("setSwitch", [param_name, value, opts])
		return
	var pr: Dictionary = _params_by_name.get(param_name, {})
	if pr.is_empty():
		return
	var pid := int(pr["id"])
	if emitter_id > 0:
		if not _emitter_switch.has(emitter_id):
			_emitter_switch[emitter_id] = {}
		_emitter_switch[emitter_id][pid] = value
	else:
		_global_switch[pid] = value

func set_rtpc(param_name: String, value: float, emitter_id: int = -1, instance_id: int = -1) -> void:
	if _web_mode:
		var opts := {}
		if emitter_id > 0:
			opts["emitterId"] = emitter_id
		if instance_id > 0:
			opts["instanceId"] = instance_id
		_web_call("setRTPC", [param_name, value, opts])
		return
	var pr: Dictionary = _params_by_name.get(param_name, {})
	if pr.is_empty():
		return
	var pid := int(pr["id"])
	var rng: Dictionary = pr.get("range", {"min": 0.0, "max": 100.0})
	var clamped := clampf(value, float(rng.get("min", 0.0)), float(rng.get("max", 100.0)))
	if instance_id > 0:
		if not _instance_rtpc.has(instance_id):
			_instance_rtpc[instance_id] = {}
		_instance_rtpc[instance_id][pid] = clamped
	elif emitter_id > 0:
		if not _emitter_rtpc.has(emitter_id):
			_emitter_rtpc[emitter_id] = {}
		_emitter_rtpc[emitter_id][pid] = clamped
	else:
		_global_rtpc[pid] = clamped
	_refresh_all_voices()

func _owner(event_id: int) -> int:
	for bid in _loaded_banks:
		if _loaded_banks[bid]["data"].get("events", []).any(func(id): return int(id) == event_id):
			return int(bid)
	return -1

func _event_assets(ev: Dictionary) -> Array[int]:
	var assets: Array[int] = []
	var stack: Array[int] = []
	var seen := {}
	if ev.get("bindings",[]).any(func(b): return b.target == "filter"):
		return [-1]
	for action in ev.get("actions", []):
		if action.get("op") == "play" and not action.get("unwired", false):
			stack.append(int(action.soundId))
	while not stack.is_empty():
		var sid := int(stack.pop_back())
		if seen.has(sid):
			continue
		seen[sid] = true
		var sound: Dictionary = _sounds_by_id.get(sid, {})
		if sound.get("bindings",[]).any(func(b): return b.target == "filter"):
			return [-1]
		if sound.has("assetId"):
			if _assets_by_id.get(int(sound.assetId),{}).get("playbackMode") == "media":
				return [-1]
			assets.append(int(sound.assetId))
		for child in sound.get("children", []):
			stack.append(int(child))
		for branch in sound.get("branches", []):
			stack.append(int(branch.soundId))
	return assets

func post_event(event_name: String, emitter_id: int = -1) -> int:
	if _web_mode:
		var opts := {"emitterId": emitter_id} if emitter_id > 0 else {}
		var result := _web_call("postEvent", [event_name, opts])
		if not result.get("ok", false):
			return -1
		var wid := int(result.value)
		event_posted.emit(event_name, wid)
		return wid

	var ev: Dictionary = _events_by_name.get(event_name, {})
	if ev.is_empty():
		runtime_error.emit("UNKNOWN_ID", "Unknown event: " + event_name)
		return -1
	var ev_id := int(ev["id"])
	var owner := _owner(ev_id)
	if owner < 0:
		runtime_error.emit("BANK_NOT_LOADED", event_name)
		return -1
	for asset in _event_assets(ev):
		if asset < 0:
			runtime_error.emit("UNSUPPORTED_FEATURE", event_name)
			return -1
		if not _stream_cache.has(asset):
			runtime_error.emit("ASSET_NOT_READY", event_name)
			return -1
	var now_ms := Time.get_ticks_msec()
	var cooldown := int(ev.get("cooldownMs", 0))
	if cooldown > 0 and now_ms - int(_last_post_ms.get(ev_id, -1000000)) < cooldown:
		return -1
	var max_inst := int(ev.get("maxInstances", 32))
	var same := 0
	for cur in _instances.values():
		if int(cur["event_id"]) == ev_id:
			same += 1
	if same >= max_inst:
		return -1

	var iid := _next_instance_id
	_next_instance_id += 1
	var inst := {
		"gain_db": 0.0,
		"id": iid,
		"event_id": ev_id,
		"owner": owner,
		"pending": 0,
		"event": ev,
		"emitter_id": emitter_id,
		"players": [],
		"voices": [],
		"priority": int(ev.get("priority", 50)),
		"stopped": false,
	}
	_instances[iid] = inst
	_execute_event_roots(inst)
	_cleanup_if_idle(inst)
	if inst.has("error"):
		return -1
	_last_post_ms[ev_id] = now_ms
	event_posted.emit(event_name, iid)
	return iid

func stop_instance(instance_id: int, fade_ms: int = 20) -> void:
	if _web_mode:
		_web_call("stopInstance", [instance_id, fade_ms])
		return
	if not _instances.has(instance_id):
		return
	var inst: Dictionary = _instances[instance_id]
	inst["stopped"] = true
	for p in inst["players"].duplicate():
		if is_instance_valid(p):
			_disconnect_finished(p)
			if fade_ms > 0:
				var tw := create_tween()
				tw.tween_property(p, "volume_db", -80.0, float(fade_ms) / 1000.0)
				tw.tween_callback(func(): _release_player(p))
			else:
				_release_player(p)
	_instances.erase(instance_id)
	_instance_rtpc.erase(instance_id)

func stop_emitter(emitter_id: int, fade_ms: int = 20) -> void:
	if _web_mode:
		_web_call("stopEmitter", [emitter_id, fade_ms])
		return
	for iid in _instances.keys():
		if int(_instances[iid].get("emitter_id", -1)) == emitter_id:
			stop_instance(iid, fade_ms)

# --- Internal DAG & Container Resolution ---

func _execute_event_roots(inst: Dictionary) -> void:
	var actions: Array = inst["event"].get("actions", [])
	var gate := -1
	var roots: Array[int] = []
	var ports := {}
	for idx in actions.size():
		var act: Dictionary = actions[idx]
		if act.get("unwired", false):
			continue
		var after: Dictionary = act.get("after", {})
		var parent := int(after.get("index", gate))
		if parent < 0:
			roots.append(idx)
		else:
			var key := "%d:%s" % [parent, after.get("on", "end")]
			if not ports.has(key):
				ports[key] = []
			ports[key].append(idx)
		if act.op == "delay":
			gate = idx
	inst["ports"] = ports
	for idx in roots:
		_schedule_action(inst, idx)

func _trigger_downstream(inst: Dictionary, upstream_idx: int, phase: String) -> void:
	if not inst["stopped"]:
		for idx in inst["ports"].get("%d:%s" % [upstream_idx,phase], []):
			_schedule_action(inst, int(idx))

func _schedule_action(inst: Dictionary, idx: int) -> void:
	if inst["stopped"]:
		return
	var act: Dictionary = inst["event"]["actions"][idx]
	var delay_ms := float(act.get("delayMs", act.get("ms", 0) if String(act.get("op", "")) == "delay" else 0))
	if delay_ms > 0.0:
		inst["pending"] += 1
		get_tree().create_timer(delay_ms / 1000.0).timeout.connect(func():
			inst["pending"] -= 1
			if not bool(inst.get("stopped", false)):
				_run_action(inst, idx)
				_cleanup_if_idle(inst)
		)
	else:
		_run_action(inst, idx)

func _run_action(inst: Dictionary, idx: int) -> void:
	if bool(inst.get("stopped", false)):
		return
	var act: Dictionary = inst["event"]["actions"][idx]
	var op := String(act.get("op", ""))
	match op:
		"delay":
			_trigger_downstream(inst, idx, "start")
			_trigger_downstream(inst, idx, "end")
		"setState":
			var pr: Dictionary = _params_by_id.get(int(act["parameterId"]), {})
			if not pr.is_empty():
				set_state(String(pr["name"]), String(act["value"]))
			_trigger_downstream(inst, idx, "start")
			_trigger_downstream(inst, idx, "end")
		"setRTPC":
			var pr: Dictionary = _params_by_id.get(int(act["parameterId"]), {})
			if not pr.is_empty():
				set_rtpc(String(pr["name"]), float(act["value"]), int(inst["emitter_id"]), int(inst["id"]))
			_trigger_downstream(inst, idx, "start")
			_trigger_downstream(inst, idx, "end")
		"setGain":
			if String(act.get("target", "")) == "bus" and act.has("busId"):
				var b: Dictionary = _buses_by_id.get(int(act["busId"]), {})
				if not b.is_empty():
					var bidx := AudioServer.get_bus_index(String(b["name"]))
					if bidx >= 0:
						AudioServer.set_bus_volume_db(bidx, float(act["gainDb"]))
			elif String(act.get("target", "")) == "instance":
				inst.gain_db = float(act["gainDb"])
				_refresh_all_voices()
			_trigger_downstream(inst, idx, "start")
			_trigger_downstream(inst, idx, "end")
		"stopSelf":
			stop_instance(int(inst["id"]), int(act.get("fadeMs", 20)))
		"play":
			var leaves := _resolve_sound(int(act["soundId"]), inst, float(inst.event.get("gainDb",0)) + _eval_rtpc_delta(inst.event, inst, "gain"), float(inst.event.get("pitchSemitones",0)) + _eval_rtpc_delta(inst.event, inst, "pitch"), int(inst["event"]["busId"]), 0)
			if leaves.is_empty():
				_trigger_downstream(inst, idx, "end")
				return
			if leaves.size() + _live_players.size() > max_voices:
				inst["error"] = "VOICE_LIMIT"
				runtime_error.emit("VOICE_LIMIT", String(inst.event.uniqueName))
				stop_instance(int(inst.id),0)
				return
			var remaining := [leaves.size()]
			for leaf in leaves:
				var player := _start_leaf(inst, leaf, act)
				if player == null:
					inst["error"] = "LOAD_FAILED"
					stop_instance(int(inst.id),0)
					return
				player.finished.connect(func():
					inst["players"].erase(player)
					inst["voices"] = inst["voices"].filter(func(v): return v["player"] != player)
					_release_player(player)
					remaining[0] -= 1
					if remaining[0] <= 0:
						_trigger_downstream(inst, idx, "end")
						_cleanup_if_idle(inst)
				, CONNECT_ONE_SHOT)
			_trigger_downstream(inst, idx, "start")

func _next_random() -> float:
	_rng = (_rng ^ (_rng << 13)) & 0xffffffff
	_rng = _rng ^ (_rng >> 17)
	_rng = (_rng ^ (_rng << 5)) & 0xffffffff
	return float(_rng) / 4294967296.0

func _resolve_sound(sound_id: int, inst: Dictionary, acc_gain: float, acc_pitch: float, bus_id: int, depth: int, trail: Array = []) -> Array[Dictionary]:
	var result: Array[Dictionary] = []
	if depth > 16 or not _sounds_by_id.has(sound_id):
		return result
	var s: Dictionary = _sounds_by_id[sound_id]
	var path := trail + [s]
	var next_bus := int(s.get("busId", bus_id))
	var g := acc_gain + float(s.get("gainDb", 0.0)) + _eval_state_offsets(s) + _eval_rtpc_delta(s, inst, "gain")
	var p := acc_pitch + float(s.get("pitchSemitones", 0.0)) + _eval_rtpc_delta(s, inst, "pitch")
	var stype := String(s.get("type", "single"))
	match stype:
		"single":
			result.append({
				"sound": s,
				"path": path,
				"asset_id": int(s["assetId"]),
				"gain_db": g,
				"pitch_st": p,
				"bus_id": next_bus,
			})
		"layer":
			for cid in s.get("children", []):
				result.append_array(_resolve_sound(int(cid), inst, g, p, next_bus, depth + 1, path))
		"sequence":
			var children: Array = s.get("children", [])
			if not children.is_empty():
				var key := "%d:%d" % [sound_id, int(inst["emitter_id"])]
				var cur := int(_seq_cursors.get(key, 0)) % children.size()
				_seq_cursors[key] = (cur + 1) % children.size()
				result.append_array(_resolve_sound(int(children[cur]), inst, g, p, next_bus, depth + 1, path))
		"random":
			var children: Array = s.get("children", [])
			var weights: Array = s.get("weights", [])
			if not children.is_empty():
				var key := "%d:%d" % [sound_id, int(inst.emitter_id)]
				var last := int(_random_last.get(key,-1))
				var eligible: Array[int] = []
				var alternatives: Array[int] = []
				for i in children.size():
					if float(weights[i]) <= 0:
						continue
					eligible.append(i)
					if int(children[i]) != last:
						alternatives.append(i)
				if s.get("noRepeat",false) and not alternatives.is_empty():
					eligible = alternatives
				if eligible.is_empty():
					return result
				var total := 0.0
				for i in eligible:
					total += float(weights[i])
				var draw := _next_random() * total
				var picked := int(children[eligible[-1]])
				for i in eligible:
					draw -= float(weights[i])
					if draw < 0:
						picked = int(children[i])
						break
				_random_last[key] = picked
				var rg: Dictionary = s["randomGainDb"]
				var rp: Dictionary = s["randomPitchSemitones"]
				result.append_array(_resolve_sound(picked, inst, g + lerpf(rg.min,rg.max,_next_random()), p + lerpf(rp.min,rp.max,_next_random()), next_bus, depth + 1, path))
		"switch":
			var pid := int(s.get("parameterId", -1))
			var active_val := _resolve_discrete_value(pid, int(inst["emitter_id"]))
			var branches: Array = s.get("branches", [])
			var chosen_id := int(branches[0]["soundId"]) if not branches.is_empty() else -1
			for br in branches:
				if String(br.get("value", "")) == active_val:
					chosen_id = int(br["soundId"])
					break
			if chosen_id >= 0:
				result.append_array(_resolve_sound(chosen_id, inst, g, p, next_bus, depth + 1, path))
	return result

func _start_leaf(inst: Dictionary, leaf: Dictionary, act: Dictionary) -> Node:
	var stream: AudioStream = _stream_cache.get(int(leaf["asset_id"]))
	if stream == null:
		return null
	var asset: Dictionary = _assets_by_id.get(int(leaf["asset_id"]), {})
	var spatial := int(inst["emitter_id"]) > 0 and _emitters.has(int(inst["emitter_id"])) and String(asset.get("playbackMode", "")) != "media"
	var player: Node = _acquire_player(spatial)
	var bus_name := "Master"
	if _buses_by_id.has(int(leaf["bus_id"])):
		bus_name = String(_buses_by_id[int(leaf["bus_id"])]["name"])
	var total_db := float(inst.gain_db) + float(leaf["gain_db"]) + float(asset.get("trimDb", 0.0)) + _user_volume_db
	var pitch_scale := pow(2.0, float(leaf["pitch_st"]) / 12.0)

	var region: Variant = asset.get("loop")
	if act.get("loop", region != null) and stream is AudioStreamWAV:
		stream = stream.duplicate()
		stream.loop_mode = AudioStreamWAV.LOOP_FORWARD
		stream.loop_begin = int(region.startFrame) if region is Dictionary else 0
		stream.loop_end = int(region.endFrame) if region is Dictionary else int(asset.frames)
	player.stream = stream
	_live_players[player] = true
	player.bus = bus_name if AudioServer.get_bus_index(bus_name) >= 0 else "Master"
	player.pitch_scale = clampf(pitch_scale, 0.0625, 16.0)
	if spatial and player is AudioStreamPlayer3D:
		var em: Dictionary = _emitters[int(inst["emitter_id"])]
		player.global_position = em["position"]
		var cfg: Dictionary = em.get("config", {})
		player.unit_size = float(cfg.get("refDistance", 1.0))
		player.max_distance = float(cfg.get("maxDistance", 30.0))

	var fade_in := float(act.get("fadeInMs", 0.0))
	if fade_in > 0.0:
		player.volume_db = -80.0
		player.play()
		var fade := create_tween()
		player.set_meta("audivren_tween",fade)
		fade.tween_property(player, "volume_db", total_db, fade_in / 1000.0)
	else:
		player.volume_db = total_db
		player.play()

	inst["players"].append(player)
	var mods := _live_mods(inst,leaf)
	inst["voices"].append({"player":player, "leaf":leaf, "base_db":float(leaf.gain_db)-mods.x, "base_pitch":float(leaf.pitch_st)-mods.y})
	return player

func _load_asset_stream(asset_id: int) -> AudioStream:
	if _stream_cache.has(asset_id):
		return _stream_cache[asset_id]
	var asset: Dictionary = _assets_by_id.get(asset_id, {})
	var variants: Array = asset.get("variants", [])
	if variants.is_empty():
		return null
	var full_path := base_dir.path_join(String(variants[0]["url"]))
	if full_path.get_extension().to_lower() == "wav" and FileAccess.file_exists(full_path) and not ResourceLoader.exists(full_path):
		var stream := _read_pcm_wave(full_path)
		if stream:
			_stream_cache[asset_id] = stream
		return stream
	if ResourceLoader.exists(full_path):
		var loaded := ResourceLoader.load(full_path)
		if loaded is AudioStream:
			_stream_cache[asset_id] = loaded
			return loaded
	return null

# hound writes WAVEFORMATEXTENSIBLE. Godot accepts the equivalent mono/stereo
# PCM or IEEE-float tag; retain every audio byte and all original chunk sizes.
func _read_pcm_wave(path: String) -> AudioStreamWAV:
	var file := FileAccess.open(path, FileAccess.READ)
	if file == null or file.get_length() > 26214400:
		return null
	var bytes := file.get_buffer(file.get_length())
	if bytes.size() < 12 or bytes.slice(0, 4).get_string_from_ascii() != "RIFF" or bytes.slice(8, 12).get_string_from_ascii() != "WAVE":
		return null
	var offset := 12
	while offset + 8 <= bytes.size():
		var size := bytes.decode_u32(offset + 4)
		var body := offset + 8
		if body + size > bytes.size():
			return null
		if bytes.slice(offset, offset + 4).get_string_from_ascii() == "fmt " and size >= 40 and bytes.decode_u16(body) == 65534:
			var subtype := bytes.decode_u32(body + 24)
			if subtype not in [1, 3] or bytes.decode_u16(body + 2) not in [1, 2] or bytes.slice(body + 28, body + 40).hex_encode() != "00001000800000aa00389b71":
				return null
			bytes.encode_u16(body, subtype)
			break
		offset = body + size + (size % 2)
	return AudioStreamWAV.load_from_buffer(bytes)

func _acquire_player(is_3d: bool) -> Node:
	if is_3d:
		if not _pool_3d.is_empty():
			return _pool_3d.pop_back()
		var p3 := AudioStreamPlayer3D.new()
		add_child(p3)
		return p3
	if not _pool_2d.is_empty():
		return _pool_2d.pop_back()
	var p2 := AudioStreamPlayer.new()
	add_child(p2)
	return p2

func _disconnect_finished(player: Node) -> void:
	for connection in player.get_signal_connection_list("finished"):
		player.disconnect("finished", connection.callable)

func _release_player(player: Node) -> void:
	if not is_instance_valid(player):
		return
	if not _live_players.erase(player):
		return
	_disconnect_finished(player)
	if player.has_meta("audivren_tween"):
		player.get_meta("audivren_tween").kill()
		player.remove_meta("audivren_tween")
	player.stop()
	player.stream = null
	if player is AudioStreamPlayer3D:
		if _pool_3d.size() < max_voices:
			_pool_3d.append(player)
		else:
			player.queue_free()
	elif player is AudioStreamPlayer:
		if _pool_2d.size() < max_voices:
			_pool_2d.append(player)
		else:
			player.queue_free()

func _cleanup_if_idle(inst: Dictionary) -> void:
	if int(inst["pending"]) > 0:
		return
	for p in inst["players"]:
		if is_instance_valid(p) and p.playing:
			return
	_instances.erase(int(inst["id"]))
	_instance_rtpc.erase(int(inst["id"]))

func _resolve_bank_ref(bank_name_or_id: Variant) -> Dictionary:
	if typeof(bank_name_or_id) == TYPE_INT:
		return _banks_by_id.get(int(bank_name_or_id), {})
	return _banks_by_name.get(String(bank_name_or_id), {})

func _resolve_discrete_value(param_id: int, emitter_id: int) -> String:
	var pr: Dictionary = _params_by_id.get(param_id, {})
	if pr.is_empty():
		return ""
	if String(pr.get("type", "")) == "state":
		return String(_global_state.get(param_id, pr.get("default", "")))
	if emitter_id > 0 and _emitter_switch.has(emitter_id) and _emitter_switch[emitter_id].has(param_id):
		return String(_emitter_switch[emitter_id][param_id])
	return String(_global_switch.get(param_id, pr.get("default", "")))

func _eval_state_offsets(sound: Dictionary) -> float:
	var sum := 0.0
	for off in sound.get("stateOffsets", []):
		var pid := int(off["parameterId"])
		if _resolve_discrete_value(pid,-1) == String(off["value"]):
			sum += float(off["gainDb"])
	return sum

func _eval_rtpc_delta(sound: Dictionary, inst: Dictionary, target: String) -> float:
	var sum := 0.0
	var iid := int(inst["id"])
	var eid := int(inst["emitter_id"])
	for bind in sound.get("bindings", []):
		if String(bind.get("target", "")) != target:
			continue
		var pid := int(bind["parameterId"])
		var pr: Dictionary = _params_by_id.get(pid, {})
		if pr.is_empty():
			continue
		var val := float(_global_rtpc.get(pid, pr.get("default", 0.0)))
		if eid > 0 and _emitter_rtpc.has(eid) and _emitter_rtpc[eid].has(pid):
			val = float(_emitter_rtpc[eid][pid])
		if _instance_rtpc.has(iid) and _instance_rtpc[iid].has(pid):
			val = float(_instance_rtpc[iid][pid])
		sum += _eval_curve(pr.get("curve", []), val)
	return sum

func _eval_curve(curve: Array, x: float) -> float:
	if curve.is_empty():
		return 0.0
	if x <= float(curve[0]["input"]):
		return float(curve[0]["output"])
	if x >= float(curve[-1]["input"]):
		return float(curve[-1]["output"])
	for i in range(curve.size() - 1):
		var a: Dictionary = curve[i]
		var b: Dictionary = curve[i + 1]
		var ax := float(a["input"])
		var bx := float(b["input"])
		if x >= ax and x <= bx:
			var t := (x - ax) / maxf(0.00001, bx - ax)
			return lerpf(float(a["output"]), float(b["output"]), t)
	return float(curve[-1]["output"])

func _live_mods(inst: Dictionary, leaf: Dictionary) -> Vector2:
	var db := _eval_rtpc_delta(inst.event,inst,"gain")
	var pitch := _eval_rtpc_delta(inst.event,inst,"pitch")
	for sound in leaf.path:
		db += _eval_state_offsets(sound) + _eval_rtpc_delta(sound,inst,"gain")
		pitch += _eval_rtpc_delta(sound,inst,"pitch")
	return Vector2(db,pitch)

func _refresh_all_voices() -> void:
	for inst in _instances.values():
		for voice in inst.voices:
			var player: Node = voice.player
			if not is_instance_valid(player) or not player.playing:
				continue
			var asset: Dictionary = _assets_by_id[voice.leaf.asset_id]
			var mods := _live_mods(inst,voice.leaf)
			player.volume_db = float(voice.base_db) + mods.x + float(asset.get("trimDb",0)) + float(inst.gain_db) + _user_volume_db
			player.pitch_scale = clampf(pow(2.0,(float(voice.base_pitch)+mods.y)/12.0),0.0625,16.0)

func _ensure_audio_bus(bus_def: Dictionary) -> void:
	var bname := String(bus_def.get("name", ""))
	if bname.is_empty() or bname == "Master":
		return
	var idx := AudioServer.get_bus_index(bname)
	if idx < 0:
		AudioServer.add_bus()
		idx = AudioServer.bus_count - 1
		AudioServer.set_bus_name(idx, bname)
	AudioServer.set_bus_volume_db(idx, float(bus_def.get("gainDb", 0.0)))
	AudioServer.set_bus_mute(idx, bool(bus_def.get("mute", false)))

func _web_call(method: String, args: Array) -> Dictionary:
	if _web_handle_js == null:
		runtime_error.emit("BRIDGE_MISSING", method)
		return {}
	var result: Variant = JSON.parse_string(_web_handle_js.invokeAudio(method, JSON.stringify(args)))
	if not result is Dictionary or not result.get("ok", false):
		runtime_error.emit(str(result.get("error", "BRIDGE_FAILED")) if result is Dictionary else "BRIDGE_FAILED", method)
		return {}
	return result

func _web_async(method: String, args: Array) -> Error:
	_web_handle_js = JavaScriptBridge.get_interface("AudivrenBridge")
	if _web_handle_js == null:
		runtime_error.emit("BRIDGE_MISSING", method)
		return ERR_UNAVAILABLE
	var ticket: Variant = _web_handle_js.begin(method, JSON.stringify(args))
	if ticket == null:
		return FAILED
	while not ticket.done:
		await get_tree().process_frame
	if not String(ticket.error).is_empty():
		runtime_error.emit(String(ticket.error), method)
		return FAILED
	return OK

func prepare_event(event_name: String) -> Error:
	if _web_mode:
		return await _web_async("prepareEvent", [event_name])
	var ev: Dictionary = _events_by_name.get(event_name,{})
	if ev.is_empty() or _owner(int(ev.id)) < 0:
		return ERR_DOES_NOT_EXIST
	var staged: Array[int] = []
	for aid in _event_assets(ev):
		if aid < 0:
			return ERR_UNAVAILABLE
		if not _stream_cache.has(aid):
			if _load_asset_stream(aid) == null:
				for item in staged:
					_stream_cache.erase(item)
				return ERR_CANT_OPEN
			staged.append(aid)
	_prepared[event_name] = _event_assets(ev)
	return OK

func release_event(event_name: String) -> void:
	if _web_mode:
		_web_call("releaseEvent",[event_name])
		return
	var ids: Array = _prepared.get(event_name,[])
	_prepared.erase(event_name)
	for aid in ids:
		if _assets_by_id[aid].get("loadPolicy") != "resident" and not _prepared.values().any(func(other): return aid in other):
			_stream_cache.erase(aid)

func _exit_tree() -> void:
	if _web_mode and _web_handle_js != null:
		_web_handle_js.begin("dispose","[]")
