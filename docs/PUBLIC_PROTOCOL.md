# Audivren Public Protocol Specification (v1)

This document summarizes the stable **Schema v1** file formats shared across Audivren Studio, the Rust Compiler (`audivren-compiler`), the Web Runtime (`@audivren/runtime-web`), and the Godot 4 Addon (`adapters/godot`).

The authoritative machine-readable schema lives at [`packages/contracts/schema/protocol.schema.json`](../packages/contracts/schema/protocol.schema.json).

---

## 1. Document Types

| Document | File Pattern | Producer | Consumers |
| :--- | :--- | :--- | :--- |
| **Authoring Project** | `project.audivren.json` | Studio / Coding Agent | `audivren-project`, `audivren-compiler`, Studio |
| **Runtime Manifest** | `manifest.json` | `audivren-compiler` | Web Runtime, Godot 4 Addon, `audivren-project` |
| **Runtime Bank** | `banks/<name>.json` | `audivren-compiler` | Web Runtime, Godot 4 Addon, `audivren-project` |

---

## 2. Core Design Guarantees

### 2.1 Stable Numeric IDs & Tombstones
- Authoring objects are identified by UUIDv4 (`uuid`) so Git merges and multi-author editing stay collision-free.
- Runtime manifests compile every object to a compact, non-zero `uint32` `id` (`1..4294967295`) tracked in `project.registry`.
- Deleted objects remain in `project.registry.entries` with `deleted: true`. Their numeric `id` is **never reassigned**, preventing stale bank/save-game references from triggering the wrong sound.

### 2.2 Build Integrity (`buildId`)
- Every compiler run stamps a deterministic `buildId` across `manifest.json` and every `banks/*.json`.
- Both `audivren-project` and `@audivren/runtime-web` reject mixed builds where a bank's `buildId` does not match the active manifest's `buildId` (`MIXED_BUILD`).

### 2.3 Static HTTP 200-Only Asset Contract
- Compiled media URLs are plain relative paths beneath the manifest's `baseUrl` (e.g., `audio/<hash>.ogg`, `audio/<hash>.wav`, `audio/<hash>.m4a`).
- **No HTTP `Range` / `206 Partial Content` requirement:** All buffer assets are fetched with standard `GET -> 200 OK`; long-form `media` tracks support direct playback with whole-file `Blob` URL fallback when `206` is unavailable (such as Cloudflare Workers Static Assets).
- **No `COOP` / `COEP` / `SharedArrayBuffer` requirement:** Works out of the box inside third-party iframes, itch.io embeds, and standard CDNs.

---

## 3. Document Layouts

### 3.1 `project.audivren.json`
Top-level fields:
- `schemaVersion`: `1`
- `projectId`: UUIDv4
- `settings`: `{ sampleRateHz, maxContainerDepth }`
- `registry`: `{ nextId, entries: [{ uuid, id, deleted }] }`
- `workUnits`: logical grouping of UUIDs for team editing
- `assets`: source audio metadata (`path`, `sourceHash`, `channels`, `sampleRateHz`, `frames`, `loop`, `loadPolicy`, `playbackMode`, `qualityClass`, `licenseRef`, `trimDb`)
- `sounds`: sound nodes (`single`, `random`, `sequence`, `layer`, `switch`) with gain, pitch, randomization, filter, and RTPC/State bindings
- `events`: named trigger points (`uniqueName`) with DAG `actions` (`play`, `stop`, `setState`, `setRtpc`, `delay`), target `busId`, `priority`, `maxInstances`, `cooldownMs`
- `params`: `rtpc` (continuous numeric with strictly increasing curve + `smoothingMs`) and `state` / `switch` (enumerated string values)
- `buses`: hierarchical mixer tree rooted at `Master` (`parentId: null`)
- `banks`: deployment units specifying `entryEvents`, `dynamicKeep`, `dependencies`, `budgetBytes`, and `unloadPolicy` (`stop` | `fade` | `wait`)

### 3.2 `manifest.json`
Top-level fields:
- `schemaVersion`: `1`
- `buildId`: deterministic build identifier
- `runtimeRange`: SemVer range required by this build
- `requiredFeatures`: capability flags (e.g., `buffer`, `events`, `bus`, `loop`, `random`, `sequence`, `layer`, `state`, `switch`, `rtpc`, `filter`, `spatial`, `media`) checked at runtime initialization
- `idMapVersion`, `mediaVariants`: codec/variant table
- `assets`: compiled asset descriptors (`id`, `targetHash`, `channels`, `sampleRateHz`, `frames`, `loop`, `loadPolicy`, `playbackMode`, `variants: [{ url, mime, bytes, codec }]`)
- `sounds`, `events`, `params`, `buses`: compiled compact numeric-ID tables
- `banks`: references (`{ id, url, buildId }`) to compiled bank JSON files

### 3.3 `banks/<name>.json`
Top-level fields:
- `schemaVersion`: `1`
- `buildId`: must match `manifest.buildId`
- `id`: numeric bank ID matching `manifest.banks`
- `events`: numeric IDs of entry events belonging to this bank
- `assets`: numeric IDs of assets owned/referenced by this bank
- `dependencies`: numeric IDs of prerequisite banks
- `budgetBytes`: maximum decoded PCM memory budget for this bank
- `unloadPolicy`: `stop` | `fade` | `wait`

---

## 4. Compatibility & Evolution Rules

- **Unknown additive fields:** Tolerated where `additionalProperties` permits forward-compatible metadata extensions (`tests/fixtures/compatible-extension.json`).
- **Unknown required features:** Strictly rejected (`UNKNOWN_FEATURE`) rather than silently misplaying audio.
- **Path safety:** Any path containing `..`, leading `/`, backslashes, or percent-encoded traversal (`%2e%2e`) is rejected at both compile time and runtime (`INVALID_PATH`).
