import type { AudioError, Result } from '@audivren/contracts';

/**
 * Linear-amplitude AudioParam automation with back-to-back ramp preservation
 * and native cancelAndHoldAtTime feature detection (ported from Tone.js / Web Audio best practices).
 */
type HoldableParam = AudioParam & { cancelAndHoldAtTime?: (cancelTime: number) => AudioParam };
export const ok = (): Result<void> => ({ ok: true, value: undefined });
export const fail = (code: AudioError['code']): Result<never> => ({ ok: false, error: { code } });
export const validId = (id: number): boolean => Number.isInteger(id) && id > 0 && id <= 0xffff_ffff;
export const inRange = (n: number, min: number, max: number): boolean => Number.isFinite(n) && n >= min && n <= max;
export const disconnectNode = (node?: AudioNode): void => { try { node?.disconnect(); } catch { /* Already disconnected. */ } };
export const dbToAmplitude = (db: number): number => db <= -120 ? 0 : Math.pow(10, Math.min(db, 36) / 20);

export class GainAutomation {
  #base = 1;
  #ramps: { from: number; to: number; at: number; end: number }[] = [];
  readonly #offline: boolean;

  constructor(readonly node: GainNode) {
    this.#offline = typeof OfflineAudioContext !== 'undefined' && node.context instanceof OfflineAudioContext;
  }

  valueAt(time: number): number {
    let v = this.#base;
    for (const r of this.#ramps) {
      if (time < r.at) break;
      if (time >= r.end) v = r.to;
      else return r.from + (r.to - r.from) * (time - r.at) / (r.end - r.at);
    }
    return v;
  }

  set(value: number, at: number, ms: number): void {
    const from = this.valueAt(at), now = this.node.context.currentTime, param = this.node.gain as HoldableParam;
    for (const r of this.#ramps) if (r.end <= now) this.#base = r.to;
    this.#ramps = this.#ramps.filter((r) => r.end > now && r.at < at);
    const prev = this.#ramps.at(-1);
    const clips = prev !== undefined && prev.end >= at && prev.at < prev.end;
    if (clips) { prev.end = at; prev.to = from; }
    let held = false;
    if (!this.#offline && typeof param.cancelAndHoldAtTime === 'function' && at <= now + 0.015) {
      try { param.cancelAndHoldAtTime(at); held = true; } catch { /* Fall back to cancelScheduledValues. */ }
    }
    if (!held) {
      param.cancelScheduledValues(at);
      if (clips) param.linearRampToValueAtTime(from, at);
      else if (ms > 0) param.setValueAtTime(from, at);
    }
    const end = at + ms / 1000;
    if (ms === 0) param.setValueAtTime(value, at);
    else param.linearRampToValueAtTime(value, end);
    this.#ramps.push({ from, to: value, at, end });
  }
}
