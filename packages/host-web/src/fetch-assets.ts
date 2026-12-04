import type { AssetProvider, CancelToken } from '@audivren/contracts';
import { assetRoot, resolveAssetURL } from './asset-url.js';

const err = (code: string) => ({ code });

export class FetchAssetProvider implements AssetProvider {
  readonly #base: URL;
  readonly #timeoutMs: number;
  constructor(baseUrl: string, timeoutMs = 15000) {
    this.#base = assetRoot(baseUrl);
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) throw new TypeError();
    this.#timeoutMs = timeoutMs;
  }
  async read(relativeUrl: string, maxBytes: number, token: CancelToken): Promise<Uint8Array> {
    if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0) throw err('INVALID_ARGUMENT');
    if (token.cancelled) throw err('CANCELLED');
    const url = resolveAssetURL(this.#base, relativeUrl);
    const controller = new AbortController();
    const unsubscribe = token.subscribe(() => controller.abort());
    const timer = setTimeout(() => controller.abort(), this.#timeoutMs);
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined, completed = false;
    try {
      const response = await fetch(url, { signal: controller.signal, redirect: 'error', credentials: 'same-origin' });
      if (!response.ok || !response.body) throw err('LOAD_FAILED');
      const length = response.headers.get('content-length');
      if (length && (!/^\d+$/.test(length) || Number(length) > maxBytes)) throw err('BUDGET_EXCEEDED');
      reader = response.body.getReader();
      const chunks: Uint8Array[] = []; let total = 0;
      while (true) {
        const chunk = await reader.read();
        if (token.cancelled) throw err('CANCELLED');
        if (chunk.done) break;
        total += chunk.value.byteLength;
        if (total > maxBytes) throw err('BUDGET_EXCEEDED');
        chunks.push(chunk.value);
      }
      completed = true;
      const bytes = new Uint8Array(total); let offset = 0;
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
      return bytes;
    } catch (error) {
      if (token.cancelled) throw err('CANCELLED');
      if (typeof error === 'object' && error !== null && 'code' in error && ['BUDGET_EXCEEDED', 'INVALID_ARGUMENT', 'LOAD_FAILED'].includes(String(error.code))) throw error;
      throw err('LOAD_FAILED');
    } finally {
      unsubscribe(); clearTimeout(timer);
      if (!completed) controller.abort();
      if (reader) {
        if (!completed) { try { await reader.cancel(); } catch { /* Abort already rejected stream. */ } }
        reader.releaseLock();
      }
    }
  }
}
