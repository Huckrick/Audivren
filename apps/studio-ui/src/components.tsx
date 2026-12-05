import { evaluateCurve as interpolateCurve } from '@audivren/runtime-core';
import { useEffect, useRef, useState } from 'react';
import type {
  DragEvent as ReactDragEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  ReactNode,
  RefObject,
} from 'react';
import { createScene } from './scene.js';
import type { Audition, SpatialAuditionState } from './player.js';
import { RESET_SCENE_POSE, SCENE_ATTENUATION, sceneDistance, sceneDistanceGain } from './preview-spatial.js';
import type { Peaks } from './host.js';
import type { MenuItem } from './interactions.js';

export type { Translate } from './localization.js';
import type { Translate } from './localization.js';

/** Isolated transport clock updating its own DOM text at ~10fps ONLY while active (0 root App re-renders!). */
export function TransportClock({ player, active }: { player: Audition; active: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const write = () => {
      el.textContent = `${(player.context?.currentTime ?? 0).toFixed(2)}s`;
    };
    write();
    if (!active) return;
    const timer = window.setInterval(write, 100);
    return () => window.clearInterval(timer);
  }, [player, active]);
  return (
    <span ref={ref} className="transport-clock-pill">
      0.00s
    </span>
  );
}

function useElementSize(ref: RefObject<HTMLElement | null>, fallbackW: number, fallbackH: number) {
  const [size, setSize] = useState({ w: fallbackW, h: fallbackH });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.max(120, Math.round(rect.width));
      const h = Math.max(48, Math.round(rect.height));
      setSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

export function NumberField({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  unit = '',
}: {
  label: string;
  value: number;
  onChange(v: number): void;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
}) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  return (
    <label className="field">
      <span>
        {label}
        {unit && <small>{unit}</small>}
      </span>
      <input
        aria-label={label}
        type="number"
        value={text}
        min={min}
        max={max}
        step={step}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          const n = Number(text);
          if (
            text.trim() &&
            Number.isFinite(n) &&
            (min === undefined || n >= min) &&
            (max === undefined || n <= max)
          ) {
            onChange(n);
          } else {
            setText(String(value));
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
      />
    </label>
  );
}

export function TextField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange(v: string): void;
}) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <label className="field">
      <span>{label}</span>
      <input
        aria-label={label}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          if (text.trim()) onChange(text.trim());
          else setText(value);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
      />
    </label>
  );
}

export function Select({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange(v: string): void;
  children: ReactNode;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {children}
      </select>
    </label>
  );
}

