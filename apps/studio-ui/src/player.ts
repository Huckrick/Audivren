import { createSpatialMediaAudioRuntime } from '@audivren/runtime-web/standard-spatial-media';
import type { SpatialMediaAudioRuntime } from '@audivren/runtime-web/standard-spatial-media';
import type { PreparationHandle, Result, StandardEventHandle } from '@audivren/contracts';
import { CancellationSource, evaluateCurve, planActions } from '@audivren/runtime-core';
import { PreviewCache } from './preview-cache.js';
import { PreviewClock } from './preview-clock.js';
import { PreviewSelection } from './preview-selection.js';
import { assetURL, documents, StudioAssets } from './host.js';
import type { Asset, Event, Project, Sound } from './model.js';
import { CENTER_SOURCE, listenerPose, RESET_SCENE_POSE, SCENE_ATTENUATION, sceneDistance, sceneDistanceGain, sourcePosition } from './preview-spatial.js';
import type { SourceDirection } from './preview-spatial.js';

export const unwrap = <T>(r: Result<T>): T => {
  if (!r.ok) throw new Error(r.error.code);
  return r.value;
};

export interface SpatialAuditionState {
  x: number;
  y: number;
  z: number;
  yawDeg: number;
  model: 'hrtf' | 'equalpower';
  loop: boolean;
}

export interface StereoMeters {
  leftPeak: number;
  rightPeak: number;
  leftRms: number;
  rightRms: number;
  leftDb: number;
  rightDb: number;
}

interface DirectVoice {
  source: AudioBufferSourceNode;
  gain: GainNode;
  instanceGain: GainNode;
  filter?: BiquadFilterNode;
  distGain?: GainNode;
  panner?: PannerNode;
  sourcePanner?: PannerNode;
  baseGainDb: number;
  basePitchSemitones: number;
  busChain: string[];
  bindings: NonNullable<Sound['bindings']>;
  stateOffsets: NonNullable<Sound['stateOffsets']>;
}

interface DirectMediaVoice {
  el: HTMLAudioElement;
  baseGainDb: number;
}

const dbToLin = (db: number): number => {
  const clamped = Number.isFinite(db) ? Math.max(-120, Math.min(24, db)) : 0;
  return clamped <= -120 ? 0 : Math.pow(10, clamped / 20);
};

const linToDb = (v: number): number => (v <= 1e-6 ? -120 : Math.max(-120, 20 * Math.log10(v)));

/** WebKit/WKWebView-safe smooth AudioParam update (no cancel races, zero zipper noise on 120Hz drags). */
function setParamSmoothTarget(param: AudioParam, value: number, now: number, timeConstant = 0.012) {
  if (!Number.isFinite(value)) return;
  try {
    param.setTargetAtTime(value, now, timeConstant);
  } catch {
    param.value = value;
  }
}

export class Audition {
  runtime: SpatialMediaAudioRuntime | undefined;
  context: AudioContext | undefined;
  handle: StandardEventHandle | undefined;
  preparedEvent = '';
  activeDirectEvent = '';
  buildId = '';
  emitterId: number | undefined;
  runtimeVersion = 0;

  private lease: PreparationHandle | undefined;
  private generation = 0;
  private directGeneration = 0;
  private pendingDirectActions = 0;
  private cancellation = new CancellationSource();
  private mediaMode: 'direct' | 'blob' = 'direct';
  private runtimeSpatialModel: 'hrtf' | 'equalpower' = 'hrtf';

  private masterTap: GainNode | undefined;
  private directUserGain: GainNode | undefined;
  private analyserL: AnalyserNode | undefined;
  private analyserR: AnalyserNode | undefined;
  private meterBufL = new Float32Array(256);
  private meterBufR = new Float32Array(256);
  private userVolDb = -6;

  private bufferCache = new PreviewCache();
  private directVoices = new Set<DirectVoice>();
  private directMedia = new Set<DirectMediaVoice>();
  private directTimers = new PreviewClock(() => (this.context?.currentTime ?? 0) * 1000);
  private directPaused = false;
  private selection: PreviewSelection | undefined;
  private currentSync: Record<string, string | number> = {};
  private busLevels = new Map<string, number>();
  private listeners = new Set<() => void>();

  private spatial: SpatialAuditionState = {
    ...RESET_SCENE_POSE,
    model: 'hrtf',
    loop: true,
  };
  private sourceDirection = CENTER_SOURCE;

  /** Subscribe to discrete playback state transitions (start / stop / pause / resume / dispose). */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify() {
    for (const fn of this.listeners) fn();
  }

  /** Ensure shared live AudioContext + stereo output meter tap exist (synchronous inside user gesture!). */
  private ensureContext(): AudioContext {
    if (!this.context || (this.context.state as AudioContextState) === 'closed') {
      const ctx = new AudioContext();
      this.context = ctx;
      this.bufferCache = new PreviewCache();
      const tap = ctx.createGain();
      tap.gain.value = 1;
      const directUser = ctx.createGain();
      directUser.gain.value = dbToLin(this.userVolDb);
      directUser.connect(tap);

      const splitter = ctx.createChannelSplitter(2);
      const aL = ctx.createAnalyser();
      const aR = ctx.createAnalyser();
      aL.fftSize = 256;
      aR.fftSize = 256;
      aL.smoothingTimeConstant = 0.55;
      aR.smoothingTimeConstant = 0.55;
      tap.connect(ctx.destination);
      tap.connect(splitter);
      splitter.connect(aL, 0);
      splitter.connect(aR, 1);
      this.masterTap = tap;
      this.directUserGain = directUser;
      this.analyserL = aL;
      this.analyserR = aR;
    }
    return this.context;
  }

