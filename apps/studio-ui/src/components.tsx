import { evaluateCurve as interpolateCurve } from '@audivren/runtime-core';
import { useEffect, useId, useRef, useState } from 'react';
import type {
  DragEvent as ReactDragEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  ReactNode,
  RefObject,
} from 'react';
import type { Audition } from './player.js';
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
  disabled,
}: {
  label: string;
  value: number;
  onChange(v: number): void;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  disabled?: boolean;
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
        disabled={disabled}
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
  height = 210,
  onCommitCurve,
  onOpenMenu,
  onPreviewChange,
  t,
}: {
  curve: { input: number; output: number }[];
  minInput: number;
  maxInput: number;
  previewInput: number;
  unit: string;
  height?: number;
  onCommitCurve?: (next: { input: number; output: number }[]) => void;
  onOpenMenu?: (x: number, y: number, items: MenuItem[]) => void;
  onPreviewChange?: (input: number) => void;
  t: Translate;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const { w: rawW } = useElementSize(boxRef, 600, height);
  const svgW = Math.max(220, rawW - 18);
  const svgH = height;
  const padL = 42;
  const padR = 18;
  const padT = 18;
  const padB = 26;
  const plotW = Math.max(100, svgW - padL - padR);
  const plotH = Math.max(60, svgH - padT - padB);
  const [draft, setDraft] = useState<{ input: number; output: number }[] | null>(null);
  const [view, setView] = useState('full');
  const draftRef = useRef<typeof draft>(null);
  const dragIndex = useRef<number | null>(null);
  const scrubbing = useRef(false);
  const gradientId = useId();
  const clipId = useId();
  const active = draft ?? curve;

  const indexed = active.map((pt, index) => ({ ...pt, index })).sort((a, b) => a.input - b.input);
  const rawMinY = Math.min(...curve.map((v) => v.output));
  const rawMaxY = Math.max(...curve.map((v) => v.output));
  const padY = Math.max(2, (rawMaxY - rawMinY) * 0.12);
  const minY = rawMinY - padY;
  const maxY = rawMaxY + padY;
  const ySpan = Math.max(0.001, maxY - minY);
  const midpoint = minInput + (maxInput - minInput) / 2;
  const viewMin = view === 'upper' ? midpoint : minInput;
  const viewMax = view === 'lower' ? midpoint : maxInput;
  const xSpan = viewMax - viewMin;
  const toX = (n: number) => padL + ((n - viewMin) / xSpan) * plotW;
  const toY = (n: number) => padT + plotH - ((n - minY) / ySpan) * plotH;
  const fromClient = (svg: SVGSVGElement, clientX: number, clientY: number) => {
    const rect = svg.getBoundingClientRect();
    const vx = ((clientX - rect.left) / Math.max(1, rect.width)) * svgW;
    const vy = ((clientY - rect.top) / Math.max(1, rect.height)) * svgH;
    const input = Math.max(viewMin, Math.min(viewMax, viewMin + ((vx - padL) / plotW) * xSpan));
    const output = Math.max(minY, Math.min(maxY, minY + ((padT + plotH - vy) / plotH) * ySpan));
    return {
      input: Number(input.toPrecision(8)),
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
      <div className="curve-toolbar">
        <Select label={t('曲线显示范围', 'Curve view range')} value={view} onChange={setView}>
          <option value="full">{t('完整范围', 'Full range')}</option>
          <option value="lower">{t('前半段', 'Lower half')}</option>
          <option value="upper">{t('后半段', 'Upper half')}</option>
        </Select>
        <output className="mono">{clamped.toFixed(2)} {unit} → {evalOut.toFixed(2)}</output>
      </div>
      <svg
        width={svgW}
        height={svgH}
        viewBox={`0 0 ${svgW} ${svgH}`}
        aria-label={t("RTPC 曲线", "RTPC curve")}
        onPointerDown={(e) => {
          if (e.button !== 0 || !onPreviewChange) return;
          scrubbing.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          onPreviewChange(fromClient(e.currentTarget, e.clientX, e.clientY).input);
        }}
        onPointerMove={(e) => {
          if (dragIndex.current === null && !scrubbing.current) return;
          const pt = fromClient(e.currentTarget, e.clientX, e.clientY);
          if (scrubbing.current) { onPreviewChange?.(pt.input); return; }
          const next = curve.map((item, idx) => (idx === dragIndex.current ? pt : item));
          draftRef.current = next;
          setDraft(next);
        }}
        onPointerUp={() => {
          if (dragIndex.current !== null && draftRef.current) {
            onCommitCurve?.([...draftRef.current].sort((a, b) => a.input - b.input));
          }
          dragIndex.current = null;
          draftRef.current = null;
          scrubbing.current = false;
          setDraft(null);
        }}
        onLostPointerCapture={() => {
          dragIndex.current = null;
          draftRef.current = null;
          scrubbing.current = false;
          setDraft(null);
        }}
        onDoubleClick={(e) => {
          if (!onCommitCurve || (e.target as SVGElement).closest('[data-curve-point]')) return;
          onCommitCurve([...curve, fromClient(e.currentTarget, e.clientX, e.clientY)]);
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
          <clipPath id={clipId}><rect x={padL - 8} y={padT - 8} width={plotW + 16} height={plotH + 16} /></clipPath>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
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
        <text x={padL} y={svgH - 6} fill="#8b8b8b" fontSize="10" fontFamily="monospace">{viewMin} {unit}</text>
        <text x={padL + plotW} y={svgH - 6} textAnchor="end" fill="#8b8b8b" fontSize="10" fontFamily="monospace">{viewMax} {unit}</text>
        <g clipPath={`url(#${clipId})`}>
        {areaPath && <path d={areaPath} fill={`url(#${gradientId})`} />}
        <polyline points={linePoints} fill="none" stroke="#2f9bff" strokeWidth="2.4" strokeLinejoin="round" />
        {clamped >= viewMin && clamped <= viewMax && <>
          <line x1={toX(clamped)} x2={toX(clamped)} y1={padT} y2={padT + plotH} className="spatial-connector" />
          <circle cx={toX(clamped)} cy={toY(evalOut)} r="5.5" fill="rgb(47 155 255 / 0.35)" stroke="#ffffff" strokeWidth="1.5" />
        </>}
        {indexed.filter((item) => item.input >= viewMin && item.input <= viewMax).map((v) => (
          <circle
            key={v.index}
            data-curve-point=""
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
        </g>
      </svg>
      <div className="muted" style={{ fontSize: 10.5, marginTop: 4 }}>
        {t('提示：左键直接拖动控制点调整曲线，右键空白处添加点，右键控制点删除。', 'Tip: Drag points to shape the curve. Right-click canvas to add, or right-click a point to delete.')}
      </div>
    </div>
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
