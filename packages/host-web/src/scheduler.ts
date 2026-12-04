import type { Scheduler } from '@audivren/contracts';

export class WebScheduler implements Scheduler {
  wakeAfter(ms: number, callback: () => void): () => void {
    if (!Number.isFinite(ms) || ms < 0) throw new RangeError('Invalid control delay');
    const timer = setTimeout(callback, ms);
    return () => clearTimeout(timer);
  }
}
