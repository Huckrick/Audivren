import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { Audition } from './player.js';
import { toDecibels } from './preview-mixer.js';
import type { Translate } from './localization.js';

const FLOOR_DB = -60;
const CEILING_DB = 6;
const ticks = [6, 0, -12, -24, -36, -48, -60];
const meterScale = (db: number) => Math.min(1, Math.max(0, (db - FLOOR_DB) / (CEILING_DB - FLOOR_DB)));

export function LevelMeter({ player, active, name, bus, vertical = false, t }: {
  player: Audition;
  active: boolean;
  name: string;
  bus?: string;
  vertical?: boolean;
  t: Translate;
}) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = root.current;
    if (!element) return;
    const channels = [...element.querySelectorAll<HTMLElement>('.meter-channel')];
    const readout = element.querySelector<HTMLOutputElement>('output');
    let raf = 0, lastTick = -Infinity, clipUntil = 0;
    const held = [-120, -120];
    const holdUntil = [0, 0];

    const draw = (now: number) => {
      const { leftDb, rightDb, leftPeak, rightPeak } = player.sampleMeters(bus);
      const rms = [leftDb, rightDb];
      const peaks = [toDecibels(leftPeak), toDecibels(rightPeak)];
      const peak = Math.max(...peaks);
      if (peak >= 0) clipUntil = now + 1200;
      channels.forEach((channel, i) => {
        const current = peaks[i]!;
        if (current >= held[i]! || now >= holdUntil[i]!) {
          held[i] = current;
          holdUntil[i] = now + 500;
        }
        channel.style.setProperty('--meter-rms', `${meterScale(rms[i]!) * 100}%`);
        channel.style.setProperty('--meter-peak', `${meterScale(held[i]!) * 100}%`);
      });
      element.dataset.signal = String(peak > FLOOR_DB);
      element.dataset.clipping = String(now < clipUntil);
      if (readout) readout.value = peak > -120 ? `${peak.toFixed(1)} dBFS` : '−∞ dBFS';
    };
    const poll = (now: number) => {
      if (now - lastTick >= 34) { draw(now); lastTick = now; }
      raf = requestAnimationFrame(poll);
    };
    if (active) raf = requestAnimationFrame(poll);
    else draw(0);
    return () => cancelAnimationFrame(raf);
  }, [active, player, bus]);

  return (
    <div ref={root} className={`level-meter${vertical ? ' vertical' : ''}`}
      aria-label={t('电平表 · {name}', 'Level meter · {name}', { name })} data-meter={name}>
      <div className="meter-scale">
        {ticks.map((db) => <span key={db} style={{ '--meter-tick': `${meterScale(db) * 100}%` } as CSSProperties}>{db}</span>)}
      </div>
      <div className="meter-channels">
        {['L', 'R'].map((channel) => <div key={channel} className="meter-channel" aria-label={channel}>
          <i className="meter-rms" /><i className="meter-peak" />
        </div>)}
      </div>
      <output aria-label={t('峰值', 'Peak')}>−∞ dBFS</output>
    </div>
  );
}

export function BusFader({ name, gainDb, onPreview, onCommit }: {
  name: string;
  gainDb: number;
  onPreview: (db: number) => void;
  onCommit: (db: number) => void;
}) {
  const [draft, setDraft] = useState<number>();
  const drag = useRef<{ db: number } | undefined>(undefined);
  const control = useRef<HTMLInputElement>(null);
  const value = Math.max(-60, Math.min(12, draft ?? gainDb));
  const move = (track: HTMLDivElement, clientY: number) => {
    if (!drag.current) return;
    const rect = track.getBoundingClientRect();
    const fraction = Math.min(1, Math.max(0, 1 - (clientY - rect.top) / rect.height));
    const db = Math.round((-60 + fraction * 72) * 2) / 2;
    drag.current.db = db;
    setDraft(db);
    onPreview(db);
  };
  const finish = (commit: boolean) => {
    if (!drag.current) return;
    const value = drag.current.db;
    drag.current = undefined;
    setDraft(undefined);
    if (commit && value !== gainDb) onCommit(value);
    else onPreview(gainDb);
  };
  return <div className="bus-fader">
    <div className="fader-groove" style={{ '--fader-position': `${100 * (value + 60) / 72}%` } as CSSProperties}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        control.current?.focus();
        drag.current = { db: gainDb };
        event.currentTarget.setPointerCapture(event.pointerId);
        move(event.currentTarget, event.clientY);
      }}
      onPointerMove={(event) => move(event.currentTarget, event.clientY)}
      onPointerUp={() => finish(true)}
      onLostPointerCapture={() => finish(true)}
      onPointerCancel={() => finish(false)}
      onDoubleClick={() => onCommit(0)}
    >
      <div className="fader-rail" aria-hidden="true"><i /></div>
      <input ref={control} type="range" aria-label={`${name} gain`} aria-orientation="vertical" min={-60} max={12} step={0.5}
        value={value} onBlur={() => finish(true)} onChange={(event) => onCommit(Number(event.currentTarget.value))} />
    </div>
    <span className="mono">{(draft ?? gainDb).toFixed(1)} dB</span>
  </div>;
}
