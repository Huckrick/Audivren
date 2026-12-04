import type { AssetProvider, CancelToken } from '@audivren/contracts';

/** Test-only asset provider; production FetchProvider belongs to a later WP. */
export class MemoryAssetProvider implements AssetProvider {
  reads = 0;
  constructor(private readonly files = new Map<string, Uint8Array>()) {}
  async read(url: string, maxBytes: number, token: CancelToken): Promise<Uint8Array> {
    this.reads++;
    if (token.cancelled) throw { code: 'CANCELLED' };
    const file = this.files.get(url);
    if (!file) throw { code: 'LOAD_FAILED' };
    if (!Number.isSafeInteger(maxBytes) || maxBytes < 0 || file.byteLength > maxBytes) throw { code: 'BUDGET_EXCEEDED' };
    return file.slice();
  }
}
