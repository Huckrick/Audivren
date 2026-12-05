export { FetchAssetProvider } from './fetch-assets.js';
export { WebScheduler } from './scheduler.js';
export { assetRoot, resolveAssetURL } from './asset-url.js';
export { readRuntimeDocuments } from './documents.js';
export { attachPageLifecycle } from './lifecycle.js';
export type { PageAudioTarget, PageLifecycleOptions } from './lifecycle.js';
export { createProfilerSender, createProfilerReceiver, DEFAULT_PROFILER_CHANNEL } from './telemetry.js';
export { createSpatialTracker, isSpatialCapture } from './spatial-capture.js';
export type { SpatialCapture } from './spatial-capture.js';
export type {
  TelemetryCategory,
  TelemetryEventMessage,
  TelemetryMetricsMessage,
  TelemetryMessage,
  ProfilerSender,
  ProfilerReceiver,
} from './telemetry.js';
