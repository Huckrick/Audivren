import { planActions } from './action-graph.js';
import type { Id, RuntimeManifest, RuntimeBank } from '@audivren/contracts';
import type { BankPlan } from './banks.js';
import type { ResourceSpec } from './resources.js';
import { PlanError } from './m0-plan.js';
import { inRange as num, validId as id } from './result.js';
export type RuntimeAsset = RuntimeManifest['assets'][number];
export type RuntimeEvent = RuntimeManifest['events'][number];
export type RuntimeSound = RuntimeManifest['sounds'][number];
export interface RuntimeProgram {
  plans: Map<Id, ReturnType<typeof planActions>>;
  manifest: RuntimeManifest; assets: Map<Id, RuntimeAsset>; sounds: Map<Id, RuntimeSound>; events: Map<Id, RuntimeEvent>;
  buses: RuntimeManifest['buses'][number][]; bankPlan: BankPlan;
  bufferSpecs: ResourceSpec[]; mediaSpecs: ResourceSpec[]; usesFilter: boolean;
}
function reject(code: ConstructorParameters<typeof PlanError>[0] = 'INVALID_ARGUMENT'): never { throw new PlanError(code); }
const sint = Number.isSafeInteger;
const intRange = (n: number, min: number, max: number) => Number.isInteger(n) && num(n, min, max);
const db = (n: number) => num(n, -120, 24);
const semi = (n: number) => num(n, -48, 48);
const ms60 = (n: number) => num(n, 0, 60000);
const msHr = (n: number) => num(n, 0, 3600000);
const bool = (v: unknown): v is boolean => typeof v === 'boolean';
const uniq = (a: unknown[]) => new Set(a).size === a.length;
const pair = (r: { min: number; max: number } | undefined, lo: number, hi: number, strict = false) => !!r && num(r.min, lo, hi) && num(r.max, r.min, hi) && (!strict || r.min < r.max);
const arr = (a: unknown): a is unknown[] => Array.isArray(a) && a.length <= 10000;
const str = (v: unknown, max = 256): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;
const path = (p: unknown) => str(p, 1024) && !/[\\%:?#]|\p{Cc}/u.test(p) && !p.startsWith('/') && p.split('/').every((s) => s && s !== '.' && s !== '..');
function supports(range: string): boolean {
  if (typeof range !== 'string' || range.length > 128) return false;
  const clauses = range.trim().split(/\s+/);
  return clauses.length > 0 && clauses.length <= 8 && clauses.every((p) => {
    const m = /^(>=|<=|>|<|=)?(\d+)\.(\d+)\.(\d+)$/.exec(p); if (!m) return false;
    const t = +m[2]! * 1e8 + +m[3]! * 1e4 + +m[4]!, c = 1e4;
    return m[1] === '>=' ? c >= t : m[1] === '<=' ? c <= t : m[1] === '>' ? c > t : m[1] === '<' ? c < t : c === t;
  });
}
/** Bounded wire validation before creating host nodes. Compiler does the full authoring check. */
export function validateRuntimeProgram(input: RuntimeManifest, bankInput: RuntimeBank[], allowMedia = false): RuntimeProgram {
  let m: RuntimeManifest, banks: RuntimeBank[];
  try {
    const wire = JSON.stringify({ manifest: input, banks: bankInput }, (_k, v: unknown) => {
      if (typeof v === 'number' && !Number.isFinite(v)) reject();
      return v;
    });
    if (wire.length > 4 * 1024 * 1024) reject('BUDGET_EXCEEDED');
    ({ manifest: m, banks } = JSON.parse(wire) as { manifest: RuntimeManifest; banks: RuntimeBank[] });
  } catch (e) { if (e instanceof PlanError) throw e; reject(); }
  if (!m || m.schemaVersion !== 1 || !supports(m.runtimeRange) || !str(m.buildId, 128) || !/^[A-Za-z0-9._-]+$/.test(m.buildId) || !sint(m.idMapVersion) || m.idMapVersion < 1) reject('INCOMPATIBLE_BUILD');
  for (const field of ['assets', 'sounds', 'events', 'params', 'buses', 'banks', 'requiredFeatures', 'mediaVariants'] as const) if (!arr(m[field])) reject();
  const features = new Set(('buffer events bus loop asset-trim random sequence layer state switch rtpc filter spatial' + (allowMedia ? ' media' : '')).split(' '));
  if (m.requiredFeatures.some((f) => !features.has(f))) reject('UNSUPPORTED_FEATURE');
  if (!arr(banks) || banks.length !== m.banks.length) reject('INCOMPATIBLE_BUILD');
  const ids = new Set<Id>(), add = (v: Id) => { if (!id(v) || ids.has(v)) reject(); ids.add(v); };
  const assets = new Map<Id, RuntimeAsset>(), sounds = new Map<Id, RuntimeSound>(), events = new Map<Id, RuntimeEvent>();
  const bufferSpecs: ResourceSpec[] = [], mediaSpecs: ResourceSpec[] = [], resident = new Set<Id>();
  for (const a of m.assets) {
    if (!a) reject(); add(a.id);
    if (!sint(a.frames) || a.frames <= 0 || !intRange(a.sampleRateHz, 8000, 96000) || (a.channels !== 1 && a.channels !== 2) || !/^[a-f0-9]{64}$/.test(a.targetHash) || !db(a.trimDb ?? 0) || (a.spatial !== undefined && !bool(a.spatial))) reject();
    const media = a.playbackMode === 'media';
    if ((!media && a.playbackMode !== 'buffer') || !['resident', 'on-demand', 'media'].includes(a.loadPolicy) || media !== (a.loadPolicy === 'media')) reject();
    if (media && (!allowMedia || a.spatial)) reject('UNSUPPORTED_FEATURE');
    if (a.frames / a.sampleRateHz > (media ? 3600 : 30)) reject('BUDGET_EXCEEDED');
    if (!arr(a.variants) || a.variants.length !== 1) reject('UNSUPPORTED_FEATURE'); const v = a.variants[0]!;
    if (!v || !path(v.url) || !['pcm', 'opus'].includes(v.codec) || v.mime !== (v.codec === 'pcm' ? 'audio/wav' : 'audio/ogg; codecs=opus') || !sint(v.bytes) || v.bytes <= 0 || v.bytes > 26214400) reject();
    if (a.loop && (media || v.codec !== 'pcm' || !sint(a.loop.startFrame) || !sint(a.loop.endFrame) || a.loop.startFrame < 0 || a.loop.endFrame <= a.loop.startFrame || a.loop.endFrame > a.frames)) reject();
    (media ? mediaSpecs : bufferSpecs).push({ id: a.id, targetHash: a.targetHash, frames: a.frames, sampleRateHz: a.sampleRateHz, channels: a.channels, url: v.url, mime: v.mime, codec: v.codec, bytes: v.bytes });
    if (a.loadPolicy === 'resident') resident.add(a.id); assets.set(a.id, a);
  }
  const params = new Map(m.params.map((p) => [p.id, p])), parameterNames = new Set<string>();
  for (const p of m.params) {
    if (!p) reject(); add(p.id); if (!str(p.name) || parameterNames.has(p.name) || !['global', 'emitter', 'instance'].includes(p.scope) || !ms60(p.smoothingMs)) reject(); parameterNames.add(p.name);
    if (p.type === 'rtpc') {
      if (!pair(p.range, -1e9, 1e9, true) || !num(p.default, p.range.min, p.range.max) || !arr(p.curve) || p.curve.length < 2) reject();
      let prev = -Infinity; for (const pt of p.curve) { if (!pt || !num(pt.input, p.range.min, p.range.max) || pt.input <= prev || !num(pt.output, -1e9, 1e9)) reject(); prev = pt.input; }
    } else if (!['state', 'switch'].includes(p.type) || !arr(p.values) || !p.values.length || p.values.some((v) => !str(v)) || !uniq(p.values) || !p.values.includes(p.default) || (p.type === 'state' && p.scope !== 'global')) reject();
  }
  let usesFilter = false;
  const checkBindings = (items: RuntimeEvent['bindings']) => {
    if (items === undefined) return; if (!arr(items) || items.length > 32) reject();
    for (const b of items) {
      if (!b || !['gain', 'pitch', 'filter'].includes(b.target)) reject();
      const p = params.get(b.parameterId); if (p?.type !== 'rtpc') reject('UNKNOWN_ID');
      const [lo, hi] = b.target === 'gain' ? [-120, 24] : b.target === 'pitch' ? [-48, 48] : [20, 24000];
      if (p.curve.some((c) => !num(c.output, lo!, hi!))) reject();
      if (b.target === 'filter') usesFilter = true;
    }
  };
  for (const s of m.sounds) {
    if (!s) reject(); add(s.id); if (!db(s.gainDb) || !semi(s.pitchSemitones)) reject();
    if (s.maxInstances !== undefined && !intRange(s.maxInstances, 1, 1024)) reject();
    if (s.cooldownMs !== undefined && !msHr(s.cooldownMs)) reject();
    if (s.stateOffsets !== undefined) {
      if (!arr(s.stateOffsets) || s.stateOffsets.length > 32) reject();
      const seen = new Set<string>();
      for (const o of s.stateOffsets) {
        const p = params.get(o?.parameterId), k = o ? `${o.parameterId}:${o.value}` : '';
        if (!o || p?.type !== 'state' || !p.values.includes(o.value) || !db(o.gainDb) || seen.has(k)) reject();
        seen.add(k);
      }
    }
    checkBindings(s.bindings); sounds.set(s.id, s);
    if (s.type === 'single') { if (!assets.has(s.assetId)) reject('UNKNOWN_ID'); }
    else if (s.type === 'switch') { const p = params.get(s.parameterId); if (!p || p.type === 'rtpc' || !arr(s.branches) || s.branches.length !== p.values.length || !uniq(s.branches.map((b) => b.value)) || s.branches.some((b) => !b || !p.values.includes(b.value))) reject(); }
    else {
      if (!['random', 'sequence', 'layer'].includes(s.type) || !arr(s.children) || !s.children.length) reject();
      if (s.type === 'random' && (!arr(s.weights) || s.weights.length !== s.children.length || s.weights.some((w) => !num(w, 0, 1e9)) || !s.weights.some((w) => w > 0) || !bool(s.noRepeat) || !pair(s.randomGainDb, -120, 24) || !pair(s.randomPitchSemitones, -48, 48))) reject();
    }
  }
  const childrenOf = (s: RuntimeSound) => s.type === 'single' ? [] : s.type === 'switch' ? s.branches.map((b) => b.soundId) : s.children;
  const walkDag = <T>(keys: Iterable<Id>, max: number, onVisit: (id: Id, recurse: (child: Id) => T) => T) => {
    const done = new Map<Id, T>(), stack = new Set<Id>();
    const go = (k: Id): T => {
      if (stack.has(k) || stack.size >= max) reject();
      if (done.has(k)) return done.get(k)!;
      stack.add(k); const v = onVisit(k, go); stack.delete(k); done.set(k, v); return v;
    };
    for (const k of keys) go(k);
    return done;
  };
  const closures = walkDag<{ assets: Set<Id>; depth: number }>(sounds.keys(), 16, (sid, go) => {
    const s = sounds.get(sid); if (!s) reject('UNKNOWN_ID');
    const res = { assets: new Set<Id>(), depth: 1 };
    if (s.type === 'single') res.assets.add(s.assetId);
    else for (const child of childrenOf(s)) { const c = go(child); for (const a of c.assets) res.assets.add(a); res.depth = Math.max(res.depth, c.depth + 1); }
    if (res.depth > 16) reject(); return res;
  });
  const busMap = new Map(m.buses.map((b) => [b.id, b])), buses: RuntimeProgram['buses'] = [], busNames = new Set<string>();
  for (const b of m.buses) { if (!b) reject(); add(b.id); if (!str(b.name) || busNames.has(b.name) || !db(b.gainDb) || !bool(b.mute)) reject(); busNames.add(b.name); }
  if (m.buses.filter((b) => b.parentId === null).length !== 1) reject();
  walkDag(busMap.keys(), 256, (bid, go) => { const b = busMap.get(bid); if (!b) reject('UNKNOWN_ID'); if (b.parentId !== null) go(b.parentId); buses.push(b); });
  for (const s of sounds.values()) if (s.busId !== undefined && !busMap.has(s.busId)) reject('UNKNOWN_ID');
  const eventAssets: BankPlan['events'] = [], eventAssetSets = new Map<Id, Set<Id>>(), eventNames = new Set<string>(), checkedPaths = new Set<string>();
  const bindStats = (list?: RuntimeEvent['bindings']) => {
    let f = 0, p = false;
    for (const b of list ?? []) { if (b.target === 'filter') f++; if (b.target === 'pitch') p = true; }
    return [f, p] as const;
  };
  const checkPath = (sid: Id, filters: number, pitch: boolean, loop: boolean | undefined) => {
    const key = `${sid}:${filters}:${pitch}:${loop}`; if (checkedPaths.has(key)) return; checkedPaths.add(key);
    const s = sounds.get(sid)!, [sf, sp] = bindStats(s.bindings), nf = filters + sf, np = pitch || sp;
    if (nf > 1) reject();
    if (s.type === 'single') { const a = assets.get(s.assetId)!; if (np && (loop ?? !!a.loop)) reject('UNSUPPORTED_FEATURE'); if (a.playbackMode === 'media' && (np || nf || s.pitchSemitones !== 0)) reject('UNSUPPORTED_FEATURE'); }
    else for (const child of childrenOf(s)) checkPath(child, nf, np, loop);
  };
  const plans = new Map<Id, ReturnType<typeof planActions>>();
  for (const e of m.events) {
    if (!e) reject(); add(e.id); if (!str(e.uniqueName) || eventNames.has(e.uniqueName) || !busMap.has(e.busId) || !intRange(e.priority, 0, 100) || !intRange(e.maxInstances, 1, 10000) || !msHr(e.cooldownMs) || !db(e.gainDb ?? 0) || !semi(e.pitchSemitones ?? 0) || !arr(e.actions) || !e.actions.length) reject();
    eventNames.add(e.uniqueName); checkBindings(e.bindings); const all = new Set<Id>();
    for (let idx = 0; idx < e.actions.length; idx++) {
      const a = e.actions[idx]!; if (!a) reject();
      if (a.delayMs !== undefined && (typeof a.delayMs !== 'number' || !msHr(a.delayMs))) reject();
      if (a.op !== 'delay') {
        if (a.unwired !== undefined && !bool(a.unwired)) reject();
        if (a.after !== undefined) {
          const tr = a.after;
          if (a.unwired || !tr || !intRange(tr.index, 0, e.actions.length - 1) || tr.index === idx || (tr.on !== 'start' && tr.on !== 'end') || e.actions[tr.index]?.op === 'stopSelf') reject();
        }
      }
      if (a.op === 'play') {
        const c = closures.get(a.soundId); if (!c) reject('UNKNOWN_ID');
        if ((a.loop !== undefined && !bool(a.loop)) || (a.fadeInMs !== undefined && !ms60(a.fadeInMs))) reject();
        checkPath(a.soundId, ...bindStats(e.bindings), a.loop);
        for (const aid of c.assets) all.add(aid);
      } else if (a.op === 'delay') { if (!msHr(a.ms)) reject(); }
      else if (a.op === 'stopSelf') { if (!ms60(a.fadeMs)) reject(); }
      else if (a.op === 'setGain') {
        if (!['bus', 'instance'].includes(a.target) || !db(a.gainDb) || !ms60(a.fadeMs)) reject();
        if (a.target === 'bus' && (a.busId === undefined || !busMap.has(a.busId))) reject('UNKNOWN_ID');
      } else if (a.op === 'setState') {
        const p = params.get(a.parameterId); if (p?.type !== 'state' || !p.values.includes(a.value)) reject();
      } else if (a.op === 'setRTPC') {
        const p = params.get(a.parameterId); if (p?.type !== 'rtpc' || !num(a.value, p.range.min, p.range.max)) reject();
      } else reject();
    }
    try { plans.set(e.id, planActions(e.actions)); } catch { reject(); }
    for (const a of all) if (assets.get(a)!.playbackMode === 'media' && (e.actions.length !== 1 || e.actions[0]?.op !== 'play' || (e.actions[0].delayMs ?? 0) > 0 || sounds.get(e.actions[0].soundId)?.type !== 'single' || (e.pitchSemitones ?? 0) !== 0)) reject('UNSUPPORTED_FEATURE');
    eventAssets.push({ id: e.id, assets: [...all] }); eventAssetSets.set(e.id, all); events.set(e.id, e);
  }
  const bankIds = new Set<Id>(); for (const b of m.banks) { if (!b) reject(); add(b.id); if (b.buildId !== m.buildId || !path(b.url)) reject('INCOMPATIBLE_BUILD'); bankIds.add(b.id); }
  const bankMap = new Map<Id, RuntimeBank>();
  for (const b of banks) {
    if (!b || b.schemaVersion !== 1 || b.buildId !== m.buildId || !bankIds.has(b.id) || bankMap.has(b.id)) reject('INCOMPATIBLE_BUILD');
    for (const a of [b.assets, b.events, b.dependencies]) if (!arr(a) || !uniq(a)) reject();
    const bankAssets = new Set(b.assets);
    if (!sint(b.budgetBytes) || b.budgetBytes <= 0 || b.unloadPolicy !== 'stop' || b.assets.some((x) => !assets.has(x)) || b.dependencies.some((x) => !bankIds.has(x)) || b.events.some((x) => { const req = eventAssetSets.get(x); if (!req) return true; for (const a of req) if (!bankAssets.has(a)) return true; return false; })) reject();
    bankMap.set(b.id, b);
  }
  walkDag(bankMap.keys(), 256, (bid, go) => { const b = bankMap.get(bid); if (!b) reject(); for (const d of b.dependencies) go(d); });
  return { plans, manifest: m, assets, sounds, events, buses, bufferSpecs, mediaSpecs, usesFilter, bankPlan: { assets: [...bufferSpecs, ...mediaSpecs], resident, events: eventAssets, banks } };
}
