import { Component } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import { StartupSplash } from './overlays.js';
import { call } from './host.js';
import type { Snapshot } from './host.js';
import { loadStudioLocale, normalizeStudioLocale, studioTranslate } from './localization.js';

const initialLocale = loadStudioLocale();
document.documentElement.lang = initialLocale;
const t = studioTranslate(initialLocale);

class StudioErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      const t = studioTranslate(normalizeStudioLocale(document.documentElement.lang) ?? initialLocale);
      return (
        <main className="startup-error">
          <h1>Audivren Studio</h1>
          <p>{this.state.error.message || String(this.state.error)}</p>
          <p>{t('Studio 界面遇到错误。请重新加载。', 'Studio encountered a display error. Please reload.')}</p>
          <button className="btn primary" onClick={() => location.reload()}>
            {t('重新加载 Studio', 'Reload Studio')}
          </button>
        </main>
      );
    }
    return this.props.children;
  }
}

const root = createRoot(document.getElementById('root')!);
root.render(<StartupSplash message={t('正在连接本地 Studio 宿主…', 'Connecting to the local Studio host…')} t={t} />);

void call<Snapshot>('project_open')
  .then((initial) =>
    root.render(
      <StudioErrorBoundary>
        <App initial={initial} />
      </StudioErrorBoundary>,
    ),
  )
  .catch((error: unknown) =>
    root.render(
      <main className="startup-error">
        <h1>Audivren Studio</h1>
        <p>{error instanceof Error ? error.message : String(error)}</p>
        <p>{t('请通过 start-studio.command 或 pnpm dev:studio 启动本地编辑宿主。', 'Start the local Studio host with start-studio.command or pnpm dev:studio.')}</p>
        <button className="btn primary" onClick={() => location.reload()}>
          {t('重试', 'Retry')}
        </button>
      </main>,
    ),
  );
