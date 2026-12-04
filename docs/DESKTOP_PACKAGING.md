# Desktop Packaging Guide (Tauri 2 & Electron)

Audivren targets **Web-first** delivery, and compiled projects run offline inside desktop wrappers without any native C++ DSP engine, QuickJS VM, or runtime license check.

---

## Option A: Tauri 2 (Recommended for Small Footprint)

Tauri 2 packages your compiled static HTML/JS/CSS + `manifest.json` + `banks/*.json` + `audio/*` with the OS WebView and a lightweight Rust shell.

1. Use Audivren Studio's **Export Static three.js App** or build your own static bundle (`npm run build:showcase`).
2. Point `tauri.conf.json -> build.frontendDist` at your compiled static directory.
3. Keep Tauri capabilities minimal (see [`apps/studio-tauri/capabilities/default.json`](../apps/studio-tauri/capabilities/default.json)):
   - Do **not** grant unscoped `fs` or arbitrary shell permissions to game WebViews.
   - Do **not** expose unbounded IPC file writes.
4. Confirm Web Audio playback works offline without HTTP `Range`/`206` or `COOP`/`COEP` headers.

> Reference Studio Tauri 2 desktop shell: [`apps/studio-tauri/`](../apps/studio-tauri/)

---

## Option B: Electron (Consistent Chromium Web Audio Across OSes)

If you want identical Chromium Web Audio behavior (Opus/WebM decoding, HRTF `PannerNode`, `AnalyserNode`) on macOS, Windows, and Linux, use the template in [`examples/desktop-electron/`](../examples/desktop-electron/).

Key properties:
- Serves offline static files via `audivren://app/` with normalized path-containment protection.
- Enforces `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `webSecurity: true`.
- Works directly with `@audivren/runtime-web/*` builds and requires no native audio addons.

---

## Platform Verification Status (Honest Boundaries)

| Target | Status | Notes |
| :--- | :--- | :--- |
| macOS Studio (`cargo check/test` on `audivren-studio-tauri`) | Verified in workspace | Rust compilation & tests pass; end-user `.dmg`/`.app` notarization & human listening PENDING |
| macOS / Windows Electron packaging (`examples/desktop-electron`) | NOT RUN | Template linted & reviewed; Electron binary download and installer testing require target OS host |
| Windows WebView2 Tauri game wrapper | NOT RUN | Requires physical/VM Windows host with WebView2 runtime |
| Linux WebKitGTK Tauri game wrapper | NOT RUN | Requires Linux desktop host with GStreamer / PulseAudio / PipeWire |
