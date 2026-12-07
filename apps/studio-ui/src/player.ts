import { createSpatialMediaAudioRuntime } from '@audivren/runtime-web/standard-spatial-media';
import type { SpatialMediaAudioRuntime } from '@audivren/runtime-web/standard-spatial-media';
import type { PreparationHandle, Result, StandardEventHandle } from '@audivren/contracts';
import { CancellationSource, evaluateCurve, planActions } from '@audivren/runtime-core';
import { PreviewCache } from './preview-cache.js';
import { PreviewClock } from './preview-clock.js';
import { PreviewSelection } from './preview-selection.js';
import { assetURL, documents, StudioAssets } from './host.js';
import { isControlOnlyEvent } from './model.js';
import type { Asset, Event, Project, Sound } from './model.js';
import { CENTER_SOURCE, DEFAULT_SPATIAL_PREVIEW, emitterConfig, emitterPose, listenerPose, RESET_SCENE_POSE, sameEmitterConfig, scenePreviewGain, sourcePosition } from './preview-spatial.js';
import type { SourceDirection, SpatialAuditionState } from './preview-spatial.js';
import { PreviewMixer, SILENT_STEREO, StereoTap } from './preview-mixer.js';

export type { SpatialAuditionState } from './preview-spatial.js';

export const unwrap = <T>(r: Result<T>): T => {
  if (!r.ok) throw new Error(r.error.code);
  return r.value;
};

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
  bindings: NonNullable<Sound['bindings']>;
  stateOffsets: NonNullable<Sound['stateOffsets']>;
  soundIds?: string[];
  eventId?: string;
  lastGainLin: number;
  lastRate: number;
  lastFilterHz?: number;
  lastParamVals: Map<string, string | number>;
}

interface DirectMediaVoice {
  el: HTMLAudioElement;
  baseGainDb: number;
  instanceGainDb: number;
  busChain: string[];
  bindings: NonNullable<Sound['bindings']>;
  stateOffsets: NonNullable<Sound['stateOffsets']>;
  soundIds?: string[];
  eventId?: string;
}

const dbToLin = (db: number): number => {
  const clamped = Number.isFinite(db) ? Math.max(-120, Math.min(24, db)) : 0;
  return clamped <= -120 ? 0 : Math.pow(10, clamped / 20);
};

/** Read-before-cancel anchor so WebKit/Firefox/Chrome never jump backward on interrupted ramps. */
function holdAudioParam(param: AudioParam, now: number) {
  if (typeof param.cancelAndHoldAtTime === 'function') {
    param.cancelAndHoldAtTime(now);
  } else {
    const current = param.value;
    param.cancelScheduledValues(now);
    param.setValueAtTime(current, now);
  }
}

/** WebKit/WKWebView-safe smooth AudioParam update (no cancel races, zero zipper noise on 120Hz drags). */
function setParamSmoothTarget(param: AudioParam, value: number, now: number, timeConstant = 0.012) {
  if (!Number.isFinite(value)) return;
  try {
    param.setTargetAtTime(value, now, timeConstant);
  } catch {
    param.value = value;
  }
}

