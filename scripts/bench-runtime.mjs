import { mkdir, writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import {
  EventEngine,
  ResourceManager,
  SpatialScene,
  validateRuntimeProgram,
} from '../dist/runtime-core.js';

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p));
  return +sorted[idx].toFixed(3);
}

function summarizeUs(samplesUs, totalMs, ops) {
  const sorted = [...samplesUs].sort((a, b) => a - b);
  return {
    samples: samplesUs.length,
    totalMs: +totalMs.toFixed(3),
    ops,
    opsPerSec: Math.round(ops / Math.max(totalMs / 1000, 1e-9)),
    p50Us: percentile(sorted, 0.5),
    p95Us: percentile(sorted, 0.95),
    p99Us: percentile(sorted, 0.99),
    maxUs: +sorted[sorted.length - 1].toFixed(3),
  };
}

function createVirtualHost() {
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
    wakeAfter(delayMs, fn) {
      const id = nextTask++;
      const at = nowSec + Math.max(0, delayMs) / 1000;
      tasks.set(id, { at, fn });
      return () => tasks.delete(id);
    },
    advanceMs(ms) {
      clock.advanceMs(ms);
      let guard = 0;
      while (guard++ < 1000) {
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
  const stats = { starts: 0, gainUpdates: 0, rateUpdates: 0, spatialUpdates: 0 };
  const backend = {
    clock,
    capabilities: { features: ['buffer', 'bus', 'loop', 'filter', 'spatial'], spatial: ['equalpower', 'hrtf'], codecs: ['audio/wav'], maxVoices: 64, maxHrtfVoices: 8 },
    unlock: async () => ({ ok: true, value: undefined }),
    createBus: () => ({ ok: true, value: undefined }),
    setBusGain: () => {},
    setUserGain: () => {},
    decode: async () => ({ ok: true, value: { frames: 4800, channels: 1, sampleRateHz: 48000, pcmBytes: 19200 } }),
    releaseAsset: () => true,
    start: () => {
      stats.starts++;
      return { ok: true, value: undefined };
    },
    stop: () => {},
    setVoiceGain: () => {
      stats.gainUpdates++;
    },
    setRate: () => {
      stats.rateUpdates++;
    },
    onEnded: () => () => {},
    dispose: async () => {},
  };
  return { clock, scheduler, backend, stats };
}

async function benchRtpc60Hz() {
  const { scheduler, backend, stats } = createVirtualHost();
  const manifest = {
    schemaVersion: 1,
    buildId: 'bench-rtpc',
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
        frames: 480000,
        sampleRateHz: 48000,
        loop: null,
        trimDb: 0,
        loadPolicy: 'resident',
        playbackMode: 'buffer',
        variants: [{ url: 'media/a.wav', mime: 'audio/wav', bytes: 1024, codec: 'pcm' }],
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
      {
        id: 502,
        name: 'Speed',
        type: 'rtpc',
        scope: 'global',
        default: 0,
        range: { min: 0, max: 1 },
        unit: 'ratio',
        curve: [{ input: 0, output: 0 }, { input: 1, output: 6 }],
        smoothingMs: 20,
      },
    ],
    sounds: [
      {
        id: 201,
        type: 'single',
        assetId: 101,
        gainDb: 0,
        pitchSemitones: 0,
        bindings: [
          { parameterId: 501, target: 'gain' },
          { parameterId: 502, target: 'pitch' },
        ],
      },
    ],
    events: [
      {
        id: 301,
        uniqueName: 'bench.voice',
        busId: 2,
        priority: 50,
        maxInstances: 64,
        cooldownMs: 0,
        actions: [{ op: 'play', soundId: 201 }],
      },
    ],
    banks: [{ id: 401, buildId: 'bench-rtpc', url: 'banks/Main.json' }],
  };
  const banks = [{ schemaVersion: 1, buildId: 'bench-rtpc', id: 401, events: [301], assets: [101], dependencies: [], budgetBytes: 4 * 1048576, unloadPolicy: 'stop' }];
  const program = validateRuntimeProgram(manifest, banks);
  const resources = {
    physicalId: (id) => id,
    retainVoice: () => ({ ok: true, value: () => {} }),
  };
  const engine = new EventEngine(program, backend, scheduler, resources, { maxVoices: 64 });
  engine.registerAsset(101, { frames: 480000, channels: 1, sampleRateHz: 48000, pcmBytes: 1920000 });
  const handles = [];
  for (let i = 0; i < 32; i++) {
    const r = engine.postEvent(301);
    if (!r.ok) throw new Error(r.error.code);
    handles.push(r.value);
  }

  // Warm-up 60 frames
  for (let i = 0; i < 60; i++) {
    engine.setRTPC(501, (i * 1.7) % 100);
    engine.setRTPC(502, ((i * 0.017) % 1));
    scheduler.advanceMs(16.667);
  }
  stats.gainUpdates = 0;
  stats.rateUpdates = 0;

  const frames = 1000;
  const samplesUs = new Array(frames);
  const heapBefore = process.memoryUsage().heapUsed;
  const t0 = performance.now();
  for (let i = 0; i < frames; i++) {
    const f0 = performance.now();
    engine.setRTPC(501, ((i * 0.37) % 100));
    engine.setRTPC(502, ((i * 0.0037) % 1));
    scheduler.advanceMs(16.667);
    samplesUs[i] = (performance.now() - f0) * 1000;
  }
  const totalMs = performance.now() - t0;
  const heapDeltaBytes = process.memoryUsage().heapUsed - heapBefore;

  for (const h of handles) h.stop(0);
  scheduler.advanceMs(0);
  await engine.dispose();

  return {
    voices: 32,
    frames,
    backendGainUpdates: stats.gainUpdates,
    backendRateUpdates: stats.rateUpdates,
    heapDeltaBytes,
    ...summarizeUs(samplesUs, totalMs, frames),
  };
}

async function benchLru200Assets() {
  const { scheduler, backend } = createVirtualHost();
  const provider = {
    read: async () => new Uint8Array(64),
  };
  const rm = new ResourceManager(
    backend,
    provider,
    scheduler,
    { sampleRateHz: 48000, steadyPcmBytes: 64 * 1048576, peakPcmBytes: 80 * 1048576, encodedBytes: 8 * 1048576, idleCacheBytes: 0, leaseTtlMs: 1000 },
    { registerAsset: () => ({ ok: true, value: undefined }), unregisterAsset: () => ({ ok: true, value: undefined }) },
  );
  const assetIds = [];
  for (let i = 1; i <= 200; i++) {
    const id = 1000 + i;
    assetIds.push(id);
    const reg = rm.register({
      id,
      targetHash: i.toString(16).padStart(64, '0'),
      url: `media/${id}.wav`,
      mime: 'audio/wav',
      codec: 'pcm',
      bytes: 64,
      channels: 1,
      frames: 4800,
      sampleRateHz: 48000,
    });
    if (!reg.ok) throw new Error(reg.error.code);
  }
  const token = { cancelled: false, subscribe: () => () => {} };
  const leases = [];
  for (const id of assetIds) {
    const r = await rm.prepareUntilReleased(id, token);
    if (!r.ok) throw new Error(r.error.code);
    leases.push(r.value);
  }
  // Release half so LRU queue has 100 unpinned + 100 pinned items
  for (let i = 0; i < 100; i++) leases[i].release();

  // Warm-up
  for (let i = 0; i < 500; i++) {
    const id = assetIds[100 + (i % 100)];
    const r = rm.retainVoice(id);
    if (r.ok) r.value();
    rm.trim();
  }

  const ticks = 10000;
  const samplesUs = new Array(ticks);
  const t0 = performance.now();
  for (let i = 0; i < ticks; i++) {
    const id = assetIds[100 + (i % 100)];
    const s0 = performance.now();
    const r = rm.retainVoice(id);
    if (r.ok) r.value();
    rm.trim();
    samplesUs[i] = (performance.now() - s0) * 1000;
  }
  const totalMs = performance.now() - t0;

  for (let i = 100; i < 200; i++) leases[i].release();
  await rm.dispose();

  return {
    registeredAssets: 200,
    ticks,
    ...summarizeUs(samplesUs, totalMs, ticks),
  };
}

function benchSpatial32Emitters() {
  const scene = new SpatialScene();
  const emitters = [];
  for (let i = 1; i <= 32; i++) {
    const res = scene.add(i, {
      model: 'equalpower',
      refDistance: 1,
      maxDistance: 40,
      rolloff: 1,
      cone: { innerDegrees: 90, outerDegrees: 220, outerGainDb: -12 },
    });
    if (!res.ok) throw new Error(res.error.code);
    emitters.push(i);
  }

  let attChecksum = 0;
  // Warm-up
  for (let f = 0; f < 50; f++) {
    scene.setListener({ position: [Math.cos(f * 0.05), 0, Math.sin(f * 0.05)], forward: [0, 0, -1], up: [0, 1, 0] });
    for (let i = 0; i < 32; i++) {
      const a = f * 0.05 + i * 0.2;
      scene.setEmitter(emitters[i], { position: [Math.cos(a) * 10, 0, Math.sin(a) * 10], forward: [0, 0, -1], up: [0, 1, 0] });
      attChecksum += scene.attenuation(emitters[i]);
    }
  }
  attChecksum = 0;

  const frames = 1000;
  const samplesUs = new Array(frames);
  const t0 = performance.now();
  for (let f = 0; f < frames; f++) {
    const f0 = performance.now();
    scene.setListener({ position: [Math.cos(f * 0.05), 0, Math.sin(f * 0.05)], forward: [0, 0, -1], up: [0, 1, 0] });
    for (let i = 0; i < 32; i++) {
      const a = f * 0.05 + i * 0.2;
      scene.setEmitter(emitters[i], { position: [Math.cos(a) * 10, 0, Math.sin(a) * 10], forward: [0, 0, -1], up: [0, 1, 0] });
      attChecksum += scene.attenuation(emitters[i]);
    }
    samplesUs[f] = (performance.now() - f0) * 1000;
  }
  const totalMs = performance.now() - t0;
  scene.clear();

  return {
    emitters: 32,
    frames,
    totalPoseAndAttenuationOps: frames * 33,
    attenuationChecksum: +attChecksum.toFixed(4),
    ...summarizeUs(samplesUs, totalMs, frames * 33),
  };
}

const report = {
  scope: 'Portable Runtime Core CPU microbenchmark on Node.js; excludes browser Web Audio render-quantum and mobile device hardware overhead',
  runtime: {
    node: process.version,
    platform: process.platform,
    arch: process.arch,
  },
  benchmarks: {
    rtpc_60hz_32_voices: await benchRtpc60Hz(),
    lru_retain_release_200_assets: await benchLru200Assets(),
    spatial_32_emitters_1000_frames: benchSpatial32Emitters(),
  },
};

await mkdir('reports', { recursive: true });
await writeFile('reports/bench-runtime.json', JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
