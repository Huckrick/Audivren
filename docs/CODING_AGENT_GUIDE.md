# Audivren Coding Agent Guide

Audivren is intentionally designed to be **Coding-Agent-friendly**: projects, compiled manifests, and banks are deterministic, schema-validated JSON documents with machine-readable Rust validators and a zero-GUI CLI (`scripts/audivren-cli.mjs`).

Use this guide whenever an AI Coding Agent is asked to inspect, edit, audit, compile, or integrate an Audivren audio project. When a project is open in Studio, [AAPI](public/AAPI.md) provides live queries and undoable edits.

---

## 1. CLI Commands (Always Run These First)

Every command outputs strict JSON to `stdout` so agents never need to parse prose logs.

```bash
# Discover schema path, runtime entry points, and hard invariants
npm run audivren -- schema

# Summarize counts, per-Bank PCM closure, unused assets, unwired nodes
npm run audivren -- inspect path/to/project.audivren.json

# Run budget, license, unused-asset, unwired-node, and missing-file audit
# Exits 0 if clean, 2 if blocking errors exist
npm run audivren -- audit path/to/project.audivren.json

# Strictly validate against Rust audivren-project schema & semantic rules
npm run audivren -- validate project path/to/project.audivren.json
npm run audivren -- validate manifest path/to/dist/manifest.json
npm run audivren -- validate bank path/to/dist/banks/common.json

# Compile authoring project to static 200-only runtime bundle
npm run audivren -- build path/to/project.audivren.json --codec opus --bitrate 192

# Scaffold starter integration code
npm run audivren -- scaffold web ./my-web-game
npm run audivren -- scaffold godot ./my-godot-game
```

---

## 2. Hard Invariants When Editing `project.audivren.json`

Never hand-edit a project JSON without obeying all six invariants enforced by `crates/project` (`packages/contracts/schema/protocol.schema.json`):

1. **ID Registry & Tombstones (Strict)**
   - Every `uuid` across `assets`, `sounds`, `events`, `params`, `buses`, and `banks` **must** have an entry in `project.registry.entries` with a unique non-zero `uint32` `id` (`>= 1`) and `id < registry.nextId`.
   - When deleting an object, **never delete its registry entry and never reuse its `id`**. Mark `{ "uuid": "...", "id": N, "deleted": true }`.
   - When adding a new object, generate a valid UUIDv4, allocate `id = registry.nextId`, increment `registry.nextId += 1`, and add the UUID to `workUnits[0].objects`.
2. **Non-Empty Structural Arrays (`minItems: 1`)**
   - `event.actions` must have at least 1 action.
   - `random` / `sequence` / `layer` sound `children` must have at least 1 child sound UUID; `switch` sound `branches` must have at least 1 branch.
   - `bank.entryEvents` must have at least 1 event UUID.
   - No cycles are allowed in Sound hierarchies, Bus `parentId` chains, or Bank `dependencies`.
3. **RTPC Curve Ordering**
   - `param.curve` (for `type: "rtpc"`) must have **at least 2 points** with **strictly increasing `input`** values clamped within `[range.min, range.max]`.
4. **Media Asset Constraints**
   - Assets with `playbackMode: "media"` (`loadPolicy: "media"`) are played via `HTMLMediaElement` without decoding the full track into PCM RAM.
   - Media assets **cannot** be placed inside multi-child containers (`random`/`sequence`/`layer`/`switch`), **cannot** be modulated by dynamic Pitch or Filter RTPCs, and a Media Event may contain only **one** `play` action.
5. **Blueprint Execution Graph (`after` vs `unwired`)**
   - Event actions execute in parallel from Event start by default (`after` omitted, `unwired` omitted).
   - Chained execution uses `after: { index: <0-based-action-index> }` (DAG only, no self-reference or cycles).
   - Draft disconnected nodes set `unwired: true` and **must not** set `after`. Unwired nodes are ignored at runtime and flagged by `audivren audit`.
6. **Path & License Hygiene**
   - `asset.path` must be a relative POSIX path inside the project root (no `..`, no leading `/`, no URL-encoded traversal `%2e%2e`).
   - `asset.licenseRef` must resolve to an actual project license record with reviewed `rights: "redistributable"` for every reachable export asset. The ID itself is opaque.

---

## 3. Recommended Agent Workflow

1. **Inspect before editing:** Run `npm run audivren -- inspect <project>` to map existing UUIDs, event names, buses, and banks.
2. **Make minimal structured edits:** Preserve existing UUIDs, registry IDs, and formatting.
3. **Validate with Rust:** Run `npm run audivren -- validate project <project>` — never trust your own mental schema check.
4. **Audit budgets & licenses:** Run `npm run audivren -- audit <project>` to catch Bank PCM budget overruns or orphaned assets.
5. **Compile & verify output:** Run `npm run audivren -- build <project>` and validate the resulting `manifest.json`.
6. **Check Web Runtime constraints:** Confirm your game code:
   - Calls `unlock()` inside a user gesture.
   - Calls `loadBank()` / `prepareEvent()` before `postEvent()`.
   - Does not import Studio, React, Rust/WASM, or `node:*` into browser bundles.
   - Does not require `Range`/`206` HTTP headers or `COOP`/`COEP` headers.

---

## 4. Reference Fixtures

- Valid minimal project example: [`tests/fixtures/project.valid.json`](../tests/fixtures/project.valid.json)
- Valid compiled manifest example: [`tests/fixtures/manifest.valid.json`](../tests/fixtures/manifest.valid.json)
- Valid compiled bank example: [`tests/fixtures/bank.valid.json`](../tests/fixtures/bank.valid.json)
- JSON Schema (Single Source of Truth): [`packages/contracts/schema/protocol.schema.json`](../packages/contracts/schema/protocol.schema.json)