export function Waveform({
  peaks,
  loop,
  totalFrames,
  onLoopChange,
}: {
  peaks: Peaks | undefined;
  loop?: { startFrame: number; endFrame: number } | null;
  totalFrames?: number;
  onLoopChange?: (next: { startFrame: number; endFrame: number }) => void;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const { w: wrapW } = useElementSize(wrapRef, 720, 68);
  const svgW = Math.max(180, wrapW - 44);
  const svgH = 68;
  const frames = totalFrames ?? peaks?.frames ?? 1;
  const [draftLoop, setDraftLoop] = useState<{ startFrame: number; endFrame: number } | null>(null);
  const draggingHandle = useRef<'start' | 'end' | null>(null);

  const activeLoop = draftLoop ?? loop ?? null;
  const loopStartX = activeLoop && frames > 0 ? (activeLoop.startFrame / frames) * svgW : null;
  const loopEndX = activeLoop && frames > 0 ? (activeLoop.endFrame / frames) * svgW : null;

  const updateHandleFromPointer = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!draggingHandle.current || !activeLoop || frames <= 1) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const frame = Math.round(ratio * frames);
    if (draggingHandle.current === 'start') {
      setDraftLoop({
        startFrame: Math.max(0, Math.min(activeLoop.endFrame - 1, frame)),
        endFrame: activeLoop.endFrame,
      });
    } else {
      setDraftLoop({
        startFrame: activeLoop.startFrame,
        endFrame: Math.min(frames, Math.max(activeLoop.startFrame + 1, frame)),
      });
    }
  };

  return (
    <div className="waveform" ref={wrapRef}>
      {peaks ? (
        peaks.channels.map((channel, ch) => (
          <div className="waveform-channel" key={ch}>
            <span className="channel-name">{peaks.channels.length === 1 ? 'M' : ch === 0 ? 'L' : 'R'}</span>
            <svg
              width={svgW}
              height={svgH}
              viewBox={`0 0 ${svgW} ${svgH}`}
              aria-label={`Waveform ${ch + 1}`}
              style={{ cursor: activeLoop && onLoopChange ? 'ew-resize' : 'default' }}
              onPointerDown={(e) => {
                if (!activeLoop || !onLoopChange || frames <= 1) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * svgW;
                const distStart = loopStartX !== null ? Math.abs(x - loopStartX) : Infinity;
                const distEnd = loopEndX !== null ? Math.abs(x - loopEndX) : Infinity;
                draggingHandle.current = distStart <= distEnd ? 'start' : 'end';
                e.currentTarget.setPointerCapture(e.pointerId);
                updateHandleFromPointer(e);
              }}
              onPointerMove={(e) => {
                if (draggingHandle.current) updateHandleFromPointer(e);
              }}
              onPointerUp={() => {
                if (draggingHandle.current && draftLoop && onLoopChange) {
                  onLoopChange(draftLoop);
                }
                draggingHandle.current = null;
                setDraftLoop(null);
              }}
              onPointerCancel={() => {
                draggingHandle.current = null;
                setDraftLoop(null);
              }}
            >
              <line x1="0" x2={svgW} y1={svgH / 2} y2={svgH / 2} stroke="rgb(255 255 255 / 0.08)" strokeWidth="1" />
              {loopStartX !== null && loopEndX !== null && (
                <>
                  <rect
                    x={loopStartX}
                    y="0"
                    width={Math.max(2, loopEndX - loopStartX)}
                    height={svgH}
                    fill="rgb(47 155 255 / 0.12)"
                  />
                  <line x1={loopStartX} x2={loopStartX} y1="0" y2={svgH} stroke="#66b7ff" strokeDasharray="4 3" strokeWidth="1.5" />
                  <line x1={loopEndX} x2={loopEndX} y1="0" y2={svgH} stroke="#66b7ff" strokeDasharray="4 3" strokeWidth="1.5" />
                  <rect x={Math.max(0, loopStartX - 4)} y="0" width="8" height="10" rx="2" fill="#66b7ff" />
                  <rect x={Math.min(svgW - 8, loopEndX - 4)} y="0" width="8" height="10" rx="2" fill="#66b7ff" />
                </>
              )}
              {channel.map(([lo, hi], i) => {
                const x = ((i + 0.5) / Math.max(1, channel.length)) * svgW;
                const mid = svgH / 2;
                const amp = svgH * 0.44;
                const y1 = mid - Math.min(1, Math.max(0, hi)) * amp;
                const y2 = mid - Math.max(-1, Math.min(0, lo)) * amp;
                return (
                  <line
                    key={i}
                    x1={x}
                    x2={x}
                    y1={y1}
                    y2={Math.max(y1 + 1, y2)}
                    stroke="#3ea6ff"
                    strokeWidth={Math.max(1, Math.min(3, (svgW / Math.max(1, channel.length)) * 0.72))}
                  />
                );
              })}
            </svg>
          </div>
        ))
      ) : (
        <p className="muted" style={{ textAlign: 'center', padding: '18px 0' }}>
          —
        </p>
      )}
    </div>
  );
}

