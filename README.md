<p align="center"><img src="assets/brand/audivren-app-icon.svg" alt="Audivren logo" width="112"></p>

<h1 align="center">Audivren</h1>

<p align="center"><strong>Open-source audio middleware for games and the interactive web.</strong><br>Design sound behavior in a visual desktop Studio, compile it into audio banks, and drive playback from your game with Web Audio or the Godot 4 addon.</p>

<p align="center"><strong><a href="https://github.com/Huckrick/Audivren/releases/latest">Download Audivren Studio</a></strong> · <a href="docs/SDK_QUICKSTART.md">Web SDK quickstart</a> · <a href="adapters/godot/README.md">Godot 4 guide</a> · <a href="LICENSE">MIT license</a></p>

![Audivren’s visual event graph, with parallel and sequential branches and the selected node’s inspector](docs/screenshots/event-blueprint.png)

## Download Studio

| Platform | v0.2.2 package |
| --- | --- |
| Windows x64 | [Setup executable](https://github.com/Huckrick/Audivren/releases/download/v0.2.2/Audivren-Studio-v0.2.2-Windows-x64-setup.exe) |
| macOS Apple silicon | [Application ZIP](https://github.com/Huckrick/Audivren/releases/download/v0.2.2/Audivren-Studio-v0.2.2-macOS-arm64.zip) |

On Windows, run the setup executable. Studio uses Microsoft Edge WebView2. On macOS, unzip the archive and move **Audivren Studio.app** to Applications. The macOS app has an ad-hoc signature. These early builds ship without Windows Authenticode signing or Apple notarization. The release includes SHA-256 checksums.

## What's new in v0.2.2

- **Audio workbench.** Manage source audio and its containers in one place. Convert between mono and stereo with Undo and keep the original source available.
- **Game Syncs.** Preview States, change transition times, edit per-sound gain offsets in the State Matrix, and create Set State Events from the same workspace.
- **Spatial audition.** Choose 2D or 3D per Buffer asset. Drag the audition listener and emitter in 3D with the attenuation or RTPC curve beside the viewport.
- **Runtime and AAPI.** State and Switch values resolve as Event actions run, parameter smoothing follows the changed modulator, and AAPI edit batches preserve the current ID registry.

[Release notes](docs/releases/0.2.2.md) · [Spatial controls](docs/public/SPATIAL_M0.md) · [AAPI reference](docs/public/AAPI.md)

## Design and test an event

1. **Open the CC0 starter project** from the Project Hub, or import your own WAV and FLAC files.
2. **Build a sound** with a single clip or a random, sequence, layer, or switch container. Edit the source, loop markers, gain, pitch, and routing in the Audio workbench and Inspector.
3. **Wire an event** in the Blueprint editor. Run actions in parallel or after a preceding sound finishes. Use State, Switch, and RTPC values to respond to gameplay. Use the State Matrix to edit sound gain offsets for a State group.
4. **Audition the result.** Press Space to hear the selected source, sound, or event. Enable 3D on the Buffer assets you want to position. Open **Event Audition** to move the listener and emitter and compare HRTF with equal-power panning. Open **Game Objects** to inspect reported game positions.
5. **Create a SoundBank and assign its Events** before building it to see encoding and quality-control results. Prepare the compiled result for runtime audition or export the complete static three.js example with its audio assets.

![Game Syncs editor showing State transitions, live audition, and the State Matrix](docs/screenshots/state-matrix.png)

![Event Audition with a 3D hemispherical range and its distance attenuation curve](docs/screenshots/spatial-audition.png)

## Integrate with your game

### Web and three.js

Audivren compiles editable projects into a versioned manifest, sound banks, and media files. Serve them on ordinary static HTTPS hosting. The Web Audio runtime runs without a dedicated server, cross-origin isolation headers, HTTP byte-range support, or a network license check.

The TypeScript SDK has separate entries for basic buffer playback, full banks and events, spatial audio, and long-form music. The three.js adapter binds existing scene objects to listeners and emitters. Unlock audio from a user gesture, load the relevant bank, prepare on-demand assets, and post events by name or generated ID. Posting a prepared event never fetches media.

Use the matching Web SDK with banks rebuilt in v0.2.2 to apply per-asset 2D and 3D routing. For legacy projects, enable 3D on positional assets before rebuilding.

Start with the [Web starter](examples/web-starter), [interactive Showcase](examples/showcase), or [SDK quickstart](docs/SDK_QUICKSTART.md).

### Godot 4

    pnpm audivren scaffold godot ./my-godot-project

Enable **Audivren Runtime** in the Godot project’s Plugins settings. For a Web export, load the bundled JavaScript bridge in the exported HTML and place the audio build alongside it. For native Godot, the GDScript adapter uses AudioServer and the same bank format. The native adapter has a narrower feature set and was exercised headlessly with PCM. The [Godot guide](adapters/godot/README.md) covers asset setup, API, and current verification.

## Studio automation

Open a project in Studio. From a checkout, run `pnpm audivren aapi project.get` to connect automatically and inspect it. The [AAPI guide](docs/public/AAPI.md) includes an authoring example, method schemas, and instructions for read-only access.

Open the Middleware Workspace in [SoundBot](https://github.com/Huckrick/SoundBot/releases/latest) and choose **Audivren**. Select an existing Asset for waveform editing or **Add asset** to create a Sound and playable Event. Choose a SoundBank when adding audio to a project that already has banks. Review, undo, or save the delivery in Studio.

## Eight interface languages

Change the Studio language under **Settings → Interface & Language**. Available languages are Simplified Chinese, Traditional Chinese, Japanese, Korean, English, Brazilian Portuguese, Spanish, and Russian. The app remembers your selection.

Studio bundles Xiaomi’s original MiSans, MiSans TC, and MiSans Latin. Hangul uses the system’s Korean glyphs. **Fonts & Credits** displays the attribution and offers the license PDF offline.

<img src="docs/screenshots/language-settings.png" width="650" alt="Japanese language selected in Studio, with the MiSans font credit and offline license download">

## Build from source

Install the Node version in [`.node-version`](.node-version), pnpm 11.25.0, and Python 3.

    pnpm install --frozen-lockfile
    pnpm setup:rust
    pnpm setup:media
    pnpm dev:studio

The media setup builds the locked Xiph encoder and decoder. On Windows x64, use an MSYS2 UCRT64 shell with GCC, make, tar, and curl for media setup. The first Studio build obtains and verifies the original MiSans files from Xiaomi. The verified cache supports subsequent offline builds. [Desktop build and release details](docs/DESKTOP_RELEASE.md)

`pnpm build` builds the Web SDK. `pnpm test` runs the conformance suite. See [architecture](ARCHITECTURE.md) and [release verification](docs/RELEASE_CHECKLIST.md) for the technical model and remaining physical-device, listening, long-duration, and native Godot export checks.

## License

Audivren’s own code is [MIT licensed](LICENSE). Third-party code, fonts, and bundled audio retain their own terms. [Third-party notices](THIRD_PARTY_NOTICES.md)
