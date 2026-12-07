# ADR 0015 Asset-level spatial routing

Accepted for Audivren Studio v0.2.2 with the owner's source update.

Authoring Assets and Runtime Assets gain an optional `spatial` boolean in schema v1. New imports and authoring records without the flag default to 2D. The compiler writes the resolved flag on each Runtime Asset. A 3D voice requires a spatial backend and an emitter. An explicit `false` keeps that voice in 2D even when its Event receives an emitter. A previously compiled manifest without the flag retains its emitter-driven behavior. Media Assets remain 2D and the validator rejects a Media Asset with `spatial: true`.

When updating a game to a newly compiled bank, ship the Web SDK from the same release so explicit 2D routing takes effect. The three.js preview uses the same Runtime decision for each voice. The existing native Godot addon retains its own emitter-based routing.

Studio's channel conversion checks the project-relative source and its hash before decoding, writes a new float PCM WAV by hash, and switches the Asset source in a single undoable edit. It preserves the original file, Asset ID, sample rate and frame count. Studio discards the conversion result if the source or project changed while it ran.
