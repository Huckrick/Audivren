import { useState } from 'react';
import type { AapiStatus } from './aapi.js';
import { aapiControl } from './host.js';
import type { Translate } from './localization.js';
import type { Project } from './model.js';

export function AapiSettings({ project, status, onChange, t }: {
  project: Project;
  status: AapiStatus;
  onChange: (status: AapiStatus) => void;
  t: Translate;
}) {
  const [label, setLabel] = useState('SoundBot');
  const [write, setWrite] = useState(false);
  const [secret, setSecret] = useState<{ id: string; token: string }>();
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const run = async (action: () => Promise<void>) => {
    setPending(true);
    setError('');
    try { await action(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setPending(false); }
  };
  const toggle = () => run(async () => {
    setSecret(undefined);
    onChange(await aapiControl<AapiStatus>({ command: status.enabled ? 'stop' : 'start', project_id: project.projectId }));
  });
  const issue = () => run(async () => {
    setSecret(await aapiControl<{ id: string; token: string }>({ command: 'issue', label, write }));
    onChange(await aapiControl<AapiStatus>({ command: 'status' }));
  });
  const revoke = (id: string) => run(async () => {
    if (secret?.id === id) setSecret(undefined);
    onChange(await aapiControl<AapiStatus>({ command: 'revoke', grant_id: id }));
  });

  return (
    <>
      <h3>{t('自动化与 AAPI', 'Automation & AAPI')}</h3>
      <section className="section">
        <p>{t('允许本机工具连接当前工程。切换工程或退出 Studio 时授权失效。', 'Allow local tools to connect to this project. Grants expire when the project changes or Studio exits.')}</p>
        <div className="setting-row">
          <strong>{String(project.name ?? "")}</strong>
          <button className="btn" disabled={pending} onClick={() => void toggle()}>
            {status.enabled ? t('关闭 AAPI', 'Disable AAPI') : t('启用 AAPI', 'Enable AAPI')}
          </button>
        </div>
        {status.enabled && (
          <>
            <label>{t('连接地址', 'Connection URL')}
              <input readOnly value={status.endpoint ?? ''} onFocus={(event) => event.currentTarget.select()} />
            </label>
            <div className="setting-row">
              <label>{t('工具名称', 'Tool name')} <input maxLength={64} value={label} onChange={(event) => setLabel(event.target.value)} /></label>
              <label><input type="checkbox" checked={write} onChange={(event) => setWrite(event.target.checked)} /> {t('允许修改和构建', 'Allow edits and builds')}</label>
              <button className="btn" disabled={pending || !label.trim()} onClick={() => void issue()}>{t('签发访问令牌', 'Issue access token')}</button>
            </div>
            {secret && <label>{t('访问令牌', 'Access token')}
              <input readOnly value={secret.token} onFocus={(event) => event.currentTarget.select()} />
            </label>}
            {status.grants?.map((grant) => (
              <div key={grant.id} className="setting-row">
                <span>{grant.label} · {grant.write ? t('读写', 'Read and write') : t('只读', 'Read only')}</span>
                <button className="btn" disabled={pending} onClick={() => void revoke(grant.id)}>{t('撤销授权', 'Revoke grant')}</button>
              </div>
            ))}
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </section>
    </>
  );
}