  setUserVolume(db: number) {
    this.userVolDb = db;
    const lin = dbToLin(db);
    if (this.directUserGain && this.context && this.context.state !== 'closed') {
      setParamSmoothTarget(this.directUserGain.gain, lin, this.context.currentTime, 0.015);
    }
    for (const m of this.directMedia) {
      m.el.volume = Math.max(0, Math.min(1, dbToLin(m.baseGainDb + db)));
    }
    if (this.runtime) {
      const res = this.runtime.setUserVolume(db);
      if (!res.ok) throw new Error(res.error.code);
    }
  }

  private async decodeCachedAsset(ctx: AudioContext, assetUuid: string, cacheKey?: string, asset?: Asset): Promise<AudioBuffer> {
    const key = cacheKey ?? assetUuid;
    const generation = this.directGeneration;
    return this.bufferCache.read(key, async () => {
      if (this.context !== ctx) throw new Error('CANCELLED');
      const res = await fetch(assetURL(`source/${assetUuid}`));
      if (!res.ok) throw new Error('SOURCE_PREVIEW_FAILED');
      return ctx.decodeAudioData(await res.arrayBuffer());
    }, asset ? (Math.ceil(asset.frames * ctx.sampleRate / asset.sampleRateHz) + 2) * asset.channels * 4 : 0,
      () => this.context === ctx && this.directGeneration === generation);
  }

  /** Update live 3D emitter position, listener yaw, and spatial model immediately for BOTH runtime & direct voices. */
  syncSpatial(next: Partial<SpatialAuditionState>, activeInSpatialTab = true) {
    const prevModel = this.spatial.model;
    this.spatial = { ...this.spatial, ...next };
    const { x, y, z, yawDeg, model } = this.spatial;
    const lPose = listenerPose(yawDeg);

    // 1. Update live formal runtime (if active)
    if (this.runtime) {
      if (prevModel !== model && this.emitterId !== undefined) {
        this.runtime.removeEmitter(this.emitterId);
        const created = this.runtime.createEmitter({ model, ...SCENE_ATTENUATION });
        if (created.ok) {
          this.emitterId = created.value;
          this.runtimeSpatialModel = model;
        }
      }
      if (activeInSpatialTab) {
        this.runtime.setListener(lPose);
        if (this.emitterId !== undefined) {
          this.runtime.setEmitter(this.emitterId, { position: [x, y, z], forward: [0, 0, -1], up: [0, 1, 0] });
        }
      }
    }

    // 2. Update any live direct 3D preview voices + Web Audio listener smoothly (WebKit-safe setTargetAtTime)
    if (this.context && this.context.state !== 'closed' && [...this.directVoices].some((voice) => voice.panner)) {
      const now = this.context.currentTime;
      const listener = this.context.listener;
      if (listener.positionX && listener.forwardX && listener.upX) {
        setParamSmoothTarget(listener.positionX, lPose.position[0], now);
        setParamSmoothTarget(listener.positionY, lPose.position[1], now);
        setParamSmoothTarget(listener.positionZ, lPose.position[2], now);
        setParamSmoothTarget(listener.forwardX, lPose.forward[0], now);
        setParamSmoothTarget(listener.forwardY, lPose.forward[1], now);
        setParamSmoothTarget(listener.forwardZ, lPose.forward[2], now);
        setParamSmoothTarget(listener.upX, lPose.up[0], now);
        setParamSmoothTarget(listener.upY, lPose.up[1], now);
        setParamSmoothTarget(listener.upZ, lPose.up[2], now);
      } else if (typeof listener.setPosition === 'function' && typeof listener.setOrientation === 'function') {
        listener.setPosition(lPose.position[0], lPose.position[1], lPose.position[2]);
        listener.setOrientation(
          lPose.forward[0],
          lPose.forward[1],
          lPose.forward[2],
          lPose.up[0],
          lPose.up[1],
          lPose.up[2],
        );
      }
      const atten = sceneDistanceGain(sceneDistance(x, y, z));
      for (const v of this.directVoices) {
        if (v.panner) {
          const desiredModel: PanningModelType = model === 'hrtf' ? 'HRTF' : 'equalpower';
          if (v.panner.panningModel !== desiredModel) v.panner.panningModel = desiredModel;
          if (v.panner.positionX) {
            setParamSmoothTarget(v.panner.positionX, x, now);
            setParamSmoothTarget(v.panner.positionY, y, now);
            setParamSmoothTarget(v.panner.positionZ, z, now);
          } else {
            v.panner.setPosition(x, y, z);
          }
        }
        if (v.distGain) {
          setParamSmoothTarget(v.distGain.gain, atten, now, 0.015);
        }
      }
    }
  }

