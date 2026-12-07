import { SoundSelector } from '@audivren/runtime-core';
import type { RuntimeManifest } from '@audivren/contracts';
import type { Project, Sound } from './model.js';

type RuntimeSound = RuntimeManifest['sounds'][number];
const nonEmpty = <T>(items: T[]): [T, ...T[]] => {
  if (!items.length) throw new Error('EMPTY_CONTAINER');
  return [items[0]!, ...items.slice(1)];
};

/** Map an editor revision's UUIDs once. Draft objects can precede registry persistence. */
export class PreviewSelection {
  private readonly ids = new Map<string, number>();
  private readonly uuids = new Map<number, string>();
  private readonly selector: SoundSelector;
  private readonly params;
  private readonly assets;
  private readonly buses;

  constructor(readonly project: Project) {
    let next = project.registry.nextId;
    for (const entry of project.registry.entries) this.ids.set(entry.uuid, entry.id);
    for (const entity of [...project.sounds, ...project.assets, ...project.buses, ...project.params]) {
      const id = this.ids.get(entity.uuid) ?? next++;
      this.ids.set(entity.uuid, id);
      this.uuids.set(id, entity.uuid);
    }
    this.params = new Map(project.params.map((p) => [this.id(p.uuid), p]));
    this.assets = new Map(project.assets.map((a) => [this.id(a.uuid), a]));
    this.buses = new Map(project.buses.map((b) => [b.uuid, b]));
    this.selector = new SoundSelector(
      // Empty draft containers have no playable leaves and must not block unrelated sounds.
      project.sounds
        .filter((s) => s.type === 'single' || (s.type === 'switch' ? s.branches.length : s.children.length))
        .map((s): RuntimeSound => {
          const base = {
            id: this.id(s.uuid),
            gainDb: s.gainDb,
            pitchSemitones: s.pitchSemitones,
            ...(s.busId ? { busId: this.id(s.busId) } : {}),
            bindings: (s.bindings ?? []).map((b) => ({ ...b, parameterId: this.id(b.parameterId) })),
            stateOffsets: (s.stateOffsets ?? []).map((o) => ({ ...o, parameterId: this.id(o.parameterId) })),
          };
          if (s.type === 'single') return { ...base, type: s.type, assetId: this.id(s.assetId) };
          if (s.type === 'switch')
            return {
              ...base,
              type: s.type,
              parameterId: this.id(s.parameterId),
              branches: nonEmpty(s.branches.map((b) => ({ ...b, soundId: this.id(b.soundId) }))),
            };
          const children = nonEmpty(s.children.map((c) => this.id(c)));
          return s.type === 'random'
            ? {
                ...base,
                type: s.type,
                children,
                weights: s.weights,
                noRepeat: s.noRepeat,
                randomGainDb: s.randomGainDb,
                randomPitchSemitones: s.randomPitchSemitones,
              }
            : { ...base, type: s.type, children };
        }),
    );
  }

  private id(uuid: string) {
    return this.ids.get(uuid) ?? 0;
  }

  begin() {
    const tx = this.selector.begin();
    return {
      resolve: (sound: Sound, sync: Record<string, string | number>, bus?: string) =>
        this.resolve(sound, sync, bus, tx),
      commit: () => this.selector.commit(tx),
    };
  }

  private resolve(
    sound: Sound,
    sync: Record<string, string | number>,
    fallbackBus: string | undefined,
    tx: ReturnType<SoundSelector['begin']>,
  ) {
    const recipes = this.selector.select(
      this.id(sound.uuid),
      {},
      {
        value: (id) => {
          const p = this.params.get(id);
          if (!p) throw new Error('UNKNOWN_PARAMETER');
          const raw = sync[p.uuid];
          if (p.type === 'rtpc') {
            const n = Number(raw);
            return Number.isFinite(n) ? Math.max(p.range.min, Math.min(p.range.max, n)) : p.default;
          }
          return typeof raw === 'string' && p.values.includes(raw) ? raw : p.default;
        },
      },
      tx,
    );
    const soundByUuid = new Map(this.project.sounds.map((s) => [s.uuid, s]));
    const masterBusUuid = this.project.buses.find((b) => b.parentId === null)?.uuid;
    const pathToLeaf = (rootUuid: string, targetUuid: string): string[] => {
      const visited = new Set<string>();
      const dfs = (cur: string): string[] | null => {
        if (cur === targetUuid) return [cur];
        if (visited.has(cur)) return null;
        visited.add(cur);
        const node = soundByUuid.get(cur);
        if (!node || node.type === 'single') return null;
        const kids = node.type === 'switch' ? node.branches.map((b) => b.soundId) : node.children;
        for (const kid of kids) {
          const sub = dfs(kid);
          if (sub) return [cur, ...sub];
        }
        return null;
      };
      return dfs(rootUuid) ?? [targetUuid];
    };
    const leaves = recipes.map((r) => {
      const asset = this.assets.get(r.assetId);
      if (!asset) throw new Error('UNKNOWN_ASSET');
      const leafSoundUuid = this.uuids.get(r.soundId) ?? sound.uuid;
      const chain: string[] = [];
      let bus = (r.busId === undefined ? fallbackBus : this.uuids.get(r.busId)) ?? masterBusUuid;
      while (bus && !chain.includes(bus)) {
        chain.push(bus);
        bus = this.buses.get(bus)?.parentId ?? undefined;
      }
      return {
        asset,
        soundIds: pathToLeaf(sound.uuid, leafSoundUuid),
        busChain: chain,
        baseGainDb: r.gainDb + (asset.trimDb ?? 0),
        basePitchSemitones: r.pitchSemitones,
        bindings: r.bindings.map((b) => ({ ...b, parameterId: this.uuids.get(b.parameterId)! })),
        stateOffsets: r.stateOffsets.map((o) => ({ ...o, parameterId: this.uuids.get(o.parameterId)! })),
      };
    });
    return leaves;
  }
}
