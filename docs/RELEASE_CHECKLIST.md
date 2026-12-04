# Audivren Pre-Release Checklist & Open Gates

This checklist records both completed engineering work and **uncompleted real-world release gates** honestly. No gate below may be silently marked PASS without actual evidence.

---

## 1. Product Positioning & Licensing Decision

- **First-party source license** — MIT, confirmed by the owner on 2026-12-02. Third-party notices and media credits travel with the applicable artifacts.
- **Product Positioning:** Free, open-source lightweight audio middleware under Astresonic for Web, HTML5, Godot 4, indie developers, pro sound designers, and Coding Agents.
- **Commercial License / DRM Crate (`crates/license`, Ed25519 paywall):** **EXPLICITLY SKIPPED BY PRODUCT POSITIONING.** Audivren does not monetize via software license keys or runtime authorization checks; monetization is via technical showcase, developer adoption, and commercial audio services.
- **Third-Party Dependency & License Hygiene:**
  - Zero GPL / AGPL / SSPL runtime or toolchain dependencies.
  - Full inventory tracked in [`reports/dependencies.json`](../reports/dependencies.json), [`reports/sbom.cdx.json`](../reports/sbom.cdx.json), [`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md), and [`docs/third-party/licenses/`](./third-party/licenses/).

---

## 2. Automated Engineering Gates (Verified Locally)

- [x] **Protocol & Contracts v1:** JSON Schema, TS/Rust parity, ID tombstones, mixed-build & path-traversal rejection.
- [x] **Core & Web Runtime:** Zero DOM/Node/WASM in Core; Vitest conformance suite; WP07 10,000-cycle soak & 200-round Bank contention (`reports/WP07/stress.json`); micro-benchmark (`reports/bench-runtime.json`).
- [x] **Rust Media & Compiler:** `ebur128` LUFS + 4x True Peak QC, deterministic 200-only static compiler, `cargo fmt` + `cargo clippy -D warnings` + `cargo test --workspace --locked`.
- [x] **Audivren Studio:** Node Blueprint editor, Mixer, Inspector, Waveform/LUFS QC, live 3D Spatial preview (HRTF/Equalpower, yaw, L/R stereo meters), live BroadcastChannel Profiler & Bank Budget Audit.
- [x] **Ecosystem Deliverables:** Godot 4 runtime addon (`adapters/godot/`), Coding Agent CLI (`scripts/audivren-cli.mjs`), Interactive Showcase (`examples/showcase/`), Electron wrapper template (`examples/desktop-electron/`), Public Docs.
- [x] **Repository Hygiene:** Zero tracked build artifacts, zero local absolute paths, zero private keys (`reports/repository-hygiene.json`).

---

## 3. Open Gates Requiring Owner / Real-Device / External Action

| Gate | Status | What Is Needed Before Public v1.0 |
| :--- | :--- | :--- |
| **Human Audio Listening QC (M0 & Studio)** | `PENDING` (Owner) | Owner ears-on check of 3D HRTF/Equalpower panning, random/layer/switch transitions, LUFS/True Peak loudness, and 1-hour real soak stability. |
| **Physical Mobile Devices (iOS Safari & Android Chrome)** | `NOT RUN` | Real iOS & Android testing of gesture unlock, Bluetooth/headphone route switches, tab backgrounding, and real OS memory (never extrapolate from JS Heap or desktop emulation). |
| **Standard Runtime Release Size Goal (16 KiB / 21 KiB)** | `TEMP BUDGET ACTIVE` | Current engineering round uses owner-approved 20 KiB / 25 KiB temporary budget (`reports/size-current.json`). Trim ~2–4 KiB before declaring final 16/21 KiB release size target met. |
| **Cloudflare Workers Static Assets Live Deploy** | `DEFERRED_BY_OWNER` | Real Cloudflare deployment & live 200-only HTTPS verification (no Range/206 fallback validation on live edge URL). |
| **Godot 4 Engine Export Verification** | `HEADLESS SUBSET PASSED; EXPORT PENDING` | Godot 4.7.2 Dummy audio verified 18 local lifecycle checks. Load `adapters/godot/addons/audivren/` inside Godot 4.x Editor and verify both Native Desktop and HTML5 `JavaScriptBridge` exports with a compiled build. |
| **Desktop Installers (macOS / Windows / Linux)** | `v0.1.0 WINDOWS X64 AND MACOS ARM64 PUBLISHED` | Both [v0.1.0 Studio packages](https://github.com/Huckrick/Audivren/releases/tag/v0.1.0) passed their [build and media verification jobs](https://github.com/Huckrick/Audivren/actions/runs/47325097518) and public download checksum checks. Physical-device installation and playback, Windows Authenticode signing, Apple notarization, Linux packaging, and Electron packaging remain open. |
| **Brand & Trademark Clearance (`Audivren`)** | `PENDING` | `Audivren` is a tentative name; complete trademark/domain search before public v1.0 package publication (brand config is centralized for easy rename). |
| **Studio Browser Verification** | `LOCAL WEBKIT AND CHROME PASSED; LINUX CI OPEN` | The local Studio workflow and localization checks passed in WebKit. Localization also passed in installed Chrome. The [separate Linux engineering CI run](https://github.com/Huckrick/Audivren/actions/runs/47325096125) encountered missing build prerequisites and an audio fixture encoding timeout. |