  syncSourceDirection(direction: SourceDirection) {
    this.sourceDirection = direction;
    const [x, y, z] = sourcePosition(direction);
    for (const voice of this.directVoices) {
      const panner = voice.sourcePanner;
      if (!panner) continue;
      if (panner.positionX) {
        const now = panner.context.currentTime;
        setParamSmoothTarget(panner.positionX, x, now);
        setParamSmoothTarget(panner.positionY, y, now);
        setParamSmoothTarget(panner.positionZ, z, now);
      } else {
        panner.setPosition(x, y, z);
      }
    }
  }

  /** Sample live stereo output meters (zero heap allocations). */
  sampleMeters(): StereoMeters {
    if (!this.analyserL || !this.analyserR || !this.isAnyPlaying) {
      return { leftPeak: 0, rightPeak: 0, leftRms: 0, rightRms: 0, leftDb: -120, rightDb: -120 };
    }
    this.analyserL.getFloatTimeDomainData(this.meterBufL);
    this.analyserR.getFloatTimeDomainData(this.meterBufR);
    let lp = 0, rp = 0, ls = 0, rs = 0;
    const n = this.meterBufL.length;
    for (let i = 0; i < n; i++) {
      const l = this.meterBufL[i]!;
      const r = this.meterBufR[i]!;
      const al = Math.abs(l);
      const ar = Math.abs(r);
      if (al > lp) lp = al;
      if (ar > rp) rp = ar;
      ls += l * l;
      rs += r * r;
    }
    const leftRms = Math.sqrt(ls / n);
    const rightRms = Math.sqrt(rs / n);
    return {
      leftPeak: lp,
      rightPeak: rp,
      leftRms,
      rightRms,
      leftDb: linToDb(leftRms),
      rightDb: linToDb(rightRms),
    };
  }

  /** Apply live RTPC / State changes to active in-memory preview voices immediately. */
  applyDirectSync(project: Project, liveSyncs: Record<string, string | number>) {
    Object.assign(this.currentSync, liveSyncs);
    if (!this.context || this.context.state === 'closed') return;
    const now = this.context.currentTime;
    for (const voice of this.directVoices) {
      const mix = this.mix(project, voice, this.currentSync);
      setParamSmoothTarget(voice.gain.gain, dbToLin(mix.gainDb), now, 0.02);
      setParamSmoothTarget(voice.source.playbackRate, 2 ** (mix.pitchSemitones / 12), now, 0.02);
      if (voice.filter && mix.filterHz !== undefined) setParamSmoothTarget(voice.filter.frequency, mix.filterHz, now, 0.02);
    }
  }

  setDirectBus(project: Project, bus: string, db: number) {
    this.busLevels.set(bus,db);
    this.applyDirectSync(project,this.currentSync);
  }

  private mix(project: Project, leaf: Pick<DirectVoice,'baseGainDb'|'basePitchSemitones'|'bindings'|'stateOffsets'|'busChain'>, sync: Record<string,string|number>) {
    let gainDb = leaf.baseGainDb, pitchSemitones = leaf.basePitchSemitones;
    let filterHz: number | undefined;
    for (const uuid of leaf.busChain) {
      const bus = project.buses.find((b) => b.uuid === uuid);
      gainDb += this.busLevels.get(uuid) ?? (bus?.mute ? -120 : bus?.gainDb ?? 0);
    }
    for (const off of leaf.stateOffsets) {
      const p = project.params.find((p) => p.uuid === off.parameterId);
      if (p && (sync[p.uuid] ?? p.default) === off.value) gainDb += off.gainDb;
    }
    for (const b of leaf.bindings) {
      const p = project.params.find((p) => p.uuid === b.parameterId);
      if (p?.type !== 'rtpc') continue;
      const v = evaluateCurve(p.curve, Number(sync[p.uuid] ?? p.default));
      if (b.target === 'gain') gainDb += v;
      else if (b.target === 'pitch') pitchSemitones += v;
      else filterHz = Math.max(20,Math.min(22000,v));
    }
    return {gainDb,pitchSemitones,...(filterHz === undefined ? {} : {filterHz})};
  }

