import type { Id, Result } from '@audivren/contracts';
import type { WebFilterExtension } from './filter-types.js';
import { disconnectNode, fail, inRange, ok } from './gain.js';

type HoldableParam = AudioParam & { cancelAndHoldAtTime?: (cancelTime: number) => AudioParam };

export class WebVoiceFilters implements WebFilterExtension {
  readonly #context: BaseAudioContext;
  readonly #voices = new Map<Id, { node: BiquadFilterNode; disconnect(): void }>();
  readonly #offline: boolean;
  #disposed = false;

  constructor(context: BaseAudioContext) {
    this.#context = context;
    this.#offline = typeof OfflineAudioContext !== 'undefined' && context instanceof OfflineAudioContext;
  }

  connectVoice(id: Id, input: AudioNode): Result<{ output: AudioNode; disconnect(): void }> {
    if (this.#disposed) return fail('DISPOSED');
    if (this.#voices.has(id) || input.context !== this.#context) return fail('INVALID_ARGUMENT');
    let node: BiquadFilterNode | undefined;
    try {
      node = this.#context.createBiquadFilter();
      node.type = 'lowpass';
      node.frequency.value = Math.min(24000, this.#context.sampleRate / 2);
      node.Q.value = Math.SQRT1_2;
      input.connect(node);
      const owned = node;
      const disconnect = () => {
        if (!this.#voices.delete(id)) return;
        try { input.disconnect(owned); } catch { /* Upstream may already be disconnected. */ }
        disconnectNode(owned);
      };
      this.#voices.set(id, { node, disconnect });
      return { ok: true, value: { output: node, disconnect } };
    } catch {
      disconnectNode(node);
      return fail('BACKEND_FAILED');
    }
  }

  setFilter(id: Id, hz: number, at: number, rampMs: number): Result<void> {
    if (this.#disposed) return fail('DISPOSED');
    const voice = this.#voices.get(id);
    if (!voice) return fail('INSTANCE_ENDED');
    if (!inRange(hz, 20, 24000) || !inRange(at, 0, Infinity) || !inRange(rampMs, 0, 60000)) return fail('INVALID_ARGUMENT');
    const value = Math.min(hz, this.#context.sampleRate / 2), time = Math.max(at, this.#context.currentTime);
    const param = voice.node.frequency as HoldableParam;
    if (!this.#offline && typeof param.cancelAndHoldAtTime === 'function') {
      try { param.cancelAndHoldAtTime(time); } catch { param.cancelScheduledValues(time); }
    } else param.cancelScheduledValues(time);
    if (rampMs > 0) param.setTargetAtTime(value, time, rampMs / 3000);
    else param.setValueAtTime(value, time);
    return ok();
  }

  inspect() { return { filters: this.#voices.size }; }
  dispose(): void { if (this.#disposed) return; this.#disposed = true; for (const v of [...this.#voices.values()]) v.disconnect(); }
}
