import type { Id, Pose, Result } from '@audivren/contracts';
import type { WebSpatialExtension } from './spatial-types.js';
import { GainAutomation } from './gain.js';

const contexts = new WeakSet<BaseAudioContext>();
const success = (): Result<void> => ({ ok: true, value: undefined });
const fail = (code: 'DISPOSED' | 'UNKNOWN_ID' | 'VOICE_LIMIT' | 'INVALID_ARGUMENT' | 'BACKEND_FAILED' | 'UNSUPPORTED_FEATURE'): Result<never> => ({ ok: false, error: { code } });
const LIVE_POSE_RAMP_SEC = 0.015;

interface Emitter { model: 'equalpower' | 'hrtf'; pose: Pose; attenuation: number }
interface SpatialVoice { emitter: Id; model: 'equalpower' | 'hrtf'; panner: PannerNode; gain: GainAutomation; disconnect(): void }
class LegacySchedulingUnsupported extends Error {}

function validPose(pose: Pose): boolean {
  return !!pose
    && pose.position.length === 3 && pose.forward.length === 3 && pose.up.length === 3
    && Number.isFinite(pose.position[0]) && Number.isFinite(pose.position[1]) && Number.isFinite(pose.position[2])
    && Number.isFinite(pose.forward[0]) && Number.isFinite(pose.forward[1]) && Number.isFinite(pose.forward[2])
    && Number.isFinite(pose.up[0]) && Number.isFinite(pose.up[1]) && Number.isFinite(pose.up[2]);
}

function samePose(a: Pose | undefined, b: Pose): boolean {
  if (!a) return false;
  return a.position[0] === b.position[0] && a.position[1] === b.position[1] && a.position[2] === b.position[2]
    && a.forward[0] === b.forward[0] && a.forward[1] === b.forward[1] && a.forward[2] === b.forward[2]
    && a.up[0] === b.up[0] && a.up[1] === b.up[1] && a.up[2] === b.up[2];
}

function setParamSmooth(param: AudioParam, value: number, at: number, rampSec: number, offline: boolean): void {
  if (rampSec <= 0 || offline) {
    param.cancelScheduledValues(at);
    param.setValueAtTime(value, at);
    return;
  }
  // Single-pole exponential smoothing (setTargetAtTime) redirects smoothly from the live audio-rate value
  // on 60–120Hz drags without cancel races or WebKit/WKWebView PannerNode linearRamp glitches.
  param.setTargetAtTime(value, at, Math.max(0.004, rampSec / 3));
}

function coordinates(node: PannerNode | AudioListener, pose: Pose, at: number, now: number, rampSec: number, offline: boolean): void {
  const positionParams = !!node.positionX && !!node.positionY && !!node.positionZ;
  const panner = 'panningModel' in node;
  const orientationParams = panner
    ? !!node.orientationX && !!node.orientationY && !!node.orientationZ
    : !!node.forwardX && !!node.forwardY && !!node.forwardZ && !!node.upX && !!node.upY && !!node.upZ;
  if ((!positionParams || !orientationParams) && at > now) throw new LegacySchedulingUnsupported();
  if (positionParams) {
    setParamSmooth(node.positionX, pose.position[0], at, rampSec, offline);
    setParamSmooth(node.positionY, pose.position[1], at, rampSec, offline);
    setParamSmooth(node.positionZ, pose.position[2], at, rampSec, offline);
  } else node.setPosition(...pose.position);
  if (panner) {
    if (orientationParams) {
      setParamSmooth(node.orientationX, pose.forward[0], at, rampSec, offline);
      setParamSmooth(node.orientationY, pose.forward[1], at, rampSec, offline);
      setParamSmooth(node.orientationZ, pose.forward[2], at, rampSec, offline);
    } else node.setOrientation(...pose.forward);
  } else {
    if (orientationParams) {
      setParamSmooth(node.forwardX, pose.forward[0], at, rampSec, offline);
      setParamSmooth(node.forwardY, pose.forward[1], at, rampSec, offline);
      setParamSmooth(node.forwardZ, pose.forward[2], at, rampSec, offline);
      setParamSmooth(node.upX, pose.up[0], at, rampSec, offline);
      setParamSmooth(node.upY, pose.up[1], at, rampSec, offline);
      setParamSmooth(node.upZ, pose.up[2], at, rampSec, offline);
    } else node.setOrientation(...pose.forward, ...pose.up);
  }
}

