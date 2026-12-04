import { expect, it, vi } from 'vitest';
import { WebAudioBackend } from '../../packages/backend-web/src/web-audio.js';
import { GainAutomation, dbToAmplitude } from '../../packages/backend-web/src/gain.js';
import { WebVoiceFilters } from '../../packages/backend-web/src/filters.js';
import { WebSpatialAudio } from '../../packages/backend-web/src/spatial.js';
import { attachPageLifecycle } from '../../packages/host-web/src/lifecycle.js';
import { ManualScheduler } from '../support/virtual-time.js';

import { FakeAudioContext } from '../support/fake-audio-context.js';

function withFakeAudioContext<T>(fn: () => Promise<T> | T): Promise<T> {
  const prev = (globalThis as { AudioContext?: unknown }).AudioContext;
  (globalThis as { AudioContext?: unknown }).AudioContext = FakeAudioContext;
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      if (prev === undefined) delete (globalThis as { AudioContext?: unknown }).AudioContext;
      else (globalThis as { AudioContext?: unknown }).AudioContext = prev;
    });
}

it('dbToAmplitude enforces -120 dB exact silence floor and +36 dB ceiling', () => {
  expect(dbToAmplitude(-120)).toBe(0);
  expect(dbToAmplitude(-180)).toBe(0);
  expect(dbToAmplitude(0)).toBe(1);
  expect(dbToAmplitude(-6)).toBeCloseTo(10 ** (-6 / 20), 10);
  expect(dbToAmplitude(36)).toBeCloseTo(10 ** (36 / 20), 10);
  expect(dbToAmplitude(99)).toBeCloseTo(10 ** (36 / 20), 10);
});

it('GainAutomation uses cancelAndHoldAtTime for back-to-back ramps and linearly interpolates fallback when unsupported', () => {
  const ctx = new FakeAudioContext({ initialState: 'running' });

  // 1. Native cancelAndHoldAtTime path (when at <= now + 0.015)
  ctx.currentTime = 1.1;
  const nativeNode = ctx.createGain(true);
  const nativeCalls = ctx.startedGains.at(-1)!;
  const autoNative = new GainAutomation(nativeNode);
  autoNative.set(0.2, 1.0, 200);
  autoNative.set(0.8, 1.1, 100);
  expect(nativeCalls.some((c) => c.op === 'cancelAndHoldAtTime' && c.args[0] === 1.1)).toBe(true);
  expect(nativeCalls.at(-1)!.op).toBe('linearRampToValueAtTime');
  expect(nativeCalls.at(-1)!.args[0]).toBe(0.8);
  expect(nativeCalls.at(-1)!.args[1]).toBeCloseTo(1.2, 10);

  // 2. Fallback path without cancelAndHoldAtTime (interpolates midpoint 0.6 at t=1.1!)
  const fallbackNode = ctx.createGain(false);
  const fallbackCalls = ctx.startedGains.at(-1)!;
  const autoFallback = new GainAutomation(fallbackNode);
  autoFallback.set(0.2, 1.0, 200);
  autoFallback.set(0.8, 1.1, 100);
  expect(fallbackCalls.some((c) => c.op === 'cancelScheduledValues' && c.args[0] === 1.1)).toBe(true);
  const holdRamp = fallbackCalls.find((c) => c.op === 'linearRampToValueAtTime' && c.args[1] === 1.1);
  expect(holdRamp).toBeDefined();
  expect(holdRamp!.args[0]).toBeCloseTo(0.6, 8);
});

