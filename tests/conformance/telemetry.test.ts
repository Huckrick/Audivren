import { describe, expect, it } from 'vitest';
import { createProfilerReceiver, createProfilerSender, DEFAULT_PROFILER_CHANNEL } from '../../packages/host-web/src/telemetry.js';
import type { TelemetryMessage } from '../../packages/host-web/src/telemetry.js';
import type { EmitterConfig, Pose, SpatialRuntimeControl } from '../../packages/contracts/src/index.js';
import { createSpatialTracker, isSpatialCapture } from '../../packages/host-web/src/spatial-capture.js';

describe('host-web BroadcastChannel profiler telemetry', () => {
  it('delivers event and metrics messages across sender and receiver and cleans up on dispose', () => {
    const channels = new Map<string, Set<MockBroadcastChannel>>();
    class MockBroadcastChannel {
      name: string;
      onmessage: ((ev: MessageEvent) => void) | null = null;
      closed = false;
      constructor(name: string) {
        this.name = name;
        let peers = channels.get(name);
        if (!peers) {
          peers = new Set();
          channels.set(name, peers);
        }
        peers.add(this);
      }
      postMessage(data: unknown) {
        if (this.closed) throw new Error('Channel closed');
        for (const peer of channels.get(this.name) ?? []) {
          if (peer !== this && !peer.closed && peer.onmessage) {
            peer.onmessage({ data } as MessageEvent);
          }
        }
      }
      close() {
        this.closed = true;
        channels.get(this.name)?.delete(this);
      }
    }

    const prev = globalThis.BroadcastChannel;
    globalThis.BroadcastChannel = MockBroadcastChannel as unknown as typeof BroadcastChannel;
    try {
      const received: TelemetryMessage[] = [];
      const receiver = createProfilerReceiver(DEFAULT_PROFILER_CHANNEL);
      const sender = createProfilerSender('TestGame', DEFAULT_PROFILER_CHANNEL);
      const unsub = receiver.subscribe((m) => received.push(m));

      sender.emitEvent('event', 'POST', 'sfx.jump', 1.25);
      sender.emitMetrics({
        physicalVoices: 3,
        logicalVoices: 4,
        steadyPcm: 65536,
        peakManagedPcm: 131072,
        loadedBanks: 2,
        sampleRateHz: 48000,
      });

      expect(received).toHaveLength(2);
      expect(received[0]).toMatchObject({ kind: 'event', source: 'TestGame', category: 'event', title: 'POST', detail: 'sfx.jump', timeSec: 1.25 });
      expect(received[1]).toMatchObject({ kind: 'metrics', source: 'TestGame', physicalVoices: 3, logicalVoices: 4, loadedBanks: 2 });

      unsub();
      sender.emitEvent('voice', 'STOP', 'ignored');
      expect(received).toHaveLength(2);

      sender.dispose();
      receiver.dispose();
      expect(channels.get(DEFAULT_PROFILER_CHANNEL)?.size ?? 0).toBe(0);
    } finally {
      globalThis.BroadcastChannel = prev;
    }
  });

  it('degrades safely to no-op when BroadcastChannel is undefined', () => {
    const prev = globalThis.BroadcastChannel;
    // @ts-expect-error testing runtime absence of BroadcastChannel
    globalThis.BroadcastChannel = undefined;
    try {
      const sender = createProfilerSender('Headless');
      const receiver = createProfilerReceiver();
      const unsub = receiver.subscribe(() => {});
      expect(() => sender.emitEvent('event', 'NOOP', 'safe')).not.toThrow();
      expect(() =>
        sender.emitMetrics({
          physicalVoices: 0,
          logicalVoices: 0,
          steadyPcm: 0,
          peakManagedPcm: 0,
          loadedBanks: 0,
          sampleRateHz: 48000,
        }),
      ).not.toThrow();
      unsub();
      sender.dispose();
      receiver.dispose();
    } finally {
      globalThis.BroadcastChannel = prev;
    }
  });
});

it('reports only accepted game poses and drops removed emitters from valid snapshots', () => {
  const control: SpatialRuntimeControl = {
    createEmitter: () => ({ ok: true, value: 43 }),
    setEmitter: () => ({ ok: true, value: undefined }),
    setListener: (pose) => Number.isFinite(pose.position[0])
      ? { ok: true, value: undefined } : { ok: false, error: { code: 'INVALID_ARGUMENT' } },
    removeEmitter: () => {},
  };
  const tracker = createSpatialTracker(control, 'Test game', 'session-42');
  const config: EmitterConfig = { model: 'hrtf', refDistance: 1, maxDistance: 30, rolloff: 1 };
  const pose: Pose = { position: [7, 2, -3], forward: [1, 0, 0], up: [0, 1, 0] };
  tracker.control.createEmitter(config);
  tracker.control.setListener({ ...pose, position: [NaN, 0, 0] });
  expect(tracker.capture()).toMatchObject({ listener: null, emitters: [] });

  tracker.control.setEmitter(43, pose);
  tracker.nameEmitter(43, 'Torch');
  tracker.control.setListener({ ...pose, position: [10, 4, 12] });
  tracker.nameListener('Player camera');
  const frame = tracker.capture();
  expect(isSpatialCapture(frame)).toBe(true);
  expect(frame.listener).toMatchObject({ name: 'Player camera', position: [10, 4, 12] });
  expect(frame.emitters).toMatchObject([{ id: 43, name: 'Torch', position: [7, 2, -3], maxDistance: 30 }]);
  expect(isSpatialCapture({ ...frame, emitters: [...frame.emitters, ...frame.emitters] })).toBe(false);
  tracker.control.removeEmitter(43);
  expect(tracker.capture().emitters).toEqual([]);
  tracker.clear();
  expect(tracker.capture().listener).toBeNull();
});
