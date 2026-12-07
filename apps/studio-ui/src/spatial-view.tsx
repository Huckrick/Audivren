import { useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { NumberField, Select } from './components.js';
import { LevelMeter } from './mixer-controls.js';
import type { Translate } from './localization.js';
import type { Audition } from './player.js';
import { listenerPose, RESET_SCENE_POSE, sceneDistance, sceneDistanceCurve, scenePreviewGain } from './preview-spatial.js';
import type { SourceDirection, SpatialAuditionState } from './preview-spatial.js';
import { toDecibels } from './preview-mixer.js';
import { SpatialViewport3D } from './spatial-viewport.js';
import type { SceneLayers, SceneSnapshot } from './scene.js';

type Handle = 'emitter' | 'listener' | 'range';
type StageView = '3d' | 'top' | 'side';
const scales = [5, 15, 30, 60, 120];
const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));
const tenth = (n: number) => Math.round(n * 10) / 10;

const AUDITION_LAYERS: SceneLayers = {
  grid: true,
  attenuation: true,
  rays: true,
  labels: true,
  axes: true,
};

function point(event: ReactPointerEvent<SVGSVGElement>) {
  const matrix = event.currentTarget.getScreenCTM();
  return matrix ? new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse()) : undefined;
}

function spatialRelAzimuthDeg(spatial: SpatialAuditionState): number {
  const dx = spatial.x - spatial.listenerX;
  const dz = spatial.z - spatial.listenerZ;
  if (Math.hypot(dx, dz) < 1e-6) return 0;
  const worldAzimuth = (Math.atan2(dx, -dz) * 180) / Math.PI;
  let rel = worldAzimuth - spatial.yawDeg;
  while (rel > 180) rel -= 360;
  while (rel < -180) rel += 360;
  return Math.round(rel);
}

export function SourceDirectionPad({ direction, onChange, t }: {
  direction: SourceDirection;
  onChange: (next: SourceDirection) => void;
  t: Translate;
}) {
  const change = (azimuth: number, elevation: number) =>
    onChange({ azimuth: clamp(Math.round(azimuth), -180, 180), elevation: clamp(Math.round(elevation), -90, 90) });
  const move = (event: ReactPointerEvent<SVGSVGElement>) => {
    const location = point(event);
    if (location) change(location.x * 180 / 120, -location.y * 90 / 53);
  };
  return (
    <svg
      className="direction-pad"
      viewBox="-150 -68 300 148"
      tabIndex={0}
      role="application"
      aria-label={t('素材方位与仰角编辑', 'Source direction and elevation editor')}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.focus();
        event.currentTarget.setPointerCapture(event.pointerId);
        move(event);
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) move(event);
      }}
      onKeyDown={(event) => {
        const delta = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, 5], ArrowDown: [0, -5] }[event.key];
        if (!delta) return;
        event.preventDefault();
        change(direction.azimuth + delta[0]!, direction.elevation + delta[1]!);
      }}
    >
      <rect className="spatial-axis" x="-120" y="-53" width="240" height="106" rx="4" />
      <path className="spatial-axis" d="M-120 0H120 M0 -53V53 M-60 -53V53 M60 -53V53" />
      {[-180, -90, 0, 90, 180].map((angle) => <text key={angle} x={angle * 2 / 3} y="69" textAnchor="middle">{angle}°</text>)}
      <text x="-128" y="-48" textAnchor="end">90°</text>
      <text x="-128" y="53" textAnchor="end">−90°</text>
      <path className="spatial-connector" d={`M${direction.azimuth * 2 / 3} 53V${-direction.elevation * 53 / 90}H-120`} />
      <circle className="spatial-source" cx={direction.azimuth * 2 / 3} cy={-direction.elevation * 53 / 90} r="6" />
    </svg>
  );
}

