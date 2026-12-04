# Godot 4 integration

Run `npm run audivren -- scaffold godot ./game` and enable the Audivren plugin in the project settings. The command includes the addon, browser bridge bundle and Audivren license.

| Host | Audio and asset handling | Verification |
|---|---|---|
| Web | Add `<script type="module" src="./audivren-bridge.js"></script>` to the Godot export preset’s HTML head. Place the compiled `audio/manifest.json`, `audio/banks/` and `audio/media/` alongside the HTML, outside the PCK. Uses the separate Standard Spatial Media bundle. | Bridge success, failure, real handle IDs and stop can be exercised without a browser. Exported WebView playback needs a browser gesture. |
| Native | Copy the compiled build into `res://audio/`. Use PCM for the native smoke test. Godot must provide a loader for every variant used. Basic Bank membership, pooled voices and cleanup run on AudioServer. | Godot 4.7.2 headless with Dummy audio on macOS arm64. Other versions, device audio, native Opus, filter automation and parity across all native features are unverified. |

Call initialization from a user gesture on Web. Both hosts accept the await form. The names below use the included Showcase project.

```gdscript
func play_impact() -> void:
    if await Audivren.initialize("res://audio") != OK:
        return
    if await Audivren.load_bank("showcase") != OK:
        return
    var handle := Audivren.post_event("sfx.impact")
    if handle >= 0:
        Audivren.stop_instance(handle, 20)
    await Audivren.unload_bank("showcase")
```

Web on-demand and Media events require `await Audivren.prepare_event(name)` before posting and `Audivren.release_event(name)` after use. The bridge reports errors through `runtime_error`. Refer to the per-entry sizes in `reports/size-current.json` when estimating a Web download.
