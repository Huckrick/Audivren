class_name AudivrenEmitter3D
extends Node3D
## Spatial 3D emitter node synced to AudivrenRuntime (Native AudioStreamPlayer3D or Web PannerNode).

@export var panning_model: String = "equalpower"
@export var ref_distance: float = 1.0
@export var max_distance: float = 30.0
@export var rolloff: float = 1.0
@export var auto_sync_pose: bool = true

var emitter_id: int = -1
var _last_pos := Vector3(INF, INF, INF)

func _enter_tree() -> void:
	var rt := _runtime()
	if rt != null:
		emitter_id = rt.create_emitter({
			"model": panning_model,
			"refDistance": ref_distance,
			"maxDistance": max_distance,
			"rolloff": rolloff,
		})
		sync_pose()

func _exit_tree() -> void:
	var rt := _runtime()
	if rt != null and emitter_id > 0:
		rt.remove_emitter(emitter_id)
	emitter_id = -1

func _process(_delta: float) -> void:
	if auto_sync_pose and emitter_id > 0 and global_position.distance_squared_to(_last_pos) > 0.0001:
		sync_pose()

func sync_pose() -> void:
	var rt := _runtime()
	if rt == null or emitter_id <= 0:
		return
	_last_pos = global_position
	var fwd := -global_transform.basis.z.normalized()
	var up := global_transform.basis.y.normalized()
	rt.set_emitter_pose(emitter_id, global_position, fwd, up)

func post_event(event_name: String) -> int:
	var rt := _runtime()
	return rt.post_event(event_name, emitter_id) if rt != null else -1

func set_switch(param_name: String, value: String) -> void:
	var rt := _runtime()
	if rt != null:
		rt.set_switch(param_name, value, emitter_id)

func set_rtpc(param_name: String, value: float) -> void:
	var rt := _runtime()
	if rt != null:
		rt.set_rtpc(param_name, value, emitter_id)

func _runtime() -> AudivrenRuntime:
	return get_node_or_null("/root/Audivren") as AudivrenRuntime