it('WebAudioBackend unlock bounds hanging resume(), skips unused BiquadFilterNode, smooths setRate, and shortens active stop fade', async () => {
  await withFakeAudioContext(async () => {
    const scheduler = new ManualScheduler();

    // 1. Hanging resume returns bounded AUDIO_LOCKED instead of hanging forever
    const hanging = new FakeAudioContext({ resumeHangs: true });
    const backendHanging = new WebAudioBackend(scheduler, {
      context: hanging as unknown as AudioContext,
      unlockTimeoutMs: 25,
    });
    const unlockPromise = backendHanging.unlock();
    scheduler.advance(30);
    expect(await unlockPromise).toMatchObject({ ok: false, error: { code: 'AUDIO_LOCKED' } });
    await backendHanging.dispose();

    // 2. Lazy filter allocation + smoothed setRate + stop fade shortening
    const fake = new FakeAudioContext();
    const backend = new WebAudioBackend(scheduler, {
      context: fake as unknown as AudioContext,
      filters: (c) => new WebVoiceFilters(c),
    });
    const unlocked = await backend.unlock();
    expect(unlocked.ok).toBe(true);
    // 1-frame scratch unlock source was created during unlock
    expect(fake.bufferSourcesCreated).toBe(1);

    expect(backend.createBus(1, null).ok).toBe(true);
    const decoded = await backend.decode(101, new Uint8Array(64), 'audio/wav');
    expect(decoded.ok).toBe(true);

    // Voice 1 without filterHz -> ZERO BiquadFilterNode allocated!
    const started1 = backend.start(1, {
      assetId: 101,
      busId: 1,
      atSec: 0,
      gainDb: 0,
      rate: 1,
      offsetSec: 0,
      fadeInMs: 0,
    });
    expect(started1.ok).toBe(true);
    expect(fake.biquadCreated).toBe(0);

    // setRate with rampMs smooths playbackRate transition via linearRampToValueAtTime
    backend.setRate(1, 1.5, 0.05, 15);
    const voiceRateCalls = fake.startedRates.at(-1)!;
    expect(voiceRateCalls.some((c) => c.op === 'linearRampToValueAtTime' && c.args[0] === 1.5)).toBe(true);

    // Shortening an active stop fade updates gain ramp cleanly
    backend.stop(1, 0.1, 500);
    backend.stop(1, 0.12, 10);
    const voiceGainCalls = fake.startedGains.at(-1)!;
    const ramps = voiceGainCalls.filter((c) => c.op === 'linearRampToValueAtTime');
    expect(ramps.length).toBeGreaterThanOrEqual(2);
    expect(ramps.at(-1)!.args[1]).toBeCloseTo(0.13, 6);

    // Voice 2 WITH filterHz allocates exactly 1 BiquadFilterNode!
    const started2 = backend.start(2, {
      assetId: 101,
      busId: 1,
      atSec: 0,
      gainDb: 0,
      rate: 1,
      offsetSec: 0,
      fadeInMs: 0,
      filterHz: 1200,
    });
    expect(started2.ok).toBe(true);
    expect(fake.biquadCreated).toBe(1);

    await backend.dispose();
  });
});

it('WebSpatialAudio updates emitter attenuation in O(voices_on_emitter) via voicesByEmitter index', () => {
  const fake = new FakeAudioContext({ initialState: 'running' });
  const spatial = new WebSpatialAudio(fake as unknown as AudioContext);
  expect(spatial.addEmitter(1, 'equalpower').ok).toBe(true);

  const input = fake.createGain();
  const output = fake.createGain();
  const conn = spatial.connectVoice(10, 1, input, output);
  expect(conn.ok).toBe(true);
  if (!conn.ok) return;
  expect(fake.panners).toHaveLength(1);
  const distGainCalls = fake.startedGains.at(-1)!;

  const updated = spatial.setEmitterAttenuation(1, 0.25, 0.05);
  expect(updated.ok).toBe(true);
  expect(distGainCalls.some((c) => c.op === 'linearRampToValueAtTime' && c.args[0] === 0.25)).toBe(true);

  conn.value();
  spatial.dispose();
});

it('attachPageLifecycle pauses when hidden and resumes only when system-paused (respecting user pause)', () => {
  let visibilityState: DocumentVisibilityState = 'visible';
  const docListeners = new Map<string, Set<() => void>>();

  const fakeDoc = {
    get visibilityState() {
      return visibilityState;
    },
    addEventListener(type: string, fn: () => void) {
      let set = docListeners.get(type);
      if (!set) docListeners.set(type, (set = new Set()));
      set.add(fn);
    },
    removeEventListener(type: string, fn: () => void) {
      docListeners.get(type)?.delete(fn);
    },
  } as unknown as Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>;

  const ctx = new FakeAudioContext({ initialState: 'running' });
  let handleState = 'Playing';
  const handle = {
    state: () => handleState,
    pause: vi.fn(() => {
      handleState = 'Paused';
    }),
    resume: vi.fn(() => {
      handleState = 'Playing';
    }),
  };
  const userPausedHandle = {
    state: () => 'Paused',
    pause: vi.fn(),
    resume: vi.fn(),
  };

  const detach = attachPageLifecycle(
    { activeHandles: () => [handle, userPausedHandle], context: ctx as unknown as AudioContext },
    { target: fakeDoc },
  );

  // 1. Running -> hidden: pauses ONLY active Playing handle + suspends running context
  visibilityState = 'hidden';
  for (const fn of docListeners.get('visibilitychange') ?? []) fn();
  expect(handle.pause).toHaveBeenCalledTimes(1);
  expect(userPausedHandle.pause).toHaveBeenCalledTimes(0);
  expect(ctx.suspend).toHaveBeenCalledTimes(1);

  // 2. Visible: resumes ONLY system-paused handle + context (NEVER resumes user-paused handle!)
  visibilityState = 'visible';
  for (const fn of docListeners.get('visibilitychange') ?? []) fn();
  expect(handle.resume).toHaveBeenCalledTimes(1);
  expect(userPausedHandle.resume).toHaveBeenCalledTimes(0);
  expect(ctx.resume).toHaveBeenCalledTimes(1);

  detach();
  expect(docListeners.get('visibilitychange')?.size ?? 0).toBe(0);
});
