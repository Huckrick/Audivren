export type SceneCoverage = 'sphere' | 'upper' | 'lower';

export interface SceneLayers {
  grid: boolean;
  attenuation: boolean;
  rays: boolean;
  labels: boolean;
  axes: boolean;
}

export interface SceneListener {
  name: string;
  position: readonly [number, number, number];
  forward: readonly [number, number, number];
}

export interface SceneEmitter {
  id: number | string;
  name: string;
  position: readonly [number, number, number];
  forward?: readonly [number, number, number];
  refDistance?: number;
  maxDistance: number;
  coverage?: SceneCoverage;
  selected?: boolean;
  active?: boolean;
  hidden?: boolean;
}

export interface SceneSnapshot {
  scale: number;
  followListener?: boolean;
  listener: SceneListener | null;
  emitters: readonly SceneEmitter[];
  layers: SceneLayers;
}

export interface ProjectedLabel {
  key: string;
  kind: 'listener' | 'emitter';
  name: string;
  detail?: string;
  selected?: boolean;
  x: number;
  y: number;
  visible: boolean;
}

export interface SpatialViewport {
  readonly webgl: boolean;
  update(snapshot: SceneSnapshot): void;
  focus(position: readonly [number, number, number]): void;
  resetCamera(scale?: number): void;
  setCameraPreset(preset: 'iso' | 'top' | 'side'): void;
  dispose(): void;
}

export function createSpatialViewport(
  canvas: HTMLCanvasElement,
  options?: {
    labelOverlay?: HTMLElement | null;
    onSelectEmitter?: (id: number | string) => void;
  },
): SpatialViewport;
