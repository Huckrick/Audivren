import { useEffect, useImperativeHandle, useRef, useState, forwardRef } from 'react';
import { createSpatialViewport } from './scene.js';
import type { SceneSnapshot, SpatialViewport } from './scene.js';
import type { Translate } from './localization.js';

export interface SpatialViewportHandle {
  focus(position: readonly [number, number, number]): void;
  resetCamera(scale?: number): void;
  setCameraPreset(preset: 'iso' | 'top' | 'side'): void;
}

export const SpatialViewport3D = forwardRef<SpatialViewportHandle, {
  snapshot: SceneSnapshot;
  emptyHint?: string;
  bottomHint?: string;
  onSelectEmitter?: (id: number | string) => void;
  onDragObject?: (target: 'emitter' | 'listener', position: readonly [number, number, number]) => void;
  onGroundClick?: (xz: readonly [number, number]) => void;
  t: Translate;
}>(function SpatialViewport3D({ snapshot, emptyHint, bottomHint, onSelectEmitter, onDragObject, onGroundClick, t }, ref) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<SpatialViewport | null>(null);
  const selectRef = useRef(onSelectEmitter);
  selectRef.current = onSelectEmitter;
  const dragRef = useRef(onDragObject);
  dragRef.current = onDragObject;
  const groundRef = useRef(onGroundClick);
  groundRef.current = onGroundClick;
  const [webglReady, setWebglReady] = useState(true);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const viewport = createSpatialViewport(canvas, {
      labelOverlay: overlayRef.current,
      onSelectEmitter: (id) => selectRef.current?.(id),
      ...(dragRef.current ? { onDragObject: (target, pos) => dragRef.current?.(target, pos) } : {}),
      ...(groundRef.current ? { onGroundClick: (xz) => groundRef.current?.(xz) } : {}),
    });
    viewportRef.current = viewport;
    setWebglReady(viewport.webgl);
    viewport.update(snapshot);
    return () => {
      viewport.dispose();
      viewportRef.current = null;
    };
  }, []);

  useEffect(() => {
    viewportRef.current?.update(snapshot);
  }, [snapshot]);

  useImperativeHandle(ref, () => ({
    focus: (position) => viewportRef.current?.focus(position),
    resetCamera: (scale) => viewportRef.current?.resetCamera(scale),
    setCameraPreset: (preset) => viewportRef.current?.setCameraPreset(preset),
  }), []);

  return (
    <div className="vp3d-shell" aria-label={t('3D 空间视窗', '3D Spatial Viewport')}>
      <canvas ref={canvasRef} className="vp3d-canvas" />
      <div ref={overlayRef} className="vp3d-labels" aria-hidden="true" />
      <div className="vp3d-hud-top">
        <span className="vp3d-badge">3D · WebGL</span>
        <div className="vp3d-cam-group">
          <button type="button" onClick={() => viewportRef.current?.setCameraPreset('iso')}>
            {t('透视', 'Iso')}
          </button>
          <button type="button" onClick={() => viewportRef.current?.setCameraPreset('top')}>
            {t('顶视', 'Top')}
          </button>
          <button type="button" onClick={() => viewportRef.current?.setCameraPreset('side')}>
            {t('侧视', 'Side')}
          </button>
          <button type="button" onClick={() => viewportRef.current?.resetCamera(snapshot.scale)}>
            {t('复位镜头', 'Reset Camera')}
          </button>
        </div>
      </div>
      <div className="vp3d-hud-bottom">
        <span>{bottomHint ?? t('左键拖动旋转 · 滚轮缩放 · 右键平移', 'Drag to orbit · Scroll to zoom · Right-drag to pan')}</span>
        <span className="mono">{snapshot.scale} m</span>
      </div>
      {!webglReady && (
        <div className="vp3d-empty-overlay">
          <span>{t('当前环境未启用 WebGL 3D 视窗，已使用同步 2D 平面视图。', 'WebGL 3D viewport is unavailable here; synchronized 2D planar map remains active.')}</span>
        </div>
      )}
      {webglReady && emptyHint && (
        <div className="vp3d-empty-overlay">
          <span>{emptyHint}</span>
        </div>
      )}
    </div>
  );
});
