/**
 * Browser page-visibility audio lifecycle helper (ported from Phaser BaseSoundManager pattern).
 * Separates system-paused handles from user-paused handles so returning to a tab never resumes
 * sounds that the user explicitly paused.
 */
export interface PageAudioTarget {
  /** Return currently active Playing handles to suspend when the tab hides. */
  activeHandles?(): Iterable<{ state(): string; pause(): unknown; resume(): unknown }>;
  /** Optional AudioContext to suspend/resume on page visibility changes. */
  context?: AudioContext;
}

export interface PageLifecycleOptions {
  pauseOnHide?: boolean;
  target?: Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>;
}

export function attachPageLifecycle(audio: PageAudioTarget, options: PageLifecycleOptions = {}): () => void {
  const doc = options.target ?? (typeof document !== 'undefined' ? document : undefined);
  if (!doc || options.pauseOnHide === false) return () => {};
  const systemPaused = new Set<{ state(): string; pause(): unknown; resume(): unknown }>();
  let systemSuspendedContext = false;

  const onVisibility = () => {
    if (doc.visibilityState === 'hidden') {
      if (audio.activeHandles) {
        for (const handle of audio.activeHandles()) {
          if (handle.state() === 'Playing') {
            handle.pause();
            systemPaused.add(handle);
          }
        }
      }
      if (audio.context && audio.context.state === 'running') {
        systemSuspendedContext = true;
        void audio.context.suspend().catch(() => { /* Context may already be closed. */ });
      }
    } else if (doc.visibilityState === 'visible') {
      if (audio.context && (systemSuspendedContext || (audio.context.state as string) === 'interrupted')) {
        systemSuspendedContext = false;
        void audio.context.resume().catch(() => { /* Requires gesture if autoplay restricted. */ });
      }
      for (const handle of systemPaused) {
        if (handle.state() === 'Paused') handle.resume();
      }
      systemPaused.clear();
    }
  };

  doc.addEventListener('visibilitychange', onVisibility);
  return () => {
    doc.removeEventListener('visibilitychange', onVisibility);
    systemPaused.clear();
  };
}
