import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
  WheelEvent as ReactWheelEvent,
} from 'react';
import { actionModeOf, isMediaEvent, nameOf, wouldCreateActionCycle } from './model.js';
import type { BlueprintActionMode, Event, Kind, Project, TriggerSource } from './model.js';
import type { MenuItem } from './interactions.js';
import { hasObjectDrag, readObjectDrag } from './interactions.js';
import type { Translate } from './components.js';
import {
  IconArrowUpRight,
  IconBolt,
  IconClock,
  IconExecPin,
  IconLayoutGrid,
  IconMinus,
  IconPlay,
  IconPlus,
  IconSeqPin,
  IconSliders,
  IconStop,
  IconTarget,
  IconUnlink,
  IconVolume,
} from './icons.js';

interface Vec2 {
  x: number;
  y: number;
}

export type OutPinSource = { from: 'event' } | { from: number; on: 'start' | 'end' };

type WireDrag =
  | {
      dir: 'out';
      source: OutPinSource;
      wireKind: 'start' | 'end';
      start: Vec2;
      current: Vec2;
      snapTargetIdx: number | null;
    }
  | {
      dir: 'in';
      targetIdx: number;
      wasConnected: boolean;
      start: Vec2;
      current: Vec2;
      snapSource: OutPinSource | null;
      snapAnchor: Vec2 | null;
    };

interface RenderedWire {
  key: string;
  targetIdx: number;
  kind: 'start' | 'end';
  path: string;
  mid: Vec2;
}

const ENTRY_W = 148;
const ENTRY_H = 58;
const ENTRY_PIN_Y = 39;
const IN_PIN_Y = 40;
const START_PIN_Y = 40;
const END_PIN_Y = 61;
const COL_GAP_X = 256;
const ROW_GAP_Y = 16;

function nodeWidth(op: Event['actions'][number]['op']): number {
  if (op === 'play') return 210;
  if (op === 'setGain') return 204;
  if (op === 'setState' || op === 'setRTPC') return 200;
  if (op === 'stopSelf') return 182;
  return 184;
}

function nodeHeight(op: Event['actions'][number]['op']): number {
  if (op === 'play') return 162;
  if (op === 'setGain') return 126;
  if (op === 'setState' || op === 'setRTPC') return 118;
  if (op === 'stopSelf') return 94;
  return 98;
}

function dist(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function sameOutSource(a: OutPinSource | null, b: OutPinSource): boolean {
  if (!a) return false;
  if (a.from === 'event' && b.from === 'event') return true;
  return a.from !== 'event' && b.from !== 'event' && a.from === b.from && a.on === b.on;
}

function bezierGeometry(a: Vec2, b: Vec2): { path: string; mid: Vec2 } {
  const dx = Math.max(44, Math.abs(b.x - a.x) * 0.48);
  const c1x = a.x + dx;
  const c1y = a.y;
  const c2x = b.x - dx;
  const c2y = b.y;
  const mx = 0.125 * a.x + 0.375 * c1x + 0.375 * c2x + 0.125 * b.x;
  const my = 0.125 * a.y + 0.375 * c1y + 0.375 * c2y + 0.125 * b.y;
  return {
    path: `M ${a.x} ${a.y} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${b.x} ${b.y}`,
    mid: { x: mx, y: my },
  };
}

function loadNodeOffsets(eventUuid: string): Record<string, Vec2> {
  try {
    const raw = localStorage.getItem(`audivren-bp-pos-v5:${eventUuid}`);
    if (raw) return JSON.parse(raw) as Record<string, Vec2>;
  } catch {
    /* ignore */
  }
  return {};
}

function BpNumberInput({
  value,
  min,
  max,
  step = 1,
  ariaLabel,
  disabled,
  onCommit,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  ariaLabel?: string;
  disabled?: boolean;
  onCommit: (next: number) => void;
}) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) {
      setText(String(value));
      return;
    }
    const n = Number(trimmed);
    if (!Number.isFinite(n)) {
      setText(String(value));
      return;
    }
    const clamped = Math.max(min, Math.min(max, n));
    setText(String(clamped));
    if (clamped !== value) onCommit(clamped);
  };
  return (
    <input
      type="number"
      min={min}
      max={max}
      step={step}
      disabled={disabled}
      aria-label={ariaLabel}
      value={text}
      onChange={(e) => {
        const raw = e.target.value;
        setText(raw);
        if (raw.trim() && raw !== '-' && raw !== '.' && raw !== '-.') {
          const n = Number(raw);
          if (Number.isFinite(n) && n >= min && n <= max) onCommit(n);
        }
      }}
      onBlur={() => commit(text)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
      }}
    />
  );
}

