import type { Id, ParameterScope, RuntimeManifest } from '@audivren/contracts';
import { XorShift32 } from './random.js';
import type { ParameterStore } from './parameters.js';

export type Binding = NonNullable<RuntimeManifest['events'][number]['bindings']>[number];
export type StateOffset = NonNullable<RuntimeManifest['sounds'][number]['stateOffsets']>[number];
export interface SoundConstraint { soundId: Id; isLeaf: boolean; maxInstances?: number; cooldownMs?: number }
export interface VoiceRecipe {
  soundId: Id; assetId: Id; gainDb: number; pitchSemitones: number;
  bindings: Binding[]; stateOffsets: StateOffset[];
  constraints: SoundConstraint[];
  busId?: Id;
}
export interface SelectionTransaction { random: XorShift32; sequence: Map<string, number>; previous: Map<string, Id> }

export class SoundSelector {
  readonly #sequence = new Map<string, number>();
  readonly #previous = new Map<string, Id>();
  readonly #random: XorShift32;
  readonly #sounds: Map<Id, RuntimeManifest['sounds'][number]>;

  constructor(sounds: RuntimeManifest['sounds'], seed?: number) {
    this.#sounds = new Map(sounds.map((s) => [s.id, s]));
    this.#random = new XorShift32(seed);
  }

  begin(): SelectionTransaction {
    return { random: new XorShift32(this.#random.state), sequence: new Map(), previous: new Map() };
  }

  commit(t: SelectionTransaction): void {
    this.#random.state = t.random.state;
    for (const [k, v] of t.sequence) this.#sequence.set(k, v);
    for (const [k, v] of t.previous) this.#previous.set(k, v);
  }

  select(
    id: Id, scope: ParameterScope, parameters: Pick<ParameterStore, 'value'>, t: SelectionTransaction,
    gain = 0, pitch = 0, bindings: Binding[] = [], depth = 0, busId?: Id,
    stateOffsets: StateOffset[] = [], constraints: SoundConstraint[] = [],
  ): VoiceRecipe[] {
    if (depth >= 16) throw new RangeError();
    const s = this.#sounds.get(id); if (!s) throw new RangeError();
    gain += s.gainDb; pitch += s.pitchSemitones;
    if (s.bindings?.length) bindings = [...bindings, ...s.bindings];
    if (s.stateOffsets?.length) stateOffsets = [...stateOffsets, ...s.stateOffsets];
    busId = s.busId ?? busId;
    if (s.maxInstances !== undefined || s.cooldownMs !== undefined) {
      const c: SoundConstraint = { soundId: s.id, isLeaf: s.type === 'single' };
      if (s.maxInstances !== undefined) c.maxInstances = s.maxInstances;
      if (s.cooldownMs !== undefined) c.cooldownMs = s.cooldownMs;
      constraints = [...constraints, c];
    }
    if (s.type === 'single') {
      const recipe: VoiceRecipe = { soundId: s.id, assetId: s.assetId, gainDb: gain, pitchSemitones: pitch, bindings, stateOffsets, constraints };
      if (busId !== undefined) recipe.busId = busId;
      return [recipe];
    }
    let children: Id[];
    const key = `${s.id}:${scope.emitterId ?? 0}`;
    if (s.type === 'switch') {
      const value = parameters.value(s.parameterId, scope);
      const branch = s.branches.find((b) => b.value === value);
      if (!branch) throw new RangeError();
      children = [branch.soundId];
    } else if (s.type === 'random') {
      const previous = t.previous.get(key) ?? this.#previous.get(key);
      let totalAll = 0, totalNoRepeat = 0, lastAll: Id = s.children[0]!, lastNoRepeat: Id | undefined;
      for (let i = 0; i < s.children.length; i++) {
        const w = s.weights[i]!, child = s.children[i]!;
        if (w <= 0) continue;
        totalAll += w; lastAll = child;
        if (!s.noRepeat || child !== previous) { totalNoRepeat += w; lastNoRepeat = child; }
      }
      const useFiltered = s.noRepeat && lastNoRepeat !== undefined;
      const sum = useFiltered ? totalNoRepeat : totalAll;
      let value = t.random.next() * sum, chosen = useFiltered ? lastNoRepeat! : lastAll;
      for (let i = 0; i < s.children.length; i++) {
        const w = s.weights[i]!, child = s.children[i]!;
        if (w <= 0 || (useFiltered && child === previous)) continue;
        value -= w;
        if (value < 0) { chosen = child; break; }
      }
      gain += s.randomGainDb.min + t.random.next() * (s.randomGainDb.max - s.randomGainDb.min);
      pitch += s.randomPitchSemitones.min + t.random.next() * (s.randomPitchSemitones.max - s.randomPitchSemitones.min);
      t.previous.set(key, chosen); children = [chosen];
    } else if (s.type === 'sequence') {
      const cursor = t.sequence.get(key) ?? this.#sequence.get(key) ?? 0;
      children = [s.children[cursor % s.children.length]!];
      t.sequence.set(key, (cursor + 1) % s.children.length);
    } else {
      children = s.children;
    }
    if (this.#previous.size + this.#sequence.size + t.previous.size + t.sequence.size > 65536) throw new RangeError();
    const result: VoiceRecipe[] = [];
    for (const child of children) {
      result.push(...this.select(child, scope, parameters, t, gain, pitch, bindings, depth + 1, busId, stateOffsets, constraints));
      if (result.length > 256) throw new RangeError();
    }
    return result;
  }

  reset(sound?: Id, emitter?: Id, randomToo = false): void {
    for (const map of randomToo ? [this.#sequence, this.#previous] : [this.#sequence]) {
      for (const key of map.keys()) {
        const sep = key.indexOf(':');
        const s = Number(key.slice(0, sep)), e = Number(key.slice(sep + 1));
        if ((sound === undefined || s === sound) && (emitter === undefined || e === emitter)) map.delete(key);
      }
    }
  }

  inspect() { return { sequenceCursors: this.#sequence.size, randomPrevious: this.#previous.size, randomState: this.#random.state }; }
}
