/** Source-master cache. In-flight decodes share reservations and cached buffers use PCM bytes. */
export class PreviewCache {
  private buffers = new Map<string, AudioBuffer>();
  private pending = new Map<string, { promise: Promise<AudioBuffer>; wanted: () => boolean }>();
  private bytes = 0;
  private reserved = 0;
  private active = 0;
  private waiters: (() => void)[] = [];

  constructor(
    private readonly idleLimit = 32 * 1024 * 1024,
    private readonly peakLimit = 80 * 1024 * 1024,
  ) {}

  read(key: string, decode: () => Promise<AudioBuffer>, estimatedBytes = 0, wanted = () => true): Promise<AudioBuffer> {
    const hit = this.buffers.get(key);
    if (hit) {
      this.buffers.delete(key);
      this.buffers.set(key, hit);
      return Promise.resolve(hit);
    }
    const current = this.pending.get(key);
    if (current) {
      current.wanted = wanted;
      return current.promise;
    }
    if (!Number.isSafeInteger(estimatedBytes) || estimatedBytes < 0 || estimatedBytes > this.peakLimit) {
      return Promise.reject(new Error('BUDGET_EXCEEDED'));
    }
    const task = this.decode(key, decode, estimatedBytes);
    this.pending.set(key, { promise: task, wanted });
    return task;
  }

  private trim(limit: number) {
    for (const [key, buffer] of this.buffers) {
      if (this.bytes <= limit && this.buffers.size <= 64) break;
      this.buffers.delete(key);
      this.bytes -= buffer.length * buffer.numberOfChannels * 4;
    }
  }

  private async decode(key: string, load: () => Promise<AudioBuffer>, estimate: number) {
    // Yield before registering work so synchronous throws also release the pending entry.
    await Promise.resolve();
    while (this.active >= 2 || this.reserved + estimate > this.peakLimit) {
      await new Promise<void>((resolve) => this.waiters.push(resolve));
    }
    if (!this.pending.get(key)?.wanted()) {
      this.pending.delete(key);
      throw new Error('CANCELLED');
    }
    this.active++;
    this.reserved += estimate;
    this.trim(this.peakLimit - this.reserved);
    try {
      const buffer = await load();
      const size = buffer.length * buffer.numberOfChannels * 4;
      if (size > this.peakLimit) throw new Error('BUDGET_EXCEEDED');
      if (size <= this.idleLimit) {
        this.buffers.set(key, buffer);
        this.bytes += size;
        this.trim(Math.min(this.idleLimit, this.peakLimit - this.reserved + estimate));
      }
      return buffer;
    } finally {
      this.pending.delete(key);
      this.active--;
      this.reserved -= estimate;
      for (const wake of this.waiters.splice(0)) wake();
    }
  }
}
