import { wireActions } from '@audivren/runtime-core';
import type { AuthoringProject } from '@audivren/contracts';
export type Project = AuthoringProject;
export type Asset = Project['assets'][number];
export type Sound = Project['sounds'][number];
export type Event = Project['events'][number];
export type Param = Project['params'][number];
export type Bank = Project['banks'][number];
export type Bus = Project['buses'][number];
export type Kind = 'assets' | 'sounds' | 'events' | 'params' | 'buses' | 'banks';

export const id = () => crypto.randomUUID();
export const nameOf = (o: { [key: string]: unknown }) =>
  String(o.name ?? o.uniqueName ?? o.path ?? o.type ?? 'Object');

export function uniqueLabel(existing: Iterable<string>, base: string, suffix = ''): string {
  const taken = new Set(existing);
  const first = `${base}${suffix}`;
  if (!taken.has(first)) return first;
  let n = 2;
  while (taken.has(`${base}_${n}${suffix}`)) n++;
  return `${base}_${n}${suffix}`;
}

export function isMediaSound(project: Project, soundUuid: string): boolean {
  const s = project.sounds.find((item) => item.uuid === soundUuid);
  if (!s || s.type !== 'single') return false;
  return project.assets.find((a) => a.uuid === s.assetId)?.playbackMode === 'media';
}

export function isMediaEvent(project: Project, event: Event): boolean {
  return event.actions.some((a) => a.op === 'play' && isMediaSound(project, a.soundId));
}

export function wouldCreateSoundCycle(sounds: Sound[], parentId: string, candidateChildId: string): boolean {
  if (parentId === candidateChildId) return true;
  const map = new Map(sounds.map((s) => [s.uuid, s]));
  const stack = [candidateChildId];
  const visited = new Set<string>();
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (cur === parentId) return true;
    if (visited.has(cur)) continue;
    visited.add(cur);
    const s = map.get(cur);
    if (!s || s.type === 'single') continue;
    if (s.type === 'switch') {
      for (const b of s.branches) stack.push(b.soundId);
    } else {
      for (const c of s.children) stack.push(c);
    }
  }
  return false;
}

export function wouldCreateBankCycle(banks: Bank[], bankId: string, candidateDepId: string): boolean {
  if (bankId === candidateDepId) return true;
  const map = new Map(banks.map((b) => [b.uuid, b]));
  const stack = [candidateDepId];
  const visited = new Set<string>();
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (cur === bankId) return true;
    if (visited.has(cur)) continue;
    visited.add(cur);
    const b = map.get(cur);
    if (!b) continue;
    for (const d of b.dependencies) stack.push(d);
  }
  return false;
}

export function wouldCreateBusCycle(buses: Bus[], busId: string, candidateParentId: string): boolean {
  if (busId === candidateParentId) return true;
  const map = new Map(buses.map((b) => [b.uuid, b]));
  let cur: string | undefined = candidateParentId;
  const visited = new Set<string>();
  while (cur) {
    if (cur === busId) return true;
    if (visited.has(cur)) return true;
    visited.add(cur);
    cur = map.get(cur)?.parentId ?? undefined;
  }
  return false;
}

/** Enforces Rust validator invariant: curve inputs strictly increase within [min, max]. */
export function normalizeCurve(
  points: { input: number; output: number }[],
  min: number,
  max: number,
): [{ input: number; output: number }, { input: number; output: number }, ...{ input: number; output: number }[]] {
  const sorted = [...points]
    .map((pt) => ({
      input: Math.max(min, Math.min(max, Number.isFinite(pt.input) ? pt.input : min)),
      output: Number.isFinite(pt.output) ? pt.output : 0,
    }))
    .sort((a, b) => a.input - b.input);

  const eps = Math.max(0.001, (max - min) * 0.0005);
  const clean: { input: number; output: number }[] = [];
  for (const pt of sorted) {
    if (!clean.length) {
      clean.push(pt);
    } else {
      const prev = clean[clean.length - 1]!;
      const nextInput = pt.input <= prev.input ? Math.min(max, +(prev.input + eps).toFixed(4)) : pt.input;
      if (nextInput > prev.input) {
        clean.push({ input: nextInput, output: pt.output });
      }
    }
  }
  if (clean.length < 2) {
    return [
      { input: min, output: clean[0]?.output ?? -24 },
      { input: max, output: clean[0]?.output ?? 0 },
    ];
  }
  return clean as [
    { input: number; output: number },
    { input: number; output: number },
    ...{ input: number; output: number }[],
  ];
}

interface Change {
  label: string;
  before: Project;
  after: Project;
}

/** All authoring writes pass through this model; runtime/session metadata is separate. */
export class CommandModel {
  project: Project;
  version = 0;
  private past: Change[] = [];
  private future: Change[] = [];
  private listeners = new Set<() => void>();

