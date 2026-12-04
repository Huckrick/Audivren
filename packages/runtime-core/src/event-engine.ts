import type { AudioBackend, AudioError, DecodedMeta, EventState, Id, ParameterScope, PlaySpec, Result, Scheduler, StandardEventHandle, StandardPostOptions } from '@audivren/contracts';
import type { RuntimeEvent, RuntimeProgram } from './program.js';
import type { VoiceResourceTracker } from './buffer-engine.js';
import { ParameterStore } from './parameters.js';
import type { planActions } from './action-graph.js';
import { SoundSelector } from './selection.js';
import type { VoiceRecipe } from './selection.js';
import { PlanError } from './m0-plan.js';
import { fail, good, inRange, validId } from './result.js';

type EventAction = RuntimeEvent['actions'][number];
interface DagNode {
  i: number; act: EventAction; voices?: VoiceRecipe[]; delayMs: number;
  exec: boolean; done: boolean;
  at?: number; rem?: number; slots: Slot[];
}
interface Slot {
  node: number; recipe: VoiceRecipe; asset: Id; gen: number;
  off: number; at: number; rate: number; ended: boolean;
  voice?: Id; hold?: () => void; loop?: { startSec: number; endSec: number }; fadeIn?: number;
  last?: { gain: number; rate: number; filter?: number };
}
interface Instance {
  id: Id; ev: RuntimeEvent; status: EventState; dag: DagNode[]; slots: Slot[];
  gainDb: number; owner?: Id; emitter?: Id; err?: AudioError;
  readonly scope: ParameterScope;
  plan: ReturnType<typeof planActions>;
  selection?: ReturnType<SoundSelector['begin']>;
}
interface Physical { inst: Instance; slot: Slot; gen: number; rel: () => void; stop: boolean; stopEnd?: number }
interface Eval { gain: number; rate: number; gMs: number; pMs: number; fMs: number; filter?: number }
export interface EventResources extends VoiceResourceTracker { physicalId(id: Id): Id | undefined }
export interface EventEngineOptions { seed?: number; maxVoices?: number; ownsBackend?: boolean; allocateInstance?: () => Id; hasExternalInstance?: (id: Id) => boolean; validateExternalParameters?: () => Result<void> }

/** Portable P0 Buffer DAG executor. Optional Media composes through a separate entry. */
export class EventEngine {
  readonly parameters: ParameterStore;
  readonly #program: RuntimeProgram;
  readonly #backend: AudioBackend;
  readonly #scheduler: Scheduler;
  readonly #resources: EventResources;
  readonly #options: EventEngineOptions;
  readonly #selector: SoundSelector;
  readonly #assets = new Map<Id, DecodedMeta>();
  readonly #instances = new Map<Id, Instance>();
  readonly #physical = new Map<Id, Physical>();
  readonly #pendingEnds = new Map<Id, () => void>();
  readonly #lastPost = new Map<Id, number>();
  readonly #lastSoundPost = new Map<Id, number>();
  readonly #errors: { instanceId: Id; eventId: Id; error: AudioError }[] = [];
  readonly #unsubscribe: () => void;
  readonly #maxVoices: number;
  #nextInstance = 0;
  #nextVoice = 0;
  #disposed = false;
  #rtpcDirty = false;
  #timer: (() => void) | undefined;
  #nextWakeSec: number | undefined;
  #disposal: Promise<Result<void>> | undefined;

