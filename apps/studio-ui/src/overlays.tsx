import { AapiSettings } from './aapi-settings.js';
import type { AapiPreferences, AapiStatus } from './aapi.js';
import { useState } from 'react';
import type { Project } from './model.js';
import { studioLocales } from './localization.js';
import type { StudioLocale, Translate } from './localization.js';
import { NumberField, Select, TextField } from './components.js';
import {
  BrandLogo,
  IconBox,
  IconClose,
  IconFolder,
  IconGlobe,
  IconPlus,
  IconSettings,
  IconShieldCheck,
  IconWave,
} from './icons.js';
import brand from '../../../config/brand.json';

export function StartupSplash({ message, t }: { message: string; t: Translate }) {
  return (
    <main className="startup-hub">
      <div className="startup-card splash-only">
        <div className="startup-brand">
          <span className="brand-symbol large" aria-hidden="true">
            <BrandLogo size={38} />
          </span>
          <div>
            <strong>{brand.productName}</strong>
            <small>{t('音频中间件工作室', 'AUDIO MIDDLEWARE STUDIO')}</small>
          </div>
        </div>
        <div className="splash-bar">
          <div className="splash-bar-fill" />
        </div>
        <p className="muted">{message}</p>
      </div>
    </main>
  );
}

export function ProjectHub({
  project,
  native,
  busy,
  t,
  onContinue,
  onOpenSettings,
  onNewProject,
  onOpenFolder,
  onOpenStarter,
}: {
  project: Project;
  native: boolean;
  busy: boolean;
  t: Translate;
  onContinue: () => void;
  onOpenSettings: () => void;
  onNewProject: (name: string) => void;
  onOpenFolder: () => void;
  onOpenStarter: () => void;
}) {
  const [newName, setNewName] = useState(`Project_${new Date().toISOString().slice(0, 10)}`);
  const objCount =
    project.assets.length + project.sounds.length + project.events.length + project.params.length + project.banks.length;

  return (
    <div className="modal-backdrop hub-backdrop">
      <section className="startup-card" role="dialog" aria-label={t('Audivren Studio 工程中心', 'Audivren Studio Project Hub')}>
        <div className="startup-header">
          <div className="startup-brand">
            <span className="brand-symbol large" aria-hidden="true">
              <BrandLogo size={38} />
            </span>
            <div>
              <strong>{brand.productName}</strong>
              <small>{t('音频中间件工作室', 'AUDIO MIDDLEWARE STUDIO')}</small>
            </div>
          </div>
          <button className="btn compact" onClick={onOpenSettings}>
            <IconSettings size={14} /> {t('设置', 'Settings')}
          </button>
        </div>

        <div className="hub-grid">
          <div className="hub-tile primary-tile">
            <small>{t('当前活动工程', 'ACTIVE WORKSPACE')}</small>
            <h2>{String(project.name ?? t('未命名', 'Untitled'))}.audproj</h2>
            <p className="muted">
              {project.assets.length} {t('音频源', 'Assets')} · {project.events.length} {t('事件', 'Events')} ·{' '}
              {project.banks.length} {t('音频包', 'Banks')} · {objCount} {t('总对象', 'total')}
            </p>
            <div className="button-row" style={{ marginTop: 'auto' }}>
              <button className="btn primary" disabled={busy} onClick={onContinue}>
                {t('进入工作台', 'Enter Workbench')}
              </button>
              {native && (
                <button className="btn" disabled={busy} onClick={onOpenFolder}>
                  <IconFolder size={14} /> {t('打开本地工程…', 'Open Folder…')}
                </button>
              )}
            </div>
          </div>

          <div className="hub-tile">
            <small>{t('新建空白工程', 'NEW PROJECT')}</small>
            <TextField label={t('工程名称', 'Project name')} value={newName} onChange={setNewName} />
            <button
              className="btn blue"
              disabled={busy || !newName.trim()}
              onClick={() => onNewProject(newName.trim())}
            >
              <IconPlus size={14} /> {t('创建并打开', 'Create & Open')}
            </button>
          </div>

          <div className="hub-tile">
            <small>{t('官方案例模板', 'STARTER TEMPLATE')}</small>
            <h3>Station_01 (CC0)</h3>
            <p className="muted">
              {t(
                '内置 5 条 CC0 无损音频、Random/Switch 容器、RTPC 曲线与空间事件，开箱即可试听与构建。',
                'Includes 5 CC0 lossless WAVs, Random/Switch containers, RTPC curves, and spatial events ready to build.',
              )}
            </p>
            <button className="btn" disabled={busy} onClick={onOpenStarter}>
              <IconWave size={14} /> {t('载入 CC0 示例工程', 'Load CC0 Starter')}
            </button>
          </div>
        </div>

        <footer className="startup-footer">
          <span>{t('纯静态 200-only 构建 · 试听与导出共享同一 Runtime', 'Pure static 200-only output · Shared Web Audio Runtime')}</span>
          <span>{t('可直接向主窗口拖入 WAV / FLAC 无损音频', 'Drop WAV / FLAC files directly onto the Studio window')}</span>
        </footer>
      </section>
    </div>
  );
}

