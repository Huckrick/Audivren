# Audivren SDK Quickstart (Web / HTML5 / three.js / Godot 4)

Audivren is a free, open-source, lightweight audio middleware built for **Web, HTML5, and Godot 4** interactive experiences. It compiles authoring projects into plain static JSON + audio assets that run on any standard **HTTP 200-only static host** (including Cloudflare Workers Static Assets, GitHub Pages, itch.io, and offline desktop bundles) with **zero WASM, zero COOP/COEP headers, zero Range/206 requirements, and zero runtime license servers**.

---

## 1. Choose Your Web Runtime Entry Point

All runtime packages are tree-shakeable ESM (`"sideEffects": false`). Import only the capabilities your game needs:

| Entry Point | Capabilities | Typical Use |
| :--- | :--- | :--- |
| `@audivren/runtime-web` | Micro Buffer SFX, Buses, User Volume, Priority/Stealing | Minimal UI/arcade games (`<= 8 KiB` gzip) |
| `@audivren/runtime-web/spatial` | Micro + 3D Listener/Emitter (`HRTF` / `Equalpower`) | Lightweight 3D scenes |
| `@audivren/runtime-web/standard` | Manifest/Bank lifecycle, Random/Sequence/Layer/Switch containers, RTPC curves, States, Filters | Full HTML5 / 2D games |
| `@audivren/runtime-web/standard-spatial` | Standard + 3D spatialization | 3D WebGL / three.js games |
| `@audivren/runtime-web/standard-media` | Standard + long-form Media BGM (`HTMLMediaElement`, zero full-track PCM decode) | Games with long BGM tracks |
| `@audivren/runtime-web/standard-spatial-media` | Full stack: Standard + 3D Spatial + Media BGM | Full 3D Web games with BGM |

---

## 2. Minimal Web Integration (Standard + 3D Spatial)

```ts
import { createSpatialAudioRuntime } from '@audivren/runtime-web/standard-spatial';
import {
  FetchAssetProvider,
  readRuntimeDocuments,
  attachPageLifecycle,
  createProfilerSender,
} from '@audivren/host-web';

// 1. Fetch compiled manifest.json and banks/*.json explicitly
const provider = new FetchAssetProvider('./audio-build/');
const docs = await readRuntimeDocuments(provider, 'manifest.json');
if (!docs.ok) throw new Error(docs.error.code);

// 2. Create runtime instance (zero network inside postEvent)
const created = createSpatialAudioRuntime({
  manifest: docs.value.manifest,
  banks: docs.value.banks,
  assets: provider,
  baseUrl: './audio-build/',
});
if (!created.ok) throw new Error(created.error.code);
const audio = created.value;

// 3. Auto-suspend playing handles on tab hide / resume on return (preserves user pauses)
const activeHandles = new Set<import('@audivren/contracts').StandardEventHandle>();
const detachLifecycle = attachPageLifecycle({ activeHandles: () => activeHandles });

// 4. Optional zero-server live telemetry to Audivren Studio Profiler (same origin)
const profiler = createProfilerSender('my-web-game');

// Use the event and Bank from the bundled Showcase fixture.
// Invoke playImpact() from your game’s click / pointerdown handler.
async function playImpact() {
  const unlocked = await audio.unlock();
  if (!unlocked.ok) throw new Error(unlocked.error.code);
  const loaded = await audio.loadBank('showcase');
  if (!loaded.ok) throw new Error(loaded.error.code);
  const lease = await audio.prepareEvent('sfx.impact');
  if (!lease.ok) throw new Error(lease.error.code);
  try {
    const handle = audio.postEvent('sfx.impact');
    if (!handle.ok) throw new Error(handle.error.code);
    for (const h of activeHandles) {
      if (['Ended', 'Failed', 'Cancelled'].includes(h.state())) activeHandles.delete(h);
    }
    activeHandles.add(handle.value);
    profiler.emitEvent('event', 'postEvent', 'sfx.impact');
  } finally {
    lease.value.release();
  }
}

document.querySelector('#play')?.addEventListener('click', playImpact);
window.addEventListener('pagehide', () => {
  for (const handle of activeHandles) handle.stop(0);
  activeHandles.clear();
  detachLifecycle();
  profiler.dispose();
  void audio.dispose();
}, { once: true });
```