  constructor(program: RuntimeProgram, backend: AudioBackend, scheduler: Scheduler, resources: EventResources, options: EventEngineOptions = {}) {
    this.#program = program; this.#backend = backend; this.#scheduler = scheduler; this.#resources = resources;
    this.#maxVoices = options.maxVoices ?? Math.min(32, backend.capabilities.maxVoices);
    if (!Number.isInteger(this.#maxVoices) || this.#maxVoices < 1 || this.#maxVoices > backend.capabilities.maxVoices) throw new PlanError('INVALID_ARGUMENT');
    if (program.mediaSpecs.length || (program.usesFilter && !backend.filterControl)) throw new PlanError('UNSUPPORTED_FEATURE');
    this.#options = { ...options };
    this.parameters = new ParameterStore(program.manifest.params);
    this.#selector = new SoundSelector(program.manifest.sounds, options.seed);
    this.#unsubscribe = backend.onEnded((id) => {
      if (!this.#physical.has(id) || this.#pendingEnds.has(id)) return;
      const cancel = scheduler.wakeAfter(0, () => { this.#pendingEnds.delete(id); this.#ended(id); });
      this.#pendingEnds.set(id, cancel);
    });
  }

  registerAsset(id: Id, meta: DecodedMeta): Result<void> {
    if (this.#disposed) return fail('DISPOSED');
    if (!Number.isSafeInteger(meta.frames) || meta.frames < 1 || !Number.isInteger(meta.sampleRateHz) || meta.sampleRateHz < 8000 || meta.pcmBytes !== meta.frames * meta.channels * 4) return fail('INVALID_ARGUMENT');
    this.#assets.set(id, { ...meta }); return good();
  }

  unregisterAsset(id: Id): Result<void> {
    for (const p of this.#physical.values()) if (p.slot.asset === id) return fail('INVALID_ARGUMENT');
    for (const i of this.#instances.values()) for (const s of i.slots) if (s.hold && s.asset === id) return fail('INVALID_ARGUMENT');
    this.#assets.delete(id); return good();
  }

  #now(): number { return this.#backend.clock.nowSec(); }
  #running(): boolean { return this.#backend.clock.state() === 'running'; }
  #locked(): boolean { return !this.#running() && !this.#backend.capabilities.features.includes('offline-render'); }

  #values(i: Instance, s: Slot): Eval {
    const { recipe } = s, a = this.#program.assets.get(recipe.assetId)!;
    let gain = recipe.gainDb + (a.trimDb ?? 0) + i.gainDb, pitch = recipe.pitchSemitones, filter: number | undefined;
    let gMs = 0, pMs = 0, fMs = 0;
    for (const b of recipe.bindings) {
      const n = this.parameters.curve(b.parameterId, i.scope), ms = this.parameters.definitions.get(b.parameterId)!.smoothingMs;
      if (b.target === 'gain') { gain += n; if (ms > gMs) gMs = ms; }
      else if (b.target === 'pitch') { pitch += n; if (ms > pMs) pMs = ms; }
      else { if (filter !== undefined) throw new PlanError('INVALID_ARGUMENT'); filter = n; if (ms > fMs) fMs = ms; }
    }
    for (const o of recipe.stateOffsets) {
      const p = this.parameters.definitions.get(o.parameterId);
      if (p && p.smoothingMs > gMs) gMs = p.smoothingMs;
      if (this.parameters.value(o.parameterId) === o.value) gain += o.gainDb;
    }
    const rate = Math.pow(2, pitch / 12);
    if (!inRange(gain, -2400, 720) || !inRange(rate, 1 / 16, 16) || (s.loop && recipe.bindings.some((b) => b.target === 'pitch'))) throw new PlanError('INVALID_ARGUMENT');
    const res: Eval = { gain, rate, gMs, pMs, fMs };
    if (filter !== undefined) res.filter = filter;
    return res;
  }

  #slot(node: number, recipe: VoiceRecipe, loop: boolean | undefined, fadeIn?: number): Slot {
    const asset = this.#resources.physicalId(recipe.assetId), a = this.#program.assets.get(recipe.assetId)!;
    if (asset === undefined || !this.#assets.has(asset)) throw new PlanError('ASSET_NOT_READY');
    const meta = this.#assets.get(asset)!, slot: Slot = { node, recipe, asset, gen: 0, off: 0, at: 0, rate: 1, ended: false };
    if (loop !== false && (a.loop || loop)) {
      const start = a.loop?.startFrame ?? 0, end = a.loop?.endFrame ?? a.frames;
      slot.loop = {
        startSec: Math.round(start * meta.sampleRateHz / a.sampleRateHz) / meta.sampleRateHz,
        endSec: Math.min(meta.frames / meta.sampleRateHz, Math.round(end * meta.sampleRateHz / a.sampleRateHz) / meta.sampleRateHz),
      };
      if (slot.loop.startSec >= slot.loop.endSec) throw new PlanError('INVALID_ARGUMENT');
    }
    if (fadeIn) slot.fadeIn = fadeIn;
    return slot;
  }

  postEvent(id: Id, options: StandardPostOptions & { ownerId?: Id } = {}): Result<StandardEventHandle> {
    if (this.#disposed || this.#backend.clock.state() === 'closed') return fail('DISPOSED');
    if (this.#locked()) return fail('AUDIO_LOCKED');
    const ev = this.#program.events.get(id); if (!ev) return fail('UNKNOWN_ID');
    const now = this.#now();
    if (options.emitterId !== undefined && !validId(options.emitterId)) return fail('INVALID_ARGUMENT');
    let same = 0;
    for (const cur of this.#instances.values()) if (cur.ev.id === id && cur.status !== 'Stopping' && cur.status !== 'Failed') same++;
    if (this.#nextInstance >= 0xffff_ffff || this.#instances.size >= 4096 || same >= ev.maxInstances || now - (this.#lastPost.get(id) ?? -Infinity) < ev.cooldownMs / 1000) return fail('VOICE_LIMIT');
    const allocated = this.#options.allocateInstance?.() ?? this.#nextInstance + 1;
    if (!Number.isInteger(allocated) || allocated <= this.#nextInstance || allocated > 0xffff_ffff) return fail('VOICE_LIMIT');
    this.#nextInstance = allocated;
    const scope: ParameterScope = { instanceId: allocated };
    const plan = this.#program.plans.get(id)!;
    const inst: Instance = { id: allocated, ev, status: 'Created', dag: [], slots: [], gainDb: 0, scope, plan };
    if (options.ownerId !== undefined) inst.owner = options.ownerId;
    if (options.emitterId !== undefined) { scope.emitterId = options.emitterId; inst.emitter = options.emitterId; }
    const tx = this.#selector.begin();
    try {
      for (const [kind, vals] of [['rtpc', options.rtpc], ['switch', options.switches]] as const) {
        for (const [key, val] of Object.entries(vals ?? {})) {
          const pid = Number(key);
          if (this.parameters.definitions.get(pid)?.type !== kind) throw new PlanError('INVALID_ARGUMENT');
          const r = this.parameters.set(pid, val, { instanceId: inst.id });
          if (!r.ok) throw new PlanError(r.error.code);
        }
      }
      inst.selection = tx;
      for (const [idx, a] of ev.actions.entries()) {
        const delayMs = a.op === 'delay' ? a.ms : a.delayMs ?? 0;
        const node: DagNode = { i: idx, act: a, delayMs, exec: false, done: false, slots: [] };
        if (node.act.op === 'play' && plan.eager.has(idx)) {
          node.voices = this.#selector.select(node.act.soundId, inst.scope, this.parameters, tx, ev.gainDb ?? 0, ev.pitchSemitones ?? 0, ev.bindings ?? []);
        }
        inst.dag.push(node);
      }
      for (const n of inst.dag) if (n.act.op === 'play' && n.voices) for (const r of n.voices) this.#values(inst, this.#slot(n.i, r, n.act.loop, n.act.fadeInMs));
      this.#instances.set(inst.id, inst); inst.status = 'Playing';
      const started = this.#dispatch(inst, plan.roots, now);
      if (!started.ok) { this.#failed(inst, started.error); return started; }
      this.#maybeFinish(inst);
      this.#selector.commit(tx); this.#lastPost.set(id, now); this.#schedule();
      return { ok: true, value: { id: inst.id, state: () => inst.status, stop: (ms = 20) => this.#stop(inst, ms), pause: () => this.#pause(inst), resume: () => this.#resume(inst), setRTPC: (pid, v) => this.setRTPC(pid, v, { instanceId: inst.id }), setSwitch: (pid, v) => this.setSwitch(pid, v, { instanceId: inst.id }), error: () => inst.err } };
    } catch (e) {
      this.parameters.clearInstance(inst.id);
      if (this.#instances.has(inst.id)) this.#failed(inst, { code: e instanceof PlanError ? e.code : 'INVALID_ARGUMENT' });
      return fail(e instanceof PlanError ? e.code : 'INVALID_ARGUMENT');
    } finally { delete inst.selection; }
  }

  #dispatch(i: Instance, roots: number[], now: number): Result<void> {
    const stack = [...roots].reverse();
    while (stack.length && i.status === 'Playing') {
      const n = i.dag[stack.pop()!]!;
      if (n.exec) continue;
      if (n.delayMs && n.at === undefined) { n.at = now + n.delayMs / 1000; continue; }
      const result = this.#execute(i, n, now);
      if (!result.ok) return result;
      n.done = n.act.op !== 'play' || !n.slots.length;
      // LIFO preserves author order and completes each start subtree before the end port.
      const push = (children: number[]) => {
        for (let index = children.length - 1; index >= 0; index--) stack.push(children[index]!);
      };
      if (n.done) push(i.plan.end[n.i]!);
      push(i.plan.start[n.i]!);
    }
    return good();
  }

  #execute(i: Instance, n: DagNode, now: number): Result<void> {
    n.exec = true; delete n.at; delete n.rem;
    const act = n.act;
    if (act.op === 'stopSelf') return this.#stop(i, act.fadeMs);
    if (act.op === 'setGain') {
      try {
        if (act.target === 'bus' && act.busId !== undefined) this.#backend.setBusGain(act.busId, act.gainDb, now, act.fadeMs);
        else {
          const prev = i.gainDb; i.gainDb = act.gainDb;
          const updates: [Id, number, Slot][] = [];
          try {
            for (const s of i.slots) if (s.voice !== undefined && !s.ended) updates.push([s.voice, this.#values(i, s).gain, s]);
          } catch (err) { i.gainDb = prev; throw err; }
          for (const [voice, gain, slot] of updates) { this.#backend.setVoiceGain(voice, gain, now, act.fadeMs); if (slot.last) slot.last.gain = gain; }
        }
      } catch { return fail('BACKEND_FAILED'); }
    } else if (act.op === 'setState') {
      const r = this.setState(act.parameterId, act.value); if (!r.ok) return r;
    } else if (act.op === 'setRTPC') {
      const def = this.parameters.definitions.get(act.parameterId);
      const sc: ParameterScope = def?.scope === 'global' ? {} : def?.scope === 'emitter' ? (i.emitter !== undefined ? { emitterId: i.emitter } : {}) : i.scope;
      const r = this.setRTPC(act.parameterId, act.value, sc); if (!r.ok) return r;
    } else if (act.op === 'play') {
      let voices = n.voices, tx: ReturnType<SoundSelector['begin']> | undefined;
      if (!voices) {
        tx = i.selection ?? this.#selector.begin();
        try { voices = this.#selector.select(act.soundId, i.scope, this.parameters, tx, i.ev.gainDb ?? 0, i.ev.pitchSemitones ?? 0, i.ev.bindings ?? []); }
        catch (e) { return fail(e instanceof PlanError ? e.code : 'INVALID_ARGUMENT'); }
      }
      let slots: Slot[];
      try { slots = voices.map((r) => this.#slot(n.i, r, act.loop, act.fadeInMs)); }
      catch (e) { return fail(e instanceof PlanError ? e.code : 'INVALID_ARGUMENT'); }
      n.slots.push(...slots); i.slots.push(...slots);
      const r = this.#startGroup(i, slots, false); if (!r.ok) return r;
      if (tx && !i.selection) this.#selector.commit(tx);
    }
    return good();
  }

  #startGroup(i: Instance, slots: Slot[], isResume = false): Result<void> {
    if (!slots.length) return good();
    if (this.#nextVoice + slots.length > 0xffff_ffff || this.#physical.size + slots.length > this.#backend.capabilities.maxVoices) return fail('VOICE_LIMIT');
    const now = this.#now(), leases: (() => void)[] = [];
    const seen = new Map<Id, number>();
    for (const s of slots) for (const c of s.recipe.constraints) {
      if (!isResume && c.cooldownMs && now - (this.#lastSoundPost.get(c.soundId) ?? -Infinity) < c.cooldownMs / 1000) return fail('VOICE_LIMIT');
      if (c.maxInstances === undefined) continue;
      let n = seen.get(c.soundId);
      if (n === undefined) {
        if (c.isLeaf) { n = 0; for (const p of this.#physical.values()) if (!p.stop && p.slot.recipe.soundId === c.soundId) n++; }
        else { const g = new Set<string>(); for (const p of this.#physical.values()) if (!p.stop && p.slot.recipe.constraints.some((pc) => pc.soundId === c.soundId)) g.add(`${p.inst.id}:${p.slot.node}`); n = g.size; }
      }
      if (n >= c.maxInstances) return fail('VOICE_LIMIT');
      seen.set(c.soundId, c.isLeaf ? n + 1 : n);
    }

    const specs: PlaySpec[] = [], values: Eval[] = [];
    try {
      for (const s of slots) {
        const v = this.#values(i, s), sp: PlaySpec = { assetId: s.asset, busId: s.recipe.busId ?? i.ev.busId, atSec: now, offsetSec: s.off, gainDb: v.gain, rate: v.rate };
        if (s.fadeIn) sp.fadeInMs = s.fadeIn;
        if (s.loop) sp.loop = s.loop;
        if (v.filter !== undefined) sp.filterHz = v.filter;
        if (i.emitter !== undefined && this.#backend.spatialControl) sp.emitterId = i.emitter;
        values.push(v); specs.push(sp);
      }
    } catch (e) { return fail(e instanceof PlanError ? e.code : 'INVALID_ARGUMENT'); }

    const liveCount = (inst: Instance) => { let n = 0; for (const s of inst.slots) if (s.voice !== undefined && !s.ended) n++; return n; };
    let active = 0;
    for (const cur of this.#instances.values()) if (cur.status === 'Playing') active += liveCount(cur);
    let rem = active + slots.length - this.#maxVoices;
    const victims: Instance[] = [];
    if (rem > 0) {
      const cands: Instance[] = [];
      for (const v of this.#instances.values()) if (v !== i && v.status === 'Playing' && v.ev.priority < i.ev.priority) cands.push(v);
      cands.sort((a, b) => a.ev.priority - b.ev.priority || a.id - b.id);
      for (const c of cands) { const n = liveCount(c); if (n) { victims.push(c); rem -= n; if (rem <= 0) break; } }
    }
    if (rem > 0) return fail('VOICE_LIMIT');

    let started = 0;
    const releaseFrom = (from: number) => { for (let n = from; n < leases.length; n++) leases[n]!(); };
    try {
      const pre = this.#backend.preflight?.(specs); if (pre && !pre.ok) return pre;
      for (const s of slots) { const l = this.#resources.retainVoice(s.asset); if (!l.ok) { releaseFrom(0); return l; } leases.push(l.value); }
      for (const v of victims) { const st = this.#stop(v, 20); if (!st.ok) { releaseFrom(0); return st; } }
      for (let idx = 0; idx < slots.length; idx++) {
        const s = slots[idx]!, voice = ++this.#nextVoice, v = values[idx]!;
        const r = this.#backend.start(voice, specs[idx]!);
        if (!r.ok) { releaseFrom(idx); return r; }
        s.gen++; s.voice = voice; s.at = now; s.rate = v.rate; s.ended = false;
        this.#physical.set(voice, { inst: i, slot: s, gen: s.gen, rel: leases[idx]!, stop: false });
        started = idx + 1;
        if (v.filter !== undefined) {
          const f = this.#backend.filterControl?.setFilter(voice, v.filter, now, 0);
          if (!f?.ok) { releaseFrom(idx + 1); return f ?? fail('UNSUPPORTED_FEATURE'); }
        }
        s.last = v.filter === undefined ? { gain: v.gain, rate: v.rate } : { gain: v.gain, rate: v.rate, filter: v.filter };
        s.hold?.(); delete s.hold; delete s.fadeIn;
      }
      if (!isResume) for (const s of slots) for (const c of s.recipe.constraints) this.#lastSoundPost.set(c.soundId, now);
      return good();
    } catch { releaseFrom(started); return fail('BACKEND_FAILED'); }
  }

  #advance(s: Slot, now: number): void {
    s.off += Math.max(0, now - s.at) * s.rate; s.at = now;
    if (s.loop && s.off >= s.loop.endSec) s.off = s.loop.startSec + (s.off - s.loop.endSec) % (s.loop.endSec - s.loop.startSec);
  }

  #pause(i: Instance): Result<void> {
    if (this.#disposed) return fail('DISPOSED');
    if (i.status === 'Paused') return good();
    if (i.status !== 'Playing') return fail('INSTANCE_ENDED');
    const now = this.#now(), holds: (() => void)[] = [], live = i.slots.filter((s) => !s.ended);
    for (const s of live) { const h = this.#resources.retainVoice(s.asset); if (!h.ok) { for (const r of holds) r(); return h; } holds.push(h.value); }
    let idx = 0;
    try {
      for (const s of live) {
        s.hold = holds[idx++]!; this.#advance(s, now);
        if (s.voice !== undefined) { const p = this.#physical.get(s.voice)!; this.#backend.stop(s.voice, now, 0); p.stop = true; p.stopEnd = now; }
        s.gen++; delete s.voice;
      }
      for (const n of i.dag) if (n.at !== undefined) { n.rem = Math.max(0, n.at - now); delete n.at; }
      i.status = 'Paused'; this.#schedule(); return good();
    } catch {
      for (; idx < holds.length; idx++) holds[idx]!();
      this.#failed(i, { code: 'BACKEND_FAILED' }); return fail('BACKEND_FAILED');
    }
  }

  #resume(i: Instance): Result<void> {
    if (this.#disposed) return fail('DISPOSED');
    if (i.status === 'Playing') return good();
    if (i.status !== 'Paused') return fail('INSTANCE_ENDED');
    if (this.#locked()) return fail('AUDIO_LOCKED');
    const slots = i.slots.filter((s) => !s.ended && s.off < this.#assets.get(s.asset)!.frames / this.#assets.get(s.asset)!.sampleRateHz);
    const res = this.#startGroup(i, slots, true);
    if (!res.ok) {
      try {
        for (const s of slots) if (s.voice !== undefined) {
          if (!s.hold) { const h = this.#resources.retainVoice(s.asset); if (!h.ok) { this.#failed(i, h.error); return h; } s.hold = h.value; }
          const p = this.#physical.get(s.voice)!; this.#backend.stop(s.voice, this.#now(), 0);
          p.stop = true; s.gen++; delete s.voice;
        }
      } catch { this.#failed(i, { code: 'BACKEND_FAILED' }); return fail('BACKEND_FAILED'); }
      return res;
    }
    const endedNodes = new Set<number>();
    for (const s of i.slots) if (!s.ended && !slots.includes(s)) { s.ended = true; s.hold?.(); delete s.hold; endedNodes.add(s.node); }
    const now = this.#now(); i.status = 'Playing';
    for (const n of i.dag) if (n.rem !== undefined) { n.at = now + n.rem; delete n.rem; }
    for (const idx of endedNodes) { const r = this.#completeNode(i, idx, now); if (!r.ok) { this.#failed(i, r.error); return r; } }
    this.#maybeFinish(i); this.#schedule(); return good();
  }

  #completeNode(i: Instance, idx: number, now: number): Result<void> {
    const node = i.dag[idx];
    if (i.status !== 'Playing' || !node || !node.exec || node.done || !node.slots.every((s) => s.ended)) return good();
    node.done = true;
    return this.#dispatch(i, i.plan.end[idx]!, now);
  }

  #stop(i: Instance, fadeMs: number): Result<void> {
    if (!inRange(fadeMs, 0, 60000)) return fail('INVALID_ARGUMENT');
    if (i.status === 'Ended' || i.status === 'Cancelled') return good();
    i.status = i.err ? 'Failed' : 'Stopping'; let failed = false;
    const now = this.#now(), end = now + fadeMs / 1000;
    for (const n of i.dag) { delete n.at; delete n.rem; }
    for (const s of i.slots) { s.ended = true; s.hold?.(); delete s.hold; }
    for (const [voice, p] of this.#physical) {
      if (p.inst !== i) continue;
      if (!p.stop || p.stopEnd === undefined || end < p.stopEnd) {
        try { this.#backend.stop(voice, now, fadeMs); p.stop = true; p.stopEnd = end; } catch { failed = true; }
      }
    }
    this.#maybeFinish(i); this.#schedule(); return failed ? fail('BACKEND_FAILED') : good();
  }

  #failed(i: Instance, error: AudioError): void {
    i.err = error; this.#errors.push({ instanceId: i.id, eventId: i.ev.id, error });
    if (this.#errors.length > 64) this.#errors.shift();
    this.#stop(i, 0);
  }

  #ended(id: Id): void {
    const p = this.#physical.get(id); if (!p) return;
    this.#physical.delete(id); p.rel();
    if (p.slot.gen === p.gen && p.slot.voice === id) { delete p.slot.voice; p.slot.ended = true; }
    const r = this.#completeNode(p.inst, p.slot.node, this.#now());
    if (!r.ok) this.#failed(p.inst, r.error);
    this.#maybeFinish(p.inst); this.#schedule();
  }

  #maybeFinish(i: Instance): void {
    if (i.status === 'Paused') return;
    for (const n of i.dag) if (n.at !== undefined) return;
    for (const s of i.slots) if (!s.ended) return;
    for (const p of this.#physical.values()) if (p.inst === i) return;
    if (!i.err) i.status = 'Ended';
    this.#instances.delete(i.id); this.parameters.clearInstance(i.id); i.dag = []; i.slots = [];
  }

  #schedule(): void {
    if (this.#disposed) { this.#timer?.(); this.#timer = undefined; this.#nextWakeSec = undefined; return; }
    let ms = Infinity, hasRtpc = false; const now = this.#now();
    for (const i of this.#instances.values()) if (i.status === 'Playing') {
      for (const n of i.dag) if (n.at !== undefined) ms = Math.min(ms, Math.max(1, (n.at - now) * 1000));
      if (this.#rtpcDirty && !hasRtpc) for (const s of i.slots) if (!s.ended && s.recipe.bindings.length) { hasRtpc = true; break; }
    }
    if (hasRtpc) ms = Math.min(ms, 1000 / 30);
    if (!Number.isFinite(ms)) { this.#timer?.(); this.#timer = undefined; this.#nextWakeSec = undefined; return; }
    if (!this.#running()) ms = Math.max(50, ms);
    const wake = now + ms / 1000;
    if (this.#timer && this.#nextWakeSec !== undefined && this.#nextWakeSec <= wake + 1e-6) return;
    this.#timer?.(); this.#nextWakeSec = wake;
    this.#timer = this.#scheduler.wakeAfter(ms, () => { this.#timer = undefined; this.#nextWakeSec = undefined; this.#pump(); });
  }

  #pump(): void {
    if (this.#disposed) return;
    if (this.#running()) {
      const now = this.#now(), applyRtpc = this.#rtpcDirty; this.#rtpcDirty = false;
      for (const i of [...this.#instances.values()]) if (i.status === 'Playing') {
        for (const n of i.dag) if (i.status === 'Playing' && n.at !== undefined && now + 1e-9 >= n.at) {
          try { const r = this.#dispatch(i, [n.i], now); if (!r.ok) this.#failed(i, r.error); } catch { this.#failed(i, { code: 'BACKEND_FAILED' }); }
        }
        if (i.status === 'Playing' && applyRtpc) { const r = this.#refresh(i); if (!r.ok) this.#failed(i, r.error); }
        if (i.status === 'Playing') this.#maybeFinish(i);
      }
    }
    this.#schedule();
  }

  #refresh(i: Instance): Result<void> {
    try {
      for (const s of i.slots) {
        if (s.voice === undefined || s.ended || (!s.recipe.bindings.length && !s.recipe.stateOffsets.length)) continue;
        const v = this.#values(i, s), last = s.last;
        const gc = v.gain !== last?.gain, rc = v.rate !== last?.rate, fc = v.filter !== undefined && v.filter !== last?.filter;
        if (!gc && !rc && !fc) continue;
        const now = this.#now();
        if (gc) this.#backend.setVoiceGain(s.voice, v.gain, now, v.gMs);
        if (rc) {
          this.#advance(s, now);
          this.#backend.setRate(s.voice, v.rate, now, v.pMs || undefined);
          s.rate = v.rate;
        }
        if (fc) { const r = this.#backend.filterControl?.setFilter(s.voice, v.filter!, now, v.fMs); if (!r?.ok) return r ?? fail('UNSUPPORTED_FEATURE'); }
        s.last = v.filter === undefined ? { gain: v.gain, rate: v.rate } : { gain: v.gain, rate: v.rate, filter: v.filter };
      }
      return good();
    } catch (e) { return fail(e instanceof PlanError ? e.code : 'BACKEND_FAILED'); }
  }

  #parameter(id: Id, val: number | string, type: 'state' | 'switch' | 'rtpc', scope: ParameterScope): Result<void> {
    if (this.#disposed) return fail('DISPOSED');
    const def = this.parameters.definitions.get(id); if (!def) return fail('UNKNOWN_ID');
    if (def.type !== type) return fail('INVALID_ARGUMENT');
    if (scope.instanceId !== undefined && !this.#instances.has(scope.instanceId) && !this.#options.hasExternalInstance?.(scope.instanceId)) return fail('INSTANCE_ENDED');
    const r = this.parameters.set(id, val, scope); if (!r.ok) return r;
    try {
      for (const i of this.#instances.values()) for (const s of i.slots) if (!s.ended) this.#values(i, s);
      const checked = this.#options.validateExternalParameters?.();
      if (checked && !checked.ok) { r.value(); return checked; }
    } catch { r.value(); return fail('INVALID_ARGUMENT'); }
    if (type === 'state' && this.#running()) {
      for (const i of this.#instances.values()) if (i.status === 'Playing') { const c = this.#refresh(i); if (!c.ok) this.#failed(i, c.error); }
    } else if (type === 'rtpc') this.#rtpcDirty = true;
    this.#schedule(); return good();
  }

  setRTPC(id: Id, value: number, scope: ParameterScope = {}): Result<void> { return this.#parameter(id, value, 'rtpc', scope); }
  setSwitch(id: Id, value: string, scope: ParameterScope = {}): Result<void> { return this.#parameter(id, value, 'switch', scope); }
  setState(id: Id, value: string): Result<void> { return this.#parameter(id, value, 'state', {}); }
  resetSequence(sound?: Id, emitter?: Id): Result<void> { if (this.#disposed) return fail('DISPOSED'); if (sound !== undefined && !this.#program.sounds.has(sound)) return fail('UNKNOWN_ID'); this.#selector.reset(sound, emitter); return good(); }
  stopEmitter(id: Id): void { for (const i of this.#instances.values()) if (i.emitter === id) this.#stop(i, 0); this.parameters.clearEmitter(id); this.#selector.reset(undefined, id, true); }
  stopOwner(id: Id, fadeMs = 0): void { for (const i of this.#instances.values()) if (i.owner === id) this.#stop(i, fadeMs); }
  ownerInstances(id: Id): number { let n = 0; for (const i of this.#instances.values()) if (i.owner === id) n++; return n; }

  inspect() {
    let logicalVoices = 0, paused = 0;
    for (const i of this.#instances.values()) { if (i.status === 'Paused') paused++; for (const s of i.slots) if (!s.ended) logicalVoices++; }
    return { instances: this.#instances.size, physicalVoices: this.#physical.size, logicalVoices, paused, pendingNotifications: this.#pendingEnds.size, timer: this.#timer ? 1 : 0, errors: [...this.#errors], selection: this.#selector.inspect(), parameters: this.parameters.inspect() };
  }

  dispose(): Promise<Result<void>> {
    if (this.#disposal) return this.#disposal;
    this.#disposed = true; this.#timer?.(); this.#timer = undefined; this.#nextWakeSec = undefined;
    for (const i of this.#instances.values()) this.#stop(i, 0);
    this.#disposal = (async () => {
      try {
        if (this.#options.ownsBackend !== false) await this.#backend.dispose();
        for (const id of [...this.#physical.keys()]) this.#ended(id);
        for (const cancel of this.#pendingEnds.values()) cancel(); this.#pendingEnds.clear();
        this.#unsubscribe(); this.#assets.clear(); this.parameters.clear(); this.#selector.reset(undefined, undefined, true);
        return this.#physical.size ? fail('BACKEND_FAILED') : good();
      } catch { return fail('BACKEND_FAILED'); }
    })();
    return this.#disposal;
  }
}
