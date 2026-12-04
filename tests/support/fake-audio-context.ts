import { vi } from 'vitest';

interface ParamCall {
  op: string;
  args: number[];
}

function makeFakeAudioParam(initial = 1, supportCancelAndHold = true) {
  const calls: ParamCall[] = [];
  const param = {
    value: initial,
    setValueAtTime(v: number, t: number) {
      this.value = v;
      calls.push({ op: 'setValueAtTime', args: [v, t] });
      return this;
    },
    linearRampToValueAtTime(v: number, t: number) {
      this.value = v;
      calls.push({ op: 'linearRampToValueAtTime', args: [v, t] });
      return this;
    },
    setTargetAtTime(v: number, t: number, tc: number) {
      this.value = v;
      calls.push({ op: 'setTargetAtTime', args: [v, t, tc] });
      return this;
    },
    cancelScheduledValues(t: number) {
      calls.push({ op: 'cancelScheduledValues', args: [t] });
      return this;
    },
    ...(supportCancelAndHold
      ? {
          cancelAndHoldAtTime(t: number) {
            calls.push({ op: 'cancelAndHoldAtTime', args: [t] });
            return this;
          },
        }
      : {}),
  };
  return { param: param as unknown as AudioParam, calls };
}

export class FakeAudioContext {
  currentTime = 0;
  sampleRate = 48000;
  state: AudioContextState;
  destination: { context: FakeAudioContext; connect: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn> };
  listener: Record<string, AudioParam>;
  biquadCreated = 0;
  bufferSourcesCreated = 0;
  panners: {
    context: FakeAudioContext;
    panningModel: PanningModelType;
    distanceModel: DistanceModelType;
    rolloffFactor: number;
    coneInnerAngle: number;
    coneOuterAngle: number;
    coneOuterGain: number;
  }[] = [];
  startedRates: ParamCall[][] = [];
  startedGains: ParamCall[][] = [];
  readonly #listeners = new Set<() => void>();
  readonly #resumeHangs: boolean;

  constructor(options: { resumeHangs?: boolean; initialState?: AudioContextState } = {}) {
    this.state = options.initialState ?? 'suspended';
    this.#resumeHangs = options.resumeHangs ?? false;
    this.destination = { context: this, connect: vi.fn(), disconnect: vi.fn() };
    this.listener = {
      positionX: makeFakeAudioParam(0).param,
      positionY: makeFakeAudioParam(0).param,
      positionZ: makeFakeAudioParam(0).param,
      forwardX: makeFakeAudioParam(0).param,
      forwardY: makeFakeAudioParam(0).param,
      forwardZ: makeFakeAudioParam(-1).param,
      upX: makeFakeAudioParam(0).param,
      upY: makeFakeAudioParam(1).param,
      upZ: makeFakeAudioParam(0).param,
    };
  }

  addEventListener(_type: string, fn: () => void) {
    this.#listeners.add(fn);
  }
  removeEventListener(_type: string, fn: () => void) {
    this.#listeners.delete(fn);
  }
  resume = vi.fn(() => {
    if (this.#resumeHangs) return new Promise<void>(() => {});
    this.state = 'running';
    for (const fn of this.#listeners) fn();
    return Promise.resolve();
  });
  suspend = vi.fn(() => {
    this.state = 'suspended';
    return Promise.resolve();
  });
  close = vi.fn(() => {
    this.state = 'closed';
    return Promise.resolve();
  });
  createAnalyser() { return { connect: vi.fn(), disconnect: vi.fn(), fftSize: 256 }; }
  createChannelSplitter() { return { connect: vi.fn(), disconnect: vi.fn() }; }
  createBuffer(channels: number, length: number, sampleRate: number) {
    return {
      numberOfChannels: channels,
      length,
      sampleRate,
      duration: length / sampleRate,
      getChannelData: () => new Float32Array(length),
    } as unknown as AudioBuffer;
  }
  createGain(supportCancelAndHold = true) {
    const g = makeFakeAudioParam(1, supportCancelAndHold);
    this.startedGains.push(g.calls);
    return { context: this, gain: g.param, connect: vi.fn(), disconnect: vi.fn() } as unknown as GainNode;
  }
  createBiquadFilter() {
    this.biquadCreated++;
    return {
      context: this,
      type: 'lowpass' as BiquadFilterType,
      frequency: makeFakeAudioParam(20000).param,
      Q: makeFakeAudioParam(0.707).param,
      connect: vi.fn(),
      disconnect: vi.fn(),
    } as unknown as BiquadFilterNode;
  }
  createPanner() {
    const panner = {
      context: this,
      panningModel: 'equalpower' as PanningModelType,
      distanceModel: 'inverse' as DistanceModelType,
      rolloffFactor: 1,
      coneInnerAngle: 360,
      coneOuterAngle: 360,
      coneOuterGain: 1,
      positionX: makeFakeAudioParam(0).param,
      positionY: makeFakeAudioParam(0).param,
      positionZ: makeFakeAudioParam(0).param,
      orientationX: makeFakeAudioParam(0).param,
      orientationY: makeFakeAudioParam(0).param,
      orientationZ: makeFakeAudioParam(-1).param,
      connect: vi.fn(),
      disconnect: vi.fn(),
    };
    this.panners.push(panner);
    return panner as unknown as PannerNode;
  }
  createBufferSource() {
    this.bufferSourcesCreated++;
    const rate = makeFakeAudioParam(1);
    this.startedRates.push(rate.calls);
    return {
      context: this,
      buffer: null as AudioBuffer | null,
      loop: false,
      loopStart: 0,
      loopEnd: 0,
      playbackRate: rate.param,
      onended: null as (() => void) | null,
      connect: vi.fn(),
      disconnect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    } as unknown as AudioBufferSourceNode;
  }
  decodeAudioData = vi.fn(async () => ({
    numberOfChannels: 1,
    length: 4800,
    sampleRate: 48000,
    duration: 0.1,
  }) as unknown as AudioBuffer);
}

