/**
 * Zero-server browser cross-tab telemetry bridge using BroadcastChannel.
 * Lets exported static Web/HTML5 games stream live Event/Voice/RTPC/Memory telemetry
 * directly into Audivren Studio's Profiler Mode with zero network server overhead.
 */
import type { SpatialCapture } from './spatial-capture.js';

export type TelemetryCategory = 'event' | 'voice' | 'rtpc' | 'state' | 'media' | 'error';

export interface TelemetryEventMessage {
  kind: 'event';
  source: string;
  tsMs: number;
  timeSec: number;
  category: TelemetryCategory;
  title: string;
  detail: string;
}

export interface TelemetryMetricsMessage {
  kind: 'metrics';
  source: string;
  tsMs: number;
  physicalVoices: number;
  logicalVoices: number;
  steadyPcm: number;
  peakManagedPcm: number;
  loadedBanks: number;
  sampleRateHz: number;
  spatial?: SpatialCapture;
}

export type TelemetryMessage = TelemetryEventMessage | TelemetryMetricsMessage;

export const DEFAULT_PROFILER_CHANNEL = 'audivren-profiler-v1';

export interface ProfilerSender {
  emitEvent(category: TelemetryCategory, title: string, detail: string, timeSec?: number): void;
  emitMetrics(metrics: Omit<TelemetryMetricsMessage, 'kind' | 'source' | 'tsMs'>): void;
  dispose(): void;
}

export interface ProfilerReceiver {
  subscribe(listener: (message: TelemetryMessage) => void): () => void;
  dispose(): void;
}

export function createProfilerSender(source: string, channelName = DEFAULT_PROFILER_CHANNEL): ProfilerSender {
  const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(channelName) : undefined;
  return {
    emitEvent(category, title, detail, timeSec = 0) {
      if (!channel) return;
      try {
        const msg: TelemetryEventMessage = { kind: 'event', source, tsMs: Date.now(), timeSec, category, title, detail };
        channel.postMessage(msg);
      } catch { /* Channel closed or unsupported. */ }
    },
    emitMetrics(metrics) {
      if (!channel) return;
      try {
        const msg: TelemetryMetricsMessage = { kind: 'metrics', source, tsMs: Date.now(), ...metrics };
        channel.postMessage(msg);
      } catch { /* Channel closed or unsupported. */ }
    },
    dispose() {
      try { channel?.close(); } catch { /* Already closed. */ }
    },
  };
}

export function createProfilerReceiver(channelName = DEFAULT_PROFILER_CHANNEL): ProfilerReceiver {
  const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(channelName) : undefined;
  const listeners = new Set<(message: TelemetryMessage) => void>();
  if (channel) {
    channel.onmessage = (ev: MessageEvent) => {
      const data = ev.data as Partial<TelemetryMessage> | null;
      if (!data || (data.kind !== 'event' && data.kind !== 'metrics') || typeof data.source !== 'string') return;
      for (const fn of listeners) fn(data as TelemetryMessage);
    };
  }
  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    dispose() {
      listeners.clear();
      try { channel?.close(); } catch { /* Already closed. */ }
    },
  };
}
