import { useEffect, useRef } from 'react';
import type { DragEvent as ReactDragEvent, PointerEvent as ReactPointerEvent } from 'react';
import type { Kind } from './model.js';

export interface MenuItem {
  label: string;
  shortcut?: string;
  danger?: boolean;
  disabled?: boolean;
  divider?: boolean;
  onSelect?: () => void;
}

export interface ContextMenuState {
  x: number;
  y: number;
  items: MenuItem[];
}

export function ContextMenu({
  menu,
  onClose,
}: {
  menu: ContextMenuState | null;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onDown);
    window.addEventListener('blur', onClose);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('blur', onClose);
    };
  }, [menu, onClose]);

  if (!menu) return null;

  const estimatedWidth = 224;
  const estimatedHeight = menu.items.length * 32 + 12;
  const left = Math.min(menu.x, Math.max(8, window.innerWidth - estimatedWidth - 8));
  const top = Math.min(menu.y, Math.max(8, window.innerHeight - estimatedHeight - 8));

  return (
    <div
      ref={ref}
      className="context-menu"
      role="menu"
      style={{ left, top }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {menu.items.map((item, idx) =>
        item.divider ? (
          <div className="context-divider" key={`div-${idx}`} />
        ) : (
          <button
            key={`${item.label}-${idx}`}
            type="button"
            role="menuitem"
            disabled={item.disabled}
            className={`context-item ${item.danger ? 'danger' : ''}`}
            onClick={() => {
              onClose();
              item.onSelect?.();
            }}
          >
            <span>{item.label}</span>
            {item.shortcut && <kbd className="context-shortcut">{item.shortcut}</kbd>}
          </button>
        ),
      )}
    </div>
  );
}

export function SplitHandle({
  direction,
  onDrag,
  onDoubleClick,
  ariaLabel,
}: {
  direction: 'vertical' | 'horizontal';
  onDrag: (deltaPx: number) => void;
  onDoubleClick?: () => void;
  ariaLabel: string;
}) {
  const startRef = useRef<number | null>(null);

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    startRef.current = direction === 'vertical' ? e.clientX : e.clientY;
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (startRef.current === null) return;
    const current = direction === 'vertical' ? e.clientX : e.clientY;
    const delta = current - startRef.current;
    if (delta !== 0) {
      startRef.current = current;
      onDrag(delta);
    }
  };

  const onPointerUp = () => {
    startRef.current = null;
  };

  return (
    <div
      role="separator"
      aria-orientation={direction}
      aria-label={ariaLabel}
      className={`split-handle ${direction}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={onDoubleClick}
    />
  );
}

export const AUDIVREN_DND_MIME = 'application/x-audivren-object';

export interface DragPayload {
  kind: Kind | 'workUnit';
  uuid: string;
  name: string;
  stateValue?: string;
}

export function startObjectDrag(e: ReactDragEvent, payload: DragPayload) {
  e.dataTransfer.setData(AUDIVREN_DND_MIME, JSON.stringify(payload));
  e.dataTransfer.setData('text/plain', payload.name);
  e.dataTransfer.effectAllowed = 'copyMove';
}

export function readObjectDrag(e: ReactDragEvent): DragPayload | null {
  const raw = e.dataTransfer.getData(AUDIVREN_DND_MIME);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<DragPayload>;
    if (parsed.kind && parsed.uuid) {
      return {
        kind: parsed.kind,
        uuid: parsed.uuid,
        name: parsed.name ?? '',
        ...(typeof parsed.stateValue === 'string' ? { stateValue: parsed.stateValue } : {}),
      };
    }
  } catch {
    return null;
  }
  return null;
}

export function hasObjectDrag(e: ReactDragEvent): boolean {
  return Array.from(e.dataTransfer.types).includes(AUDIVREN_DND_MIME);
}