/** Native panning only: distance and cone gain are supplied by portable Core. */
export class WebSpatialAudio implements WebSpatialExtension {
  private readonly emitters = new Map<Id, Emitter>();
  private readonly voices = new Map<Id, SpatialVoice>();
  private readonly voicesByEmitter = new Map<Id, Set<SpatialVoice>>();
  private readonly offline: boolean;
  private listenerPose: Pose | undefined;
  private hrtfCount = 0;
  private disposed = false;

  constructor(private readonly context: BaseAudioContext, readonly maxHrtfVoices = 8) {
    if (!Number.isInteger(maxHrtfVoices) || maxHrtfVoices < 0 || contexts.has(context)) throw new TypeError('Invalid HRTF limit or Context already has a spatial owner');
    this.offline = typeof OfflineAudioContext !== 'undefined' && context instanceof OfflineAudioContext;
    contexts.add(context);
  }

  addEmitter(id: Id, model: 'equalpower' | 'hrtf'): Result<void> {
    if (this.disposed) return fail('DISPOSED');
    if (this.emitters.has(id) || !Number.isInteger(id) || id <= 0 || id > 0xffff_ffff || !['equalpower', 'hrtf'].includes(model)) return fail('INVALID_ARGUMENT');
    this.emitters.set(id, { model, pose: { position: [0, 0, 0], forward: [0, 0, -1], up: [0, 1, 0] }, attenuation: 1 });
    return success();
  }

  setListener(pose: Pose, atSec: number): Result<void> {
    if (this.disposed) return fail('DISPOSED');
    if (!Number.isFinite(atSec) || atSec < 0 || !validPose(pose)) return fail('INVALID_ARGUMENT');
    if (samePose(this.listenerPose, pose) && atSec <= this.context.currentTime) return success();
    try {
      const now = this.context.currentTime;
      const rampSec = (!this.offline && this.listenerPose !== undefined) ? LIVE_POSE_RAMP_SEC : 0;
      coordinates(this.context.listener, pose, Math.max(now, atSec), now, rampSec, this.offline);
      this.listenerPose = { position: [...pose.position], forward: [...pose.forward], up: [...pose.up] };
      return success();
    } catch (e) { return fail(e instanceof LegacySchedulingUnsupported ? 'UNSUPPORTED_FEATURE' : 'BACKEND_FAILED'); }
  }

  setEmitterAttenuation(id: Id, attenuation: number, atSec: number): Result<void> {
    if (this.disposed) return fail('DISPOSED');
    const emitter = this.emitters.get(id); if (!emitter) return fail('UNKNOWN_ID');
    if (!Number.isFinite(atSec) || atSec < 0 || !Number.isFinite(attenuation) || attenuation < 0 || attenuation > 1) return fail('INVALID_ARGUMENT');
    if (emitter.attenuation === attenuation) return success();
    emitter.attenuation = attenuation;
    const active = this.voicesByEmitter.get(id);
    if (!active || !active.size) return success();
    const at = Math.max(this.context.currentTime, atSec);
    for (const voice of active) voice.gain.set(attenuation, at, 20);
    return success();
  }

  setEmitter(id: Id, pose: Pose, atSec: number, attenuation: number): Result<void> {
    if (this.disposed) return fail('DISPOSED');
    const emitter = this.emitters.get(id); if (!emitter) return fail('UNKNOWN_ID');
    if (!Number.isFinite(atSec) || atSec < 0 || !validPose(pose) || !Number.isFinite(attenuation) || attenuation < 0 || attenuation > 1) return fail('INVALID_ARGUMENT');
    const poseChanged = !samePose(emitter.pose, pose);
    const attChanged = emitter.attenuation !== attenuation;
    const active = this.voicesByEmitter.get(id);
    try {
      if (active && active.size) {
        const now = this.context.currentTime, at = Math.max(now, atSec);
        const rampSec = !this.offline ? LIVE_POSE_RAMP_SEC : 0;
        for (const voice of active) {
          if (poseChanged || at > now) coordinates(voice.panner, pose, at, now, rampSec, this.offline);
          if (attChanged || at > now) voice.gain.set(attenuation, at, 20);
        }
      }
      emitter.pose = { position: [...pose.position], forward: [...pose.forward], up: [...pose.up] };
      emitter.attenuation = attenuation;
      return success();
    } catch (e) { return fail(e instanceof LegacySchedulingUnsupported ? 'UNSUPPORTED_FEATURE' : 'BACKEND_FAILED'); }
  }

