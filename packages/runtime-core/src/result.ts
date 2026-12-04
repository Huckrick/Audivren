import type { AudioError, Result } from '@audivren/contracts';

export const good = (): Result<void> => ({ ok: true, value: undefined });
export const fail = (code: AudioError['code']): Result<never> => ({ ok: false, error: { code } });
export const pGood = (): Promise<Result<void>> => Promise.resolve(good());
export const pFail = (code: AudioError['code']): Promise<Result<never>> => Promise.resolve(fail(code));
export const validId = (id: number): boolean => Number.isInteger(id) && id > 0 && id <= 0xffff_ffff;
export const inRange = (n: number, min: number, max: number): boolean => Number.isFinite(n) && n >= min && n <= max;

/** Normalizes host violations; expected host failures already use Result. */
export async function runHostTask<T>(task: () => Promise<Result<T>>): Promise<Result<T>> {
  try { return await task(); }
  catch { return fail('BACKEND_FAILED'); }
}