  constructor(project: Project) {
    this.project = structuredClone(project);
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  private changed() {
    this.version++;
    for (const fn of this.listeners) fn();
  }

  execute(label: string, apply: (draft: Project) => void) {
    const before = this.project;
    const after = structuredClone(before);
    apply(after);
    if (JSON.stringify(before) === JSON.stringify(after)) return;
    this.past.push({ label, before, after });
    if (this.past.length > 100) this.past.shift();
    this.future = [];
    this.project = after;
    this.changed();
  }

  undo() {
    const change = this.past.pop();
    if (!change) return;
    this.future.push(change);
    this.project = structuredClone(change.before);
    this.changed();
  }

  redo() {
    const change = this.future.pop();
    if (!change) return;
    this.past.push(change);
    this.project = structuredClone(change.after);
    this.changed();
  }

  get canUndo() {
    return this.past.length > 0;
  }
  get canRedo() {
    return this.future.length > 0;
  }
  get undoLabel() {
    return this.past.at(-1)?.label;
  }

  acceptRegistry(registry: Project['registry']) {
    this.project = { ...this.project, registry };
  }

  rename(kind: Kind, uuid: string, nextName: string) {
    const trimmed = nextName.trim();
    if (!trimmed) return;
    this.execute(`Rename ${kind}`, (p) => {
      const entity = p[kind].find((v) => v.uuid === uuid);
      if (!entity) return;
      const collision = p[kind].some((v) => v.uuid !== uuid && nameOf(v) === trimmed);
      if (collision) throw new Error(`Name "${trimmed}" already exists in ${kind}`);
      if (kind === 'events') (entity as Event).uniqueName = trimmed;
      else (entity as Record<string, unknown>).name = trimmed;
    });
  }

  setAssetLoadPolicy(assetUuid: string, loadPolicy: 'resident' | 'on-demand' | 'media') {
    this.execute('Change load policy', (p) => {
      const asset = p.assets.find((a) => a.uuid === assetUuid);
      if (!asset) return;
      if (loadPolicy === 'media') {
        // Ensure no complex container references a single sound backed by this asset
        const singleIds = new Set(
          p.sounds.filter((s) => s.type === 'single' && s.assetId === assetUuid).map((s) => s.uuid),
        );
        const insideContainer = p.sounds.some((s) => {
          if (s.type === 'switch') return s.branches.some((b) => singleIds.has(b.soundId));
          if (s.type !== 'single') return s.children.some((c) => singleIds.has(c));
          return false;
        });
        if (insideContainer) {
          throw new Error(
            'Asset is used inside a Container; remove it from containers before switching to Media BGM mode.',
          );
        }
        const multiActionEvent = p.events.find(
          (ev) => ev.actions.length > 1 && ev.actions.some((a) => a.op === 'play' && singleIds.has(a.soundId)),
        );
        if (multiActionEvent) {
          throw new Error(
            `Asset is used by multi-action event "${multiActionEvent.uniqueName}"; Media BGM requires a single-action event.`,
          );
        }
        asset.loadPolicy = 'media';
        asset.playbackMode = 'media';
        asset.loop = null;
        for (const s of p.sounds) {
          if (s.type === 'single' && s.assetId === assetUuid) {
            s.pitchSemitones = 0;
            if (s.bindings) s.bindings = s.bindings.filter((b) => b.target === 'gain');
          }
        }
        for (const ev of p.events) {
          const usesMedia = ev.actions.some((a) => a.op === 'play' && singleIds.has(a.soundId));
          if (usesMedia) {
            ev.pitchSemitones = 0;
            if (ev.bindings) ev.bindings = ev.bindings.filter((b) => b.target === 'gain');
          }
        }
      } else {
        asset.loadPolicy = loadPolicy;
        asset.playbackMode = 'buffer';
      }
    });
  }

  import(assets: Asset[], targetWorkUnitUuid?: string) {
    this.execute('Import audio', (p) => {
      p.licenses ??= [];
      if (!p.licenses.some((l) => l.id === 'owner-import-unreviewed')) {
        p.licenses.push({
          id: 'owner-import-unreviewed',
          name: 'Imported audio',
          rights: 'unreviewed',
          source: 'Local import (unreviewed)',
        });
      }
      if (!p.workUnits.length) {
        p.workUnits.push({ uuid: id(), name: 'WU_Main', objects: [], dependencies: [] });
      }
      const wu = p.workUnits.find((w) => w.uuid === targetWorkUnitUuid) ?? p.workUnits[0]!;
      for (const raw of assets) {
        const asset = structuredClone(raw);
        const rawName = nameOf(asset);
        const extMatch = rawName.match(/(\.[^.]+)$/);
        const ext = extMatch ? extMatch[1] : '';
        const baseName = ext ? rawName.slice(0, -ext.length) : rawName;
        (asset as Record<string, unknown>).name = uniqueLabel(
          p.assets.map((a) => nameOf(a)),
          baseName,
          ext,
        );
        p.assets.push(asset);

        const soundName = uniqueLabel(
          p.sounds.map((s) => nameOf(s)),
          baseName,
        );
        const sound: Sound = {
          uuid: id(),
          name: soundName,
          type: 'single',
          assetId: asset.uuid,
          gainDb: 0,
          pitchSemitones: 0,
          busId: (p.buses.find((b) => b.name === (asset.playbackMode === 'media' ? 'Music' : 'SFX')) ?? p.buses[0]).uuid,
          maxInstances: asset.playbackMode === 'media' ? 1 : 8,
          cooldownMs: 0,
        };
        p.sounds.push(sound);

        const stem = soundName.replace(/[^\p{L}\p{N}_-]/gu, '_').slice(0, 56) || 'audio';
        const eventName = uniqueLabel(
          p.events.map((e) => e.uniqueName),
          stem,
          '.play',
        );
        const event: Event = {
          uuid: id(),
          uniqueName: eventName,
          busId: (p.buses.find((b) => b.name === (asset.playbackMode === 'media' ? 'Music' : 'SFX')) ?? p.buses[0])
            .uuid,
          actions: [{ op: 'play', soundId: sound.uuid, ...(asset.playbackMode === 'media' ? { loop: true } : {}) }],
          priority: 50,
          maxInstances: asset.playbackMode === 'media' ? 1 : 8,
          cooldownMs: 0,
        };
        p.events.push(event);
        if (!p.banks.length) {
          p.banks.push({
            uuid: id(),
            name: 'Main',
            entryEvents: [],
            dynamicKeep: [],
            dependencies: [],
            budgetBytes: 64 * 1024 * 1024,
            unloadPolicy: 'stop',
          });
        }
        p.banks[0]!.entryEvents.push(event.uuid);
        wu.objects.push(asset.uuid, sound.uuid, event.uuid);
      }
    });
  }

  duplicate(kind: Kind, uuid: string): string | undefined {
    let createdId: string | undefined;
    this.execute(`Duplicate ${kind}`, (p) => {
      const source = p[kind].find((v) => v.uuid === uuid);
      if (!source) return;
      const copy = structuredClone(source) as Record<string, unknown>;
      const nextId = id();
      copy.uuid = nextId;
      if (kind === 'events') {
        const base = String(copy.uniqueName ?? 'event');
        copy.uniqueName = uniqueLabel(
          p.events.map((e) => e.uniqueName),
          `${base}_copy`,
        );
      } else {
        const base = String(copy.name ?? 'Object');
        copy.name = uniqueLabel(
          p[kind].map((item) => nameOf(item)),
          `${base}_Copy`,
        );
      }
      if (kind === 'buses' && !copy.parentId) {
        copy.parentId = p.buses[0].uuid;
      }
      (p[kind] as unknown[]).push(copy);
      const ownerWu = p.workUnits.find((w) => w.objects.includes(uuid));
      if (ownerWu) ownerWu.objects.push(nextId);
      createdId = nextId;
    });
    return createdId;
  }

  createSoundForAsset(assetUuid: string): string | undefined {
    let createdId: string | undefined;
    this.execute('Create sound from asset', (p) => {
      const asset = p.assets.find((a) => a.uuid === assetUuid);
      if (!asset) return;
      const nextId = id();
      const base = nameOf(asset).replace(/\.[^.]+$/, '');
      p.sounds.push({
        uuid: nextId,
        name: uniqueLabel(
          p.sounds.map((s) => nameOf(s)),
          base,
        ),
        type: 'single',
        assetId: asset.uuid,
        gainDb: 0,
        pitchSemitones: 0,
      });
      const wu = p.workUnits.find((w) => w.objects.includes(assetUuid)) ?? p.workUnits[0];
      if (wu) wu.objects.push(nextId);
      createdId = nextId;
    });
    return createdId;
  }

  createEventForSound(soundUuid: string): string | undefined {
    let createdId: string | undefined;
    this.execute('Create event from sound', (p) => {
      const sound = p.sounds.find((s) => s.uuid === soundUuid);
      if (!sound) return;
      const isMedia = isMediaSound(p, soundUuid);
      const nextId = id();
      const stem = nameOf(sound).replace(/[^\p{L}\p{N}_-]/gu, '_').slice(0, 56) || 'sound';
      const eventName = uniqueLabel(
        p.events.map((e) => e.uniqueName),
        stem,
        '.play',
      );
      p.events.push({
        uuid: nextId,
        uniqueName: eventName,
        busId: (p.buses.find((b) => b.name === (isMedia ? 'Music' : 'SFX')) ?? p.buses[0]).uuid,
        actions: [{ op: 'play', soundId: sound.uuid, ...(isMedia ? { loop: true } : {}) }],
        priority: 50,
        maxInstances: isMedia ? 1 : 8,
        cooldownMs: 0,
      });
      if (p.banks[0] && !p.banks[0].entryEvents.includes(nextId)) {
        p.banks[0].entryEvents.push(nextId);
      }
      const wu = p.workUnits.find((w) => w.objects.includes(soundUuid)) ?? p.workUnits[0];
      if (wu) wu.objects.push(nextId);
      createdId = nextId;
    });
    return createdId;
  }

  /** Wwise-style wrap: wraps a Sound or Asset inside a new Random / Sequence / Layer Container in the same WorkUnit. */
  wrapInContainer(
    targetKind: 'assets' | 'sounds',
    targetUuid: string,
    containerType: 'random' | 'sequence' | 'layer',
  ): string | undefined {
    let createdId: string | undefined;
    this.execute(`Wrap in ${containerType} container`, (p) => {
      let childId: string | undefined;
      if (targetKind === 'sounds') {
        if (isMediaSound(p, targetUuid)) {
          throw new Error(
            'Media BGM assets cannot be placed in Buffer containers; switch Load Policy to resident/on-demand first.',
          );
        }
        childId = targetUuid;
      } else {
        const asset = p.assets.find((a) => a.uuid === targetUuid);
        if (!asset) return;
        if (asset.playbackMode === 'media') {
          throw new Error(
            'Media BGM assets cannot be placed in Buffer containers; switch Load Policy to resident/on-demand first.',
          );
        }
        const existing = p.sounds.find((s) => s.type === 'single' && s.assetId === targetUuid);
        if (existing) {
          childId = existing.uuid;
        } else {
          childId = id();
          p.sounds.push({
            uuid: childId,
            name: uniqueLabel(
              p.sounds.map((s) => nameOf(s)),
              nameOf(asset).replace(/\.[^.]+$/, ''),
            ),
            type: 'single',
            assetId: asset.uuid,
            gainDb: 0,
            pitchSemitones: 0,
          });
        }
      }
      if (!childId) return;
      const childSound = p.sounds.find((s) => s.uuid === childId);
      const nextId = id();
      const suffix = containerType === 'random' ? '_Random' : containerType === 'sequence' ? '_Playlist' : '_Layer';
      const base = `${childSound ? nameOf(childSound) : containerType}${suffix}`;
      const containerName = uniqueLabel(
        p.sounds.map((s) => nameOf(s)),
        base,
      );
      if (containerType === 'random') {
        p.sounds.push({
          uuid: nextId,
          name: containerName,
          type: 'random',
          children: [childId],
          weights: [1],
          noRepeat: true,
          randomGainDb: { min: 0, max: 0 },
          randomPitchSemitones: { min: 0, max: 0 },
          gainDb: 0,
          pitchSemitones: 0,
        });
      } else {
        p.sounds.push({
          uuid: nextId,
          name: containerName,
          type: containerType,
          children: [childId],
          gainDb: 0,
          pitchSemitones: 0,
        });
      }
      const wu = p.workUnits.find((w) => w.objects.includes(targetUuid)) ?? p.workUnits[0];
      if (wu) {
        if (!wu.objects.includes(childId)) wu.objects.push(childId);
        wu.objects.push(nextId);
      }
      createdId = nextId;
    });
    return createdId;
  }

  /** Resolves a dropped Sound or Asset (auto-wrapping an Asset into a Single Sound if needed) and appends an UNWIRED Play node. */
  dropOntoEvent(eventUuid: string, droppedKind: Kind, droppedUuid: string): number | null {
    let createdIdx: number | null = null;
    this.execute('Drop onto Event', (p) => {
      const ev = p.events.find((e) => e.uuid === eventUuid);
      if (!ev) return;
      if (isMediaEvent(p, ev)) {
        throw new Error('Media BGM events only support a single Play action.');
      }
      let targetSoundId: string | undefined;
      if (droppedKind === 'sounds') {
        if (isMediaSound(p, droppedUuid) && ev.actions.length > 0) {
          throw new Error('Media BGM sounds require their own dedicated single-action Event.');
        }
        if (p.sounds.some((s) => s.uuid === droppedUuid)) targetSoundId = droppedUuid;
      } else if (droppedKind === 'assets') {
        const asset = p.assets.find((a) => a.uuid === droppedUuid);
        if (!asset) return;
        if (asset.playbackMode === 'media' && ev.actions.length > 0) {
          throw new Error('Media BGM assets require their own dedicated single-action Event.');
        }
        const existing = p.sounds.find((s) => s.type === 'single' && s.assetId === droppedUuid);
        if (existing) {
          targetSoundId = existing.uuid;
        } else {
          targetSoundId = id();
          p.sounds.push({
            uuid: targetSoundId,
            name: uniqueLabel(
              p.sounds.map((s) => nameOf(s)),
              nameOf(asset).replace(/\.[^.]+$/, ''),
            ),
            type: 'single',
            assetId: asset.uuid,
            gainDb: 0,
            pitchSemitones: 0,
          });
        }
      }
      if (targetSoundId) {
        ev.actions.push({ op: 'play', soundId: targetSoundId, unwired: true });
        createdIdx = ev.actions.length - 1;
      }
    });
    return createdIdx;
  }

  rewirePlayAction(eventUuid: string, actionIndex: number, targetSoundId: string) {
    this.execute('Rewire Play action', (p) => {
      const ev = p.events.find((e) => e.uuid === eventUuid);
      const action = ev?.actions[actionIndex];
      if (!ev || !action || action.op !== 'play') return;
      if (isMediaSound(p, targetSoundId) && ev.actions.length > 1) {
        throw new Error('Media BGM sounds require a single-action Event.');
      }
      action.soundId = targetSoundId;
    });
  }

  dropOntoContainer(containerUuid: string, droppedKind: Kind, droppedUuid: string) {
    this.execute('Drop onto Container', (p) => {
      const container = p.sounds.find((s) => s.uuid === containerUuid);
      if (!container || container.type === 'single' || container.type === 'switch') return;
      let childId: string | undefined;
      if (droppedKind === 'sounds' && droppedUuid !== containerUuid) {
        if (isMediaSound(p, droppedUuid)) {
          throw new Error(
            'Media BGM assets cannot be placed inside Buffer containers; switch Load Policy to resident/on-demand first.',
          );
        }
        if (p.sounds.some((s) => s.uuid === droppedUuid)) childId = droppedUuid;
      } else if (droppedKind === 'assets') {
        const asset = p.assets.find((a) => a.uuid === droppedUuid);
        if (!asset) return;
        if (asset.playbackMode === 'media') {
          throw new Error(
            'Media BGM assets cannot be placed inside Buffer containers; switch Load Policy to resident/on-demand first.',
          );
        }
        const existing = p.sounds.find((s) => s.type === 'single' && s.assetId === droppedUuid);
        if (existing) {
          childId = existing.uuid;
        } else {
          childId = id();
          p.sounds.push({
            uuid: childId,
            name: uniqueLabel(
              p.sounds.map((s) => nameOf(s)),
              nameOf(asset).replace(/\.[^.]+$/, ''),
            ),
            type: 'single',
            assetId: asset.uuid,
            gainDb: 0,
            pitchSemitones: 0,
          });
        }
      }
      if (childId && childId !== containerUuid) {
        if (wouldCreateSoundCycle(p.sounds, containerUuid, childId)) {
          throw new Error('Cannot add child: cyclic Container reference is not allowed.');
        }
        container.children.push(childId);
        if (container.type === 'random') container.weights.push(1);
      }
    });
  }

  reorderContainerChild(containerUuid: string, fromIndex: number, toIndex: number) {
    if (fromIndex === toIndex) return;
    this.execute('Reorder container playlist', (p) => {
      const container = p.sounds.find((s) => s.uuid === containerUuid);
      if (!container || container.type === 'single' || container.type === 'switch') return;
      if (fromIndex < 0 || fromIndex >= container.children.length || toIndex < 0 || toIndex >= container.children.length)
        return;
      const [moved] = container.children.splice(fromIndex, 1);
      if (moved) container.children.splice(toIndex, 0, moved);
      if (container.type === 'random') {
        const [movedWeight] = container.weights.splice(fromIndex, 1);
        if (movedWeight !== undefined) container.weights.splice(toIndex, 0, movedWeight);
      }
    });
  }

  dropOntoBank(bankUuid: string, droppedKind: Kind, droppedUuid: string) {
    this.execute('Drop onto Bank', (p) => {
      const bank = p.banks.find((b) => b.uuid === bankUuid);
      if (!bank) return;
      if (droppedKind === 'events' && !bank.entryEvents.includes(droppedUuid)) {
        bank.entryEvents.push(droppedUuid);
      } else if (droppedKind === 'assets' && !bank.dynamicKeep.includes(droppedUuid)) {
        bank.dynamicKeep.push(droppedUuid);
      } else if (droppedKind === 'banks' && droppedUuid !== bankUuid && !bank.dependencies.includes(droppedUuid)) {
        if (wouldCreateBankCycle(p.banks, bankUuid, droppedUuid)) {
          throw new Error('Cannot add dependency: cyclic SoundBank dependency is not allowed.');
        }
        bank.dependencies.push(droppedUuid);
      }
    });
  }

  createWorkUnit(name?: string): string {
    const nextId = id();
    this.execute('Create WorkUnit folder', (p) => {
      const label = uniqueLabel(
        p.workUnits.map((w) => w.name),
        name?.trim() || 'WU_Unit',
      );
      p.workUnits.push({ uuid: nextId, name: label, objects: [], dependencies: [] });
    });
    return nextId;
  }

  renameWorkUnit(workUnitUuid: string, nextName: string) {
    const trimmed = nextName.trim();
    if (!trimmed) return;
    this.execute('Rename WorkUnit', (p) => {
      const wu = p.workUnits.find((w) => w.uuid === workUnitUuid);
      if (wu) wu.name = trimmed;
    });
  }

  deleteWorkUnit(workUnitUuid: string) {
    this.execute('Delete WorkUnit folder', (p) => {
      const idx = p.workUnits.findIndex((w) => w.uuid === workUnitUuid);
      if (idx < 0) return;
      const [removed] = p.workUnits.splice(idx, 1);
      // Clean up dangling WorkUnit dependencies so Rust validation stays green
      for (const wu of p.workUnits) {
        wu.dependencies = wu.dependencies.filter((d) => d !== workUnitUuid);
      }
      // Preserve member objects by moving them to the first remaining WorkUnit (if one exists)
      if (removed && p.workUnits[0]) {
        for (const objId of removed.objects) {
          if (!p.workUnits[0].objects.includes(objId)) {
            p.workUnits[0].objects.push(objId);
          }
        }
      }
    });
  }

  moveToWorkUnit(objectUuid: string, targetWorkUnitUuid: string) {
    this.execute('Move object to WorkUnit', (p) => {
      for (const wu of p.workUnits) {
        wu.objects = wu.objects.filter((u) => u !== objectUuid);
      }
      const target = p.workUnits.find((w) => w.uuid === targetWorkUnitUuid);
      if (target && !target.objects.includes(objectUuid)) {
        target.objects.push(objectUuid);
      }
    });
  }

  addWorkUnitEventsToBank(bankUuid: string, workUnitUuid: string) {
    this.execute('Add WorkUnit events to Bank', (p) => {
      const bank = p.banks.find((b) => b.uuid === bankUuid);
      const wu = p.workUnits.find((w) => w.uuid === workUnitUuid);
      if (!bank || !wu) return;
      const eventIds = new Set(p.events.map((e) => e.uuid));
      for (const objId of wu.objects) {
        if (eventIds.has(objId) && !bank.entryEvents.includes(objId)) {
          bank.entryEvents.push(objId);
        }
      }
    });
  }

  createEventInWorkUnit(workUnitUuid?: string): string | undefined {
    let createdId: string | undefined;
    this.execute('Create Event in WorkUnit', (p) => {
      const wu = p.workUnits.find((w) => w.uuid === workUnitUuid) ?? p.workUnits[0];
      const wuSound = wu
        ? p.sounds.find((s) => wu.objects.includes(s.uuid))
        : undefined;
      const targetSound = wuSound ?? p.sounds[0];
      if (!targetSound) throw new Error('Import audio first');
      const isMedia = isMediaSound(p, targetSound.uuid);
      const nextId = id();
      const eventName = uniqueLabel(
        p.events.map((e) => e.uniqueName),
        `event_${p.events.length + 1}`,
        '.play',
      );
      p.events.push({
        uuid: nextId,
        uniqueName: eventName,
        busId:
          targetSound.busId ??
          (p.buses.find((b) => b.name === (isMedia ? 'Music' : 'SFX')) ?? p.buses[0]).uuid,
        actions: [{ op: 'play', soundId: targetSound.uuid, ...(isMedia ? { loop: true } : {}) }],
        priority: 50,
        maxInstances: isMedia ? 1 : (targetSound.maxInstances ?? 8),
        cooldownMs: targetSound.cooldownMs ?? 0,
      });
      if (wu) wu.objects.push(nextId);
      // Automatically include in a Bank belonging to the same WorkUnit (if one exists)
      const wuBank = wu ? p.banks.find((b) => wu.objects.includes(b.uuid)) : p.banks[0];
      if (wuBank && !wuBank.entryEvents.includes(nextId)) wuBank.entryEvents.push(nextId);
      createdId = nextId;
    });
    return createdId;
  }

  createBankForWorkUnit(workUnitUuid?: string): string | undefined {
    let createdId: string | undefined;
    this.execute('Create SoundBank for WorkUnit', (p) => {
      const wu = p.workUnits.find((w) => w.uuid === workUnitUuid) ?? p.workUnits[0];
      const nextId = id();
      const base = wu ? `Bank_${wu.name.replace(/^WU_/, '')}` : 'Bank';
      const eventSet = new Set(p.events.map((e) => e.uuid));
      const entryEvents = wu ? wu.objects.filter((u) => eventSet.has(u)) : [];
      p.banks.push({
        uuid: nextId,
        name: uniqueLabel(
          p.banks.map((b) => b.name),
          base,
        ),
        entryEvents,
        dynamicKeep: [],
        dependencies: [],
        budgetBytes: 64 * 1048576,
        unloadPolicy: 'stop',
      });
      if (wu) wu.objects.push(nextId);
      createdId = nextId;
    });
    return createdId;
  }

  createSoundInWorkUnit(type: Sound['type'], workUnitUuid?: string): string | undefined {
    let createdId: string | undefined;
    this.execute(`Create ${type} container`, (p) => {
      // Pick a Buffer (non-media) single sound for containers so validation always succeeds
      const bufferSingle = p.sounds.find(
        (s) => s.type === 'single' && p.assets.find((a) => a.uuid === s.assetId)?.playbackMode !== 'media',
      );
      if (type !== 'single' && !bufferSingle) {
        throw new Error('Import at least one Buffer (non-Media) audio asset first');
      }
      if (type === 'single' && !p.assets[0]) throw new Error('Import audio first');
      const nextId = id();
      const baseName =
        type === 'random'
          ? 'Random_Container'
          : type === 'sequence'
            ? 'Playlist_Sequence'
            : type === 'layer'
              ? 'Layer_Container'
              : type === 'switch'
                ? 'Switch_Container'
                : 'Single_Sound';
      const base = {
        uuid: nextId,
        name: uniqueLabel(
          p.sounds.map((s) => nameOf(s)),
          baseName,
        ),
        gainDb: 0,
        pitchSemitones: 0,
        busId: (p.buses.find((b) => b.name === 'SFX') ?? p.buses[0]).uuid,
        maxInstances: 8,
        cooldownMs: 0,
      };
      if (type === 'switch') {
        const discrete = p.params.find((v) => v.type === 'state' || v.type === 'switch');
        if (!discrete) throw new Error('Create a State or Switch parameter first');
        const [first, ...rest] = discrete.values.map((value) => ({ value, soundId: bufferSingle!.uuid }));
        if (first) p.sounds.push({ ...base, type: 'switch', parameterId: discrete.uuid, branches: [first, ...rest] });
      } else if (type === 'random') {
        p.sounds.push({
          ...base,
          type: 'random',
          children: [bufferSingle!.uuid],
          weights: [1],
          noRepeat: true,
          randomGainDb: { min: 0, max: 0 },
          randomPitchSemitones: { min: 0, max: 0 },
        });
      } else if (type === 'layer' || type === 'sequence') {
        p.sounds.push({ ...base, type, children: [bufferSingle!.uuid] });
      } else {
        p.sounds.push({ ...base, type: 'single', assetId: p.assets[0]!.uuid });
      }
      const wu = p.workUnits.find((w) => w.uuid === workUnitUuid) ?? p.workUnits[0];
      if (wu) wu.objects.push(nextId);
      createdId = nextId;
    });
    return createdId;
  }

  rewireEventTrigger(eventUuid: string, targetIndex: number, source: TriggerSource) {
    this.execute(source.from === 'none' ? 'Disconnect blueprint wire' : 'Rewire blueprint trigger', (p) => {
      const ev = p.events.find((e) => e.uuid === eventUuid);
      if (!ev) return;
      const target = ev.actions[targetIndex];
      if (!target || target.op === 'delay') return;
      if (source.from === 'none') {
        delete target.after;
        target.unwired = true;
        return;
      }
      if (source.from === 'event') {
        delete target.after;
        delete target.unwired;
        return;
      }
      const upstream = ev.actions[source.from];
      if (!upstream || upstream.op === 'stopSelf') {
        throw new Error('Cannot wire downstream from Stop Self');
      }
      if (wouldCreateActionCycle(ev.actions, targetIndex, source.from)) {
        throw new Error('Cyclic Blueprint wire is not allowed');
      }
      delete target.unwired;
      target.after = { index: source.from, on: source.on };
    });
  }

  disconnectOutputPin(eventUuid: string, source: { from: 'event' } | { from: number; on: 'start' | 'end' }) {
    this.execute('Disconnect blueprint output pin', (p) => {
      const ev = p.events.find((e) => e.uuid === eventUuid);
      if (!ev) return;
      for (const act of ev.actions) {
        if (act.op === 'delay') continue;
        if (source.from === 'event') {
          if (!act.after && !act.unwired) act.unwired = true;
        } else if (act.after?.index === source.from && act.after.on === source.on) {
          delete act.after;
          act.unwired = true;
        }
      }
    });
  }

  insertEventActionWired(
    eventUuid: string,
    op: BlueprintActionMode | 'setGain',
    source: TriggerSource = { from: 'none' },
  ): number | null {
    let createdIdx: number | null = null;
    this.execute('Add blueprint node', (p) => {
      const ev = p.events.find((e) => e.uuid === eventUuid);
      if (!ev) return;
      const unwired = source.from === 'none';
      const after =
        source.from === 'none' || source.from === 'event'
          ? undefined
          : ev.actions[source.from] && ev.actions[source.from]!.op !== 'stopSelf'
            ? { index: source.from, on: source.on }
            : undefined;
      const wireFields = unwired ? { unwired: true } : after ? { after } : {};
      const mode: BlueprintActionMode = op === 'setGain' ? 'setGainBus' : op;
      const next = buildActionForMode(p, mode, wireFields);
      ev.actions.push(next);
      createdIdx = ev.actions.length - 1;
    });
    return createdIdx;
  }

  convertEventActionType(eventUuid: string, actionIndex: number, nextMode: BlueprintActionMode) {
    this.execute(`Change blueprint node to ${nextMode}`, (p) => {
      const ev = p.events.find((e) => e.uuid === eventUuid);
      if (!ev || actionIndex < 0 || actionIndex >= ev.actions.length) return;
      const prev = ev.actions[actionIndex]!;
      if (actionModeOf(prev) === nextMode) return;

      const preserved: {
        after?: { index: number; on: 'start' | 'end' };
        unwired?: boolean;
        delayMs?: number;
        gainDb?: number;
        fadeMs?: number;
        busId?: string;
      } = {};
      if (prev.op !== 'delay') {
        if (prev.after) preserved.after = { ...prev.after };
        if (prev.unwired) preserved.unwired = true;
        if (typeof prev.delayMs === 'number' && prev.delayMs > 0) preserved.delayMs = prev.delayMs;
      }
      if (prev.op === 'setGain') {
        preserved.gainDb = prev.gainDb;
        preserved.fadeMs = prev.fadeMs;
        if (prev.busId) preserved.busId = prev.busId;
      } else if (prev.op === 'stopSelf') {
        preserved.fadeMs = prev.fadeMs;
      }

      const next = buildActionForMode(p, nextMode, preserved);
      ev.actions[actionIndex] = next;

      // StopSelf cannot have downstream wires -> safely disconnect any downstream nodes
      if (nextMode === 'stopSelf') {
        for (const act of ev.actions) {
          if (act.op !== 'delay' && act.after?.index === actionIndex) {
            delete act.after;
            act.unwired = true;
          }
        }
      } else if (nextMode !== 'play') {
        // Non-play nodes only expose a single `Then (end)` output pin -> normalize any `start` children to `end`
        for (const act of ev.actions) {
          if (act.op !== 'delay' && act.after?.index === actionIndex && act.after.on === 'start') {
            act.after = { index: actionIndex, on: 'end' };
          }
        }
      }
    });
  }

  deleteEventAction(eventUuid: string, removeIndex: number) {
    this.execute('Delete blueprint node', (p) => {
      const ev = p.events.find((e) => e.uuid === eventUuid);
      if (!ev || ev.actions.length <= 1 || removeIndex < 0 || removeIndex >= ev.actions.length) return;
      const removed = ev.actions[removeIndex];
      const removedUnwired = Boolean(removed && removed.op !== 'delay' && removed.unwired);
      const inheritedAfter = removed && removed.op !== 'delay' ? removed.after : undefined;
      ev.actions.splice(removeIndex, 1);
      for (const act of ev.actions) {
        if (act.op === 'delay' || !act.after) continue;
        if (act.after.index === removeIndex) {
          if (inheritedAfter && inheritedAfter.index !== removeIndex) {
            act.after = {
              index: inheritedAfter.index > removeIndex ? inheritedAfter.index - 1 : inheritedAfter.index,
              on: inheritedAfter.on,
            };
          } else if (removedUnwired) {
            delete act.after;
            act.unwired = true;
          } else {
            delete act.after;
          }
        } else if (act.after.index > removeIndex) {
          act.after = { ...act.after, index: act.after.index - 1 };
        }
      }
    });
  }

  reorderEventAction(eventUuid: string, fromIndex: number, toIndex: number) {
    if (fromIndex === toIndex) return;
    this.execute('Reorder event actions', (p) => {
      const ev = p.events.find((e) => e.uuid === eventUuid);
      if (!ev) return;
      if (fromIndex < 0 || fromIndex >= ev.actions.length || toIndex < 0 || toIndex >= ev.actions.length) return;
      const order = ev.actions.map((_, idx) => idx);
      const [movedIdx] = order.splice(fromIndex, 1);
      if (movedIdx === undefined) return;
      order.splice(toIndex, 0, movedIdx);
      const oldToNew = new Map<number, number>();
      order.forEach((oldIdx, newIdx) => oldToNew.set(oldIdx, newIdx));

      const [moved] = ev.actions.splice(fromIndex, 1);
      if (moved) ev.actions.splice(toIndex, 0, moved);
      for (const act of ev.actions) {
        if (act.op !== 'delay' && act.after) {
          const mapped = oldToNew.get(act.after.index);
          if (mapped !== undefined) act.after = { ...act.after, index: mapped };
        }
      }
    });
  }

  remove(kind: Kind, uuid: string) {
    this.execute('Delete object', (p) => {
      const references = (v: unknown): boolean =>
        typeof v === 'string'
          ? v === uuid
          : Array.isArray(v)
            ? v.some(references)
            : !!v && typeof v === 'object'
              ? Object.entries(v).some(([k, value]) => k !== 'uuid' && references(value))
              : false;
      for (const field of ['assets', 'sounds', 'events', 'params', 'buses', 'banks'] as const) {
        for (const entity of p[field]) {
          if (entity.uuid !== uuid && references(entity)) {
            throw new Error(`Referenced by ${nameOf(entity)}; remove references first.`);
          }
        }
      }
      if (kind === 'buses' && p.buses[0].uuid === uuid) throw new Error('Master bus is required');
      const array = p[kind];
      const index = array.findIndex((v) => v.uuid === uuid);
      if (index >= 0) array.splice(index, 1);
      for (const unit of p.workUnits) unit.objects = unit.objects.filter((v) => v !== uuid);
    });
  }
}

export type TriggerSource = { from: 'none' } | { from: 'event' } | { from: number; on: 'start' | 'end' };

export type BlueprintActionMode =
  | 'play'
  | 'setGainBus'
  | 'setGainInstance'
  | 'stopSelf'
  | 'setState'
  | 'setRTPC';

export function actionModeOf(action: Event['actions'][number]): BlueprintActionMode | 'delay' {
  if (action.op === 'play') return 'play';
  if (action.op === 'setGain') return action.target === 'instance' ? 'setGainInstance' : 'setGainBus';
  if (action.op === 'stopSelf') return 'stopSelf';
  if (action.op === 'setState') return 'setState';
  if (action.op === 'setRTPC') return 'setRTPC';
  return 'delay';
}

function buildActionForMode(
  p: Project,
  mode: BlueprintActionMode,
  preserved: {
    after?: { index: number; on: 'start' | 'end' };
    unwired?: boolean;
    delayMs?: number;
    gainDb?: number;
    fadeMs?: number;
    busId?: string;
  },
): Event['actions'][number] {
  const common = {
    ...(preserved.after ? { after: preserved.after } : {}),
    ...(preserved.unwired && !preserved.after ? { unwired: true } : {}),
    ...(preserved.delayMs && preserved.delayMs > 0 ? { delayMs: preserved.delayMs } : {}),
  };
  if (mode === 'play') {
    const preferred =
      p.sounds.find(
        (s) => s.type !== 'single' || p.assets.find((a) => a.uuid === s.assetId)?.playbackMode !== 'media',
      ) ?? p.sounds[0];
    if (!preferred) throw new Error('Import audio first');
    return { op: 'play', soundId: preferred.uuid, ...common };
  }
  if (mode === 'setGainBus') {
    const defaultBus =
      p.buses.find((b) => b.uuid === preserved.busId) ??
      p.buses.find((b) => b.name.toLowerCase() === 'music') ??
      p.buses[0];
    if (!defaultBus) throw new Error('No mixer bus available');
    return {
      op: 'setGain',
      target: 'bus',
      busId: defaultBus.uuid,
      gainDb: preserved.gainDb ?? -6,
      fadeMs: preserved.fadeMs ?? 150,
      ...common,
    };
  }
  if (mode === 'setGainInstance') {
    return {
      op: 'setGain',
      target: 'instance',
      gainDb: preserved.gainDb ?? -6,
      fadeMs: preserved.fadeMs ?? 150,
      ...common,
    };
  }
  if (mode === 'stopSelf') {
    return { op: 'stopSelf', fadeMs: preserved.fadeMs ?? 120, ...common };
  }
  if (mode === 'setState') {
    const st = p.params.find((param) => param.type === 'state');
    if (!st || st.type !== 'state') throw new Error('Create a State parameter first');
    return { op: 'setState', parameterId: st.uuid, value: st.default, ...common };
  }
  const rtpc = p.params.find((param) => param.type === 'rtpc');
  if (!rtpc || rtpc.type !== 'rtpc') throw new Error('Create an RTPC parameter first');
  return { op: 'setRTPC', parameterId: rtpc.uuid, value: rtpc.default, ...common };
}

export function wouldCreateActionCycle(
  actions: Event['actions'],
  targetIndex: number,
  sourceIndex: number,
): boolean {
  if (targetIndex === sourceIndex) return true;
  let cur: number | undefined = sourceIndex;
  const visited = new Set<number>();
  while (cur !== undefined) {
    if (cur === targetIndex) return true;
    if (visited.has(cur)) return true;
    visited.add(cur);
    const act: Event['actions'][number] | undefined = actions[cur];
    cur = act && act.op !== 'delay' ? act.after?.index : undefined;
  }
  return false;
}

export interface ResolvedBankClosure {
  events: Event[];
  sounds: Sound[];
  assets: Asset[];
  estimatedPcmBytes: number;
  unreviewedAssets: Asset[];
  prohibitedAssets: Asset[];
}

/** Mirrors Rust Compiler reachability: entryEvents + dynamicKeep + transitive sound branches. */
export function resolveBankClosure(project: Project, bank: Bank, codec = 'opus'): ResolvedBankClosure {
  const soundMap = new Map(project.sounds.map((s) => [s.uuid, s]));
  const assetMap = new Map(project.assets.map((a) => [a.uuid, a]));
  const eventMap = new Map(project.events.map((e) => [e.uuid, e]));
  const licenseMap = new Map((project.licenses ?? []).map((l) => [l.id, l]));

  const reachedSounds = new Set<string>();
  const reachedAssets = new Set<string>(bank.dynamicKeep);
  const events: Event[] = [];

  const visitSound = (soundId: string, depth = 0) => {
    if (depth > 32 || reachedSounds.has(soundId)) return;
    const s = soundMap.get(soundId);
    if (!s) return;
    reachedSounds.add(soundId);
    if (s.type === 'single') {
      reachedAssets.add(s.assetId);
    } else if (s.type === 'switch') {
      for (const b of s.branches) visitSound(b.soundId, depth + 1);
    } else {
      for (const c of s.children) visitSound(c, depth + 1);
    }
  };

  for (const evId of bank.entryEvents) {
    const ev = eventMap.get(evId);
    if (!ev) continue;
    events.push(ev);
    const graph = wireActions(ev.actions);
    const queue = [...graph.roots];
    for (let cursor = 0; cursor < queue.length; cursor++) {
      const index = queue[cursor]!;
      const action = ev.actions[index]!;
      if (action.op === 'play') visitSound(action.soundId);
      for (const child of graph.start[index]!) queue.push(child);
      for (const child of graph.end[index]!) queue.push(child);
    }
  }

  const sounds = [...reachedSounds].map((u) => soundMap.get(u)).filter((s): s is Sound => Boolean(s));
  const assets = [...reachedAssets].map((u) => assetMap.get(u)).filter((a): a is Asset => Boolean(a));
  const estimates = new Map<string, { bytes: number; resident: boolean }>();
  for (const asset of assets) {
    if (asset.playbackMode === 'media') continue;
    const key = asset.sourceHash + (asset.loop ? 'pcm' : codec);
    const previous = estimates.get(key);
    const bytes = (Math.ceil(asset.frames * project.settings.sampleRateHz / asset.sampleRateHz) + 2) * asset.channels * 4;
    estimates.set(key, { bytes: Math.max(bytes, previous?.bytes ?? 0), resident: asset.loadPolicy === 'resident' || Boolean(previous?.resident) });
  }
  let estimatedPcmBytes = 0;
  for (const entry of estimates.values()) if (entry.resident) estimatedPcmBytes += entry.bytes;
  const unreviewedAssets = assets.filter((a) => (licenseMap.get(a.licenseRef)?.rights ?? 'unreviewed') === 'unreviewed');
  const prohibitedAssets = assets.filter((a) => licenseMap.get(a.licenseRef)?.rights === 'prohibited');

  return { events, sounds, assets, estimatedPcmBytes, unreviewedAssets, prohibitedAssets };
}
