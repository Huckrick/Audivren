/** Wall-time alarms are disarmed while audition is paused. Remaining time uses the audio clock. */
export class PreviewClock {
  private tasks = new Set<{ fn: () => void; remaining: number; due: number; id?: number }>();
  private paused = false;
  constructor(private now: () => number) {}
  get size() {
    return this.tasks.size;
  }
  after(ms: number, fn: () => void) {
    if (!ms && !this.paused) {
      fn();
      return;
    }
    const task = { fn, remaining: ms, due: 0 };
    this.tasks.add(task);
    if (!this.paused) this.arm(task);
  }
  private arm(t: { fn: () => void; remaining: number; due: number; id?: number }) {
    t.due = this.now() + t.remaining;
    t.id = window.setTimeout(
      () => {
        if (!this.tasks.has(t) || this.paused) return;
        t.remaining = Math.max(0, t.due - this.now());
        if (t.remaining > 1) {
          this.arm(t);
          return;
        }
        this.tasks.delete(t);
        t.fn();
      },
      Math.max(1, t.remaining),
    );
  }
  pause() {
    this.paused = true;
    for (const t of this.tasks) {
      window.clearTimeout(t.id);
      t.remaining = Math.max(0, t.due - this.now());
    }
  }
  resume() {
    if (this.paused) {
      this.paused = false;
      for (const t of this.tasks) this.arm(t);
    }
  }
  clear() {
    for (const t of this.tasks) window.clearTimeout(t.id);
    this.tasks.clear();
    this.paused = false;
  }
}
