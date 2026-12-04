class_name AudivrenListener3D
extends Node3D
## Syncs active Camera3D / player head transform to AudivrenRuntime listener pose (essential for Godot Web bridge).

@export var auto_sync: bool = true
var _last_transform := Transform3D()

func _process(_delta: float) -> void:
	if not auto_sync:
		return
	if global_transform.is_equal_approx(_last_transform):
		return
	_last_transform = global_transform
	var rt := get_node_or_null("/root/Audivren") as AudivrenRuntime
	if rt != null:
		rt.set_listener_pose(
			global_position,
			-global_transform.basis.z.normalized(),
			global_transform.basis.y.normalized(),
		)
