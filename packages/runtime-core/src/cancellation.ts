import type { CancelToken } from '@audivren/contracts';

export class CancellationSource {
  #cancelled = false;
  readonly #listeners = new Set<() => void>();
  readonly token: CancelToken;

  constructor() {
    const isCancelled = () => this.#cancelled;
    const subscribe = (callback: () => void) => {
      if (this.#cancelled) { callback(); return () => {}; }
      this.#listeners.add(callback);
      return () => { this.#listeners.delete(callback); };
    };
    this.token = { get cancelled() { return isCancelled(); }, subscribe };
  }

  cancel(): void {
    if (this.#cancelled) return;
    this.#cancelled = true;
    const callbacks = [...this.#listeners];
    this.#listeners.clear();
    let failure: unknown, failed = false;
    for (const callback of callbacks) {
      try { callback(); } catch (error) { if (!failed) failure = error; failed = true; }
    }
    if (failed) throw failure;
  }
}
