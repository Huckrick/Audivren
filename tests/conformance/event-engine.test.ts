import { expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { EventEngine, validateRuntimeProgram, XorShift32 } from '@audivren/runtime-core';
import type { Id, PlaySpec, Result, RuntimeManifest } from '@audivren/contracts';
import { m0Fixture } from '../support/m0-plan.js';
import { MockBackend } from '../support/mock-backend.js';
import { VirtualClock, ManualScheduler } from '../support/virtual-time.js';
const unwrap = <T>(r: Result<T>): T => { if (!r.ok) throw new Error(r.error.code); return r.value; };
function fixture() {
  const f = m0Fixture(); for (const a of f.manifest.assets) a.frames = 480000;
  f.manifest.params = [
    { id: 501, name: 'Mood', type: 'state', scope: 'global', default: 'calm', values: ['calm', 'busy'], smoothingMs: 0 },
    { id: 502, name: 'Surface', type: 'switch', scope: 'emitter', default: 'stone', values: ['stone', 'wood'], smoothingMs: 0 },
    { id: 503, name: 'Amount', type: 'rtpc', scope: 'global', default: 0, range: { min: 0, max: 100 }, unit: '%', curve: [{ input: 0, output: 0 }, { input: 100, output: -12 }], smoothingMs: 20 },
    { id: 504, name: 'Pitch', type: 'rtpc', scope: 'global', default: 0, range: { min: 0, max: 1 }, unit: 'ratio', curve: [{ input: 0, output: 0 }, { input: 1, output: 12 }], smoothingMs: 0 },
  ];
  f.manifest.sounds.push(
    { id: 205, type: 'random', gainDb: 0, pitchSemitones: 0, children: [201, 202, 203], weights: [1, 3, 2], noRepeat: true, randomGainDb: { min: -3, max: 3 }, randomPitchSemitones: { min: -1, max: 1 } },
    { id: 206, type: 'sequence', gainDb: 0, pitchSemitones: 0, children: [201, 202, 203] },
    { id: 207, type: 'layer', gainDb: 0, pitchSemitones: 0, children: [201, 202] },
    { id: 208, type: 'switch', gainDb: 0, pitchSemitones: 0, parameterId: 501, branches: [{ value: 'calm', soundId: 201 }, { value: 'busy', soundId: 202 }] },
    { id: 209, type: 'switch', gainDb: 0, pitchSemitones: 0, parameterId: 502, branches: [{ value: 'stone', soundId: 201 }, { value: 'wood', soundId: 202 }] },
  );
  for (let i = 5; i <= 9; i++) f.manifest.events.push({ id: 300 + i, uniqueName: `semantic.${i}`, busId: 2, priority: 50, maxInstances: 32, cooldownMs: 0, actions: [{ op: 'play', soundId: 200 + i }] });
  f.manifest.events.push({ id: 310, uniqueName: 'delay.sequence', busId: 2, priority: 50, maxInstances: 32, cooldownMs: 0, actions: [{ op: 'play', soundId: 201 }, { op: 'delay', ms: 100 }, { op: 'play', soundId: 202 }, { op: 'stopSelf', fadeMs: 30 }, { op: 'play', soundId: 203 }] });
  f.banks[1]!.events.push(...[305, 306, 307, 308, 309, 310]); f.banks[1]!.assets.push(103);
  return f;
}
async function setup(edit?: (m: RuntimeManifest) => void, maxVoices = 32, seed = 123456789) {
  const f = fixture(); edit?.(f.manifest); const program = validateRuntimeProgram(f.manifest, f.banks);
  const clock = new VirtualClock(), scheduler = new ManualScheduler(), backend = new MockBackend(clock, scheduler); await backend.unlock();
  for (const b of program.buses) unwrap(backend.createBus(b.id, b.parentId));
  const references = new Map<Id, number>();
  const physicalId = (id: Id) => id === 104 ? 101 : id;
  const resources = { physicalId, retainVoice(id: Id): Result<() => void> { references.set(id, (references.get(id) ?? 0) + 1); let released = false; return { ok: true, value: () => { if (released) return; released = true; references.set(id, references.get(id)! - 1); } }; } };
  const engine = new EventEngine(program, backend, scheduler, resources, { seed, maxVoices });
  for (const a of program.assets.values()) { const meta = { frames: a.frames, channels: a.channels, sampleRateHz: a.sampleRateHz, pcmBytes: a.frames * a.channels * 4 }; backend.assets.set(physicalId(a.id), meta); unwrap(engine.registerAsset(physicalId(a.id), meta)); }
  function flush() { for (let i = 0; i < 5; i++) scheduler.advance(0); }
  function step(ms: number) { clock.advance(ms); scheduler.advance(ms); flush(); }
  function finishes() { for (const id of [...backend.voices.keys()]) backend.finish(id); flush(); }
  function starts() { return backend.commands.filter((c) => c.op === 'start').map((c) => ({ id: c.args[0] as Id, spec: c.args[1] as PlaySpec })); }
  async function dispose() { unwrap(await engine.dispose()); expect([...references.values()].every((n) => n === 0)).toBe(true); expect(scheduler.pendingCount).toBe(0); }
  return { engine, program, backend, clock, scheduler, references, step, flush, finishes, starts, dispose };
}
it('matches the fixed unsigned xorshift32 sequence and real weighted/no-repeat golden fixture including gain and pitch draws', async () => {
  const random = new XorShift32(1); expect([random.next(), random.next(), random.next()].map((n) => n * 4294967296)).toEqual([270369, 67634689, 2647435461]); expect(new XorShift32(0).state).toBe(0x9e3779b9);
  const golden = JSON.parse(readFileSync(new URL('../fixtures/random.golden.json', import.meta.url), 'utf8')) as { rows: { assetId: number; gainDb: number; pitchSemitones: number; state: number }[] };
  const s = await setup();
  for (const row of golden.rows) { unwrap(s.engine.postEvent(305)); const actual = s.starts().at(-1)!.spec; expect(actual.assetId).toBe(row.assetId); expect(actual.gainDb).toBeCloseTo(row.gainDb, 12); expect(actual.rate).toBeCloseTo(2 ** (row.pitchSemitones / 12), 12); expect(s.engine.inspect().selection.randomState).toBe(row.state); s.finishes(); }
  await s.dispose();
});
it('isolates sequence cursors by emitter, rolls back failed post selection, and resets a requested sequence', async () => {
  const s = await setup(undefined, 1); unwrap(s.engine.postEvent(306, { emitterId: 42 })); expect(s.starts().at(-1)!.spec.assetId).toBe(101);
  expect(s.engine.postEvent(306, { emitterId: 42 })).toMatchObject({ error: { code: 'VOICE_LIMIT' } }); s.finishes();
  unwrap(s.engine.postEvent(306, { emitterId: 42 })); expect(s.starts().at(-1)!.spec.assetId).toBe(102); s.finishes();
  unwrap(s.engine.postEvent(306, { emitterId: 43 })); expect(s.starts().at(-1)!.spec.assetId).toBe(101); s.finishes();
  unwrap(s.engine.resetSequence(206, 42)); unwrap(s.engine.postEvent(306, { emitterId: 42 })); expect(s.starts().at(-1)!.spec.assetId).toBe(101); await s.dispose();
});
it('admits Layer as one capacity group at identical audio time and applies authored/asset/RTPC gain once', async () => {
  const limited = await setup(undefined, 1); expect(limited.engine.postEvent(307)).toMatchObject({ error: { code: 'VOICE_LIMIT' } }); expect(limited.starts()).toHaveLength(0); await limited.dispose();
  const s = await setup((m) => { m.assets[0]!.trimDb = -5; m.sounds[0]!.gainDb = -4; const layer = m.sounds.find((x) => x.id === 207)!; layer.gainDb = -6; layer.bindings = [{ parameterId: 503, target: 'gain' }]; m.events.find((x) => x.id === 307)!.gainDb = -3; });
  unwrap(s.engine.setRTPC(503, 100)); unwrap(s.engine.postEvent(307)); const starts = s.starts(); expect(starts).toHaveLength(2); expect(starts[0]!.spec.atSec).toBe(starts[1]!.spec.atSec); expect(starts[0]!.spec.gainDb).toBe(-30); expect(starts[1]!.spec.gainDb).toBe(-21); await s.dispose();
});
it('freezes State/Switch branches while active and resolves Instance > Emitter > Global > Default for RTPC', async () => {
  const s = await setup((m) => { m.sounds[0]!.bindings = [{ parameterId: 503, target: 'gain' }]; });
  const first = unwrap(s.engine.postEvent(308)); expect(s.starts().at(-1)!.spec.assetId).toBe(101); unwrap(s.engine.setState(501, 'busy')); s.step(40); expect(s.starts()).toHaveLength(1); unwrap(first.stop(0)); s.step(0);
  unwrap(s.engine.postEvent(308)); expect(s.starts().at(-1)!.spec.assetId).toBe(102); s.finishes();
  unwrap(s.engine.setSwitch(502, 'wood', { emitterId: 42 })); unwrap(s.engine.postEvent(309, { emitterId: 42 })); expect(s.starts().at(-1)!.spec.assetId).toBe(102); s.finishes();
  unwrap(s.engine.setRTPC(503, 100)); unwrap(s.engine.setRTPC(503, 50, { emitterId: 42 })); const handle = unwrap(s.engine.postEvent(301, { emitterId: 42, rtpc: { 503: 25 } })); expect(s.starts().at(-1)!.spec.gainDb).toBe(-3);
  expect(handle.setRTPC(503, Number.NaN)).toMatchObject({ error: { code: 'INVALID_ARGUMENT' } }); unwrap(s.engine.setRTPC(503, 0)); s.step(40); expect(s.starts()).toHaveLength(4); expect(s.engine.parameters.value(503, { emitterId: 42, instanceId: handle.id })).toBe(25); await s.dispose();
});
it('pause retains Delay remaining time; resume restores offsets and StopSelf cancels later actions', async () => {
  const s = await setup(); const handle = unwrap(s.engine.postEvent(310)); s.step(40); unwrap(handle.pause()); s.step(0); expect(handle.state()).toBe('Paused'); s.step(1000); expect(s.starts()).toHaveLength(1);
  unwrap(handle.resume()); expect(s.starts().at(-1)!.spec.offsetSec).toBeCloseTo(0.04, 10); s.step(59); expect(s.starts()).toHaveLength(2); s.step(1); expect(s.starts()).toHaveLength(3); expect(s.starts().at(-1)!.spec.assetId).toBe(102); expect(handle.state()).toBe('Stopping'); s.step(30); expect(handle.state()).toBe('Ended'); expect(s.engine.inspect().instances).toBe(0); await s.dispose();
});
it('integrates dynamic step rate into pause offset, allocates a new physical source, and ignores late old ended', async () => {
  const s = await setup((m) => { m.sounds[0]!.bindings = [{ parameterId: 504, target: 'pitch' }]; }); const handle = unwrap(s.engine.postEvent(301)); const old = s.starts()[0]!.id;
  s.step(100); unwrap(s.engine.setRTPC(504, 1)); s.step(1000 / 30); s.step(200); unwrap(handle.pause()); s.step(0);
  expect(s.engine.inspect()).toMatchObject({ paused: 1, physicalVoices: 0, logicalVoices: 1 }); unwrap(handle.resume()); const resumed = s.starts().at(-1)!; expect(resumed.id).not.toBe(old); expect(resumed.spec.offsetSec).toBeCloseTo(0.1 + 1 / 30 + 0.2 * 2, 10); expect(resumed.spec.rate).toBe(2);
  s.backend.emitRawEnded(old); s.flush(); expect(handle.state()).toBe('Playing'); expect(s.backend.commands.filter((c) => c.op === 'setRate')).toHaveLength(1); await s.dispose();
});
it('rolls back a partial backend group failure, releases only on real physical end, and disposes idempotently', async () => {
  const s = await setup(); const original = s.backend.start.bind(s.backend); let count = 0; vi.spyOn(s.backend, 'start').mockImplementation((id, spec) => ++count === 2 ? { ok: false, error: { code: 'BACKEND_FAILED' } } : original(id, spec));
  expect(s.engine.postEvent(307)).toMatchObject({ error: { code: 'BACKEND_FAILED' } }); expect(s.engine.inspect().physicalVoices).toBe(1); s.step(0); expect(s.engine.inspect()).toMatchObject({ physicalVoices: 0, instances: 0 }); expect(s.engine.inspect().errors).toHaveLength(1);
  const one = s.engine.dispose(), two = s.engine.dispose(); expect(one).toBe(two); unwrap(await one); expect(s.backend.disposeCount).toBe(1); expect([...s.references.values()].every((n) => n === 0)).toBe(true);
});
it('steals only for strictly higher priority, retains fading physical references, and stops only the chosen owner', async () => {
  const s = await setup((m) => { m.events[0]!.priority = 10; m.events[1]!.priority = 20; m.events[2]!.priority = 10; }, 1);
  const low = unwrap(s.engine.postEvent(301, { ownerId: 401 })); expect(s.engine.postEvent(303, { ownerId: 403 })).toMatchObject({ error: { code: 'VOICE_LIMIT' } }); const high = unwrap(s.engine.postEvent(302, { ownerId: 402 }));
  expect(low.state()).toBe('Stopping'); expect(high.state()).toBe('Playing'); expect(s.engine.inspect()).toMatchObject({ physicalVoices: 2, logicalVoices: 1 }); expect(s.engine.ownerInstances(401)).toBe(1); s.step(20); expect(low.state()).toBe('Ended'); expect(s.engine.ownerInstances(401)).toBe(0); expect(high.state()).toBe('Playing'); s.engine.stopOwner(402, 0); s.step(0); expect(high.state()).toBe('Ended'); await s.dispose();
});
it('rejects unsupported/conflicting bindings, foreign versions and malformed closures before execution', () => {
  const mutations: ((m: RuntimeManifest) => void)[] = [
    (m) => { m.buildId = '../bad'; }, (m) => { m.runtimeRange = '>=1.0.0'; }, (m) => { m.requiredFeatures.push('precision-streaming'); },
    (m) => { m.sounds.find((s) => s.id === 208)!.parameterId = 503; },
    (m) => { m.assets[0]!.loop = { startFrame: 0, endFrame: 480000 }; m.sounds[0]!.bindings = [{ parameterId: 504, target: 'pitch' }]; },
    (m) => { m.events[0]!.actions = [{ op: 'play', soundId: 999 }]; },
  ];
  for (const edit of mutations) { const f = fixture(); edit(f.manifest); expect(() => validateRuntimeProgram(f.manifest, f.banks)).toThrow(); }
});

it('executes wired DAG actions: inline delayMs/fadeInMs, setGain (bus & instance), setState, and setRTPC', async () => {
  const s = await setup((m) => {
    m.events.push({
      id: 311,
      uniqueName: 'blueprint.rich',
      busId: 2,
      priority: 50,
      maxInstances: 8,
      cooldownMs: 0,
      actions: [
        { op: 'play', soundId: 201, fadeInMs: 45 },
        { op: 'setGain', target: 'bus', busId: 2, gainDb: -6, fadeMs: 80, delayMs: 50 },
        { op: 'setState', parameterId: 501, value: 'busy', after: { index: 1, on: 'end' } },
        { op: 'setRTPC', parameterId: 503, value: 50, after: { index: 1, on: 'end' } },
        { op: 'play', soundId: 202, delayMs: 60, fadeInMs: 25, after: { index: 1, on: 'end' } },
        { op: 'setGain', target: 'instance', gainDb: -9, fadeMs: 40, after: { index: 4, on: 'start' } },
      ],
    });
  });
  const handle = unwrap(s.engine.postEvent(311));
  expect(s.starts()).toHaveLength(1);
  expect(s.starts()[0]!.spec.fadeInMs).toBe(45);
  expect(s.engine.parameters.value(501)).toBe('calm');

  // Step 50ms: setGain(bus) completes -> triggers downstream setState + setRTPC + schedules play(202) 60ms later
  s.step(50);
  const busCmd = s.backend.commands.find((c) => c.op === 'setBusGain' && c.args[0] === 2);
  expect(busCmd).toBeTruthy();
  expect(busCmd!.args[1]).toBe(-6);
  expect(busCmd!.args[2]).toBeCloseTo(0.05, 6);
  expect(busCmd!.args[3]).toBe(80);
  expect(s.engine.parameters.value(501)).toBe('busy');
  expect(s.engine.parameters.value(503)).toBe(50);
  expect(s.starts()).toHaveLength(1);

  // Step 60ms: play(202) starts with fadeInMs=25 -> triggers On Start setGain(instance, -9 dB, 40ms) on both active voices!
  s.step(60);
  expect(s.starts()).toHaveLength(2);
  expect(s.starts()[1]!.spec.assetId).toBe(102);
  expect(s.starts()[1]!.spec.fadeInMs).toBe(25);
  const gainCmds = s.backend.commands.filter((c) => c.op === 'setVoiceGain');
  expect(gainCmds.length).toBeGreaterThanOrEqual(2);
  expect(gainCmds.at(-1)!.args[1]).toBe(-9);
  expect(gainCmds.at(-1)!.args[3]).toBe(40);
  unwrap(handle.stop(0));
  s.step(0);
  await s.dispose();
});

it('executes pure DAG wire topology: parallel fan-out, independent On Finished chaining, pause/resume, and cycle rejection', async () => {
  // Verify cycle rejection in validateRuntimeProgram
  const cyclic = fixture();
  cyclic.manifest.events.push({
    id: 313,
    uniqueName: 'blueprint.cyclic',
    busId: 2,
    priority: 50,
    maxInstances: 8,
    cooldownMs: 0,
    actions: [
      { op: 'play', soundId: 201, after: { index: 1, on: 'end' } },
      { op: 'play', soundId: 202, after: { index: 0, on: 'end' } },
    ],
  });
  expect(() => validateRuntimeProgram(cyclic.manifest, cyclic.banks)).toThrow();

  const s = await setup((m) => {
    m.events.push({
      id: 312,
      uniqueName: 'blueprint.dag_hybrid',
      busId: 2,
      priority: 50,
      maxInstances: 8,
      cooldownMs: 0,
      actions: [
        // Node 0 & Node 1: BOTH wired from On Event in parallel with independent delays (120ms vs 50ms)
        { op: 'play', soundId: 201, delayMs: 120 },
        { op: 'play', soundId: 202, delayMs: 50 },
        // Node 2: wired strictly from Node 1's On Finished pin (does NOT wait for Node 0!)
        { op: 'play', soundId: 203, delayMs: 30, after: { index: 1, on: 'end' } },
        // Node 3: wired from Node 2's On Finished pin (auto-restore Bus gain when tail finishes!)
        { op: 'setGain', target: 'bus', busId: 2, gainDb: 0, fadeMs: 100, after: { index: 2, on: 'end' } },
      ],
    });
  });
  const handle = unwrap(s.engine.postEvent(312));
  expect(s.starts()).toHaveLength(0);

  // At t=50ms, Node 1 (sound 202) starts BEFORE Node 0 (sound 201) — true independent parallel!
  s.step(50);
  expect(s.starts()).toHaveLength(1);
  expect(s.starts()[0]!.spec.assetId).toBe(102);

  // Pause for 500ms while Node 0 still has 70ms remaining; resume freezes & restores timer accurately
  unwrap(handle.pause());
  s.step(500);
  expect(s.starts()).toHaveLength(1);
  unwrap(handle.resume());
  expect(s.starts()).toHaveLength(2);
  const voiceOfNode1 = s.starts().at(-1)!.id;
  s.step(69);
  expect(s.starts()).toHaveLength(2);
  s.step(1);
  expect(s.starts()).toHaveLength(3);
  expect(s.starts().at(-1)!.spec.assetId).toBe(101);

  // Finish ONLY Node 1 (while Node 0 is STILL playing!) -> Node 2 triggers after its 30ms gap!
  s.backend.finish(voiceOfNode1);
  s.flush();
  expect(s.starts()).toHaveLength(3);
  s.step(29);
  expect(s.starts()).toHaveLength(3);
  s.step(1);
  expect(s.starts()).toHaveLength(4);
  expect(s.starts().at(-1)!.spec.assetId).toBe(103);
  const voiceOfNode2 = s.starts().at(-1)!.id;

  // Finish Node 2 -> triggers Node 3 (Bus restore to 0 dB with 100ms fade)!
  s.backend.finish(voiceOfNode2);
  s.flush();
  const restoreCmd = s.backend.commands.filter((c) => c.op === 'setBusGain' && c.args[0] === 2).at(-1);
  expect(restoreCmd).toBeTruthy();
  expect(restoreCmd!.args[1]).toBe(0);
  expect(restoreCmd!.args[3]).toBe(100);

  unwrap(handle.stop(0));
  s.step(0);
  await s.dispose();
});

it('applies Sound-level stateOffsets on start and updates playing voices live when setState changes', async () => {
  const s = await setup((m) => {
    const snd = m.sounds.find((x) => x.id === 201)!;
    snd.stateOffsets = [{ parameterId: 501, value: 'busy', gainDb: -6 }];
  });
  // Default state is 'calm' -> 0 dB offset
  const handle = unwrap(s.engine.postEvent(301));
  expect(s.starts()[0]!.spec.gainDb).toBe(0);

  // Switch global State to 'busy' -> playing voice updates live to -6 dB!
  unwrap(s.engine.setState(501, 'busy'));
  const liveCmd = s.backend.commands.filter((c) => c.op === 'setVoiceGain').at(-1);
  expect(liveCmd).toBeTruthy();
  expect(liveCmd!.args[1]).toBe(-6);

  // Switching back to 'calm' restores 0 dB live
  unwrap(s.engine.setState(501, 'calm'));
  expect(s.backend.commands.filter((c) => c.op === 'setVoiceGain').at(-1)!.args[1]).toBe(0);

  unwrap(handle.stop(0));
  s.step(0);
  await s.dispose();
});

it('enforces Sound-level Output Bus routing override, maxInstances cap, and cooldownMs independently of Event defaults', async () => {
  const s = await setup((m) => {
    m.buses.push({ id: 9, name: 'Weapons', parentId: 1, gainDb: 0, mute: false });
    const snd = m.sounds.find((x) => x.id === 201)!;
    snd.busId = 9;
    snd.maxInstances = 1;
    snd.cooldownMs = 100;
  });
  const first = unwrap(s.engine.postEvent(301));
  // Bus override routes to Bus 9 instead of Event default Bus 2
  expect(s.starts()[0]!.spec.busId).toBe(9);
  // Second trigger blocked by Sound maxInstances = 1 (or cooldown)
  const blocked = s.engine.postEvent(301);
  expect(blocked.ok).toBe(false);
  unwrap(first.stop(0));
  s.step(50);
  // Still within 100ms Sound cooldown (same VOICE_LIMIT code as Event cooldown)
  expect(s.engine.postEvent(301)).toMatchObject({ ok: false, error: { code: 'VOICE_LIMIT' } });
  // After cooldown elapses, plays cleanly on Bus 9 again
  s.step(60);
  const second = unwrap(s.engine.postEvent(301));
  expect(s.starts().at(-1)!.spec.busId).toBe(9);
  unwrap(second.stop(0));
  s.step(0);
  await s.dispose();
});

it('skips unwired Blueprint nodes and their downstream islands while rejecting unwired+after conflicts', async () => {
  const s = await setup((m) => {
    // Node 0: unwired Play; Node 1: downstream of unwired Node 0; Node 2: wired Play to On Event
    m.events.push({
      id: 398,
      uniqueName: 'sfx.unwired_test',
      busId: 2,
      priority: 50,
      maxInstances: 4,
      cooldownMs: 0,
      actions: [
        { op: 'play', soundId: 201, unwired: true },
        { op: 'play', soundId: 201, after: { index: 0, on: 'end' } },
        { op: 'play', soundId: 201 },
      ],
    });
    m.events.push({
      id: 399,
      uniqueName: 'sfx.all_unwired',
      busId: 2,
      priority: 50,
      maxInstances: 4,
      cooldownMs: 0,
      actions: [{ op: 'play', soundId: 201, unwired: true }],
    });
  });

  // Only Node 2 fires (1 voice, NOT 3!)
  const h = unwrap(s.engine.postEvent(398));
  expect(s.starts()).toHaveLength(1);
  s.backend.finish(s.starts()[0]!.id);
  s.flush();
  expect(s.starts()).toHaveLength(1);
  expect(h.state()).toBe('Ended');

  // Event with all nodes unwired completes cleanly with 0 voices
  const silent = unwrap(s.engine.postEvent(399));
  expect(s.starts()).toHaveLength(1);
  expect(silent.state()).toBe('Ended');

  // Unwired Sequence play node must NOT advance sequence cursor!
  const s2 = await setup((m) => {
    m.sounds.push({ id: 901, type: 'sequence', gainDb: 0, pitchSemitones: 0, children: [201, 202] });
    m.events.push({
      id: 911,
      uniqueName: 'sfx.unwired_seq_guard',
      busId: 2,
      priority: 50,
      maxInstances: 4,
      cooldownMs: 0,
      actions: [
        { op: 'play', soundId: 901, unwired: true },
        { op: 'play', soundId: 901 },
      ],
    });
    // Layer containing two copies of a sound capped at maxInstances: 1 must reject batch over-admission
    m.sounds.find((x) => x.id === 201)!.maxInstances = 1;
    m.sounds.push({ id: 902, type: 'layer', gainDb: 0, pitchSemitones: 0, children: [201, 201] });
    m.events.push({
      id: 912,
      uniqueName: 'sfx.batch_cap',
      busId: 2,
      priority: 50,
      maxInstances: 4,
      cooldownMs: 0,
      actions: [{ op: 'play', soundId: 902 }],
    });
  });
  unwrap(s2.engine.postEvent(911));
  // First wired play must still pick index 0 (asset 101), proving unwired node did NOT consume cursor 0!
  expect(s2.starts()[0]!.spec.assetId).toBe(101);
  expect(s2.engine.postEvent(912)).toMatchObject({ ok: false, error: { code: 'VOICE_LIMIT' } });
  await s2.dispose();

  // Invalid manifest with both unwired:true and after must be rejected
  await expect(
    setup((m) => {
      m.events.push({
        id: 400,
        uniqueName: 'sfx.bad_unwired',
        busId: 2,
        priority: 50,
        maxInstances: 4,
        cooldownMs: 0,
        actions: [
          { op: 'play', soundId: 201 },
          { op: 'play', soundId: 201, unwired: true, after: { index: 0, on: 'end' } },
        ],
      });
    }),
  ).rejects.toThrow();

  await s.dispose();
});

it('does not starve RTPC updates under continuous 60 FPS setRTPC() calls (dirty-flagged ~30 Hz flush)', async () => {
  const s = await setup((m) => {
    m.sounds[0]!.bindings = [{ parameterId: 503, target: 'gain' }];
  });
  const handle = unwrap(s.engine.postEvent(301));
  // Fire continuous 60 FPS (16.67 ms) RTPC updates for ~1.5 seconds (90 frames)
  for (let frame = 1; frame <= 90; frame++) {
    unwrap(s.engine.setRTPC(503, (frame / 90) * 100));
    s.step(16.67);
  }
  const gainUpdates = s.backend.commands.filter((c) => c.op === 'setVoiceGain');
  // Before fix, 16.67ms < 33.33ms reset the scheduler every frame -> 0 updates!
  expect(gainUpdates.length).toBeGreaterThanOrEqual(35);
  expect(gainUpdates.at(-1)!.args[1]).toBeCloseTo(-12, 2);
  unwrap(handle.stop(0));
  s.step(0);
  await s.dispose();
});

it('rolls back atomically with zero ref leaks if backend.start throws synchronously mid-Layer', async () => {
  const s = await setup();
  const original = s.backend.start.bind(s.backend);
  let calls = 0;
  vi.spyOn(s.backend, 'start').mockImplementation((id, spec) => {
    if (++calls === 2) throw new Error('Simulated WebAudio throw');
    return original(id, spec);
  });
  expect(s.engine.postEvent(307)).toMatchObject({ ok: false, error: { code: 'BACKEND_FAILED' } });
  s.step(0);
  expect(s.engine.inspect()).toMatchObject({ physicalVoices: 0, instances: 0 });
  expect([...s.references.values()].every((n) => n === 0)).toBe(true);
  await s.dispose();
});

it('resumes cleanly inside cooldownMs and still triggers downstream on:end DAG children after EOF', async () => {
  const s = await setup((m) => {
    m.sounds[0]!.cooldownMs = 500;
    m.events.push({
      id: 340,
      uniqueName: 'sfx.resume_eof_chain',
      busId: 2,
      priority: 50,
      maxInstances: 4,
      cooldownMs: 500,
      actions: [
        { op: 'play', soundId: 201 },
        { op: 'play', soundId: 202, after: { index: 0, on: 'end' } },
      ],
    });
  });
  const handle = unwrap(s.engine.postEvent(340));
  expect(s.starts()).toHaveLength(1);
  s.step(20);
  unwrap(handle.pause());
  s.step(20);
  // Still well inside 500ms cooldown -> resume MUST succeed (not blocked by VOICE_LIMIT)!
  unwrap(handle.resume());
  expect(s.starts()).toHaveLength(2);
  // Finish resumed voice of action 0 -> downstream action 1 (asset 102) MUST trigger!
  s.backend.finish(s.starts().at(-1)!.id);
  s.flush();
  expect(s.starts()).toHaveLength(3);
  expect(s.starts().at(-1)!.spec.assetId).toBe(102);
  unwrap(handle.stop(0));
  s.step(0);
  await s.dispose();
});

it('evaluates Switch branches lazily after upstream setState DAG action, honors container limits, smooths leaving stateOffsets, and rejects NaN/Infinity', async () => {
  const s = await setup((m) => {
    m.params[0]!.smoothingMs = 75;
    m.params.push({ id: 505, name: 'GlobalBiome', type: 'switch', scope: 'global', default: 'forest', values: ['forest', 'cave'], smoothingMs: 0 });
    m.sounds[0]!.stateOffsets = [{ parameterId: 501, value: 'busy', gainDb: -9 }];
    m.sounds.find((x) => x.id === 207)!.maxInstances = 1;
    m.sounds.find((x) => x.id === 207)!.cooldownMs = 100;
    m.sounds.push({ id: 215, type: 'switch', gainDb: 0, pitchSemitones: 0, parameterId: 505, branches: [{ value: 'forest', soundId: 201 }, { value: 'cave', soundId: 202 }] });
    m.events.push({
      id: 341,
      uniqueName: 'sfx.lazy_state_switch',
      busId: 2,
      priority: 50,
      maxInstances: 4,
      cooldownMs: 0,
      actions: [
        { op: 'setState', parameterId: 501, value: 'busy' },
        { op: 'play', soundId: 208, after: { index: 0, on: 'end' } },
      ],
    });
    m.events.push({
      id: 342,
      uniqueName: 'sfx.global_switch',
      busId: 2,
      priority: 50,
      maxInstances: 4,
      cooldownMs: 0,
      actions: [{ op: 'play', soundId: 215 }],
    });
  });

  // 1. Action 0 sets state 'busy', Action 1 (Switch 208) evaluates lazily and picks asset 102!
  const h1 = unwrap(s.engine.postEvent(341));
  expect(s.starts().at(-1)!.spec.assetId).toBe(102);
  unwrap(h1.stop(0));
  s.step(0);

  // 2. Returning from 'busy' to 'calm' smooths stateOffset using state smoothingMs (75ms, not 0ms)
  const h2 = unwrap(s.engine.postEvent(301));
  expect(s.starts().at(-1)!.spec.gainDb).toBe(-9);
  unwrap(s.engine.setState(501, 'calm'));
  const restoreGain = s.backend.commands.filter((c) => c.op === 'setVoiceGain').at(-1)!;
  expect(restoreGain.args[1]).toBe(0);
  expect(restoreGain.args[3]).toBe(75);
  unwrap(h2.stop(0));
  s.step(0);

  // 3. Container-level maxInstances & cooldownMs enforced on Layer 207
  const h3 = unwrap(s.engine.postEvent(307));
  expect(s.engine.postEvent(307)).toMatchObject({ ok: false, error: { code: 'VOICE_LIMIT' } });
  unwrap(h3.stop(0));
  s.step(50);
  expect(s.engine.postEvent(307)).toMatchObject({ ok: false, error: { code: 'VOICE_LIMIT' } });
  s.step(60);
  const h4 = unwrap(s.engine.postEvent(307));
  unwrap(h4.stop(0));
  s.step(0);

  // 4. Global switch resolves without emitterId
  unwrap(s.engine.setSwitch(505, 'cave'));
  const h5 = unwrap(s.engine.postEvent(342));
  expect(s.starts().at(-1)!.spec.assetId).toBe(102);
  unwrap(h5.stop(0));
  s.step(0);

  // 5. validateRuntimeProgram rejects NaN / Infinity in manifest numbers
  const badNan = fixture();
  badNan.manifest.sounds[0]!.gainDb = Number.NaN;
  expect(() => validateRuntimeProgram(badNan.manifest, badNan.banks)).toThrow();
  const badInf = fixture();
  badInf.manifest.buses[0]!.gainDb = Number.POSITIVE_INFINITY;
  expect(() => validateRuntimeProgram(badInf.manifest, badInf.banks)).toThrow();

  await s.dispose();
});

it.each([0, 12])('commits the same random draws behind a state action with a %i ms delay', async (delayMs) => {
  const direct = await setup();
  const wired = await setup((m) => {
    m.events.find((event) => event.id === 305)!.actions = [
      { op: 'setState', parameterId: 501, value: 'busy', delayMs },
      { op: 'play', soundId: 205, after: { index: 0, on: 'end' } },
    ];
  });
  for (let index = 0; index < 6; index++) {
    unwrap(direct.engine.postEvent(305));
    unwrap(wired.engine.postEvent(305));
    wired.step(delayMs);
    expect(wired.starts().at(-1)!.spec.assetId).toBe(direct.starts().at(-1)!.spec.assetId);
    expect(wired.engine.inspect().selection).toEqual(direct.engine.inspect().selection);
    direct.finishes();
    wired.finishes();
  }
  await direct.dispose();
  await wired.dispose();
});

it('executes a protocol-limit chain without depending on the JS call-stack limit', async () => {
  const s = await setup((m) => {
    const actions = m.events[0]!.actions;
    actions.splice(0,actions.length);
    for (let index=0; index<10000; index++) actions.push({
      op:'setGain',target:'instance',gainDb:-3,fadeMs:0,
      ...(index ? {after:{index:index-1,on:'end'}} : {}),
    });
  });
  expect(unwrap(s.engine.postEvent(301)).state()).toBe('Ended');
  expect(s.engine.inspect().instances).toBe(0);
  await s.dispose();
});

it('routes spatial: true assets to emitterId while keeping spatial: false assets strictly 2D and rejecting spatial media assets', async () => {
  const s = await setup((m) => {
    m.assets.find((a) => a.id === 101)!.spatial = false;
    m.assets.find((a) => a.id === 102)!.spatial = true;
    delete m.assets.find((a) => a.id === 103)!.spatial;
  });
  const ok = { ok: true as const, value: undefined };
  (s.backend as { spatialControl?: unknown }).spatialControl = {
    setListener: () => ok,
    setEmitterPose: () => ok,
    setEmitterConfig: () => ok,
    destroyEmitter: () => ok,
  };
  const h2d = unwrap(s.engine.postEvent(301, { emitterId: 77 }));
  expect(s.starts().at(-1)!.spec.emitterId).toBeUndefined();
  unwrap(h2d.stop(0));
  s.step(0);

  const h3d = unwrap(s.engine.postEvent(302, { emitterId: 77 }));
  expect(s.starts().at(-1)!.spec.emitterId).toBe(77);
  unwrap(h3d.stop(0));
  s.step(0);

  // Backward compatibility: legacy compiled manifests omitting `spatial` still honor emitterId
  const hLegacy = unwrap(s.engine.postEvent(303, { emitterId: 77 }));
  expect(s.starts().at(-1)!.spec.emitterId).toBe(77);
  unwrap(hLegacy.stop(0));
  s.step(0);

  // Media streaming assets are strictly 2D-only
  const badMedia = fixture();
  badMedia.manifest.assets[0]!.playbackMode = 'media';
  badMedia.manifest.assets[0]!.spatial = true;
  expect(() => validateRuntimeProgram(badMedia.manifest, badMedia.banks, true)).toThrow();

  await s.dispose();
});

it('evaluates parallel/delayed setState+Switch lazily, preserves suspended setState, and isolates smoothingMs per modulator', async () => {
  const s = await setup((m) => {
    m.params[0]!.smoothingMs = 2500; // State 501 = 2500ms slow transition
    m.params[2]!.smoothingMs = 20;   // RTPC 503 = 20ms fast drag
    m.sounds[0]!.stateOffsets = [{ parameterId: 501, value: 'busy', gainDb: -9 }];
    m.sounds[0]!.bindings = [{ parameterId: 503, target: 'gain' }];
    m.events.push(
      {
        id: 350,
        uniqueName: 'sfx.parallel_state_switch',
        busId: 2,
        priority: 50,
        maxInstances: 4,
        cooldownMs: 0,
        actions: [
          { op: 'setState', parameterId: 501, value: 'busy' },
          { op: 'play', soundId: 208 },
        ],
      },
      {
        id: 351,
        uniqueName: 'sfx.delayed_switch',
        busId: 2,
        priority: 50,
        maxInstances: 4,
        cooldownMs: 0,
        actions: [{ op: 'play', soundId: 208, delayMs: 50 }],
      },
    );
  });

  // 1. Parallel sibling roots [setState('busy'), play(Switch 208)] select 'busy' branch (asset 102)
  const hPar = unwrap(s.engine.postEvent(350));
  expect(s.starts().at(-1)!.spec.assetId).toBe(102);
  unwrap(hPar.stop(0));
  s.step(0);

  // 2. Delayed play(Switch 208, delayMs: 50) picks up state changes occurring during the delay
  unwrap(s.engine.setState(501, 'calm'));
  const hDel = unwrap(s.engine.postEvent(351));
  s.step(20);
  unwrap(s.engine.setState(501, 'busy'));
  s.step(30);
  expect(s.starts().at(-1)!.spec.assetId).toBe(102);
  unwrap(hDel.stop(0));
  s.step(0);

  // 3. Per-modulator smoothingMs isolation: RTPC 503 change uses 20ms (NOT State 501's 2500ms!)
  unwrap(s.engine.setState(501, 'calm'));
  const hMix = unwrap(s.engine.postEvent(301));
  unwrap(s.engine.setRTPC(503, 50));
  s.step(40);
  const rtpcCmd = s.backend.commands.filter((c) => c.op === 'setVoiceGain').at(-1)!;
  expect(rtpcCmd.args[1]).toBeCloseTo(-6, 4);
  expect(rtpcCmd.args[3]).toBe(20);

  // 4. setState while suspended is queued and flushed smoothly (2500ms) upon resume
  s.clock.suspend();
  unwrap(s.engine.setState(501, 'busy'));
  s.clock.resume();
  s.step(60);
  const stateCmd = s.backend.commands.filter((c) => c.op === 'setVoiceGain').at(-1)!;
  expect(stateCmd.args[1]).toBeCloseTo(-15, 4);
  expect(stateCmd.args[3]).toBe(2500);

  unwrap(hMix.stop(0));
  s.step(0);
  await s.dispose();
});