/** Safe AudioParam transition that cancels lingering future ramps and honors smoothMs linearly or exponentially. */
function rampAudioParam(param: AudioParam, target: number, now: number, smoothMs: number) {
  if (!Number.isFinite(target)) return;
  try {
    holdAudioParam(param, now);
    if (smoothMs > 20) {
      param.linearRampToValueAtTime(target, now + smoothMs / 1000);
    } else {
      param.setTargetAtTime(target, now, Math.max(0.006, smoothMs / 1000 / 3));
    }
  } catch {
    param.value = target;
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
  private runtimeSpatialSettings = DEFAULT_SPATIAL_PREVIEW;
  private runtimeSceneActive = false;

  private masterTap: GainNode | undefined;
  private directUserGain: GainNode | undefined;
  private outputMeter: StereoTap | undefined;
  private previewMixer: PreviewMixer | undefined;
  private userVolDb = -6;

  private bufferCache = new PreviewCache();
  private directVoices = new Set<DirectVoice>();
  private directMedia = new Set<DirectMediaVoice>();
  private directTimers = new PreviewClock(() => (this.context?.currentTime ?? 0) * 1000);
  private directPaused = false;
  private selection: PreviewSelection | undefined;
  private currentSync: Record<string, string | number> = {};
  private lastProject: Project | undefined;
  private disposingRuntime: Promise<unknown> | undefined;
  private listeners = new Set<() => void>();

  private spatial = DEFAULT_SPATIAL_PREVIEW;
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
      tap.channelCount = 2;
      tap.channelCountMode = 'explicit';
      const directUser = ctx.createGain();
      directUser.gain.value = dbToLin(this.userVolDb);
      directUser.connect(tap);

      tap.connect(ctx.destination);
      this.masterTap = tap;
      this.directUserGain = directUser;
      this.outputMeter = new StereoTap(tap);
      this.previewMixer = new PreviewMixer(ctx, directUser);
    }
    return this.context;
  }

  setUserVolume(db: number) {
    this.userVolDb = db;
    const lin = dbToLin(db);
    if (this.directUserGain && this.context && this.context.state !== 'closed') {
      setParamSmoothTarget(this.directUserGain.gain, lin, this.context.currentTime, 0.015);
    }
    this.refreshDirectMediaVolumes(this.lastProject);
    if (this.runtime) {
      const res = this.runtime.setUserVolume(db);
      if (!res.ok) throw new Error(res.error.code);
    }
  }

  /** Keep WebSpatialAudio's cached listenerPose synchronized whenever direct preview updates ctx.listener. */
  private applyListenerPose(ctx: AudioContext, lPose: ReturnType<typeof listenerPose>, smooth: boolean) {
    if (this.runtime) {
      this.runtime.setListener(lPose);
      return;
    }
    const now = ctx.currentTime;
    const listener = ctx.listener;
    if (listener.positionX && listener.forwardX && listener.upX) {
      const set = (p: AudioParam, v: number) => (smooth ? setParamSmoothTarget(p, v, now) : p.setValueAtTime(v, now));
      set(listener.positionX, lPose.position[0]);
      set(listener.positionY, lPose.position[1]);
      set(listener.positionZ, lPose.position[2]);
      set(listener.forwardX, lPose.forward[0]);
      set(listener.forwardY, lPose.forward[1]);
      set(listener.forwardZ, lPose.forward[2]);
      set(listener.upX, lPose.up[0]);
      set(listener.upY, lPose.up[1]);
      set(listener.upZ, lPose.up[2]);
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
  }

  private async decodeCachedAsset(ctx: AudioContext, assetUuid: string, cacheKey?: string, asset?: Asset): Promise<AudioBuffer> {
    const key = cacheKey ?? assetUuid;
    const generation = this.directGeneration;
    const urlPath = asset?.path && /^sources\/[0-9a-f]{64}\.(wav|flac)$/.test(asset.path)
      ? asset.path
      : `source/${assetUuid}`;
    return this.bufferCache.read(key, async () => {
      if (this.context !== ctx) throw new Error('CANCELLED');
      const res = await fetch(assetURL(urlPath));
      if (!res.ok) throw new Error('SOURCE_PREVIEW_FAILED');
      return ctx.decodeAudioData(await res.arrayBuffer());
    }, asset ? (Math.ceil(asset.frames * ctx.sampleRate / asset.sampleRateHz) + 2) * asset.channels * 4 : 0,
      () => this.context === ctx && this.directGeneration === generation);
  }

  /** Update live 3D emitter position, listener yaw, and spatial model immediately for BOTH runtime & direct voices. */
  syncSpatial(next: Partial<SpatialAuditionState>, activeInSpatialTab = true) {
    this.spatial = { ...this.spatial, ...next };
    const { x, y, z, model } = this.spatial;
    const lPose = listenerPose(this.spatial);

    // A compiled emitter's coverage/rolloff is fixed for its current post.
    if (this.runtime && activeInSpatialTab && this.runtimeSceneActive && this.emitterId !== undefined) {
      this.runtime.setListener(lPose);
      this.runtime.setEmitter(this.emitterId, emitterPose({ ...this.spatial, coverage: this.runtimeSpatialSettings.coverage }));
    }

    // 2. Update any live direct 3D preview voices + Web Audio listener smoothly (WebKit-safe setTargetAtTime)
    if (this.context && this.context.state !== 'closed' && [...this.directVoices].some((voice) => voice.panner)) {
      const now = this.context.currentTime;
      this.applyListenerPose(this.context, lPose, true);
      const atten = scenePreviewGain(this.spatial);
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

  sampleMeters(bus?: string) {
    if (!this.isAnyPlaying) return SILENT_STEREO;
    return (bus ? this.previewMixer?.sample(bus) : this.outputMeter?.sample()) ?? SILENT_STEREO;
  }

  configureMixer(project: Project) {
    this.lastProject = project;
    this.previewMixer?.configure(project.buses);
    this.refreshDirectMediaVolumes(project);
  }

  private resolveLiveModulators(
    project: Project | undefined,
    entry: {
      bindings: NonNullable<Sound['bindings']>;
      stateOffsets: NonNullable<Sound['stateOffsets']>;
      soundIds?: string[];
      eventId?: string;
    },
  ) {
    if (!project || !entry.soundIds?.length) {
      return { bindings: entry.bindings, stateOffsets: entry.stateOffsets };
    }
    const soundMap = new Map(project.sounds.map((s) => [s.uuid, s]));
    const ev = entry.eventId ? project.events.find((e) => e.uuid === entry.eventId) : undefined;
    const bindings: NonNullable<Sound['bindings']> = [...(ev?.bindings ?? [])];
    const stateOffsets: NonNullable<Sound['stateOffsets']> = [];
    let foundAny = false;
    for (const sid of entry.soundIds) {
      const s = soundMap.get(sid);
      if (!s) continue;
      foundAny = true;
      if (s.bindings?.length) bindings.push(...s.bindings);
      if (s.stateOffsets?.length) stateOffsets.push(...s.stateOffsets);
    }
    return foundAny ? { bindings, stateOffsets } : { bindings: entry.bindings, stateOffsets: entry.stateOffsets };
  }

  private refreshDirectMediaVolumes(project?: Project) {
    if (!this.directMedia.size) return;
    const proj = project ?? this.lastProject;
    for (const m of this.directMedia) {
      let gainDb = m.baseGainDb + m.instanceGainDb + this.mediaBusGain(m.busChain);
      if (proj) {
        const mods = this.resolveLiveModulators(proj, m);
        const evaluated = this.mix(
          proj,
          { baseGainDb: m.baseGainDb, basePitchSemitones: 0, bindings: mods.bindings, stateOffsets: mods.stateOffsets },
          this.currentSync,
        );
        gainDb = evaluated.gainDb + m.instanceGainDb + this.mediaBusGain(m.busChain);
      }
      m.el.volume = Math.max(0, Math.min(1, dbToLin(gainDb + this.userVolDb)));
    }
  }

  /** Apply live RTPC / State changes to active in-memory preview voices immediately using authored smoothingMs. */
  applyDirectSync(project: Project, liveSyncs: Record<string, string | number>) {
    this.lastProject = project;
    this.currentSync = { ...liveSyncs };
    this.refreshDirectMediaVolumes(project);
    if (!this.context || this.context.state === 'closed') return;
    const now = this.context.currentTime;
    for (const voice of this.directVoices) {
      const mods = this.resolveLiveModulators(project, voice);
      const evaluated = this.mix(
        project,
        {
          baseGainDb: voice.baseGainDb,
          basePitchSemitones: voice.basePitchSemitones,
          bindings: mods.bindings,
          stateOffsets: mods.stateOffsets,
        },
        this.currentSync,
        voice.lastParamVals,
      );
      const nextGainLin = dbToLin(evaluated.gainDb);
      const rawRate = 2 ** (evaluated.pitchSemitones / 12);
      const nextRate = Math.max(0.0625, Math.min(16, Number.isFinite(rawRate) ? rawRate : 1));
      if (Math.abs(nextGainLin - voice.lastGainLin) > 1e-6) {
        rampAudioParam(voice.gain.gain, nextGainLin, now, evaluated.gainSmoothMs);
        voice.lastGainLin = nextGainLin;
      }
      if (Math.abs(nextRate - voice.lastRate) > 1e-6) {
        rampAudioParam(voice.source.playbackRate, nextRate, now, evaluated.pitchSmoothMs);
        voice.lastRate = nextRate;
      }
      if (voice.filter && evaluated.filterHz !== undefined && (voice.lastFilterHz === undefined || Math.abs(evaluated.filterHz - voice.lastFilterHz) > 1e-3)) {
        rampAudioParam(voice.filter.frequency, evaluated.filterHz, now, evaluated.filterSmoothMs);
        voice.lastFilterHz = evaluated.filterHz;
      }
      voice.lastParamVals = evaluated.paramVals;
    }
  }

  setDirectBus(bus: string, db: number, rampMs?: number) {
    this.previewMixer?.setLevel(bus, db, rampMs);
    this.refreshDirectMediaVolumes(this.lastProject);
  }

  private mix(
    project: Project,
    leaf: Pick<DirectVoice, 'baseGainDb' | 'basePitchSemitones' | 'bindings' | 'stateOffsets'>,
    sync: Record<string, string | number>,
    prevParamVals?: Map<string, string | number>,
  ) {
    let gainDb = leaf.baseGainDb, pitchSemitones = leaf.basePitchSemitones;
    let filterHz: number | undefined;
    let gainSmoothMs = 0, pitchSmoothMs = 0, filterSmoothMs = 0;
    const paramVals = new Map<string, string | number>();
    for (const off of leaf.stateOffsets) {
      const p = project.params.find((item) => item.uuid === off.parameterId);
      if (p && p.type === 'state') {
        const raw = sync[p.uuid];
        const cur = typeof raw === 'string' && p.values.includes(raw) ? raw : p.default;
        paramVals.set(p.uuid, cur);
        if (!prevParamVals || prevParamVals.get(p.uuid) !== cur) {
          if (p.smoothingMs > gainSmoothMs) gainSmoothMs = p.smoothingMs;
        }
        if (cur === off.value) gainDb += off.gainDb;
      }
    }
    for (const b of leaf.bindings) {
      const p = project.params.find((item) => item.uuid === b.parameterId);
      if (p?.type !== 'rtpc') continue;
      const raw = Number(sync[p.uuid]);
      const cur = Number.isFinite(raw) ? Math.max(p.range.min, Math.min(p.range.max, raw)) : p.default;
      paramVals.set(p.uuid, cur);
      const changed = !prevParamVals || prevParamVals.get(p.uuid) !== cur;
      const v = evaluateCurve(p.curve, cur);
      if (b.target === 'gain') {
        gainDb += v;
        if (changed && p.smoothingMs > gainSmoothMs) gainSmoothMs = p.smoothingMs;
      } else if (b.target === 'pitch') {
        pitchSemitones += v;
        if (changed && p.smoothingMs > pitchSmoothMs) pitchSmoothMs = p.smoothingMs;
      } else {
        filterHz = Math.max(20, Math.min(22000, v));
        if (changed && p.smoothingMs > filterSmoothMs) filterSmoothMs = p.smoothingMs;
      }
    }
    return {
      gainDb,
      pitchSemitones,
      gainSmoothMs,
      pitchSmoothMs,
      filterSmoothMs,
      paramVals,
      ...(filterHz === undefined ? {} : { filterHz }),
    };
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
      busId?: string;
      routeToMixer?: boolean;
      bindings?: NonNullable<Sound['bindings']>;
      stateOffsets?: NonNullable<Sound['stateOffsets']>;
      soundIds?: string[];
      eventId?: string;
      paramVals?: Map<string, string | number>;
      basePitchSemitones?: number;
      instanceGainDb?: number;
      onEnded?: () => void;
    },
  ): DirectVoice {
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const rate = options.rate ?? Math.pow(2, (options.pitchSemitones ?? 0) / 12);
    const clampedRate = Math.max(0.0625, Math.min(16, Number.isFinite(rate) ? rate : 1));
    src.playbackRate.value = clampedRate;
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

    const dest = (options.routeToMixer ? this.previewMixer?.input(options.busId) : this.directUserGain) ?? ctx.destination;
    const voice: DirectVoice = {
      source: src,
      gain,
      instanceGain,
      ...(filter ? { filter } : {}),
      baseGainDb: options.baseGainDb ?? options.gainDb,
      basePitchSemitones: options.basePitchSemitones ?? options.pitchSemitones ?? 0,
      bindings: options.bindings ?? [],
      stateOffsets: options.stateOffsets ?? [],
      ...(options.soundIds ? { soundIds: options.soundIds } : {}),
      ...(options.eventId ? { eventId: options.eventId } : {}),
      lastGainLin: targetLin,
      lastRate: clampedRate,
      ...(options.filterHz !== undefined ? { lastFilterHz: Math.max(20, Math.min(22000, options.filterHz)) } : {}),
      lastParamVals: options.paramVals ? new Map(options.paramVals) : new Map(),
    };

    if (options.spatial || options.sourcePositioning) {
      const { model } = this.spatial;
      const [x, y, z] = options.spatial
        ? [this.spatial.x, this.spatial.y, this.spatial.z] as const
        : sourcePosition(this.sourceDirection);
      const lPose = listenerPose(options.spatial ? this.spatial : RESET_SCENE_POSE);
      this.applyListenerPose(ctx, lPose, false);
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
        distGain.gain.value = scenePreviewGain(this.spatial);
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

  private async spawnDirectMedia(
    asset: Asset,
    initialGainDb: number,
    loop: boolean,
    onEnded?: () => void,
    meta?: {
      baseGainDb: number;
      instanceGainDb?: number;
      busChain: string[];
      bindings: NonNullable<Sound['bindings']>;
      stateOffsets: NonNullable<Sound['stateOffsets']>;
      soundIds?: string[];
      eventId?: string;
    },
  ) {
    const urlPath = /^sources\/[0-9a-f]{64}\.(wav|flac)$/.test(asset.path) ? asset.path : `source/${asset.uuid}`;
    const el = new Audio(assetURL(urlPath));
    el.loop = loop;
    el.volume = Math.max(0, Math.min(1, dbToLin(initialGainDb + this.userVolDb)));
    const entry: DirectMediaVoice = {
      el,
      baseGainDb: meta?.baseGainDb ?? initialGainDb,
      instanceGainDb: meta?.instanceGainDb ?? 0,
      busChain: meta?.busChain ?? [],
      bindings: meta?.bindings ?? [],
      stateOffsets: meta?.stateOffsets ?? [],
      ...(meta?.soundIds ? { soundIds: meta.soundIds } : {}),
      ...(meta?.eventId ? { eventId: meta.eventId } : {}),
    };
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
    options: { cacheKey?: string; sourcePositioning?: boolean; forceLoop?: boolean; asset?: Asset; project?: Project } = {},
  ) {
    this.stop();
    const gen = ++this.directGeneration;
    if (options.project) this.lastProject = options.project;
    if (options.asset?.playbackMode === 'media') {
      const masterBus = options.project?.buses.find((b) => b.parentId === null)?.uuid;
      const busChain = masterBus ? [masterBus] : [];
      if (options.project) {
        this.ensureContext();
        this.configureMixer(options.project);
        this.previewMixer?.resetLevels();
      }
      await this.spawnDirectMedia(options.asset, gainDb + this.mediaBusGain(busChain), Boolean(options.forceLoop), undefined, {
        baseGainDb: gainDb,
        busChain,
        bindings: [],
        stateOffsets: [],
      });
      return;
    }
    const ctx = this.ensureContext();
    if (options.project) {
      this.configureMixer(options.project);
      this.previewMixer?.resetLevels();
    }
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
      routeToMixer: Boolean(options.project),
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

  private mediaBusGain(busChain: string[]): number {
    return busChain.reduce((db, bus) => db + (this.previewMixer?.level(bus) ?? 0), 0);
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
    this.lastProject = project;
    const gen = ++this.directGeneration;
    const ctx = this.ensureContext();
    this.configureMixer(project);
    this.previewMixer?.resetLevels();
    if (this.directUserGain) this.directUserGain.gain.value = dbToLin(userVolDb);
    const stale = () => gen !== this.directGeneration || (ctx.state as AudioContextState) === 'closed';
    await ctx.resume();
    if (stale()) return;

    try {
      this.currentSync = { ...liveSyncs };
      const selection = this.selectionFor(project);
      const leaves = this.resolveSoundLeaves(selection, project, sound, this.currentSync);
      if (!leaves.length) return;

      const mediaLeaves = leaves.filter((l) => l.asset.playbackMode === 'media');
      const bufferLeaves = leaves.filter((l) => l.asset.playbackMode !== 'media');

      for (const leaf of mediaLeaves) {
        const fresh = this.mix(project, leaf, this.currentSync);
        await this.spawnDirectMedia(leaf.asset, fresh.gainDb + this.mediaBusGain(leaf.busChain), Boolean(options.forceLoop), undefined, {
          baseGainDb: leaf.baseGainDb,
          busChain: leaf.busChain,
          bindings: leaf.bindings,
          stateOffsets: leaf.stateOffsets,
          soundIds: leaf.soundIds,
        });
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
        const fresh = this.mix(project, leaf, this.currentSync);
        this.spawnDirectVoice(ctx, buf, {
          gainDb: fresh.gainDb,
          baseGainDb: leaf.baseGainDb,
          pitchSemitones: fresh.pitchSemitones,
          ...(fresh.filterHz !== undefined ? { filterHz: fresh.filterHz } : {}),
          loop: leaf.asset.loop ? { ...leaf.asset.loop, sampleRateHz: leaf.asset.sampleRateHz } : null,
          forceLoop: Boolean(options.forceLoop),
          sourcePositioning: Boolean(options.sourcePositioning),
          routeToMixer: true,
          ...(leaf.busChain[0] ? { busId: leaf.busChain[0] } : {}),
          bindings: leaf.bindings,
          stateOffsets: leaf.stateOffsets,
          soundIds: leaf.soundIds,
          paramVals: fresh.paramVals,
          basePitchSemitones: leaf.basePitchSemitones,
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
      onBusGainChange?: (busUuid: string, gainDb: number, fadeMs: number) => void;
    } = {},
  ) {
    const graph = planActions(event.actions);
    const { roots } = graph;
    // Wwise Soundcaster parity: a control-only Event (reachable actions contain no Play/StopSelf)
    // executes directly onto currently playing voices without killing them!
    const controlOnly = isControlOnlyEvent(event);
    if (!controlOnly) {
      this.stop();
    }
    this.userVolDb = userVolDb;
    this.lastProject = project;
    const gen = controlOnly ? this.directGeneration : ++this.directGeneration;
    const ctx = this.ensureContext();
    this.configureMixer(project);
    if (!controlOnly) this.previewMixer?.resetLevels();
    if (this.directUserGain) this.directUserGain.gain.value = dbToLin(userVolDb);
    const stale = () => gen !== this.directGeneration || (ctx.state as AudioContextState) === 'closed';
    if (!(controlOnly && this.directPaused)) {
      await ctx.resume();
    }
    if (stale()) return;

    this.currentSync = { ...liveSyncs };
    const soundMap = new Map(project.sounds.map((s) => [s.uuid, s]));
    const eventVoices = new Set<DirectVoice>();
    let instanceGainDb = 0;
    const selection = this.selectionFor(project);
    if (!controlOnly) this.activeDirectEvent = event.uniqueName;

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
          const nextSync = { ...this.currentSync, [action.parameterId]: action.value };
          this.applyDirectSync(project, nextSync);
          options.onSyncChange?.(action.parameterId, action.value);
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
              holdAudioParam(v.instanceGain.gain, now);
              v.instanceGain.gain.linearRampToValueAtTime(lin, now + fadeSec);
            }
            for (const m of this.directMedia) {
              m.instanceGainDb = action.gainDb;
            }
            this.refreshDirectMediaVolumes(project);
          } else if (action.busId) {
            this.setDirectBus(action.busId, action.gainDb, action.fadeMs);
            options.onBusGainChange?.(action.busId, action.gainDb, action.fadeMs ?? 20);
          }
          triggerList(graph.start[idx], graph.end[idx]);
          return;
        }
        if (action.op === 'stopSelf') {
          const now = ctx.currentTime;
          const fadeSec = Math.max(0.008, (action.fadeMs ?? 20) / 1000);
          for (const v of [...eventVoices]) {
            this.directVoices.delete(v);
            try {
              holdAudioParam(v.gain.gain, now);
              v.gain.gain.linearRampToValueAtTime(0, now + fadeSec);
              v.source.stop(now + fadeSec + 0.005);
            } catch {
              /* already stopped */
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
          this.directGeneration++;
          this.pendingDirectActions = 0;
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
          const leaves = this.resolveSoundLeaves(selection, project, snd, this.currentSync, event);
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
            const fresh = this.mix(project, leaf, this.currentSync);
            await this.spawnDirectMedia(
              leaf.asset,
              fresh.gainDb + this.mediaBusGain(leaf.busChain) + instanceGainDb,
              shouldForceLoop,
              markOneDone,
              {
                baseGainDb: leaf.baseGainDb,
                instanceGainDb,
                busChain: leaf.busChain,
                bindings: leaf.bindings,
                stateOffsets: leaf.stateOffsets,
                soundIds: leaf.soundIds,
                eventId: event.uuid,
              },
            );
            if (stale()) return;
          }
          for (const { leaf, buf } of decoded) {
            const fresh = this.mix(project, leaf, this.currentSync);
            const voice = this.spawnDirectVoice(ctx, buf, {
              gainDb: fresh.gainDb,
              baseGainDb: leaf.baseGainDb,
              pitchSemitones: fresh.pitchSemitones,
              ...(action.fadeInMs ? { fadeInMs: action.fadeInMs } : {}),
              ...(fresh.filterHz !== undefined ? { filterHz: fresh.filterHz } : {}),
              loop:
                action.loop === false
                  ? null
                  : leaf.asset.loop
                    ? { ...leaf.asset.loop, sampleRateHz: leaf.asset.sampleRateHz }
                    : null,
              forceLoop: shouldForceLoop,
              spatial: Boolean(options.spatial && leaf.asset.spatial === true),
              routeToMixer: true,
              ...(leaf.busChain[0] ? { busId: leaf.busChain[0] } : {}),
              bindings: leaf.bindings,
              stateOffsets: leaf.stateOffsets,
              soundIds: leaf.soundIds,
              eventId: event.uuid,
              paramVals: fresh.paramVals,
              basePitchSemitones: leaf.basePitchSemitones,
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
    this.directTimers.clear();

    const now = this.context?.currentTime ?? 0;
    for (const v of [...this.directVoices]) {
      this.directVoices.delete(v);
      try {
        holdAudioParam(v.gain.gain, now);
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
      if (this.disposingRuntime) await this.disposingRuntime;
      if (old) {
        const disposeJob = old.dispose();
        this.disposingRuntime = disposeJob;
        try {
          unwrap(await disposeJob);
        } finally {
          if (this.disposingRuntime === disposeJob) this.disposingRuntime = undefined;
        }
      }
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
      const emitter = unwrap(next.createEmitter(emitterConfig(DEFAULT_SPATIAL_PREVIEW)));
      this.runtime = next;
      this.lease = lease;
      this.preparedEvent = event;
      this.runtimeSpatialSettings = DEFAULT_SPATIAL_PREVIEW;
      this.runtimeSceneActive = false;
      this.emitterId = emitter;
      this.buildId = buildId;
      this.mediaMode = mediaMode;
      this.runtimeVersion++;
      this.notify();
    } catch (error) {
      if (next) await next.dispose();
      throw error;
    }
  }

  play(event: string, spatial = false, options?: { onEmitterRecreated?: () => void }) {
    this.stopDirectVoices();
    if (!this.runtime || this.preparedEvent !== event) throw new Error('Prepare the selected event first');
    if (this.handle && (this.handle.state() === 'Playing' || this.handle.state() === 'Paused')) {
      this.handle.stop(0);
    }
    const desired = spatial ? this.spatial : DEFAULT_SPATIAL_PREVIEW;
    let emitterRecreated = false;
    if (this.emitterId === undefined || !sameEmitterConfig(this.runtimeSpatialSettings, desired)) {
      if (this.emitterId !== undefined) this.runtime.removeEmitter(this.emitterId);
      this.emitterId = undefined;
      this.emitterId = unwrap(this.runtime.createEmitter(emitterConfig(desired)));
      this.runtimeSpatialSettings = desired;
      emitterRecreated = true;
    }
    if (emitterRecreated) options?.onEmitterRecreated?.();
    this.runtimeSceneActive = spatial;
    const pose = listenerPose(desired);
    unwrap(this.runtime.setListener(pose));
    if (spatial) {
      unwrap(this.runtime.setEmitter(this.emitterId, emitterPose(desired)));
    }
    this.handle = unwrap(
      this.runtime.postEvent(event, spatial ? { emitterId: this.emitterId } : {}),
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
    this.outputMeter?.dispose();
    this.outputMeter = undefined;
    this.previewMixer?.dispose();
    this.previewMixer = undefined;
    this.bufferCache = new PreviewCache();
    this.handle = undefined;
    this.emitterId = undefined;
    this.runtimeSceneActive = false;
    this.preparedEvent = '';
    this.buildId = '';
    this.runtimeVersion++;
    this.notify();
    if (runtime) unwrap(await runtime.dispose());
    if (context && context.state !== 'closed') await context.close();
  }
}
