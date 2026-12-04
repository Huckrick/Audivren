# Audivren Offline Electron Wrapper Template

This standalone template wraps any compiled static 200-only Audivren Web/HTML5 build (such as the WP08 Interactive Showcase or a Studio-exported three.js site) into an offline desktop application.

## Security Defaults

- `contextIsolation: true`
- `nodeIntegration: false`
- `sandbox: true`
- `webSecurity: true`
- External popup windows denied (`setWindowOpenHandler -> deny`)
- Custom `audivren://app/` static asset handler with strict normalized path containment inside `WEB_DIST_DIR`
- Zero runtime network requirements, zero COOP/COEP headers, zero native C++/FFI audio plugins

## Usage

1. Build a static Audivren web app from the repository root:
   ```bash
   npm run build:showcase
   ```
2. Install Electron inside this template folder (intentionally excluded from the monorepo lockfile to keep workspace dependencies lean):
   ```bash
   cd examples/desktop-electron
   npm install
   npm start
   ```
3. To point at a Studio-exported build directory instead of `.tools/showcase-site`:
   ```bash
   AUDIVREN_WEB_DIST=/path/to/exported-site npm start
   ```

## Verification Boundary

- Automated linting and static protocol safety checks run inside the repository CI.
- Native Electron binary installation and macOS/Windows installer packaging are **NOT RUN** in the headless workspace environment and must be verified on target desktop OS hosts before shipping binaries.
