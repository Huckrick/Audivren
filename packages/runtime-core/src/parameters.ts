import type { Id, ParameterScope, Result, RuntimeManifest } from '@audivren/contracts';
import { fail, validId } from './result.js';
type Parameter = RuntimeManifest['params'][number];
type Value = number | string;
const invalid = () => fail('INVALID_ARGUMENT');

export function evaluateCurve(points: readonly { input: number; output: number }[], x: number): number {
    if (!points.length) return 0;
    if (x <= points[0]!.input) return points[0]!.output;
    const last = points[points.length - 1]!; if (x >= last.input) return last.output;
    let lo = 0, hi = points.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >>> 1; if (points[mid]!.input <= x) lo = mid; else hi = mid; }
    const a = points[lo]!, b = points[hi]!;
    return a.output + (b.output - a.output) * (x - a.input) / (b.input - a.input);
}

export class ParameterStore {
  readonly definitions: Map<Id, Parameter>;
  readonly #globalValues = new Map<Id, Value>();
  readonly #emitters = new Map<Id, Map<Id, Value>>();
  readonly #instances = new Map<Id, Map<Id, Value>>();

  constructor(parameters: readonly Parameter[]) {
    this.definitions = new Map(parameters.map((p) => [p.id, p]));
  }

  value(id: Id, scope: ParameterScope = {}): Value {
    const p = this.definitions.get(id); if (!p) throw new RangeError();
    if (p.type === 'state') return this.#globalValues.get(id) ?? p.default;
    // ID zero is reserved and can never name an emitter or instance.
    return this.#instances.get(scope.instanceId ?? 0)?.get(id)
      ?? this.#emitters.get(scope.emitterId ?? 0)?.get(id)
      ?? ((p.type === 'rtpc' || p.scope === 'global') ? this.#globalValues.get(id) : undefined)
      ?? p.default;
  }

  /** Returns an undo for atomic validation before committing changes to active nodes. */
  set(id: Id, value: Value, scope: ParameterScope = {}): Result<() => void> {
    const p = this.definitions.get(id); if (!p) return fail('UNKNOWN_ID');
    if ((scope.emitterId !== undefined && !validId(scope.emitterId)) || (scope.instanceId !== undefined && !validId(scope.instanceId))) return invalid();
    if (p.type === 'state' && (scope.instanceId !== undefined || scope.emitterId !== undefined)) return invalid();
    if (p.type === 'switch' && p.scope !== 'global' && scope.instanceId === undefined && scope.emitterId === undefined) return invalid();
    if (p.type === 'rtpc') {
      if (typeof value !== 'number' || !Number.isFinite(value)) return invalid();
      value = Math.max(p.range.min, Math.min(p.range.max, value));
    } else if (typeof value !== 'string' || !p.values.includes(value)) return invalid();
    let map = this.#globalValues;
    const containers = scope.instanceId === undefined ? this.#emitters : this.#instances;
    const key = scope.instanceId ?? scope.emitterId;
    if (key !== undefined) {
      const existing = containers.get(key);
      if (!existing && containers.size >= 4096) return fail('VOICE_LIMIT');
      map = existing ?? new Map();
      if (!existing) containers.set(key, map);
    }
    const had = map.has(id), previous = map.get(id);
    map.set(id, value);
    let undone = false;
    return {
      ok: true,
      value: () => {
        if (undone) return;
        undone = true;
        if (had) map.set(id, previous!); else map.delete(id);
        if (key !== undefined && !map.size) containers.delete(key);
      },
    };
  }

  curve(id: Id, scope: ParameterScope): number {
    const p = this.definitions.get(id); if (p?.type !== 'rtpc') throw new TypeError();
    const x = this.value(id, scope) as number, points = p.curve;
    return evaluateCurve(points,x);
  }

  clearInstance(id: Id): void { this.#instances.delete(id); }
  clearEmitter(id: Id): void { this.#emitters.delete(id); }
  inspect() { return { globalValues: this.#globalValues.size, emitterScopes: this.#emitters.size, instanceScopes: this.#instances.size }; }
  clear(): void { this.#globalValues.clear(); this.#emitters.clear(); this.#instances.clear(); }
}