function ScenePlane({ spatial, listenerPlaced, plane, scale, handle, onSelect, onChange, t }: {
  spatial: SpatialAuditionState;
  listenerPlaced: boolean;
  plane: 'top' | 'side';
  scale: number;
  handle: Handle;
  onSelect: (handle: Handle) => void;
  onChange: (patch: Partial<SpatialAuditionState>) => void;
  t: Translate;
}) {
  const drag = useRef<{ id: number; target: Handle } | undefined>(undefined);
  const side = plane === 'side';
  const unit = 90 / scale;
  const sx = (side ? spatial.z : spatial.x) * unit;
  const sy = (side ? -spatial.y : spatial.z) * unit;
  const lx = (side ? spatial.listenerZ : spatial.listenerX) * unit;
  const ly = (side ? -spatial.listenerY : spatial.listenerZ) * unit;
  const radius = spatial.maxDistance * unit;
  const near = spatial.refDistance * unit;
  const direction = spatial.yawDeg * Math.PI / 180;
  const roundPosition = (value: number) => tenth(clamp(value, -120, 120));
  const move = (target: Handle, a: number, b: number) => {
    if (target === 'range') {
      onChange({ maxDistance: tenth(clamp(Math.hypot(a - sx, b - sy) / unit, spatial.refDistance, 120)) });
    } else if (target === 'listener') {
      onChange(side
        ? { listenerZ: roundPosition(a / unit), listenerY: roundPosition(-b / unit) }
        : { listenerX: roundPosition(a / unit), listenerZ: roundPosition(b / unit) });
    } else {
      onChange(side
        ? { z: roundPosition(a / unit), y: roundPosition(-b / unit) }
        : { x: roundPosition(a / unit), z: roundPosition(b / unit) });
    }
  };
  const outline = (r: number) => {
    if (!side || spatial.coverage === 'sphere') {
      return `M${sx - r},${sy} a${r},${r} 0 1 0 ${2 * r},0 a${r},${r} 0 1 0 ${-2 * r},0 Z`;
    }
    const clockwise = spatial.coverage === 'upper' ? 1 : 0;
    return `M${sx - r},${sy} a${r},${r} 0 0 ${clockwise} ${2 * r},0 Z`;
  };

  const handlesClose = listenerPlaced && Math.hypot(sx - lx, sy - ly) < 34;
  const emitterLabelX = handlesClose && sx < lx ? sx - 11 : sx + 11;
  const emitterLabelAnchor = handlesClose && sx < lx ? 'end' : 'start';
  const emitterLabelY = handlesClose && sy < ly ? sy - 10 : sy + 14;
  const listenerLabelX = handlesClose && lx <= sx ? lx - 11 : lx + 11;
  const listenerLabelAnchor = handlesClose && lx <= sx ? 'end' : 'start';
  const listenerLabelY = handlesClose && ly >= sy ? ly + 15 : ly - 10;

  return (
    <svg
      className="radar-stage spatial-plane"
      viewBox="-135 -108 270 216"
      preserveAspectRatio="xMidYMid meet"
      tabIndex={0}
      role="application"
      aria-label={side ? t('侧视 Y/Z 平面', 'Side view · Y/Z') : t('俯视 X/Z 平面', 'Top view · X/Z')}
      onPointerDown={(event) => {
        const position = point(event);
        if (event.button !== 0 || !position) return;
        const selected = (event.target as SVGElement).closest('[data-spatial-handle]')?.getAttribute('data-spatial-handle') as Handle | null;
        const target = selected ?? handle;
        onSelect(target);
        event.currentTarget.focus();
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { id: event.pointerId, target };
        if (!selected) move(target, position.x, position.y);
      }}
      onPointerMove={(event) => {
        const position = point(event);
        if (drag.current?.id === event.pointerId && position) move(drag.current.target, position.x, position.y);
      }}
      onLostPointerCapture={() => { drag.current = undefined; }}
      onKeyDown={(event) => {
        const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
        if (!delta) return;
        event.preventDefault();
        if (handle === 'range') {
          onChange({ maxDistance: tenth(clamp(spatial.maxDistance + (delta[0]! - delta[1]!) * scale / 30, spatial.refDistance, 120)) });
          return;
        }
        move(handle, (handle === 'listener' ? lx : sx) + delta[0]! * 3, (handle === 'listener' ? ly : sy) + delta[1]! * 3);
      }}
    >
      <path className="spatial-axis" d="M-135 0H135 M0 -108V108 M-90 -108V108 M90 -108V108 M-135 -90H135 M-135 90H135" />
      <path className="spatial-far" d={outline(radius)} />
      <path className="spatial-near" d={outline(near)} />
      {listenerPlaced && <line className="spatial-connector" x1={sx} y1={sy} x2={lx} y2={ly} />}
      {listenerPlaced && !side && (
        <line
          className="spatial-listener-heading"
          x1={lx}
          y1={ly}
          x2={lx + Math.sin(direction) * 23}
          y2={ly - Math.cos(direction) * 23}
        />
      )}
      <circle className="spatial-source" data-spatial-handle="emitter" data-selected={handle === 'emitter'} cx={sx} cy={sy} r="7" />
      {listenerPlaced && <circle className="spatial-listener" data-spatial-handle="listener" data-selected={handle === 'listener'} cx={lx} cy={ly} r="7" />}
      <rect className="spatial-range-handle" data-spatial-handle="range" data-selected={handle === 'range'} x={sx + radius - 4} y={sy - 4} width="8" height="8" rx="2" />
      <text x={emitterLabelX} y={emitterLabelY} textAnchor={emitterLabelAnchor}>{t('发声体', 'Emitter')}</text>
      {listenerPlaced && <text x={listenerLabelX} y={listenerLabelY} textAnchor={listenerLabelAnchor}>{t('听者', 'Listener')}</text>}
      <text x="-128" y="-94">{side ? '+Y / +Z' : '−Z / +X'}</text>
      <text x="125" y="98" textAnchor="end">{scale} m</text>
    </svg>
  );
}