  private spawnDirectVoice(
    ctx: AudioContext,
    buf: AudioBuffer,
    options: {
      gainDb: number;
      baseGainDb?: number;
      pitchSemitones?: number;
      rate?: number;
      fadeInMs?: number;
      filterHz?: number;
      loop?: { startFrame: number; endFrame: number; sampleRateHz: number } | null;
      forceLoop?: boolean;
      spatial?: boolean;
      sourcePositioning?: boolean;
      busChain?: string[];
      bindings?: NonNullable<Sound['bindings']>;
      stateOffsets?: NonNullable<Sound['stateOffsets']>;
      basePitchSemitones?: number;
      instanceGainDb?: number;
      onEnded?: () => void;
    },
  ): DirectVoice {
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const rate = options.rate ?? Math.pow(2, (options.pitchSemitones ?? 0) / 12);
    src.playbackRate.value = Math.max(0.0625, Math.min(16, Number.isFinite(rate) ? rate : 1));
    if (options.loop && options.loop.endFrame > options.loop.startFrame) {
      src.loop = true;
      src.loopStart = options.loop.startFrame / options.loop.sampleRateHz;
      src.loopEnd = Math.min(buf.duration, options.loop.endFrame / options.loop.sampleRateHz);
    } else if (options.forceLoop) {
      src.loop = true;
      src.loopStart = 0;
      src.loopEnd = buf.duration;
    }

    const now = ctx.currentTime;
    const gain = ctx.createGain();
    const targetLin = dbToLin(options.gainDb);
    if (options.fadeInMs && options.fadeInMs > 0) {
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(targetLin, now + options.fadeInMs / 1000);
    } else {
      gain.gain.value = targetLin;
    }
    const instanceGain = ctx.createGain();
    instanceGain.gain.value = dbToLin(options.instanceGainDb ?? 0);

    let tail: AudioNode = src;
    let filter: BiquadFilterNode | undefined;
    if (options.filterHz !== undefined) {
      filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = Math.max(20, Math.min(22000, options.filterHz));
      filter.Q.value = 0.707;
      tail.connect(filter);
      tail = filter;
    }
    tail.connect(gain);
    gain.connect(instanceGain);
    tail = instanceGain;

    const dest: AudioNode = this.directUserGain ?? this.masterTap ?? ctx.destination;
    const voice: DirectVoice = {
      source: src,
      gain,
      instanceGain,
      ...(filter ? { filter } : {}),
      baseGainDb: options.baseGainDb ?? options.gainDb,
      basePitchSemitones: options.basePitchSemitones ?? options.pitchSemitones ?? 0,
      busChain: options.busChain ?? [],
      bindings: options.bindings ?? [],
      stateOffsets: options.stateOffsets ?? [],
    };

    if (options.spatial || options.sourcePositioning) {
      const { yawDeg, model } = this.spatial;
      const [x, y, z] = options.spatial
        ? [this.spatial.x, this.spatial.y, this.spatial.z] as const
        : sourcePosition(this.sourceDirection);
      const lPose = listenerPose(options.spatial ? yawDeg : 0);
      const listener = ctx.listener;
      if (listener.positionX && listener.forwardX && listener.upX) {
        listener.positionX.setValueAtTime(lPose.position[0], now);
        listener.positionY.setValueAtTime(lPose.position[1], now);
        listener.positionZ.setValueAtTime(lPose.position[2], now);
        listener.forwardX.setValueAtTime(lPose.forward[0], now);
        listener.forwardY.setValueAtTime(lPose.forward[1], now);
        listener.forwardZ.setValueAtTime(lPose.forward[2], now);
        listener.upX.setValueAtTime(lPose.up[0], now);
        listener.upY.setValueAtTime(lPose.up[1], now);
        listener.upZ.setValueAtTime(lPose.up[2], now);
      } else if (typeof listener.setPosition === 'function' && typeof listener.setOrientation === 'function') {
        listener.setPosition(lPose.position[0], lPose.position[1], lPose.position[2]);
        listener.setOrientation(
          lPose.forward[0],
          lPose.forward[1],
          lPose.forward[2],
          lPose.up[0],
          lPose.up[1],
          lPose.up[2],
        );
      }
      const panner = ctx.createPanner();
      panner.panningModel = !options.spatial || model === 'hrtf' ? 'HRTF' : 'equalpower';
      panner.channelCount = 1;
      panner.channelCountMode = 'explicit';
      panner.distanceModel = 'inverse';
      panner.rolloffFactor = 0;
      panner.coneInnerAngle = 360;
      panner.coneOuterAngle = 360;
      panner.coneOuterGain = 1;
      if (panner.positionX) {
        panner.positionX.setValueAtTime(x, now);
        panner.positionY.setValueAtTime(y, now);
        panner.positionZ.setValueAtTime(z, now);
      } else {
        panner.setPosition(x, y, z);
      }
      if (options.spatial) {
        const distGain = ctx.createGain();
        distGain.gain.value = sceneDistanceGain(sceneDistance(x, y, z));
        tail.connect(distGain);
        tail = distGain;
        voice.distGain = distGain;
        voice.panner = panner;
      } else {
        voice.sourcePanner = panner;
      }
      tail.connect(panner);
      panner.connect(dest);
    } else {
      tail.connect(dest);
    }

    this.directVoices.add(voice);
    src.onended = () => {
      const removed = this.directVoices.delete(voice);
      try {
        src.disconnect();
        filter?.disconnect();
        gain.disconnect();
        instanceGain.disconnect();
        voice.distGain?.disconnect();
        voice.panner?.disconnect();
        voice.sourcePanner?.disconnect();
      } catch {
        /* already disconnected */
      }
      options.onEnded?.();
      if (removed && this.pendingDirectActions === 0 && this.directVoices.size === 0 && this.directMedia.size === 0 && this.directTimers.size === 0) {
        this.activeDirectEvent = '';
        this.notify();
      }
    };
    src.start(0);
    this.notify();
    return voice;
  }

