// Generated from protocol.schema.json; do not edit.

export type RuntimeSound =
  | {
      id: number;
      type: 'single';
      gainDb: number;
      pitchSemitones: number;
      assetId: number;
      /**
       * @maxItems 32
       */
      bindings?: RuntimeBinding[];
      busId?: number;
      maxInstances?: number;
      cooldownMs?: number;
      /**
       * @maxItems 32
       */
      stateOffsets?: RuntimeStateOffset[];
      [k: string]: unknown;
    }
  | {
      id: number;
      type: 'random';
      gainDb: number;
      pitchSemitones: number;
      /**
       * @minItems 1
       * @maxItems 10000
       */
      children: [number, ...number[]];
      /**
       * @minItems 1
       * @maxItems 10000
       */
      weights: [number, ...number[]];
      noRepeat: boolean;
      randomGainDb: Range;
      randomPitchSemitones: Range;
      /**
       * @maxItems 32
       */
      bindings?: RuntimeBinding[];
      busId?: number;
      maxInstances?: number;
      cooldownMs?: number;
      /**
       * @maxItems 32
       */
      stateOffsets?: RuntimeStateOffset[];
      [k: string]: unknown;
    }
  | {
      id: number;
      type: 'sequence';
      gainDb: number;
      pitchSemitones: number;
      /**
       * @minItems 1
       * @maxItems 10000
       */
      children: [number, ...number[]];
      /**
       * @maxItems 32
       */
      bindings?: RuntimeBinding[];
      busId?: number;
      maxInstances?: number;
      cooldownMs?: number;
      /**
       * @maxItems 32
       */
      stateOffsets?: RuntimeStateOffset[];
      [k: string]: unknown;
    }
  | {
      id: number;
      type: 'layer';
      gainDb: number;
      pitchSemitones: number;
      /**
       * @minItems 1
       * @maxItems 10000
       */
      children: [number, ...number[]];
      /**
       * @maxItems 32
       */
      bindings?: RuntimeBinding[];
      busId?: number;
      maxInstances?: number;
      cooldownMs?: number;
      /**
       * @maxItems 32
       */
      stateOffsets?: RuntimeStateOffset[];
      [k: string]: unknown;
    }
  | {
      id: number;
      type: 'switch';
      gainDb: number;
      pitchSemitones: number;
      /**
       * @maxItems 32
       */
      bindings?: RuntimeBinding[];
      parameterId: number;
      /**
       * @minItems 1
       * @maxItems 10000
       */
      branches: [
        {
          value: string;
          soundId: number;
          [k: string]: unknown;
        },
        ...{
          value: string;
          soundId: number;
          [k: string]: unknown;
        }[]
      ];
      busId?: number;
      maxInstances?: number;
      cooldownMs?: number;
      /**
       * @maxItems 32
       */
      stateOffsets?: RuntimeStateOffset[];
      [k: string]: unknown;
    };
export type RuntimeAction =
  | {
      op: 'play';
      soundId: number;
      loop?: boolean;
      delayMs?: number;
      fadeInMs?: number;
      after?: ActionTrigger;
      unwired?: boolean;
      [k: string]: unknown;
    }
  | {
      op: 'delay';
      ms: number;
      [k: string]: unknown;
    }
  | {
      op: 'stopSelf';
      fadeMs: number;
      delayMs?: number;
      after?: ActionTrigger;
      unwired?: boolean;
      [k: string]: unknown;
    }
  | {
      op: 'setGain';
      target: 'bus' | 'instance';
      busId?: number;
      gainDb: number;
      fadeMs: number;
      delayMs?: number;
      after?: ActionTrigger;
      unwired?: boolean;
      [k: string]: unknown;
    }
  | {
      op: 'setState';
      parameterId: number;
      value: string;
      delayMs?: number;
      after?: ActionTrigger;
      unwired?: boolean;
      [k: string]: unknown;
    }
  | {
      op: 'setRTPC';
      parameterId: number;
      value: number;
      delayMs?: number;
      after?: ActionTrigger;
      unwired?: boolean;
      [k: string]: unknown;
    };
