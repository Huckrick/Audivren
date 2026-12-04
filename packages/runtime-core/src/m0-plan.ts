import type { BufferEvent, ErrorCode, Id, RuntimeBank, RuntimeManifest } from '@audivren/contracts';
import type { ResourceSpec } from './resources.js';
export class PlanError extends Error { constructor(readonly code: ErrorCode) { super(code); } }
function reject(code: ErrorCode = 'INVALID_ARGUMENT'): never { throw new PlanError(code); }
const validId = (id: number) => Number.isInteger(id) && id > 0 && id <= 0xffff_ffff;
const path = (p: string) => typeof p === 'string' && p.length > 0 && p.length < 1024 && !/[\\%:?#]|\p{Cc}/u.test(p) && !p.startsWith('/') && !p.split('/').some((x) => !x || x === '.' || x === '..');
export interface M0Plan { buildId: string; assets: ResourceSpec[]; resident: Set<Id>; events: BufferEvent[]; banks: RuntimeBank[]; busGains: { id: Id; gainDb: number; mute: boolean }[] }
/** Validate only a deliberately narrow existing IR subset; unsupported semantics are rejected. */
export function validateM0Plan(manifest: RuntimeManifest, banks: RuntimeBank[]): M0Plan {
  if (manifest.schemaVersion !== 1 || !Number.isSafeInteger(manifest.idMapVersion) || manifest.idMapVersion < 1 || manifest.runtimeRange !== '>=0.1.0 <0.2.0' || !/^[A-Za-z0-9._-]{1,128}$/.test(manifest.buildId)) reject('INCOMPATIBLE_BUILD');
  for (const key of ['assets', 'sounds', 'events', 'params', 'buses', 'banks', 'requiredFeatures'] as const) if (!Array.isArray(manifest[key]) || manifest[key].length > 10000) reject();
  if (!Array.isArray(banks) || banks.length > 10000 || manifest.params.length || manifest.requiredFeatures.some((f) => !['buffer', 'events', 'bus', 'loop', 'spatial'].includes(f))) reject('UNSUPPORTED_FEATURE');
  const ids = new Set<Id>(); const add = (id: Id) => { if (!validId(id) || ids.has(id)) reject(); ids.add(id); };
  if (manifest.buses.length !== 4) reject('UNSUPPORTED_FEATURE');
  for (const b of manifest.buses) { add(b.id); if (![1, 2, 3, 4].includes(b.id) || b.parentId !== (b.id === 1 ? null : 1) || !Number.isFinite(b.gainDb) || b.gainDb < -120 || b.gainDb > 24 || typeof b.mute !== 'boolean') reject(); }
  const resident = new Set<Id>(); const assetMap = new Map(manifest.assets.map((a) => [a.id, a])); const assets: ResourceSpec[] = [];
  for (const a of manifest.assets) {
    add(a.id); if (a.playbackMode !== 'buffer' || !['resident', 'on-demand'].includes(a.loadPolicy) || !Array.isArray(a.variants) || a.variants.length !== 1) reject('UNSUPPORTED_FEATURE');
    const v = a.variants[0]!; if (!path(v.url) || !['audio/wav', 'audio/ogg; codecs=opus'].includes(v.mime) || !['pcm', 'opus'].includes(v.codec) || !/^[0-9a-f]{64}$/.test(a.targetHash) || !Number.isSafeInteger(v.bytes) || v.bytes <= 0 || !Number.isSafeInteger(a.frames) || a.frames <= 0 || !Number.isSafeInteger(a.sampleRateHz) || a.sampleRateHz < 8000 || a.sampleRateHz > 96000 || ![1, 2].includes(a.channels) || a.frames / a.sampleRateHz > 30) reject();
    if (a.loop && (!Number.isSafeInteger(a.loop.startFrame) || !Number.isSafeInteger(a.loop.endFrame) || a.loop.startFrame < 0 || a.loop.endFrame <= a.loop.startFrame || a.loop.endFrame > a.frames || v.codec !== 'pcm')) reject();
    assets.push({ id: a.id, targetHash: a.targetHash, url: v.url, mime: v.mime, codec: v.codec, bytes: v.bytes, frames: a.frames, channels: a.channels, sampleRateHz: a.sampleRateHz }); if (a.loadPolicy === 'resident') resident.add(a.id);
  }
  const sounds = new Map<Id, { assetId: Id; gainDb: number; rate: number }>();
  for (const s of manifest.sounds) { add(s.id); if (s.type !== 'single') reject('UNSUPPORTED_FEATURE'); if (!assetMap.has(s.assetId) || !Number.isFinite(s.gainDb) || !Number.isFinite(s.pitchSemitones)) reject(); const rate = Math.pow(2, s.pitchSemitones / 12); if (rate <= 0 || rate > 16) reject(); sounds.set(s.id, { assetId: s.assetId, gainDb: s.gainDb, rate }); }
  const names = new Set<string>(); const events: BufferEvent[] = [];
  for (const e of manifest.events) {
    add(e.id); if (typeof e.uniqueName !== 'string' || !e.uniqueName || names.has(e.uniqueName)) reject(); names.add(e.uniqueName);
    if (!Array.isArray(e.actions) || e.actions.length !== 1 || e.actions[0]?.op !== 'play') reject('UNSUPPORTED_FEATURE');
    const sound = sounds.get(e.actions[0].soundId); if (!sound) reject('UNKNOWN_ID'); const a = assetMap.get(sound.assetId)!;
    if (![1, 2, 3, 4].includes(e.busId) || !Number.isInteger(e.priority) || e.priority < 0 || e.priority > 100 || !Number.isInteger(e.maxInstances) || e.maxInstances < 1 || !Number.isFinite(e.cooldownMs) || e.cooldownMs < 0 || sound.gainDb < -120 || sound.gainDb > 24) reject();
    events.push({ id: e.id, assetId: sound.assetId, gainDb: sound.gainDb, rate: sound.rate, busId: e.busId, priority: e.priority, maxInstances: e.maxInstances, cooldownMs: e.cooldownMs, ...(a.loop ? { loop: { startSec: a.loop.startFrame / a.sampleRateHz, endSec: a.loop.endFrame / a.sampleRateHz } } : {}) });
  }
  const eventMap = new Map(events.map((e) => [e.id, e])); const bankMap = new Map<Id, RuntimeBank>();
  for (const index of manifest.banks) { add(index.id); if (index.buildId !== manifest.buildId || !path(index.url)) reject('INCOMPATIBLE_BUILD'); }
  if (banks.length !== manifest.banks.length) reject();
  for (const b of banks) {
    if (b.schemaVersion !== 1 || b.buildId !== manifest.buildId || !manifest.banks.some((i) => i.id === b.id) || bankMap.has(b.id)) reject('INCOMPATIBLE_BUILD');
    if (!Array.isArray(b.assets) || !Array.isArray(b.events) || !Array.isArray(b.dependencies) || [b.assets, b.events, b.dependencies].some((a) => a.length > 10000 || a.length !== new Set(a).size) || !Number.isSafeInteger(b.budgetBytes) || b.budgetBytes <= 0 || b.unloadPolicy !== 'stop') reject();
    if (b.assets.some((id) => !assetMap.has(id)) || b.events.some((id) => !eventMap.has(id) || !b.assets.includes(eventMap.get(id)!.assetId))) reject('UNKNOWN_ID');
    bankMap.set(b.id, { ...b, assets: [...b.assets], events: [...b.events], dependencies: [...b.dependencies] });
  }
  const visited = new Set<Id>();
  function visit(id: Id, path: Set<Id>): void { if (path.has(id) || path.size >= 256) reject(); if (visited.has(id)) return; const bank = bankMap.get(id); if (!bank) reject('UNKNOWN_ID'); path.add(id); for (const d of bank.dependencies) visit(d, path); path.delete(id); visited.add(id); }
  for (const id of bankMap.keys()) visit(id, new Set());
  return { buildId: manifest.buildId, assets, resident, events, banks: [...bankMap.values()], busGains: manifest.buses.map(({ id, gainDb, mute }) => ({ id, gainDb, mute })) };
}
