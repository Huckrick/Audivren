extends SceneTree

func _initialize():
	call_deferred("run")

func run():
	var rt = load("res://addons/audivren/audivren_runtime.gd").new()
	root.add_child(rt)
	var checks := {}
	checks["initialize"] = await rt.initialize("res://audio") == OK
	checks["unloaded_refused"] = rt.post_event("ui.confirm") < 0
	checks["unknown_refused"] = await rt.load_bank("missing") != OK and rt.post_event("missing") < 0
	checks["missing_dependency_rollback"] = await rt.load_bank("broken") != OK and rt._loaded_banks.is_empty() and rt._asset_pins.is_empty()
	checks["name"] = await rt.load_bank("common") == OK
	var bank_id := int(rt._banks_by_name["common"].id)
	checks["id"] = await rt.load_bank(bank_id) == OK
	var handle: int = rt.post_event("ui.confirm")
	checks["active_handle"] = handle > 0 and rt._instances.size() == 1
	rt.stop_instance(handle,0)
	checks["stop"] = rt._instances.is_empty() and rt._live_players.is_empty()
	var again: int = rt.post_event("ui.confirm")
	checks["pool_reuse"] = again > handle and rt._live_players.size() == 1
	await create_timer(0.32).timeout
	checks["finished_cleanup"] = rt._instances.is_empty() and rt._live_players.is_empty() and rt._pool_2d.size() == 1 and rt._pool_2d[0].get_signal_connection_list("finished").is_empty()
	checks["ref_held"] = await rt.unload_bank(bank_id) == OK and rt._loaded_banks.size() == 1
	checks["final_unload"] = await rt.unload_bank("common") == OK and rt._stream_cache.is_empty() and rt._asset_pins.is_empty()
	checks["scene_load"] = await rt.load_bank("scene") == OK
	checks["on_demand_refused"] = rt.post_event("effect.play") < 0
	checks["prepare"] = await rt.prepare_event("effect.play") == OK
	var effect: int = rt.post_event("effect.play")
	checks["prepared_play"] = effect > 0
	rt.stop_instance(effect,0)
	rt.release_event("effect.play")
	checks["release"] = rt.post_event("effect.play") < 0
	await rt.unload_bank("scene")
	checks["no_refs"] = rt._stream_cache.is_empty() and rt._instances.is_empty() and rt._loaded_banks.is_empty()
	rt.queue_free()
	await create_timer(0.25).timeout
	print("AUDIVREN_SMOKE ", JSON.stringify(checks))
	quit(0 if not false in checks.values() else 1)
