import { mkdir, writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import {
  BankManager,
  BufferEngine,
  CancellationSource,
  EventEngine,
  ResourceManager,
  validateM0Plan,
  validateRuntimeProgram,
} from '../dist/runtime-core.js';

function createDeterministicHost() {
  let nowSec = 0;
  let nextTask = 1;
  const tasks = new Map();
  const clock = {
    nowSec: () => nowSec,
    state: () => 'running',
    advanceMs(ms) {
      nowSec += ms / 1000;
    },
  };
  const scheduler = {
    get pendingCount() {
      return tasks.size;
    },
    wakeAfter(delayMs, fn) {
      const id = nextTask++;
      const at = nowSec + Math.max(0, delayMs) / 1000;
      tasks.set(id, { at, fn });
      return () => tasks.delete(id);
    },
    advanceMs(ms) {
      clock.advanceMs(ms);
      let guard = 0;
      while (guard++ < 5000) {
        let readyId = null;
        let readyAt = Infinity;
        for (const [id, t] of tasks) {
          if (t.at <= nowSec + 1e-9 && t.at < readyAt) {
            readyAt = t.at;
            readyId = id;
          }
        }
        if (readyId === null) break;
        const item = tasks.get(readyId);
        tasks.delete(readyId);
        item.fn();
      }
    },
  };
  const activeVoices = new Map();
  const endedListeners = new Set();
  const decodedAssets = new Map();
  const backend = {
    clock,
    capabilities: { features: ['buffer', 'bus', 'loop'], spatial: [], codecs: ['audio/wav'], maxVoices: 64, maxHrtfVoices: 0 },
    unlock: async () => ({ ok: true, value: undefined }),
    createBus: () => ({ ok: true, value: undefined }),
    setBusGain: () => {},
    setUserGain: () => {},
    decode: async (id) => {
      const meta = { frames: 4800, channels: 1, sampleRateHz: 48000, pcmBytes: 19200 };
      decodedAssets.set(id, meta);
      return { ok: true, value: meta };
    },
    releaseAsset: (id) => decodedAssets.delete(id),
    start: (voiceId, spec) => {
      activeVoices.set(voiceId, spec);
      return { ok: true, value: undefined };
    },
    stop: (voiceId, _at, fadeMs) => {
      if (!activeVoices.has(voiceId)) return;
      scheduler.wakeAfter(fadeMs, () => {
        if (activeVoices.delete(voiceId)) {
          for (const fn of [...endedListeners]) fn(voiceId);
        }
      });
    },
    setVoiceGain: () => {},
    setRate: () => {},
    onEnded: (fn) => {
      endedListeners.add(fn);
      return () => endedListeners.delete(fn);
    },
    dispose: async () => {
      activeVoices.clear();
      endedListeners.clear();
      decodedAssets.clear();
    },
  };
  return { clock, scheduler, backend, activeVoices, decodedAssets };
}

async function runTenThousandPostStopSoak() {
  const { scheduler, backend, activeVoices } = createDeterministicHost();
  const manifest = {
    schemaVersion: 1,
    buildId: 'wp07-soak',
    runtimeRange: '>=0.1.0 <0.2.0',
    requiredFeatures: ['buffer', 'events', 'bus'],
    idMapVersion: 1,
    mediaVariants: ['audio/wav'],
    settings: { sampleRateHz: 48000, maxContainerDepth: 16 },
    buses: [
      { id: 1, name: 'Master', parentId: null, gainDb: 0, mute: false },
      { id: 2, name: 'SFX', parentId: 1, gainDb: 0, mute: false },
    ],
    assets: [
      {
        id: 101,
        targetHash: 'a'.repeat(64),
        channels: 1,
        frames: 48000,
        sampleRateHz: 48000,
        loop: null,
        trimDb: 0,
        loadPolicy: 'resident',
        playbackMode: 'buffer',
        variants: [{ url: 'media/a.wav', mime: 'audio/wav', bytes: 1024, codec: 'pcm' }],
      },
      {
        id: 102,
        targetHash: 'b'.repeat(64),
        channels: 1,
        frames: 48000,
        sampleRateHz: 48000,
        loop: null,
        trimDb: 0,
        loadPolicy: 'resident',
        playbackMode: 'buffer',
        variants: [{ url: 'media/b.wav', mime: 'audio/wav', bytes: 1024, codec: 'pcm' }],
      },
    ],
    params: [
      {
        id: 501,
        name: 'Intensity',
        type: 'rtpc',
        scope: 'global',
        default: 0,
        range: { min: 0, max: 100 },
        unit: '%',
        curve: [{ input: 0, output: -12 }, { input: 100, output: 0 }],
        smoothingMs: 20,
      },
    ],
    sounds: [
      { id: 201, type: 'single', assetId: 101, gainDb: 0, pitchSemitones: 0, bindings: [{ parameterId: 501, target: 'gain' }] },
      { id: 202, type: 'single', assetId: 102, gainDb: 0, pitchSemitones: 0 },
      { id: 203, type: 'random', gainDb: 0, pitchSemitones: 0, children: [201, 202], weights: [1, 1], noRepeat: true, randomGainDb: { min: -2, max: 2 }, randomPitchSemitones: { min: -1, max: 1 } },
    ],
    events: [
      { id: 301, uniqueName: 'soak.fire', busId: 2, priority: 50, maxInstances: 32, cooldownMs: 0, actions: [{ op: 'play', soundId: 203 }] },
    ],
    banks: [{ id: 401, buildId: 'wp07-soak', url: 'banks/Main.json' }],
  };
  const banks = [{ schemaVersion: 1, buildId: 'wp07-soak', id: 401, events: [301], assets: [101, 102], dependencies: [], budgetBytes: 4 * 1048576, unloadPolicy: 'stop' }];
  const program = validateRuntimeProgram(manifest, banks);
  let activeRefs = 0;
  const resources = {
    physicalId: (id) => id,
    retainVoice: () => {
      activeRefs++;
      let released = false;
      return {
        ok: true,
        value: () => {
          if (!released) {
            released = true;
            activeRefs--;
          }
        },
      };
    },
  };
  const engine = new EventEngine(program, backend, scheduler, resources, { maxVoices: 32, seed: 42 });
  engine.registerAsset(101, { frames: 48000, channels: 1, sampleRateHz: 48000, pcmBytes: 192000 });
  engine.registerAsset(102, { frames: 48000, channels: 1, sampleRateHz: 48000, pcmBytes: 192000 });

  const cycles = 10000;
  const heapStart = process.memoryUsage().heapUsed;
  const t0 = performance.now();
  let posted = 0;
  let pausedResumed = 0;

  for (let i = 0; i < cycles; i++) {
    const r = engine.postEvent(301);
    if (!r.ok) throw new Error(`Soak postEvent failed at cycle ${i}: ${r.error.code}`);
    posted++;
    if (i % 10 === 0) {
      engine.setRTPC(501, (i % 100));
    }
    if (i % 25 === 0) {
      const p = r.value.pause();
      if (p.ok) {
        scheduler.advanceMs(5);
        const res = r.value.resume();
        if (res.ok) pausedResumed++;
      }
    }
    r.value.stop(i % 2 === 0 ? 0 : 10);
    scheduler.advanceMs(12);
  }
  scheduler.advanceMs(200);
  const elapsedMs = performance.now() - t0;
  const inspectAfter = engine.inspect();
  await engine.dispose();
  const heapEnd = process.memoryUsage().heapUsed;

  const passed =
    posted === cycles &&
    inspectAfter.physicalVoices === 0 &&
    inspectAfter.logicalVoices === 0 &&
    inspectAfter.instances === 0 &&
    activeVoices.size === 0 &&
    activeRefs === 0 &&
    scheduler.pendingCount === 0;

  if (!passed) {
    throw new Error(`WP07 10k soak invariants failed: ${JSON.stringify({ inspectAfter, activeVoices: activeVoices.size, activeRefs, pendingTimers: scheduler.pendingCount })}`);
  }
  return {
    cycles,
    posted,
    pausedResumed,
    elapsedMs: +elapsedMs.toFixed(2),
    cyclesPerSec: Math.round(cycles / (elapsedMs / 1000)),
    leakedVoices: activeVoices.size,
    leakedRefs: activeRefs,
    leakedTimers: scheduler.pendingCount,
    heapDeltaBytes: heapEnd - heapStart,
    passed,
  };
}

async function runBankLoadContentionStress() {
  const { scheduler, backend, decodedAssets } = createDeterministicHost();
  const buildId = 'wp07-contention';
  const assets = [101, 102, 103].map((id) => ({
    id,
    targetHash: id.toString(16).padStart(64, '0'),
    channels: 1,
    sampleRateHz: 48000,
    frames: 4800,
    loop: null,
    loadPolicy: id === 102 ? 'on-demand' : 'resident',
    playbackMode: 'buffer',
    variants: [{ url: `${id}.wav`, mime: 'audio/wav', bytes: 64, codec: 'pcm' }],
  }));
  const banks = [
    { schemaVersion: 1, buildId, id: 401, assets: [101], events: [301], dependencies: [], budgetBytes: 1000000, unloadPolicy: 'stop' },
    { schemaVersion: 1, buildId, id: 402, assets: [101, 102], events: [301, 302], dependencies: [401], budgetBytes: 1000000, unloadPolicy: 'stop' },
    { schemaVersion: 1, buildId, id: 403, assets: [101, 103], events: [301, 303], dependencies: [401], budgetBytes: 1000000, unloadPolicy: 'stop' },
  ];
  const manifest = {
    schemaVersion: 1,
    buildId,
    runtimeRange: '>=0.1.0 <0.2.0',
    requiredFeatures: ['buffer', 'events', 'bus'],
    idMapVersion: 1,
    mediaVariants: ['audio/wav'],
    assets,
    sounds: assets.map((a, i) => ({ id: 201 + i, type: 'single', assetId: a.id, gainDb: 0, pitchSemitones: 0 })),
    events: assets.map((_, i) => ({ id: 301 + i, uniqueName: `ev.${i}`, actions: [{ op: 'play', soundId: 201 + i }], busId: 2, priority: 50, maxInstances: 32, cooldownMs: 0 })),
    params: [],
    buses: [
      { id: 1, parentId: null, name: 'Master', gainDb: 0, mute: false },
      { id: 2, parentId: 1, name: 'SFX', gainDb: 0, mute: false },
      { id: 3, parentId: 1, name: 'Music', gainDb: 0, mute: false },
      { id: 4, parentId: 1, name: 'UI', gainDb: 0, mute: false },
    ],
    banks: banks.map((b) => ({ id: b.id, buildId, url: `banks/${b.id}.json` })),
  };
  const plan = validateM0Plan(manifest, banks);
  const provider = { read: async () => new Uint8Array(64) };
  const resources = new ResourceManager(
    backend,
    provider,
    scheduler,
    { sampleRateHz: 48000, steadyPcmBytes: 1000000, peakPcmBytes: 1200000, encodedBytes: 100000, idleCacheBytes: 0, leaseTtlMs: 250 },
    { registerAsset: (id, meta) => engine.registerAsset(id, meta), unregisterAsset: (id) => engine.unregisterAsset(id) },
  );
  const engine = new BufferEngine(backend, scheduler, true, resources);
  engine.registerBus(1);
  engine.registerBus(2);
  for (const a of plan.assets) resources.register(a);
  for (const e of plan.events) engine.defineEvent({ ...e, assetId: resources.physicalId(e.assetId) });
  const manager = new BankManager(
    { assets: plan.assets, resident: plan.resident, banks: plan.banks, events: plan.events.map((e) => ({ id: e.id, assets: [e.assetId] })) },
    resources,
    engine,
    scheduler,
    48000,
    250,
  );

  async function drive(promise) {
    let done = false;
    let result;
    let failure;
    void promise.then((r) => { done = true; result = r; }, (e) => { done = true; failure = e; });
    for (let step = 0; step < 250 && !done; step++) {
      scheduler.advanceMs(10);
      for (let t = 0; t < 4; t++) await Promise.resolve();
    }
    if (!done) throw new Error(`WP07 contention step timed out: ${JSON.stringify(manager.inspect())}`);
    if (failure) throw failure;
    return result;
  }

  const rounds = 200;
  const t0 = performance.now();
  for (let i = 0; i < rounds; i++) {
    const [r1, r2] = await drive(Promise.all([manager.loadBank(402), manager.loadBank(403)]));
    if (!r1.ok || !r2.ok) throw new Error('Concurrent loadBank failed');
    const prep = await drive(manager.prepareEvent(302, new CancellationSource().token, 402));
    if (!prep.ok) throw new Error('prepareEvent failed');
    const h = manager.postEvent(302, { bankId: 402 });
    if (!h.ok) throw new Error('postEvent failed');
    prep.value.release();
    // Contention: unload 402 while immediately queueing reload of 402, while 403 keeps shared 401 pinned!
    const u = manager.unloadBank(402);
    const reload = manager.loadBank(402);
    const [ur, rr] = await drive(Promise.all([u, reload]));
    if (!ur.ok || !rr.ok) throw new Error('Contention unload->reload failed');
    const uAll = await drive(Promise.all([manager.unloadBank(402), manager.unloadBank(403)]));
    if (!uAll[0].ok || !uAll[1].ok) throw new Error('Final unload failed');
  }
  const elapsedMs = performance.now() - t0;
  const resAfter = resources.inspect();
  await engine.dispose();
  await drive(manager.dispose());
  await resources.dispose();

  const passed =
    resAfter.steadyPcm === 0 &&
    resAfter.bankPins === 0 &&
    resAfter.activeVoices === 0 &&
    resAfter.preparePins === 0 &&
    decodedAssets.size === 0 &&
    scheduler.pendingCount === 0;

  if (!passed) throw new Error(`WP07 contention invariants failed: ${JSON.stringify(resAfter)}`);
  return {
    rounds,
    elapsedMs: +elapsedMs.toFixed(2),
    finalSteadyPcm: resAfter.steadyPcm,
    finalBankPins: resAfter.bankPins,
    finalDecodedAssets: decodedAssets.size,
    leakedTimers: scheduler.pendingCount,
    passed,
  };
}

const report = {
  phase: 'WP07',
  scope: 'Deterministic Portable Runtime Core 10,000 post/stop soak and 200-round Bank load/unload contention test on Node.js; separate from browser/device endurance testing',
  runtime: { node: process.version, platform: process.platform, arch: process.arch },
  tenThousandPostStopSoak: await runTenThousandPostStopSoak(),
  bankContentionStress: await runBankLoadContentionStress(),
};

await mkdir('reports/WP07', { recursive: true });
await writeFile('reports/WP07/stress.json', JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