> **Factory names by entry point:**
> - `@audivren/runtime-web/standard` -> `createAudioRuntime` / `loadAudioRuntime`
> - `@audivren/runtime-web/standard-spatial` -> `createSpatialAudioRuntime`
> - `@audivren/runtime-web/standard-media` -> `createMediaAudioRuntime`
> - `@audivren/runtime-web/standard-spatial-media` -> `createSpatialMediaAudioRuntime`

### Mandatory Web Audio Best Practices

1. **Always call `unlock()` inside a real user gesture** before posting sound.
2. **Never expect `postEvent()` to fetch over the network.** Preload via `loadBank(name)` for `resident` assets, or `prepareEvent(name)` for `on-demand`/`media` assets.
3. **Always call `attachPageLifecycle({ activeHandles })`** so Safari/Chrome background tabs suspend cleanly and restore smoothly without stuck voices.
4. **Call `audio.dispose()` on teardown** to release decoded `AudioBuffer` memory and stop active audio nodes deterministically.

---

## 3. three.js Spatial Integration

`@audivren/adapter-three` has **zero runtime or type dependency on `three`** — it accepts any object matching `{ matrixWorld: { elements }, updateWorldMatrix() }`.

```js
import { createThreeAdapter } from '@audivren/adapter-three';

const adapter = createThreeAdapter(audio, { unitsPerMeter: 1 });
adapter.bindListener(camera);

const emitter = adapter.bindEmitter(enemyMesh, {
  model: 'hrtf',        // 'hrtf' (binaural, recommended for headphones) or 'equalpower'
  refDistance: 1.5,
  maxDistance: 40,
  rolloff: 1.0,
});

if (emitter.ok) {
  audio.postEvent('sfx.drone_loop', { emitterId: emitter.value.id });
}

// In your requestAnimationFrame loop:
function animate() {
  adapter.update(); // Zero-allocation dirty check; handles zero-scale meshes gracefully
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}
```

> **Tip on Stereo SFX in 3D:** Audivren's Web Audio spatial backend automatically downmixes 3D point-source `PannerNode` inputs to mono (`channelCount = 1, channelCountMode = 'explicit'`) so stereo WAV/Opus SFX pan crisply left-to-right instead of leaking across ears.

---

## 4. Godot 4 Integration

Audivren ships a pure-GDScript Godot 4 addon in [`adapters/godot/addons/audivren/`](../adapters/godot/addons/audivren/).

Quick scaffold into an existing Godot 4 project:

```bash
npm run audivren -- scaffold godot /path/to/your-godot-project
```

1. Enable **Audivren Runtime** in **Project -> Project Settings -> Plugins**.
2. Copy your compiled `manifest.json`, `banks/`, and `media/` into `res://audio/`.
3. Call the `Audivren` AutoLoad from GDScript:

```gdscript
if await Audivren.initialize("res://audio") != OK:
    return
if await Audivren.load_bank("showcase") != OK:
    return
Audivren.set_rtpc("Intensity", 0.75)
var instance_id := Audivren.post_event("sfx.impact")
```

- **HTML5 Web Exports:** Serve the compiled audio build next to the HTML and include the scaffolded `audivren-bridge.js` as a module in the export head. The audio bridge uses ordinary static HTTP 200 responses.
- **Desktop / Mobile Exports:** Executes Event DAGs, Random/Sequence/Layer/Switch containers, RTPC curves, States, Bus gain, and pooled `AudioStreamPlayer` / `AudioStreamPlayer3D` voices natively.
- See [`adapters/godot/README.md`](../adapters/godot/README.md) for `AudivrenEmitter3D` and `AudivrenListener3D` nodes and current test boundaries.

---

## 5. Live Remote Profiling (Zero Server)

Any browser tab on the same origin as Audivren Studio (such as a local dev server or exported static preview) can stream real-time events and 4Hz voice/PCM metrics directly into **Studio -> Profiler**:

```ts
import { createProfilerSender } from '@audivren/host-web';

const sender = createProfilerSender('my-game');
sender.emitEvent('event', 'postEvent', 'sfx.jump');
setInterval(() => {
  const stats = audio.inspect();
  sender.emitMetrics({
    physicalVoices: stats.engine.physicalVoices,
    logicalVoices: stats.engine.logicalVoices,
    steadyPcm: stats.resources.steadyPcm,
    peakManagedPcm: stats.resources.peakManagedPcm,
    loadedBanks: stats.banks.filter((b) => b.state === 'Ready').length,
    sampleRateHz: 48000,
  });
}, 250);
```

Zero WebSockets, zero localhost ports, and zero proxy configuration are needed.
