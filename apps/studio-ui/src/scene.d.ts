import type { WorldObject } from '@audivren/adapter-three';
export function createScene(canvas: HTMLCanvasElement): {
  listener: WorldObject;
  emitter: WorldObject;
  move(x: number, z: number, y?: number, yawDeg?: number): void;
  dispose(): void;
};
