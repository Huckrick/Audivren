# ADR 0014 · AAPI v1

The owner approved AAPI as an independent Studio work package on 2026-12-05. It covers live script authoring and SoundBot delivery. The existing M0 acceptance gates remain in the release checklist.

Studio enables its HTTP/1 listener by default on IPv4 loopback. The user can disable it and can choose a preferred port. Studio tries the selected port and the remaining presets (53871, 53873 and 53879) before requesting an OS-assigned port. The presets lie in the [dynamic/private range defined by RFC 6335](https://www.rfc-editor.org/rfc/rfc6335.html#section-6). These settings persist independently of the active project.

Project access requires an in-memory, revocable grant. The owner replaced interactive pairing codes with automatic registration for tools running under the desktop account. Studio publishes the actual endpoint and a random, session-scoped registration credential in the user's local application data directory. The registry uses the operating system's user profile permissions and private directory and file modes on Unix. The registration route checks the credential and session before recording the client and issuing a capability-scoped grant. Neither the registration credential nor client grants appear in discovery responses or the Studio connection list.

The desktop user can see and revoke registrations. A revoked client ID remains blocked for the rest of the Studio session. Tools opt into writes when they register. The desktop user can restrict all automatic registrations to read-only from Studio settings. Changes to the project, port preference, or automatic write policy end the previous session. The listener still checks the exact loopback Host and rejects browser Origin or Fetch Metadata headers. Explicit tokens remain available for scripts. [Tauri user-local application data](https://docs.rs/tauri/latest/tauri/path/struct.PathResolver.html#method.app_local_data_dir)

The native bridge dispatches typed AAPI methods into the existing CommandModel. Rust owns media files, document validation and compilation. The AAPI version is independent of the authoring and runtime document versions.

SoundBot can read an existing Asset for its timeline. The binary read endpoint resolves the Asset UUID against the live draft and requires its expected source hash. Studio verifies the bytes within the project before returning them with read authorization. SoundBot stages one selection in a temporary folder and feeds its original WAV or FLAC to the existing waveform, audition and mixer paths.

Use the workspace-locked Hyper 1.13.0, Hyper Util 0.1.21, HTTP Body Util 0.1.5 and Tokio 1.54.1 with the HTTP/1 server, I/O and synchronization features. Use workspace-locked JSON Schema 0.33.0 to validate the public request schema. These crates already appear in Cargo.lock. Their existing MIT or Apache-2.0 notices apply to the Studio package. Validate the changed feature graph and record package measurements in DEV_LOG. SoundBot accesses the published local protocol using its existing HTTP client and WAV renderer.

Acceptance covers T12, T13, T14 and T15. Test the live editor, atomic revision checks, capability revocation, media recovery and the unchanged static runtime boundaries.
