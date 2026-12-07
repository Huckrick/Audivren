import { useMemo, useState } from 'react';
import { nameOf, resolveBankClosure } from './model.js';
import type { Event, Kind, Project, Sound } from './model.js';
import type { Audition } from './player.js';
import type { TelemetryMetricsMessage } from '@audivren/host-web';
import { RuntimeCoordinateChart } from './components.js';
import { GameObjectView } from './game-object-view.js';
import { soundTypeLabel } from './terminology.js';
import type { RuntimeSample, Translate } from './components.js';
import {
  IconActivity,
  IconArrowUpRight,
  IconBolt,
  IconCube,
  IconLayers,
  IconMixer,
  IconPause,
  IconPlay,
  IconSliders,
  IconStop,
  IconTrash,
  IconWave,
} from './icons.js';

export type CaptureCategory = 'event' | 'voice' | 'rtpc' | 'state' | 'media' | 'error';

export interface CaptureEntry {
  id: number;
  timeSec: number;
  wallTime: string;
  category: CaptureCategory;
  title: string;
  detail: string;
}

const formatSize = (bytes: number) =>
  bytes >= 1048576 ? `${(bytes / 1048576).toFixed(2)} MiB` : `${(bytes / 1024).toFixed(1)} KiB`;

interface GraphNodeSelection {
  kind: Kind;
  uuid: string;
  title: string;
  subtitle: string;
  meta: [string, string][];
}