export type RuntimeParameter =
  | {
      id: number;
      name: string;
      type: 'state';
      scope: 'global' | 'emitter' | 'instance';
      smoothingMs: number;
      default: string;
      /**
       * @minItems 1
       * @maxItems 10000
       */
      values: [string, ...string[]];
      [k: string]: unknown;
    }
  | {
      id: number;
      name: string;
      type: 'switch';
      scope: 'global' | 'emitter' | 'instance';
      smoothingMs: number;
      default: string;
      /**
       * @minItems 1
       * @maxItems 10000
       */
      values: [string, ...string[]];
      [k: string]: unknown;
    }
  | {
      id: number;
      name: string;
      type: 'rtpc';
      scope: 'global' | 'emitter' | 'instance';
      smoothingMs: number;
      default: number;
      range: Range;
      unit: string;
      /**
       * @minItems 2
       * @maxItems 10000
       */
      curve: [CurvePoint, CurvePoint, ...CurvePoint[]];
      [k: string]: unknown;
    };

export interface RuntimeManifest {
  schemaVersion: 1;
  runtimeRange: string;
  buildId: string;
  /**
   * @minItems 0
   * @maxItems 10000
   */
  requiredFeatures: string[];
  idMapVersion: number;
  /**
   * @minItems 0
   * @maxItems 10000
   */
  mediaVariants: string[];
  /**
   * @minItems 0
   * @maxItems 10000
   */
  assets: RuntimeAsset[];
  /**
   * @minItems 0
   * @maxItems 10000
   */
  sounds: RuntimeSound[];
  /**
   * @minItems 0
   * @maxItems 10000
   */
  events: RuntimeEvent[];
  /**
   * @minItems 0
   * @maxItems 10000
   */
  params: RuntimeParameter[];
  /**
   * @minItems 1
   * @maxItems 10000
   */
  buses: [RuntimeBus, ...RuntimeBus[]];
  /**
   * @minItems 0
   * @maxItems 10000
   */
  banks: BankReference[];
  [k: string]: unknown;
}
export interface RuntimeAsset {
  id: number;
  targetHash: string;
  channels: number;
  sampleRateHz: number;
  frames: number;
  loop: LoopRegion | null;
  loadPolicy: 'resident' | 'on-demand' | 'media';
  playbackMode: 'buffer' | 'media';
  /**
   * @minItems 1
   * @maxItems 10000
   */
  variants: [MediaVariant, ...MediaVariant[]];
  trimDb?: number;
  spatial?: boolean;
  [k: string]: unknown;
}
export interface LoopRegion {
  startFrame: number;
  endFrame: number;
  [k: string]: unknown;
}
export interface MediaVariant {
  url: string;
  mime: string;
  bytes: number;
  codec: string;
  [k: string]: unknown;
}
export interface RuntimeBinding {
  parameterId: number;
  target: 'gain' | 'pitch' | 'filter';
  [k: string]: unknown;
}
export interface RuntimeStateOffset {
  parameterId: number;
  value: string;
  gainDb: number;
  [k: string]: unknown;
}
export interface Range {
  min: number;
  max: number;
  [k: string]: unknown;
}
export interface RuntimeEvent {
  id: number;
  uniqueName: string;
  /**
   * @minItems 1
   * @maxItems 10000
   */
  actions: [RuntimeAction, ...RuntimeAction[]];
  busId: number;
  priority: number;
  maxInstances: number;
  cooldownMs: number;
  gainDb?: number;
  pitchSemitones?: number;
  /**
   * @maxItems 32
   */
  bindings?: RuntimeBinding[];
  [k: string]: unknown;
}
export interface ActionTrigger {
  index: number;
  on: 'start' | 'end';
  [k: string]: unknown;
}
export interface CurvePoint {
  input: number;
  output: number;
  [k: string]: unknown;
}
export interface RuntimeBus {
  id: number;
  name: string;
  parentId: number | null;
  gainDb: number;
  mute: boolean;
  [k: string]: unknown;
}
export interface BankReference {
  id: number;
  url: string;
  buildId: string;
  [k: string]: unknown;
}
