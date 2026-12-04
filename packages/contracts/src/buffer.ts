import type { Id, Result } from './host.js';

export type EventState = 'Created' | 'Preparing' | 'Playing' | 'Paused' | 'Stopping' | 'Ended' | 'Failed' | 'Cancelled';
/** Explicit M0 Buffer subset, not an authoring project or full Event IR. */
export interface BufferEvent {
  id: Id;
  assetId: Id;
  busId: Id;
  gainDb: number;
  rate: number;
  priority: number;
  maxInstances: number;
  cooldownMs: number;
  loop?: { startSec: number; endSec: number };
}
export interface EventHandle {
  readonly id: Id;
  state(): EventState;
  stop(fadeMs?: number): Result<void>;
}
export interface BufferAsset {
  id: Id;
  url: string;
  mime: string;
  maxBytes: number;
}
