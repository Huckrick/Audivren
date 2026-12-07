import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { AssetProvider, CancelToken, RuntimeBank, RuntimeManifest } from '@audivren/contracts';
import type { Asset, Project } from './model.js';
export const native = isTauri();
export const listenForQuit = (requestQuit: () => void) => listen('studio-quit-requested', requestQuit, { target: 'main' });
export const quitStudio = (discard?: [projectId: string, revision: number]) =>
  invoke<void>('studio_quit', { discard: discard ?? null });
export interface Snapshot { project: Project; revision: number; projectName: string; recoveryAvailable: boolean; missingAssets: { uuid: string; path: string }[] }
export interface BuildOutput {
  buildId: string;
  relativePath: string;
  project: Project;
  report: {
    scope: string;
    fileCount: number;
    totalBytes: number;
    cacheHits?: number;
    encodedAssets?: number;
    reachableAssets?: number;
    prunedAssets?: number;
    media: {
      id: number;
      codec?: string;
      qc: {
        samplePeak?: number;
        truePeakDbtp?: number | null;
        truePeakLinear?: number;
        integratedLufs?: number | null;
        loudnessRangeLu?: number | null;
      };
      bytes: number;
      levelDeltaDb?: number | null;
    }[];
    [key: string]: unknown;
  };
}
export interface Job { id: string; status: 'running' | 'succeeded' | 'failed' | 'cancelled'; stage: string; completed: number; total: number; revision: number; result: BuildOutput | null; error: string | null }
export interface Peaks { sourceHash: string; frames: number; sampleRateHz: number; channels: [number, number][][]; bins: number }
export interface ConvertedChannels { path: string; sourceHash: string; channels: number; sampleRateHz: number; frames: number }
export interface Imported { asset: Asset; probe: { samplePeak: number; rms: number; durationSec: number } }
const token = document.querySelector<HTMLMetaElement>('meta[name="audivren-session"]')?.content ?? '';
async function response<T>(r: Response): Promise<T> { const result = await r.json() as { ok: boolean; value: T; error?: { code: string } }; if (!result.ok) throw new Error(result.error?.code ?? 'HOST_FAILED'); return result.value; }
export async function call<T>(command: string, args: Record<string, unknown> = {}): Promise<T> {
  const request = { command, ...args };
  if (native) return invoke<T>('studio_command', { request });
  return response<T>(await fetch('/api/command', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Audivren-Session': token }, body: JSON.stringify(request), signal: AbortSignal.timeout(30000) }));
}
export const aapiAvailable = native || document.querySelector('meta[name="audivren-aapi-test"]') !== null;

export async function aapiControl<T>(control: Record<string, unknown>): Promise<T> {
  if (native) return invoke<T>('aapi_control', { control });
  if (!aapiAvailable) throw new Error('AAPI_DISABLED');
  return response<T>(await fetch('/api/aapi-control', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Audivren-Session': token },
    body: JSON.stringify(control),
    signal: AbortSignal.timeout(30000),
  }));
}

export async function importAudio(files?: FileList | File[]): Promise<Imported[]> {
  if (native && (!files || files.length === 0)) return invoke('media_choose');
  const result: Imported[] = [];
  for (const file of files ?? []) {
    if (file.size > 256 * 1024 * 1024) throw new Error('INPUT_TOO_LARGE');
    const cleanName = file.name.replace(/[/\\\0]/g, '_').trim() || 'audio.wav';
    if (native) {
      const bytes = await file.arrayBuffer();
      result.push(await invoke<Imported>('media_import_bytes', bytes, { headers: { 'x-filename-utf8': encodeURIComponent(cleanName) } }));
    } else {
      result.push(
        await response<Imported>(
          await fetch('/api/import', {
            method: 'POST',
            headers: { 'X-File-Name': encodeURIComponent(cleanName), 'X-Audivren-Session': token },
            body: file,
            signal: AbortSignal.timeout(120000),
          }),
        ),
      );
    }
  }
  return result;
}
const windowsDesktop = typeof navigator !== 'undefined' && navigator.userAgent.includes('Windows');
export const assetURL = (path: string) =>
  native
    ? `${windowsDesktop ? 'http://audivren.localhost/' : 'audivren://localhost/'}${path}`
    : new URL(`/api/assets/${path}`, location.href).href;
export async function chooseProject(mode: 'open' | 'export'): Promise<Snapshot | { folder: string }> { if (!native) throw new Error('Desktop file picker required'); return invoke('project_choose', { mode }); }
export class StudioAssets implements AssetProvider {
  constructor(private readonly buildId: string) {}
  async read(path: string, max: number, token: CancelToken): Promise<Uint8Array> {
    if (!path || path.startsWith('/') || path.split('/').some((s) => !s || s === '.' || s === '..') || /[\\:%?#]/.test(path)) throw { code: 'INVALID_ARGUMENT' };
    const controller = new AbortController(), off = token.subscribe(() => controller.abort()), timer = setTimeout(() => controller.abort(), 15000);
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    try {
      const r = await fetch(assetURL(`build/${this.buildId}/${path}`), { signal: controller.signal, redirect: 'error' }); if (!r.ok || !r.body) throw { code: 'LOAD_FAILED' };
      if (Number(r.headers.get('content-length') ?? 0) > max) throw { code: 'BUDGET_EXCEEDED' }; reader = r.body.getReader(); const chunks: Uint8Array[] = []; let size = 0;
      while (true) { const chunk = await reader.read(); if (token.cancelled) throw { code: 'CANCELLED' }; if (chunk.done) break; size += chunk.value.length; if (size > max) throw { code: 'BUDGET_EXCEEDED' }; chunks.push(chunk.value); }
      const bytes = new Uint8Array(size); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; } return bytes;
    } catch (error) { if (token.cancelled) throw { code: 'CANCELLED' }; throw error; }
    finally { off(); clearTimeout(timer); controller.abort(); if (reader) { try { await reader.cancel(); } catch { /* aborted stream */ } reader.releaseLock(); } }
  }
}
export async function documents(buildId: string): Promise<{ manifest: RuntimeManifest; banks: RuntimeBank[] }> {
  const load = async <T>(path: string) => { const r = await fetch(assetURL(`build/${buildId}/${path}`)); if (!r.ok) throw new Error('LOAD_FAILED'); return r.json() as Promise<T>; };
  const manifest = await load<RuntimeManifest>('manifest.json'); const banks = await Promise.all(manifest.banks.map((b) => load<RuntimeBank>(b.url))); return { manifest, banks };
}
