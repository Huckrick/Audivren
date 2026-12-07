import { useEffect, useMemo, useRef, useState } from 'react';
import { createProfilerReceiver, isSpatialCapture } from '@audivren/host-web';
import type { SpatialCapture } from '@audivren/host-web';

type CapturedEmitter = SpatialCapture['emitters'][number];
type CapturedPose = NonNullable<SpatialCapture['listener']>;
import { Select } from './components.js';
import { IconCube, IconExternal, IconLayers, IconSearch, IconTarget } from './icons.js';
import type { Translate } from './localization.js';
import { SpatialViewport3D } from './spatial-viewport.js';
import type { SpatialViewportHandle } from './spatial-viewport.js';
import type { SceneCoverage, SceneLayers, SceneSnapshot } from './scene.js';

interface LiveCapture { frame: SpatialCapture; received: number }
type ViewLayout = 'split' | '3d' | '2d';

const lifetimeMs = 2000;
const preset = [5, 15, 30, 60, 120];
const format = (values: readonly number[]) => values.map((value) => value.toFixed(2)).join(' / ');

function emitterCoverage(emitter: CapturedEmitter): SceneCoverage {
  if (!emitter.cone || Math.abs(emitter.cone.outerDegrees - 180) >= 0.02) return 'sphere';
  const len = Math.hypot(...emitter.forward);
  if (len > 1e-6 && Math.abs(emitter.forward[1]) / len > 0.9999) {
    return emitter.forward[1] > 0 ? 'upper' : 'lower';
  }
  return 'sphere';
}

function relativeAzimuthDeg(listener: CapturedPose, emitterPos: readonly [number, number, number]): number {
  const dx = emitterPos[0] - listener.position[0];
  const dz = emitterPos[2] - listener.position[2];
  const horiz = Math.hypot(dx, dz);
  if (horiz < 1e-6) return 0;
  const fx = listener.forward[0];
  const fz = listener.forward[2];
  const fLen = Math.hypot(fx, fz);
  const nfx = fLen > 1e-6 ? fx / fLen : 0;
  const nfz = fLen > 1e-6 ? fz / fLen : -1;
  // Right vector in right-handed Y-up: forward x up = (-fz, 0, fx)
  const rx = -nfz;
  const rz = nfx;
  const forwardDot = dx * nfx + dz * nfz;
  const rightDot = dx * rx + dz * rz;
  return Math.round((Math.atan2(rightDot, forwardDot) * 180) / Math.PI);
}