function DistanceCurve({ spatial, range, listenerPlaced, t }: {
  spatial: SpatialAuditionState; range: number; listenerPlaced: boolean; t: Translate;
}) {
  const limit = Math.max(range, spatial.maxDistance);
  const toX = (distance: number) => 45 + 300 * distance / limit;
  const toY = (db: number) => 12 - clamp(db, -60, 0) * 1.35;
  const plot = sceneDistanceCurve(spatial, limit)
    .map((gain, index) => `${toX(index * limit / 80)},${toY(toDecibels(gain))}`).join(' ');
  return (
    <figure className="scene-distance-curve">
      <div className="curve-head-row">
        <figcaption>{t('场景距离衰减曲线', 'Scene Distance Attenuation Curve')}</figcaption>
        <span className="mono curve-range-badges">
          ref {spatial.refDistance}m · max {spatial.maxDistance}m · k={spatial.rolloff}
        </span>
      </div>
      <svg viewBox="0 0 362 118" role="img" aria-label={t('场景距离衰减曲线', 'Scene Distance Attenuation Curve')}>
        <path d="M45 12V93H345 M45 52.5H345 M120 12V93 M195 12V93 M270 12V93 M345 12V93" className="spatial-axis" />
        <line x1={toX(spatial.refDistance)} x2={toX(spatial.refDistance)} y1="12" y2="93" className="spatial-near" />
        <line x1={toX(spatial.maxDistance)} x2={toX(spatial.maxDistance)} y1="12" y2="93" className="spatial-connector" />
        <polyline points={plot} fill="none" stroke="var(--blue-700)" strokeWidth="2" />
        {listenerPlaced && (
          <circle
            cx={toX(Math.min(limit, sceneDistance(spatial)))}
            cy={toY(toDecibels(scenePreviewGain(spatial)))}
            r="4"
            className="spatial-listener"
          />
        )}
        <text x="7" y="15">0 dB</text>
        <text x="9" y="56">−30</text>
        <text x="9" y="96">−60</text>
        <text x="45" y="110">0 m</text>
        <text x="345" y="110" textAnchor="end">{limit} m</text>
      </svg>
    </figure>
  );
}