export function UeEventBlueprint({
  event,
  project,
  isPlaying,
  selectedNode,
  onSelectNode,
  t,
  onEdit,
  onSelectObject,
  onDropObject,
  onRewireSound,
  onRewireTrigger,
  onDisconnectOutput,
  onInsertWired,
  onChangeActionType,
  onDeleteAction,
  onOpenMenu,
  onWireSelectionChange,
}: {
  event: Event;
  project: Project;
  isPlaying: boolean;
  selectedNode: number | null;
  onSelectNode: (index: number | null) => void;
  t: Translate;
  onEdit: (label: string, apply: (p: Project) => void) => void;
  onSelectObject: (kind: Kind, uuid: string) => void;
  onDropObject: (kind: Kind, uuid: string, stateValue?: string) => number | null;
  onRewireSound: (actionIndex: number, targetSoundId: string) => void;
  onRewireTrigger: (targetIndex: number, source: TriggerSource) => void;
  onDisconnectOutput: (source: OutPinSource) => void;
  onInsertWired: (op: BlueprintActionMode, source: TriggerSource) => number | null;
  onChangeActionType: (actionIndex: number, nextMode: BlueprintActionMode) => void;
  onDeleteAction: (index: number) => void;
  onOpenMenu: (x: number, y: number, items: MenuItem[]) => void;
  onWireSelectionChange?: (wireTargetIdx: number | null) => void;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);

  const layoutInfo = useMemo(() => {
    const reachable = new Set<number>();
    const queue: number[] = [];
    event.actions.forEach((a, idx) => {
      const unwired = a.op !== 'delay' && Boolean(a.unwired);
      const after = a.op !== 'delay' ? a.after : undefined;
      if (!unwired && !after) {
        reachable.add(idx);
        queue.push(idx);
      }
    });
    while (queue.length > 0) {
      const cur = queue.shift()!;
      event.actions.forEach((a, idx) => {
        if (!reachable.has(idx) && a.op !== 'delay' && a.after?.index === cur) {
          reachable.add(idx);
          queue.push(idx);
        }
      });
    }

    const depths = new Map<number, number>();
    const depthOf = (idx: number, guard = 0): number => {
      if (depths.has(idx)) return depths.get(idx)!;
      if (guard > event.actions.length) return 0;
      const a = event.actions[idx];
      const d = a && a.op !== 'delay' && a.after ? depthOf(a.after.index, guard + 1) + 1 : 0;
      depths.set(idx, d);
      return d;
    };

    const byCol = new Map<number, number[]>();
    const unwiredList: number[] = [];
    event.actions.forEach((_, idx) => {
      if (reachable.has(idx)) {
        const col = depthOf(idx);
        const list = byCol.get(col) ?? [];
        list.push(idx);
        byCol.set(col, list);
      } else {
        unwiredList.push(idx);
      }
    });

    const map: Record<string, Vec2> = {};
    const maxCol = byCol.size > 0 ? Math.max(...byCol.keys()) : -1;
    let maxRight = ENTRY_W + 40;
    let connectedBottom = 120;

    for (let col = 0; col <= maxCol; col++) {
      const indices = byCol.get(col) ?? [];
      const x = 196 + col * COL_GAP_X;
      let cursorY = 14;

      for (const idx of indices) {
        const a = event.actions[idx]!;
        if (col > 0 && a.op !== 'delay' && a.after) {
          const parentY = map[`action:${a.after.index}`]?.y;
          if (parentY !== undefined && parentY > cursorY) cursorY = parentY;
        }
        map[`action:${idx}`] = { x, y: cursorY };
        cursorY += nodeHeight(a.op) + ROW_GAP_Y;
        maxRight = Math.max(maxRight, x + nodeWidth(a.op) + 28);
        connectedBottom = Math.max(connectedBottom, cursorY);
      }
    }

    let maxBottom = connectedBottom;
    if (unwiredList.length > 0) {
      let benchX = 196;
      const benchY = byCol.size > 0 ? connectedBottom + 18 : 18;
      for (const idx of unwiredList) {
        const a = event.actions[idx]!;
        map[`action:${idx}`] = { x: benchX, y: benchY };
        benchX += nodeWidth(a.op) + 28;
        maxRight = Math.max(maxRight, benchX + 16);
        maxBottom = Math.max(maxBottom, benchY + nodeHeight(a.op) + 20);
      }
    }

    const col0 = byCol.get(0) ?? [];
    if (col0.length > 0) {
      const firstY = map[`action:${col0[0]!}`]!.y;
      const lastIdx = col0[col0.length - 1]!;
      const lastBottom = map[`action:${lastIdx}`]!.y + nodeHeight(event.actions[lastIdx]!.op);
      map.entry = { x: 14, y: Math.max(18, Math.round((firstY + lastBottom) / 2 - 36)) };
    } else {
      map.entry = { x: 14, y: 36 };
    }

    const fitZoom = Math.max(
      0.56,
      Math.min(0.98, Math.min(700 / Math.max(1, maxRight), 425 / Math.max(1, maxBottom))),
    );
    return { map, reachable, fitZoom: +fitZoom.toFixed(2), maxRight, maxBottom };
  }, [event.actions]);

  const [pan, setPan] = useState<Vec2>({ x: 14, y: 38 });
  const [zoom, setZoom] = useState(layoutInfo.fitZoom);
  const [customPos, setCustomPos] = useState<Record<string, Vec2>>(() => loadNodeOffsets(event.uuid));
  const [dragOver, setDragOver] = useState(false);
  const [wireDrag, setWireDrag] = useState<WireDrag | null>(null);
  const [hoveredWire, setHoveredWire] = useState<number | null>(null);
  const [selectedWire, setSelectedWire] = useState<number | null>(null);

  const panState = useRef<{ startClient: Vec2; startPan: Vec2 } | null>(null);
  const nodeDrag = useRef<{ id: string; startClient: Vec2; startPos: Vec2 } | null>(null);

  useEffect(() => {
    setCustomPos(loadNodeOffsets(event.uuid));
    setPan({ x: 14, y: 38 });
    setZoom(layoutInfo.fitZoom);
    setSelectedWire(null);
    setHoveredWire(null);
  }, [event.uuid]);

  useEffect(() => {
    onWireSelectionChange?.(selectedWire);
  }, [selectedWire, onWireSelectionChange]);

  const persistPositions = (next: Record<string, Vec2>) => {
    setCustomPos(next);
    try {
      localStorage.setItem(`audivren-bp-pos-v5:${event.uuid}`, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  };

  const deleteActionAndRemap = (removeIdx: number) => {
    const remapped: Record<string, Vec2> = {};
    for (const [k, pos] of Object.entries(customPos)) {
      if (!k.startsWith('action:')) {
        remapped[k] = pos;
        continue;
      }
      const n = Number(k.slice('action:'.length));
      if (!Number.isInteger(n) || n === removeIdx) continue;
      remapped[`action:${n > removeIdx ? n - 1 : n}`] = pos;
    }
    persistPositions(remapped);
    setSelectedWire((prev) => (prev === null ? null : prev === removeIdx ? null : prev > removeIdx ? prev - 1 : prev));
    onDeleteAction(removeIdx);
    onSelectNode(null);
  };

  const mediaEvent = isMediaEvent(project, event);
  const stateParams = useMemo(() => project.params.filter((p) => p.type === 'state'), [project.params]);
  const rtpcParams = useMemo(() => project.params.filter((p) => p.type === 'rtpc'), [project.params]);

  const posOf = (nodeId: string): Vec2 => customPos[nodeId] ?? layoutInfo.map[nodeId] ?? { x: 40, y: 40 };

  const clientToGraph = (clientX: number, clientY: number): Vec2 => {
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: (clientX - rect.left - pan.x) / zoom,
      y: (clientY - rect.top - pan.y) / zoom,
    };
  };

  const editEvent = (fn: (ev: Event) => void) =>
    onEdit('Edit event blueprint', (p) => {
      const target = p.events.find((e) => e.uuid === event.uuid);
      if (target) fn(target);
    });

  const nextFreeSpot = (): Vec2 => {
    let maxRight = 196;
    let lowestY = 14;
    event.actions.forEach((a, idx) => {
      const p = posOf(`action:${idx}`);
      maxRight = Math.max(maxRight, p.x + nodeWidth(a.op) + 28);
      lowestY = Math.max(lowestY, p.y + nodeHeight(a.op) + 18);
    });
    if (maxRight < 740) return { x: Math.round(maxRight), y: 24 };
    return { x: 196, y: Math.round(lowestY) };
  };

  const spawnAt = (op: BlueprintActionMode, source: TriggerSource, dropGraphPos?: Vec2) => {
    const createdIdx = onInsertWired(op, source);
    if (createdIdx !== null) {
      const place = dropGraphPos
        ? { x: Math.round(Math.max(12, dropGraphPos.x)), y: Math.round(Math.max(12, dropGraphPos.y - 38)) }
        : nextFreeSpot();
      persistPositions({
        ...customPos,
        [`action:${createdIdx}`]: place,
      });
      onSelectNode(createdIdx);
      setSelectedWire(null);
    }
  };

  const spawnMenuItems = (source: TriggerSource, dropGraphPos?: Vec2): MenuItem[] => {
    const modeHint =
      source.from === 'none'
        ? t('（未连接）', '(Unwired)')
        : source.from === 'event'
          ? t('（并列连至事件）', '(Wire Parallel)')
          : source.on === 'end'
            ? t('（播完后顺序连线）', '(Wire Sequential)')
            : t('（同时并列连线）', '(Wire On Start)');
    return [
      {
        label: `Play Sound ${modeHint}`,
        disabled: mediaEvent || !project.sounds.length,
        onSelect: () => spawnAt('play', source, dropGraphPos),
      },
      {
        label: `${t('Set Bus Vol · 总线音量', 'Set Bus Volume')} ${modeHint}`,
        disabled: mediaEvent,
        onSelect: () => spawnAt('setGainBus', source, dropGraphPos),
      },
      {
        label: `${t('Set Inst Vol · 实例音量', 'Set Instance Volume')} ${modeHint}`,
        disabled: mediaEvent,
        onSelect: () => spawnAt('setGainInstance', source, dropGraphPos),
      },
      {
        label: `${t('Stop Self · 停止事件', 'Stop Self')} ${modeHint}`,
        disabled: mediaEvent,
        onSelect: () => spawnAt('stopSelf', source, dropGraphPos),
      },
      ...(stateParams.length > 0
        ? [
            {
              label: `${t('Set State · 切换状态', 'Set State')} ${modeHint}`,
              disabled: mediaEvent,
              onSelect: () => spawnAt('setState', source, dropGraphPos),
            },
          ]
        : []),
      ...(rtpcParams.length > 0
        ? [
            {
              label: `${t('Set RTPC · 设定参数', 'Set RTPC')} ${modeHint}`,
              disabled: mediaEvent,
              onSelect: () => spawnAt('setRTPC', source, dropGraphPos),
            },
          ]
        : []),
    ];
  };

  const canConnectOutToNode = (source: OutPinSource, targetIdx: number): boolean => {
    if (event.actions[targetIdx]?.op === 'delay') return false;
    if (source.from === 'event') return true;
    return !wouldCreateActionCycle(event.actions, targetIdx, source.from);
  };

  const canConnectInToSource = (targetIdx: number, source: OutPinSource): boolean => {
    if (source.from === 'event') return true;
    if (event.actions[source.from]?.op === 'stopSelf') return false;
    return !wouldCreateActionCycle(event.actions, targetIdx, source.from);
  };

  // Bulletproof graph-space hit-testing + magnetic pin snapping (immune to pointer-capture redirection!)
  const findOutDropTarget = (pt: Vec2, source: OutPinSource): number | null => {
    const snapRadius = 30 / zoom;
    let bestIdx: number | null = null;
    let bestDist = snapRadius;

    // 1. Magnetic snap to nearest valid Input pin
    event.actions.forEach((_, idx) => {
      if (!canConnectOutToNode(source, idx)) return;
      const p = posOf(`action:${idx}`);
      const d = dist(pt, { x: p.x + 2, y: p.y + IN_PIN_Y });
      if (d <= bestDist) {
        bestDist = d;
        bestIdx = idx;
      }
    });
    if (bestIdx !== null) return bestIdx;

    // 2. Fallback: anywhere inside a valid target node's card rect (iterating top-most rendered order)
    for (let idx = event.actions.length - 1; idx >= 0; idx--) {
      if (!canConnectOutToNode(source, idx)) continue;
      const a = event.actions[idx]!;
      const p = posOf(`action:${idx}`);
      const w = nodeWidth(a.op);
      const h = nodeHeight(a.op);
      if (pt.x >= p.x - 8 && pt.x <= p.x + w + 8 && pt.y >= p.y - 6 && pt.y <= p.y + h + 6) {
        return idx;
      }
    }
    return null;
  };

  const findInDropSource = (
    pt: Vec2,
    targetIdx: number,
  ): { source: OutPinSource; anchor: Vec2 } | null => {
    const snapRadius = 30 / zoom;
    const entry = posOf('entry');
    const candidates: { source: OutPinSource; anchor: Vec2 }[] = [
      { source: { from: 'event' }, anchor: { x: entry.x + ENTRY_W - 2, y: entry.y + ENTRY_PIN_Y } },
    ];
    event.actions.forEach((a, idx) => {
      if (a.op === 'stopSelf' || a.op === 'delay') return;
      const p = posOf(`action:${idx}`);
      const w = nodeWidth(a.op);
      if (a.op === 'play') {
        candidates.push({ source: { from: idx, on: 'start' }, anchor: { x: p.x + w - 2, y: p.y + START_PIN_Y } });
        candidates.push({ source: { from: idx, on: 'end' }, anchor: { x: p.x + w - 2, y: p.y + END_PIN_Y } });
      } else {
        candidates.push({ source: { from: idx, on: 'end' }, anchor: { x: p.x + w - 2, y: p.y + START_PIN_Y } });
      }
    });

    // 1. Magnetic snap to nearest valid Output pin
    let best: { source: OutPinSource; anchor: Vec2 } | null = null;
    let bestDist = snapRadius;
    for (const c of candidates) {
      if (!canConnectInToSource(targetIdx, c.source)) continue;
      const d = dist(pt, c.anchor);
      if (d <= bestDist) {
        bestDist = d;
        best = c;
      }
    }
    if (best) return best;

    // 2. Fallback: dropping on On Event card connects to On Event
    if (pt.x >= entry.x - 8 && pt.x <= entry.x + ENTRY_W + 8 && pt.y >= entry.y - 6 && pt.y <= entry.y + ENTRY_H + 6) {
      return candidates[0]!;
    }

    // 3. Fallback: dropping on an upstream node card (lower half of Play -> On Finished; upper half -> On Start)
    for (let idx = event.actions.length - 1; idx >= 0; idx--) {
      const a = event.actions[idx]!;
      if (a.op === 'stopSelf' || a.op === 'delay') continue;
      const p = posOf(`action:${idx}`);
      const w = nodeWidth(a.op);
      const h = nodeHeight(a.op);
      if (pt.x >= p.x - 8 && pt.x <= p.x + w + 8 && pt.y >= p.y - 6 && pt.y <= p.y + h + 6) {
        const port: 'start' | 'end' = a.op === 'play' && pt.y < p.y + 51 ? 'start' : 'end';
        const src: OutPinSource = { from: idx, on: port };
        if (canConnectInToSource(targetIdx, src)) {
          const anchorY = a.op === 'play' && port === 'end' ? p.y + END_PIN_Y : p.y + START_PIN_Y;
          return { source: src, anchor: { x: p.x + w - 2, y: anchorY } };
        }
      }
    }
    return null;
  };

  const disconnectNode = (idx: number) => {
    onRewireTrigger(idx, { from: 'none' });
    setSelectedWire((prev) => (prev === idx ? null : prev));
    setHoveredWire((prev) => (prev === idx ? null : prev));
  };

  const handleViewportPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (
      e.target !== e.currentTarget &&
      !(e.target as HTMLElement).classList.contains('ue-grid-layer') &&
      !(e.target as HTMLElement).classList.contains('ue-wire-svg')
    ) {
      return;
    }
    if (e.button !== 0 && e.button !== 1) return;
    setSelectedWire(null);
    onSelectNode(null);
    e.currentTarget.setPointerCapture(e.pointerId);
    panState.current = { startClient: { x: e.clientX, y: e.clientY }, startPan: pan };
  };

  const handleViewportPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (wireDrag) {
      const cur = clientToGraph(e.clientX, e.clientY);
      if (wireDrag.dir === 'out') {
        const snapTargetIdx = findOutDropTarget(cur, wireDrag.source);
        setWireDrag({ ...wireDrag, current: cur, snapTargetIdx });
      } else {
        const hit = findInDropSource(cur, wireDrag.targetIdx);
        setWireDrag({
          ...wireDrag,
          current: cur,
          snapSource: hit?.source ?? null,
          snapAnchor: hit?.anchor ?? null,
        });
      }
      return;
    }
    if (nodeDrag.current) {
      const dx = (e.clientX - nodeDrag.current.startClient.x) / zoom;
      const dy = (e.clientY - nodeDrag.current.startClient.y) / zoom;
      const id = nodeDrag.current.id;
      setCustomPos((prev) => ({
        ...prev,
        [id]: {
          x: Math.round(nodeDrag.current!.startPos.x + dx),
          y: Math.round(nodeDrag.current!.startPos.y + dy),
        },
      }));
      return;
    }
    if (panState.current) {
      const dx = e.clientX - panState.current.startClient.x;
      const dy = e.clientY - panState.current.startClient.y;
      setPan({ x: panState.current.startPan.x + dx, y: panState.current.startPan.y + dy });
    }
  };

  const handleViewportPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (wireDrag) {
      const finished = wireDrag;
      const cur = clientToGraph(e.clientX, e.clientY);
      setWireDrag(null);
      if (finished.dir === 'out') {
        const targetIdx = findOutDropTarget(cur, finished.source);
        if (targetIdx !== null) {
          onRewireTrigger(targetIdx, finished.source);
          setSelectedWire(null);
          onSelectNode(targetIdx);
        } else if (!mediaEvent) {
          onOpenMenu(e.clientX, e.clientY, spawnMenuItems(finished.source, cur));
        }
      } else {
        const hit = findInDropSource(cur, finished.targetIdx);
        if (hit) {
          onRewireTrigger(finished.targetIdx, hit.source);
          setSelectedWire(null);
          onSelectNode(finished.targetIdx);
        } else if (finished.wasConnected) {
          disconnectNode(finished.targetIdx);
        }
      }
      return;
    }
    if (nodeDrag.current) {
      persistPositions(customPos);
      nodeDrag.current = null;
    }
    panState.current = null;
  };

  const handleViewportPointerCancel = () => {
    setWireDrag(null);
    if (nodeDrag.current) {
      persistPositions(customPos);
      nodeDrag.current = null;
    }
    panState.current = null;
  };

  const handleWheel = (e: ReactWheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) > 0) {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.07 : 0.93;
      setZoom((z) => Math.max(0.45, Math.min(1.45, +(z * factor).toFixed(3))));
    }
  };

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (e.key === 'Escape') {
      e.stopPropagation();
      setWireDrag(null);
      setSelectedWire(null);
      onSelectNode(null);
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      e.stopPropagation();
      if (selectedWire !== null) {
        disconnectNode(selectedWire);
      } else if (selectedNode !== null && event.actions.length > 1) {
        deleteActionAndRemap(selectedNode);
      }
    }
  };

  const startNodeMove = (nodeId: string, idx: number | null, e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    if (idx !== null) {
      onSelectNode(idx);
      setSelectedWire(null);
    }
    viewportRef.current?.setPointerCapture(e.pointerId);
    nodeDrag.current = {
      id: nodeId,
      startClient: { x: e.clientX, y: e.clientY },
      startPos: posOf(nodeId),
    };
  };

  const beginOutWire = (source: OutPinSource, wireKind: 'start' | 'end', anchor: Vec2, e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    if (e.altKey) {
      onDisconnectOutput(source);
      return;
    }
    viewportRef.current?.setPointerCapture(e.pointerId);
    setWireDrag({ dir: 'out', source, wireKind, start: anchor, current: anchor, snapTargetIdx: null });
  };

  const beginInWire = (targetIdx: number, wasConnected: boolean, anchor: Vec2, e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    if (e.altKey && wasConnected) {
      disconnectNode(targetIdx);
      return;
    }
    viewportRef.current?.setPointerCapture(e.pointerId);
    setWireDrag({
      dir: 'in',
      targetIdx,
      wasConnected,
      start: anchor,
      current: anchor,
      snapSource: null,
      snapAnchor: null,
    });
  };

  const entryPos = posOf('entry');
  const wires: RenderedWire[] = [];
  const connectedOutputs = new Set<string>();
  const detachedIdx = wireDrag?.dir === 'in' && wireDrag.wasConnected ? wireDrag.targetIdx : -1;

  // Tight dynamic SVG bounds so WKWebView never allocates a 3800x1800 Retina backing texture!
  let svgMaxX = Math.max(960, entryPos.x + ENTRY_W + 140);
  let svgMaxY = Math.max(520, entryPos.y + ENTRY_H + 140);
  event.actions.forEach((a, idx) => {
    const p = posOf(`action:${idx}`);
    svgMaxX = Math.max(svgMaxX, p.x + nodeWidth(a.op) + 140);
    svgMaxY = Math.max(svgMaxY, p.y + nodeHeight(a.op) + 140);
  });
  if (wireDrag) {
    svgMaxX = Math.max(svgMaxX, wireDrag.current.x + 140);
    svgMaxY = Math.max(svgMaxY, wireDrag.current.y + 140);
  }
  const svgW = Math.ceil(svgMaxX);
  const svgH = Math.ceil(svgMaxY);

  event.actions.forEach((action, idx) => {
    if (idx === detachedIdx) return;
    const isUnwired = action.op !== 'delay' && Boolean(action.unwired);
    if (isUnwired) return;

    const to = posOf(`action:${idx}`);
    const toPin: Vec2 = { x: to.x + 2, y: to.y + IN_PIN_Y };
    const after = action.op !== 'delay' ? action.after : undefined;

    if (!after) {
      connectedOutputs.add('event');
      const geom = bezierGeometry({ x: entryPos.x + ENTRY_W - 2, y: entryPos.y + ENTRY_PIN_Y }, toPin);
      wires.push({ key: `w-event-${idx}`, targetIdx: idx, kind: 'start', path: geom.path, mid: geom.mid });
    } else {
      const fromAction = event.actions[after.index];
      const from = posOf(`action:${after.index}`);
      const fromW = nodeWidth(fromAction?.op ?? 'play');
      const isPlayEndPin = fromAction?.op === 'play' && after.on === 'end';
      const fromY = isPlayEndPin ? from.y + END_PIN_Y : from.y + START_PIN_Y;
      connectedOutputs.add(`${after.index}:${after.on}`);
      const geom = bezierGeometry({ x: from.x + fromW - 2, y: fromY }, toPin);
      wires.push({
        key: `w-${after.index}-${after.on}-${idx}`,
        targetIdx: idx,
        kind: after.on,
        path: geom.path,
        mid: geom.mid,
      });
    }
  });

  // Compute live preview Bezier (magnetically locks to target pin when snapping!)
  const dragPreview = useMemo(() => {
    if (!wireDrag) return null;
    if (wireDrag.dir === 'out') {
      const endPt =
        wireDrag.snapTargetIdx !== null
          ? {
              x: posOf(`action:${wireDrag.snapTargetIdx}`).x + 2,
              y: posOf(`action:${wireDrag.snapTargetIdx}`).y + IN_PIN_Y,
            }
          : wireDrag.current;
      return {
        path: bezierGeometry(wireDrag.start, endPt).path,
        isSeq: wireDrag.wireKind === 'end',
        snapped: wireDrag.snapTargetIdx !== null,
      };
    }
    const startPt = wireDrag.snapAnchor ?? wireDrag.current;
    const isSeq =
      wireDrag.snapSource !== null &&
      wireDrag.snapSource.from !== 'event' &&
      event.actions[wireDrag.snapSource.from]?.op === 'play' &&
      wireDrag.snapSource.on === 'end';
    return {
      path: bezierGeometry(startPt, wireDrag.start).path,
      isSeq,
      snapped: wireDrag.snapSource !== null,
    };
  }, [wireDrag, customPos, layoutInfo.map, event.actions]);

  const resetLayout = () => {
    persistPositions({});
    setPan({ x: 14, y: 38 });
    setZoom(layoutInfo.fitZoom);
  };

  return (
    <div
      ref={viewportRef}
      tabIndex={0}
      className={`ue-blueprint-viewport ${dragOver ? 'drop-active' : ''}`}
      onPointerDown={handleViewportPointerDown}
      onPointerMove={handleViewportPointerMove}
      onPointerUp={handleViewportPointerUp}
      onPointerCancel={handleViewportPointerCancel}
      onWheel={handleWheel}
      onKeyDown={handleKeyDown}
      onDragOver={(e) => {
        if (hasObjectDrag(e)) {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
          setDragOver(true);
        }
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        setDragOver(false);
        const payload = readObjectDrag(e);
        if (payload && (payload.kind === 'sounds' || payload.kind === 'assets' || payload.kind === 'params')) {
          e.preventDefault();
          const dropPos = clientToGraph(e.clientX, e.clientY);
          const createdIdx = onDropObject(payload.kind, payload.uuid, payload.stateValue);
          if (createdIdx !== null) {
            persistPositions({
              ...customPos,
              [`action:${createdIdx}`]: {
                x: Math.round(Math.max(12, dropPos.x - 95)),
                y: Math.round(Math.max(12, dropPos.y - 40)),
              },
            });
            onSelectNode(createdIdx);
          }
        }
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        onOpenMenu(e.clientX, e.clientY, [
          ...spawnMenuItems({ from: 'none' }, clientToGraph(e.clientX, e.clientY)),
          { label: '', divider: true },
          { label: t('自动整理蓝图布局', 'Auto-Layout Blueprint'), onSelect: resetLayout },
        ]);
      }}
    >
      <div
        className="ue-grid-layer"
        style={{
          backgroundPosition: `${pan.x}px ${pan.y}px`,
          backgroundSize: `${20 * zoom}px ${20 * zoom}px, ${100 * zoom}px ${100 * zoom}px`,
        }}
      />

      <div className="ue-graph-world" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}>
        <svg className="ue-wire-svg" width={svgW} height={svgH}>
          <defs>
            <linearGradient id="ue-grad-parallel" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#cbd5e1" />
              <stop offset="100%" stopColor="#f8fafc" />
            </linearGradient>
            <linearGradient id="ue-grad-seq" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#38bdf8" />
              <stop offset="100%" stopColor="#22d3ee" />
            </linearGradient>
          </defs>

          {wires.map((w) => {
            const isHighlighted = selectedWire === w.targetIdx || hoveredWire === w.targetIdx;
            const kindClass = w.kind === 'end' ? 'seq-exec' : 'exec';
            return (
              <g key={w.key} className={`ue-wire-group ${isHighlighted ? 'highlighted' : ''}`}>
                <path d={w.path} className={`ue-wire-glow ${kindClass}`} />
                <path d={w.path} className={`ue-wire ${kindClass} ${isPlaying ? 'live-flow' : ''}`} />
                <path
                  d={w.path}
                  className="ue-wire-hit"
                  onPointerEnter={() => setHoveredWire(w.targetIdx)}
                  onPointerLeave={() => setHoveredWire((prev) => (prev === w.targetIdx ? null : prev))}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedWire(w.targetIdx);
                    onSelectNode(null);
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    disconnectNode(w.targetIdx);
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onOpenMenu(e.clientX, e.clientY, [
                      {
                        label: t('断开此连线 (Disconnect)', 'Disconnect Wire'),
                        danger: true,
                        onSelect: () => disconnectNode(w.targetIdx),
                      },
                    ]);
                  }}
                />
              </g>
            );
          })}

          {dragPreview && (
            <g>
              <path
                d={dragPreview.path}
                className={`ue-wire-glow ${dragPreview.isSeq ? 'seq-exec' : 'exec'}`}
                style={{ opacity: dragPreview.snapped ? 0.55 : 0.25 }}
              />
              <path
                d={dragPreview.path}
                className={`ue-wire ${dragPreview.isSeq ? 'seq-exec' : 'exec'} ${
                  dragPreview.snapped ? 'snapped-wire' : 'dragging-wire'
                }`}
              />
            </g>
          )}
        </svg>

        {/* Restrained Obsidian Dark-Glass Disconnect Pill (shown ONLY when a wire is clicked/selected!) */}
        {wires.map((w) =>
          selectedWire === w.targetIdx ? (
            <button
              key={`cut-${w.key}`}
              type="button"
              className="ue-wire-action-pill"
              style={{ left: w.mid.x, top: w.mid.y }}
              aria-label={t("断开节点 {node}", "Disconnect node {node}", { node: w.targetIdx + 1 })}
              title={t('断开连线（支持双击连线、按 Delete 或 Alt+点引脚）', 'Disconnect wire (double-click, Delete, or Alt+Click pin)')}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                disconnectNode(w.targetIdx);
              }}
            >
              <IconUnlink size={11} />
              <span>{t('断开', 'Cut')}</span>
            </button>
          ) : null,
        )}

        {/* Compact On Event Entry Anchor */}
        <div
          className={`ue-entry-anchor ${
            wireDrag?.dir === 'in' && sameOutSource(wireDrag.snapSource, { from: 'event' }) ? 'pin-drop-ready' : ''
          }`}
          style={{ left: entryPos.x, top: entryPos.y, width: ENTRY_W }}
        >
          <div className="ue-entry-head" onPointerDown={(e) => startNodeMove('entry', null, e)}>
            <span className="ue-head-title">
              <IconTarget size={11} />
              <span>{t("事件触发", "On Event")}</span>
            </span>
            <span className="ue-head-badge">{mediaEvent ? 'MEDIA' : 'BUF'}</span>
          </div>
          <div className="ue-entry-body">
            <strong className="ue-node-name" title={event.uniqueName}>
              {event.uniqueName}
            </strong>
            <button
              type="button"
              className={`ue-pin-btn exec ${connectedOutputs.has('event') ? 'connected' : ''} ${
                wireDrag?.dir === 'in' && sameOutSource(wireDrag.snapSource, { from: 'event' }) ? 'pin-target' : ''
              }`}
              aria-label={t("事件触发输出", "On Event trigger output")}
              title={t(
                '并列入口引脚：拖线到任意节点实现并列触发，Alt+点击断开全部出口连线',
                'Parallel Entry: drag to any node, Alt+Click to disconnect all',
              )}
              onPointerDown={(e) =>
                beginOutWire(
                  { from: 'event' },
                  'start',
                  { x: entryPos.x + ENTRY_W - 2, y: entryPos.y + ENTRY_PIN_Y },
                  e,
                )
              }
            >
              <IconExecPin size={14} filled={connectedOutputs.has('event')} />
            </button>
          </div>
        </div>

        {/* Compact Action Nodes with In-Place Type Switcher + Magnetic Wire Snapping */}
        {event.actions.map((action, idx) => {
          const nodeId = `action:${idx}`;
          const pos = posOf(nodeId);
          const w = nodeWidth(action.op);
          const mode = actionModeOf(action);
          const targetSound = action.op === 'play' ? project.sounds.find((s) => s.uuid === action.soundId) : undefined;
          const resolvedBusId = targetSound?.busId ?? event.busId;
          const resolvedBus = project.buses.find((b) => b.uuid === resolvedBusId);
          const after = action.op !== 'delay' ? action.after : undefined;
          const isUnwired = action.op !== 'delay' && Boolean(action.unwired);
          const isConnected = !isUnwired;
          const isLiveReachable = layoutInfo.reachable.has(idx);
          const isSequentialWired = isConnected && after?.on === 'end';
          const loopVal =
            action.op === 'play'
              ? action.loop === undefined
                ? 'inherit'
                : action.loop
                  ? 'loop'
                  : 'once'
              : 'inherit';
          const delayValue = action.op !== 'delay' && typeof action.delayMs === 'number' ? action.delayMs : 0;

          const validOutDrop = wireDrag?.dir === 'out' && canConnectOutToNode(wireDrag.source, idx);
          const snappedAsTarget = wireDrag?.dir === 'out' && wireDrag.snapTargetIdx === idx;
          const invalidOutDrop = wireDrag?.dir === 'out' && !validOutDrop;
          const snappedStartOut =
            wireDrag?.dir === 'in' && sameOutSource(wireDrag.snapSource, { from: idx, on: 'start' });
          const snappedEndOut =
            wireDrag?.dir === 'in' && sameOutSource(wireDrag.snapSource, { from: idx, on: 'end' });

          const headIcon =
            action.op === 'play' ? (
              <IconPlay size={10} />
            ) : action.op === 'setGain' ? (
              <IconVolume size={11} />
            ) : action.op === 'stopSelf' ? (
              <IconStop size={10} />
            ) : action.op === 'setState' ? (
              <IconBolt size={11} />
            ) : action.op === 'setRTPC' ? (
              <IconSliders size={11} />
            ) : (
              <IconClock size={11} />
            );

          const activeStateParam =
            action.op === 'setState' ? stateParams.find((p) => p.uuid === action.parameterId) : undefined;
          const activeRtpcParam =
            action.op === 'setRTPC' ? rtpcParams.find((p) => p.uuid === action.parameterId) : undefined;

          return (
            <div
              key={nodeId}
              className={`ue-node ue-${action.op} ${!isLiveReachable ? 'ue-unwired' : ''} ${
                selectedNode === idx ? 'ue-selected' : ''
              } ${snappedAsTarget ? 'wire-snap-locked' : validOutDrop ? 'wire-drop-ready' : ''} ${
                invalidOutDrop ? 'wire-drop-invalid' : ''
              }`}
              style={{ left: pos.x, top: pos.y, width: w }}
              onPointerDown={(e) => {
                e.stopPropagation();
                onSelectNode(idx);
                setSelectedWire(null);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onOpenMenu(e.clientX, e.clientY, [
                  ...(isConnected
                    ? [
                        {
                          label: t('断开上游连线 (Disconnect)', 'Disconnect Upstream Wire'),
                          onSelect: () => disconnectNode(idx),
                        },
                      ]
                    : []),
                  ...(isUnwired || after
                    ? [
                        {
                          label: t('连到 On Event（并列入口）', 'Wire to On Event (Parallel)'),
                          onSelect: () => onRewireTrigger(idx, { from: 'event' }),
                        },
                      ]
                    : []),
                  { label: '', divider: true },
                  ...(mode !== 'play'
                    ? [
                        {
                          label: t('变更为：Play Sound（播放声音）', 'Convert to: Play Sound'),
                          disabled: !project.sounds.length,
                          onSelect: () => onChangeActionType(idx, 'play'),
                        },
                      ]
                    : []),
                  ...(mode !== 'setGainBus'
                    ? [
                        {
                          label: t('变更为：Set Bus Vol（总线音量）', 'Convert to: Set Bus Volume'),
                          onSelect: () => onChangeActionType(idx, 'setGainBus'),
                        },
                      ]
                    : []),
                  ...(mode !== 'setGainInstance'
                    ? [
                        {
                          label: t('变更为：Set Inst Vol（实例音量）', 'Convert to: Set Instance Volume'),
                          onSelect: () => onChangeActionType(idx, 'setGainInstance'),
                        },
                      ]
                    : []),
                  ...(mode !== 'stopSelf'
                    ? [
                        {
                          label: t('变更为：Stop Self（停止事件）', 'Convert to: Stop Self'),
                          onSelect: () => onChangeActionType(idx, 'stopSelf'),
                        },
                      ]
                    : []),
                  ...(mode !== 'setState' && stateParams.length > 0
                    ? [
                        {
                          label: t('变更为：Set State（切换状态）', 'Convert to: Set State'),
                          onSelect: () => onChangeActionType(idx, 'setState'),
                        },
                      ]
                    : []),
                  ...(mode !== 'setRTPC' && rtpcParams.length > 0
                    ? [
                        {
                          label: t('变更为：Set RTPC（设定参数）', 'Convert to: Set RTPC'),
                          onSelect: () => onChangeActionType(idx, 'setRTPC'),
                        },
                      ]
                    : []),
                  ...(action.op === 'play' && targetSound
                    ? [
                        { label: '', divider: true },
                        {
                          label: t('查看声音对象（Bus / 增益 / RTPC·State）', 'Inspect Sound (Bus / Gain / Bindings)'),
                          onSelect: () => onSelectObject('sounds', targetSound.uuid),
                        },
                      ]
                    : []),
                  { label: '', divider: true },
                  {
                    label: t('删除节点', 'Delete Node'),
                    danger: true,
                    disabled: event.actions.length <= 1,
                    onSelect: () => {
                      deleteActionAndRemap(idx);
                    },
                  },
                ]);
              }}
            >
              {/* Node Header: Drag to move + In-Place Action Type Selector! */}
              <div className="ue-node-head" onPointerDown={(e) => startNodeMove(nodeId, idx, e)}>
                <span className="ue-head-title">
                  {headIcon}
                  {mode !== 'delay' ? (
                    <select
                      className="ue-head-mode-select"
                      aria-label={t("节点 {node} 的动作类型", "Node {node} action type", { node: idx + 1 })}
                      title={t('直接更改此蓝图块的动作类型（自动保留连线与延迟）', 'Change node action type in-place')}
                      value={mode}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => onChangeActionType(idx, e.target.value as BlueprintActionMode)}
                    >
                      <option value="play" disabled={!project.sounds.length}>
                        {t("播放声音", "Play Sound")}
                      </option>
                      <option value="setGainBus">{t('Bus 音量', 'Bus Volume')}</option>
                      <option value="setGainInstance">{t('实例音量', 'Inst Volume')}</option>
                      <option value="stopSelf">{t('Stop 停止', 'Stop Self')}</option>
                      <option value="setState" disabled={stateParams.length === 0}>
                        {t("设置状态", "Set State")}
                      </option>
                      <option value="setRTPC" disabled={rtpcParams.length === 0}>
                        {t("设置 RTPC", "Set RTPC")}
                      </option>
                    </select>
                  ) : (
                    <span>{t("延迟", "Delay")}</span>
                  )}
                </span>
                <span className="ue-head-right">
                  {action.op === 'play' && targetSound && (
                    <button
                      type="button"
                      className="ue-head-icon-btn"
                      title={t('查看声音对象属性与绑定', 'Inspect Sound properties & bindings')}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectObject('sounds', targetSound.uuid);
                      }}
                    >
                      <IconArrowUpRight size={11} />
                    </button>
                  )}
                  <span className="ue-head-badge">#{String(idx + 1).padStart(2, '0')}</span>
                </span>
              </div>

              <div className="ue-node-body">
                {/* Pin Row 1 */}
                <div className="ue-pin-row">
                  <div className="ue-pin-in-group">
                    <button
                      type="button"
                      className={`ue-pin-btn exec ${isSequentialWired ? 'seq-pin' : ''} ${
                        isConnected ? 'connected' : 'unwired-pin'
                      } ${snappedAsTarget ? 'pin-target' : ''}`}
                      aria-label={t("节点 {node} 的触发输入", "Node {node} Trigger In", { node: idx + 1 })}
                      title={
                        isConnected
                          ? t('拖离引脚可断开或改连；Alt+点击立即断开', 'Drag off to disconnect/rewire; Alt+Click to cut')
                          : t('未连接：拖线至任意输出引脚，或从其他引脚连入此处', 'Unwired: drag to any output pin or drop an exec wire here')
                      }
                      onPointerDown={(e) =>
                        beginInWire(idx, isConnected, { x: pos.x + 2, y: pos.y + IN_PIN_Y }, e)
                      }
                    >
                      <IconExecPin size={14} filled={isConnected} />
                    </button>
                    <span className="ue-pin-label">
                      {t('触发', 'In')}
                      {delayValue > 0 ? <em className="ue-delay-tag">+{delayValue}ms</em> : null}
                    </span>
                  </div>

                  {action.op === 'play' ? (
                    <div className="ue-pin-out-group">
                      <span className="ue-pin-out-label">{t('同时', 'Start')}</span>
                      <button
                        type="button"
                        className={`ue-pin-btn exec ${connectedOutputs.has(`${idx}:start`) ? 'connected' : ''} ${
                          snappedStartOut ? 'pin-target' : ''
                        }`}
                        aria-label={t("节点 {node} 的开始输出", "Node {node} On Start", { node: idx + 1 })}
                        title={t('同时触发（并列分支）；Alt+点击断开此口连线', 'On Start (Parallel); Alt+Click to disconnect')}
                        onPointerDown={(e) =>
                          beginOutWire(
                            { from: idx, on: 'start' },
                            'start',
                            { x: pos.x + w - 2, y: pos.y + START_PIN_Y },
                            e,
                          )
                        }
                      >
                        <IconExecPin size={14} filled={connectedOutputs.has(`${idx}:start`)} />
                      </button>
                    </div>
                  ) : action.op !== 'stopSelf' ? (
                    <div className="ue-pin-out-group">
                      <span className="ue-pin-out-label">{t('执行后', 'Then')}</span>
                      <button
                        type="button"
                        className={`ue-pin-btn exec ${connectedOutputs.has(`${idx}:end`) ? 'connected' : ''} ${
                          snappedEndOut ? 'pin-target' : ''
                        }`}
                        aria-label={t("节点 {node} 的后续输出", "Node {node} Then", { node: idx + 1 })}
                        title={t('执行后触发下游节点；Alt+点击断开此口连线', 'Then: wire to next node; Alt+Click to disconnect')}
                        onPointerDown={(e) =>
                          beginOutWire(
                            { from: idx, on: 'end' },
                            'start',
                            { x: pos.x + w - 2, y: pos.y + START_PIN_Y },
                            e,
                          )
                        }
                      >
                        <IconExecPin size={14} filled={connectedOutputs.has(`${idx}:end`)} />
                      </button>
                    </div>
                  ) : (
                    <span className={`ue-state-tag ${isUnwired ? 'unwired' : ''}`}>
                      {isUnwired ? t('未连接', 'Unwired') : t('终点', 'End')}
                    </span>
                  )}
                </div>

                {/* Pin Row 2 (Play nodes): Status tag + Cyan `播完 / On Finished` pin */}
                {action.op === 'play' && (
                  <div className="ue-pin-row ue-pin-row-end">
                    <span className={`ue-state-tag ${isUnwired ? 'unwired' : isSequentialWired ? 'seq' : ''}`}>
                      {isUnwired
                        ? t('未连接', 'Unwired')
                        : after
                          ? after.on === 'end'
                            ? t("#{node} 播放结束后", "After #{node}", { node: after.index + 1 })
                            : t("与 #{node} 同时", "With #{node}", { node: after.index + 1 })
                          : t('事件并列', 'Parallel')}
                    </span>
                    <div className="ue-pin-out-group">
                      <span className="ue-pin-out-label seq">{t('播完', 'Done')}</span>
                      <button
                        type="button"
                        className={`ue-pin-btn exec seq-pin ${connectedOutputs.has(`${idx}:end`) ? 'connected' : ''} ${
                          snappedEndOut ? 'pin-target' : ''
                        }`}
                        aria-label={t("节点 {node} 的播放结束输出", "Node {node} On Finished", { node: idx + 1 })}
                        title={t('播完后触发（串联顺序播放）；Alt+点击断开此口连线', 'On Finished (Sequential); Alt+Click to disconnect')}
                        onPointerDown={(e) =>
                          beginOutWire(
                            { from: idx, on: 'end' },
                            'end',
                            { x: pos.x + w - 2, y: pos.y + END_PIN_Y },
                            e,
                          )
                        }
                      >
                        <IconSeqPin size={16} filled={connectedOutputs.has(`${idx}:end`)} />
                      </button>
                    </div>
                  </div>
                )}

                {/* 1. COMPACT PLAY SOUND BODY */}
                {action.op === 'play' && (
                  <>
                    <select
                      className="ue-inline-select"
                      aria-label={t("播放节点 {node} 的声音", "Play node {node} sound", { node: idx + 1 })}
                      value={action.soundId}
                      onChange={(e) => onRewireSound(idx, e.target.value)}
                    >
                      {project.sounds.map((s) => (
                        <option key={s.uuid} value={s.uuid}>
                          {nameOf(s)} ({s.type})
                        </option>
                      ))}
                    </select>

                    <div className="ue-prop-row-3">
                      <label>
                        <span>{t('延迟', 'Delay')}</span>
                        <BpNumberInput
                          min={0}
                          max={60000}
                          step={10}
                          disabled={mediaEvent}
                          ariaLabel={`Play ${idx + 1} delay`}
                          value={delayValue}
                          onCommit={(v) =>
                            editEvent((ev) => {
                              const a = ev.actions[idx];
                              if (a?.op !== 'play') return;
                              if (v === 0) delete a.delayMs;
                              else a.delayMs = v;
                            })
                          }
                        />
                      </label>
                      <label>
                        <span>{t('淡入', 'Fade')}</span>
                        <BpNumberInput
                          min={0}
                          max={60000}
                          step={10}
                          ariaLabel={`Play ${idx + 1} fade in`}
                          value={typeof action.fadeInMs === 'number' ? action.fadeInMs : 0}
                          onCommit={(v) =>
                            editEvent((ev) => {
                              const a = ev.actions[idx];
                              if (a?.op !== 'play') return;
                              if (v === 0) delete a.fadeInMs;
                              else a.fadeInMs = v;
                            })
                          }
                        />
                      </label>
                      <label>
                        <span>{t('循环', 'Loop')}</span>
                        <select
                          aria-label={t("节点 {node} 的循环模式", "Loop mode {node}", { node: idx + 1 })}
                          value={loopVal}
                          onChange={(e) =>
                            editEvent((ev) => {
                              const a = ev.actions[idx];
                              if (a?.op !== 'play') return;
                              if (e.target.value === 'inherit') delete a.loop;
                              else a.loop = e.target.value === 'loop';
                            })
                          }
                        >
                          <option value="inherit">{t('继承', 'Auto')}</option>
                          <option value="loop">{t('循环', 'Loop')}</option>
                          <option value="once">{t('单次', 'Once')}</option>
                        </select>
                      </label>
                    </div>

                    {targetSound && (
                      <div className="ue-node-sub">
                        <span
                          title={`${t('总线', 'Bus')} ${resolvedBus?.name ?? t('主总线', 'Master bus')} · ${targetSound.gainDb} dB · ${t('上限', 'Max')} ${targetSound.maxInstances ?? event.maxInstances}`}
                        >
                          {resolvedBus?.name ?? 'Master'} · {targetSound.gainDb >= 0 ? `+${targetSound.gainDb}` : targetSound.gainDb}dB · Max{' '}
                          {targetSound.maxInstances ?? event.maxInstances}
                        </span>
                      </div>
                    )}
                  </>
                )}

                {/* 2. COMPACT SET VOLUME BODY */}
                {action.op === 'setGain' && (
                  <>
                    <div className="ue-prop-row-2">
                      <select
                        className="ue-inline-select"
                        aria-label={t("增益节点 {node} 的目标", "SetGain {node} target", { node: idx + 1 })}
                        value={action.target}
                        onChange={(e) =>
                          editEvent((ev) => {
                            const a = ev.actions[idx];
                            if (a?.op !== 'setGain') return;
                            const nextTarget = e.target.value as 'bus' | 'instance';
                            a.target = nextTarget;
                            if (nextTarget === 'bus') a.busId = a.busId ?? project.buses[0]?.uuid;
                            else delete a.busId;
                          })
                        }
                      >
                        <option value="bus">{t("总线", "Bus")}</option>
                        <option value="instance">{t('实例', 'Inst')}</option>
                      </select>
                      {action.target === 'bus' ? (
                        <select
                          className="ue-inline-select"
                          aria-label={t("增益节点 {node} 的总线", "SetGain {node} bus", { node: idx + 1 })}
                          value={action.busId ?? project.buses[0]?.uuid ?? ''}
                          onChange={(e) =>
                            editEvent((ev) => {
                              const a = ev.actions[idx];
                              if (a?.op === 'setGain') a.busId = e.target.value;
                            })
                          }
                        >
                          {project.buses.map((b) => (
                            <option key={b.uuid} value={b.uuid}>
                              {b.name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className={`ue-state-tag ${isUnwired ? 'unwired' : ''}`} style={{ alignSelf: 'center' }}>
                          {isUnwired ? t('未连接', 'Unwired') : t('当前事件实例', 'This Instance')}
                        </span>
                      )}
                    </div>

                    <div className="ue-prop-row-3">
                      <label>
                        <span>dB</span>
                        <BpNumberInput
                          min={-120}
                          max={24}
                          step={0.5}
                          ariaLabel={`SetGain ${idx + 1} gain`}
                          value={action.gainDb}
                          onCommit={(v) =>
                            editEvent((ev) => {
                              const a = ev.actions[idx];
                              if (a?.op === 'setGain') a.gainDb = v;
                            })
                          }
                        />
                      </label>
                      <label>
                        <span>{t('淡变', 'Fade')}</span>
                        <BpNumberInput
                          min={0}
                          max={60000}
                          step={10}
                          ariaLabel={`SetGain ${idx + 1} fade`}
                          value={action.fadeMs}
                          onCommit={(v) =>
                            editEvent((ev) => {
                              const a = ev.actions[idx];
                              if (a?.op === 'setGain') a.fadeMs = v;
                            })
                          }
                        />
                      </label>
                      <label>
                        <span>{t('延迟', 'Delay')}</span>
                        <BpNumberInput
                          min={0}
                          max={60000}
                          step={10}
                          value={delayValue}
                          onCommit={(v) =>
                            editEvent((ev) => {
                              const a = ev.actions[idx];
                              if (a?.op !== 'setGain') return;
                              if (v === 0) delete a.delayMs;
                              else a.delayMs = v;
                            })
                          }
                        />
                      </label>
                    </div>
                  </>
                )}

                {/* 3. COMPACT STOP SELF BODY */}
                {action.op === 'stopSelf' && (
                  <div className="ue-prop-row-2">
                    <label>
                      <span>{t('延迟 ms', 'Delay')}</span>
                      <BpNumberInput
                        min={0}
                        max={60000}
                        step={10}
                        value={delayValue}
                        onCommit={(v) =>
                          editEvent((ev) => {
                            const a = ev.actions[idx];
                            if (a?.op !== 'stopSelf') return;
                            if (v === 0) delete a.delayMs;
                            else a.delayMs = v;
                          })
                        }
                      />
                    </label>
                    <label>
                      <span>{t('淡出 ms', 'Fade')}</span>
                      <BpNumberInput
                        min={0}
                        max={60000}
                        step={10}
                        ariaLabel={`StopSelf ${idx + 1} fade`}
                        value={action.fadeMs}
                        onCommit={(v) =>
                          editEvent((ev) => {
                            const a = ev.actions[idx];
                            if (a?.op === 'stopSelf') a.fadeMs = v;
                          })
                        }
                      />
                    </label>
                  </div>
                )}

                {/* 4. COMPACT SET STATE BODY */}
                {action.op === 'setState' && (
                  <>
                    <select
                      className="ue-inline-select"
                      aria-label={t("状态节点 {node} 的参数", "SetState {node} param", { node: idx + 1 })}
                      value={action.parameterId}
                      onChange={(e) =>
                        editEvent((ev) => {
                          const a = ev.actions[idx];
                          const found = stateParams.find((p) => p.uuid === e.target.value);
                          if (a?.op === 'setState' && found && found.type === 'state') {
                            a.parameterId = found.uuid;
                            a.value = found.default;
                          }
                        })
                      }
                    >
                      {stateParams.map((p) => (
                        <option key={p.uuid} value={p.uuid}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <div className="ue-prop-row-2">
                      <label>
                        <span>{t('目标值', 'Value')}</span>
                        <select
                          aria-label={t("状态节点 {node} 的目标值", "SetState {node} value", { node: idx + 1 })}
                          value={action.value}
                          onChange={(e) =>
                            editEvent((ev) => {
                              const a = ev.actions[idx];
                              if (a?.op === 'setState') a.value = e.target.value;
                            })
                          }
                        >
                          {(activeStateParam?.type === 'state' ? activeStateParam.values : [action.value]).map((v) => (
                            <option key={v} value={v}>
                              {v}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        <span>{t('延迟 ms', 'Delay')}</span>
                        <BpNumberInput
                          min={0}
                          max={60000}
                          step={10}
                          value={delayValue}
                          onCommit={(v) =>
                            editEvent((ev) => {
                              const a = ev.actions[idx];
                              if (a?.op !== 'setState') return;
                              if (v === 0) delete a.delayMs;
                              else a.delayMs = v;
                            })
                          }
                        />
                      </label>
                    </div>
                  </>
                )}

                {/* 5. COMPACT SET RTPC BODY */}
                {action.op === 'setRTPC' && (
                  <>
                    <select
                      className="ue-inline-select"
                      aria-label={t("RTPC 节点 {node} 的参数", "SetRTPC {node} param", { node: idx + 1 })}
                      value={action.parameterId}
                      onChange={(e) =>
                        editEvent((ev) => {
                          const a = ev.actions[idx];
                          const found = rtpcParams.find((p) => p.uuid === e.target.value);
                          if (a?.op === 'setRTPC' && found && found.type === 'rtpc') {
                            a.parameterId = found.uuid;
                            a.value = found.default;
                          }
                        })
                      }
                    >
                      {rtpcParams.map((p) => (
                        <option key={p.uuid} value={p.uuid}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <div className="ue-prop-row-2">
                      <label>
                        <span>{t('目标值', 'Value')}</span>
                        <BpNumberInput
                          min={activeRtpcParam?.type === 'rtpc' ? activeRtpcParam.range.min : -1000}
                          max={activeRtpcParam?.type === 'rtpc' ? activeRtpcParam.range.max : 1000}
                          step={1}
                          ariaLabel={`SetRTPC ${idx + 1} value`}
                          value={action.value}
                          onCommit={(v) =>
                            editEvent((ev) => {
                              const a = ev.actions[idx];
                              if (a?.op === 'setRTPC') a.value = v;
                            })
                          }
                        />
                      </label>
                      <label>
                        <span>{t('延迟 ms', 'Delay')}</span>
                        <BpNumberInput
                          min={0}
                          max={60000}
                          step={10}
                          value={delayValue}
                          onCommit={(v) =>
                            editEvent((ev) => {
                              const a = ev.actions[idx];
                              if (a?.op !== 'setRTPC') return;
                              if (v === 0) delete a.delayMs;
                              else a.delayMs = v;
                            })
                          }
                        />
                      </label>
                    </div>
                  </>
                )}

                {action.op === 'delay' && (
                  <label className="ue-legacy-delay">
                    <span>ms</span>
                    <BpNumberInput
                      min={0}
                      max={60000}
                      step={10}
                      value={action.ms}
                      onCommit={(v) =>
                        editEvent((ev) => {
                          const a = ev.actions[idx];
                          if (a?.op === 'delay') a.ms = v;
                        })
                      }
                    />
                  </label>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Sleek Compact Top HUD */}
      <div className="ue-hud-top">
        <span className="ue-legend-pill">
          <i className="ue-dot white" /> {t('白线 并列', 'Parallel')}
          <span className="ue-sep" />
          <i className="ue-dot cyan" /> {t('青线 播完串联', 'Sequential')}
        </span>
        <span className="ue-hud-tip">
          {t('拖引脚磁吸连线 · 节点顶栏可原地变更为音量/停止/参数', 'Magnetic pin wiring · Switch node type right in its header')}
        </span>
      </div>

      {/* Compact Node Toolbar (spawns UNWIRED nodes — zero auto-wiring!) */}
      <div className="ue-hud-bottom">
        <button
          className="btn compact blue"
          disabled={mediaEvent || !project.sounds.length}
          title={t('添加未连接的 Play 节点', 'Add unwired Play node')}
          onClick={() => spawnAt('play', { from: 'none' })}
        >
          <IconPlay size={10} /> {t("+ 播放", "+ Play")}
        </button>
        <button
          className="btn compact"
          disabled={mediaEvent}
          title={t('添加未连接的音量控制节点（可设 Bus / 实例音量）', 'Add unwired Volume node')}
          onClick={() => spawnAt('setGainBus', { from: 'none' })}
        >
          <IconVolume size={11} /> {t('+ 音量', '+ Vol')}
        </button>
        <button
          className="btn compact"
          disabled={mediaEvent || stateParams.length === 0}
          title={
            stateParams.length === 0
              ? t('请先在游戏同步中创建一个 State 状态组', 'Create a State Group in Game Syncs first')
              : t('添加未连接的 Set State 节点（切换全局状态）', 'Add unwired Set State node')
          }
          onClick={() => spawnAt('setState', { from: 'none' })}
        >
          <IconBolt size={10} /> {t('+ 状态', '+ State')}
        </button>
        <button
          className="btn compact"
          disabled={mediaEvent || rtpcParams.length === 0}
          title={
            rtpcParams.length === 0
              ? t('请先在游戏同步中创建一个 RTPC 参数', 'Create an RTPC parameter in Game Syncs first')
              : t('添加未连接的 Set RTPC 节点', 'Add unwired Set RTPC node')
          }
          onClick={() => spawnAt('setRTPC', { from: 'none' })}
        >
          <IconSliders size={10} /> {t('+ RTPC', '+ RTPC')}
        </button>
        <button
          className="btn compact"
          disabled={mediaEvent}
          title={t('添加未连接的停止事件节点', 'Add unwired Stop node')}
          onClick={() => spawnAt('stopSelf', { from: 'none' })}
        >
          <IconStop size={10} /> {t("+ 停止", "+ Stop")}
        </button>
        <span className="topbar-divider" style={{ height: 16 }} />
        <button className="btn compact" onClick={resetLayout} title={t('自动整理布局', 'Auto-Layout')}>
          <IconLayoutGrid size={11} /> {t('整理', 'Fit')}
        </button>
        <button
          className="btn icon-only compact"
          style={{ width: 24, height: 24 }}
          aria-label={t("缩小", "Zoom out")}
          onClick={() => setZoom((z) => Math.max(0.45, +(z - 0.1).toFixed(2)))}
        >
          <IconMinus size={11} />
        </button>
        <span className="mono" style={{ fontSize: 10.5, minWidth: 34, textAlign: 'center', color: 'var(--text-secondary)' }}>
          {Math.round(zoom * 100)}%
        </span>
        <button
          className="btn icon-only compact"
          style={{ width: 24, height: 24 }}
          aria-label={t("放大", "Zoom in")}
          onClick={() => setZoom((z) => Math.min(1.45, +(z + 0.1).toFixed(2)))}
        >
          <IconPlus size={11} />
        </button>
      </div>
    </div>
  );
}