  private async spawnDirectMedia(asset: Asset, gainDb: number, loop: boolean, onEnded?: () => void) {
    const el = new Audio(assetURL(`source/${asset.uuid}`));
    el.loop = loop;
    el.volume = Math.max(0, Math.min(1, dbToLin(gainDb + this.userVolDb)));
    const entry: DirectMediaVoice = { el, baseGainDb: gainDb };
    this.directMedia.add(entry);
    el.onended = () => {
      if (!this.directMedia.delete(entry)) return;
      onEnded?.();
      if (this.pendingDirectActions === 0 && this.directVoices.size === 0 && this.directMedia.size === 0 && this.directTimers.size === 0) {
        this.activeDirectEvent = '';
        this.notify();
      }
    };
    try {
      if (!this.directPaused) await el.play();
    } catch (error) {
      if (!this.directMedia.delete(entry)) return;
      this.activeDirectEvent = '';
      this.notify();
      throw error;
    }
    this.notify();
  }

  /** Instant lossless source preview with LRU AudioBuffer cache + optional live 3D spatialization. */
  async previewRawSource(
    assetUuid: string,
    loop?: { startFrame: number; endFrame: number; sampleRateHz: number } | null,
    gainDb = 0,
    options: { cacheKey?: string; sourcePositioning?: boolean; forceLoop?: boolean; asset?: Asset } = {},
  ) {
    this.stop();
    const gen = ++this.directGeneration;
    if (options.asset?.playbackMode === 'media') {
      await this.spawnDirectMedia(options.asset, gainDb, Boolean(options.forceLoop));
      return;
    }
    const ctx = this.ensureContext();
    const stale = () => gen !== this.directGeneration || (ctx.state as AudioContextState) === 'closed';
    await ctx.resume();
    if (stale()) return;
    let buf;
    try {
      buf = await this.decodeCachedAsset(ctx, assetUuid, options.cacheKey, options.asset);
    } catch (error) {
      if (stale()) return;
      throw error;
    }
    if (stale()) return;
    this.spawnDirectVoice(ctx, buf, {
      gainDb,
      loop: loop ?? null,
      forceLoop: Boolean(options.forceLoop),
      sourcePositioning: Boolean(options.sourcePositioning),
    });
  }

  private selectionFor(project: Project) {
    if (this.selection?.project !== project) this.selection = new PreviewSelection(project);
    return this.selection.begin();
  }

  private resolveSoundLeaves(selection: ReturnType<PreviewSelection['begin']>, project: Project, sound: Sound, sync: Record<string,string|number>, event?: Event) {
    return selection.resolve(sound,sync,event?.busId).map((leaf) => {
      const config = {...leaf, baseGainDb: leaf.baseGainDb + (event?.gainDb ?? 0),
        basePitchSemitones: leaf.basePitchSemitones + (event?.pitchSemitones ?? 0),
        bindings: [...(event?.bindings ?? []), ...leaf.bindings]};
      return {...config, ...this.mix(project, config, sync)};
    });
  }

  /** Instant direct audition for ANY Sound / Container (Single, Random, Sequence, Layer, Switch) — zero compile! */
  async previewSound(
    project: Project,
    sound: Sound,
    liveSyncs: Record<string, string | number>,
    userVolDb: number,
    options: { sourcePositioning?: boolean; forceLoop?: boolean } = {},
  ) {
    this.stop();
    this.userVolDb = userVolDb;
    const gen = ++this.directGeneration;
    const ctx = this.ensureContext();
    if (this.directUserGain) this.directUserGain.gain.value = dbToLin(userVolDb);
    const stale = () => gen !== this.directGeneration || (ctx.state as AudioContextState) === 'closed';
    await ctx.resume();
    if (stale()) return;

    try {
      this.currentSync = {...liveSyncs};
      const selection = this.selectionFor(project);
      const leaves = this.resolveSoundLeaves(selection, project, sound, liveSyncs);
      if (!leaves.length) return;

      const mediaLeaves = leaves.filter((l) => l.asset.playbackMode === 'media');
      const bufferLeaves = leaves.filter((l) => l.asset.playbackMode !== 'media');

      for (const leaf of mediaLeaves) {
        await this.spawnDirectMedia(leaf.asset, leaf.gainDb, Boolean(options.forceLoop));
        if (stale()) return;
      }

      if (!bufferLeaves.length) { selection.commit(); return; }
      const decoded = await Promise.all(
        bufferLeaves.map(async (leaf) => ({
          leaf,
          buf: await this.decodeCachedAsset(ctx, leaf.asset.uuid, `${leaf.asset.uuid}:${leaf.asset.sourceHash}`, leaf.asset),
        })),
      );
      if (stale()) return;

      for (const { leaf, buf } of decoded) {
        this.spawnDirectVoice(ctx, buf, {
          gainDb: leaf.gainDb,
          baseGainDb: leaf.baseGainDb,
          pitchSemitones: leaf.pitchSemitones,
          ...(leaf.filterHz !== undefined ? { filterHz: leaf.filterHz } : {}),
          loop: leaf.asset.loop ? { ...leaf.asset.loop, sampleRateHz: leaf.asset.sampleRateHz } : null,
          forceLoop: Boolean(options.forceLoop),
          sourcePositioning: Boolean(options.sourcePositioning),
          busChain: leaf.busChain,
          bindings: leaf.bindings, stateOffsets: leaf.stateOffsets, basePitchSemitones: leaf.basePitchSemitones,
        });
      }
      selection.commit();
    } catch (error) {
      if (stale()) return;
      this.stopDirectVoices();
      throw error;
    }
  }

