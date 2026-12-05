# ADR 0014 · AAPI v1

The owner approved AAPI as an independent Studio work package on 2026-12-05. It covers live script authoring and SoundBot delivery. The existing M0 acceptance gates remain in the release checklist.

Studio starts an opt-in HTTP/1 listener on an OS-assigned IPv4 loopback port. Connections require an in-memory, revocable grant for the active project. The native bridge dispatches typed AAPI methods into the existing CommandModel. Rust owns media files, document validation and compilation. The AAPI version is independent of the authoring and runtime document versions.

Use the workspace-locked Hyper 1.13.0, Hyper Util 0.1.21, HTTP Body Util 0.1.5 and Tokio 1.54.1 with the HTTP/1 server, I/O and synchronization features. Use workspace-locked JSON Schema 0.33.0 to validate the public request schema. These crates already appear in Cargo.lock. Their existing MIT or Apache-2.0 notices apply to the Studio package. Validate the changed feature graph and record package measurements in DEV_LOG. SoundBot accesses the published local protocol using its existing HTTP client and WAV renderer.

Acceptance covers T12, T13, T14 and T15. Test the live editor, atomic revision checks, capability revocation, media recovery and the unchanged static runtime boundaries.
