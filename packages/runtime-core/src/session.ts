import type { AssetProvider, AudioBackend, Id, Result, Scheduler } from '@audivren/contracts';
import { runHostTask } from './result.js';

export interface CoreDependencies {
  backend: AudioBackend;
  assets: AssetProvider;
  scheduler: Scheduler;
  /** The session only disposes a backend when explicitly given ownership. */
  ownsBackend: boolean;
}

/** WP00 notification/lifecycle foundation. No Event, Bank or playback implementation. */
export class CoreSession {
  private state: 'active' | 'disposed' = 'active';
  private readonly used = new Set<Id>();
  private readonly observers = new Map<Id, () => void>();
  private readonly pending = new Map<Id, () => void>();
  private readonly unsubscribe: () => void;
  private disposal: Promise<Result<void>> | undefined;

  constructor(private readonly dependencies: CoreDependencies) {
    this.unsubscribe = dependencies.backend.onEnded((id) => {
      if (this.state !== 'active' || !this.observers.has(id) || this.pending.has(id)) return;
      const cancel = dependencies.scheduler.wakeAfter(0, () => {
        this.pending.delete(id);
        if (this.state !== 'active') return;
        const callback = this.observers.get(id);
        this.observers.delete(id);
        callback?.();
      });
      this.pending.set(id, cancel);
    });
  }

  observeVoice(id: Id, callback: () => void): Result<() => void> {
    if (this.state !== 'active') return { ok: false, error: { code: 'DISPOSED' } };
    if (!Number.isInteger(id) || id <= 0 || id > 0xffff_ffff || this.used.has(id)) {
      return { ok: false, error: { code: 'INVALID_ARGUMENT' } };
    }
    this.used.add(id);
    this.observers.set(id, callback);
    return { ok: true, value: () => {
      this.observers.delete(id);
      this.pending.get(id)?.();
      this.pending.delete(id);
    } };
  }

  dispose(): Promise<Result<void>> {
    if (this.disposal) return this.disposal;
    this.state = 'disposed';
    const cancels = [...this.pending.values()];
    this.pending.clear();
    this.observers.clear();
    this.used.clear();
    this.disposal = Promise.resolve().then(() => runHostTask(async () => {
      let failed = false;
      for (const cleanup of [this.unsubscribe, ...cancels]) {
        try { cleanup(); } catch { failed = true; }
      }
      if (this.dependencies.ownsBackend) await this.dependencies.backend.dispose();
      return failed ? { ok: false, error: { code: 'BACKEND_FAILED' } } : { ok: true, value: undefined };
    }));
    return this.disposal;
  }
}