export function GameObjectView({ previewUrl, t }: { previewUrl?: string; t: Translate }) {
  const [live, setLive] = useState<LiveCapture[]>([]);
  const [snapshot, setSnapshot] = useState<SpatialCapture>();
  const [selectedSession, setSelectedSession] = useState('');
  const [emitterId, setEmitterId] = useState(0);
  const [error, setError] = useState(false);
  const [viewLayout, setViewLayout] = useState<ViewLayout>('split');
  const [side, setSide] = useState(false);
  const [follow, setFollow] = useState(false);
  const [scale, setScale] = useState(30);
  const [query, setQuery] = useState('');
  const [hiddenIds, setHiddenIds] = useState<Record<number, boolean>>({});
  const [layers, setLayers] = useState<SceneLayers>({
    grid: true,
    attenuation: true,
    rays: true,
    labels: true,
    axes: true,
  });

  const fileInput = useRef<HTMLInputElement>(null);
  const viewportRef = useRef<SpatialViewportHandle>(null);

  useEffect(() => {
    const receiver = createProfilerReceiver();
    const unsubscribe = receiver.subscribe((message) => {
      if (message.kind !== 'metrics' || !isSpatialCapture(message.spatial)) return;
      const frame = message.spatial;
      const received = Date.now();
      setLive((items) => [{ frame, received }, ...items.filter((item) => item.frame.session !== frame.session)].slice(0, 8));
    });
    const timer = setInterval(() => {
      const threshold = Date.now() - lifetimeMs;
      setLive((items) => items.some((item) => item.received < threshold)
        ? items.filter((item) => item.received >= threshold)
        : items);
    }, 500);
    return () => { clearInterval(timer); unsubscribe(); receiver.dispose(); };
  }, []);

  const actualSource = live.find((item) => `live:${item.frame.session}` === selectedSession) ?? live[0];
  const frame = selectedSession === 'snapshot' && snapshot ? snapshot : actualSource?.frame ?? snapshot;
  const isLive = Boolean(frame && actualSource?.frame === frame);
  const emitters = frame?.emitters ?? [];
  const filteredEmitters = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? emitters.filter((e) => e.name.toLowerCase().includes(q) || String(e.id).includes(q)) : emitters;
  }, [emitters, query]);
  const selected = emitters.find((item) => item.id === emitterId) ?? emitters[0];
  const listener = frame?.listener ?? null;
  const origin = follow && listener ? listener.position : [0, 0, 0] as const;
  const scaleFactor = 103 / scale;
  const project = (xyz: readonly number[]) => side
    ? [(xyz[2]! - origin[2]) * scaleFactor, (origin[1] - xyz[1]!) * scaleFactor] as const
    : [(xyz[0]! - origin[0]) * scaleFactor, (xyz[2]! - origin[2]) * scaleFactor] as const;
  const [originX, originY] = project([0, 0, 0]);
  const [lx, ly] = listener ? project(listener.position) : [0, 0];
  const normalX = listener ? listener.forward[side ? 2 : 0] : 0;
  const normalY = listener ? (side ? -listener.forward[1] : listener.forward[2]) : 0;
  const facing = Math.max(Math.hypot(normalX, normalY), 1e-9);

  const toggleLayer = (key: keyof SceneLayers) => setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  const toggleVisibility = (id: number) => setHiddenIds((prev) => ({ ...prev, [id]: !prev[id] }));

  const sceneSnapshot = useMemo<SceneSnapshot>(() => ({
    scale,
    followListener: follow,
    listener: listener
      ? { name: listener.name, position: listener.position, forward: listener.forward }
      : null,
    emitters: emitters.map((em) => ({
      id: em.id,
      name: em.name,
      position: em.position,
      forward: em.forward,
      maxDistance: em.maxDistance,
      coverage: emitterCoverage(em),
      selected: em.id === selected?.id,
      hidden: Boolean(hiddenIds[em.id]),
    })),
    layers,
  }), [scale, follow, listener, emitters, selected?.id, hiddenIds, layers]);

  const selectedDistance = listener && selected
    ? Math.hypot(
      selected.position[0] - listener.position[0],
      selected.position[1] - listener.position[1],
      selected.position[2] - listener.position[2],
    )
    : null;
  const selectedAzimuth = listener && selected ? relativeAzimuthDeg(listener, selected.position) : null;

  return (
    <section className="game-object-view" aria-label={t('游戏对象平面视图', 'Game object map')}>
      {/* Single unified Wwise-style command strip */}
      <div className="spatial-toolbar gop-toolbar">
        <div className="button-row">
          <div className="segmented-pills" role="group" aria-label={t('视窗布局', 'Viewport layout')}>
            <button type="button" className={viewLayout === 'split' ? 'active' : ''} onClick={() => setViewLayout('split')}>
              {t('3D + 2D', '3D + 2D')}
            </button>
            <button type="button" className={viewLayout === '3d' ? 'active' : ''} onClick={() => setViewLayout('3d')}>
              {t('仅 3D', '3D Only')}
            </button>
            <button type="button" className={viewLayout === '2d' ? 'active' : ''} onClick={() => setViewLayout('2d')}>
              {t('仅 2D', '2D Only')}
            </button>
          </div>
          {viewLayout !== '3d' && (
            <div className="segmented-pills" role="group" aria-label={t('2D 投影平面', '2D projection plane')}>
              <button type="button" aria-pressed={!side} className={!side ? 'active' : ''} onClick={() => setSide(false)}>
                {t('俯视 X/Z 平面', 'Top view · X/Z')}
              </button>
              <button type="button" aria-pressed={side} className={side ? 'active' : ''} onClick={() => setSide(true)}>
                {t('侧视 Y/Z 平面', 'Side view · Y/Z')}
              </button>
            </div>
          )}
          <label className="check">
            <input type="checkbox" checked={follow} disabled={!listener} onChange={(e) => setFollow(e.target.checked)} />
            {t('跟随听者', 'Follow listener')}
          </label>
        </div>

        <div className="button-row gop-toolbar-right">
          <Select label={t('视图比例', 'View scale')} value={String(scale)} onChange={(value) => setScale(Number(value))}>
            {preset.map((distance) => <option key={distance} value={distance}>{distance} m</option>)}
          </Select>
          {(snapshot || live.length > 0) && (
            <Select
              label={t('捕获来源', 'Capture source')}
              value={frame === snapshot ? 'snapshot' : frame ? `live:${frame.session}` : ''}
              onChange={(value) => { setSelectedSession(value); setEmitterId(0); }}
            >
              {live.map((item) => (
                <option key={item.frame.session} value={`live:${item.frame.session}`}>
                  {item.frame.source} · {item.frame.session.slice(-6)}
                </option>
              ))}
              {snapshot && (
                <option value="snapshot">
                  {snapshot.source} · {t('已导入快照', 'Imported snapshot')}
                </option>
              )}
            </Select>
          )}
          {previewUrl && (
            <a className="btn compact blue" href={previewUrl} target="_blank" rel="noopener">
              <IconExternal size={12} /> {t('打开游戏预览', 'Open game preview')}
            </a>
          )}
          <button type="button" className="btn compact" onClick={() => fileInput.current?.click()}>
            {t('导入场景快照', 'Import scene snapshot')}
          </button>
          <input
            ref={fileInput}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (!file) return;
              try {
                if (file.size > 64 * 1024) throw new Error('SIZE_LIMIT');
                const data: unknown = JSON.parse(await file.text());
                if (!isSpatialCapture(data)) throw new Error('INVALID_CAPTURE');
                setSnapshot(data);
                setSelectedSession('snapshot');
                setEmitterId(0);
                setHiddenIds({});
                setError(false);
              } catch { setError(true); }
            }}
          />
        </div>
      </div>

      {/* Main Wwise Game Object Profiler Workspace: Visual Stage + Object List & Layers Sidebar */}
      <div className="gop-workspace">
        <div className={`gop-stage layout-${viewLayout}`}>
          {viewLayout !== '2d' && (
            <div className="gop-stage-3d">
              <SpatialViewport3D
                ref={viewportRef}
                snapshot={sceneSnapshot}
                onSelectEmitter={(id) => { if (typeof id === 'number') setEmitterId(id); }}
                {...(!frame
                  ? { emptyHint: t('打开同源游戏预览，或从游戏导入场景快照。', 'Open a same-origin game preview or import a scene snapshot from the game.') }
                  : {})}
                t={t}
              />
            </div>
          )}

          {viewLayout !== '3d' && (
            <div className="gop-stage-2d">
              <div className="gop-radar-header">
                <span>{side ? t('侧视 Y/Z 平面', 'Side view · Y/Z') : t('俯视 X/Z 平面', 'Top view · X/Z')}</span>
                <span className="mono">{scale} m</span>
              </div>
              <svg
                className="game-map spatial-plane"
                viewBox="-163 -118 326 236"
                preserveAspectRatio="xMidYMid meet"
                role="group"
                aria-label={t('游戏对象平面视图', 'Game object map')}
              >
                <defs>
                  <pattern
                    id="game-map-grid"
                    width="34.33"
                    height="34.33"
                    patternUnits="userSpaceOnUse"
                    x={originX % 34.33}
                    y={originY % 34.33}
                  >
                    <path d="M34.33 0H0V34.33" className="spatial-axis" />
                  </pattern>
                </defs>
                {layers.grid && <rect x="-163" y="-118" width="326" height="236" fill="url(#game-map-grid)" />}
                {layers.axes && <path className="spatial-axis" d={`M-163 ${originY}H163 M${originX} -118V118`} />}
                {layers.attenuation && selected && !hiddenIds[selected.id] && (() => {
                  const [x, y] = project(selected.position);
                  const r = Math.min(1e7, selected.maxDistance * scaleFactor);
                  const verticalCone = side && selected.cone && Math.abs(selected.cone.outerDegrees - 180) < 0.02 &&
                    Math.abs(selected.forward[1]) / Math.hypot(...selected.forward) > 0.9999;
                  return verticalCone
                    ? <path className="spatial-far" d={`M${x - r},${y} a${r},${r} 0 0 ${selected.forward[1] > 0 ? 1 : 0} ${2 * r},0 Z`} />
                    : <circle className="spatial-far" cx={x} cy={y} r={r} />;
                })()}
                {layers.rays && listener && selected && !hiddenIds[selected.id] && (
                  <line
                    className="spatial-connector"
                    x1={lx}
                    y1={ly}
                    x2={project(selected.position)[0]}
                    y2={project(selected.position)[1]}
                  />
                )}
                {emitters.filter((em) => !hiddenIds[em.id]).map((emitter) => {
                  const [x, y] = project(emitter.position);
                  const isSel = emitter.id === selected?.id;
                  const nearListener = listener && Math.hypot(x - lx, y - ly) < 28;
                  const labelX = nearListener && x < lx ? x - 11 : x + 11;
                  const labelAnchor = nearListener && x < lx ? 'end' : 'start';
                  return (
                    <g
                      key={emitter.id}
                      role="button"
                      tabIndex={0}
                      aria-label={emitter.name}
                      className="captured-emitter"
                      data-selected={isSel}
                      onClick={() => setEmitterId(emitter.id)}
                      onDoubleClick={() => viewportRef.current?.focus(emitter.position)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); setEmitterId(emitter.id); }
                      }}
                    >
                      <circle className="spatial-source" cx={x} cy={y} r={isSel ? 7 : 5} />
                      {layers.labels && <text x={labelX} y={y + 14} textAnchor={labelAnchor}>{emitter.name}</text>}
                    </g>
                  );
                })}
                {listener && (
                  <g data-game-listener="">
                    <path className="spatial-listener-heading" d={`M${lx},${ly}l${normalX * 22 / facing},${normalY * 22 / facing}`} />
                    <circle className="spatial-listener" cx={lx} cy={ly} r="7" />
                    {layers.labels && <text x={lx + 11} y={ly - 10}>{listener.name}</text>}
                  </g>
                )}
                <text x="-153" y="-102">{side ? '+Y / +Z' : '−Z / +X'}</text>
                <text x="152" y="105" textAnchor="end">{scale} m</text>
              </svg>
            </div>
          )}
        </div>

        {/* Right Column: Wwise Game Object List, Display Layers & Selected Object Telemetry */}
        <aside className="gop-sidebar game-map-inspector">
          <div className="gop-status-card">
            <div className="gop-status-head">
              <span className={`status-dot ${isLive ? '' : 'idle'}`} />
              <h3>
                {isLive
                  ? t('实时游戏数据', 'Live game data')
                  : frame
                    ? t('已导入快照', 'Imported snapshot')
                    : t('等待游戏数据', 'Waiting for game data')}
              </h3>
              <span className="wwise-count">{emitters.length}</span>
            </div>
            {error && <p className="error-text" role="alert">{t('无法读取场景快照', 'Could not read scene snapshot')}</p>}
          </div>

          {/* Display Layers Strip */}
          <div className="gop-section">
            <div className="gop-section-title">
              <IconLayers size={12} />
              <span>{t('显示图层', 'Display Layers')}</span>
            </div>
            <div className="layer-toggle-grid">
              {([
                ['grid', t('网格', 'Grid')],
                ['attenuation', t('衰减范围', 'Attenuation')],
                ['rays', t('连线', 'Rays')],
                ['labels', t('标签', 'Labels')],
                ['axes', t('坐标轴', 'Axes')],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`layer-pill ${layers[key] ? 'on' : ''}`}
                  aria-pressed={layers[key]}
                  onClick={() => toggleLayer(key)}
                >
                  <i className="layer-dot" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Registered Game Objects Hierarchy List */}
          <div className="gop-section gop-list-section">
            <div className="gop-section-title">
              <IconCube size={12} />
              <span>{t('游戏对象列表', 'Game Object List')}</span>
              <span className="wwise-count">{(listener ? 1 : 0) + emitters.length}</span>
            </div>

            {emitters.length > 3 && (
              <div className="gop-search">
                <IconSearch size={12} />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t('筛选游戏对象…', 'Filter game objects…')}
                  aria-label={t('筛选游戏对象', 'Filter game objects')}
                />
              </div>
            )}

            <div className="gop-object-list">
              {/* Listener Row */}
              <div className="gop-group-label">{t('听者', 'Listener')}</div>
              <div className={`gop-row listener ${listener ? 'active' : 'empty'}`}>
                <div className="gop-row-main">
                  <span className="gop-dot listener" />
                  <div className="gop-row-copy">
                    <strong>{listener?.name ?? t('听者', 'Listener')}</strong>
                    <span className="mono gop-coord" data-listener-coordinates="">
                      {listener ? `${format(listener.position)} m` : t('游戏未报告听者', 'No listener reported')}
                    </span>
                  </div>
                </div>
                {listener && (
                  <button
                    type="button"
                    className="gop-mini-btn"
                    title={t('聚焦听者', 'Focus listener')}
                    onClick={() => viewportRef.current?.focus(listener.position)}
                  >
                    <IconTarget size={12} />
                  </button>
                )}
              </div>

              {/* Emitters List */}
              <div className="gop-group-label">
                <span>{t('发声体', 'Emitter')}</span>
                <span>{filteredEmitters.length}</span>
              </div>
              {filteredEmitters.length > 0 ? (
                <div role="listbox" aria-label={t('游戏对象发声体列表', 'Game object emitters')} className="gop-emitter-rows">
                  {filteredEmitters.map((em) => {
                    const isSel = em.id === selected?.id;
                    const isHidden = Boolean(hiddenIds[em.id]);
                    const dist = listener
                      ? Math.hypot(
                        em.position[0] - listener.position[0],
                        em.position[1] - listener.position[1],
                        em.position[2] - listener.position[2],
                      )
                      : null;
                    return (
                      <div
                        key={em.id}
                        role="option"
                        tabIndex={0}
                        aria-selected={isSel}
                        className={`gop-row emitter ${isSel ? 'selected' : ''} ${isHidden ? 'muted-row' : ''}`}
                        onClick={() => setEmitterId(em.id)}
                        onDoubleClick={() => viewportRef.current?.focus(em.position)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); setEmitterId(em.id); }
                        }}
                      >
                        <div className="gop-row-main">
                          <span className={`gop-dot emitter ${isSel ? 'selected' : ''}`} />
                          <div className="gop-row-copy">
                            <strong>{em.name}</strong>
                            <small className="mono">
                              #{em.id} · {dist !== null ? `${dist.toFixed(2)} m` : `${em.maxDistance} m`}
                            </small>
                          </div>
                        </div>
                        <div className="gop-row-actions">
                          <button
                            type="button"
                            className="gop-mini-btn"
                            title={t('聚焦对象', 'Focus object')}
                            onClick={(e) => {
                              e.stopPropagation();
                              setEmitterId(em.id);
                              viewportRef.current?.focus(em.position);
                            }}
                          >
                            <IconTarget size={11} />
                          </button>
                          <button
                            type="button"
                            className={`gop-mini-btn ${isHidden ? 'off' : ''}`}
                            title={isHidden ? t('显示对象', 'Show object') : t('隐藏对象', 'Hide object')}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleVisibility(em.id);
                            }}
                          >
                            {isHidden ? '○' : '●'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="muted gop-empty-note">
                  {!frame
                    ? t('打开同源游戏预览，或从游戏导入场景快照。', 'Open a same-origin game preview or import a scene snapshot from the game.')
                    : t('未注册发声体', 'No emitters registered')}
                </p>
              )}
            </div>
          </div>

          {/* Selected Game Object Telemetry Readout */}
          {selected && (
            <div className="gop-section gop-telemetry">
              <div className="gop-section-title">
                <span>{selected.name}</span>
                <span className="mono">#{selected.id}</span>
              </div>
              <div className="gop-telemetry-grid">
                <div className="span-full">
                  <span>XYZ</span>
                  <strong className="mono">{format(selected.position)} m</strong>
                </div>
                <div>
                  <span>{t('距离范围', 'Distance range')}</span>
                  <strong className="mono">{selected.maxDistance} m</strong>
                </div>
                {selectedDistance !== null && (
                  <div>
                    <span>{t('距离', 'Distance')}</span>
                    <strong className="mono">{selectedDistance.toFixed(2)} m</strong>
                  </div>
                )}
                {selectedAzimuth !== null && (
                  <div>
                    <span>{t('相对方位', 'Rel. Azimuth')}</span>
                    <strong className="mono">{selectedAzimuth}°</strong>
                  </div>
                )}
                {selected.cone && (
                  <div>
                    <span>{t('发声覆盖', 'Emitter coverage')}</span>
                    <strong className="mono">{selected.cone.outerDegrees}°</strong>
                  </div>
                )}
              </div>
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}
