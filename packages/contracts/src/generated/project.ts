// Generated from protocol.schema.json; do not edit.

export type AuthoringSound =
  | {
      uuid: string;
      type: 'single';
      gainDb: number;
      pitchSemitones: number;
      assetId: string;
      /**
       * @maxItems 32
       */
      bindings?: AuthoringBinding[];
      busId?: string;
      maxInstances?: number;
      cooldownMs?: number;
      /**
       * @maxItems 32
       */
      stateOffsets?: AuthoringStateOffset[];
      [k: string]: unknown;
    }
  | {
      uuid: string;
      type: 'random';
      gainDb: number;
      pitchSemitones: number;
      /**
       * @minItems 1
       * @maxItems 10000
       */
      children: [string, ...string[]];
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
      bindings?: AuthoringBinding[];
      busId?: string;
      maxInstances?: number;
      cooldownMs?: number;
      /**
       * @maxItems 32
       */
      stateOffsets?: AuthoringStateOffset[];
      [k: string]: unknown;
    }
  | {
      uuid: string;
      type: 'sequence';
      gainDb: number;
      pitchSemitones: number;
      /**
       * @minItems 1
       * @maxItems 10000
       */
      children: [string, ...string[]];
      /**
       * @maxItems 32
       */
      bindings?: AuthoringBinding[];
      busId?: string;
      maxInstances?: number;
      cooldownMs?: number;
      /**
       * @maxItems 32
       */
      stateOffsets?: AuthoringStateOffset[];
      [k: string]: unknown;
    }
  | {
      uuid: string;
      type: 'layer';
      gainDb: number;
      pitchSemitones: number;
      /**
       * @minItems 1
       * @maxItems 10000
       */
      children: [string, ...string[]];
      /**
       * @maxItems 32
       */
      bindings?: AuthoringBinding[];
      busId?: string;
      maxInstances?: number;
      cooldownMs?: number;
      /**
       * @maxItems 32
       */
      stateOffsets?: AuthoringStateOffset[];
      [k: string]: unknown;
    }
  | {
      uuid: string;
      type: 'switch';
      gainDb: number;
      pitchSemitones: number;
      /**
       * @maxItems 32
       */
      bindings?: AuthoringBinding[];
      parameterId: string;
      /**
       * @minItems 1
       * @maxItems 10000
       */
      branches: [
        {
          value: string;
          soundId: string;
          [k: string]: unknown;
        },
        ...{
          value: string;
          soundId: string;
          [k: string]: unknown;
        }[]
      ];
      busId?: string;
      maxInstances?: number;
      cooldownMs?: number;
      /**
       * @maxItems 32
       */
      stateOffsets?: AuthoringStateOffset[];
      [k: string]: unknown;
    };
export type AuthoringAction =
  | {
      op: 'play';
      soundId: string;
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
      busId?: string;
      gainDb: number;
      fadeMs: number;
      delayMs?: number;
      after?: ActionTrigger;
      unwired?: boolean;
      [k: string]: unknown;
    }
  | {
      op: 'setState';
      parameterId: string;
      value: string;
      delayMs?: number;
      after?: ActionTrigger;
      unwired?: boolean;
      [k: string]: unknown;
    }
  | {
      op: 'setRTPC';
      parameterId: string;
      value: number;
      delayMs?: number;
      after?: ActionTrigger;
      unwired?: boolean;
      [k: string]: unknown;
    };
export type AuthoringParameter =
  | {
      uuid: string;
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
      uuid: string;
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
      uuid: string;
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

export interface AuthoringProject {
  schemaVersion: 1;
  projectId: string;
  settings: Settings;
  registry: IdRegistry;
  /**
   * @minItems 0
   * @maxItems 10000
   */
  workUnits: WorkUnit[];
  /**
   * @minItems 0
   * @maxItems 10000
   */
  assets: AuthoringAsset[];
  /**
   * @minItems 0
   * @maxItems 10000
   */
  sounds: AuthoringSound[];
  /**
   * @minItems 0
   * @maxItems 10000
   */
  events: AuthoringEvent[];
  /**
   * @minItems 0
   * @maxItems 10000
   */
  params: AuthoringParameter[];
  /**
   * @minItems 1
   * @maxItems 10000
   */
  buses: [AuthoringBus, ...AuthoringBus[]];
  /**
   * @minItems 0
   * @maxItems 10000
   */
  banks: AuthoringBank[];
  /**
   * @maxItems 10000
   */
  licenses?: LicenseRecord[];
  [k: string]: unknown;
}
export interface Settings {
  sampleRateHz: number;
  maxContainerDepth: number;
  [k: string]: unknown;
}
export interface IdRegistry {
  nextId: number;
  /**
   * @minItems 0
   * @maxItems 10000
   */
  entries: RegistryEntry[];
  [k: string]: unknown;
}
export interface RegistryEntry {
  uuid: string;
  id: number;
  deleted: boolean;
  [k: string]: unknown;
}
export interface WorkUnit {
  uuid: string;
  name: string;
  /**
   * @minItems 0
   * @maxItems 10000
   */
  objects: string[];
  /**
   * @minItems 0
   * @maxItems 10000
   */
  dependencies: string[];
  [k: string]: unknown;
}
export interface AuthoringAsset {
  uuid: string;
  path: string;
  sourceHash: string;
  channels: number;
  sampleRateHz: number;
  frames: number;
  loop: LoopRegion | null;
  loadPolicy: 'resident' | 'on-demand' | 'media';
  playbackMode: 'buffer' | 'media';
  qualityClass: 'critical-sfx' | 'ordinary-sfx' | 'critical-ambience' | 'music' | 'ui';
  licenseRef: string;
  trimDb: number;
  spatial?: boolean;
  [k: string]: unknown;
}
export interface LoopRegion {
  startFrame: number;
  endFrame: number;
  [k: string]: unknown;
}
export interface AuthoringBinding {
  parameterId: string;
  target: 'gain' | 'pitch' | 'filter';
  [k: string]: unknown;
}
export interface AuthoringStateOffset {
  parameterId: string;
  value: string;
  gainDb: number;
  [k: string]: unknown;
}
export interface Range {
  min: number;
  max: number;
  [k: string]: unknown;
}
export interface AuthoringEvent {
  uuid: string;
  uniqueName: string;
  /**
   * @minItems 1
   * @maxItems 10000
   */
  actions: [AuthoringAction, ...AuthoringAction[]];
  busId: string;
  priority: number;
  maxInstances: number;
  cooldownMs: number;
  gainDb?: number;
  pitchSemitones?: number;
  /**
   * @maxItems 32
   */
  bindings?: AuthoringBinding[];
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
export interface AuthoringBus {
  uuid: string;
  name: string;
  parentId: string | null;
  gainDb: number;
  mute: boolean;
  [k: string]: unknown;
}
export interface AuthoringBank {
  uuid: string;
  name: string;
  /**
   * @minItems 0
   * @maxItems 10000
   */
  entryEvents: string[];
  /**
   * @minItems 0
   * @maxItems 10000
   */
  dynamicKeep: string[];
  /**
   * @minItems 0
   * @maxItems 10000
   */
  dependencies: string[];
  budgetBytes: number;
  unloadPolicy: 'stop';
  [k: string]: unknown;
}
export interface LicenseRecord {
  id: string;
  name: string;
  rights: 'redistributable' | 'unreviewed' | 'prohibited';
  source: string;
  [k: string]: unknown;
}
