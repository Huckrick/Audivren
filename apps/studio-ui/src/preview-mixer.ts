import type { Project } from './model.js';

export const toLinear = (db: number) => db <= -120 ? 0 : 10 ** (db / 20);
export const toDecibels = (linear: number) => linear <= 1e-6 ? -120 : 20 * Math.log10(linear);

export interface StereoMeters {
  leftPeak: number;
  rightPeak: number;
  leftDb: number;
  rightDb: number;
}

export const SILENT_STEREO: StereoMeters = { leftPeak: 0, rightPeak: 0, leftDb: -120, rightDb: -120 };

export class StereoTap {
  private splitter: ChannelSplitterNode;
  private channels: [AnalyserNode, AnalyserNode];
  private buffer = new Float32Array(2048);

  constructor(private source: AudioNode) {
    const context = source.context;
    this.splitter = context.createChannelSplitter(2);
    this.channels = [context.createAnalyser(), context.createAnalyser()];
    source.connect(this.splitter);
    this.channels.forEach((channel, index) => {
      channel.fftSize = this.buffer.length;
      this.splitter.connect(channel, index);
    });
  }

  sample(): StereoMeters {
    const read = (channel: AnalyserNode) => {
      channel.getFloatTimeDomainData(this.buffer);
      let peak = 0;
      let squared = 0;
      for (const value of this.buffer) {
        peak = Math.max(peak, Math.abs(value));
        squared += value * value;
      }
      return { peak, db: toDecibels(Math.sqrt(squared / this.buffer.length)) };
    };
    const left = read(this.channels[0]);
    const right = read(this.channels[1]);
    return { leftPeak: left.peak, rightPeak: right.peak, leftDb: left.db, rightDb: right.db };
  }

  dispose() {
    this.source.disconnect(this.splitter);
    this.splitter.disconnect();
  }
}

interface Channel {
  node: GainNode;
  parent?: AudioNode;
  tap?: StereoTap;
  authoredDb: number;
  currentDb: number;
}

/** Real post-fader taps on Studio's direct Buffer preview graph. */
export class PreviewMixer {
  private channels = new Map<string, Channel>();
  private master: string | undefined;

  constructor(private context: AudioContext, private output: AudioNode) {}

  configure(buses: Project['buses']) {
    this.master = buses.find((bus) => bus.parentId === null)?.uuid;
    const requested = new Set(buses.map((bus) => bus.uuid));
    for (const [id, channel] of this.channels) {
      if (requested.has(id)) continue;
      channel.tap?.dispose();
      channel.node.disconnect();
      this.channels.delete(id);
    }
    for (const bus of buses) {
      const db = bus.mute ? -120 : bus.gainDb;
      const current = this.channels.get(bus.uuid);
      if (!current) {
        const node = this.context.createGain();
        node.channelCount = 2;
        node.channelCountMode = 'explicit';
        node.gain.value = toLinear(db);
        this.channels.set(bus.uuid, { node, authoredDb: db, currentDb: db });
      } else if (current.authoredDb !== db) {
        current.authoredDb = db;
        this.setLevel(bus.uuid, db);
      }
    }
    const parentById = new Map(buses.map((bus) => [bus.uuid, bus.parentId]));
    for (const bus of buses) {
      const visited = new Set([bus.uuid]);
      let ancestor = bus.parentId;
      while (ancestor && !visited.has(ancestor)) {
        visited.add(ancestor);
        ancestor = parentById.get(ancestor) ?? null;
      }
      const channel = this.channels.get(bus.uuid)!;
      const parent = (!ancestor && bus.parentId ? this.channels.get(bus.parentId)?.node : undefined) ?? this.output;
      if (channel.parent === parent) continue;
      if (channel.parent) channel.node.disconnect(channel.parent);
      channel.node.connect(parent);
      channel.parent = parent;
    }
  }

  input(bus?: string): AudioNode {
    return this.channels.get(bus ?? this.master ?? '')?.node ?? this.output;
  }

  level(bus: string): number | undefined {
    return this.channels.get(bus)?.currentDb;
  }

  setLevel(bus: string, db: number, rampMs = 20) {
    const channel = this.channels.get(bus);
    if (!channel || channel.currentDb === db) return;
    channel.currentDb = db;
    const parameter = channel.node.gain;
    const now = this.context.currentTime;
    if (typeof parameter.cancelAndHoldAtTime === 'function') parameter.cancelAndHoldAtTime(now);
    else {
      const current = parameter.value;
      parameter.cancelScheduledValues(now);
      parameter.setValueAtTime(current, now);
    }
    parameter.linearRampToValueAtTime(toLinear(db), now + Math.max(0, rampMs) / 1000);
  }

  resetLevels() {
    for (const [id, channel] of this.channels) this.setLevel(id, channel.authoredDb, 0);
  }

  sample(bus: string): StereoMeters {
    const channel = this.channels.get(bus);
    if (!channel) return SILENT_STEREO;
    channel.tap ??= new StereoTap(channel.node);
    return channel.tap.sample();
  }

  dispose() {
    for (const channel of this.channels.values()) {
      channel.tap?.dispose();
      channel.node.disconnect();
    }
    this.channels.clear();
  }
}