export function SpatialView({
  player,
  spatial,
  listenerPlaced,
  isPlaying,
  targetLabel,
  targetIsSpatial = true,
  onEnableTargetSpatial,
  eventPicker,
  onChange,
  onTogglePlay,
  rtpcPanel,
  t,
}: {
  player: Audition;
  spatial: SpatialAuditionState;
  listenerPlaced: boolean;
  isPlaying: boolean;
  targetLabel: string | undefined;
  targetIsSpatial?: boolean;
  onEnableTargetSpatial?: (() => void) | undefined;
  eventPicker?: ReactNode;
  onChange: (patch: Partial<SpatialAuditionState>) => void;
  onTogglePlay: () => void;
  rtpcPanel: ReactNode;
  t: Translate;
}) {
  const [stageView, setStageView] = useState<StageView>('3d');
  const [scale, setScale] = useState(30);
  const [handle, setHandle] = useState<Handle>('listener');
  const [panel, setPanel] = useState<'distance' | 'rtpc'>('distance');
  const activePanel = panel === 'rtpc' && !rtpcPanel ? 'distance' : panel;

  const sceneSnapshot = useMemo<SceneSnapshot>(() => {
    const lPose = listenerPose(spatial);
    return {
      scale,
      followListener: false,
      listener: listenerPlaced
        ? { name: t('听者', 'Listener'), position: lPose.position, forward: lPose.forward }
        : null,
      emitters: [{
        id: 'audition-emitter',
        name: targetLabel ?? t('发声体', 'Emitter'),
        position: [spatial.x, spatial.y, spatial.z],
        refDistance: spatial.refDistance,
        maxDistance: spatial.maxDistance,
        coverage: spatial.coverage,
        selected: true,
        active: isPlaying,
      }],
      layers: AUDITION_LAYERS,
    };
  }, [scale, spatial, listenerPlaced, targetLabel, isPlaying, t]);

  const relAzimuth = listenerPlaced ? spatialRelAzimuthDeg(spatial) : null;
  const inCoverage = !listenerPlaced || spatial.coverage === 'sphere'
    || (spatial.coverage === 'upper' ? spatial.listenerY >= spatial.y - 1e-4 : spatial.listenerY <= spatial.y + 1e-4);

  return (
    <div className="spatial-audition-shell">
      {/* Unified single-row audition command bar */}
      <div className="spatial-toolbar spatial-command-bar">
        <div className="button-row">
          {eventPicker}
          <button
            className={`btn compact ${isPlaying ? 'danger' : 'primary'}`}
            onClick={onTogglePlay}
            disabled={(!targetLabel || !listenerPlaced) && !isPlaying}
          >
            {isPlaying
              ? t('停止 3D 试听 (Space)', 'Stop 3D (Space)')
              : t('3D 试听 {target}（空格）', 'Audition {target} (Space)', { target: targetLabel ?? '' })}
          </button>
          <label className="check">
            <input type="checkbox" checked={spatial.loop} onChange={(event) => onChange({ loop: event.target.checked })} />
            {t('循环连续试听（便于拖动听声像）', 'Loop preview (drag live)')}
          </label>
        </div>
        <div className="button-row">
          <div className="segmented-pills" role="group" aria-label={t('空间算法', 'Spatial model')}>
            {(['hrtf', 'equalpower'] as const).map((model) => (
              <button
                key={model}
                type="button"
                className={spatial.model === model ? 'active' : ''}
                aria-pressed={spatial.model === model}
                onClick={() => onChange({ model })}
              >
                {model === 'hrtf' ? 'HRTF' : 'Equalpower'}
              </button>
            ))}
          </div>
          <button className="btn compact" onClick={() => onChange(RESET_SCENE_POSE)}>{t('复位位置', 'Reset Position')}</button>
        </div>
      </div>

      {targetLabel && !targetIsSpatial && (
        <div className="notice warning spatial-2d-notice">
          <span>
            {t(
              '当前事件关联的音频素材为默认 2D 资产（未开启 3D 开关），试听将按 2D 播放。',
              'Linked audio assets for this event are 2D (3D switch is off) and will audition in 2D.',
            )}
          </span>
          {onEnableTargetSpatial && (
            <button type="button" className="btn compact blue" onClick={onEnableTargetSpatial}>
              {t('开启素材 3D 开关', 'Enable 3D on Assets')}
            </button>
          )}
        </div>
      )}

      {/* Main 2-column Stage: Left = Hero 3D Viewport (with 2D Top/Side switch), Right = Distance Curve + Fixed Range Values / RTPC */}
      <div className="spatial-grid spatial-audition-grid">
        <section className="spatial-stage-panel spatial-stage-hero">
          <div className="spatial-panel-bar">
            <div className="segmented-pills" role="group" aria-label={t('视窗投影', 'Stage projection')}>
              <button type="button" className={stageView === '3d' ? 'active' : ''} aria-pressed={stageView === '3d'} onClick={() => setStageView('3d')}>
                {t('3D 视窗', '3D View')}
              </button>
              <button type="button" className={stageView === 'top' ? 'active' : ''} aria-pressed={stageView === 'top'} onClick={() => setStageView('top')}>
                {t('俯视 X/Z 平面', 'Top view · X/Z')}
              </button>
              <button type="button" className={stageView === 'side' ? 'active' : ''} aria-pressed={stageView === 'side'} onClick={() => setStageView('side')}>
                {t('侧视 Y/Z 平面', 'Side view · Y/Z')}
              </button>
            </div>
            <Select label={t('视图比例', 'View scale')} value={String(scale)} onChange={(value) => setScale(Number(value))}>
              {scales.map((meters) => <option key={meters} value={meters}>{meters} m</option>)}
            </Select>
          </div>

          <div className="spatial-plane-wrap">
            {stageView === '3d' ? (
              <div className="spatial-3d-wrap">
                <SpatialViewport3D
                  snapshot={sceneSnapshot}
                  bottomHint={t('拖动发声体/听者移位（按住 Shift 调高度 Y）· 空白处旋转视角', 'Drag emitter/listener on XZ (Shift for Y height) · Drag space to orbit')}
                  onDragObject={(target, [x, y, z]) => {
                    if (target === 'listener') onChange({ listenerX: x, listenerY: y, listenerZ: z });
                    else onChange({ x, y, z });
                  }}
                  onGroundClick={([gx, gz]) => {
                    if (!listenerPlaced) onChange({ listenerX: gx, listenerZ: gz });
                  }}
                  t={t}
                />
              </div>
            ) : (
              <ScenePlane
                spatial={spatial}
                listenerPlaced={listenerPlaced}
                plane={stageView}
                scale={scale}
                handle={handle}
                onSelect={setHandle}
                onChange={onChange}
                t={t}
              />
            )}
            {!listenerPlaced && (
              <p className="place-listener-hint">
                {t('在平面上点击放置试听听者。', 'Click the map to place the audition listener.')}
              </p>
            )}
          </div>

          <div className="spatial-panel-footer spatial-hero-footer">
            {stageView === '3d' ? (
              <div className="spatial-pose-strip mono">
                <span>
                  {t('发声体', 'Emitter')} ({spatial.x}, {spatial.y}, {spatial.z})
                </span>
                <span>
                  {t('听者', 'Listener')} {listenerPlaced ? `(${spatial.listenerX}, ${spatial.listenerY}, ${spatial.listenerZ})` : '—'}
                </span>
                {listenerPlaced && spatial.coverage !== 'sphere' && (
                  <span className={`chip ${inCoverage ? 'success' : 'warning'}`} style={{ height: 20, fontSize: 10 }}>
                    {inCoverage ? t('在半球覆盖内', 'In coverage') : t('半球背面静音', 'Outside hemisphere')}
                  </span>
                )}
              </div>
            ) : (
              <div className="button-row spatial-handle-picker">
                {([
                  ['emitter', t('发声体', 'Emitter')],
                  ['listener', t('听者', 'Listener')],
                  ['range', t('距离范围', 'Distance range')],
                ] as const).map(([id, label]) => (
                  <button key={id} className="btn compact" aria-pressed={handle === id} onClick={() => setHandle(id)}>
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Right Panel: Distance Curve + Fixed Range & Coverage Values directly beneath it, or RTPC Curves */}
        <section className="spatial-stage-panel">
          <div className="spatial-panel-bar">
            <div className="segmented-pills">
              <button type="button" className={activePanel === 'distance' ? 'active' : ''} aria-pressed={activePanel === 'distance'} onClick={() => setPanel('distance')}>
                {t('距离范围', 'Distance range')}
              </button>
              {rtpcPanel && (
                <button type="button" className={activePanel === 'rtpc' ? 'active' : ''} aria-pressed={activePanel === 'rtpc'} onClick={() => setPanel('rtpc')}>
                  {t('查看 RTPC 曲线', 'View RTPC Curves')}
                </button>
              )}
            </div>
          </div>

          <div className="spatial-right-body">
            {activePanel === 'distance' && (
              <div className="spatial-attenuation-panel">
                <DistanceCurve spatial={spatial} range={scale} listenerPlaced={listenerPlaced} t={t} />
                <div className="spatial-fixed-range-box">
                  <Select
                    label={t('发声覆盖', 'Emitter coverage')}
                    value={spatial.coverage}
                    onChange={(coverage) => onChange({ coverage: coverage as SpatialAuditionState['coverage'] })}
                  >
                    <option value="sphere">{t('球形', 'Full sphere')}</option>
                    <option value="upper">{t('上半球', 'Upper hemisphere')}</option>
                    <option value="lower">{t('下半球', 'Lower hemisphere')}</option>
                  </Select>
                  <div className="three-columns spatial-range-inputs">
                    <NumberField
                      label={t('参考距离', 'Reference distance')}
                      value={spatial.refDistance}
                      min={0.1}
                      max={spatial.maxDistance}
                      step={0.1}
                      unit="m"
                      onChange={(refDistance) => onChange({ refDistance })}
                    />
                    <NumberField
                      label={t('衰减距离上限', 'Falloff limit')}
                      value={spatial.maxDistance}
                      min={spatial.refDistance}
                      max={120}
                      step={0.1}
                      unit="m"
                      onChange={(maxDistance) => onChange({ maxDistance })}
                    />
                    <NumberField
                      label={t('滚降系数', 'Rolloff factor')}
                      value={spatial.rolloff}
                      min={0}
                      max={8}
                      step={0.1}
                      onChange={(rolloff) => onChange({ rolloff })}
                    />
                  </div>
                </div>
              </div>
            )}
            {rtpcPanel && (
              <div className="spatial-inspector-content" hidden={activePanel !== 'rtpc'}>
                {rtpcPanel}
              </div>
            )}
          </div>

          <div className="spatial-metrics-bar">
            <div>
              <span>{t('距离', 'Distance')}</span>
              <strong className="mono">{listenerPlaced ? `${sceneDistance(spatial).toFixed(2)} m` : '—'}</strong>
            </div>
            <div>
              <span>{t('Core 衰减', 'Core attenuation')}</span>
              <strong className="mono">{listenerPlaced ? `${toDecibels(scenePreviewGain(spatial)).toFixed(1)} dB` : '—'}</strong>
            </div>
            <div>
              <span>{t('相对方位', 'Rel. Azimuth')}</span>
              <strong className="mono">{relAzimuth !== null ? `${relAzimuth}°` : '—'}</strong>
            </div>
          </div>
        </section>
      </div>

      {/* Compact Orientation, Monitor Output & Exact Coordinates Deck */}
      <section className="section spatial-controls-deck">
        <div className="spatial-bottom-row">
          <label className="field spatial-yaw-field">
            <span>{t('听者朝向角 (Listener Yaw)', 'Listener Yaw')} <small className="mono">{spatial.yawDeg}°</small></span>
            <input
              type="range"
              min={-180}
              max={180}
              step={1}
              value={spatial.yawDeg}
              onChange={(event) => onChange({ yawDeg: Number(event.target.value) })}
            />
          </label>
          <div className="spatial-meter-box">
            <span className="spatial-meter-label">{t('监听输出', 'Monitor output')}</span>
            <LevelMeter player={player} active={isPlaying} name={t('监听输出', 'Monitor output')} t={t} />
          </div>
        </div>

        <details className="pose-fields">
          <summary>{t('精确坐标', 'Coordinates')}</summary>
          <div className="three-columns">
            {([
              ['x', t('声源 X (左/右)', 'Emitter X')],
              ['y', t('声源 Y (高度)', 'Emitter Y')],
              ['z', t('声源 Z (前/后)', 'Emitter Z')],
              ['listenerX', t('听者 X', 'Listener X')],
              ['listenerY', t('听者 Y', 'Listener Y')],
              ['listenerZ', t('听者 Z', 'Listener Z')],
            ] as const).map(([axis, label]) => (
              <NumberField
                key={axis}
                label={label}
                value={spatial[axis]}
                min={-120}
                max={120}
                step={0.1}
                unit="m"
                onChange={(next) => onChange({ [axis]: next })}
              />
            ))}
          </div>
        </details>
      </section>
    </div>
  );
}