export function ProfilerWorkspace({
  project,
  player,
  targetEvent,
  audioReady,
  busy,
  isPlaying,
  handleState,
  history,
  captureLog,
  capturePaused,
  onToggleCapturePaused,
  onClearCaptureLog,
  liveSyncs,
  onApplySync,
  onPrepare,
  onPlay,
  onStop,
  onJumpToWorkbench,
  remoteMetrics,
  previewUrl,
  t,
}: {
  project: Project;
  player: Audition;
  targetEvent: Event | undefined;
  audioReady: boolean;
  busy?: boolean;
  isPlaying: boolean;
  handleState: string;
  history: RuntimeSample[];
  captureLog: CaptureEntry[];
  capturePaused: boolean;
  onToggleCapturePaused: () => void;
  onClearCaptureLog: () => void;
  liveSyncs: Record<string, string | number>;
  onApplySync: (paramUuid: string, value: string | number) => void;
  onPrepare: () => void;
  onPlay: () => void;
  onStop: () => void;
  onJumpToWorkbench: (kind: Kind, uuid: string) => void;
  remoteMetrics?: TelemetryMetricsMessage | null;
  previewUrl?: string;
  t: Translate;
}) {
  const [centerTab, setCenterTab] = useState<'graph' | 'objects3d' | 'log' | 'syncs' | 'audit'>('graph');
  const [channels, setChannels] = useState<Record<CaptureCategory, boolean>>({
    event: true,
    voice: true,
    rtpc: true,
    state: true,
    media: true,
    error: true,
  });
  const [selectedNode, setSelectedNode] = useState<GraphNodeSelection | null>(null);
  const [cursorIndex, setCursorIndex] = useState<number | null>(null);

  const stats = player.runtime?.inspect();
  const sampleRate = player.context?.sampleRate ?? project.settings.sampleRateHz;
  const ctxState = player.context?.state ?? 'idle';
  const activeEvent =
    project.events.find((e) => e.uniqueName === player.preparedEvent) ?? targetEvent ?? project.events[0];

  // Resolve real reachable Event -> Sound -> Nested Children -> Bus -> Master voice signal chain (skips unwired nodes!)
  const graphData = useMemo(() => {
    if (!activeEvent) return null;
    const soundMap = new Map(project.sounds.map((s) => [s.uuid, s]));
    const busMap = new Map(project.buses.map((b) => [b.uuid, b]));

    const reachable = new Set<number>();
    const queue: number[] = [];
    activeEvent.actions.forEach((a, idx) => {
      if (a.op !== 'delay' && !a.unwired && !a.after) {
        reachable.add(idx);
        queue.push(idx);
      }
    });
    for (let q = 0; q < queue.length; q++) {
      const cur = queue[q]!;
      activeEvent.actions.forEach((a, idx) => {
        if (!reachable.has(idx) && a.op !== 'delay' && a.after?.index === cur) {
          reachable.add(idx);
          queue.push(idx);
        }
      });
    }

    const playSounds: Sound[] = [];
    const seenRoot = new Set<string>();
    activeEvent.actions.forEach((a, idx) => {
      if (!reachable.has(idx) || a.op !== 'play') return;
      const s = soundMap.get(a.soundId);
      if (s && !seenRoot.has(s.uuid)) {
        seenRoot.add(s.uuid);
        playSounds.push(s);
      }
    });

    const leafSounds: { sound: Sound; parent?: Sound; label?: string }[] = [];
    const seenLeaf = new Set<string>();
    const collectLeaves = (node: Sound, parent?: Sound, label?: string, path = new Set<string>()) => {
      if (path.has(node.uuid)) return;
      const nextPath = new Set(path);
      nextPath.add(node.uuid);
      if (node.type === 'single') {
        const key = `${node.uuid}:${label ?? ''}`;
        if (seenLeaf.has(key)) return;
        seenLeaf.add(key);
        leafSounds.push({ sound: node, ...(parent ? { parent } : {}), ...(label ? { label } : {}) });
      } else if (node.type === 'switch') {
        for (const br of node.branches) {
          const child = soundMap.get(br.soundId);
          if (child) collectLeaves(child, parent ?? node, label ?? br.value, nextPath);
        }
      } else {
        for (const cid of node.children) {
          const child = soundMap.get(cid);
          if (child) collectLeaves(child, parent ?? node, label, nextPath);
        }
      }
    };
    for (const root of playSounds) collectLeaves(root);

    const busIds = new Set<string>();
    for (const leaf of leafSounds) {
      busIds.add(leaf.sound.busId ?? leaf.parent?.busId ?? activeEvent.busId);
    }
    if (!busIds.size) busIds.add(activeEvent.busId);
    const buses = [...busIds]
      .map((bid) => busMap.get(bid))
      .filter((b): b is Project['buses'][number] => Boolean(b));
    const master = project.buses.find((b) => !b.parentId) ?? project.buses[0];

    return { event: activeEvent, playSounds, leafSounds, buses, master };
  }, [activeEvent, project.sounds, project.buses]);

  const filteredLog = useMemo(
    () => captureLog.filter((entry) => channels[entry.category]),
    [captureLog, channels],
  );

  const inspectedSample =
    cursorIndex !== null && history[cursorIndex] ? history[cursorIndex] : history[history.length - 1];

  const enabledChannelsCount = Object.values(channels).filter(Boolean).length;
  const meters = player.sampleMeters();
  const outputPeakDb = Math.max(meters.leftDb, meters.rightDb);
  const baseLatencyMs =
    player.context && 'baseLatency' in player.context && typeof player.context.baseLatency === 'number'
      ? (player.context.baseLatency * 1000).toFixed(1)
      : '—';
  const remoteConnected = Boolean(remoteMetrics && Date.now() - remoteMetrics.tsMs < 4000);

  // WP07 Project Resource & Budget Audit Ledger
  const projectAudit = useMemo(() => {
    const bankRows = project.banks.map((b) => {
      const closure = resolveBankClosure(project, b);
      const ratio = closure.estimatedPcmBytes / Math.max(1, b.budgetBytes);
      return { bank: b, closure, ratio };
    });
    const reachableAssets = new Set<string>();
    for (const row of bankRows) {
      for (const a of row.closure.assets) reachableAssets.add(a.uuid);
    }
    const unusedAssets = project.assets.filter((a) => !reachableAssets.has(a.uuid));
    const unwiredNodes = project.events.reduce(
      (sum, ev) => sum + ev.actions.filter((a) => a.op !== 'delay' && Boolean(a.unwired)).length,
      0,
    );
    const licenseMap = new Map((project.licenses ?? []).map((l) => [l.id, l]));
    const unreviewedAssets = project.assets.filter(
      (a) => (licenseMap.get(a.licenseRef)?.rights ?? 'unreviewed') !== 'redistributable',
    );
    return { bankRows, unusedAssets, unwiredNodes, unreviewedAssets };
  }, [project]);

  return (
    <div className="profiler-shell">
      <div className="profiler-main">
        {/* LEFT COLUMN: Capture Source & Session */}
        <aside className="panel profiler-left">
          <div className="panel-heading">
            <div className="panel-heading-left">
              <IconActivity size={14} />
              <span>{t('采集来源', 'Capture Source')}</span>
            </div>
            <span className={`live-badge ${player.runtime ? 'on' : ''}`}>
              {player.runtime ? t('实时', 'LIVE') : t('空闲', 'IDLE')}
            </span>
          </div>

          <div className="profiler-scroll">
            <div className="prof-card">
              <div className="prof-card-label">{t('已连接运行时', 'Connected Runtime')}</div>
              <div className="prof-runtime-pill">
                <span className={`status-dot ${player.runtime ? '' : 'idle'}`} />
                <strong>{t('本地 Web Audio 运行时', 'Local Web Audio Runtime')}</strong>
              </div>
              <div className="prof-kv-grid">
                <div>
                  <span>{t('音频时钟', 'Audio Clock')}</span>
                  <strong className="mono">{sampleRate.toLocaleString()} Hz</strong>
                </div>
                <div>
                  <span>{t('上下文状态', 'Context')}</span>
                  <strong className="mono">{ctxState}</strong>
                </div>
                <div>
                  <span>{t('运行时间', 'Time')}</span>
                  <strong className="mono">{(player.context?.currentTime ?? 0).toFixed(2)} s</strong>
                </div>
                <div>
                  <span>{t('构建标识', 'Build')}</span>
                  <strong className="mono">{player.buildId ? player.buildId.slice(0, 8) : '—'}</strong>
                </div>
              </div>
              <div className={`prof-sync-banner ${player.runtime ? 'synced' : ''}`}>
                {player.runtime
                  ? t("本地遥测已同步 · {name}", "Local telemetry synced · {name}", { name: player.preparedEvent })
                  : t('请先点击“准备试听”启动本地 Runtime 遥测', 'Prepare an event to start live Runtime telemetry')}
              </div>
            </div>

            <div className="prof-card">
              <div className="section-title">
                <span className="prof-card-label">{t('快捷试听控制', 'Quick Audition')}</span>
                <span className="chip" style={{ height: 19, fontSize: 9.5 }}>
                  {handleState}
                </span>
              </div>
              <div className="button-row">
                <button className="btn compact blue" disabled={!activeEvent || busy} onClick={onPrepare}>
                  {t('准备试听', 'Prepare')}
                </button>
                <button className="btn compact primary" disabled={!audioReady || busy} onClick={onPlay}>
                  <IconPlay size={12} /> {t('播放', 'Play')}
                </button>
                <button
                  className="btn compact"
                  disabled={!isPlaying && handleState !== 'Paused' && !player.handle}
                  onClick={onStop}
                >
                  <IconStop size={11} /> {t('停止', 'Stop')}
                </button>
              </div>
            </div>

            <div className="prof-card">
              <div className="section-title">
                <span className="prof-card-label">{t('采集会话', 'Capture Sessions')}</span>
                <span className="wwise-count">01</span>
              </div>
              <div className="prof-session-item active">
                <IconActivity size={13} />
                <div>
                  <strong>{t("实时 · Web Runtime", "Live · Web Runtime")}</strong>
                  <small>
                    {captureLog.length} {t('条实时记录', 'live events')} · {history.length} {t('采样点', 'samples')}
                  </small>
                </div>
              </div>
              <div className={`prof-session-item ${remoteConnected ? 'active' : ''}`}>
                <IconBolt size={13} />
                <div>
                  <strong>{t('跨页签游戏采集 (BroadcastChannel)', 'Live Web Game Capture')}</strong>
                  <small>
                    {remoteConnected && remoteMetrics
                      ? `${remoteMetrics.source} · ${remoteMetrics.physicalVoices} voices · ${formatSize(remoteMetrics.steadyPcm)}`
                      : t('监听 audivren-profiler-v1（打开导出站点即自动接入）', 'Listening on audivren-profiler-v1 (auto-connects to exported app)')}
                  </small>
                </div>
              </div>
            </div>
          </div>
        </aside>

        {/* CENTER COLUMN: Live Voice Graph / Capture Log / Live Syncs */}
        <section className="panel profiler-center">
          <div className="profiler-center-head">
            <div className="profiler-subtabs">
              <button className={centerTab === 'graph' ? 'active' : ''} onClick={() => setCenterTab('graph')}>
                <IconLayers size={13} /> {t('实时声部图', 'Live Voice Graph')}
              </button>
              <button className={centerTab === 'objects3d' ? 'active' : ''} onClick={() => setCenterTab('objects3d')}>
                <IconCube size={13} /> {t('游戏对象', 'Game Objects')}
              </button>
              <button className={centerTab === 'log' ? 'active' : ''} onClick={() => setCenterTab('log')}>
                <IconActivity size={13} /> {t('采集日志', 'Capture Log')}
                <span className="prof-tab-badge">{filteredLog.length}</span>
              </button>
              <button className={centerTab === 'syncs' ? 'active' : ''} onClick={() => setCenterTab('syncs')}>
                <IconSliders size={13} /> {t('游戏同步', 'Game Syncs')}
              </button>
              <button className={centerTab === 'audit' ? 'active' : ''} onClick={() => setCenterTab('audit')}>
                <IconWave size={13} /> {t('预算审计', 'Budget Audit')}
                {(projectAudit.unusedAssets.length > 0 || projectAudit.unwiredNodes > 0) && (
                  <span className="prof-tab-badge">{projectAudit.unusedAssets.length + projectAudit.unwiredNodes}</span>
                )}
              </button>
            </div>

            <div className="button-row">
              <span className="chip" style={{ height: 24, fontSize: 10.5 }}>
                {stats?.engine.physicalVoices ?? 0} {t('物理声部', 'Physical')} / {stats?.engine.logicalVoices ?? 0}{' '}
                {t('逻辑声部', 'Logical')}
              </span>
              <button
                className={`btn compact ${capturePaused ? 'blue' : 'danger'}`}
                onClick={onToggleCapturePaused}
              >
                {capturePaused ? <IconPlay size={11} /> : <IconPause size={11} />}
                {capturePaused ? t('恢复采集', 'Resume') : t('暂停数据流', 'Pause Stream')}
              </button>
              <button className="btn compact" onClick={onClearCaptureLog}>
                <IconTrash size={11} /> {t('清空', 'Clear')}
              </button>
            </div>
          </div>

          <div className={`profiler-center-body ${centerTab === 'objects3d' ? 'profiler-objects3d-body' : ''}`}>
            {centerTab === 'objects3d' && (
              <GameObjectView t={t} {...(previewUrl ? { previewUrl } : {})} />
            )}
            {centerTab === 'graph' && (
              <div className="voice-graph-stage">
                {graphData ? (
                  <>
                    <div className="voice-graph-meta">
                      <div>
                        <strong>{t('实时声部拓扑图', 'Live Voice Signal Graph')}</strong>
                        <small>
                          {t("事件 {name} · 工程路由及运行时活跃声部", "Event {name} · Real routing & live Runtime voice state", { name: graphData.event.uniqueName })}
                        </small>
                      </div>
                      <span className="muted">{t('点击节点可在右侧查看详情并跳转编辑', 'Click a node to inspect')}</span>
                    </div>

                    <div className="vg-columns">
                      {/* Column 1: Event */}
                      <div className="vg-col">
                        <span className="vg-col-label">{t("事件", "EVENT")}</span>
                        <button
                          type="button"
                          className={`vg-node ${isPlaying ? 'live' : ''} ${selectedNode?.uuid === graphData.event.uuid ? 'selected' : ''}`}
                          onClick={() =>
                            setSelectedNode({
                              kind: 'events',
                              uuid: graphData.event.uuid,
                              title: graphData.event.uniqueName,
                              subtitle: t('事件', 'Event'),
                              meta: [
                                [t('动作数', 'Actions'), String(graphData.event.actions.length)],
                                [t('最大实例', 'Max Instances'), String(graphData.event.maxInstances)],
                                [t('状态', 'State'), handleState],
                              ],
                            })
                          }
                        >
                          <div className="vg-node-top">
                            <IconBolt size={13} />
                            <span className={`vg-dot ${isPlaying ? 'on' : ''}`} />
                          </div>
                          <strong>{graphData.event.uniqueName}</strong>
                          <small>
                            {t('动作：{count}', 'Actions: {count}', { count: graphData.event.actions.length })} · {handleState}
                          </small>
                        </button>
                      </div>

                      <div className={`vg-connector ${isPlaying ? 'flowing' : ''}`} />

                      {/* Column 2: Root Containers / Sounds */}
                      <div className="vg-col">
                        <span className="vg-col-label">{t('层次容器', 'HIERARCHY')}</span>
                        {graphData.playSounds.map((s) => (
                          <button
                            type="button"
                            key={s.uuid}
                            className={`vg-node ${isPlaying ? 'live' : ''} ${selectedNode?.uuid === s.uuid ? 'selected' : ''}`}
                            onClick={() =>
                              setSelectedNode({
                                kind: 'sounds',
                                uuid: s.uuid,
                                title: nameOf(s),
                                subtitle: `${s.type.toUpperCase()} Sound`,
                                meta: [
                                  [t('增益', 'Gain'), `${s.gainDb} dB`],
                                  ['Pitch', `${s.pitchSemitones} st`],
                                  [t('最大声部数', 'Max Voices'), String(s.maxInstances ?? graphData.event.maxInstances)],
                                  [
                                    'Bus',
                                    project.buses.find((b) => b.uuid === (s.busId ?? graphData.event.busId))?.name ?? 'Master',
                                  ],
                                ],
                              })
                            }
                          >
                            <div className="vg-node-top">
                              <IconLayers size={13} />
                              <span className={`vg-dot ${isPlaying ? 'on' : ''}`} />
                            </div>
                            <strong>{nameOf(s)}</strong>
                            <small>
                              {soundTypeLabel(t, s.type)} · {s.gainDb} dB · {t('上限', 'Max')} {s.maxInstances ?? graphData.event.maxInstances}
                            </small>
                          </button>
                        ))}
                      </div>

                      <div className={`vg-connector ${isPlaying ? 'flowing' : ''}`} />

                      {/* Column 3: Leaf Voices */}
                      <div className="vg-col">
                        <span className="vg-col-label">{t('物理声源节点', 'VOICE SOURCES')}</span>
                        {graphData.leafSounds.map(({ sound: leaf, label }, i) => {
                          const asset =
                            leaf.type === 'single' ? project.assets.find((a) => a.uuid === leaf.assetId) : undefined;
                          return (
                            <button
                              type="button"
                              key={`${leaf.uuid}-${i}`}
                              className={`vg-node voice-leaf ${isPlaying ? 'live' : ''} ${selectedNode?.uuid === leaf.uuid ? 'selected' : ''}`}
                              onClick={() =>
                                setSelectedNode({
                                  kind: 'sounds',
                                  uuid: leaf.uuid,
                                  title: nameOf(leaf),
                                  subtitle: asset ? `${asset.playbackMode.toUpperCase()} Voice` : leaf.type,
                                  meta: [
                                    [t('增益', 'Gain'), `${leaf.gainDb} dB`],
                                    [t('源素材', 'Asset'), asset ? nameOf(asset) : '—'],
                                    [t('物理声部', 'Physical'), String(stats?.engine.physicalVoices ?? 0)],
                                    [t('最大声部数', 'Max Voices'), String(leaf.maxInstances ?? graphData.event.maxInstances)],
                                  ],
                                })
                              }
                            >
                              <div className="vg-node-top">
                                <IconWave size={13} />
                                {label && <span className="branch-pill">{label}</span>}
                                <span className={`vg-dot ${isPlaying ? 'on' : ''}`} />
                              </div>
                              <strong>{nameOf(leaf)}</strong>
                              <small>
                                {leaf.gainDb} dB · {asset ? asset.playbackMode : soundTypeLabel(t, leaf.type)}
                              </small>
                            </button>
                          );
                        })}
                      </div>

                      <div className={`vg-connector ${isPlaying ? 'flowing' : ''}`} />

                      {/* Column 4: Output Buses -> Master */}
                      <div className="vg-col">
                        <span className="vg-col-label">{t("混音总线", "MIXER BUS")}</span>
                        {graphData.buses.map((bus) => (
                          <button
                            type="button"
                            key={bus.uuid}
                            className={`vg-node ${isPlaying && !bus.mute ? 'live' : ''} ${selectedNode?.uuid === bus.uuid ? 'selected' : ''}`}
                            onClick={() =>
                              setSelectedNode({
                                kind: 'buses',
                                uuid: bus.uuid,
                                title: bus.name,
                                subtitle: 'Mixer Bus',
                                meta: [
                                  [t('增益', 'Gain'), `${bus.gainDb} dB`],
                                  [t('静音', 'Mute'), bus.mute ? t('已静音', 'MUTED') : t('当前生效', 'Active')],
                                  [t('父 Bus', 'Parent'), project.buses.find((b) => b.uuid === bus.parentId)?.name ?? 'OUTPUT'],
                                ],
                              })
                            }
                          >
                            <div className="vg-node-top">
                              <IconMixer size={13} />
                              <span className={`vg-dot ${isPlaying && !bus.mute ? 'on' : ''}`} />
                            </div>
                            <strong>{bus.name}</strong>
                            <small>{bus.mute ? 'MUTED' : `${bus.gainDb} dB`}</small>
                          </button>
                        ))}
                        {graphData.master && !graphData.buses.some((b) => b.uuid === graphData.master!.uuid) && (
                          <button
                            type="button"
                            className={`vg-node ${isPlaying && !graphData.master.mute ? 'live' : ''}`}
                            onClick={() =>
                              setSelectedNode({
                                kind: 'buses',
                                uuid: graphData.master!.uuid,
                                title: graphData.master!.name,
                                subtitle: t('主总线', 'Master bus'),
                                meta: [
                                  [t('增益', 'Gain'), `${graphData.master!.gainDb} dB`],
                                  [t('静音', 'Mute'), graphData.master!.mute ? t('已静音', 'MUTED') : t('当前生效', 'Active')],
                                ],
                              })
                            }
                          >
                            <div className="vg-node-top">
                              <IconMixer size={13} />
                              <span className={`vg-dot ${isPlaying ? 'on' : ''}`} />
                            </div>
                            <strong>{graphData.master.name}</strong>
                            <small>{t('主总线', 'Master bus')} · {graphData.master.gainDb} dB</small>
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="voice-graph-legend">
                      <span>
                        <i className="vg-dot on" /> {t('活跃物理声部链路', 'Active Physical Voice Path')}
                      </span>
                      <span>
                        <i className="vg-dot" /> {t('空闲/待触发链路', 'Idle / Ready Path')}
                      </span>
                    </div>
                  </>
                ) : (
                  <p className="muted" style={{ margin: 'auto' }}>
                    {t('当前工程尚无事件，请在工作台创建事件后进行性能分析。', 'No events in project yet.')}
                  </p>
                )}
              </div>
            )}

            {centerTab === 'log' && (
              <div className="capture-log-wrap">
                {filteredLog.length ? (
                  <table className="capture-table">
                    <thead>
                      <tr>
                        <th>{t('时间', 'Time')}</th>
                        <th>{t('通道', 'Channel')}</th>
                        <th>{t('事件/操作', 'Operation')}</th>
                        <th>{t('详情', 'Detail')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredLog
                        .slice()
                        .reverse()
                        .map((entry) => (
                          <tr key={entry.id}>
                            <td className="mono">{entry.wallTime}</td>
                            <td>
                              <span className={`cap-badge ${entry.category}`}>{entry.category.toUpperCase()}</span>
                            </td>
                            <td>
                              <strong>{entry.title}</strong>
                            </td>
                            <td className="muted">{entry.detail}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                ) : (
                  <p className="muted" style={{ padding: 20, textAlign: 'center' }}>
                    {t(
                      '暂无采集日志。点击“准备试听 / 播放”或调节 State / RTPC 将实时记录真实 Runtime 行为。',
                      'No captured operations yet. Prepare, Play, or tweak State/RTPC to record live runtime telemetry.',
                    )}
                  </p>
                )}
              </div>
            )}

            {centerTab === 'syncs' && (
              <div className="prof-syncs-grid">
                {project.params.length ? (
                  project.params.map((param) => (
                    <div className="prof-card" key={param.uuid}>
                      <div className="section-title">
                        <strong>{param.name}</strong>
                        <span className="chip" style={{ height: 19, fontSize: 9.5 }}>
                          {param.type.toUpperCase()} · {param.scope}
                        </span>
                      </div>
                      {param.type === 'rtpc' ? (
                        <>
                          <div className="rtpc-live">
                            <input
                              type="range"
                              min={param.range.min}
                              max={param.range.max}
                              step={(param.range.max - param.range.min) / 100}
                              value={Number(liveSyncs[param.uuid] ?? param.default)}
                              onChange={(e) => onApplySync(param.uuid, Number(e.target.value))}
                            />
                            <span className="mono">
                              {Number(liveSyncs[param.uuid] ?? param.default).toFixed(1)} {param.unit}
                            </span>
                          </div>
                          <div className="button-row">
                            {[0, 0.5, 1].map((ratio) => {
                              const val = +(param.range.min + (param.range.max - param.range.min) * ratio).toFixed(1);
                              return (
                                <button
                                  key={ratio}
                                  className="btn compact"
                                  onClick={() => onApplySync(param.uuid, val)}
                                >
                                  {Math.round(ratio * 100)}% ({val})
                                </button>
                              );
                            })}
                          </div>
                        </>
                      ) : (
                        <div className="button-row">
                          {param.values.map((val) => {
                            const active = (liveSyncs[param.uuid] ?? param.default) === val;
                            return (
                              <button
                                key={val}
                                className={`btn compact ${active ? 'blue' : ''}`}
                                onClick={() => onApplySync(param.uuid, val)}
                              >
                                {val}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ))
                ) : (
                  <p className="muted">{t('工程尚未定义 State / Switch / RTPC 参数。', 'No Game Sync parameters defined.')}</p>
                )}
              </div>
            )}

            {centerTab === 'audit' && (
              <div className="profiler-scroll" style={{ padding: 12 }}>
                <div className="metadata">
                  <div>{t('总素材', 'Assets')}<strong>{project.assets.length}</strong></div>
                  <div>{t('未引用素材', 'Unused Assets')}<strong>{projectAudit.unusedAssets.length}</strong></div>
                  <div>{t('未连线蓝图节点', 'Unwired Nodes')}<strong>{projectAudit.unwiredNodes}</strong></div>
                  <div>{t('待审核许可', 'Unreviewed Rights')}<strong>{projectAudit.unreviewedAssets.length}</strong></div>
                </div>
                {projectAudit.bankRows.map(({ bank, closure, ratio }) => (
                  <div className="prof-card" key={bank.uuid} style={{ marginTop: 10 }}>
                    <div className="section-title">
                      <strong>{t('音频包', 'Bank')} · {bank.name}</strong>
                      <span className={`chip ${ratio > 1 ? 'danger' : ratio > 0.8 ? 'warning' : 'success'}`}>
                        {formatSize(closure.estimatedPcmBytes)} / {formatSize(bank.budgetBytes)} ({(ratio * 100).toFixed(1)}%)
                      </span>
                    </div>
                    <div className="budget-bar">
                      <div
                        className={`budget-fill ${ratio > 1 ? 'over' : ratio > 0.8 ? 'warn' : ''}`}
                        style={{ width: `${Math.min(100, ratio * 100).toFixed(1)}%` }}
                      />
                    </div>
                    <small className="muted">
                      {t('事件：{count}', 'Events: {count}', { count: closure.events.length })} · {t('容器：{count}', 'Containers: {count}', { count: closure.sounds.length })} · {t('素材：{count}', 'Assets: {count}', { count: closure.assets.length })}
                    </small>
                  </div>
                ))}
                {projectAudit.unusedAssets.length > 0 && (
                  <div className="prof-card" style={{ marginTop: 10 }}>
                    <div className="prof-card-label">{t('未入包孤立素材（构建时自动裁剪）', 'Unreferenced Assets (Pruned at Build)')}</div>
                    <div className="button-row" style={{ flexWrap: 'wrap' }}>
                      {projectAudit.unusedAssets.map((a) => (
                        <button
                          key={a.uuid}
                          className="btn compact"
                          onClick={() => onJumpToWorkbench('assets', a.uuid)}
                        >
                          {nameOf(a)}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* RIGHT COLUMN: Capture Inspector */}
        <aside className="panel profiler-right">
          <div className="panel-heading">
            <div className="panel-heading-left">
              <IconSliders size={14} />
              <span>{t('采集检查器', 'Capture Inspector')}</span>
            </div>
            <span className="prof-rec-dot" />
          </div>

          <div className="profiler-scroll">
            <div className="prof-card">
              <div className="prof-card-label">{t('遥测通道过滤', 'Telemetry Channels')}</div>
              {(
                [
                  ['event', t('事件', 'Events')],
                  ['voice', t('声部', 'Voices')],
                  ['rtpc', 'RTPC'],
                  ['state', t('状态 / 切换', 'State / Switch')],
                  ['media', t('媒体', 'Media')],
                  ['error', t('错误', 'Errors')],
                ] as const
              ).map(([key, label]) => (
                <label className="prof-channel-row" key={key}>
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    checked={channels[key]}
                    onChange={(e) => setChannels((prev) => ({ ...prev, [key]: e.target.checked }))}
                  />
                </label>
              ))}
              <small className="muted" style={{ color: 'var(--green-600)' }}>
                {enabledChannelsCount} {t('个通道已启用 · 本地 Runtime 直采', 'channels active · direct local telemetry')}
              </small>
            </div>

            <div className="prof-card">
              <div className="prof-card-label">{t('WP06 真实可观测指标', 'WP06 Observed Telemetry')}</div>
              <div className="prof-kv-grid">
                <div>
                  <span>{t('物理声部', 'Physical')}</span>
                  <strong className="mono">{stats?.engine.physicalVoices ?? 0}</strong>
                </div>
                <div>
                  <span>{t('逻辑声部', 'Logical')}</span>
                  <strong className="mono">{stats?.engine.logicalVoices ?? 0}</strong>
                </div>
                <div>
                  <span>{t('常驻 PCM', 'Steady PCM')}</span>
                  <strong className="mono">{formatSize(stats?.resources.steadyPcm ?? 0)}</strong>
                </div>
                <div>
                  <span>{t('峰值管理 PCM', 'Peak Managed PCM')}</span>
                  <strong className="mono">{formatSize(stats?.resources.peakManagedPcm ?? 0)}</strong>
                </div>
                <div>
                  <span>{t('已加载 Bank', 'Loaded Banks')}</span>
                  <strong className="mono">
                    {stats?.banks.filter((b) => b.state === 'Ready').length ?? 0}
                  </strong>
                </div>
                <div>
                  <span>{t('引擎错误', 'Engine Errors')}</span>
                  <strong className="mono">{stats?.engine.errors.length ?? 0}</strong>
                </div>
              </div>
            </div>

            <div className="prof-card">
              <div className="prof-card-label">{t('WP07 实时输出与通道诊断', 'WP07 Output & Channel Diagnostics')}</div>
              <div className="prof-pending-row">
                <span>{t('立体声输出电平', 'Stereo Output RMS')}</span>
                <strong className="mono">{outputPeakDb <= -119 ? '-∞ dBFS' : `${outputPeakDb.toFixed(1)} dBFS`}</strong>
              </div>
              <div className="prof-pending-row">
                <span>{t('音频基础延迟', 'Base Latency')}</span>
                <strong className="mono">{baseLatencyMs} ms</strong>
              </div>
              <div className="prof-pending-row">
                <span>{t('跨页签游戏采集', 'BroadcastChannel')}</span>
                <span className={`chip ${remoteConnected ? 'success' : ''}`} style={{ height: 19, fontSize: 9.5 }}>
                  {remoteConnected ? t('已连接', 'LIVE') : t('待连接', 'READY')}
                </span>
              </div>
              <div className="prof-pending-row">
                <span>{t('原生 OS DSP CPU', 'OS DSP CPU %')}</span>
                <span className="muted" style={{ fontSize: 10 }}>
                  {t('浏览器 API 不可观测', 'Browser N/A')}
                </span>
              </div>
            </div>

            {selectedNode && (
              <div className="prof-card">
                <div className="section-title">
                  <span className="prof-card-label">{t('已选节点详情', 'Selected Node')}</span>
                  <button
                    className="btn compact blue"
                    onClick={() => onJumpToWorkbench(selectedNode.kind, selectedNode.uuid)}
                  >
                    {t('去工作台编辑', 'Edit')} <IconArrowUpRight size={11} />
                  </button>
                </div>
                <strong style={{ fontSize: 13 }}>{selectedNode.title}</strong>
                <small className="muted">{selectedNode.subtitle}</small>
                <div className="prof-kv-grid">
                  {selectedNode.meta.map(([k, v]) => (
                    <div key={k}>
                      <span>{k}</span>
                      <strong className="mono">{v}</strong>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* BOTTOM FULL-WIDTH PERFORMANCE MONITOR */}
      <section className="panel profiler-bottom">
        <div className="panel-heading">
          <div className="panel-heading-left">
            <IconActivity size={14} />
            <span>{t('性能监视器', 'Performance Monitor')}</span>
            <span className={`live-badge ${player.runtime ? 'on' : ''}`}>
              {player.runtime ? t('实时', 'LIVE') : t('空闲', 'IDLE')}
            </span>
          </div>
          <span className="muted mono">
            Web Runtime · {(sampleRate / 1000).toFixed(0)} kHz · {t('Y轴 = 声部/PCM 预算百分比', 'Y = Voice / PCM %')}
          </span>
        </div>

        <div className="profiler-bottom-body">
          <RuntimeCoordinateChart
            samples={history}
            tall
            cursorIndex={cursorIndex}
            onCursorSelect={setCursorIndex}
            t={t}
          />
          <div className="profiler-metric-strip">
            <div>
              <span className="metric-dot blue" />
              <span>{t('物理声部', 'Voices')}</span>
              <strong className="mono">{inspectedSample?.voices ?? 0}</strong>
            </div>
            <div>
              <span className="metric-dot amber" />
              <span>PCM</span>
              <strong className="mono">{formatSize(inspectedSample?.pcmBytes ?? 0)}</strong>
            </div>
            <div>
              <span className="metric-dot blue" />
              <span>{t('输出', 'Level')}</span>
              <strong className="mono">{outputPeakDb <= -119 ? '-∞' : `${outputPeakDb.toFixed(1)} dB`}</strong>
            </div>
            <div>
              <span className="metric-dot amber" />
              <span>{t('延迟', 'Latency')}</span>
              <strong className="mono">{baseLatencyMs} ms</strong>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