export function VirtualRows<T extends { uuid: string }>({
  items,
  selected,
  render,
  onSelect,
  onDoubleClick,
  onContextMenu,
  onDragStart,
}: {
  items: T[];
  selected: string;
  render(v: T): ReactNode;
  onSelect(v: T): void;
  onDoubleClick?: (v: T) => void;
  onContextMenu?: (e: ReactMouseEvent, v: T) => void;
  onDragStart?: (e: ReactDragEvent, v: T) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(0);
  const [height, setHeight] = useState(460);
  const row = 50;

  useEffect(() => {
    const observer = new ResizeObserver(([e]) => {
      if (e) setHeight(e.contentRect.height);
    });
    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);

  const start = Math.max(0, Math.floor(top / row) - 3);
  const end = Math.min(items.length, Math.ceil((top + height) / row) + 3);

  return (
    <div className="virtual-list" ref={ref} onScroll={(e) => setTop(e.currentTarget.scrollTop)}>
      <div style={{ height: items.length * row, position: 'relative' }}>
        {items.slice(start, end).map((v, n) => (
          <button
            key={v.uuid}
            draggable={Boolean(onDragStart)}
            className={`tree-row ${selected === v.uuid ? 'selected' : ''}`}
            style={{ top: (start + n) * row, height: row - 4 }}
            onClick={() => onSelect(v)}
            onDoubleClick={() => onDoubleClick?.(v)}
            onContextMenu={(e) => {
              if (onContextMenu) {
                e.preventDefault();
                e.stopPropagation();
                onContextMenu(e, v);
              }
            }}
            onDragStart={(e) => onDragStart?.(e, v)}
          >
            {render(v)}
          </button>
        ))}
      </div>
    </div>
  );
}

export function evaluateCurve(points: { input: number; output: number }[], input: number): number {
  return interpolateCurve([...points].sort((a,b) => a.input-b.input),input);
}

export function RtpcCurveChart({
  curve,
  minInput,
  maxInput,
  previewInput,
  unit,
  onCommitCurve,
  onOpenMenu,
  t,
}: {
  curve: { input: number; output: number }[];
  minInput: number;
  maxInput: number;
  previewInput: number;
  unit: string;
  onCommitCurve?: (next: { input: number; output: number }[]) => void;
  onOpenMenu?: (x: number, y: number, items: MenuItem[]) => void;
  t: Translate;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const { w: rawW } = useElementSize(boxRef, 600, 210);
  const svgW = Math.max(260, rawW - 20);
  const svgH = 210;
  const padL = 42;
  const padR = 18;
  const padT = 18;
  const padB = 26;
  const plotW = Math.max(100, svgW - padL - padR);
  const plotH = Math.max(60, svgH - padT - padB);
  const [draft, setDraft] = useState<{ input: number; output: number }[] | null>(null);
  const dragIndex = useRef<number | null>(null);
  const active = draft ?? curve;

  const indexed = active.map((pt, index) => ({ ...pt, index })).sort((a, b) => a.input - b.input);
  const rawMinY = Math.min(...indexed.map((v) => v.output));
  const rawMaxY = Math.max(...indexed.map((v) => v.output));
  const padY = Math.max(2, (rawMaxY - rawMinY) * 0.12);
  const minY = rawMinY - padY;
  const maxY = rawMaxY + padY;
  const ySpan = Math.max(0.001, maxY - minY);
  const xSpan = Math.max(0.001, maxInput - minInput);
  const toX = (n: number) => padL + ((n - minInput) / xSpan) * plotW;
  const toY = (n: number) => padT + plotH - ((n - minY) / ySpan) * plotH;
  const fromClient = (svg: SVGSVGElement, clientX: number, clientY: number) => {
    const rect = svg.getBoundingClientRect();
    const vx = ((clientX - rect.left) / Math.max(1, rect.width)) * svgW;
    const vy = ((clientY - rect.top) / Math.max(1, rect.height)) * svgH;
    const input = Math.max(minInput, Math.min(maxInput, minInput + ((vx - padL) / plotW) * xSpan));
    const output = minY + ((padT + plotH - vy) / plotH) * ySpan;
    return {
      input: Math.round(input * 100) / 100,
      output: Math.round(output * 100) / 100,
    };
  };

  const linePoints = indexed.map((v) => `${toX(v.input).toFixed(1)},${toY(v.output).toFixed(1)}`).join(' ');
  const areaPath =
    indexed.length > 0
      ? `M ${toX(indexed[0]!.input).toFixed(1)},${(padT + plotH).toFixed(1)} ` +
        indexed.map((v) => `L ${toX(v.input).toFixed(1)},${toY(v.output).toFixed(1)}`).join(' ') +
        ` L ${toX(indexed.at(-1)!.input).toFixed(1)},${(padT + plotH).toFixed(1)} Z`
      : '';
  const clamped = Math.min(maxInput, Math.max(minInput, previewInput));
  const evalOut = evaluateCurve(indexed, clamped);

  return (
    <div className="curve-box" ref={boxRef}>
      <svg
        width={svgW}
        height={svgH}
        viewBox={`0 0 ${svgW} ${svgH}`}
        aria-label={t("RTPC 曲线", "RTPC curve")}
        onPointerMove={(e) => {
          if (dragIndex.current === null) return;
          const pt = fromClient(e.currentTarget, e.clientX, e.clientY);
          const next = (draft ?? curve).map((item, idx) => (idx === dragIndex.current ? pt : item));
          setDraft(next);
        }}
        onPointerUp={() => {
          if (dragIndex.current !== null && draft && onCommitCurve) {
            onCommitCurve([...draft].sort((a, b) => a.input - b.input));
          }
          dragIndex.current = null;
          setDraft(null);
        }}
        onPointerCancel={() => {
          dragIndex.current = null;
          setDraft(null);
        }}
        onContextMenu={(e) => {
          if (!onOpenMenu || !onCommitCurve) return;
          e.preventDefault();
          const pt = fromClient(e.currentTarget, e.clientX, e.clientY);
          onOpenMenu(e.clientX, e.clientY, [
            {
              label: t("在此处添加控制点（{x}, {y}）", "Add curve point here ({x}, {y})", { x: pt.input, y: pt.output }),
              onSelect: () => onCommitCurve([...curve, pt].sort((a, b) => a.input - b.input)),
            },
          ]);
        }}
      >
        <defs>
          <linearGradient id="rtpc-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2f9bff" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#2f9bff" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {[0, 0.25, 0.5, 0.75, 1].map((r) => {
          const y = padT + r * plotH;
          const x = padL + r * plotW;
          return (
            <g key={r}>
              <line x1={padL} x2={padL + plotW} y1={y} y2={y} stroke="rgb(255 255 255 / 0.06)" strokeWidth="1" />
              <line x1={x} x2={x} y1={padT} y2={padT + plotH} stroke="rgb(255 255 255 / 0.06)" strokeWidth="1" />
            </g>
          );
        })}
        <text x={padL - 6} y={padT + 4} textAnchor="end" fill="#8b8b8b" fontSize="10" fontFamily="monospace">{maxY.toFixed(1)}</text>
        <text x={padL - 6} y={padT + plotH + 3} textAnchor="end" fill="#8b8b8b" fontSize="10" fontFamily="monospace">{minY.toFixed(1)}</text>
        <text x={padL} y={svgH - 6} fill="#8b8b8b" fontSize="10" fontFamily="monospace">{minInput} {unit}</text>
        <text x={padL + plotW} y={svgH - 6} textAnchor="end" fill="#8b8b8b" fontSize="10" fontFamily="monospace">{maxInput} {unit}</text>
        {areaPath && <path d={areaPath} fill="url(#rtpc-fill)" />}
        <polyline points={linePoints} fill="none" stroke="#2f9bff" strokeWidth="2.4" strokeLinejoin="round" />
        <circle cx={toX(clamped)} cy={toY(evalOut)} r="5.5" fill="rgb(47 155 255 / 0.35)" stroke="#ffffff" strokeWidth="1.5" />
        {indexed.map((v) => (
          <circle
            key={v.index}
            cx={toX(v.input)}
            cy={toY(v.output)}
            r="6"
            fill="#0d1117"
            stroke="#66b7ff"
            strokeWidth="2.2"
            style={{ cursor: onCommitCurve ? 'grab' : 'default' }}
            onPointerDown={(e) => {
              if (!onCommitCurve || e.button !== 0) return;
              e.stopPropagation();
              dragIndex.current = v.index;
              setDraft([...curve]);
              (e.currentTarget.ownerSVGElement as SVGSVGElement | null)?.setPointerCapture(e.pointerId);
            }}
            onContextMenu={(e) => {
              if (!onOpenMenu || !onCommitCurve) return;
              e.preventDefault();
              e.stopPropagation();
              onOpenMenu(e.clientX, e.clientY, [
                {
                  label: t("删除控制点（{x}, {y}）", "Delete point ({x}, {y})", { x: v.input, y: v.output }),
                  danger: true,
                  disabled: curve.length <= 2,
                  onSelect: () => onCommitCurve(curve.filter((_, idx) => idx !== v.index)),
                },
              ]);
            }}
          />
        ))}
      </svg>
      <div className="muted" style={{ fontSize: 10.5, marginTop: 4 }}>
        {t('提示：左键直接拖动控制点调整曲线，右键空白处添加点，右键控制点删除。', 'Tip: Drag points to shape the curve. Right-click canvas to add, or right-click a point to delete.')}
      </div>
    </div>
  );
}

