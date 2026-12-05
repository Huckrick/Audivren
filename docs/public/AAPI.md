# Audivren Authoring API v1

AAPI automates the open project in desktop Studio. The external draft is the same document shown in the Studio editors and included in Undo and Redo. Game exports use the existing static runtime and bank format.

## Connect

AAPI starts when desktop Studio opens and listens on IPv4 loopback. In **Settings → Automation & AAPI**, choose automatic selection or a preferred port (`53871`, `53873`, or `53879`). Studio tries the other presets if the preferred port is busy, then asks the OS for a free port. The connection URL shows the port actually in use.

For a script, enter a tool name and **Issue access token**. Select **Allow edits and builds** to grant authoring access. Copy the connection URL and token to your trusted local client. Access ends when you revoke the grant, switch projects, change the preferred port, disable AAPI, or close Studio.

Set `AUDIVREN_AAPI_URL` and `AUDIVREN_AAPI_TOKEN` in a local process environment. One call from the source checkout:

```sh
pnpm audivren aapi project.get
```

The [Python example](../../examples/aapi/author.py) creates a Play event using a Sound UUID and adds it to a Bank in one Undo entry. Work on a project copy while exploring write automation.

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
- `media.import` takes an `uploadId`, optional `displayName` and `workUnitId`, and `bankId` when the project has Banks. In a new project, Studio creates its default Bank.
- `media.replace` takes an `uploadId`, `assetId` and `expectedSourceHash`. It preserves playback policy, authored markers, object IDs and references. Sample rate and channel count have to match. A replacement with a new hash enters Studio's normal rights review.

See the [machine-readable request schema](AAPI.schema.json) and the [authoring document](CONTRACTS.md) for Event action types.

### Binary media and SoundBot

Send a WAV or FLAC to `POST /aapi/v1/media` with the same Bearer token, a `Content-Length`, a type of `audio/wav` or `audio/flac`, and `X-Audivren-Filename` such as `clip.wav`. Up to 64 MiB per upload and four staged uploads are accepted. The receipt contains the short-lived `uploadId`, source hash, sample rate, channel count and number of frames. The receipt is scoped to its grant and project session. A media receipt never treats a client file name as a file path.

In Studio, select **Allow edits and builds** and choose **Generate SoundBot pairing code**. In SoundBot, choose **Audivren** in the Middleware Workspace, paste the code, and connect. Verify the project name displayed after pairing. SoundBot looks for Studio on the preset ports and uses the port embedded in the code for the exchange, including when Studio has fallen back to an OS-assigned port. You can also connect using a URL and token.

Select a WorkUnit for a new asset or select an existing asset for a replacement. Add library clips or selections to the timeline, select the destination SoundBank when adding, and choose **Deliver to Audivren**. SoundBot renders a WAV using its mixer. Listen and save in Studio, or use Undo to restore the previous source.

### Local discovery and pairing

- `POST /aapi/v1/hello` returns `{"service":"audivren-aapi","version":1}` without credentials.
- `POST /aapi/v1/pair` accepts JSON `{"code":"<port>-XXXX-XXXX"}` and returns `{"id":"…","token":"…"}`. A code expires after two minutes, one successful exchange, or five incorrect attempts. Studio chooses the grant's access level when the code is generated. SoundBot keeps the token in memory.
- Pairing failures include `AAPI_PAIRING_INVALID` (HTTP 403) and `AAPI_PAIRING_INACTIVE` (HTTP 409). All routes require the matching loopback Host header and reject browser-origin requests. Project and media routes require a grant.
