# Audivren Authoring API v1

AAPI automates the open project in desktop Studio. The external draft is the same document shown in the Studio editors and included in Undo and Redo. Game exports use the existing static runtime and bank format.

## Connect

AAPI starts when desktop Studio opens and listens on IPv4 loopback. In **Settings → Automation & AAPI**, choose automatic selection or a preferred port (`53871`, `53873`, or `53879`). Studio tries the other presets if the preferred port is busy, then asks the OS for a free port. The connection URL shows the port actually in use.

Tools running under your desktop account can connect automatically. **Connection requests** shows the tool's name, access level and revocation status. Use **Automatically allow local tools to edit and build** to control whether automatic requests can receive write access. Access ends when you revoke the grant, switch projects, change the port or automatic write policy, disable AAPI, or close Studio.

An agent or script can call the CLI from the source checkout. The CLI requests write access for edit, save and build commands. Set `AUDIVREN_AAPI_CLIENT_NAME` to identify your agent in Studio.

```sh
pnpm audivren aapi project.get
```

The [Python example](../../examples/aapi/author.py) creates a Play event using a Sound UUID and adds it to a Bank in one Undo entry. Work on a project copy while exploring write automation.

For an explicit connection, use **Issue a token manually** in Studio and set both `AUDIVREN_AAPI_URL` and `AUDIVREN_AAPI_TOKEN`.

## API

Use HTTP `POST /aapi/v1/rpc` with `Content-Type: application/json` and `Authorization: Bearer <token>`. The endpoint uses JSON-RPC 2.0 result/error envelopes. Authoring actions require an ID. A transport batch handles separate requests sequentially. Use `edit.apply` when all operations need to succeed or fail together.

| Method | Parameters and result |
| --- | --- |
| `api.discover` | Lists the version, available methods, binary upload path and whether the grant allows writes. |
| `project.get` | Returns `sessionId`, `projectId`, `name`, `revision`, `savedRevision`, document `schemaVersion` and `dirty`. |
| `object.list` | Optional `kind`, `workUnitId`, case-insensitive `name` substring, `limit` up to 100 and `cursor`. Returns `revision`, `items` and `nextCursor`. |
| `object.get` | `kind` and `uuid`. Returns the object's authoring fields, WorkUnit, current runtime ID where available, and revision. |
| `project.validate` | Validates the current draft and returns `valid`, `issues` and `revision`. |
| `edit.apply` | Write fields plus `operations` and an optional Undo `label`. Returns the new revision and affected UUIDs. |
| `project.save` | Write fields. Saves the current draft and returns `savedRevision`. |
| `build.start` | Write fields, optional `codec` (`opus` or `pcm`) and `bitrateKbps` (192, 256 or 320). Requires the current draft to be saved. Returns a job ID. |
| `build.status`, `build.cancel` | `jobId` returned by this session. Cancellation also requires the write fields. |
| `events.poll` | Optional `cursor` and `waitMs` up to 15,000. Returns the cursor and buffered `project.changed`, `build.progress` and `build.finished` events. Omit the cursor to start at the current position. |

Object kinds are `workUnits`, `assets`, `sounds`, `events`, `params`, `buses` and `banks`. A result's numeric `runtimeId` becomes available after persistent allocation. Use UUIDs for authoring.

Write fields are `sessionId`, the expected `revision` from `project.get`, and a unique `operationId`. Repeat the original method and parameters with the same operation ID to recover its response for the life of the grant. After the session reaches its 1,024-operation limit, revoke an old grant to free its entries or start a new connection. A mismatching payload returns `OPERATION_ID_REUSED`. Refresh the current snapshot after `STALE_REVISION` or `CURSOR_EXPIRED`. The application error code appears at `error.data.code`. Validation errors may include structured issues at `error.data.detail`.

### Batch operations

- `sound.create` takes `name`, `assetId`, `busId` and optional `uuid` and `workUnitId`.
- `event.create` takes `uniqueName`, `busId`, `actions` and optional `uuid` and `workUnitId`. `event.update` takes `uuid` and the fields to change.
- `bank.create` takes `name`, `entryEvents` and optional `uuid`. `bank.update` takes `uuid` and accepts `name`, replacement `entryEvents` and additive `addEvents`.
- `media.import` takes an `uploadId`, optional `displayName` and `workUnitId`, and an explicit `bankId` when the project has SoundBanks. Delivery to a project with no SoundBanks creates the Asset, Sound and Event independently and omits `bankId` from its result.
- `media.replace` takes an `uploadId`, `assetId` and `expectedSourceHash`. It preserves playback policy, authored markers, object IDs and references. Sample rate and channel count have to match. A replacement with a new hash enters Studio's normal rights review.

See the [machine-readable request schema](AAPI.schema.json) and the [authoring document](CONTRACTS.md) for Event action types.

### Binary media and SoundBot

Send a WAV or FLAC to `POST /aapi/v1/media` with the same Bearer token, a `Content-Length`, a type of `audio/wav` or `audio/flac`, and `X-Audivren-Filename` such as `clip.wav`. Up to 64 MiB per upload and four staged uploads are accepted. The receipt contains the short-lived `uploadId`, source hash, sample rate, channel count and number of frames. The receipt is scoped to its grant and project session. A media receipt never treats a client file name as a file path.

Read an Asset's original WAV or FLAC with `POST /aapi/v1/media/read`, a project grant, and the JSON body `{"assetId":"…","expectedSourceHash":"…"}`. Studio resolves the Asset in the live draft and verifies the source hash before returning its bytes. Reads are limited to 256 MiB and can use a read-only grant. A stale hash returns `SOURCE_CHANGED`.

In SoundBot, choose **Audivren** in the Middleware Workspace. SoundBot automatically connects to a running Studio under the same desktop account and displays the project name. It uses the bound port even when Studio has fallen back to an OS-assigned port. If automatic write access is disabled in Studio, the connection can browse project targets. Media delivery requires write access.

Select **Add asset** under a WorkUnit to start a new delivery, or select an existing Asset to load its original audio and waveform into the timeline. Edit or add clips, select the destination SoundBank when adding, and choose **Deliver to Audivren**. SoundBot renders a WAV using its mixer. Listen and save in Studio, or use Undo to restore the previous source.

### Automatic local registration

- `POST /aapi/v1/hello` returns `{"service":"audivren-aapi","version":1}` without credentials.
- The local registry is `com.astresonic.audivren.studio/aapi` under `~/Library/Application Support` on macOS, `%LOCALAPPDATA%` on Windows, and `$XDG_DATA_HOME` or `~/.local/share` on Linux. Each `<sessionId>.json` contains `version`, `sessionId`, `endpoint`, and a private `registrationToken`. Clients try the newest reachable session first. Treat these files as credentials.
- Send `POST /aapi/v1/connect` to that endpoint with the registration token as a Bearer header and JSON `{"sessionId":"…","clientId":"…","label":"SoundBot","write":true}`. The client ID is 32 lowercase hex characters. Reuse it for retries with the same label and requested scope. The response returns `id`, `token`, and the granted `write` scope. Use that token in memory for RPC and media requests.
- A revoked ID returns `AAPI_ACCESS_REVOKED` for the rest of the session. All routes require the matching loopback Host and reject browser-origin requests. Project and media routes require a project grant.
