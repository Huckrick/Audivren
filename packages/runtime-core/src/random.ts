/** Deterministic control PRNG, never for secrets. */
export class XorShift32 {
  state: number;
  constructor(seed = 0x9e3779b9) { if (!Number.isInteger(seed) || seed < 0 || seed > 0xffff_ffff) throw new TypeError('Invalid seed'); this.state = seed || 0x9e3779b9; }
  next(): number { let x = this.state; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; this.state = x >>> 0; return this.state / 4294967296; }
}
