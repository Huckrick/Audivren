import type { AssetProvider, AudioError, CancelToken, Result, RuntimeBank, RuntimeManifest } from '@audivren/contracts';

const err = (code: AudioError['code']): Result<never> => ({ ok: false, error: { code } });

/** Explicit metadata snapshot; the Core validates the parsed IR before host nodes exist. */
export async function readRuntimeDocuments(provider: AssetProvider, path: string, token: CancelToken = { cancelled: false, subscribe: () => () => {} }, maxBytes = 4 * 1024 * 1024): Promise<Result<{ manifest: RuntimeManifest; banks: RuntimeBank[] }>> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > 16 * 1024 * 1024) return err('INVALID_ARGUMENT');
  try {
    let remaining = maxBytes; const decoder = new TextDecoder('utf-8', { fatal: true });
    const manifestBytes = await provider.read(path, Math.min(remaining, 1048576), token); remaining -= manifestBytes.length;
    const manifest = JSON.parse(decoder.decode(manifestBytes)) as RuntimeManifest;
    if (!manifest || !Array.isArray(manifest.banks) || manifest.banks.length > 10000) return err('INVALID_ARGUMENT');
    const banks: RuntimeBank[] = [];
    for (const ref of manifest.banks) {
      if (!ref || typeof ref.url !== 'string') return err('INVALID_ARGUMENT');
      if (remaining < 1) return err('BUDGET_EXCEEDED');
      const bytes = await provider.read(ref.url, Math.min(remaining, 1048576), token); remaining -= bytes.length;
      banks.push(JSON.parse(decoder.decode(bytes)) as RuntimeBank);
    }
    return token.cancelled ? err('CANCELLED') : { ok: true, value: { manifest, banks } };
  } catch (e) {
    const code = typeof e === 'object' && e !== null && 'code' in e ? e.code : undefined;
    return err(token.cancelled ? 'CANCELLED' : code === 'BUDGET_EXCEEDED' || code === 'INVALID_ARGUMENT' ? code : 'LOAD_FAILED');
  }
}