  /**
   * Instant in-memory Event Blueprint DAG audition — ZERO compiler build, ZERO opusenc, ZERO disk write!
   * Executes wired actions (play, delay, after start/end chains, setGain, stopSelf, setState, setRTPC)
   * directly on the shared AudioContext with LRU-cached lossless buffers and live 3D spatialization.
   */
  async previewEvent(
    project: Project,
    event: Event,
    liveSyncs: Record<string, string | number>,
    userVolDb: number,
    options: {
      spatial?: boolean;
      forceLoop?: boolean;
      onError?: (error: unknown) => void;
      onSyncChange?: (paramUuid: string, value: string | number) => void;
    } = {},
  ) {
    this.stop();
    this.userVolDb = userVolDb;
    const gen = ++this.directGeneration;
    const ctx = this.ensureContext();
    if (this.directUserGain) this.directUserGain.gain.value = dbToLin(userVolDb);
    const stale = () => gen !== this.directGeneration || (ctx.state as AudioContextState) === 'closed';
    await ctx.resume();
    if (stale()) return;

    const syncState: Record<string, string | number> = { ...liveSyncs };
    this.currentSync = syncState;
    const soundMap = new Map(project.sounds.map((s) => [s.uuid, s]));
    const eventVoices = new Set<DirectVoice>();
    let instanceGainDb = 0;
    const selection = this.selectionFor(project);
    const graph = planActions(event.actions);
    const { roots } = graph;
    this.activeDirectEvent = event.uniqueName;

    const fail = (error: unknown) => {
      if (!stale()) { this.stopDirectVoices(); options.onError?.(error); }
    };
    const stack: number[] = [];
    let draining = false;
    const triggerList = (first: number[] = [], second: number[] = []) => {
      if (stale()) return;
      for (const list of [second, first]) {
        for (let i = list.length - 1; i >= 0; i--) stack.push(list[i]!);
      }
      if (draining) return;
      draining = true;
      try {
        while (stack.length && !stale()) void executeAction(stack.pop()!).catch(fail);
      } finally {
        draining = false;
      }
    };

    const executeAction = async (idx: number) => {
      if (stale()) return;
      const action = event.actions[idx];
      if (!action) return;
      const delayMs = action.op === 'delay' ? action.ms : (action.delayMs ?? 0);

      const runNow = async () => {
        if (stale()) return;
        if (action.op === 'delay') {
          triggerList(graph.start[idx], graph.end[idx]);
          return;
        }
        if (action.op === 'setState' || action.op === 'setRTPC') {
          syncState[action.parameterId] = action.value;
          options.onSyncChange?.(action.parameterId, action.value);
          this.applyDirectSync(project, syncState);
          triggerList(graph.start[idx], graph.end[idx]);
          return;
        }
        if (action.op === 'setGain') {
          const now = ctx.currentTime;
          const fadeSec = Math.max(0.005, (action.fadeMs ?? 0) / 1000);
          if (action.target === 'instance') {
            instanceGainDb = action.gainDb;
            const lin = dbToLin(action.gainDb);
            for (const v of eventVoices) {
              v.instanceGain.gain.cancelScheduledValues(now);
              v.instanceGain.gain.setValueAtTime(v.instanceGain.gain.value, now);
              v.instanceGain.gain.linearRampToValueAtTime(lin, now + fadeSec);
            }
          } else if (action.busId) {
            this.setDirectBus(project, action.busId, action.gainDb);
          }
          triggerList(graph.start[idx], graph.end[idx]);
          return;
        }
        if (action.op === 'stopSelf') {
          const now = ctx.currentTime;
          const fadeSec = Math.max(0.008, (action.fadeMs ?? 20) / 1000);
          for (const v of [...eventVoices]) {
            try {
              v.gain.gain.cancelScheduledValues(now);
              v.gain.gain.setValueAtTime(v.gain.gain.value, now);
              v.gain.gain.linearRampToValueAtTime(0, now + fadeSec);
              v.source.stop(now + fadeSec + 0.005);
            } catch {
              /* already stopped */
            }
          }
          for (const m of [...this.directMedia]) {
            m.el.pause();
            this.directMedia.delete(m);
          }
          this.directGeneration++;
          this.directTimers.clear();
          this.activeDirectEvent = '';
          this.notify();
          return;
        }
        if (action.op === 'play') {
          const snd = soundMap.get(action.soundId);
          if (!snd) {
            triggerList(graph.start[idx], graph.end[idx]);
            return;
          }
          const leaves = this.resolveSoundLeaves(selection, project, snd, syncState, event);
          if (!leaves.length) {
            triggerList(graph.start[idx], graph.end[idx]);
            return;
          }

          const hasEndChildren = (graph.end[idx]?.length ?? 0) > 0;
          const shouldForceLoop = Boolean(
            action.loop === true || (options.forceLoop && action.loop !== false && !hasEndChildren),
          );

          const mediaLeaves = leaves.filter((l) => l.asset.playbackMode === 'media');
          const bufferLeaves = leaves.filter((l) => l.asset.playbackMode !== 'media');

          let remaining = leaves.length;
          const markOneDone = () => {
            remaining--;
            if (remaining <= 0 && !stale()) {
              triggerList(graph.end[idx]);
            }
          };

          const decoded = bufferLeaves.length
            ? await Promise.all(
                bufferLeaves.map(async (leaf) => ({
                  leaf,
                  buf: await this.decodeCachedAsset(ctx, leaf.asset.uuid, `${leaf.asset.uuid}:${leaf.asset.sourceHash}`, leaf.asset),
                })),
              )
            : [];
          if (stale()) return;

          for (const leaf of mediaLeaves) {
            await this.spawnDirectMedia(leaf.asset, leaf.gainDb + instanceGainDb, shouldForceLoop, markOneDone);
            if (stale()) return;
          }
          for (const { leaf, buf } of decoded) {
            const voice = this.spawnDirectVoice(ctx, buf, {
              gainDb: leaf.gainDb,
              baseGainDb: leaf.baseGainDb,
              pitchSemitones: leaf.pitchSemitones,
              ...(action.fadeInMs ? { fadeInMs: action.fadeInMs } : {}),
              ...(leaf.filterHz !== undefined ? { filterHz: leaf.filterHz } : {}),
              loop:
                action.loop === false
                  ? null
                  : leaf.asset.loop
                    ? { ...leaf.asset.loop, sampleRateHz: leaf.asset.sampleRateHz }
                    : null,
              forceLoop: shouldForceLoop,
              spatial: Boolean(options.spatial),
              busChain: leaf.busChain,
              bindings: leaf.bindings, stateOffsets: leaf.stateOffsets, basePitchSemitones: leaf.basePitchSemitones,
              instanceGainDb,
              onEnded: () => {
                eventVoices.delete(voice);
                markOneDone();
              },
            });
            eventVoices.add(voice);
          }
          selection.commit();
          triggerList(graph.start[idx]);
        }
      };

      const runTracked = async () => {
        if (stale()) return;
        this.pendingDirectActions++;
        try {
          await runNow();
        } finally {
          if (!stale()) {
            this.pendingDirectActions--;
            if (this.pendingDirectActions === 0 && !this.directVoices.size && !this.directMedia.size && !this.directTimers.size) {
              this.activeDirectEvent = '';
              this.notify();
            }
          }
        }
      };
      if (delayMs <= 0) await runTracked();
      else this.directTimers.after(delayMs, () => { void runTracked().catch(fail); });
    };

    if (!roots.length) {
      this.activeDirectEvent = '';
      this.notify();
      return;
    }
    try { await Promise.all(roots.map(executeAction)); }
    catch (error) { if (stale()) return; this.stopDirectVoices(); throw error; }
  }

