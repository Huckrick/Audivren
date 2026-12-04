/**
 * Audivren Offline Electron Desktop Wrapper Template (WP10)
 *
 * Serves a compiled static 200-only Web/HTML5 game bundle via a custom
 * `audivren://app/` protocol with strict path-traversal protection,
 * `contextIsolation: true`, `nodeIntegration: false`, and `sandbox: true`.
 *
 * Note: This wrapper executes the standard Web Audio runtime inside Chromium —
 * it does NOT include unapproved native C++ DSP, QuickJS, or FFI plugins.
 */
import { app, BrowserWindow, net, protocol } from 'electron';
import { dirname, normalize, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT_DIR = dirname(fileURLToPath(import.meta.url));
const WEB_DIST_DIR = resolve(ROOT_DIR, process.env.AUDIVREN_WEB_DIST ?? '../../.tools/showcase-site');

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'audivren',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

function resolveSafeStaticFile(urlString) {
  const parsed = new URL(urlString);
  if (parsed.hostname !== 'app') return null;
  let pathname = decodeURIComponent(parsed.pathname);
  if (pathname === '/' || pathname === '') pathname = '/index.html';
  const candidate = resolve(WEB_DIST_DIR, `.${normalize(pathname)}`);
  if (candidate !== WEB_DIST_DIR && !candidate.startsWith(`${WEB_DIST_DIR}/`) && !candidate.startsWith(`${WEB_DIST_DIR}\\`)) {
    return null;
  }
  return candidate;
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 600,
    backgroundColor: '#0b0e14',
    title: 'Audivren Offline Desktop Showcase',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  });

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  void win.loadURL('audivren://app/index.html');
}

app.whenReady().then(() => {
  protocol.handle('audivren', (request) => {
    const filePath = resolveSafeStaticFile(request.url);
    if (!filePath) {
      return new Response('Forbidden', { status: 403 });
    }
    return net.fetch(pathToFileURL(filePath).href);
  });

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