export function SettingsModal({
  project,
  language,
  onLanguageChange,
  codec,
  onCodecChange,
  bitrate,
  onBitrateChange,
  showExplorerB,
  onToggleExplorerB,
  showInspector,
  onToggleInspector,
  onResetLayout,
  native,
  busy,
  t,
  onEditProject,
  aapi,
  aapiPreferences,
  onAapiPreferenceChange,
  onOpenHub,
  onNewProject,
  onOpenFolder,
  onOpenStarter,
  onValidate,
  onClose,
}: {
  project: Project;
  language: StudioLocale;
  onLanguageChange: (locale: StudioLocale) => void;
  codec: string;
  onCodecChange: (c: string) => void;
  bitrate: string;
  onBitrateChange: (b: string) => void;
  showExplorerB: boolean;
  onToggleExplorerB: () => void;
  showInspector: boolean;
  onToggleInspector: () => void;
  onResetLayout: () => void;
  native: boolean;
  busy: boolean;
  t: Translate;
  aapi: AapiStatus | undefined;
  aapiPreferences: AapiPreferences;
  onAapiPreferenceChange: (preferences: AapiPreferences) => void;
  onEditProject: (label: string, fn: (p: Project) => void) => void;
  onOpenHub: () => void;
  onNewProject: () => void;
  onOpenFolder: () => void;
  onOpenStarter: () => void;
  onValidate: () => void;
  onClose: () => void;
}) {
  const [section, setSection] = useState<'general' | 'project' | 'licenses' | 'workspace' | 'aapi'>('general');

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section className="settings-modal" role="dialog" aria-modal="true" aria-label={t('工程与偏好设置', 'Project & Studio Settings')}>
        <header className="modal-header">
          <div className="panel-heading-left">
            <IconSettings size={16} />
            <strong>{t('工程与偏好设置', 'Project & Studio Settings')}</strong>
          </div>
          <button className="btn icon-only compact" aria-label={t('关闭设置', 'Close settings')} onClick={onClose}>
            <IconClose size={14} />
          </button>
        </header>

        <div className="modal-body">
          <nav className="modal-sidebar">
            {(
              [
                ['general', t('界面与语言', 'Interface & Language')],
                ['project', t('工程与构建', 'Project & Build')],
                ['licenses', t('素材许可审核', 'Licenses & Rights')],
                ['workspace', t('工程与模板', 'Workspace & Templates')],
                ['aapi', t('自动化与 AAPI', 'Automation & AAPI')],
              ] as const
            ).filter(([key]) => key !== 'aapi' || aapi).map(([key, label]) => (
              <button
                key={key}
                className={section === key ? 'active' : ''}
                onClick={() => setSection(key)}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="modal-content">
            {section === 'aapi' && aapi && <AapiSettings key={aapi.sessionId} project={project} status={aapi}
              preferences={aapiPreferences} onPreferenceChange={onAapiPreferenceChange} t={t} />}
            {section === 'general' && (
              <>
                <h3>{t('语言与显示', 'Language & Display')}</h3>
                <section className="section">
                  <div className="setting-row">
                    <div>
                      <label htmlFor="studio-language"><strong>{t('界面语言', 'Interface Language')}</strong></label>
                    </div>
                    <div className="studio-language-picker">
                      <IconGlobe size={15} aria-hidden="true" />
                      <select
                        id="studio-language"
                        value={language}
                        onChange={(event) => {
                          const locale = studioLocales.find(({ code }) => code === event.currentTarget.value);
                          if (locale) onLanguageChange(locale.code);
                        }}
                      >
                        {studioLocales.map(({ code, name }) => <option key={code} value={code} lang={code}>{name}</option>)}
                      </select>
                    </div>
                  </div>
                </section>

                <h3>{t('字体与署名', 'Fonts & Credits')}</h3>
                <section className="section">
                  <p>{t('Studio 使用由小米提供的 MiSans、MiSans TC 和 MiSans Latin 字体。', 'Studio uses the MiSans, MiSans TC, and MiSans Latin typefaces provided by Xiaomi.')}</p>
                  <p className="muted">© Beijing Xiaomi Mobile Software Co., Ltd.</p>
                  <a className="studio-license-download" href="./fonts/MiSans-License.pdf" download>
                    {t('下载 MiSans 字体许可协议（PDF）', 'Download the MiSans font license (PDF)')}
                  </a>
                </section>

                <h3>{t('工作区面板布局', 'Workspace Panel Layout')}</h3>
                <section className="section">
                  <label className="check">
                    <input type="checkbox" checked={showExplorerB} onChange={onToggleExplorerB} />
                    {t('显示双项目资源管理器 (A + B)', 'Show Dual Project Explorers (A + B)')}
                  </label>
                  <label className="check">
                    <input type="checkbox" checked={showInspector} onChange={onToggleInspector} />
                    {t('显示右侧属性检查器 (Inspector)', 'Show Right Inspector Panel')}
                  </label>
                  <div className="button-row">
                    <button className="btn compact" onClick={onResetLayout}>
                      {t('恢复默认面板尺寸', 'Reset Default Panel Sizes')}
                    </button>
                  </div>
                  <p className="muted">
                    {t('提示：拖动任意面板之间的分隔条可自由调整宽度和高度，双击分隔条恢复默认。', 'Tip: Drag any splitter between panels to resize, or double-click a splitter to reset.')}
                  </p>
                </section>
              </>
            )}

            {section === 'project' && (
              <>
                <h3>{t('工程基础属性', 'Project Properties')}</h3>
                <section className="section">
                  <TextField
                    label={t('工程名称', 'Project Name')}
                    value={String(project.name ?? t('未命名', 'Untitled'))}
                    onChange={(v) =>
                      onEditProject('Rename project', (p) => {
                        p.name = v;
                      })
                    }
                  />
                  <div className="two-columns">
                    <Select
                      label={t('目标采样率 (Hz)', 'Target Sample Rate (Hz)')}
                      value={String(project.settings.sampleRateHz)}
                      onChange={(v) =>
                        onEditProject('Project sample rate', (p) => {
                          p.settings.sampleRateHz = Number(v) as 44100 | 48000 | 96000;
                        })
                      }
                    >
                      <option value="44100">44100 Hz</option>
                      <option value="48000">{t('48000 Hz（Web 默认）', '48000 Hz (Web default)')}</option>
                      <option value="96000">96000 Hz</option>
                    </Select>
                    <NumberField
                      label={t('最大容器嵌套深度', 'Max Container Depth')}
                      value={project.settings.maxContainerDepth}
                      min={1}
                      max={16}
                      onChange={(v) =>
                        onEditProject('Max container depth', (p) => {
                          p.settings.maxContainerDepth = Math.max(1, Math.min(16, Math.round(v)));
                        })
                      }
                    />
                  </div>
                </section>

                <h3>{t('默认音频包编码策略', 'Default SoundBank Encoding')}</h3>
                <section className="section">
                  <div className="two-columns">
                    <Select label={t('目标编码格式', 'Target Codec')} value={codec} onChange={onCodecChange}>
                      <option value="opus">{t('Opus（Ogg · 推荐用于发布）', 'Opus (Ogg · recommended for release)')}</option>
                      <option value="pcm">{t('PCM WAV（无损 A/B 对比）', 'PCM WAV (lossless A/B comparison)')}</option>
                    </Select>
                    <Select label={t('目标码率 (VBR)', 'Target Bitrate (VBR)')} value={bitrate} onChange={onBitrateChange}>
                      <option value="192">192 kbps</option>
                      <option value="256">256 kbps</option>
                      <option value="320">320 kbps</option>
                    </Select>
                  </div>
                  <p className="muted">
                    {t(
                      '开启短 Loop 的素材会自动强制保留为 PCM WAV，以确保采样级无缝回绕。',
                      'Assets with short Loop regions automatically compile as PCM WAV for sample-accurate wraparound.',
                    )}
                  </p>
                </section>
              </>
            )}

            {section === 'licenses' && (
              <>
                <h3>{t('素材分发许可台账', 'Asset Distribution Licenses')}</h3>
                <p className="muted">
                  {t(
                    'Compiler 仅允许构建已确认可分发（redistributable）的素材；未审核或禁止分发的素材将在构建时被明确阻断。',
                    'The Compiler only builds redistributable assets; unreviewed or prohibited assets are rejected at build time.',
                  )}
                </p>
                {(project.licenses ?? []).length === 0 ? (
                  <p className="muted">{t('当前工程暂无许可记录。', 'No license entries in this project yet.')}</p>
                ) : (
                  (project.licenses ?? []).map((lic, idx) => (
                    <section className="section" key={lic.id}>
                      <div className="section-title">
                        <strong>{lic.name}</strong>
                        <span className="mono muted">{lic.id}</span>
                      </div>
                      <div className="two-columns">
                        <Select
                          label={t('分发权利', 'Rights')}
                          value={lic.rights}
                          onChange={(v) =>
                            onEditProject('Update license rights', (p) => {
                              if (p.licenses?.[idx]) {
                                p.licenses[idx]!.rights = v as 'unreviewed' | 'redistributable' | 'prohibited';
                              }
                            })
                          }
                        >
                          <option value="unreviewed">{t('未审核 (Unreviewed)', 'Unreviewed')}</option>
                          <option value="redistributable">{t('可分发 (Redistributable)', 'Redistributable')}</option>
                          <option value="prohibited">{t('禁止分发 (Prohibited)', 'Prohibited')}</option>
                        </Select>
                        <TextField
                          label={t('署名来源', 'Attribution Source')}
                          value={lic.source || ''}
                          onChange={(v) =>
                            onEditProject('Update license source', (p) => {
                              if (p.licenses?.[idx]) p.licenses[idx]!.source = v;
                            })
                          }
                        />
                      </div>
                    </section>
                  ))
                )}
              </>
            )}

            {section === 'workspace' && (
              <>
                <h3>{t('工程切换与管理', 'Project Switching & Actions')}</h3>
                <section className="section">
                  <div className="button-row">
                    <button
                      className="btn"
                      disabled={busy}
                      onClick={() => {
                        onClose();
                        onOpenHub();
                      }}
                    >
                      <IconBox size={14} /> {t('打开启动工程中心', 'Open Project Hub')}
                    </button>
                    <button
                      className="btn"
                      disabled={busy}
                      onClick={() => {
                        onClose();
                        onNewProject();
                      }}
                    >
                      <IconPlus size={14} /> {t('新建空白工程', 'New Empty Project')}
                    </button>
                    {native && (
                      <button
                        className="btn"
                        disabled={busy}
                        onClick={() => {
                          onClose();
                          onOpenFolder();
                        }}
                      >
                        <IconFolder size={14} /> {t('打开本地工程文件夹…', 'Open Project Folder…')}
                      </button>
                    )}
                  </div>
                </section>

                <h3>{t('内置演示模板与校验', 'Starter Template & Validation')}</h3>
                <section className="section">
                  <div className="button-row">
                    <button
                      className="btn blue"
                      disabled={busy}
                      onClick={() => {
                        onClose();
                        onOpenStarter();
                      }}
                    >
                      <IconWave size={14} /> {t('载入 CC0 演示工程 (Station_01)', 'Load CC0 Starter (Station_01)')}
                    </button>
                    <button
                      className="btn"
                      disabled={busy}
                      onClick={() => {
                        onClose();
                        onValidate();
                      }}
                    >
                      <IconShieldCheck size={14} /> {t('运行完整 Schema 校验', 'Run Full Schema Validation')}
                    </button>
                  </div>
                </section>
              </>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
