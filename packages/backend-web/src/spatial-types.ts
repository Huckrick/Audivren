import type { Id, Result, SpatialControl } from '@audivren/contracts';
/** Internal Web backend extension; DOM stays outside portable contracts/Core. */
export interface WebSpatialExtension extends SpatialControl {
  readonly maxHrtfVoices: number;
  preflight?(emitters: readonly Id[]): Result<void>;
  connectVoice(voice: Id, emitter: Id, input: AudioNode, output: AudioNode): Result<() => void>;
  inspect(): { panners: number; distanceGains: number; emitters: number; hrtfVoices: number };
  dispose(): void;
}