const distanceCurveY = (distance: number) => 12 - 2.2 * 20 * Math.log10(sceneDistanceGain(distance));
const distanceCurve = Array.from({ length: 61 }, (_, index) => {
  const distance = index * SCENE_ATTENUATION.maxDistance / 60;
  return `${24 + 8 * distance},${distanceCurveY(distance)}`;
}).join(' ');

export function SpatialView({
  player,
  spatial,
  runtimeVersion,
  isPlaying,
  targetLabel,
  onChange,
  onTogglePlay,
  t,
}: {
  player: Audition;
  spatial: SpatialAuditionState;
  runtimeVersion: number;
  isPlaying: boolean;
  targetLabel: string | undefined;
  onChange(patch: Partial<SpatialAuditionState>): void;
  onTogglePlay(): void;
  t: Translate;
}) {
  const { x, y, z, yawDeg, model, loop } = spatial;
  const canvas = useRef<HTMLCanvasElement>(null);
  const radarRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<ReturnType<typeof createScene> | undefined>(undefined);
  const { w: radarW, h: radarH } = useElementSize(radarRef, 320, 280);
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);
  const leftBarRef = useRef<HTMLDivElement>(null);
  const rightBarRef = useRef<HTMLDivElement>(null);
  const leftDbRef = useRef<HTMLSpanElement>(null);
  const rightDbRef = useRef<HTMLSpanElement>(null);
  const pendingDragRef = useRef<{ x: number; z: number } | null>(null);
  const dragRafRef = useRef<number>(0);

  useEffect(() => {
    if (!canvas.current) return;
    try {
      const scene = createScene(canvas.current);
      sceneRef.current = scene;
      scene.move(x, z, y, yawDeg);
      return () => {
        sceneRef.current = undefined;
        scene.dispose();
      };
    } catch (e) {
      setError(e instanceof Error ? e.message : 'WebGL unavailable');
    }
  }, []);

  useEffect(() => {
    sceneRef.current?.move(x, z, y, yawDeg);
    player.syncSpatial(spatial, true);
  }, [x, y, z, yawDeg, model, loop, runtimeVersion, player]);

  useEffect(() => {
    return () => {
      if (dragRafRef.current) cancelAnimationFrame(dragRafRef.current);
    };
  }, []);

  // Zero-React-churn 24fps GPU-transform stereo L/R balance meters ONLY while audio is playing!
  useEffect(() => {
    const apply = (leftDb: number, rightDb: number) => {
      const lScale = Math.max(0, Math.min(1, (leftDb + 60) / 60));
      const rScale = Math.max(0, Math.min(1, (rightDb + 60) / 60));
      if (leftBarRef.current) leftBarRef.current.style.transform = `scaleX(${lScale.toFixed(3)})`;
      if (rightBarRef.current) rightBarRef.current.style.transform = `scaleX(${rScale.toFixed(3)})`;
      if (leftDbRef.current) leftDbRef.current.textContent = leftDb <= -119 ? '-∞' : `${leftDb.toFixed(1)} dB`;
      if (rightDbRef.current) rightDbRef.current.textContent = rightDb <= -119 ? '-∞' : `${rightDb.toFixed(1)} dB`;
    };
    if (!isPlaying) {
      apply(-120, -120);
      return;
    }
    let raf = 0;
    let lastSample = 0;
    const poll = (now: number) => {
      if (now - lastSample >= 42) {
        lastSample = now;
        const m = player.sampleMeters();
        apply(m.leftDb, m.rightDb);
      }
      raf = requestAnimationFrame(poll);
    };
    raf = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(raf);
  }, [isPlaying, player]);

  const distance = sceneDistance(x, y, z);
  const worldAzimuth = (Math.atan2(x, -z) * 180) / Math.PI;
  const relAzimuth = (((worldAzimuth - yawDeg + 540) % 360) - 180);
  const attenDb = 20 * Math.log10(sceneDistanceGain(distance));

  // True 1:1 square centered radar coordinates (circles NEVER stretch when panel widens!)
  const cx = radarW / 2;
  const cy = radarH / 2;
  const maxR = Math.max(48, Math.min(radarW, radarH) * 0.42);
  const rx = cx + (x / 15) * maxR;
  const ry = cy + (z / 15) * maxR;

  const yawRad = (yawDeg * Math.PI) / 180;
  const coneLen = 30;
  const coneSpread = 0.48;
  const coneA = { x: cx + Math.sin(yawRad - coneSpread) * coneLen, y: cy - Math.cos(yawRad - coneSpread) * coneLen };
  const coneB = { x: cx + Math.sin(yawRad + coneSpread) * coneLen, y: cy - Math.cos(yawRad + coneSpread) * coneLen };
  const nose = { x: cx + Math.sin(yawRad) * 18, y: cy - Math.cos(yawRad) * 18 };

  const mapPointer = (e: ReactPointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const nextX = Math.max(-15, Math.min(15, Math.round(((px - cx) / maxR) * 150) / 10));
    const nextZ = Math.max(-15, Math.min(15, Math.round(((py - cy) / maxR) * 150) / 10));
    // Zero-latency direct audio + WebGL update; coalesce React state to 1 per animation frame!
    player.syncSpatial({ x: nextX, z: nextZ }, true);
    sceneRef.current?.move(nextX, nextZ, y, yawDeg);
    pendingDragRef.current = { x: nextX, z: nextZ };
    if (!dragRafRef.current) {
      dragRafRef.current = requestAnimationFrame(() => {
        dragRafRef.current = 0;
        const next = pendingDragRef.current;
        pendingDragRef.current = null;
        if (next) onChange(next);
      });
    }
  };

  const resetPose = () => {
    if (dragRafRef.current) cancelAnimationFrame(dragRafRef.current);
    dragRafRef.current = 0;
    pendingDragRef.current = null;
    setDragging(false);
    onChange(RESET_SCENE_POSE);
  };

  return (
    <>
      <div className="spatial-toolbar">
        <div className="button-row">
          <button type="button" className={`btn compact ${isPlaying ? 'danger' : 'primary'}`} onClick={onTogglePlay} disabled={!targetLabel && !isPlaying}>
            {isPlaying ? t('停止 3D 试听 (Space)', 'Stop 3D (Space)') : t("3D 试听 {target}（空格）", "Audition {target} (Space)", { target: targetLabel ?? '' })}
          </button>
          <button type="button" className="btn compact" onClick={resetPose}>{t('复位位置', 'Reset Position')}</button>
          <label className="check" style={{ margin: 0, fontSize: 11.5 }}>
            <input type="checkbox" checked={loop} onChange={(e) => onChange({ loop: e.target.checked })} />
            {t('循环连续试听（便于拖动听声像）', 'Loop preview (drag live)')}
          </label>
        </div>
        <div className="button-row">
          <button
            type="button"
            className={`btn compact ${model === 'hrtf' ? 'blue' : ''}`}
            onClick={() => onChange({ model: 'hrtf' })}
          >
            HRTF ({t('双耳 3D', 'Binaural')})
          </button>
          <button
            type="button"
            className={`btn compact ${model === 'equalpower' ? 'blue' : ''}`}
            onClick={() => onChange({ model: 'equalpower' })}
          >
            Equalpower ({t('左右声像', 'Stereo Pan')})
          </button>
        </div>
      </div>

      <div className="spatial-grid">
        <div
          ref={radarRef}
          className="radar-stage"
          role="application"
          tabIndex={0}
          aria-label={t('2D 空间声源平面（拖动或方向键移动）', '2D spatial stage (drag or arrow keys)')}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            setDragging(true);
            mapPointer(e);
          }}
          onPointerMove={(e) => {
            if (dragging) mapPointer(e);
          }}
          onPointerUp={() => setDragging(false)}
          onPointerCancel={() => setDragging(false)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') { e.preventDefault(); onChange({ x: Math.max(-15, +(x - 0.5).toFixed(1)) }); }
            if (e.key === 'ArrowRight') { e.preventDefault(); onChange({ x: Math.min(15, +(x + 0.5).toFixed(1)) }); }
            if (e.key === 'ArrowUp') { e.preventDefault(); onChange({ z: Math.max(-15, +(z - 0.5).toFixed(1)) }); }
            if (e.key === 'ArrowDown') { e.preventDefault(); onChange({ z: Math.min(15, +(z + 0.5).toFixed(1)) }); }
          }}
        >
          <svg width={radarW} height={radarH} viewBox={`0 0 ${radarW} ${radarH}`}>
            {[1 / 3, 2 / 3, 1].map((frac, idx) => (
              <g key={idx}>
                <circle cx={cx} cy={cy} r={maxR * frac} fill="none" stroke="rgb(47 155 255 / 0.22)" strokeWidth="1" />
                <text x={cx + 4} y={cy - maxR * frac + 10} fill="#6f7c8a" fontSize="9" fontFamily="monospace">
                  {(idx + 1) * 5}m
                </text>
              </g>
            ))}
            <line x1={cx} y1={cy - maxR - 10} x2={cx} y2={cy + maxR + 10} stroke="rgb(255 255 255 / 0.06)" />
            <line x1={cx - maxR - 10} y1={cy} x2={cx + maxR + 10} y2={cy} stroke="rgb(255 255 255 / 0.06)" />
            <path d={`M ${cx} ${cy} L ${coneA.x} ${coneA.y} L ${coneB.x} ${coneB.y} Z`} fill="rgb(56 189 248 / 0.16)" />
            <line x1={cx} y1={cy} x2={nose.x} y2={nose.y} stroke="#dbeafe" strokeWidth="2" strokeLinecap="round" />
            <line x1={cx} y1={cy} x2={rx} y2={ry} stroke="#2f9bff" strokeDasharray="4 3" strokeWidth="1.5" />
            <circle cx={cx} cy={cy} r="7" fill="#181b20" stroke="#f2f2f2" strokeWidth="2" />
            <text x={cx} y={cy + 20} textAnchor="middle" fill="#8b8b8b" fontSize="9.5">{t('听者', 'Listener')}</text>
            <circle cx={rx} cy={ry} r="9" fill="rgb(47 155 255 / 0.28)" stroke="#66b7ff" strokeWidth="2" />
            <circle cx={rx} cy={ry} r="3.5" fill="#ffffff" />
            <text x={cx} y={Math.max(12, cy - maxR - 6)} textAnchor="middle" fill="#6f7c8a" fontSize="9">-Z ({t('前', 'Front')})</text>
            <text x={Math.min(radarW - 6, cx + maxR + 8)} y={cy - 4} textAnchor="end" fill="#6f7c8a" fontSize="9">+X ({t('右', 'R')})</text>
            <text x={Math.max(6, cx - maxR - 8)} y={cy - 4} textAnchor="start" fill="#6f7c8a" fontSize="9">-X ({t('左', 'L')})</text>
          </svg>
          <div className="scene-badge">{t('点击/拖动声源 · 方向键微调', 'Click/drag emitter · Arrow keys')}</div>
        </div>
        <div className="scene-wrap">
          <canvas ref={canvas} aria-label={t("three.js 空间试听", "three.js spatial audition")} />
          <div className="scene-badge">{t('three.js WebGL · 1 单位 = 1 米', 'three.js WebGL · 1 unit = 1 m')}</div>
          {error && <p className="error-text" style={{ padding: 10 }}>{error}</p>}
        </div>
      </div>

      {/* Live L / R Output Stereo Balance Meter (GPU scaleX, zero React re-renders) */}
      <div className="stereo-meter" aria-label={t('实时左右声道电平', 'Live L/R stereo output meter')}>
        <div className="stereo-meter-row">
          <span className="mono">{t('左', 'L')}</span>
          <div className="stereo-meter-track">
            <div ref={leftBarRef} className="stereo-meter-fill" />
          </div>
          <span ref={leftDbRef} className="mono stereo-meter-db">-∞</span>
        </div>
        <div className="stereo-meter-row">
          <span className="mono">{t('右', 'R')}</span>
          <div className="stereo-meter-track">
            <div ref={rightBarRef} className="stereo-meter-fill" />
          </div>
          <span ref={rightDbRef} className="mono stereo-meter-db">-∞</span>
        </div>
      </div>

      <div className="metadata">
        <div>{t('距离', 'Distance')}<strong>{distance.toFixed(2)} m</strong></div>
        <div>{t('相对方位角', 'Rel. Azimuth')}<strong>{Math.round(relAzimuth)}°</strong></div>
        <div>{t('Core 距离衰减', 'Core attenuation')}<strong>{attenDb.toFixed(1)} dB</strong></div>
        <div>{t('空间模型', 'Model')}<strong>{model === 'hrtf' ? 'HRTF (Point)' : 'Equalpower (Point)'}</strong></div>
      </div>

      <div className="three-columns">
        <NumberField label={t('声源 X (左/右)', 'Emitter X')} value={x} min={-15} max={15} step={0.2} unit="m" onChange={(v) => onChange({ x: v })} />
        <NumberField label={t('声源 Y (高度)', 'Emitter Y')} value={y} min={-10} max={10} step={0.2} unit="m" onChange={(v) => onChange({ y: v })} />
        <NumberField label={t('声源 Z (前/后)', 'Emitter Z')} value={z} min={-15} max={15} step={0.2} unit="m" onChange={(v) => onChange({ z: v })} />
      </div>
      <label className="field" style={{ marginTop: 6 }}>
        <span>
          {t('听者朝向角 (Listener Yaw)', 'Listener Yaw')}
          <small className="mono">{yawDeg}°</small>
        </span>
        <input
          type="range"
          min={-180}
          max={180}
          step={1}
          value={yawDeg}
          onChange={(e) => onChange({ yawDeg: Number(e.target.value) })}
        />
      </label>
      <figure className="scene-distance-curve">
        <figcaption>{t('场景距离衰减曲线', 'Scene Distance Attenuation Curve')}</figcaption>
        <svg viewBox="0 0 282 99" role="img" aria-label={t('场景距离衰减曲线', 'Scene Distance Attenuation Curve')}>
          <path d="M24 12 V78 H264 M24 45 H264 M104 12 V78 M184 12 V78 M264 12 V78" fill="none" stroke="currentColor" opacity="0.18" />
          <polyline points={distanceCurve} fill="none" stroke="#66b7ff" strokeWidth="2" />
          <circle cx={24 + Math.min(SCENE_ATTENUATION.maxDistance, distance) * 8} cy={distanceCurveY(distance)} r="3" fill="#fff" />
          <g fill="currentColor" fontSize="8">
            <text x="0" y="15">0 dB</text><text x="0" y="80">−30</text>
            <text x="24" y="92">0 m</text><text x="100" y="92">10</text>
            <text x="180" y="92">20</text><text x="252" y="92">30 m</text>
          </g>
        </svg>
      </figure>
    </>
  );
}

