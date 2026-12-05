import { useEffect, useRef, useState } from 'react';
import { createProfilerReceiver, isSpatialCapture } from '@audivren/host-web';
import type { SpatialCapture } from '@audivren/host-web';
import { Select } from './components.js';
import type { Translate } from './localization.js';

interface LiveCapture { frame: SpatialCapture; received: number }
const lifetimeMs = 2000;
const preset = [5, 15, 30, 60, 120];
const format = (values: readonly number[]) => values.map((value) => value.toFixed(2)).join(' / ');

export function GameObjectView({ previewUrl, t }: { previewUrl?: string; t: Translate }) {
  const [live, setLive] = useState<LiveCapture[]>([]);
  const [snapshot, setSnapshot] = useState<SpatialCapture>();
  const [selectedSession, setSelectedSession] = useState('');
  const [emitterId, setEmitterId] = useState(0);
  const [error, setError] = useState(false);
  const [side, setSide] = useState(false);
  const [follow, setFollow] = useState(false);
  const [scale, setScale] = useState(30);
  const fileInput = useRef<HTMLInputElement>(null);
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
  const selected = frame?.emitters.find((item) => item.id === emitterId) ?? frame?.emitters[0];
  const listener = frame?.listener;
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

  return <section className="game-object-view" aria-label={t('游戏对象平面视图', 'Game object map')}>
    <div className="spatial-toolbar">
      <div className="button-row">
        <button className="btn compact" aria-pressed={!side} onClick={() => setSide(false)}>{t('俯视 X/Z 平面', 'Top view · X/Z')}</button>
        <button className="btn compact" aria-pressed={side} onClick={() => setSide(true)}>{t('侧视 Y/Z 平面', 'Side view · Y/Z')}</button>
        <label className="check"><input type="checkbox" checked={follow} disabled={!listener} onChange={(e) => setFollow(e.target.checked)} />
          {t('跟随听者', 'Follow listener')}
        </label>
      </div>
      <div className="button-row">
        <Select label={t('视图比例', 'View scale')} value={String(scale)} onChange={(value) => setScale(Number(value))}>
          {preset.map((distance) => <option key={distance} value={distance}>{distance} m</option>)}
        </Select>
        {(snapshot || live.length > 0) && <Select label={t('捕获来源', 'Capture source')}
          value={frame === snapshot ? 'snapshot' : frame ? `live:${frame.session}` : ''} onChange={(value) => { setSelectedSession(value); setEmitterId(0); }}>
          {live.map((item) => <option key={item.frame.session} value={`live:${item.frame.session}`}>{item.frame.source} · {item.frame.session.slice(-6)}</option>)}
          {snapshot && <option value="snapshot">{snapshot.source} · {t('已导入快照', 'Imported snapshot')}</option>}
        </Select>}
        {previewUrl && <a className="btn compact" href={previewUrl} target="_blank" rel="noopener">{t('打开游戏预览', 'Open game preview')}</a>}
        <button className="btn compact" onClick={() => fileInput.current?.click()}>{t('导入场景快照', 'Import scene snapshot')}</button>
        <input ref={fileInput} type="file" accept=".json,application/json" hidden onChange={async (e) => {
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
            setError(false);
          } catch { setError(true); }
        }} />
      </div>
    </div>
    <div className="game-map-content">
      <svg className="game-map spatial-plane" viewBox="-163 -118 326 236" role="group" aria-label={t('游戏对象平面视图', 'Game object map')}>
        <defs>
          <pattern id="game-map-grid" width="34.33" height="34.33" patternUnits="userSpaceOnUse"
            x={originX % 34.33} y={originY % 34.33}>
            <path d="M34.33 0H0V34.33" className="spatial-axis" />
          </pattern>
        </defs>
        <rect x="-163" y="-118" width="326" height="236" fill="url(#game-map-grid)" />
        <path className="spatial-axis" d={`M-163 ${originY}H163 M${originX} -118V118`} />
        {selected && (() => {
          const [x, y] = project(selected.position);
          const r = Math.min(1e7, selected.maxDistance * scaleFactor);
          const verticalCone = side && selected.cone && Math.abs(selected.cone.outerDegrees - 180) < 0.02 &&
            Math.abs(selected.forward[1]) / Math.hypot(...selected.forward) > 0.9999;
          return verticalCone
            ? <path className="spatial-far" d={`M${x - r},${y} a${r},${r} 0 0 ${selected.forward[1] > 0 ? 1 : 0} ${2 * r},0 Z`} />
            : <circle className="spatial-far" cx={x} cy={y} r={r} />;
        })()}
        {listener && selected && <line className="spatial-connector" x1={lx} y1={ly} x2={project(selected.position)[0]} y2={project(selected.position)[1]} />}
        {frame?.emitters.map((emitter) => {
          const [x, y] = project(emitter.position);
          return <g key={emitter.id} role="button" tabIndex={0} aria-label={emitter.name}
            className="captured-emitter" data-selected={emitter.id === selected?.id}
            onClick={() => setEmitterId(emitter.id)} onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setEmitterId(emitter.id); }
            }}>
            <circle className="spatial-source" cx={x} cy={y} r={emitter.id === selected?.id ? 7 : 5} />
            <text x={x + 11} y={y + 13}>{emitter.name}</text>
          </g>;
        })}
        {listener && <g data-game-listener="">
          <path className="spatial-listener-heading" d={`M${lx},${ly}l${normalX * 22 / facing},${normalY * 22 / facing}`} />
          <circle className="spatial-listener" cx={lx} cy={ly} r="7" />
          <text x={lx + 11} y={ly - 9}>{listener.name}</text>
        </g>}
        <text x="-153" y="-102">{side ? '+Y / +Z' : '−Z / +X'}</text>
        <text x="152" y="105" textAnchor="end">{scale} m</text>
      </svg>
      <aside className="game-map-inspector section">
        <h3>{isLive ? t('实时游戏数据', 'Live game data') : frame ? t('已导入快照', 'Imported snapshot') : t('等待游戏数据', 'Waiting for game data')}</h3>
        {!frame && <p className="muted">{t('打开同源游戏预览，或从游戏导入场景快照。', 'Open a same-origin game preview or import a scene snapshot from the game.')}</p>}
        {error && <p className="error-text" role="alert">{t('无法读取场景快照', 'Could not read scene snapshot')}</p>}
        <div className="object-coordinates">
          <strong>{listener?.name ?? t('听者', 'Listener')}</strong>
          <span className="mono" data-listener-coordinates="">{listener ? `${format(listener.position)} m` : t('游戏未报告听者', 'No listener reported')}</span>
        </div>
        {frame && frame.emitters.length > 0 && <Select label={t('发声体', 'Emitter')} value={String(selected?.id)}
          onChange={(value) => setEmitterId(Number(value))}>
          {frame.emitters.map((emitter) => <option key={emitter.id} value={emitter.id}>{emitter.name}</option>)}
        </Select>}
        {selected && <div className="metadata">
          <div>XYZ<strong>{format(selected.position)} m</strong></div>
          <div>{t('距离范围', 'Distance range')}<strong>{selected.maxDistance} m</strong></div>
          {listener && <div>{t('距离', 'Distance')}<strong>{Math.hypot(...selected.position.map((p, i) => p - listener.position[i]!)).toFixed(2)} m</strong></div>}
          {selected.cone && <div>{t('发声覆盖', 'Emitter coverage')}<strong>{selected.cone.outerDegrees}°</strong></div>}
        </div>}
      </aside>
    </div>
  </section>;
}