  stopRawPreview() {
    this.stopDirectVoices();
  }

  private stopDirectVoices() {
    const hadAny =
      this.directVoices.size > 0 || this.directMedia.size > 0 || this.directTimers.size > 0 || this.activeDirectEvent !== '';
    this.directGeneration++;
    this.pendingDirectActions = 0;
    this.directPaused = false;
    this.activeDirectEvent = '';
    this.busLevels.clear();
    this.directTimers.clear();

    const now = this.context?.currentTime ?? 0;
    for (const v of [...this.directVoices]) {
      this.directVoices.delete(v);
      try {
        v.gain.gain.cancelScheduledValues(now);
        v.gain.gain.setValueAtTime(v.gain.gain.value, now);
        v.gain.gain.linearRampToValueAtTime(0, now + 0.008);
        v.source.stop(now + 0.01);
      } catch {
        try {
          v.source.stop();
        } catch {
          /* already stopped */
        }
      }
    }
    for (const m of [...this.directMedia]) {
      this.directMedia.delete(m);
      try {
        m.el.pause();
        m.el.onended = null;
        m.el.removeAttribute('src');
        m.el.load();
      } catch {
        /* ignore */
      }
    }
    if (hadAny) this.notify();
  }

  get rawPreviewPlaying(): boolean {
    return (this.directVoices.size > 0 || this.directMedia.size > 0 || this.directTimers.size > 0) && !this.directPaused;
  }

  get isDirectPaused(): boolean {
    return this.directPaused;
  }

  get isAnyPlaying(): boolean {
    return this.rawPreviewPlaying || this.handle?.state() === 'Playing';
  }

