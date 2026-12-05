import { useEffect, useState } from 'react';
import { aapiPorts, type AapiPreferences, type AapiStatus } from './aapi.js';
import { aapiControl } from './host.js';
import type { Translate } from './localization.js';
import type { Project } from './model.js';

export function AapiSettings({ project, status, preferences, onPreferenceChange, t }: {
  project: Project;
  status: AapiStatus;
  preferences: AapiPreferences;
  onPreferenceChange: (preferences: AapiPreferences) => void;
  t: Translate;
}) {
  const [label, setLabel] = useState('');
  const [write, setWrite] = useState(false);
  const [secret, setSecret] = useState<{ id: string; token: string }>();
  const [code, setCode] = useState<string>();
  const [grants, setGrants] = useState(status.grants);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const run = async (action: () => Promise<void>) => {
    setPending(true);
    setError('');
    try { await action(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setPending(false); }
  };
  const update = (preferences: AapiPreferences) => run(async () => {
    setSecret(undefined);
    setCode(undefined);
    onPreferenceChange(preferences);
  });
  const refresh = async () => {
    const latest = await aapiControl<AapiStatus>({ command: 'status' });
    if (latest.sessionId === status.sessionId) setGrants(latest.grants);
  };
  const issue = () => run(async () => {
    setSecret(await aapiControl<{ id: string; token: string }>({ command: 'issue', label, write }));
    await refresh();
  });
  const pair = () => run(async () => {
    const result = await aapiControl<{ code: string }>({ command: 'pairing', write });
    setCode(result.code);
  });
  const revoke = (id: string) => run(async () => {
    if (secret?.id === id) setSecret(undefined);
    const latest = await aapiControl<AapiStatus>({ command: 'revoke', grant_id: id });
    setGrants(latest.grants);
  });
  useEffect(() => {
    if (!status.sessionId || pending) return;
    let active = true;
    const timer = setInterval(() => {
      void aapiControl<AapiStatus>({ command: 'status' }).then((latest) => {
        if (!active || latest.sessionId !== status.sessionId) return;
        setGrants(latest.grants);
        if (!latest.pairingActive) setCode(undefined);
      }).catch(() => {});
    }, 1000);
    return () => { active = false; clearInterval(timer); };
  }, [status.sessionId, pending]);

  return (
    <>
      <h3>{t('自动化与 AAPI', 'Automation & AAPI')}</h3>
      <section className="section">
        <p>{t('允许本机工具连接当前工程。切换工程或退出 Studio 时授权失效。', 'Allow local tools to connect to this project. Grants expire when the project changes or Studio exits.')}</p>
        <div className="setting-row">
          <strong>{String(project.name ?? "")}</strong>
          <button className="btn" disabled={pending} onClick={() => void update({ ...preferences, enabled: !preferences.enabled })}>
            {preferences.enabled ? t('关闭 AAPI', 'Disable AAPI') : t('启用 AAPI', 'Enable AAPI')}
          </button>
        </div>
        <label className="setting-row">{t('首选端口', 'Preferred port')}
          <select value={preferences.port ?? ''} onChange={(event) => {
            const port = aapiPorts.find((value) => value === Number(event.target.value)) ?? null;
            void update({ ...preferences, port });
          }}>
            <option value="">{t('自动选择端口', 'Select a port automatically')}</option>
            {aapiPorts.map((port) => <option key={port} value={port}>{port}</option>)}
          </select>
        </label>
        {status.enabled && (
          <>
            <label>{t('连接地址', 'Connection URL')}
              <input readOnly value={status.endpoint ?? ''} onFocus={(event) => event.currentTarget.select()} />
            </label>
            <div className="setting-row">
              <label><input type="checkbox" checked={write} onChange={(event) => setWrite(event.target.checked)} /> {t('允许修改和构建', 'Allow edits and builds')}</label>
              <button className="btn" disabled={pending} onClick={() => void pair()}>{t('生成 SoundBot 配对码', 'Generate SoundBot pairing code')}</button>
            </div>
            {code && <label>{t('SoundBot 配对码（两分钟内可用一次）', 'SoundBot pairing code (one use within two minutes)')}
              <input readOnly value={code} onFocus={(event) => event.currentTarget.select()} />
            </label>}
            <div className="setting-row">
              <label>{t('工具名称', 'Tool name')} <input maxLength={64} value={label} onChange={(event) => setLabel(event.target.value)} /></label>
              <button className="btn" disabled={pending || !label.trim()} onClick={() => void issue()}>{t('签发访问令牌', 'Issue access token')}</button>
            </div>
            {secret && <label>{t('访问令牌', 'Access token')}
              <input readOnly value={secret.token} onFocus={(event) => event.currentTarget.select()} />
            </label>}
            {grants?.map((grant) => (
              <div key={grant.id} className="setting-row">
                <span>{grant.label} · {grant.write ? t('读写', 'Read and write') : t('只读', 'Read only')}</span>
                <button className="btn" disabled={pending} onClick={() => void revoke(grant.id)}>{t('撤销授权', 'Revoke grant')}</button>
              </div>
            ))}
          </>
        )}
        {(error || status.error) && <p role="alert">{error || status.error}</p>}
      </section>
    </>
  );
}
