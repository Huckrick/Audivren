/** IDs are uint32 > 0. Physical handles are never reused in a session. */
export type Id = number;
export type Vec3 = readonly [number, number, number];
export interface Pose { position: Vec3; forward: Vec3; up: Vec3 }
export type ErrorCode = 'AUDIO_LOCKED' | 'BANK_NOT_LOADED' | 'UNKNOWN_ID'
  | 'INCOMPATIBLE_BUILD' | 'UNSUPPORTED_FEATURE' | 'DECODE_FAILED'
  | 'LOAD_FAILED' | 'CANCELLED' | 'VOICE_LIMIT' | 'INVALID_ARGUMENT'
  | 'INSTANCE_ENDED' | 'DISPOSED' | 'BUDGET_EXCEEDED' | 'BACKEND_FAILED'
  | 'ASSET_NOT_READY' | 'MEDIA_NOT_READY' | 'MEDIA_UNSUPPORTED' | 'MEDIA_TIMEOUT';
export interface AudioError { code: ErrorCode; detail?: string }
export type Result<T> = { ok: true; value: T } | { ok: false; error: AudioError };
export interface CancelToken {
  readonly cancelled: boolean;
  /** An already cancelled token notifies immediately. Returns an idempotent unsubscribe. */
  subscribe(callback: () => void): () => void;
}
export interface Clock {
  nowSec(): number;
  state(): 'running' | 'suspended' | 'closed';
}
export interface Scheduler {
  /** Control wakeup, never inline; not an audio clock. */
  wakeAfter(ms: number, callback: () => void): () => void;
}
export interface AssetProvider {
  /** Rejects with AudioError; no implicit fetch from event dispatch. */
  read(relativeUrl: string, maxBytes: number, token: CancelToken): Promise<Uint8Array>;
}
export interface CapabilityProfile {
  features: readonly string[];
  spatial: readonly ('equalpower' | 'hrtf')[];
  codecs: readonly string[];
  maxVoices: number;
  maxHrtfVoices: number;
}
export interface PlaySpec {
  assetId: Id; busId: Id; atSec: number; offsetSec: number;
  loop?: { startSec: number; endSec: number };
  gainDb: number; rate: number; fadeInMs?: number; emitterId?: Id; filterHz?: number;
}
export interface DecodedMeta { sampleRateHz: number; frames: number; channels: number; pcmBytes: number }
export interface AudioBackend {
  readonly clock: Clock;
  readonly capabilities: CapabilityProfile;
  unlock(): Promise<Result<void>>;
  /** One in-flight decode per asset ID. Logical cancellation must not reuse the ID until settled. */
  decode(id: Id, bytes: Uint8Array, mime: string): Promise<Result<DecodedMeta>>;
  releaseAsset(id: Id): void;
  createBus(id: Id, parentId: Id | null): Result<void>;
  setBusGain(id: Id, db: number, atSec: number, rampMs: number): void;
  start(voice: Id, spec: PlaySpec): Result<void>;
  /** Optional group capacity/readiness preflight; it creates no nodes. */
  preflight?(specs: readonly PlaySpec[]): Result<void>;
  stop(voice: Id, atSec: number, fadeMs: number): void;
  setVoiceGain(voice: Id, db: number, atSec: number, rampMs: number): void;
  setRate(voice: Id, rate: number, atSec: number, rampMs?: number): void;
  readonly filterControl?: FilterControl;
  readonly spatialControl?: SpatialControl;
  onEnded(callback: (voice: Id) => void): () => void;
  dispose(): Promise<void>;
}
export interface FilterControl {
  setFilter(voice: Id, hz: number, atSec: number, rampMs: number): Result<void>;
}
export interface SpatialControl {
  setListener(pose: Pose, atSec: number): Result<void>;
  setEmitter(id: Id, pose: Pose, atSec: number, attenuation: number): Result<void>;
  setEmitterAttenuation?(id: Id, attenuation: number, atSec: number): Result<void>;
  removeEmitter(id: Id): void;
}
export interface PreparationHandle { readonly id: Id; readonly generation: number; release(): void }
export interface MusicHandle { readonly id: Id; readonly generation: number }
export interface MediaCapabilityProfile { direct: boolean; blob: boolean; ordinaryLoop: boolean; seek: boolean }
/** Optional contract; native Media is a separate Web entry from WP03B. */
export interface MediaBackend {
  readonly capabilities: MediaCapabilityProfile;
  prepareMusic(assetId: Id, token: CancelToken): Promise<Result<MusicHandle>>;
  playMusic(handle: MusicHandle, options: { loop: boolean; fadeMs: number; gainDb?: number; busId?: Id }): Promise<Result<void>>;
  pauseMusic(handle: MusicHandle): Result<void>;
  stopMusic(handle: MusicHandle, fadeMs: number): Promise<Result<void>>;
  releaseMusic(handle: MusicHandle): void;
  setMusicGain?(handle: MusicHandle, db: number, rampMs: number): Result<void>;
  onMusicState?(callback: (handle: MusicHandle, state: import('./music.js').MusicState, error?: AudioError) => void): () => void;
  dispose(): Promise<void>;
  seekMusic?: (handle: MusicHandle, seconds: number) => Promise<Result<void>>;
}