  removeEmitter(id: Id): void { this.emitters.delete(id); }

  preflight(ids: readonly Id[]): Result<void> {
    if (this.disposed) return fail('DISPOSED');
    let hrtf = this.hrtfCount;
    for (const id of ids) {
      const e = this.emitters.get(id);
      if (!e) return fail('UNKNOWN_ID');
      if (e.model === 'hrtf') hrtf++;
    }
    return hrtf > this.maxHrtfVoices ? fail('VOICE_LIMIT') : success();
  }

  connectVoice(id: Id, emitterId: Id, input: AudioNode, output: AudioNode): Result<() => void> {
    if (this.disposed) return fail('DISPOSED');
    const emitter = this.emitters.get(emitterId); if (!emitter) return fail('UNKNOWN_ID');
    if (this.voices.has(id)) return fail('INVALID_ARGUMENT');
    if (emitter.model === 'hrtf' && this.hrtfCount >= this.maxHrtfVoices) return fail('VOICE_LIMIT');
    let panner: PannerNode | undefined; let gain: GainAutomation | undefined;
    try {
      panner = this.context.createPanner();
      panner.panningModel = emitter.model === 'hrtf' ? 'HRTF' : 'equalpower';
      // Point-source 3D emitter: collapse stereo SFX to mono before spatializing so L/R azimuth localization is accurate.
      panner.channelCount = 1;
      panner.channelCountMode = 'explicit';
      panner.distanceModel = 'inverse'; panner.rolloffFactor = 0;
      panner.coneInnerAngle = 360; panner.coneOuterAngle = 360; panner.coneOuterGain = 1;
      const now = this.context.currentTime;
      coordinates(panner, emitter.pose, now, now, 0, this.offline);
      gain = new GainAutomation(this.context.createGain());
      gain.set(emitter.attenuation, this.context.currentTime, 0);
      input.connect(gain.node); gain.node.connect(panner); panner.connect(output);
      const ownedPanner = panner, ownedGain = gain;
      const voice: SpatialVoice = {
        emitter: emitterId, model: emitter.model, panner, gain,
        disconnect: () => {
          if (!this.voices.delete(id)) return;
          if (voice.model === 'hrtf') this.hrtfCount--;
          const set = this.voicesByEmitter.get(emitterId);
          if (set) { set.delete(voice); if (!set.size) this.voicesByEmitter.delete(emitterId); }
          try { input.disconnect(ownedGain.node); } catch { /* Already disconnected. */ }
          try { ownedGain.node.disconnect(); } catch { /* Already disconnected. */ }
          try { ownedPanner.disconnect(); } catch { /* Already disconnected. */ }
        },
      };
      this.voices.set(id, voice);
      let set = this.voicesByEmitter.get(emitterId);
      if (!set) { set = new Set(); this.voicesByEmitter.set(emitterId, set); }
      set.add(voice);
      if (emitter.model === 'hrtf') this.hrtfCount++;
      return { ok: true, value: voice.disconnect };
    } catch {
      if (gain) { try { input.disconnect(gain.node); } catch { /* Connection may not have completed. */ } try { gain.node.disconnect(); } catch { /* Already disconnected. */ } }
      try { panner?.disconnect(); } catch { /* Already disconnected. */ }
      return fail('BACKEND_FAILED');
    }
  }

  inspect() {
    return { panners: this.voices.size, distanceGains: this.voices.size, emitters: this.emitters.size, hrtfVoices: this.hrtfCount };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const voice of [...this.voices.values()]) voice.disconnect();
    this.voicesByEmitter.clear(); this.emitters.clear(); contexts.delete(this.context);
  }
}
