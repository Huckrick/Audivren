import type { Id } from './host.js';
/** Host call descriptor derived from a selected RuntimeManifest media variant. */
export interface MusicAsset { id: Id; url: string; mime: string; bytes: number; targetHash: string; durationSec: number }
export type MusicMode = 'direct' | 'blob';
export type MusicState = 'Preparing' | 'Ready' | 'Playing' | 'Paused' | 'Stopping' | 'Stopped' | 'Released' | 'Failed';