  /** Formal compiled-runtime prepare (ONLY called when user explicitly tests a compiled build!). */
  async prepare(buildId: string, event: string, mediaMode: 'direct' | 'blob' = 'direct') {
    this.stopDirectVoices();
    const generation = ++this.generation;
    const context = this.ensureContext();
    const resumed = context.resume();

    if (this.runtime && this.buildId === buildId && this.mediaMode === mediaMode) {
      this.cancellation.cancel();
      this.cancellation = new CancellationSource();
      const token = this.cancellation.token;
      await resumed;
      if (token.cancelled || generation !== this.generation) throw new Error('CANCELLED');
      const nextLease = unwrap(await this.runtime.prepareEvent(event, token));
      if (token.cancelled || generation !== this.generation) {
        nextLease.release();
        throw new Error('CANCELLED');
      }
      this.lease?.release();
      this.lease = nextLease;
      this.preparedEvent = event;
      this.notify();
      return;
    }

    this.cancellation.cancel();
    this.cancellation = new CancellationSource();
    const token = this.cancellation.token;
    const old = this.runtime;
    this.runtime = undefined;
    this.lease?.release();
    this.lease = undefined;
    this.handle = undefined;
    this.preparedEvent = '';
    this.emitterId = undefined;
    let next: SpatialMediaAudioRuntime | undefined;
    try {
      if (old) unwrap(await old.dispose());
      const data = await documents(buildId);
      await resumed;
      if (token.cancelled || generation !== this.generation) throw new Error('CANCELLED');
      next = unwrap(
        createSpatialMediaAudioRuntime({
          ...data,
          context,
          ...(this.masterTap ? { output: this.masterTap } : {}),
          assets: new StudioAssets(buildId),
          resolveMediaURL: (path) => assetURL(`build/${buildId}/${path}`),
          media: { mode: mediaMode },
        }),
      );
      unwrap(await next.unlock());
      for (const bank of data.banks) {
        unwrap(await next.loadBank(bank.id));
        if (token.cancelled) throw new Error('CANCELLED');
      }
      const lease = unwrap(await next.prepareEvent(event, token));
      if (token.cancelled || generation !== this.generation) {
        lease.release();
        throw new Error('CANCELLED');
      }
      const model = this.spatial.model;
      this.runtime = next;
      this.lease = lease;
      this.preparedEvent = event;
      this.buildId = buildId;
      this.mediaMode = mediaMode;
      this.runtimeSpatialModel = model;
      this.emitterId = unwrap(next.createEmitter({ model, ...SCENE_ATTENUATION }));
      this.runtimeVersion++;
      this.notify();
    } catch (error) {
      if (next) await next.dispose();
      throw error;
    }
  }

  play(event: string, spatial = false, position?: { x: number; y?: number; z: number; yawDeg?: number }) {
    this.stopDirectVoices();
    if (!this.runtime || this.preparedEvent !== event) throw new Error('Prepare the selected event first');
    if (this.emitterId !== undefined) {
      if (spatial) {
        const x = position?.x ?? this.spatial.x;
        const y = position?.y ?? this.spatial.y;
        const z = position?.z ?? this.spatial.z;
        const yawDeg = position?.yawDeg ?? this.spatial.yawDeg;
        if (this.runtimeSpatialModel !== this.spatial.model) {
          this.runtime.removeEmitter(this.emitterId);
          this.emitterId = unwrap(
            this.runtime.createEmitter({ model: this.spatial.model, ...SCENE_ATTENUATION }),
          );
          this.runtimeSpatialModel = this.spatial.model;
        }
        this.runtime.setListener(listenerPose(yawDeg));
        this.runtime.setEmitter(this.emitterId, { position: [x, y, z], forward: [0, 0, -1], up: [0, 1, 0] });
      } else {
        this.runtime.setListener({ position: [0, 0.5, 0], forward: [0, 0, -1], up: [0, 1, 0] });
        this.runtime.setEmitter(this.emitterId, { position: [0, 0.5, 0], forward: [0, 0, -1], up: [0, 1, 0] });
      }
    }
    this.handle = unwrap(
      this.runtime.postEvent(event, this.emitterId !== undefined ? { emitterId: this.emitterId } : {}),
    );
    this.notify();
    return this.handle;
  }

  pause() {
    if (this.handle && this.handle.state() === 'Playing') {
      unwrap(this.handle.pause());
      this.notify();
      return;
    }
    if (this.rawPreviewPlaying) {
      this.directPaused = true;
      this.directTimers.pause();
      if (this.context && this.context.state === 'running') void this.context.suspend();
      for (const m of this.directMedia) m.el.pause();
      this.notify();
    }
  }

  resume() {
    if (this.handle && this.handle.state() === 'Paused') {
      unwrap(this.handle.resume());
      this.notify();
      return;
    }
    if (this.directPaused) {
      this.directPaused = false;
      this.directTimers.resume();
      if (this.context && this.context.state === 'suspended') void this.context.resume();
      for (const m of this.directMedia) void m.el.play().catch(() => {});
      this.notify();
    }
  }

  stop() {
    this.stopDirectVoices();
    if (this.context && this.context.state === 'suspended') void this.context.resume();
    if (this.handle && !['Ended', 'Cancelled', 'Failed'].includes(this.handle.state())) {
      unwrap(this.handle.stop(50));
      this.notify();
    }
  }

  async dispose() {
    this.stopDirectVoices();
    this.selection = undefined;
    this.generation++;
    this.cancellation.cancel();
    this.lease?.release();
    this.lease = undefined;
    const runtime = this.runtime;
    const context = this.context;
    this.runtime = undefined;
    this.context = undefined;
    this.masterTap = undefined;
    this.directUserGain = undefined;
    this.analyserL = undefined;
    this.analyserR = undefined;
    this.bufferCache = new PreviewCache();
    this.handle = undefined;
    this.emitterId = undefined;
    this.preparedEvent = '';
    this.buildId = '';
    this.runtimeVersion++;
    this.notify();
    if (runtime) unwrap(await runtime.dispose());
    if (context && context.state !== 'closed') await context.close();
  }
}
