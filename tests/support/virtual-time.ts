import type { Clock, Scheduler } from '@audivren/contracts';

export class VirtualClock implements Clock {
  private seconds = 0;
  private status: ReturnType<Clock['state']> = 'suspended';
  nowSec(): number { return this.seconds; }
  state(): ReturnType<Clock['state']> { return this.status; }
  resume(): void { if (this.status !== 'closed') this.status = 'running'; }
  suspend(): void { if (this.status !== 'closed') this.status = 'suspended'; }
  close(): void { this.status = 'closed'; }
  advance(ms: number): void {
    if (!Number.isFinite(ms) || ms < 0) throw new RangeError('Time must be finite and monotonic.');
    if (this.status === 'running') this.seconds += ms / 1000;
  }
}

export class ManualScheduler implements Scheduler {
  private wallMs = 0;
  private nextId = 0;
  private readonly tasks = new Map<number, { due: number; callback: () => void }>();
  wakeAfter(ms: number, callback: () => void): () => void {
    if (!Number.isFinite(ms) || ms < 0) throw new RangeError('Invalid delay.');
    const id = ++this.nextId;
    this.tasks.set(id, { due: this.wallMs + ms, callback });
    return () => { this.tasks.delete(id); };
  }
  get pendingCount(): number { return this.tasks.size; }
  advance(ms = 0): void {
    if (!Number.isFinite(ms) || ms < 0) throw new RangeError('Invalid control time.');
    this.wallMs += ms;
    // Snapshot: callbacks enqueued during this turn run on the next explicit turn.
    const due = [...this.tasks].filter(([, task]) => task.due <= this.wallMs)
      .sort(([a, x], [b, y]) => x.due - y.due || a - b);
    for (const [id, task] of due) {
      if (!this.tasks.delete(id)) continue;
      task.callback();
    }
  }
}