export interface RuntimeSample {
  tsMs: number;
  voices: number;
  logicalVoices: number;
  pcmBytes: number;
  pcmRatio: number;
}

function formatClock(ms: number): string {
  const sec = Math.max(0, Math.floor(ms / 1000));
  const m = String(Math.floor(sec / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

export function RuntimeCoordinateChart({
  samples,
  maxVoiceScale = 16,
  tall = false,
  cursorIndex,
  onCursorSelect,
  t,
}: {
  samples: RuntimeSample[];
  maxVoiceScale?: number;
  tall?: boolean;
  cursorIndex?: number | null;
  onCursorSelect?: (index: number) => void;
  t?: Translate;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const { w, h } = useElementSize(wrapRef, tall ? 960 : 540, tall ? 124 : 84);
  const padL = 36;
  const padR = 14;
  const padT = 8;
  const padB = 18;
  const plotW = Math.max(40, w - padL - padR);
  const plotH = Math.max(24, h - padT - padB);

  const yTicks = h >= 108 ? [0, 25, 50, 75, 100] : [0, 50, 100];
  const peakVoices = Math.max(maxVoiceScale, ...samples.map((s) => s.voices));
  const count = Math.max(2, samples.length);

  const toX = (i: number) => padL + (i / (count - 1)) * plotW;
  const toY = (pct: number) => padT + (1 - Math.max(0, Math.min(1, pct))) * plotH;

  const voicePts = samples.map((s, i) => `${toX(i).toFixed(1)},${toY(s.voices / peakVoices).toFixed(1)}`).join(' ');
  const pcmPts = samples.map((s, i) => `${toX(i).toFixed(1)},${toY(s.pcmRatio).toFixed(1)}`).join(' ');

  const voiceArea =
    samples.length > 1
      ? `M ${toX(0).toFixed(1)},${(padT + plotH).toFixed(1)} ` +
        samples.map((s, i) => `L ${toX(i).toFixed(1)},${toY(s.voices / peakVoices).toFixed(1)}`).join(' ') +
        ` L ${toX(samples.length - 1).toFixed(1)},${(padT + plotH).toFixed(1)} Z`
      : '';

  const tStart = samples[0]?.tsMs ?? 0;
  const xTickCount = plotW >= 560 ? 5 : plotW >= 320 ? 3 : 2;
  const xTickIndices = [
    ...new Set(
      Array.from({ length: xTickCount }, (_, k) =>
        Math.round(((count - 1) * k) / Math.max(1, xTickCount - 1)),
      ),
    ),
  ];

  const handlePointer = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!onCursorSelect || samples.length < 2) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const vx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * w;
    const ratio = Math.max(0, Math.min(1, (vx - padL) / plotW));
    onCursorSelect(Math.round(ratio * (samples.length - 1)));
  };

  const activeCursor =
    cursorIndex !== null && cursorIndex !== undefined && cursorIndex >= 0 && cursorIndex < samples.length
      ? cursorIndex
      : null;

  return (
    <div ref={wrapRef} className={`coord-chart-wrap ${tall ? 'tall' : ''}`}>
      <svg
        className="coord-chart-svg"
        width={w}
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        aria-label={t ? t('实时运行坐标系图表', 'Observed runtime coordinate chart') : 'Observed runtime coordinate chart'}
        style={{ cursor: onCursorSelect ? 'crosshair' : 'default' }}
        onPointerDown={handlePointer}
      >
        <defs>
          <linearGradient id={tall ? 'voice-area-tall' : 'voice-area-dock'} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2f9bff" stopOpacity="0.24" />
            <stop offset="100%" stopColor="#2f9bff" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {/* Horizontal Y-Axis Gridlines & Labels */}
        {yTicks.map((pct) => {
          const y = toY(pct / 100);
          return (
            <g key={pct}>
              <line
                x1={padL}
                x2={padL + plotW}
                y1={y}
                y2={y}
                stroke={pct === 0 ? 'rgb(255 255 255 / 0.14)' : 'rgb(255 255 255 / 0.06)'}
                strokeWidth="1"
              />
              <text x={padL - 5} y={y + 3} textAnchor="end" fill="#7d8590" fontSize="9" fontFamily="monospace">
                {pct}%
              </text>
            </g>
          );
        })}

        {/* 80% Budget Reference Threshold */}
        <line
          x1={padL}
          x2={padL + plotW}
          y1={toY(0.8)}
          y2={toY(0.8)}
          stroke="rgb(240 180 41 / 0.38)"
          strokeDasharray="4 4"
          strokeWidth="1"
        />

        {/* Vertical X-Axis Gridlines & Time Labels */}
        {xTickIndices.map((idx, k) => {
          const x = toX(idx);
          const s = samples[Math.min(idx, Math.max(0, samples.length - 1))];
          const relMs = s ? Math.max(0, s.tsMs - tStart) : 0;
          return (
            <g key={k}>
              <line x1={x} x2={x} y1={padT} y2={padT + plotH} stroke="rgb(255 255 255 / 0.045)" strokeWidth="1" />
              <text
                x={k === 0 ? x : k === xTickIndices.length - 1 ? x - 2 : x}
                y={h - 4}
                textAnchor={k === 0 ? 'start' : k === xTickIndices.length - 1 ? 'end' : 'middle'}
                fill="#7d8590"
                fontSize="9"
                fontFamily="monospace"
              >
                {formatClock(relMs)}
              </text>
            </g>
          );
        })}

        {/* Axes Frame */}
        <line x1={padL} x2={padL} y1={padT} y2={padT + plotH} stroke="rgb(255 255 255 / 0.14)" strokeWidth="1" />

        {/* Real Observed Curves */}
        {voiceArea && <path d={voiceArea} fill={`url(#${tall ? 'voice-area-tall' : 'voice-area-dock'})`} />}
        {samples.length > 1 && <polyline points={pcmPts} fill="none" stroke="#f0b429" strokeWidth="1.6" opacity="0.9" />}
        {samples.length > 1 && <polyline points={voicePts} fill="none" stroke="#2f9bff" strokeWidth="2.1" />}

        {/* Optional Interactive Capture Cursor */}
        {activeCursor !== null && (
          <g>
            <line
              x1={toX(activeCursor)}
              x2={toX(activeCursor)}
              y1={padT}
              y2={padT + plotH}
              stroke="#ffffff"
              strokeDasharray="3 2"
              strokeWidth="1.2"
              opacity="0.75"
            />
            <circle
              cx={toX(activeCursor)}
              cy={toY((samples[activeCursor]?.voices ?? 0) / peakVoices)}
              r="3.5"
              fill="#2f9bff"
              stroke="#ffffff"
              strokeWidth="1.3"
            />
          </g>
        )}
      </svg>
    </div>
  );
}
