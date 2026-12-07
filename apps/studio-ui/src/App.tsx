import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { DragEvent as ReactDragEvent, ReactNode } from 'react';
import {
  actionModeOf,
  CommandModel,
  eventAssets,
  findAssetForSound,
  findPrimarySoundForAsset,
  id,
  isControlOnlyEvent,
  isMediaEvent,
  isMediaSound,
  isSpatialEvent,
  nameOf,
  normalizeCurve,
  parentContainersOfSound,
  resolveBankClosure,
  wouldCreateActionCycle,
  wouldCreateBankCycle,
  wouldCreateBusCycle,
  wouldCreateSoundCycle,
} from './model.js';
import type { Asset, Bank, BlueprintActionMode, Event, Kind, Param, Project, Sound, TriggerSource } from './model.js';
import { aapiAvailable, aapiControl, call, chooseProject, importAudio, assetURL, listenForQuit, native, quitStudio } from './host.js';
import type { BuildOutput, ConvertedChannels, Imported, Job, Peaks, Snapshot } from './host.js';
import { createProfilerReceiver } from '@audivren/host-web';
import type { TelemetryMetricsMessage } from '@audivren/host-web';
import { Audition, unwrap } from './player.js';
import type { SpatialAuditionState } from './player.js';
import { CENTER_SOURCE, DEFAULT_SPATIAL_PREVIEW } from './preview-spatial.js';
import type { SourceDirection } from './preview-spatial.js';
import {
  evaluateCurve,
  NumberField,
  RtpcCurveChart,
  RuntimeCoordinateChart,
  Select,
  TextField,
  TransportClock,
  Waveform,
} from './components.js';
import { SourceDirectionPad, SpatialView } from './spatial-view.js';
import { GameObjectView } from './game-object-view.js';
import { BusFader, LevelMeter } from './mixer-controls.js';
import type { RuntimeSample, Translate } from './components.js';
import { loadStudioLocale, saveStudioLocale, studioTranslate } from './localization.js';
import type { StudioLocale, StudioMessage } from './localization.js';
import { loadPolicyLabel, objectKindLabel, parameterTypeLabel, soundTypeLabel } from './terminology.js';
import { UeEventBlueprint } from './blueprint.js';
import { WwiseHierarchyTree, WwiseSyncsTree } from './explorer-tree.js';
import type { HierarchyKind } from './explorer-tree.js';
import { ProfilerWorkspace } from './profiler.js';
import type { CaptureCategory, CaptureEntry } from './profiler.js';
import { ProjectHub, SettingsModal } from './overlays.js';
import { loadAapiPreferences, serveAapi, storeAapiPreferences, type AapiPreferences, type AapiStatus } from './aapi.js';
import {
  ContextMenu,
  hasObjectDrag,
  readObjectDrag,
  SplitHandle,
} from './interactions.js';
import type { ContextMenuState, MenuItem } from './interactions.js';
import {
  BrandLogo,
  IconActivity,
  IconArrowUp,
  IconArrowUpRight,
  IconBolt,
  IconBox,
  IconClose,
  IconCube,
  IconExternal,
  IconFolder,
  IconLayers,
  IconLink,
  IconMixer,
  IconParallel,
  IconPause,
  IconPlay,
  IconPlus,
  IconRandom,
  IconRedo,
  IconSave,
  IconSearch,
  IconSequence,
  IconSettings,
  IconShieldCheck,
  IconSliders,
  IconStop,
  IconSwitch,
  IconTrash,
  IconUndo,
  IconUpload,
  IconWave,
} from './icons.js';
import brand from '../../../config/brand.json';

type Tab = 'source' | 'event' | 'containers' | 'sound-bindings' | 'rtpc' | 'mixer' | 'bank' | 'spatial';
type StudioMode = 'workbench' | 'profiler';
type Edit = (label: string, apply: (p: Project) => void) => void;

interface LayoutState {
  explorerAWidth: number;
  explorerBWidth: number;
  inspectorWidth: number;
  bottomHeight: number;
  transportRatio: number;
  showExplorerB: boolean;
  showInspector: boolean;
}

const DEFAULT_LAYOUT: LayoutState = {
  explorerAWidth: 204,
  explorerBWidth: 190,
  inspectorWidth: 244,
  bottomHeight: 170,
  transportRatio: 0.47,
  showExplorerB: true,
  showInspector: true,
};

function loadLayout(): LayoutState {
  try {
    const raw = localStorage.getItem('audivren-layout-v4');
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LayoutState>;
      return {
        ...DEFAULT_LAYOUT,
        ...parsed,
        bottomHeight: Math.max(166, parsed.bottomHeight ?? DEFAULT_LAYOUT.bottomHeight),
        transportRatio: clamp(parsed.transportRatio ?? DEFAULT_LAYOUT.transportRatio, 0.36, 0.66),
      };
    }
  } catch {
    /* ignore corrupt storage */
  }
  return DEFAULT_LAYOUT;
}

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

const formatSize = (bytes: number) =>
  bytes >= 1048576 ? `${(bytes / 1048576).toFixed(2)} MiB` : `${(bytes / 1024).toFixed(1)} KiB`;

function KindIcon({ kind, size = 14 }: { kind: Kind; size?: number }) {
  switch (kind) {
    case 'assets': return <IconWave size={size} />;
    case 'sounds': return <IconWave size={size} />;
    case 'events': return <IconBolt size={size} />;
    case 'params': return <IconSliders size={size} />;
    case 'buses': return <IconMixer size={size} />;
    case 'banks': return <IconBox size={size} />;
  }
}

function defaultAudioSelection(proj: Project): { kind: Kind; id: string; tab: Tab } {
  const leaf = proj.sounds.find((s) => s.type === 'single');
  if (leaf) return { kind: 'sounds', id: leaf.uuid, tab: 'source' };
  const firstSound = proj.sounds[0];
  if (firstSound) return { kind: 'sounds', id: firstSound.uuid, tab: 'containers' };
  return { kind: 'assets', id: proj.assets[0]?.uuid ?? '', tab: 'source' };
}

export function App({ initial }: { initial: Snapshot }) {
  const [model, setModel] = useState(() => new CommandModel(initial.project));
  const version = useSyncExternalStore(model.subscribe, () => model.version);
  const p = model.project;

  const [language, setLanguage] = useState(loadStudioLocale);
  const t = useMemo(() => studioTranslate(language), [language]);
  const changeLanguage = (next: StudioLocale) => {
    document.documentElement.lang = next;
    saveStudioLocale(next);
    setLanguage(next);
    setMenu(null);
  };

  const [showHub, setShowHub] = useState(initial.project.assets.length === 0);
  const [showSettings, setShowSettings] = useState(false);
  const [studioMode, setStudioMode] = useState<StudioMode>('workbench');
  const [renaming, setRenaming] = useState<{ explorer: 'A' | 'B'; id: string } | null>(null);
  const [selectedBpWire, setSelectedBpWire] = useState<number | null>(null);

  const [layout, setLayout] = useState<LayoutState>(loadLayout);
  const updateLayout = (patch: Partial<LayoutState> | ((prev: LayoutState) => LayoutState)) => {
    setLayout((prev) => {
      const next = typeof patch === 'function' ? patch(prev) : { ...prev, ...patch };
      try {
        localStorage.setItem('audivren-layout-v4', JSON.stringify(next));
      } catch {
        /* ignore quota errors */
      }
      return next;
    });
  };

  const [menu, setMenu] = useState<ContextMenuState | null>(null);
  const openMenu = (x: number, y: number, items: MenuItem[]) => setMenu({ x, y, items });
  const [osDropActive, setOsDropActive] = useState(false);

  const initialSel = defaultAudioSelection(p);
  const [selection, setSelection] = useState<{ kind: Kind; id: string }>({
    kind: initialSel.kind,
    id: initialSel.id,
  });
  const [tab, setTab] = useState<Tab>(initialSel.tab);
  const [selectedBpNode, setSelectedBpNode] = useState<number | null>(null);
  const [leftA, setLeftA] = useState<Kind>('sounds');
  const [leftB, setLeftB] = useState<Kind>('events');
  const [addToContainerId, setAddToContainerId] = useState('');

  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatus] = useState<StudioMessage | string>(['工程已就绪', 'Project ready']);
  const status = typeof statusMessage === 'string' ? statusMessage : t(...statusMessage);
  const [errors, setErrors] = useState<string[]>([]);
  const [peaks, setPeaks] = useState<Peaks>();
  const [job, setJob] = useState<Job | null>(null);
  const [build, setBuild] = useState<BuildOutput>();
  const [codec, setCodec] = useState('opus');
  const [bitrate, setBitrate] = useState('256');
  const changeCodec = (next: string) => {
    setCodec(next);
    buildVersion.current = -1;
    setAudioReady(false);
  };
  const changeBitrate = (next: string) => {
    setBitrate(next);
    buildVersion.current = -1;
    setAudioReady(false);
  };
  const [chosenEvent, setChosenEvent] = useState(p.events[0]?.uuid ?? '');
  const [mode, setMode] = useState<'direct' | 'blob'>('direct');
  const [userVolDb, setUserVolDb] = useState(-6);
  const [audioReady, setAudioReady] = useState(false);
  const [tick, setTick] = useState(0);
  const [profilingActive, setProfilingActive] = useState(false);
  const profilingActiveRef = useRef(false);
  profilingActiveRef.current = profilingActive;
  const [capturePaused, setCapturePaused] = useState(false);
  const capturePausedRef = useRef(false);
  capturePausedRef.current = capturePaused;
  const captureSeq = useRef(1);
  const [captureLog, setCaptureLog] = useState<CaptureEntry[]>([]);
  const [remoteMetrics, setRemoteMetrics] = useState<TelemetryMetricsMessage | null>(null);
  const [liveSyncs, setLiveSyncs] = useState<Record<string, string | number>>(() => {
    const init: Record<string, string | number> = {};
    for (const pr of initial.project.params) init[pr.uuid] = pr.default;
    return init;
  });
  const [history, setHistory] = useState<RuntimeSample[]>(() => {
    const now = Date.now();
    return [
      { tsMs: now - 250, voices: 0, logicalVoices: 0, pcmBytes: 0, pcmRatio: 0 },
      { tsMs: now, voices: 0, logicalVoices: 0, pcmBytes: 0, pcmRatio: 0 },
    ];
  });

  const [saved, setSaved] = useState(0);
  const [autoSaved, setAutoSaved] = useState(0);
  const [showQuit, setShowQuit] = useState(false);
  const [quitting, setQuitting] = useState(false);
  const [quitError, setQuitError] = useState('');
  const quitDialog = useRef<HTMLDialogElement>(null);
  const quitInProgress = useRef(false);
  const [recovery, setRecovery] = useState(initial.recoveryAvailable);
  const [missing, setMissing] = useState(initial.missingAssets);
  const [mixerAssetId, setMixerAssetId] = useState('');
  const [sourceDirections, setSourceDirections] = useState<Record<string, SourceDirection>>({});
  const [sceneEventId, setSceneEventId] = useState('');
  const [sceneMode, setSceneMode] = useState<'game' | 'audition'>('game');
  const [previewListenerPlaced, setPreviewListenerPlaced] = useState(false);
  const [sceneRtpcId, setSceneRtpcId] = useState('');
  const [channelMixMode, setChannelMixMode] = useState<'average' | 'left' | 'right'>('average');
  const [spatial, setSpatial] = useState(DEFAULT_SPATIAL_PREVIEW);
  const updateSpatial = (patch: Partial<SpatialAuditionState>) => {
    if ('listenerX' in patch || 'listenerY' in patch || 'listenerZ' in patch) setPreviewListenerPlaced(true);
    setSpatial((prev) => ({ ...prev, ...patch }));
  };

  const serverRevision = useRef(initial.revision);
  const savedAapiRevision = useRef({ editor: 0, host: initial.revision });
  const [aapiStatus, setAapiStatus] = useState<AapiStatus>({ enabled: false });
  const [aapiPreferences, setAapiPreferences] = useState(loadAapiPreferences);
  const aapiConfiguration = useRef(Promise.resolve());
  const projectEpoch = useRef(0);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const player = useRef(new Audition()).current;
  useEffect(() => player.syncSpatial(spatial, studioMode === 'workbench' && tab === 'spatial'), [player, spatial, tab, studioMode]);
  useEffect(() => player.configureMixer(p), [player, p]);
  useEffect(() => player.applyDirectSync(p, liveSyncs), [player, p, liveSyncs]);

  // Keep liveSyncs strictly valid against current params after Undo/Redo, value removal, range edits, or AAPI updates.
  useEffect(() => {
    setLiveSyncs((prev) => {
      let changed = false;
      const next: Record<string, string | number> = {};
      const validIds = new Set<string>();
      for (const pr of p.params) {
        validIds.add(pr.uuid);
        const cur = prev[pr.uuid];
        if (pr.type === 'rtpc') {
          const n = typeof cur === 'number' && Number.isFinite(cur)
            ? Math.max(pr.range.min, Math.min(pr.range.max, cur))
            : pr.default;
          next[pr.uuid] = n;
          if (cur !== n) changed = true;
        } else {
          const v = typeof cur === 'string' && pr.values.includes(cur) ? cur : pr.default;
          next[pr.uuid] = v;
          if (cur !== v) changed = true;
        }
      }
      if (!changed && Object.keys(prev).some((k) => !validIds.has(k))) changed = true;
      return changed ? next : prev;
    });
  }, [p.params]);

  // Reconcile selection when Undo/Redo or AAPI removes the currently selected entity.
  useEffect(() => {
    if (!selection.id) return;
    if (p[selection.kind].some((item) => item.uuid === selection.id)) return;
    const fallback = defaultAudioSelection(p);
    setSelection({ kind: fallback.kind, id: fallback.id });
    setSelectedBpNode(null);
    setSelectedBpWire(null);
    if (tab !== 'spatial' && tab !== 'mixer' && tab !== 'bank') {
      setTab(fallback.tab);
    }
  }, [p, selection.kind, selection.id]);
  const fileInput = useRef<HTMLInputElement>(null);
  const relink = useRef<string | undefined>(undefined);
  const importTargetWu = useRef<string | undefined>(undefined);
  const buildVersion = useRef(-1);
  const bottomRef = useRef<HTMLElement>(null);

  const selected = p[selection.kind].find((v) => v.uuid === selection.id);
  const selectedSound = selection.kind === 'sounds' ? (selected as Sound | undefined) : undefined;
  const sourceSound: Sound | undefined =
    selectedSound?.type === 'single'
      ? selectedSound
      : selection.kind === 'assets' && selected
        ? findPrimarySoundForAsset(p, selected.uuid)
        : undefined;
  const asset: Asset | undefined =
    selection.kind === 'assets'
      ? (selected as Asset | undefined)
      : selectedSound?.type === 'single'
        ? findAssetForSound(p, selectedSound)
        : p.assets[0];
  const sound: Sound | undefined =
    selection.kind === 'sounds'
      ? selectedSound
      : (sourceSound ?? p.sounds[0]);
  const isSelectedLeafAudio = selection.kind === 'assets' || selectedSound?.type === 'single';
  const isSelectedContainer = Boolean(selectedSound && selectedSound.type !== 'single');
  const inspectorAsset: Asset | undefined =
    selection.kind === 'assets'
      ? (selected as Asset | undefined)
      : selectedSound?.type === 'single'
        ? findAssetForSound(p, selectedSound)
        : undefined;
  const param = (selection.kind === 'params' ? selected : p.params[0]) as Param | undefined;
  const bank = (selection.kind === 'banks' ? selected : p.banks[0]) as Bank | undefined;

  // Cycle-safe & memoized audition Event resolution from currently selected object
  const derivedAuditionEvent = useMemo(() => {
    const findEventForSound = (soundUuid: string, visited = new Set<string>()): Event | undefined => {
      if (visited.has(soundUuid)) return undefined;
      visited.add(soundUuid);
      const direct = p.events.find((ev) => ev.actions.some((a) => a.op === 'play' && a.soundId === soundUuid));
      if (direct) return direct;
      const parent = p.sounds.find(
        (s) =>
          (s.type === 'switch' && s.branches.some((b) => b.soundId === soundUuid)) ||
          (s.type !== 'single' && s.type !== 'switch' && s.children.includes(soundUuid)),
      );
      if (parent) return findEventForSound(parent.uuid, visited);
      return undefined;
    };

    if (selection.kind === 'events' && selected) return selected as Event;
    if (selection.kind === 'sounds' && selected) {
      return findEventForSound(selected.uuid) ?? p.events.find((e) => e.uuid === chosenEvent) ?? p.events[0];
    }
    if (selection.kind === 'assets' && selected) {
      const singleSound = p.sounds.find((s) => s.type === 'single' && s.assetId === selected.uuid);
      if (singleSound) {
        const linked = findEventForSound(singleSound.uuid);
        if (linked) return linked;
      }
    }
    return p.events.find((e) => e.uuid === chosenEvent) ?? p.events[0];
  }, [p.events, p.sounds, selection.kind, selected, chosenEvent]);

  const event = derivedAuditionEvent;
  const mixerAssets = p.assets.filter((item) => item.playbackMode !== 'media');
  const mixerAsset = mixerAssets.find((item) => item.uuid === mixerAssetId) ??
    mixerAssets.find((item) => item.uuid === asset?.uuid) ?? mixerAssets[0];
  const sourceDirection = sourceDirections[mixerAsset?.uuid ?? ''] ?? CENTER_SOURCE;
  const sceneEvents =
    tab === 'spatial'
      ? p.events.filter(
          (item) => !isMediaEvent(p, item) && eventAssets(p, item).some((a) => a.playbackMode !== 'media'),
        )
      : [];
  const sceneEvent = sceneEvents.find((item) => item.uuid === sceneEventId) ??
    (event && isSpatialEvent(p, event) ? sceneEvents.find((item) => item.uuid === event.uuid) : undefined) ??
    sceneEvents.find((item) => isSpatialEvent(p, item)) ??
    sceneEvents[0];
  const sceneEventHas3D = Boolean(sceneEvent && isSpatialEvent(p, sceneEvent));
  const sceneRtpcs = p.params.filter((item) => item.type === 'rtpc');
  const sceneRtpc = sceneRtpcs.find((item) => item.uuid === sceneRtpcId) ?? sceneRtpcs[0];
  const setSourceDirection = (direction: SourceDirection) => {
    if (!mixerAsset) return;
    setSourceDirections((prev) => ({ ...prev, [mixerAsset.uuid]: direction }));
    player.syncSourceDirection(direction);
  };

  const objectCount = p.assets.length + p.sounds.length + p.events.length + p.params.length + p.banks.length;

  const recordCapture = (category: CaptureCategory, title: string, detail: string) => {
    if (capturePausedRef.current) return;
    if (!profilingActiveRef.current && category !== 'error') return;
    const d = new Date();
    const wallTime = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}.${String(d.getMilliseconds()).padStart(3, '0')}`;
    const timeSec = player.context?.currentTime ?? 0;
    const entry: CaptureEntry = { id: captureSeq.current++, timeSec, wallTime, category, title, detail };
    setCaptureLog((old) => [...old.slice(-199), entry]);
  };

  const recordError = (error: unknown) => {
    const text = error instanceof Error ? error.message : String(error);
    if (text === 'CANCELLED') return;
    setErrors((old) => [...old.slice(-19), text]);
    setStatus(text);
    recordCapture('error', 'ERROR', text);
  };

  const applyLiveSync = (paramUuid: string, value: string | number) => {
    const pr = p.params.find((item) => item.uuid === paramUuid);
    if (!pr) return;
    const nextSyncs = { ...liveSyncs, [paramUuid]: value };
    setLiveSyncs(nextSyncs);
    recordCapture(
      pr.type === 'rtpc' ? 'rtpc' : 'state',
      `${pr.type.toUpperCase()} · ${pr.name}`,
      String(value),
    );
    if (!player.runtime || buildVersion.current !== model.version) return;
    try {
      const handleAlive =
        player.handle && (player.handle.state() === 'Playing' || player.handle.state() === 'Paused');
      const scope =
        pr.scope === 'emitter' && player.emitterId !== undefined
          ? { emitterId: player.emitterId }
          : pr.scope === 'instance' && handleAlive && player.handle
            ? { instanceId: player.handle.id }
            : undefined;
      if (pr.scope === 'instance' && !scope) return;
      unwrap(
        pr.type === 'rtpc'
          ? player.runtime.setRTPC(pr.name, Number(value), scope)
          : pr.type === 'state'
            ? player.runtime.setState(pr.name, String(value))
            : player.runtime.setSwitch(pr.name, String(value), scope),
      );
    } catch (e) {
      recordError(e);
    }
  };

  const pushBusGain = (busUuid: string, gainDb: number, mute: boolean, rampMs = 20) => {
    player.setDirectBus(busUuid, mute ? -120 : gainDb, rampMs);
    if (!player.runtime || buildVersion.current !== model.version) return;
    const reg = build?.project.registry ?? p.registry;
    const entry = reg.entries.find((e) => !e.deleted && e.uuid === busUuid);
    if (!entry) return;
    const res = player.runtime.setBusVolume(entry.id, mute ? -120 : gainDb, rampMs);
    if (!res.ok) recordError(new Error(res.error.code));
  };

  const edit: Edit = (name, apply) => {
    try {
      model.execute(name, apply);
    } catch (e) {
      recordError(e);
    }
  };

  const update = (kind: Kind, uuid: string, patch: Record<string, unknown>) =>
    edit(`Edit ${kind}`, (draft) => {
      const entity = draft[kind].find((v) => v.uuid === uuid);
      if (entity) Object.assign(entity, patch);
    });

  const save = (autosave: boolean) => {
    const saveModel = model;
    const epoch = projectEpoch.current;
    const project = structuredClone(saveModel.project);
    const currentVersion = saveModel.version;
    const result = saveQueue.current
      .catch(() => {})
      .then(async () => {
        if (epoch !== projectEpoch.current) return;
        const snapshot = await call<Snapshot>('project_save', {
          project,
          revision: serverRevision.current,
          autosave,
        });
        if (epoch !== projectEpoch.current) return;
        serverRevision.current = snapshot.revision;
        saveModel.acceptRegistry(snapshot.project.registry);
        setMissing(snapshot.missingAssets);
        if (autosave) {
          setAutoSaved(currentVersion);
        } else {
          savedAapiRevision.current = { editor: currentVersion, host: snapshot.revision };
          setSaved(currentVersion);
          setAutoSaved(currentVersion);
          setRecovery(false);
          setStatus(['工程已保存', 'Project saved']);
        }
      });
    saveQueue.current = result;
    return result;
  };

  const finishQuit = async (choice: 'save' | 'discard' | 'clean') => {
    if (quitInProgress.current) return;
    quitInProgress.current = true;
    setQuitting(true);
    setQuitError('');
    try {
      if (choice === 'save') await save(false);
      else await saveQueue.current.catch(() => {});
      if (choice !== 'discard' && model.version !== savedAapiRevision.current.editor) {
        throw new Error('STALE_REVISION');
      }
      await quitStudio(choice === 'discard' ? [model.project.projectId, serverRevision.current] : undefined);
    } catch (error) {
      quitInProgress.current = false;
      setQuitting(false);
      setQuitError(error instanceof Error ? error.message : String(error));
      setShowQuit(true);
    }
  };

  const quitState = useRef<{ request(): void; dirty(): boolean }>({ request: () => {}, dirty: () => false });
  quitState.current = {
    request: () => {
      if (quitInProgress.current || showQuit) return;
      if (model.version === savedAapiRevision.current.editor) void finishQuit('clean');
      else setShowQuit(true);
    },
    dirty: () => model.version !== savedAapiRevision.current.editor,
  };
  useEffect(() => {
    if (native) {
      const subscription = listenForQuit(() => quitState.current.request());
      void subscription.catch(recordError);
      return () => { void subscription.then((unlisten) => unlisten(), () => {}); };
    }
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (!quitState.current.dirty()) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, []);
  useEffect(() => {
    if (showQuit) quitDialog.current?.showModal();
    else quitDialog.current?.close();
  }, [showQuit]);

  const aapiEditor = useRef({ model, save: () => save(false) });
  aapiEditor.current = { model, save: () => save(false) };
  const changeAapiPreferences = (preferences: AapiPreferences) => {
    storeAapiPreferences(preferences);
    setAapiPreferences(preferences);
  };
  useEffect(() => {
    if (!aapiAvailable) return;
    let active = true;
    aapiConfiguration.current = aapiConfiguration.current.then(async () => {
      if (!active) return;
      try {
        const response = await aapiControl<AapiStatus>(aapiPreferences.enabled
          ? { command: 'start', project_id: model.project.projectId, preferred_port: aapiPreferences.port,
            local_writes: aapiPreferences.localWrites }
          : { command: 'stop' });
        if (active) setAapiStatus(response);
      } catch (error) {
        if (active) setAapiStatus({ enabled: false, error: error instanceof Error ? error.message : String(error) });
      }
    });
    return () => { active = false; };
  }, [aapiPreferences, model]);
  useEffect(() => {
    const sessionId = aapiStatus.sessionId;
    if (!sessionId) return;
    const epoch = projectEpoch.current;
    let subscribed = true;
    const active = () => subscribed && epoch === projectEpoch.current;
    const unsubscribe = model.subscribe(() => {
      if (active()) void aapiControl({ command: 'event', session_id: sessionId, topic: 'project.changed',
        data: { revision: model.version } }).catch(() => {});
    });
    void serveAapi(sessionId, () => ({
      ...aapiEditor.current,
      savedVersion: savedAapiRevision.current.editor,
      savedHostRevision: savedAapiRevision.current.host,
      closing: quitInProgress.current,
    }), active);
    return () => { subscribed = false; unsubscribe(); };
  }, [aapiStatus.sessionId, model]);

  useEffect(() => {
    const receiver = createProfilerReceiver();
    const unsub = receiver.subscribe((msg) => {
      if (capturePausedRef.current) return;
      if (msg.kind === 'event') {
        recordCapture(msg.category, `[${msg.source}] ${msg.title}`, msg.detail);
      } else {
        setRemoteMetrics(msg);
        if (!player.runtime) {
          setHistory((prev) => [
            ...prev.slice(-59),
            {
              tsMs: msg.tsMs,
              voices: msg.physicalVoices,
              logicalVoices: msg.logicalVoices,
              pcmBytes: msg.steadyPcm,
              pcmRatio: Math.min(1, msg.steadyPcm / (64 * 1024 * 1024)),
            },
          ]);
        }
      }
    });
    return () => {
      unsub();
      receiver.dispose();
    };
  }, []);

  useEffect(() => {
    if (version === saved || showQuit || quitting) return;
    const timer = setTimeout(() => {
      if (!quitInProgress.current && model.version !== savedAapiRevision.current.editor) {
        void save(true).catch(recordError);
      }
    }, 900);
    return () => clearTimeout(timer);
  }, [version, model, saved, showQuit, quitting]);

  // Event-driven playback state updates (ZERO polling re-renders during normal editing & audition!)
  useEffect(() => {
    const unsub = player.subscribe(() => setTick((n) => n + 1));
    return () => {
      unsub();
      void player.dispose();
    };
  }, [player]);

  // Explicit opt-in performance telemetry sampling: ONLY runs when user activates profiling/capture!
  useEffect(() => {
    if (!profilingActive || capturePaused) return;
    const timer = setInterval(() => {
      if (!player.runtime) return;
      const s = player.runtime.inspect();
      const pcmBytes = s.resources.steadyPcm ?? 0;
      setHistory((prev) => [
        ...prev.slice(-59),
        {
          tsMs: Date.now(),
          voices: s.engine.physicalVoices ?? 0,
          logicalVoices: s.engine.logicalVoices ?? 0,
          pcmBytes,
          pcmRatio: Math.min(1, pcmBytes / (64 * 1024 * 1024)),
        },
      ]);
    }, 250);
    return () => clearInterval(timer);
  }, [profilingActive, capturePaused, player]);

  useEffect(() => {
    if (!asset) {
      setPeaks(undefined);
      return;
    }
    let active = true;
    setPeaks(undefined);
    void call<Peaks>('media_peaks', {
      asset_id: asset.uuid,
      path: asset.path,
      source_hash: asset.sourceHash,
    })
      .then((v) => {
        if (active) setPeaks(v);
      })
      .catch((e) => {
        if (active) recordError(e);
      });
    return () => {
      active = false;
    };
  }, [asset?.uuid, asset?.sourceHash, model]);

  // Stable single-mount pagehide & keydown listeners (prevents listener churn and focused-button Spacebar misfires!)
  const keyStateRef = useRef<() => (e: KeyboardEvent) => void>(() => () => {});
  keyStateRef.current = () => (e: KeyboardEvent) => {
    if (showQuit || quitting) return;
    const target = e.target as HTMLElement | null;
    const tag = target?.tagName ?? '';
    const inInput = ['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) || Boolean(target?.isContentEditable);
    if (e.key === 'Escape') {
      setShowSettings(false);
      setRenaming(null);
      return;
    }
    const inWorkbench = studioMode === 'workbench' && !showHub && !showSettings;
    if (e.key === 'F2' && !inInput && inWorkbench && selected) {
      e.preventDefault();
      const targetKind: Kind = selection.kind === 'assets' ? 'sounds' : selection.kind;
      const targetExplorer: 'A' | 'B' =
        leftA === targetKind ? 'A' : layout.showExplorerB && leftB === targetKind ? 'B' : 'A';
      setRenaming({ explorer: targetExplorer, id: selected.uuid });
      return;
    }
    if (e.metaKey || e.ctrlKey) {
      const lower = e.key.toLowerCase();
      if (lower === 's') {
        e.preventDefault();
        void save(false).catch(recordError);
      } else if (lower === 'z' && !inInput && !showHub && !showSettings) {
        e.preventDefault();
        if (e.shiftKey) model.redo();
        else model.undo();
      } else if (lower === 'd' && !inInput && inWorkbench && selected) {
        e.preventDefault();
        const created = model.duplicate(selection.kind, selected.uuid);
        if (created) select(selection.kind, created);
      } else if (lower === ',') {
        e.preventDefault();
        setShowSettings((v) => !v);
      }
      return;
    }
    if (!inInput && !showHub && !showSettings && (e.code === 'Space' || e.key === ' ')) {
      e.preventDefault();
      if (e.repeat) return;
      if (document.activeElement instanceof HTMLButtonElement) {
        document.activeElement.blur();
      }
      if (studioMode === 'profiler') {
        if (player.isAnyPlaying) {
          player.stop();
          recordCapture('voice', 'STOP', event?.uniqueName ?? '');
        } else if (event && isTargetPrepared) {
          sync(() => {
            player.play(event.uniqueName, false, { onEmitterRecreated: () => build && pushRuntimeParamsAndBuses(build) });
            recordCapture('voice', 'POST_EVENT', `${event.uniqueName} (Profiler)`);
          });
        }
        return;
      }
      void toggleSmartAudition();
      return;
    }
    if (
      !inInput &&
      inWorkbench &&
      (e.key === 'Delete' || e.key === 'Backspace') &&
      selected &&
      !target?.closest('.ue-blueprint-viewport')
    ) {
      if (tab === 'event' && selectedBpWire !== null && event) {
        e.preventDefault();
        sync(() => model.rewireEventTrigger(event.uuid, selectedBpWire, { from: 'none' }));
        setSelectedBpWire(null);
        return;
      }
      if (tab === 'event' && selectedBpNode !== null) return;
      e.preventDefault();
      removeObject(selection.kind, selected.uuid);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keyStateRef.current()(e);
    const onLeave = () => {
      void player.dispose();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pagehide', onLeave);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pagehide', onLeave);
    };
  }, []);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
    } catch (e) {
      recordError(e);
    } finally {
      setBusy(false);
    }
  };

  const replace = async (snapshot: Snapshot) => {
    projectEpoch.current++;
    setAapiStatus({ enabled: false });
    await saveQueue.current.catch(() => {});
    await player.dispose();
    setSelectedBpNode(null);
    serverRevision.current = snapshot.revision;
    savedAapiRevision.current = { editor: 0, host: snapshot.revision };
    const next = new CommandModel(snapshot.project);
    setModel(next);
    const nextSel = defaultAudioSelection(next.project);
    setSelection({ kind: nextSel.kind, id: nextSel.id });
    setTab(nextSel.tab);
    setAddToContainerId('');
    setChosenEvent(next.project.events[0]?.uuid ?? '');
    setMixerAssetId('');
    setSourceDirections({});
    setSceneEventId('');
    setSceneMode('game');
    setPreviewListenerPlaced(false);
    setSceneRtpcId('');
    setSpatial(DEFAULT_SPATIAL_PREVIEW);
    const initSyncs: Record<string, string | number> = {};
    for (const pr of next.project.params) initSyncs[pr.uuid] = pr.default;
    setLiveSyncs(initSyncs);
    setCaptureLog([]);
    setSaved(0);
    setAutoSaved(0);
    setRecovery(snapshot.recoveryAvailable);
    setMissing(snapshot.missingAssets);
    setBuild(undefined);
    setJob(null);
    setAudioReady(false);
    setProfilingActive(false);
    buildVersion.current = -1;
    setShowHub(false);
    setStatus(["已加载工程 {name}", "Loaded project {name}", { name: snapshot.projectName }]);
  };

  const select = (kind: Kind, uuid: string) => {
    setSelectedBpNode(null);
    if (kind === 'assets') {
      const primary = findPrimarySoundForAsset(model.project, uuid);
      if (primary) {
        setSelection({ kind: 'sounds', id: primary.uuid });
        setTab('source');
        return;
      }
      setSelection({ kind: 'assets', id: uuid });
      setTab('source');
      return;
    }
    setSelection({ kind, id: uuid });
    if (kind === 'sounds') {
      const target = model.project.sounds.find((s) => s.uuid === uuid);
      setTab(target?.type === 'single' ? 'source' : 'containers');
      return;
    }
    const tabMap: Record<Exclude<Kind, 'assets' | 'sounds'>, Tab> = {
      events: 'event',
      params: 'rtpc',
      buses: 'mixer',
      banks: 'bank',
    };
    setTab(tabMap[kind]);
    if (kind === 'events') setChosenEvent(uuid);
  };

  const removeObject = (kind: Kind, uuid: string) => {
    sync(() => {
      const index = p[kind].findIndex((item) => item.uuid === uuid);
      if (index < 0) return;
      model.remove(kind, uuid);
      const remaining = model.project[kind];
      const neighbor = remaining[index]?.uuid ?? remaining[index - 1]?.uuid ?? '';
      if (kind === 'events' && chosenEvent === uuid) setChosenEvent(neighbor);
      if (selection.kind === kind && selection.id === uuid) {
        if (neighbor) {
          select(kind, neighbor);
        } else {
          const fallback = defaultAudioSelection(model.project);
          select(fallback.kind, fallback.id);
        }
      }
    });
  };

  const imported = (items: Imported[]) => {
    const replacement = relink.current;
    const targetWu = importTargetWu.current;
    relink.current = undefined;
    importTargetWu.current = undefined;
    if (replacement && items[0]) {
      const next = items[0]!.asset;
      edit('Relink missing source', (draft) => {
        const old = draft.assets.find((a) => a.uuid === replacement);
        if (!old) return;
        const durationSec = next.frames / next.sampleRateHz;
        if (old.playbackMode === 'buffer' && durationSec > 30) {
          throw new Error('Relinked audio exceeds the 30s Buffer cap; switch Load Policy to Media first.');
        }
        old.path = next.path;
        old.sourceHash = next.sourceHash;
        old.channels = next.channels;
        old.sampleRateHz = next.sampleRateHz;
        old.frames = next.frames;
        if (old.loop && old.loop.endFrame > next.frames) {
          old.loop = old.loop.startFrame < next.frames ? { startFrame: old.loop.startFrame, endFrame: next.frames } : null;
        }
      });
      const linkedSound = findPrimarySoundForAsset(model.project, replacement);
      if (linkedSound) select('sounds', linkedSound.uuid);
      else select('assets', replacement);
    } else {
      const created = model.import(items.map((v) => v.asset), targetWu);
      const firstSound = created.soundIds[0];
      if (firstSound) select('sounds', firstSound);
      else if (items[0]?.asset.uuid) select('assets', items[0].asset.uuid);
    }
    setShowHub(false);
    setStatus(["已导入音频文件：{count}", "Audio files imported: {count}", { count: items.length }]);
  };

  const importClick = (targetWu?: string) => {
    importTargetWu.current = targetWu;
    if (native) void run(async () => imported(await importAudio()));
    else fileInput.current?.click();
  };

  const handleOsDrop = (e: ReactDragEvent) => {
    setOsDropActive(false);
    if (hasObjectDrag(e)) return;
    const files = Array.from(e.dataTransfer.files).filter((f) => /\.(wav|flac)$/i.test(f.name));
    if (!files.length) return;
    e.preventDefault();
    void run(async () => imported(await importAudio(files)));
  };

  const compileAndReturn = async (switchTab = true): Promise<BuildOutput> => {
    await save(false);
    await player.dispose();
    setAudioReady(false);
    const targetVersion = model.version;
    let current = await call<Job>('compiler_build', {
      codec,
      bitrate_kbps: Number(bitrate),
    });
    setJob(current);
    const deadline = performance.now() + 180000;
    while (current.status === 'running') {
      if (performance.now() > deadline) {
        await call('compiler_cancel');
        throw new Error('BUILD_TIMEOUT');
      }
      await new Promise((r) => setTimeout(r, 150));
      current = await call<Job>('compiler_status');
      setJob(current);
    }
    if (current.status !== 'succeeded' || !current.result) {
      throw new Error(current.error ?? current.status);
    }
    setBuild(current.result);
    buildVersion.current = targetVersion;
    setStatus(['完整静态产物构建成功', 'Complete static site built']);
    recordCapture('event', 'BUILD_OK', `${current.result.report.fileCount} files · ${formatSize(current.result.report.totalBytes)}`);
    if (switchTab) {
      if (model.project.banks[0]) select('banks', model.project.banks[0].uuid);
      else setTab('bank');
    }
    return current.result;
  };

  const compile = () =>
    run(async () => {
      await compileAndReturn(true);
    });

  const pushRuntimeParamsAndBuses = (activeBuild: BuildOutput) => {
    if (!player.runtime) return;
    unwrap(player.runtime.setUserVolume(userVolDb));
    const reg = activeBuild.project.registry ?? p.registry;
    for (const b of p.buses) {
      const entry = reg.entries.find((e) => !e.deleted && e.uuid === b.uuid);
      if (entry) player.runtime.setBusVolume(entry.id, b.mute ? -120 : b.gainDb, 0);
    }
    for (const pr of p.params) {
      const val = liveSyncs[pr.uuid] ?? pr.default;
      const scope = pr.scope === 'emitter' && player.emitterId !== undefined ? { emitterId: player.emitterId } : undefined;
      if (pr.type === 'rtpc') player.runtime.setRTPC(pr.name, Number(val), scope);
      else if (pr.type === 'state') player.runtime.setState(pr.name, String(val));
      else if (pr.type === 'switch') player.runtime.setSwitch(pr.name, String(val), scope);
    }
  };

  const prepareEventInternal = async (targetEv: Event) => {
    let activeBuild = build;
    if (!activeBuild || buildVersion.current !== model.version) {
      activeBuild = await compileAndReturn(false);
    }
    await player.prepare(activeBuild.buildId, targetEv.uniqueName, mode);
    pushRuntimeParamsAndBuses(activeBuild);
    setAudioReady(true);
    recordCapture('event', 'PREPARE', `${targetEv.uniqueName} · media=${mode}`);
    return activeBuild;
  };

  const activePrepareTarget = studioMode === 'workbench' && tab === 'spatial' ? sceneEvent : event;

  const prepare = () =>
    run(async () => {
      const target = activePrepareTarget;
      if (!target) throw new Error(t('请先选择一个事件或音频对象', 'Select an event or audio object first'));
      setAudioReady(false);
      await prepareEventInternal(target);
      setProfilingActive(true);
      setStatus(["编译产物已准备（{name}），运行时采集已开启", "Compiled build prepared ({name}). Runtime capture active.", { name: target.uniqueName }]);
    });

  /** Selection-driven instant in-memory audition: Spacebar & Play NEVER trigger compiler builds or profiling! */
  const auditionLabel =
    tab === 'spatial'
      ? sceneMode === 'audition' && previewListenerPlaced
        ? sceneEvent?.uniqueName ?? ''
        : ''
      : selection.kind === 'assets' && selected
        ? `ASSET · ${nameOf(selected)}`
        : selection.kind === 'sounds' && selected
          ? `SOUND · ${nameOf(selected)}`
          : selection.kind === 'buses' && tab === 'mixer' && mixerAsset
            ? `ASSET · ${nameOf(mixerAsset)}`
            : event
              ? `${isMediaEvent(p, event) ? 'BGM' : 'EVENT'} · ${event.uniqueName}`
              : tab === 'mixer' && mixerAsset
                ? `ASSET · ${nameOf(mixerAsset)}`
                : '';

  const canAuditionNow = Boolean(auditionLabel);

  const auditionMixerSource = async () => {
    if (player.isAnyPlaying) {
      player.stop();
      recordCapture('voice', 'STOP', mixerAsset ? nameOf(mixerAsset) : '');
      return;
    }
    if (!mixerAsset) return;
    try {
      const a = mixerAsset;
      player.syncSourceDirection(sourceDirection);
      const routedSound = p.sounds.find((s) => s.type === 'single' && s.assetId === a.uuid);
      if (routedSound) {
        await player.previewSound(p, routedSound, liveSyncs, userVolDb, { sourcePositioning: true, forceLoop: true });
      } else {
        await player.previewRawSource(a.uuid, a.loop ? { ...a.loop, sampleRateHz: a.sampleRateHz } : null, a.trimDb ?? 0, {
          cacheKey: `${a.uuid}:${a.sourceHash}`,
          sourcePositioning: true,
          forceLoop: true,
          asset: a,
          project: p,
        });
      }
      recordCapture('voice', 'AUDITION_ASSET', nameOf(a));
      setStatus(["正在试听 {name}{spatial}", "Auditioning {name}{spatial}", { name: nameOf(a), spatial: ' (3D)' }]);
    } catch (err) {
      recordError(err);
    }
  };

  const toggleSmartAudition = async (forcePlay = false) => {
    const inSpatial = tab === 'spatial';
    const inMixer = tab === 'mixer';
    const targetControlOnlyEvent =
      !inSpatial && selection.kind === 'events' && Boolean(event && isControlOnlyEvent(event));
    if (!forcePlay && player.isAnyPlaying && !targetControlOnlyEvent) {
      player.stop();
      recordCapture('voice', 'STOP', auditionLabel || event?.uniqueName || '');
      return;
    }
    if (inSpatial && (sceneMode !== 'audition' || !previewListenerPlaced)) return;
    try {
      // 0. On Mixer tab with a Bus (or no sound/event) selected -> audition Source Positioning asset
      if (inMixer && (selection.kind === 'buses' || (!selected && !event)) && mixerAsset) {
        await auditionMixerSource();
        return;
      }

      // 1. Selected Audio Asset -> instant LRU-cached direct playback (0 build, 0 busy lock, 0 profiling!)
      const rawAsset = !inSpatial && selection.kind === 'assets' ? (selected as Asset | undefined) : undefined;
      if (rawAsset) {
        const a = rawAsset;
        await player.previewRawSource(a.uuid, a.loop ? { ...a.loop, sampleRateHz: a.sampleRateHz } : null, a.trimDb ?? 0, {
          cacheKey: `${a.uuid}:${a.sourceHash}`,
          asset: a,
        });
        recordCapture('voice', 'AUDITION_ASSET', nameOf(a));
        setStatus(["正在试听 {name}{spatial}", "Auditioning {name}{spatial}", { name: nameOf(a), spatial: '' }]);
        return;
      }

      // 2. Selected Sound / Container -> instant direct container audition (Random/Seq/Layer/Switch/StateOffsets + 3D!)
      if (!inSpatial && selection.kind === 'sounds' && selected) {
        const snd = selected as Sound;
        await player.previewSound(p, snd, liveSyncs, userVolDb);
        recordCapture('voice', 'AUDITION_SOUND', `${nameOf(snd)} (${snd.type})`);
        setStatus(["正在试听 {name}{spatial}", "Auditioning {name}{spatial}", { name: nameOf(snd), spatial: '' }]);
        return;
      }

      // 3. Selected Event -> use compiled Runtime ONLY if explicitly prepared, fresh, and NOT a control-only event
      //    modulating active direct preview voices.
      const auditionEvent = inSpatial ? sceneEvent : event;
      if (!auditionEvent) return;
      const isCtrlOnly = isControlOnlyEvent(auditionEvent);
      if (
        !inSpatial &&
        !(isCtrlOnly && player.rawPreviewPlaying) &&
        player.runtime &&
        build &&
        buildVersion.current === model.version &&
        player.preparedEvent === auditionEvent.uniqueName
      ) {
        player.play(auditionEvent.uniqueName, false, {
          onEmitterRecreated: () => build && pushRuntimeParamsAndBuses(build),
        });
        // Keep Studio UI liveSyncs in sync with immediate Set State / Set RTPC actions executed in compiled runtime
        for (const act of auditionEvent.actions) {
          if ((act.op === 'setState' || act.op === 'setRTPC') && !act.unwired && !act.after && !(act.delayMs && act.delayMs > 0)) {
            setLiveSyncs((prev) => ({ ...prev, [act.parameterId]: act.value }));
          }
        }
        recordCapture('voice', 'POST_EVENT', `${auditionEvent.uniqueName} (Compiled Runtime)`);
        setStatus(["正在播放编译产物 {name}", "Playing compiled runtime {name}", { name: auditionEvent.uniqueName }]);
        return;
      }
      await player.previewEvent(p, auditionEvent, liveSyncs, userVolDb, {
        spatial: inSpatial,
        forceLoop: inSpatial && spatial.loop,
        onError: recordError,
        onSyncChange: (pid, val) => applyLiveSync(pid, val),
        onBusGainChange: (busUuid, gainDb, fadeMs) => pushBusGain(busUuid, gainDb, false, fadeMs),
      });
      recordCapture('voice', 'AUDITION_EVENT', `${auditionEvent.uniqueName}${inSpatial ? ' (3D)' : ''}`);
      setStatus(["正在试听 {name}{spatial}", "Auditioning {name}{spatial}", { name: auditionEvent.uniqueName, spatial: inSpatial ? ' (3D)' : '' }]);
    } catch (err) {
      recordError(err);
    }
  };

  const sync = (fn: () => void) => {
    try {
      fn();
      setTick((v) => v + 1);
    } catch (e) {
      recordError(e);
    }
  };

  const stats = player.runtime?.inspect();
  const stale = Boolean(build && buildVersion.current !== version);
  const isTargetPrepared = Boolean(
    audioReady && !stale && activePrepareTarget && player.preparedEvent === activePrepareTarget.uniqueName,
  );
  const handleState = player.isDirectPaused
    ? 'Paused'
    : player.rawPreviewPlaying
      ? 'Playing'
      : (player.handle?.state() ?? (isTargetPrepared ? 'Prepared' : 'Idle'));
  const isPlaying = player.isAnyPlaying;
  void tick;

  const add = (kind: Kind, type?: Sound['type'] | Param['type']) => {
    if (kind === 'sounds') {
      sync(() => {
        const created = model.createSoundInWorkUnit((type as Sound['type']) ?? 'single');
        if (created) select('sounds', created);
      });
      return;
    }
    if (kind === 'events') {
      sync(() => {
        const created = model.createEventInWorkUnit();
        if (created) select('events', created);
      });
      return;
    }
    if (kind === 'banks') {
      sync(() => {
        const created = model.createBankForWorkUnit();
        if (created) select('banks', created);
      });
      return;
    }
    const uuid = id();
    edit('Add object', (d) => {
      if (kind === 'params') {
        if (type === 'state' || type === 'switch') {
          const prefix = type === 'state' ? 'State_Group' : 'Switch_Group';
          let n = d.params.filter((x) => x.type === type).length + 1;
          while (d.params.some((x) => x.name === `${prefix}_${n}`)) n++;
          d.params.push(
            type === 'state'
              ? {
                  uuid,
                  name: `${prefix}_${n}`,
                  type: 'state',
                  scope: 'global',
                  default: 'None',
                  values: ['None', 'Active'],
                  smoothingMs: 200,
                }
              : {
                  uuid,
                  name: `${prefix}_${n}`,
                  type: 'switch',
                  scope: 'emitter',
                  default: 'Default',
                  values: ['Default', 'Alt'],
                  smoothingMs: 0,
                },
          );
        } else {
          let n = d.params.length + 1;
          while (d.params.some((x) => x.name === `RTPC_${n}`)) n++;
          d.params.push({
            uuid,
            name: `RTPC_${n}`,
            type: 'rtpc',
            scope: 'global',
            default: 0,
            smoothingMs: 80,
            range: { min: 0, max: 100 },
            unit: '%',
            curve: [
              { input: 0, output: -24 },
              { input: 100, output: 0 },
            ],
          });
        }
      }
      if (kind === 'buses') {
        let n = d.buses.length + 1;
        while (d.buses.some((x) => x.name === `Bus_${n}`)) n++;
        d.buses.push({
          uuid,
          name: `Bus_${n}`,
          parentId: d.buses[0].uuid,
          gainDb: 0,
          mute: false,
        });
      }
    });
    if (model.project[kind].some((v) => v.uuid === uuid)) select(kind, uuid);
  };

  const workUnitMenu = (workUnitUuid: string, treeKind: HierarchyKind = 'sounds', explorer: 'A' | 'B' = 'A'): MenuItem[] => {
    const commonTail: MenuItem[] = [
      { label: '', divider: true },
      {
        label: t('新建工作单元文件夹 (WorkUnit)', 'New WorkUnit Folder'),
        onSelect: () => {
          const wuId = model.createWorkUnit();
          setRenaming({ explorer, id: wuId });
        },
      },
      {
        label: t('重命名文件夹', 'Rename Folder'),
        shortcut: 'F2',
        onSelect: () => setRenaming({ explorer, id: workUnitUuid }),
      },
      {
        label: t('删除文件夹（保留内部对象）', 'Delete Folder (Keep Objects)'),
        danger: true,
        onSelect: () => sync(() => model.deleteWorkUnit(workUnitUuid)),
      },
    ];

    if (treeKind === 'events') {
      return [
        {
          label: t('在此工作单元新建事件 (New Event)', 'New Event in WorkUnit'),
          disabled: !p.sounds.length,
          onSelect: () => sync(() => { const u = model.createEventInWorkUnit(workUnitUuid); if (u) select('events', u); }),
        },
        {
          label: t('为此工作单元生成对应 SoundBank', 'Create SoundBank for this WorkUnit'),
          onSelect: () => sync(() => { const u = model.createBankForWorkUnit(workUnitUuid); if (u) select('banks', u); }),
        },
        ...commonTail,
      ];
    }

    if (treeKind === 'banks') {
      return [
        {
          label: t('为此工作单元新建 SoundBank', 'Create SoundBank for this WorkUnit'),
          onSelect: () => sync(() => { const u = model.createBankForWorkUnit(workUnitUuid); if (u) select('banks', u); }),
        },
        ...commonTail,
      ];
    }

    return [
      {
        label: t('导入 WAV / FLAC 到此文件夹…', 'Import WAV / FLAC into Folder…'),
        onSelect: () => importClick(workUnitUuid),
      },
      { label: '', divider: true },
      {
        label: t('新建随机容器 (Random Container)', 'New Random Container'),
        onSelect: () => sync(() => { const u = model.createSoundInWorkUnit('random', workUnitUuid); if (u) select('sounds', u); }),
      },
      {
        label: t('新建序列/播放列表 (Sequence Playlist)', 'New Sequence Playlist'),
        onSelect: () => sync(() => { const u = model.createSoundInWorkUnit('sequence', workUnitUuid); if (u) select('sounds', u); }),
      },
      {
        label: t('新建并列/混层容器 (Layer Container)', 'New Layer Container'),
        onSelect: () => sync(() => { const u = model.createSoundInWorkUnit('layer', workUnitUuid); if (u) select('sounds', u); }),
      },
      {
        label: t('新建条件切换容器 (Switch Container)', 'New Switch Container'),
        onSelect: () => sync(() => { const u = model.createSoundInWorkUnit('switch', workUnitUuid); if (u) select('sounds', u); }),
      },
      { label: '', divider: true },
      {
        label: t('为此工作单元新建 SoundBank', 'Create SoundBank for this WorkUnit'),
        onSelect: () => sync(() => { const u = model.createBankForWorkUnit(workUnitUuid); if (u) select('banks', u); }),
      },
      ...commonTail,
    ];
  };

  const objectMenu = (kind: Kind, item: { uuid: string; [key: string]: unknown }, explorer: 'A' | 'B' = 'A'): MenuItem[] => {
    const items: MenuItem[] = [];
    if (kind === 'assets' || kind === 'sounds') {
      const hasDiscreteParam = p.params.some((pr) => pr.type === 'switch' || pr.type === 'state');
      items.push(
        {
          label: t('包装为随机容器 (Wrap → Random)', 'Wrap in Random Container'),
          onSelect: () => sync(() => { const u = model.wrapInContainer(kind, item.uuid, 'random'); if (u) select('sounds', u); }),
        },
        {
          label: t('包装为序列播放列表 (Wrap → Sequence)', 'Wrap in Sequence Playlist'),
          onSelect: () => sync(() => { const u = model.wrapInContainer(kind, item.uuid, 'sequence'); if (u) select('sounds', u); }),
        },
        {
          label: t('包装为并列混层 (Wrap → Layer)', 'Wrap in Layer Container'),
          onSelect: () => sync(() => { const u = model.wrapInContainer(kind, item.uuid, 'layer'); if (u) select('sounds', u); }),
        },
        {
          label: t('包装为条件切换容器 (Wrap → Switch)', 'Wrap in Switch Container'),
          disabled: !hasDiscreteParam,
          onSelect: () => sync(() => { const u = model.wrapInContainer(kind, item.uuid, 'switch'); if (u) select('sounds', u); }),
        },
        { label: '', divider: true },
      );
    }
    if (kind === 'assets') {
      items.push({
        label: t('创建单声音对象 (Single)', 'Create Single Sound'),
        onSelect: () => sync(() => { const u = model.createSoundForAsset(item.uuid); if (u) select('sounds', u); }),
      });
      if (event) {
        items.push({
          label: t("添加到当前蓝图（{name}）", "Add Play to {name}", { name: event.uniqueName }),
          onSelect: () =>
            sync(() => {
              const idx = model.dropOntoEvent(event.uuid, 'assets', item.uuid);
              select('events', event.uuid);
              if (idx !== null) setSelectedBpNode(idx);
            }),
        });
      }
    }
    if (kind === 'sounds') {
      items.push({
        label: t('创建播放事件 (Event)', 'Create Play Event'),
        onSelect: () => sync(() => { const u = model.createEventForSound(item.uuid); if (u) select('events', u); }),
      });
      if (event) {
        items.push({
          label: t("添加到当前蓝图（{name}）", "Add Play to {name}", { name: event.uniqueName }),
          onSelect: () =>
            sync(() => {
              const idx = model.dropOntoEvent(event.uuid, 'sounds', item.uuid);
              select('events', event.uuid);
              if (idx !== null) setSelectedBpNode(idx);
            }),
        });
      }
    }
    if (kind === 'params') {
      const paramItem = p.params.find((pr) => pr.uuid === item.uuid);
      if (paramItem?.type === 'state') {
        items.push({
          label: t('创建 Set State 事件', 'Create Set State Event'),
          onSelect: () =>
            sync(() => {
              const evId = model.createEventForState(paramItem.uuid, paramItem.values[1] ?? paramItem.default);
              if (evId) select('events', evId);
            }),
        });
        if (event) {
          items.push({
            label: t('添加到当前蓝图（{name}）', 'Add Set State to {name}', { name: event.uniqueName }),
            onSelect: () =>
              sync(() => {
                const idx = model.dropOntoEvent(event.uuid, 'params', paramItem.uuid, paramItem.values[1] ?? paramItem.default);
                select('events', event.uuid);
                if (idx !== null) setSelectedBpNode(idx);
              }),
          });
        }
      } else if (paramItem?.type === 'rtpc' && event) {
        items.push({
          label: t('添加到当前蓝图（{name}）', 'Add Set RTPC to {name}', { name: event.uniqueName }),
          onSelect: () =>
            sync(() => {
              const idx = model.dropOntoEvent(event.uuid, 'params', paramItem.uuid);
              select('events', event.uuid);
              if (idx !== null) setSelectedBpNode(idx);
            }),
        });
      }
    }
    if (kind === 'events') {
      items.push({
        label: t('设为走带试听目标', 'Select in Transport'),
        onSelect: () => {
          setChosenEvent(item.uuid);
          setAudioReady(false);
        },
      });
    }
    if (items.length) items.push({ label: '', divider: true });
    items.push(
      {
        label: t('重命名', 'Rename'),
        shortcut: 'F2',
        onSelect: () => setRenaming({ explorer, id: item.uuid }),
      },
      {
        label: t('复制对象', 'Duplicate'),
        shortcut: '⌘D',
        onSelect: () => sync(() => { const created = model.duplicate(kind, item.uuid); if (created) select(kind, created); }),
      },
      {
        label: t('复制 UUID', 'Copy UUID'),
        onSelect: () => {
          void navigator.clipboard?.writeText(item.uuid);
          setStatus(['已复制 UUID', 'Copied UUID']);
        },
      },
      { label: '', divider: true },
      {
        label: t('删除对象', 'Delete'),
        shortcut: '⌫',
        danger: true,
        onSelect: () => removeObject(kind, item.uuid),
      },
    );
    return items;
  };

  const syncValueMenu = (paramItem: Param, val: string): MenuItem[] => {
    if (paramItem.type === 'rtpc') return [];
    const items: MenuItem[] = [
      {
        label: paramItem.type === 'state' ? t('立即激活此状态', 'Activate State Live') : t('立即切换此值', 'Activate Switch Live'),
        onSelect: () => applyLiveSync(paramItem.uuid, val),
      },
      {
        label: t('设为默认值', 'Set as Default'),
        disabled: paramItem.default === val,
        onSelect: () =>
          edit('Default value', (d) => {
            const target = d.params.find((v) => v.uuid === paramItem.uuid);
            if (target && target.type !== 'rtpc') target.default = val;
          }),
      },
    ];
    if (paramItem.type === 'state') {
      items.push(
        { label: '', divider: true },
        {
          label: t('创建 Set State 事件（{val}）', 'Create Set State Event ({val})', { val }),
          onSelect: () =>
            sync(() => {
              const evId = model.createEventForState(paramItem.uuid, val);
              if (evId) select('events', evId);
            }),
        },
      );
      if (event) {
        items.push({
          label: t('添加到当前蓝图（{name}）', 'Add Set State to {name}', { name: event.uniqueName }),
          onSelect: () =>
            sync(() => {
              const idx = model.dropOntoEvent(event.uuid, 'params', paramItem.uuid, val);
              select('events', event.uuid);
              if (idx !== null) setSelectedBpNode(idx);
            }),
        });
      }
    }
    items.push(
      { label: '', divider: true },
      {
        label: paramItem.type === 'state' ? t('移除此状态', 'Remove State') : t('移除此切换值', 'Remove Switch'),
        danger: true,
        disabled: paramItem.values.length <= 1,
        onSelect: () =>
          sync(() => {
            model.removeDiscreteValue(paramItem.uuid, val);
            if (liveSyncs[paramItem.uuid] === val) {
              const updated = model.project.params.find((pr) => pr.uuid === paramItem.uuid);
              if (updated && updated.type !== 'rtpc') {
                setLiveSyncs((prev) => ({ ...prev, [paramItem.uuid]: updated.default }));
              }
            }
          }),
      },
    );
    return items;
  };

  const handleValidate = () =>
    void run(async () => {
      const r = await call<{ valid: boolean; issues: { code: string; path: string; detail: string }[] }>(
        'project_validate',
        { project: p },
      );
      if (!r.valid) {
        r.issues.forEach((v) => recordError(`${v.code} ${v.path}: ${v.detail}`));
      } else {
        setStatus(['工程 Schema 校验通过（0 错误）', 'Project schema validation passed (0 issues)']);
      }
    });

  const handleConvertChannels = (targetAsset: Asset, targetChannels: 1 | 2) =>
    run(async () => {
      const epoch = projectEpoch.current;
      player.stop();
      const mode = targetChannels === 1 ? channelMixMode : 'dualMono';
      const converted = await call<ConvertedChannels>('media_convert_channels', {
        path: targetAsset.path,
        source_hash: targetAsset.sourceHash,
        target_channels: targetChannels,
        mode,
      });
      if (epoch !== projectEpoch.current) throw new Error('STALE_REVISION');
      model.applyAssetChannelConversion(targetAsset, converted);
      setStatus(
        targetChannels === 1
          ? t('已转换为单声道（1ch · 支持 ⌘Z 撤销）', 'Converted to Mono (1ch · Undoable with ⌘Z)')
          : t('已转换为立体声（2ch · 支持 ⌘Z 撤销）', 'Converted to Stereo (2ch · Undoable with ⌘Z)'),
      );
    });

  const enableSpatialForEvent = (ev: Event) => {
    const linked = eventAssets(p, ev).filter((a) => a.playbackMode !== 'media' && !a.spatial);
    if (!linked.length) return;
    player.stop();
    edit('Enable 3D spatial audio', (draft) => {
      for (const item of linked) {
        const found = draft.assets.find((a) => a.uuid === item.uuid);
        if (found && found.playbackMode !== 'media') found.spatial = true;
      }
    });
    setStatus(['已为该事件关联素材开启 3D 空间音频', 'Enabled 3D spatial audio for linked event assets']);
  };

  const renderContent = (): ReactNode => {
    if (tab === 'source' && asset) {
      const lic = p.licenses?.find((l) => l.id === asset.licenseRef);
      const durSec = asset.frames / asset.sampleRateHz;
      const parentContainers = parentContainersOfSound(p, sourceSound?.uuid);
      const hasDiscreteParam = p.params.some((pr) => pr.type === 'switch' || pr.type === 'state');
      const joinableContainers = p.sounds.filter(
        (s) =>
          (s.type === 'random' || s.type === 'sequence' || s.type === 'layer') &&
          (!sourceSound || !s.children.includes(sourceSound.uuid)),
      );
      const selectedJoinContainer =
        joinableContainers.find((c) => c.uuid === addToContainerId)?.uuid ?? joinableContainers[0]?.uuid ?? '';
      const wrapTargetKind: 'assets' | 'sounds' = sourceSound ? 'sounds' : 'assets';
      const wrapTargetUuid = sourceSound ? sourceSound.uuid : asset.uuid;
      const isMedia = asset.playbackMode === 'media';
      return (
        <>
          <div className="editor-heading">
            <div>
              <small>{t('音频源 / 无损素材与容器入口', 'AUDIO SOURCE / LOSSLESS ASSET & CONTAINERS')}</small>
              <h1>{nameOf(sourceSound ?? asset)}</h1>
            </div>
            <div className="button-row">
              <button
                className={`btn compact ${player.rawPreviewPlaying ? 'danger' : 'blue'}`}
                onClick={() =>
                  void (async () => {
                    try {
                      if (player.rawPreviewPlaying) {
                        player.stopRawPreview();
                        setStatus(['已停止原始源试听', 'Stopped raw source preview']);
                      } else {
                        await player.previewRawSource(
                          asset.uuid,
                          asset.loop ? { ...asset.loop, sampleRateHz: asset.sampleRateHz } : null,
                          asset.trimDb ?? 0,
                          { cacheKey: `${asset.uuid}:${asset.sourceHash}`, asset },
                        );
                        setStatus(['正在试听原始无损源 (A/B 对比)', 'Previewing raw lossless source (A/B)']);
                      }
                    } catch (e) {
                      recordError(e);
                    }
                  })()
                }
              >
                {player.rawPreviewPlaying ? <IconStop size={12} /> : <IconPlay size={12} />}
                {player.rawPreviewPlaying ? t('停止源试听', 'Stop Preview') : t('试听原始无损源 (A/B)', 'Preview Raw Source')}
              </button>
              <span className={`chip ${asset.spatial ? 'blue' : ''}`}>{asset.spatial ? '3D' : '2D'}</span>
              <span className="chip">{asset.channels === 2 ? 'STEREO' : 'MONO'}</span>
              <span className="chip blue">{isMedia ? 'MEDIA BGM' : 'BUFFER'}</span>
            </div>
          </div>

          <div className="metadata">
            <div>{t('时长', 'Duration')}<strong>{durSec.toFixed(3)} s</strong></div>
            <div>{t('采样率', 'Sample rate')}<strong>{asset.sampleRateHz / 1000} kHz</strong></div>
            <div>{t('声道', 'Channels')}<strong>{asset.channels === 2 ? '2 · Stereo' : '1 · Mono'}</strong></div>
            <div>{t('源 PCM 估算', 'Source PCM')}<strong>{formatSize(asset.frames * asset.channels * 4)}</strong></div>
          </div>

          <section className="section">
            <div className="section-title">
              <h3>{t('音频源波形', 'Audio Source Waveform')}</h3>
              <span className="muted">
                {asset.loop
                  ? t('可直接拖动蓝色 Loop 边界线调整无缝循环区间', 'Drag blue Loop markers to adjust seamless loop region')
                  : t('Rust 峰值缓存 · 非完整 PCM IPC', 'Rust peak cache · no full PCM IPC')}
              </span>
            </div>
            <Waveform
              peaks={peaks}
              loop={asset.loop}
              totalFrames={asset.frames}
              onLoopChange={(next) => update('assets', asset.uuid, { loop: next })}
            />
            <div className="wave-ruler">
              <span>00:00.00</span>
              <span>{(durSec / 2).toFixed(2)}s</span>
              <span>{durSec.toFixed(2)}s</span>
            </div>
          </section>

          {/* Direct Container Setup inside Audio Source (no separate Hierarchy tab confusion!) */}
          <section className="section source-container-card">
            <div className="section-title">
              <h3>
                <IconLayers size={13} style={{ verticalAlign: '-2px', marginRight: 6 }} />
                {t('容器编组（直接在音频源设置容器）', 'Container Grouping (Set Container Directly)')}
              </h3>
              {parentContainers.length > 0 ? (
                <span className="chip blue">
                  {t('已加入 {count} 个容器', 'In {count} containers', { count: parentContainers.length })}
                </span>
              ) : (
                <span className="muted">{t('独立音频源', 'Standalone audio source')}</span>
              )}
            </div>

            {parentContainers.length > 0 && (
              <div className="source-parent-containers">
                <span className="muted">{t('所属容器：', 'Parent containers:')}</span>
                {parentContainers.map((parent) => (
                  <button
                    key={parent.uuid}
                    type="button"
                    className="btn compact source-parent-pill"
                    onClick={() => select('sounds', parent.uuid)}
                  >
                    <span className={`wwise-badge ${parent.type}`}>
                      {parent.type === 'random'
                        ? 'RND'
                        : parent.type === 'sequence'
                          ? 'SEQ'
                          : parent.type === 'layer'
                            ? 'LYR'
                            : 'SW'}
                    </span>
                    <span>{nameOf(parent)}</span>
                    <IconArrowUpRight size={11} />
                  </button>
                ))}
              </div>
            )}

            <div className="source-container-actions">
              <div className="button-row">
                <button
                  type="button"
                  className="btn compact"
                  disabled={isMedia}
                  onClick={() =>
                    sync(() => {
                      const created = model.wrapInContainer(wrapTargetKind, wrapTargetUuid, 'random');
                      if (created) select('sounds', created);
                    })
                  }
                >
                  <IconRandom size={12} /> {t('设为随机容器', 'Wrap in Random')}
                </button>
                <button
                  type="button"
                  className="btn compact"
                  disabled={isMedia}
                  onClick={() =>
                    sync(() => {
                      const created = model.wrapInContainer(wrapTargetKind, wrapTargetUuid, 'sequence');
                      if (created) select('sounds', created);
                    })
                  }
                >
                  <IconSequence size={12} /> {t('设为序列容器', 'Wrap in Sequence')}
                </button>
                <button
                  type="button"
                  className="btn compact"
                  disabled={isMedia}
                  onClick={() =>
                    sync(() => {
                      const created = model.wrapInContainer(wrapTargetKind, wrapTargetUuid, 'layer');
                      if (created) select('sounds', created);
                    })
                  }
                >
                  <IconParallel size={12} /> {t('设为混层容器', 'Wrap in Layer')}
                </button>
                <button
                  type="button"
                  className="btn compact"
                  disabled={isMedia || !hasDiscreteParam}
                  title={
                    !hasDiscreteParam
                      ? t('请先在游戏同步中创建一个 Switch 或 State 参数', 'Create a Switch or State parameter first')
                      : undefined
                  }
                  onClick={() =>
                    sync(() => {
                      const created = model.wrapInContainer(wrapTargetKind, wrapTargetUuid, 'switch');
                      if (created) select('sounds', created);
                    })
                  }
                >
                  <IconSwitch size={12} /> {t('设为切换容器', 'Wrap in Switch')}
                </button>
              </div>

              {!isMedia && joinableContainers.length > 0 && (
                <div className="source-join-row">
                  <select
                    aria-label={t('选择已有容器', 'Existing container')}
                    value={selectedJoinContainer}
                    onChange={(e) => setAddToContainerId(e.target.value)}
                  >
                    {joinableContainers.map((c) => (
                      <option key={c.uuid} value={c.uuid}>
                        {nameOf(c)} ({soundTypeLabel(t, c.type)})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="btn compact blue"
                    disabled={!selectedJoinContainer}
                    onClick={() => {
                      if (!selectedJoinContainer) return;
                      sync(() => {
                        model.dropOntoContainer(selectedJoinContainer, wrapTargetKind, wrapTargetUuid);
                        setStatus(['已将该音频源加入所选容器', 'Added audio source to container']);
                      });
                    }}
                  >
                    <IconPlus size={12} /> {t('加入已有容器', 'Add to Container')}
                  </button>
                </div>
              )}
            </div>

            {isMedia && (
              <p className="muted" style={{ fontSize: 10.5 }}>
                {t(
                  'Media 长音乐不参与 Buffer 容器编组；如需加入容器请将加载模式切换为 resident 或 on-demand。',
                  'Media BGM cannot be grouped into Buffer containers; switch load policy to resident or on-demand first.',
                )}
              </p>
            )}
          </section>

          <div className="two-columns">
            <section className="section">
              <div className="section-title">
                <h3>{t('播放、路由与循环', 'Playback, Routing & Loop')}</h3>
                {asset.loop && (
                  <button
                    className="btn compact"
                    onClick={() => update('assets', asset.uuid, { loop: { startFrame: 0, endFrame: asset.frames } })}
                  >
                    {t('全长循环', 'Full Loop')}
                  </button>
                )}
              </div>
              <Select
                label={t('加载与播放模式', 'Load & Playback Policy')}
                value={asset.loadPolicy}
                onChange={(v) =>
                  sync(() => model.setAssetLoadPolicy(asset.uuid, v as 'resident' | 'on-demand' | 'media'))
                }
              >
                <option value="resident">{t('resident · 常驻 Buffer (SFX / 短循环 / 分段音乐)', 'resident · Resident Buffer (SFX / Loops)')}</option>
                <option value="on-demand">{t('on-demand · 按需 Buffer (可入随机/序列容器)', 'on-demand · On-Demand Buffer (Containers)')}</option>
                <option value="media">{t('media · 长音乐 BGM (直放/Blob · 不整曲解码 PCM)', 'media · Long Music BGM (Direct/Blob · No full PCM)')}</option>
              </Select>
              {sourceSound && (
                <div className="three-columns source-routing-row">
                  <Select
                    label={t('输出 Bus', 'Output Bus')}
                    value={sourceSound.busId ?? ''}
                    onChange={(v) =>
                      edit('Sound bus', (d) => {
                        const s = d.sounds.find((item) => item.uuid === sourceSound.uuid);
                        if (!s) return;
                        if (!v) delete s.busId;
                        else s.busId = v;
                      })
                    }
                  >
                    <option value="">{t('继承事件 Bus', 'Inherit Bus')}</option>
                    {p.buses.map((b) => (
                      <option key={b.uuid} value={b.uuid}>
                        {b.name}
                      </option>
                    ))}
                  </Select>
                  <NumberField
                    label={t('最大声部', 'Max Voices')}
                    value={sourceSound.maxInstances ?? 8}
                    min={1}
                    max={256}
                    onChange={(v) => update('sounds', sourceSound.uuid, { maxInstances: Math.max(1, Math.round(v)) })}
                  />
                  <NumberField
                    label={t('冷却', 'Cooldown')}
                    value={sourceSound.cooldownMs ?? 0}
                    min={0}
                    max={60000}
                    unit="ms"
                    onChange={(v) => update('sounds', sourceSound.uuid, { cooldownMs: Math.max(0, Math.round(v)) })}
                  />
                </div>
              )}
              <label className="check">
                <input
                  type="checkbox"
                  checked={Boolean(asset.loop)}
                  disabled={isMedia}
                  onChange={(e) =>
                    update('assets', asset.uuid, {
                      loop: e.target.checked ? { startFrame: 0, endFrame: asset.frames } : null,
                    })
                  }
                />
                {isMedia
                  ? t('Media 长音乐请在事件蓝图 Play 节点设置普通循环', 'For Media BGM, enable Ordinary Loop on the Event Play node')
                  : t('启用采样级短 Loop（构建时自动保留无损 PCM）', 'Enable sample-accurate short Loop (builds as PCM)')}
              </label>
              {asset.loop && (
                <div className="two-columns">
                  <NumberField
                    label={t('起始采样帧', 'Start frame')}
                    unit={`${((asset.loop.startFrame / asset.sampleRateHz) * 1000).toFixed(1)} ms`}
                    value={asset.loop.startFrame}
                    min={0}
                    max={asset.loop.endFrame - 1}
                    onChange={(v) => update('assets', asset.uuid, { loop: { ...asset.loop!, startFrame: v } })}
                  />
                  <NumberField
                    label={t('结束采样帧', 'End frame')}
                    unit={`${((asset.loop.endFrame / asset.sampleRateHz) * 1000).toFixed(1)} ms`}
                    value={asset.loop.endFrame}
                    min={asset.loop.startFrame + 1}
                    max={asset.frames}
                    onChange={(v) => update('assets', asset.uuid, { loop: { ...asset.loop!, endFrame: v } })}
                  />
                </div>
              )}
            </section>

            <section className="section">
              <div className="section-title">
                <h3>{t('3D 空间化与声道格式', '3D Spatial & Channel Format')}</h3>
                <span className={`chip ${asset.spatial ? 'blue' : ''}`}>
                  {asset.spatial ? t('3D 空间资产', '3D Spatial Asset') : t('2D 默认音频', '2D Default Audio')}
                </span>
              </div>
              <label className="check spatial-asset-toggle">
                <input
                  type="checkbox"
                  checked={Boolean(asset.spatial)}
                  disabled={asset.playbackMode === 'media'}
                  onChange={(e) => sync(() => model.setAssetSpatial(asset.uuid, e.target.checked))}
                />
                <span>
                  {asset.playbackMode === 'media'
                    ? t('Media 长音乐仅支持 2D 播放（切换为 Buffer 后可开启 3D）', 'Media BGM is 2D-only (switch load policy to Buffer to enable 3D)')
                    : t('启用 3D 空间音频（开启后才作为 3D 资产，关闭则默认 2D 播放）', 'Enable 3D Spatial Audio (default 2D when disabled)')}
                </span>
              </label>
              {asset.spatial && asset.channels === 2 && (
                <p className="muted spatial-mono-tip">
                  {t('3D 点声源推荐使用单声道（1ch）以获得清晰方位感并节省 50% PCM 内存。', 'Mono (1ch) is recommended for 3D point sources for crisp localization and 50% less PCM memory.')}
                </p>
              )}
              <div className="channel-convert-row">
                {asset.channels === 2 ? (
                  <>
                    <Select
                      label={t('混缩方式', 'Downmix mode')}
                      value={channelMixMode}
                      onChange={(v) => setChannelMixMode(v as 'average' | 'left' | 'right')}
                    >
                      <option value="average">{t('平均混缩 (L+R)/2', 'Average (L+R)/2')}</option>
                      <option value="left">{t('仅左声道 (L)', 'Left channel only (L)')}</option>
                      <option value="right">{t('仅右声道 (R)', 'Right channel only (R)')}</option>
                    </Select>
                    <button
                      type="button"
                      className="btn compact blue"
                      disabled={busy}
                      onClick={() => void handleConvertChannels(asset, 1)}
                    >
                      {t('转为单声道 (Mono)', 'Convert to Mono')}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="btn compact blue"
                    disabled={busy}
                    onClick={() => void handleConvertChannels(asset, 2)}
                  >
                    {t('转为立体声 (Stereo · 双单声道)', 'Convert to Stereo (Dual Mono)')}
                  </button>
                )}
              </div>
              <p className="muted" style={{ fontSize: 10.5 }}>
                {t('无损声道转换会保留原文件并支持 ⌘Z 一键撤销。', 'Lossless conversion preserves the original file and supports instant ⌘Z Undo.')}
              </p>
            </section>
          </div>

          <section className="section">
            <h3>{t('素材许可与署名', 'Source Rights & Attribution')}</h3>
            <div className="two-columns">
              <Select
                label={t('许可状态', 'Rights status')}
                value={lic?.rights ?? 'unreviewed'}
                onChange={(v) =>
                  edit('Source rights', (d) => {
                    const l = d.licenses?.find((item) => item.id === asset.licenseRef);
                    if (l) l.rights = v as 'unreviewed' | 'redistributable' | 'prohibited';
                  })
                }
              >
                <option value="unreviewed">{t('未审核', 'Unreviewed')}</option>
                <option value="redistributable">{t('已确认可分发', 'Redistributable')}</option>
                <option value="prohibited">{t('禁止分发', 'Prohibited')}</option>
              </Select>
              <TextField
                label={t('署名 / 许可来源', 'Credit / License source')}
                value={lic?.source || '—'}
                onChange={(v) =>
                  edit('License source', (d) => {
                    const l = d.licenses?.find((item) => item.id === asset.licenseRef);
                    if (l) l.source = v;
                  })
                }
              />
            </div>
          </section>

          <div className="source-path">
            <code>{asset.path}</code>
            <button
              className="btn compact"
              onClick={() => {
                relink.current = asset.uuid;
                importClick();
              }}
            >
              {t('重新定位', 'Relink')}
            </button>
          </div>
        </>
      );
    }

    if (tab === 'event' && event) {
      const wiredCount = event.actions.filter((a) => !(a.op !== 'delay' && a.unwired)).length;
      const unwiredCount = event.actions.length - wiredCount;
      return (
        <>
          <div className="editor-heading compact-bp-bar">
            <div className="compact-bp-title">
              <span className="compact-bp-icon">
                <IconBolt size={13} />
              </span>
              <h1>{event.uniqueName}</h1>
              <span className="chip">{t("节点：{count}", "Nodes: {count}", { count: event.actions.length })}</span>
              {unwiredCount > 0 ? (
                <span className="chip warn">{t("未连接：{count}", "Unwired: {count}", { count: unwiredCount })}</span>
              ) : (
                <span className="chip blue">{t("已连接：{count}", "Wired: {count}", { count: wiredCount })}</span>
              )}
            </div>
            <button className="btn compact" onClick={() => add('events')}>
              <IconPlus size={12} /> {t("事件", "Event")}
            </button>
          </div>
          <UeEventBlueprint
            event={event}
            project={p}
            isPlaying={isPlaying && (player.activeDirectEvent === event.uniqueName || player.preparedEvent === event.uniqueName)}
            selectedNode={selectedBpNode !== null && selectedBpNode < event.actions.length ? selectedBpNode : null}
            onSelectNode={setSelectedBpNode}
            t={t}
            onEdit={edit}
            onSelectObject={select}
            onDropObject={(k, uuid, stateValue) => {
              try {
                const created = model.dropOntoEvent(event.uuid, k, uuid, stateValue);
                setTick((v) => v + 1);
                return created;
              } catch (e) {
                recordError(e);
                return null;
              }
            }}
            onRewireSound={(idx, targetId) => sync(() => model.rewirePlayAction(event.uuid, idx, targetId))}
            onRewireTrigger={(targetIdx, source) => sync(() => model.rewireEventTrigger(event.uuid, targetIdx, source))}
            onDisconnectOutput={(source) => sync(() => model.disconnectOutputPin(event.uuid, source))}
            onInsertWired={(op, source) => {
              try {
                const created = model.insertEventActionWired(event.uuid, op, source);
                setTick((v) => v + 1);
                return created;
              } catch (e) {
                recordError(e);
                return null;
              }
            }}
            onChangeActionType={(idx, nextMode) => sync(() => model.convertEventActionType(event.uuid, idx, nextMode))}
            onDeleteAction={(idx) => sync(() => model.deleteEventAction(event.uuid, idx))}
            onOpenMenu={openMenu}
            onWireSelectionChange={setSelectedBpWire}
          />
        </>
      );
    }

    if (tab === 'containers' && sound) {
      return (
        <SoundEditor
          sound={sound}
          project={p}
          edit={edit}
          t={t}
          add={(type) => add('sounds', type)}
          onConvertContainerType={(nextType) => sync(() => model.convertContainerType(sound.uuid, nextType))}
          onDropObject={(k, uuid) => sync(() => model.dropOntoContainer(sound.uuid, k, uuid))}
          onReorderChild={(from, to) => sync(() => model.reorderContainerChild(sound.uuid, from, to))}
          onSelectObject={select}
          onOpenBindings={() => setTab('sound-bindings')}
        />
      );
    }

    if (tab === 'sound-bindings' && sound) {
      return (
        <SoundBindingsEditor
          sound={sound}
          project={p}
          edit={edit}
          liveSyncs={liveSyncs}
          onApplySync={applyLiveSync}
          onSelectObject={select}
          onAddParam={(paramType) => add('params', paramType)}
          onAttachStateGroup={(stateParamUuid) => sync(() => model.attachStateGroupToSound(sound.uuid, stateParamUuid))}
          onDetachStateGroup={(stateParamUuid) => sync(() => model.detachStateGroupFromSound(sound.uuid, stateParamUuid))}
          onSetStateOffset={(stateParamUuid, stateValue, gainDb) =>
            sync(() => model.setSoundStateGainOffset(sound.uuid, stateParamUuid, stateValue, gainDb))
          }
          t={t}
        />
      );
    }

    if (tab === 'rtpc') {
      return (
        <ParameterEditor
          param={param}
          project={p}
          edit={edit}
          t={t}
          add={(type) => add('params', type)}
          liveSyncs={liveSyncs}
          onApplySync={applyLiveSync}
          onSelectObject={select}
          onAddDiscreteValue={(paramUuid, val) => sync(() => model.addDiscreteValue(paramUuid, val))}
          onRenameDiscreteValue={(paramUuid, oldVal, nextVal) =>
            sync(() => {
              const renamed = model.renameDiscreteValue(paramUuid, oldVal, nextVal);
              if (renamed && liveSyncs[paramUuid] === oldVal) {
                setLiveSyncs((prev) => ({ ...prev, [paramUuid]: renamed }));
              }
            })
          }
          onRemoveDiscreteValue={(paramUuid, val) =>
            sync(() => {
              model.removeDiscreteValue(paramUuid, val);
              if (liveSyncs[paramUuid] === val) {
                const updated = model.project.params.find((pr) => pr.uuid === paramUuid);
                if (updated && updated.type !== 'rtpc') {
                  setLiveSyncs((prev) => ({ ...prev, [paramUuid]: updated.default }));
                }
              }
            })
          }
          onAttachStateGroup={(soundUuid, stateParamUuid) =>
            sync(() => model.attachStateGroupToSound(soundUuid, stateParamUuid))
          }
          onDetachStateGroup={(soundUuid, stateParamUuid) =>
            sync(() => model.detachStateGroupFromSound(soundUuid, stateParamUuid))
          }
          onSetStateOffset={(soundUuid, stateParamUuid, stateValue, gainDb) =>
            sync(() => model.setSoundStateGainOffset(soundUuid, stateParamUuid, stateValue, gainDb))
          }
          onCreateStateEvent={(paramUuid, val) =>
            sync(() => {
              const evId = model.createEventForState(paramUuid, val);
              if (evId) select('events', evId);
            })
          }
          runtimeActive={Boolean(player.runtime)}
          onOpenMenu={openMenu}
        />
      );
    }

    if (tab === 'mixer') {
      return (
        <div className="mixer-workspace">
          <div className="editor-heading compact-bp-bar">
            <div className="compact-bp-title">
              <span className="compact-bp-icon">
                <IconMixer size={13} />
              </span>
              <h1>{t('混音台', 'Mixer')}</h1>
              <span className="chip">{p.buses.length} {t('总线', 'Bus')}</span>
            </div>
            <div className="button-row">
              <div className="mixer-header-meter">
                <span className="mixer-header-meter-label">{t('监听输出', 'Monitor output')}</span>
                <LevelMeter player={player} active={isPlaying} name={t('监听输出', 'Monitor output')} t={t} />
              </div>
              <button className="btn compact" onClick={() => add('buses')}>
                <IconPlus size={13} /> {t("总线", "Bus")}
              </button>
            </div>
          </div>

          <div className="mixer">
            {p.buses.map((bus) => {
              const isBusSelected = selection.kind === 'buses' && selection.id === bus.uuid;
              return (
                <div
                  className={`mixer-strip ${isBusSelected ? 'selected' : ''}`}
                  key={bus.uuid}
                  onClick={() => setSelection({ kind: 'buses', id: bus.uuid })}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setSelection({ kind: 'buses', id: bus.uuid });
                    openMenu(e.clientX, e.clientY, objectMenu('buses', bus));
                  }}
                >
                  <div className="mixer-strip-head">
                    <strong>{bus.name}</strong>
                    <span className="mixer-bus-route">{p.buses.find((b) => b.uuid === bus.parentId)?.name ?? 'OUTPUT'}</span>
                  </div>
                  <div className="mixer-strip-controls">
                    <LevelMeter player={player} active={isPlaying} bus={bus.uuid} name={bus.name} vertical t={t} />
                    <BusFader
                      name={bus.name}
                      gainDb={bus.gainDb}
                      onPreview={(db) => pushBusGain(bus.uuid, db, bus.mute)}
                      onCommit={(db) => {
                        update('buses', bus.uuid, { gainDb: db });
                        pushBusGain(bus.uuid, db, bus.mute);
                      }}
                    />
                  </div>
                  <div className="mixer-strip-footer">
                    <NumberField
                      label={t('音量增益', 'Gain')}
                      value={bus.gainDb}
                      min={-120}
                      max={24}
                      step={0.5}
                      unit="dB"
                      onChange={(v) => {
                        update('buses', bus.uuid, { gainDb: v });
                        pushBusGain(bus.uuid, v, bus.mute);
                      }}
                    />
                    <button
                      className={`btn compact ${bus.mute ? 'danger' : ''}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        const nextMute = !bus.mute;
                        update('buses', bus.uuid, { mute: nextMute });
                        pushBusGain(bus.uuid, bus.gainDb, nextMute);
                      }}
                    >
                      {bus.mute ? t('已静音', 'MUTED') : t('静音', 'Mute')}
                    </button>
                    {bus.parentId && (
                      <Select
                        label={t('父 Bus', 'Parent Bus')}
                        value={bus.parentId}
                        onChange={(v) => {
                          if (wouldCreateBusCycle(p.buses, bus.uuid, v)) {
                            recordError(new Error('Cyclic Bus parent routing is not allowed'));
                            return;
                          }
                          update('buses', bus.uuid, { parentId: v });
                        }}
                      >
                        {p.buses
                          .filter((b) => !wouldCreateBusCycle(p.buses, bus.uuid, b.uuid))
                          .map((b) => (
                            <option key={b.uuid} value={b.uuid}>
                              {b.name}
                            </option>
                          ))}
                      </Select>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <section className="positioning-tools" aria-label={t('素材定位试听', 'Source Positioning Preview')}>
            <div className="positioning-tools-head">
              <h2>{t('素材定位试听', 'Source Positioning Preview')}</h2>
              <span className="muted">
                {t('用耳机试听素材在听者周围的方位。试听采用固定距离，设置仅在 Studio 中生效。', 'Use headphones to preview the source direction around the listener at a fixed distance. These settings apply only in Studio.')}
              </span>
            </div>
            <div className="source-position-grid">
              <div className="source-position-controls">
                <Select label={t('音频素材', 'Audio asset')} value={mixerAsset?.uuid ?? ''} onChange={(uuid) => {
                  player.stop();
                  setMixerAssetId(uuid);
                }}>
                  {!mixerAsset && <option value="">{t('没有可进行定位试听的素材', 'No audio assets available for positioning')}</option>}
                  {mixerAssets.map((item) => <option key={item.uuid} value={item.uuid}>{nameOf(item)}</option>)}
                </Select>
                {mixerAsset && (
                  <>
                    <div className="positioning-fields">
                      <NumberField
                        label={t('方位角', 'Azimuth')}
                        value={sourceDirection.azimuth}
                        min={-180}
                        max={180}
                        step={1}
                        unit="°"
                        onChange={(azimuth) => setSourceDirection({ ...sourceDirection, azimuth })}
                      />
                      <NumberField
                        label={t('仰角', 'Elevation')}
                        value={sourceDirection.elevation}
                        min={-90}
                        max={90}
                        step={1}
                        unit="°"
                        onChange={(elevation) => setSourceDirection({ ...sourceDirection, elevation })}
                      />
                    </div>
                    <div className="button-row">
                      <button className={`btn compact ${isPlaying ? 'danger' : 'primary'}`} onClick={() => void auditionMixerSource()}>
                        {isPlaying ? t('停止试听', 'Stop Audition') : t('试听素材定位', 'Audition Source Position')}
                      </button>
                      <button className="btn compact" onClick={() => setSourceDirection(CENTER_SOURCE)}>
                        {t('复位位置', 'Reset Position')}
                      </button>
                    </div>
                  </>
                )}
              </div>
              {mixerAsset && <SourceDirectionPad direction={sourceDirection} onChange={setSourceDirection} t={t} />}
            </div>
          </section>
        </div>
      );
    }

    if (tab === 'bank') {
      return (
        <BankEditor
          bank={bank}
          project={p}
          codec={codec}
          edit={edit}
          t={t}
          add={() => add('banks')}
          build={build}
          job={job}
          onDropObject={(k, uuid) => {
            if (!bank) return;
            sync(() => {
              if (k === 'workUnit') model.addWorkUnitEventsToBank(bank.uuid, uuid);
              else model.dropOntoBank(bank.uuid, k, uuid);
            });
          }}
          onSelectObject={select}
        />
      );
    }

    if (tab === 'spatial') {
      return (
        <>
          <div className="editor-heading compact-bp-bar compact-spatial-bar">
            <div className="compact-bp-title">
              <span className="compact-bp-icon">
                <IconCube size={13} />
              </span>
              <h1>{sceneMode === 'game' ? t('游戏对象', 'Game Objects') : t('游戏场景 3D 试听', 'Game Scene 3D Audition')}</h1>
              <div className="segmented-pills" role="group" aria-label={t('空间试听模式', 'Spatial workspace mode')}>
                <button
                  type="button"
                  className={sceneMode === 'game' ? 'active' : ''}
                  aria-pressed={sceneMode === 'game'}
                  onClick={() => { player.stop(); setSceneMode('game'); }}
                >
                  {t('游戏对象', 'Game Objects')}
                </button>
                <button
                  type="button"
                  className={sceneMode === 'audition' ? 'active' : ''}
                  aria-pressed={sceneMode === 'audition'}
                  onClick={() => setSceneMode('audition')}
                >
                  {t('事件试听', 'Event Audition')}
                </button>
              </div>
            </div>
            {sceneMode === 'audition' && (
              <span className="chip blue">{spatial.model === 'hrtf' ? 'HRTF · Binaural 3D' : 'Equalpower · Stereo Pan'}</span>
            )}
          </div>

          {sceneMode === 'game' ? (
            <GameObjectView
              t={t}
              {...(!native && build ? { previewUrl: assetURL(`build/${build.buildId}/index.html`) } : {})}
            />
          ) : (
            <SpatialView
              player={player}
              spatial={spatial}
              listenerPlaced={previewListenerPlaced}
              isPlaying={isPlaying}
              targetLabel={sceneEvent?.uniqueName}
              targetIsSpatial={sceneEventHas3D}
              onEnableTargetSpatial={sceneEvent ? () => enableSpatialForEvent(sceneEvent) : undefined}
              eventPicker={
                <Select
                  label={t('场景事件', 'Scene Event')}
                  value={sceneEvent?.uuid ?? ''}
                  onChange={(uuid) => {
                    player.stop();
                    setSceneEventId(uuid);
                  }}
                >
                  {!sceneEvent && <option value="">{t('没有可用于 3D 试听的事件', 'No events available for 3D audition')}</option>}
                  {sceneEvents.map((item) => (
                    <option key={item.uuid} value={item.uuid}>
                      {item.uniqueName}
                    </option>
                  ))}
                </Select>
              }
              onChange={updateSpatial}
              onTogglePlay={() => void toggleSmartAudition()}
              t={t}
              rtpcPanel={sceneRtpc && (
                <section className="section scene-rtpc">
                  <div className="spatial-toolbar">
                    <Select label={t('RTPC 曲线', 'RTPC curve')} value={sceneRtpc.uuid} onChange={setSceneRtpcId}>
                      {sceneRtpcs.map((item) => <option key={item.uuid} value={item.uuid}>{item.name}</option>)}
                    </Select>
                    <button className="btn compact" onClick={() => select('params', sceneRtpc.uuid)}>
                      {t('参数与曲线', 'Parameter & Curve')}
                    </button>
                  </div>
                  <RtpcCurveChart
                    key={sceneRtpc.uuid}
                    curve={sceneRtpc.curve}
                    minInput={sceneRtpc.range.min}
                    maxInput={sceneRtpc.range.max}
                    previewInput={Number(liveSyncs[sceneRtpc.uuid] ?? sceneRtpc.default)}
                    unit={sceneRtpc.unit}
                    height={148}
                    t={t}
                    onOpenMenu={openMenu}
                    onPreviewChange={(value) => applyLiveSync(sceneRtpc.uuid, value)}
                    onCommitCurve={(curve) => edit('RTPC curve', (draft) => {
                      const selected = draft.params.find((item) => item.uuid === sceneRtpc.uuid);
                      if (selected?.type === 'rtpc') selected.curve = normalizeCurve(curve, selected.range.min, selected.range.max);
                    })}
                  />
                  <div className="two-columns">
                    <NumberField
                      label={t('输入最小值', 'Input minimum')}
                      value={sceneRtpc.range.min}
                      max={sceneRtpc.range.max - 0.001}
                      step={0.1}
                      onChange={(value) => edit('Edit RTPC range', (draft) => setRtpcRange(draft, sceneRtpc.uuid, value, sceneRtpc.range.max))}
                    />
                    <NumberField
                      label={t('输入最大值', 'Input maximum')}
                      value={sceneRtpc.range.max}
                      min={sceneRtpc.range.min + 0.001}
                      step={0.1}
                      onChange={(value) => edit('Edit RTPC range', (draft) => setRtpcRange(draft, sceneRtpc.uuid, sceneRtpc.range.min, value))}
                    />
                  </div>
                  <label className="field">
                    <span>{t('RTPC 试听', 'RTPC audition')}</span>
                    <input
                      type="range"
                      min={sceneRtpc.range.min}
                      max={sceneRtpc.range.max}
                      step={(sceneRtpc.range.max - sceneRtpc.range.min) / 1000}
                      value={clamp(Number(liveSyncs[sceneRtpc.uuid] ?? sceneRtpc.default), sceneRtpc.range.min, sceneRtpc.range.max)}
                      onChange={(event) => applyLiveSync(sceneRtpc.uuid, Number(event.target.value))}
                    />
                  </label>
                </section>
              )}
            />
          )}
        </>
      );
    }

    return (
      <div className="empty-state">
        <div className="empty-symbol">
          <IconWave size={24} />
        </div>
        <small>{t("从音源到场景", "FROM SOURCE TO SCENE")}</small>
        <h1>{t('拖入无损音频开始编排', 'Drop Lossless Audio to Begin')}</h1>
        <p>
          {t(
            '可直接从访达拖入 WAV/FLAC 文件，或点击顶部工程名打开启动中心载入模板。',
            'Drop WAV/FLAC files directly from Finder, or click the project title to open the Project Hub.',
          )}
        </p>
        <div className="empty-actions">
          <button className="btn primary" disabled={busy} onClick={() => importClick()}>
            <IconPlus size={14} /> {t('导入 WAV / FLAC', 'Import WAV / FLAC')}
          </button>
          <button className="btn" onClick={() => setShowHub(true)}>
            <IconFolder size={14} /> {t('打开工程中心', 'Open Project Hub')}
          </button>
        </div>
      </div>
    );
  };

  return (
    <main
      className="studio"
      onDragOver={(e) => {
        if (!hasObjectDrag(e) && Array.from(e.dataTransfer.types).includes('Files')) {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
          setOsDropActive(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setOsDropActive(false);
      }}
      onDrop={handleOsDrop}
    >
      {/* Clean Top Bar */}
      <header className="topbar">
        <div className="topbar-left">
          <div className="brand">
            <span className="brand-symbol" aria-hidden="true">
              <BrandLogo size={28} />
            </span>
            <div className="brand-copy">
              <strong>{brand.productName}</strong>
              <small>{native ? t('桌面工作室', 'DESKTOP STUDIO') : t('音频中间件工作室', 'AUDIO MIDDLEWARE STUDIO')}</small>
            </div>
          </div>

          <span className="topbar-divider" />

          <button
            type="button"
            className="project-title"
            title={t('点击打开启动工程中心', 'Click to open Project Hub')}
            onClick={() => setShowHub(true)}
          >
            <IconFolder size={13} />
            <strong>{String(p.name ?? t('未命名', 'Untitled'))}.audproj</strong>
            <span
              className={`dirty ${saved !== version ? 'unsaved' : ''}`}
              title={saved === version ? t('已保存', 'Saved') : t('有未保存修改', 'Unsaved changes')}
            />
            <span className="project-count">
              {objectCount} {t('对象', 'objects')}
            </span>
          </button>

          <div className="top-actions">
            <button className="btn compact" disabled={busy} onClick={() => void save(false).catch(recordError)}>
              <IconSave size={13} /> {t('保存', 'Save')}
            </button>
            <button
              className="btn icon-only"
              aria-label={t("撤销", "Undo")}
              disabled={!model.canUndo}
              title={model.undoLabel ? `${t('撤销', 'Undo')} · ${model.undoLabel}` : t('撤销 (⌘Z)', 'Undo (⌘Z)')}
              onClick={() => model.undo()}
            >
              <IconUndo size={14} />
            </button>
            <button
              className="btn icon-only"
              aria-label={t("重做", "Redo")}
              disabled={!model.canRedo}
              title={t("重做 (⇧⌘Z)", "Redo (⇧⌘Z)")}
              onClick={() => model.redo()}
            >
              <IconRedo size={14} />
            </button>
          </div>
        </div>

        <nav className="mode-switch" aria-label={t('工作室视图模式', 'Studio mode')}>
          <button
            type="button"
            className={studioMode === 'workbench' ? 'active' : ''}
            onClick={() => setStudioMode('workbench')}
          >
            <IconLayers size={13} />
            <span>{t('工作台', 'Workbench')}</span>
          </button>
          <button
            type="button"
            className={studioMode === 'profiler' ? 'active' : ''}
            onClick={() => setStudioMode('profiler')}
          >
            <IconActivity size={13} />
            <span>{t('性能分析', 'Profiler')}</span>
          </button>
        </nav>

        <div className="topbar-right">
          <div className="build-pill" title={t('目标编码选项', 'Target build codec')}>
            <select aria-label={t("构建编码格式", "Build codec")} value={codec} onChange={(e) => changeCodec(e.target.value)}>
              <option value="opus">Opus</option>
              <option value="pcm">PCM (A/B)</option>
            </select>
            <select aria-label={t("构建码率", "Build bitrate")} value={bitrate} onChange={(e) => changeBitrate(e.target.value)}>
              {[192, 256, 320].map((n) => (
                <option key={n} value={String(n)}>
                  {n}k
                </option>
              ))}
            </select>
          </div>

          <button
            className="btn compact"
            aria-label={t('工程设置', 'Project Settings')}
            title={t('工程与界面设置 (⌘,)', 'Project & UI Settings (⌘,)')}
            onClick={() => setShowSettings(true)}
          >
            <IconSettings size={14} /> {t('设置', 'Settings')}
          </button>

          {job?.status === 'running' ? (
            <button className="btn danger" onClick={() => void call('compiler_cancel').catch(recordError)}>
              {t('取消构建', 'Cancel')} · {job.stage} {job.completed}/{job.total}
            </button>
          ) : (
            <button className="btn primary" disabled={busy} onClick={() => void compile()}>
              <IconBox size={14} /> {t('构建音频包', 'Build Bank')}
            </button>
          )}
        </div>
      </header>

      {studioMode === 'profiler' ? (
        <ProfilerWorkspace
          project={p}
          player={player}
          targetEvent={event}
          audioReady={isTargetPrepared}
          busy={busy}
          isPlaying={isPlaying}
          handleState={handleState}
          history={history}
          captureLog={captureLog}
          capturePaused={capturePaused}
          onToggleCapturePaused={() => setCapturePaused((v) => !v)}
          onClearCaptureLog={() => setCaptureLog([])}
          liveSyncs={liveSyncs}
          onApplySync={applyLiveSync}
          onPrepare={() => void prepare()}
          onPlay={() =>
            sync(() => {
              if (event) {
                player.play(event.uniqueName, false, {
                  onEmitterRecreated: () => build && pushRuntimeParamsAndBuses(build),
                });
                recordCapture('voice', 'POST_EVENT', `${event.uniqueName} (Profiler)`);
              }
            })
          }
          onStop={() =>
            sync(() => {
              player.stop();
              recordCapture('voice', 'STOP', event?.uniqueName ?? '');
            })
          }
          onJumpToWorkbench={(k, uuid) => {
            select(k, uuid);
            setStudioMode('workbench');
          }}
          remoteMetrics={remoteMetrics}
          {...(!native && build ? { previewUrl: assetURL(`build/${build.buildId}/index.html`) } : {})}
          t={t}
        />
      ) : (
        <>
          <div className="workspace">
            <Explorer
              project={p}
              kind={leftA}
              onKind={setLeftA}
              selection={selection}
              select={select}
              renamingId={renaming?.explorer === 'A' ? renaming.id : null}
              onClearRename={() => setRenaming(null)}
              onCommitRenameWorkUnit={(wuId, nextName) => sync(() => model.renameWorkUnit(wuId, nextName))}
              onCommitRenameObject={(k, uuid, nextName) => sync(() => model.rename(k, uuid, nextName))}
              t={t}
              title="A"
              width={layout.explorerAWidth}
              liveSyncs={liveSyncs}
              importClick={() => importClick()}
              onAdd={(k) => add(k)}
              onAddParam={(paramType) => add('params', paramType)}
              onApplySync={applyLiveSync}
              onOpenNewSyncMenu={(e) => {
                const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                openMenu(rect.left, rect.bottom + 4, [
                  { label: t('新建 State 状态组', 'New State Group'), onSelect: () => add('params', 'state') },
                  { label: t('新建 Switch 切换组', 'New Switch Group'), onSelect: () => add('params', 'switch') },
                  { label: t('新建 RTPC 参数', 'New RTPC'), onSelect: () => add('params', 'rtpc') },
                ]);
              }}
              onOpenSyncValueMenu={(e, pr, val) => openMenu(e.clientX, e.clientY, syncValueMenu(pr, val))}
              onOpenNewContainerMenu={(e) => {
                const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                const hasDiscreteParam = p.params.some((pr) => pr.type === 'switch' || pr.type === 'state');
                openMenu(rect.left, rect.bottom + 4, [
                  {
                    label: t('新建随机容器 (Random Container)', 'New Random Container'),
                    onSelect: () => sync(() => { const u = model.createSoundInWorkUnit('random'); if (u) select('sounds', u); }),
                  },
                  {
                    label: t('新建序列/播放列表 (Sequence Playlist)', 'New Sequence Playlist'),
                    onSelect: () => sync(() => { const u = model.createSoundInWorkUnit('sequence'); if (u) select('sounds', u); }),
                  },
                  {
                    label: t('新建并列/混层容器 (Layer Container)', 'New Layer Container'),
                    onSelect: () => sync(() => { const u = model.createSoundInWorkUnit('layer'); if (u) select('sounds', u); }),
                  },
                  {
                    label: t('新建条件切换容器 (Switch Container)', 'New Switch Container'),
                    disabled: !hasDiscreteParam,
                    onSelect: () => sync(() => { const u = model.createSoundInWorkUnit('switch'); if (u) select('sounds', u); }),
                  },
                  { label: '', divider: true },
                  { label: t('导入 WAV / FLAC…', 'Import WAV / FLAC…'), onSelect: () => importClick() },
                ]);
              }}
              onCreateWorkUnit={() => {
                const wuId = model.createWorkUnit();
                setRenaming({ explorer: 'A', id: wuId });
              }}
              onOpenObjectMenu={(e, k, item) => openMenu(e.clientX, e.clientY, objectMenu(k, item, 'A'))}
              onOpenWorkUnitMenu={(e, wuId, treeKind) => openMenu(e.clientX, e.clientY, workUnitMenu(wuId, treeKind, 'A'))}
              onDropOnWorkUnit={(wuId, _k, objUuid) => sync(() => model.moveToWorkUnit(objUuid, wuId))}
              onDropOnContainer={(containerUuid, k, objUuid) => sync(() => model.dropOntoContainer(containerUuid, k, objUuid))}
              onOpenPanelMenu={(e, k) =>
                openMenu(e.clientX, e.clientY, [
                  { label: t('导入 WAV / FLAC…', 'Import WAV / FLAC…'), onSelect: () => importClick() },
                  {
                    label: t('新建工作单元文件夹 (WorkUnit)', 'New WorkUnit Folder'),
                    onSelect: () => {
                      const wuId = model.createWorkUnit();
                      setRenaming({ explorer: 'A', id: wuId });
                    },
                  },
                  ...(k !== 'assets' && k !== 'sounds'
                    ? [{ label: t("新建：{kind}", "New: {kind}", { kind: objectKindLabel(t, k) }), onSelect: () => add(k) }]
                    : []),
                ])
              }
            />

            <SplitHandle
              direction="vertical"
              ariaLabel={t("调整资源管理器 A 宽度", "Resize Explorer A")}
              onDrag={(d) => updateLayout((l) => ({ ...l, explorerAWidth: clamp(l.explorerAWidth + d, 170, 400) }))}
              onDoubleClick={() => updateLayout({ explorerAWidth: DEFAULT_LAYOUT.explorerAWidth })}
            />

            {layout.showExplorerB && (
              <>
                <Explorer
                  project={p}
                  kind={leftB}
                  onKind={setLeftB}
                  selection={selection}
                  select={select}
                  renamingId={renaming?.explorer === 'B' ? renaming.id : null}
                  onClearRename={() => setRenaming(null)}
                  onCommitRenameWorkUnit={(wuId, nextName) => sync(() => model.renameWorkUnit(wuId, nextName))}
                  onCommitRenameObject={(k, uuid, nextName) => sync(() => model.rename(k, uuid, nextName))}
                  t={t}
                  title="B"
                  width={layout.explorerBWidth}
                  className="explorer-b"
                  liveSyncs={liveSyncs}
                  importClick={() => importClick()}
                  onAdd={(k) => add(k)}
                  onAddParam={(paramType) => add('params', paramType)}
                  onApplySync={applyLiveSync}
                  onOpenNewSyncMenu={(e) => {
                    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                    openMenu(rect.left, rect.bottom + 4, [
                      { label: t('新建 State 状态组', 'New State Group'), onSelect: () => add('params', 'state') },
                      { label: t('新建 Switch 切换组', 'New Switch Group'), onSelect: () => add('params', 'switch') },
                      { label: t('新建 RTPC 参数', 'New RTPC'), onSelect: () => add('params', 'rtpc') },
                    ]);
                  }}
                  onOpenSyncValueMenu={(e, pr, val) => openMenu(e.clientX, e.clientY, syncValueMenu(pr, val))}
                  onOpenNewContainerMenu={(e) => {
                    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                    const hasDiscreteParam = p.params.some((pr) => pr.type === 'switch' || pr.type === 'state');
                    openMenu(rect.left, rect.bottom + 4, [
                      {
                        label: t('新建随机容器 (Random Container)', 'New Random Container'),
                        onSelect: () => sync(() => { const u = model.createSoundInWorkUnit('random'); if (u) select('sounds', u); }),
                      },
                      {
                        label: t('新建序列/播放列表 (Sequence Playlist)', 'New Sequence Playlist'),
                        onSelect: () => sync(() => { const u = model.createSoundInWorkUnit('sequence'); if (u) select('sounds', u); }),
                      },
                      {
                        label: t('新建并列/混层容器 (Layer Container)', 'New Layer Container'),
                        onSelect: () => sync(() => { const u = model.createSoundInWorkUnit('layer'); if (u) select('sounds', u); }),
                      },
                      {
                        label: t('新建条件切换容器 (Switch Container)', 'New Switch Container'),
                        disabled: !hasDiscreteParam,
                        onSelect: () => sync(() => { const u = model.createSoundInWorkUnit('switch'); if (u) select('sounds', u); }),
                      },
                      { label: '', divider: true },
                      { label: t('导入 WAV / FLAC…', 'Import WAV / FLAC…'), onSelect: () => importClick() },
                    ]);
                  }}
                  onCreateWorkUnit={() => {
                    const wuId = model.createWorkUnit();
                    setRenaming({ explorer: 'B', id: wuId });
                  }}
                  onOpenObjectMenu={(e, k, item) => openMenu(e.clientX, e.clientY, objectMenu(k, item, 'B'))}
                  onOpenWorkUnitMenu={(e, wuId, treeKind) => openMenu(e.clientX, e.clientY, workUnitMenu(wuId, treeKind, 'B'))}
                  onDropOnWorkUnit={(wuId, _k, objUuid) => sync(() => model.moveToWorkUnit(objUuid, wuId))}
                  onDropOnContainer={(containerUuid, k, objUuid) => sync(() => model.dropOntoContainer(containerUuid, k, objUuid))}
                  onOpenPanelMenu={(e, k) =>
                    openMenu(e.clientX, e.clientY, [
                      { label: t('导入 WAV / FLAC…', 'Import WAV / FLAC…'), onSelect: () => importClick() },
                      {
                        label: t('新建工作单元文件夹 (WorkUnit)', 'New WorkUnit Folder'),
                        onSelect: () => {
                          const wuId = model.createWorkUnit();
                          setRenaming({ explorer: 'B', id: wuId });
                        },
                      },
                      ...(k !== 'assets' && k !== 'sounds'
                        ? [{ label: t("新建：{kind}", "New: {kind}", { kind: objectKindLabel(t, k) }), onSelect: () => add(k) }]
                        : []),
                      { label: '', divider: true },
                      {
                        label: t('隐藏资源管理器 B', 'Hide Explorer B'),
                        onSelect: () => updateLayout({ showExplorerB: false }),
                      },
                    ])
                  }
                />
                <SplitHandle
                  direction="vertical"
                  ariaLabel={t("调整资源管理器 B 宽度", "Resize Explorer B")}
                  onDrag={(d) => updateLayout((l) => ({ ...l, explorerBWidth: clamp(l.explorerBWidth + d, 170, 400) }))}
                  onDoubleClick={() => updateLayout({ explorerBWidth: DEFAULT_LAYOUT.explorerBWidth })}
                />
              </>
            )}

        <section className="panel workbench">
          {/* Context-Aware Workbench Tabs: only show editors belonging to the selected object type! */}
          <nav className="editor-tabs" aria-label={t('当前对象编辑器标签', 'Contextual editor tabs')}>
            <div className="editor-tabs-primary">
              {isSelectedLeafAudio && (
                <>
                  <button className={tab === 'source' ? 'active' : ''} onClick={() => setTab('source')}>
                    <IconWave size={14} />
                    <span>{t('音频源', 'Source')}</span>
                  </button>
                  {sourceSound && (
                    <button className={tab === 'sound-bindings' ? 'active' : ''} onClick={() => setTab('sound-bindings')}>
                      <IconLink size={14} />
                      <span>{t('RTPC / State 绑定', 'RTPC & State Bindings')}</span>
                      {((sourceSound.bindings?.length ?? 0) + (sourceSound.stateOffsets?.length ?? 0)) > 0 && (
                        <span className="tab-count">
                          {(sourceSound.bindings?.length ?? 0) + (sourceSound.stateOffsets?.length ?? 0)}
                        </span>
                      )}
                    </button>
                  )}
                </>
              )}
              {isSelectedContainer && (
                <>
                  <button className={tab === 'containers' ? 'active' : ''} onClick={() => setTab('containers')}>
                    <IconLayers size={14} />
                    <span>{t('容器编排', 'Container')}</span>
                  </button>
                  <button className={tab === 'sound-bindings' ? 'active' : ''} onClick={() => setTab('sound-bindings')}>
                    <IconLink size={14} />
                    <span>{t('RTPC / State 绑定', 'RTPC & State Bindings')}</span>
                    {sound && ((sound.bindings?.length ?? 0) + (sound.stateOffsets?.length ?? 0)) > 0 && (
                      <span className="tab-count">
                        {(sound.bindings?.length ?? 0) + (sound.stateOffsets?.length ?? 0)}
                      </span>
                    )}
                  </button>
                </>
              )}
              {selection.kind === 'events' && (
                <button className={tab === 'event' ? 'active' : ''} onClick={() => setTab('event')}>
                  <IconBolt size={14} />
                  <span>{t('事件蓝图', 'Event Blueprint')}</span>
                </button>
              )}
              {selection.kind === 'params' && (
                <button className={tab === 'rtpc' ? 'active' : ''} onClick={() => setTab('rtpc')}>
                  <IconSliders size={14} />
                  <span>{t('参数与曲线', 'Parameter & Curve')}</span>
                </button>
              )}
              {selection.kind === 'banks' && (
                <button className={tab === 'bank' ? 'active' : ''} onClick={() => setTab('bank')}>
                  <IconBox size={14} />
                  <span>{t('音频包与构建', 'SoundBank & Build')}</span>
                </button>
              )}
              {selection.kind === 'buses' && (
                <button className={tab === 'mixer' ? 'active' : ''} onClick={() => setTab('mixer')}>
                  <IconMixer size={14} />
                  <span>{t('混音台', 'Mixer')}</span>
                </button>
              )}
            </div>

            <div className="editor-tabs-global">
              {selection.kind !== 'buses' && (
                <button className={tab === 'mixer' ? 'active' : ''} onClick={() => setTab('mixer')}>
                  <IconMixer size={13} />
                  <span>{t('混音台', 'Mixer')}</span>
                </button>
              )}
              <button className={tab === 'spatial' ? 'active' : ''} onClick={() => setTab('spatial')}>
                <IconCube size={13} />
                <span>{t('3D 试听', '3D Audition')}</span>
              </button>
              <span className="editor-tabs-divider" aria-hidden="true" />
              <button
                type="button"
                className={`layout-toggle-btn ${layout.showExplorerB ? 'on' : ''}`}
                aria-pressed={layout.showExplorerB}
                title={t('切换资源管理器 B', 'Toggle Explorer B')}
                onClick={() => updateLayout((l) => ({ ...l, showExplorerB: !l.showExplorerB }))}
              >
                B
              </button>
              <button
                type="button"
                className={`layout-toggle-btn ${layout.showInspector ? 'on' : ''}`}
                aria-pressed={layout.showInspector}
                title={t('切换属性检查器', 'Toggle Inspector')}
                onClick={() => updateLayout((l) => ({ ...l, showInspector: !l.showInspector }))}
              >
                <IconSliders size={12} />
              </button>
            </div>
          </nav>

          <div className={`editor-scroll ${(tab === 'event' && event) || (tab === 'spatial' && sceneMode === 'game') ? 'blueprint-fill' : ''}`}>
            {recovery && (
              <div className="notice">
                <span>{t('发现自动保存，可恢复且不覆盖原工程文件。', 'Autosave found. Recovery preserves the original file.')}</span>
                <button
                  className="btn compact blue"
                  onClick={() => void run(async () => replace(await call<Snapshot>('project_recover')))}
                >
                  {t('恢复', 'Recover')}
                </button>
              </div>
            )}
            {missing.length > 0 && (
              <div className="notice warning">
                <span>
                  {t("缺失源文件：{count}。请选择素材并重新链接。", "Missing source files: {count}. Select an asset and relink.", { count: missing.length })}
                </span>
              </div>
            )}
            {stale && (
              <div className="notice warning">
                <span>
                  {t(
                    '工程有新修改；点击“准备试听”或“构建音频包”将增量编译更新试听产物。',
                    'Project changed since last build. Click Prepare or Build Bank to update.',
                  )}
                </span>
              </div>
            )}
            {renderContent()}
          </div>
        </section>

        {layout.showInspector && (
          <>
            <SplitHandle
              direction="vertical"
              ariaLabel={t("调整属性检查器宽度", "Resize Inspector")}
              onDrag={(d) => updateLayout((l) => ({ ...l, inspectorWidth: clamp(l.inspectorWidth - d, 220, 440) }))}
              onDoubleClick={() => updateLayout({ inspectorWidth: DEFAULT_LAYOUT.inspectorWidth })}
            />

            <aside className="panel inspector" style={{ width: layout.inspectorWidth }}>
              <div className="panel-heading">
                <div className="panel-heading-left">
                  <IconSliders size={14} />
                  <span>{t('检查器', 'Inspector')}</span>
                </div>
              </div>

              <div className="inspector-scroll">
                {selected ? (
                  <>
                    <div className="inspector-object">
                      <span className="object-icon">
                        {isSelectedContainer ? <IconLayers size={15} /> : <KindIcon kind={selection.kind} size={15} />}
                      </span>
                      <div className="inspector-object-copy">
                        <strong>{nameOf(selected)}</strong>
                        <small>
                          {isSelectedContainer && selectedSound
                            ? `${t('容器', 'Container')} · ${soundTypeLabel(t, selectedSound.type)}`
                            : objectKindLabel(t, selection.kind)}
                        </small>
                      </div>
                    </div>

                    {selection.kind === 'events' &&
                      event &&
                      selectedBpNode !== null &&
                      event.actions[selectedBpNode] && (
                        <BlueprintNodeInspector
                          event={event}
                          nodeIndex={selectedBpNode}
                          project={p}
                          t={t}
                          onClose={() => setSelectedBpNode(null)}
                          onEdit={edit}
                          onChangeType={(mode) => sync(() => model.convertEventActionType(event.uuid, selectedBpNode, mode))}
                          onRewireTrigger={(source) =>
                            sync(() => model.rewireEventTrigger(event.uuid, selectedBpNode, source))
                          }
                          onRewireSound={(soundId) =>
                            sync(() => model.rewirePlayAction(event.uuid, selectedBpNode, soundId))
                          }
                          onSelectSound={(soundId) => select('sounds', soundId)}
                          onDelete={() => {
                            sync(() => model.deleteEventAction(event.uuid, selectedBpNode));
                            setSelectedBpNode(null);
                          }}
                        />
                      )}

                    <div className="inspector-fields">
                      <TextField
                        label={t('对象名称', 'Object name')}
                        value={nameOf(selected)}
                        onChange={(v) => sync(() => model.rename(selection.kind, selected.uuid, v))}
                      />

                      {inspectorAsset && (
                        <>
                          <Select
                            label={t('质量等级', 'Quality class')}
                            value={inspectorAsset.qualityClass}
                            onChange={(v) => update('assets', inspectorAsset.uuid, { qualityClass: v })}
                          >
                            {([
                              ['ui', t('界面音效', 'UI sounds')],
                              ['ordinary-sfx', t('普通音效', 'Standard SFX')],
                              ['critical-sfx', t('关键音效', 'Critical SFX')],
                              ['critical-ambience', t('关键环境音', 'Critical ambience')],
                              ['music', t('音乐', 'Music')],
                            ] as const).map(([value, label]) => (
                              <option key={value} value={value}>{label}</option>
                            ))}
                          </Select>
                          <Select
                            label={t('加载策略', 'Load policy')}
                            value={inspectorAsset.loadPolicy}
                            onChange={(v) =>
                              sync(() => model.setAssetLoadPolicy(inspectorAsset.uuid, v as 'resident' | 'on-demand' | 'media'))
                            }
                          >
                            {(['resident', 'on-demand', 'media'] as const).map((v) => (
                              <option key={v} value={v}>{loadPolicyLabel(t, v)}</option>
                            ))}
                          </Select>
                          <label className="check inspector-spatial-check">
                            <input
                              type="checkbox"
                              checked={Boolean(inspectorAsset.spatial)}
                              disabled={inspectorAsset.playbackMode === 'media'}
                              onChange={(e) => sync(() => model.setAssetSpatial(inspectorAsset.uuid, e.target.checked))}
                            />
                            <span>{t('3D 空间音频', '3D Spatial Audio')}</span>
                          </label>
                          <button
                            type="button"
                            className="btn compact"
                            disabled={busy}
                            onClick={() =>
                              void handleConvertChannels(inspectorAsset, inspectorAsset.channels === 2 ? 1 : 2)
                            }
                          >
                            {inspectorAsset.channels === 2
                              ? t('转为单声道 (Mono)', 'Convert to Mono')
                              : t('转为立体声 (Stereo)', 'Convert to Stereo')}
                          </button>
                          <NumberField
                            label={t("源音量修整", "Trim")}
                            value={inspectorAsset.trimDb}
                            min={-120}
                            max={24}
                            step={0.5}
                            unit="dB"
                            onChange={(v) => update('assets', inspectorAsset.uuid, { trimDb: v })}
                          />
                        </>
                      )}

                      {(selection.kind === 'sounds' || selection.kind === 'events' || selection.kind === 'buses') && (
                        <NumberField
                          label={t('音量增益', 'Gain')}
                          value={Number(selected.gainDb ?? 0)}
                          min={-120}
                          max={24}
                          unit="dB"
                          step={0.5}
                          onChange={(v) => update(selection.kind, selected.uuid, { gainDb: v })}
                        />
                      )}

                      {(selection.kind === 'sounds' || selection.kind === 'events') && (
                        <NumberField
                          label={t('音高', 'Pitch')}
                          value={Number(selected.pitchSemitones ?? 0)}
                          min={-48}
                          max={48}
                          unit="st"
                          step={0.5}
                          disabled={
                            selection.kind === 'sounds'
                              ? isMediaSound(p, selected.uuid)
                              : isMediaEvent(p, selected as Event)
                          }
                          onChange={(v) => update(selection.kind, selected.uuid, { pitchSemitones: v })}
                        />
                      )}

                      {selection.kind === 'sounds' && (
                        <>
                          <Select
                            label={t('混音输出 Bus', 'Output Bus')}
                            value={(selected as Sound).busId ?? ''}
                            onChange={(v) =>
                              edit('Sound bus', (d) => {
                                const s = d.sounds.find((item) => item.uuid === selected.uuid);
                                if (!s) return;
                                if (!v) delete s.busId;
                                else s.busId = v;
                              })
                            }
                          >
                            <option value="">{t('继承事件默认 Bus', 'Inherit Event Bus')}</option>
                            {p.buses.map((b) => (
                              <option key={b.uuid} value={b.uuid}>
                                {b.name}
                              </option>
                            ))}
                          </Select>
                          <NumberField
                            label={t('最大声部数', 'Max Voices')}
                            value={(selected as Sound).maxInstances ?? 8}
                            min={1}
                            max={256}
                            onChange={(v) => update('sounds', selected.uuid, { maxInstances: Math.max(1, Math.round(v)) })}
                          />
                          <NumberField
                            label={t('触发冷却', 'Cooldown')}
                            value={(selected as Sound).cooldownMs ?? 0}
                            min={0}
                            max={60000}
                            unit="ms"
                            onChange={(v) => update('sounds', selected.uuid, { cooldownMs: Math.max(0, Math.round(v)) })}
                          />
                        </>
                      )}

                      {selection.kind === 'events' && (
                        <>
                          <Select
                            label={t('事件默认 Bus（回退）', 'Fallback Event Bus')}
                            value={(selected as Event).busId}
                            onChange={(v) => update('events', selected.uuid, { busId: v })}
                          >
                            {p.buses.map((b) => (
                              <option key={b.uuid} value={b.uuid}>
                                {b.name}
                              </option>
                            ))}
                          </Select>
                          <NumberField
                            label={t('事件并发上限', 'Max Event Instances')}
                            value={(selected as Event).maxInstances}
                            min={1}
                            max={256}
                            onChange={(v) => update('events', selected.uuid, { maxInstances: v })}
                          />
                          <NumberField
                            label={t('事件冷却', 'Cooldown')}
                            value={(selected as Event).cooldownMs}
                            min={0}
                            max={60000}
                            unit="ms"
                            onChange={(v) => update('events', selected.uuid, { cooldownMs: v })}
                          />
                        </>
                      )}

                      {(selection.kind === 'sounds' || selection.kind === 'events') && (
                        <Bindings
                          entity={selected as Sound | Event}
                          kind={selection.kind}
                          project={p}
                          mediaOnlyGain={
                            selection.kind === 'sounds'
                              ? isMediaSound(p, selected.uuid)
                              : isMediaEvent(p, selected as Event)
                          }
                          edit={edit}
                          t={t}
                        />
                      )}

                      {selection.kind === 'params' && (() => {
                        const pr = selected as Param;
                        return (
                          <>
                            <NumberField
                              label={pr.type === 'state' ? t('状态过渡时间', 'Transition time') : t('平滑时间', 'Smoothing')}
                              value={pr.smoothingMs}
                              min={0}
                              max={60000}
                              unit="ms"
                              onChange={(v) => update('params', pr.uuid, { smoothingMs: Math.max(0, v) })}
                            />
                            {pr.type !== 'rtpc' && (
                              <Select
                                label={t('默认值', 'Default value')}
                                value={pr.default}
                                onChange={(v) => update('params', pr.uuid, { default: v })}
                              >
                                {pr.values.map((val) => (
                                  <option key={val} value={val}>
                                    {val}
                                  </option>
                                ))}
                              </Select>
                            )}
                          </>
                        );
                      })()}

                      {selection.kind === 'banks' && (
                        <>
                          <NumberField
                            label={t('PCM 预算', 'PCM budget')}
                            value={(selected as Bank).budgetBytes / 1048576}
                            min={1}
                            max={1024}
                            unit="MiB"
                            onChange={(v) => update('banks', selected.uuid, { budgetBytes: Math.round(v * 1048576) })}
                          />
                          <Select
                            label={t('卸载策略', 'Unload policy')}
                            value={(selected as Bank).unloadPolicy}
                            onChange={(v) => update('banks', selected.uuid, { unloadPolicy: v })}
                          >
                            <option value="stop">{t('立即停止关联实例 (stop)', 'Stop active instances (stop)')}</option>
                          </Select>
                        </>
                      )}

                      {inspectorAsset && (
                        <p className="hash mono">
                          SHA256
                          <br />
                          {inspectorAsset.sourceHash}
                        </p>
                      )}

                      <div className="object-id mono">
                        UUID
                        <br />
                        {selected.uuid}
                      </div>

                      <button
                        className="btn danger"
                        onClick={() => removeObject(selection.kind, selected.uuid)}
                      >
                        <IconTrash size={13} /> {t('删除对象', 'Delete object')}
                      </button>
                    </div>
                  </>
                ) : (
                  <p className="muted" style={{ textAlign: 'center', marginTop: 24 }}>
                    {t('选择一个工程对象以查看属性', 'Select an object to inspect')}
                  </p>
                )}
              </div>

              <div className="inspector-footer">
                <IconShieldCheck size={14} />
                <span>{t('契约 v1 · 构建时完整校验', 'Schema v1 · validated at build')}</span>
              </div>
            </aside>
          </>
        )}
      </div>

          <SplitHandle
            direction="horizontal"
            ariaLabel={t("调整底部面板高度", "Resize Bottom Dock")}
            onDrag={(d) => updateLayout((l) => ({ ...l, bottomHeight: clamp(l.bottomHeight - d, 174, 340) }))}
            onDoubleClick={() => updateLayout({ bottomHeight: DEFAULT_LAYOUT.bottomHeight })}
          />

          {/* Balanced Bottom Dock: 48% Smart Transport (with live State/RTPC presets) + 52% Coordinate Monitor */}
          <footer className="bottom" ref={bottomRef} style={{ height: layout.bottomHeight }}>
            <section className="panel transport" style={{ flex: `0 0 ${(layout.transportRatio * 100).toFixed(1)}%` }}>
              <div className="panel-heading">
                <div className="panel-heading-left">
                  <IconWave size={14} />
                  <span>{t('走带试听', 'Transport')}</span>
                  {auditionLabel && (
                    <span className="transport-target-pill" title={auditionLabel}>
                      {auditionLabel}{tab === 'spatial' ? ' · 3D' : ''}
                    </span>
                  )}
                  <span className={`chip ${isTargetPrepared ? 'success' : ''}`} style={{ height: 20, fontSize: 10 }}>
                    {handleState}
                  </span>
                </div>
                <div className="button-row">
                  <TransportClock player={player} active={isPlaying} />
                  {build &&
                    (native ? (
                      <button
                        className="btn compact blue"
                        onClick={() =>
                          void run(async () => {
                            const result = await chooseProject('export');
                            if ('folder' in result) setStatus(["已导出至 {folder}", "Exported to {folder}", { folder: result.folder }]);
                          })
                        }
                      >
                        {t('导出站点', 'Export')}
                      </button>
                    ) : (
                      <a
                        className="btn compact blue"
                        href={assetURL(`build/${build.buildId}/index.html`)}
                        target="_blank"
                        rel="noreferrer"
                        style={{ textDecoration: 'none' }}
                      >
                        <IconExternal size={12} /> {t('three.js 产物', 'three.js Output')}
                      </a>
                    ))}
                </div>
              </div>

              <div className="transport-body">
                {/* Band 1: Playback Controls + Prepare + User Volume */}
                <div className="transport-row">
                  <div className="transport-group">
                    <button className="btn compact blue" disabled={busy || !activePrepareTarget} onClick={() => void prepare()}>
                      {stale || !build ? t('构建并准备', 'Build & Prepare') : t('准备试听', 'Prepare')}
                    </button>
                    <div className="transport-center-group">
                      <button
                        className="play-btn"
                        aria-label={t("播放", "Play")}
                        title={t("播放 / 停止（空格）", "Play / Stop (Space)")}
                        disabled={!canAuditionNow || busy}
                        onClick={() => void toggleSmartAudition(true)}
                      >
                        <IconPlay size={14} />
                      </button>
                      <button
                        className="btn icon-only compact"
                        aria-label={t("暂停", "Pause")}
                        disabled={!isPlaying}
                        onClick={() =>
                          sync(() => {
                            player.pause();
                            recordCapture('voice', 'PAUSE', event?.uniqueName ?? '');
                          })
                        }
                      >
                        <IconPause size={13} />
                      </button>
                      <button
                        className="btn compact"
                        aria-label={t("继续", "Resume")}
                        disabled={handleState !== 'Paused'}
                        onClick={() =>
                          sync(() => {
                            player.resume();
                            recordCapture('voice', 'RESUME', event?.uniqueName ?? '');
                          })
                        }
                      >
                        {t('继续', 'Resume')}
                      </button>
                      <button
                        className="btn icon-only compact"
                        aria-label={t("停止", "Stop")}
                        disabled={!isPlaying && handleState !== 'Paused'}
                        onClick={() =>
                          sync(() => {
                            player.stop();
                            recordCapture('voice', 'STOP', event?.uniqueName ?? '');
                          })
                        }
                      >
                        <IconStop size={12} />
                      </button>
                      <button
                        className="btn compact"
                        onClick={() =>
                          void run(async () => {
                            await player.dispose();
                            setAudioReady(false);
                            setProfilingActive(false);
                            recordCapture('voice', 'RELEASE', 'Audition runtime disposed');
                            setStatus(['试听资源已释放', 'Audition resources released']);
                          })
                        }
                      >
                        {t('释放', 'Release')}
                      </button>
                    </div>
                  </div>

                  <div className="transport-group">
                    {event && isMediaEvent(p, event) && (
                      <select
                        className="transport-mode-select"
                        aria-label={t("媒体播放方式", "Media mode")}
                        value={mode}
                        onChange={(e) => {
                          setMode(e.target.value as 'direct' | 'blob');
                          setAudioReady(false);
                        }}
                      >
                        <option value="direct">{t("直接播放", "direct")}</option>
                        <option value="blob">{t("整文件 Blob", "blob")}</option>
                      </select>
                    )}
                    <label className="user-volume">
                      <span className="mono">{userVolDb}dB</span>
                      <input
                        aria-label={t("用户音量", "User volume")}
                        type="range"
                        min={-60}
                        max={0}
                        value={userVolDb}
                        onChange={(e) => {
                          const next = Number(e.target.value);
                          setUserVolDb(next);
                          try {
                            player.setUserVolume(next);
                          } catch (err) {
                            recordError(err);
                          }
                        }}
                      />
                    </label>
                  </div>
                </div>

                {/* Band 2: Live State / Switch / RTPC Preset Controls (ONLY shown when project defines params!) */}
                {p.params.length > 0 && (
                  <div className="transport-sync-bar" aria-label={t('实时游戏同步预设', 'Live Game Sync Presets')}>
                    {p.params.map((pr) =>
                      pr.type === 'rtpc' ? (
                        <div className="sync-chip rtpc" key={pr.uuid}>
                          <span className="sync-chip-name">{pr.name}</span>
                          <input
                            type="range"
                            aria-label={`Transport ${pr.name}`}
                            min={pr.range.min}
                            max={pr.range.max}
                            step={(pr.range.max - pr.range.min) / 100}
                            value={Number(liveSyncs[pr.uuid] ?? pr.default)}
                            onChange={(e) => applyLiveSync(pr.uuid, Number(e.target.value))}
                          />
                          <div className="sync-preset-btns">
                            {[0, 0.5, 1].map((r) => {
                              const val = +(pr.range.min + (pr.range.max - pr.range.min) * r).toFixed(1);
                              const active = Math.abs(Number(liveSyncs[pr.uuid] ?? pr.default) - val) < 0.05;
                              return (
                                <button
                                  type="button"
                                  key={r}
                                  className={active ? 'active' : ''}
                                  onClick={() => applyLiveSync(pr.uuid, val)}
                                >
                                  {Math.round(r * 100)}%
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ) : (
                        <div className="sync-chip discrete" key={pr.uuid}>
                          <span className="sync-chip-name">{pr.name}</span>
                          <div className="sync-preset-btns">
                            {pr.values.map((val) => {
                              const active = String(liveSyncs[pr.uuid] ?? pr.default) === val;
                              return (
                                <button
                                  type="button"
                                  key={val}
                                  className={active ? 'active' : ''}
                                  onClick={() => applyLiveSync(pr.uuid, val)}
                                >
                                  {val}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ),
                    )}
                  </div>
                )}
              </div>

              <div className="transport-bottom">
                <div className="transport-status-wrap">
                  <span className="status-dot" />
                  <span>{status}</span>
                </div>
                <span className="muted" style={{ flex: '0 0 auto' }}>
                  {saved === version
                    ? t('已保存', 'Saved')
                    : autoSaved === version
                      ? t('已自动保存', 'Autosaved')
                      : t('未保存', 'Unsaved')}
                </span>
              </div>
            </section>

            <SplitHandle
              direction="vertical"
              ariaLabel={t("调整试听面板与运行时监视器宽度", "Resize Transport and Runtime Monitor")}
              onDrag={(d) => {
                const total = bottomRef.current?.getBoundingClientRect().width ?? 1200;
                updateLayout((l) => ({
                  ...l,
                  transportRatio: clamp(l.transportRatio + d / Math.max(400, total), 0.36, 0.66),
                }));
              }}
              onDoubleClick={() => updateLayout({ transportRatio: DEFAULT_LAYOUT.transportRatio })}
            />

            <section className="panel runtime-panel" style={{ flex: '1 1 auto' }}>
              <div className="panel-heading">
                <div className="panel-heading-left">
                  <IconActivity size={14} />
                  <span>{t('性能监视器', 'Performance Monitor')}</span>
                  <span className={`live-badge ${profilingActive && player.runtime ? 'on' : ''}`}>
                    {profilingActive && player.runtime ? t('实时', 'LIVE') : t('空闲', 'IDLE')}
                  </span>
                </div>
                <div className="button-row">
                  <span className="monitor-legend">
                    <i className="metric-dot blue" /> {t('声部', 'Voices')}: <strong>{stats?.engine.physicalVoices ?? 0}</strong>
                  </span>
                  <span className="monitor-legend">
                    <i className="metric-dot amber" /> PCM: <strong>{formatSize(stats?.resources.steadyPcm ?? 0)}</strong>
                  </span>
                  <button
                    className={`btn compact ${profilingActive ? 'danger' : ''}`}
                    style={{ height: 22, fontSize: 10 }}
                    onClick={() => setProfilingActive((v) => !v)}
                  >
                    {profilingActive ? t('停止采集', 'Stop') : t('开始采集', 'Capture')}
                  </button>
                  <button
                    className="btn compact"
                    style={{ height: 22, fontSize: 10 }}
                    onClick={() => setStudioMode('profiler')}
                  >
                    {t('展开 Profiler', 'Profiler')} <IconArrowUpRight size={11} />
                  </button>
                </div>
              </div>

              <div className="runtime-body">
                <RuntimeCoordinateChart samples={history} t={t} />
                <div className="runtime-footer-strip">
                  <span>
                    {t('逻辑', 'Logical')} <strong className="mono">{stats?.engine.logicalVoices ?? 0}</strong> ·{' '}
                    {t('物理', 'Physical')} <strong className="mono">{stats?.engine.physicalVoices ?? 0}</strong> ·{' '}
                    {t('错误', 'Errors')}{' '}
                    <strong className="mono">{errors.length + (stats?.engine.errors.length ?? 0)}</strong>
                  </span>
                  <span className="muted" title={errors.at(-1) ?? ''}>
                    {errors.at(-1) ??
                      (remoteMetrics && Date.now() - remoteMetrics.tsMs < 4000
                        ? t('远程 · {name}', 'Remote · {name}', { name: remoteMetrics.source })
                        : t('遥测就绪 · BroadcastChannel', 'Telemetry Ready · BroadcastChannel'))}
                  </span>
                </div>
              </div>
            </section>
          </footer>
        </>
      )}

      {showHub && (
        <ProjectHub
          project={p}
          native={native}
          busy={busy}
          t={t}
          onContinue={() => setShowHub(false)}
          onOpenSettings={() => setShowSettings(true)}
          onNewProject={(name) =>
            void run(async () => {
              await save(false).catch(() => {});
              await replace(await call<Snapshot>('project_new', { name }));
            })
          }
          onOpenFolder={() =>
            void run(async () => {
              await save(false).catch(() => {});
              const opened = await chooseProject('open');
              if ('project' in opened) await replace(opened);
            })
          }
          onOpenStarter={() =>
            void run(async () => {
              await saveQueue.current.catch(() => {});
              await replace(await call<Snapshot>('project_example'));
            })
          }
        />
      )}

      {showSettings && (
        <SettingsModal
          project={p}
          language={language}
          onLanguageChange={changeLanguage}
          codec={codec}
          onCodecChange={changeCodec}
          bitrate={bitrate}
          onBitrateChange={changeBitrate}
          showExplorerB={layout.showExplorerB}
          onToggleExplorerB={() => updateLayout((l) => ({ ...l, showExplorerB: !l.showExplorerB }))}
          showInspector={layout.showInspector}
          onToggleInspector={() => updateLayout((l) => ({ ...l, showInspector: !l.showInspector }))}
          onResetLayout={() => updateLayout(DEFAULT_LAYOUT)}
          native={native}
          busy={busy}
          t={t}
          onEditProject={edit}
          aapi={aapiAvailable ? aapiStatus : undefined}
          aapiPreferences={aapiPreferences}
          onAapiPreferenceChange={changeAapiPreferences}
          onOpenHub={() => setShowHub(true)}
          onNewProject={() =>
            void run(async () => {
              await save(false).catch(() => {});
              await replace(
                await call<Snapshot>('project_new', {
                  name: `Project_${new Date().toISOString().slice(0, 10)}`,
                }),
              );
            })
          }
          onOpenFolder={() =>
            void run(async () => {
              await save(false).catch(() => {});
              const opened = await chooseProject('open');
              if ('project' in opened) await replace(opened);
            })
          }
          onOpenStarter={() =>
            void run(async () => {
              await saveQueue.current.catch(() => {});
              await replace(await call<Snapshot>('project_example'));
            })
          }
          onValidate={handleValidate}
          onClose={() => setShowSettings(false)}
        />
      )}

      {osDropActive && (
        <div className="os-drop-overlay">
          <strong>{t('释放以导入无损音频', 'Drop Lossless Audio to Import')}</strong>
          <span>WAV / FLAC · {t('导入素材并创建对应的 Sound', 'Imports assets and creates linked Sounds')}</span>
        </div>
      )}

      <dialog
        ref={quitDialog}
        className="quit-dialog"
        aria-labelledby="quit-title"
        onCancel={(e) => {
          e.preventDefault();
          if (!quitInProgress.current) { setShowQuit(false); setQuitError(''); }
        }}
      >
        <h2 id="quit-title">{t('退出前保存工程？', 'Save project before quitting?')}</h2>
        <p>{t('工程「{name}」有未保存的改动。', '“{name}” has unsaved changes.', { name: String(p.name) })}</p>
        {quitError && <p role="alert" className="error-text">{quitError}</p>}
        <div className="button-row">
          <button className="btn" type="button" disabled={quitting} onClick={() => { setShowQuit(false); setQuitError(''); }}>
            {t('取消', 'Cancel')}
          </button>
          <button className="btn danger" type="button" disabled={quitting} onClick={() => void finishQuit('discard')}>
            {t('放弃改动并退出', 'Discard Changes and Quit')}
          </button>
          <button className="btn primary" type="button" disabled={quitting} onClick={() => void finishQuit('save')}>
            {t('保存并退出', 'Save and Quit')}
          </button>
        </div>
      </dialog>

      <ContextMenu menu={menu} onClose={() => setMenu(null)} />

      <input
        type="file"
        accept=".wav,.flac"
        multiple
        ref={fileInput}
        hidden
        onChange={(e) => {
          const files = e.target.files ? [...e.target.files] : [];
          e.target.value = '';
          void run(async () => imported(await importAudio(files)));
        }}
      />
    </main>
  );
}

function Explorer({
  project,
  kind,
  onKind,
  selection,
  select,
  renamingId,
  onClearRename,
  onCommitRenameWorkUnit,
  onCommitRenameObject,
  t,
  title,
  width,
  className = '',
  liveSyncs,
  importClick,
  onAdd,
  onAddParam,
  onApplySync,
  onOpenNewContainerMenu,
  onOpenNewSyncMenu,
  onCreateWorkUnit,
  onOpenObjectMenu,
  onOpenWorkUnitMenu,
  onOpenSyncValueMenu,
  onDropOnWorkUnit,
  onDropOnContainer,
  onOpenPanelMenu,
}: {
  project: Project;
  kind: Kind;
  onKind(k: Kind): void;
  selection: { kind: Kind; id: string };
  select(k: Kind, id: string): void;
  renamingId: string | null;
  onClearRename: () => void;
  onCommitRenameWorkUnit: (wuId: string, name: string) => void;
  onCommitRenameObject: (k: Kind, uuid: string, name: string) => void;
  t: Translate;
  title: string;
  width: number;
  className?: string;
  liveSyncs: Record<string, string | number>;
  importClick(): void;
  onAdd(k: Kind): void;
  onAddParam(type: Param['type']): void;
  onApplySync(paramUuid: string, value: string | number): void;
  onOpenNewContainerMenu(e: React.MouseEvent): void;
  onOpenNewSyncMenu(e: React.MouseEvent): void;
  onCreateWorkUnit(): void;
  onOpenObjectMenu: (e: React.MouseEvent, k: Kind, item: { uuid: string; [key: string]: unknown }) => void;
  onOpenWorkUnitMenu: (e: React.MouseEvent, workUnitUuid: string, treeKind: HierarchyKind) => void;
  onOpenSyncValueMenu: (e: React.MouseEvent, param: Param, value: string) => void;
  onDropOnWorkUnit: (workUnitUuid: string, droppedKind: Kind, droppedUuid: string) => void;
  onDropOnContainer: (containerUuid: string, droppedKind: Kind, droppedUuid: string) => void;
  onOpenPanelMenu: (e: React.MouseEvent, k: Kind) => void;
}) {
  const [query, setQuery] = useState('');
  const activeKind: Kind = kind === 'assets' ? 'sounds' : kind;
  const q = query.trim().toLowerCase();
  const itemCount = useMemo(() => {
    if (activeKind === 'sounds') {
      const assetMap = new Map(project.assets.map((a) => [a.uuid, a]));
      const soundCount = project.sounds.filter((s) => {
        if (!q) return true;
        if (nameOf(s).toLowerCase().includes(q)) return true;
        if (s.type === 'single') {
          const a = assetMap.get(s.assetId);
          return Boolean(a && nameOf(a).toLowerCase().includes(q));
        }
        return false;
      }).length;
      const wrappedAssetIds = new Set(project.sounds.filter((s) => s.type === 'single').map((s) => s.assetId));
      const orphanCount = project.assets.filter(
        (a) => !wrappedAssetIds.has(a.uuid) && (!q || nameOf(a).toLowerCase().includes(q)),
      ).length;
      return soundCount + orphanCount;
    }
    return project[activeKind].filter((v) => !q || nameOf(v).toLowerCase().includes(q)).length;
  }, [project, activeKind, q]);
  const useHierarchy = activeKind === 'sounds' || activeKind === 'events' || activeKind === 'banks';

  return (
    <aside
      className={`panel explorer ${className}`}
      style={{ width }}
      onContextMenu={(e) => {
        e.preventDefault();
        if (activeKind === 'params') onOpenNewSyncMenu(e);
        else onOpenPanelMenu(e, activeKind);
      }}
    >
      <div className="panel-heading">
        <div className="panel-heading-left">
          <span>{t('资源管理器', 'Explorer')}</span>
          <span className="kbd">{title}</span>
        </div>
        <div className="button-row">
          {useHierarchy && (
            <button
              className="btn icon-only compact"
              title={t('新建工作单元文件夹 (WorkUnit)', 'New WorkUnit folder')}
              onClick={onCreateWorkUnit}
            >
              <IconFolder size={13} />
            </button>
          )}
          {activeKind === 'sounds' ? (
            <>
              <button
                className="btn icon-only compact"
                aria-label={`Import ${title}`}
                title={t('导入 WAV / FLAC 音频', 'Import WAV / FLAC audio')}
                onClick={importClick}
              >
                <IconUpload size={13} />
              </button>
              <button
                className="btn icon-only compact"
                aria-label={`New container ${title}`}
                title={t('新建容器（随机 / 序列 / 混层 / 切换）', 'New container (Random / Sequence / Layer / Switch)')}
                onClick={onOpenNewContainerMenu}
              >
                <IconPlus size={13} />
              </button>
            </>
          ) : activeKind === 'params' ? (
            <button
              className="btn icon-only compact"
              aria-label={`Import ${title}`}
              title={t('新建游戏同步（State / Switch / RTPC）', 'New Game Sync (State / Switch / RTPC)')}
              onClick={onOpenNewSyncMenu}
            >
              <IconPlus size={13} />
            </button>
          ) : (
            <button
              className="btn icon-only compact"
              aria-label={`Import ${title}`}
              title={t("新建：{kind}", "New: {kind}", { kind: objectKindLabel(t, activeKind) })}
              onClick={() => onAdd(activeKind)}
            >
              <IconPlus size={13} />
            </button>
          )}
        </div>
      </div>

      <div className="explorer-tabs">
        {(['sounds', 'events', 'params', 'banks'] as const).map((v) => (
          <button
            key={v}
            title={objectKindLabel(t, v)}
            aria-label={`${title} ${objectKindLabel(t, v)}`}
            className={v === activeKind ? 'active' : ''}
            onClick={() => onKind(v)}
          >
            <KindIcon kind={v} size={14} />
          </button>
        ))}
      </div>

      <div className="search">
        <IconSearch size={13} />
        <input
          aria-label={`Search ${title}`}
          placeholder={t('筛选对象…', 'Filter objects…')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <div className="tree-heading">
        <span>{objectKindLabel(t, activeKind)}</span>
        <span>{itemCount}</span>
      </div>

      {useHierarchy ? (
        <WwiseHierarchyTree
          project={project}
          kind={activeKind}
          query={query}
          selectedId={selection.id}
          selectedKind={selection.kind}
          renamingId={renamingId}
          onClearRename={onClearRename}
          onCommitRenameWorkUnit={onCommitRenameWorkUnit}
          onCommitRenameObject={onCommitRenameObject}
          t={t}
          onSelect={select}
          onOpenObjectMenu={onOpenObjectMenu}
          onOpenWorkUnitMenu={onOpenWorkUnitMenu}
          onDropOnWorkUnit={onDropOnWorkUnit}
          onDropOnContainer={onDropOnContainer}
        />
      ) : (
        <WwiseSyncsTree
          project={project}
          query={query}
          selectedId={selection.id}
          selectedKind={selection.kind}
          liveSyncs={liveSyncs}
          renamingId={renamingId}
          onClearRename={onClearRename}
          onCommitRenameObject={onCommitRenameObject}
          t={t}
          onSelect={select}
          onAddParam={onAddParam}
          onApplySync={onApplySync}
          onOpenObjectMenu={onOpenObjectMenu}
          onOpenValueMenu={onOpenSyncValueMenu}
        />
      )}

      <div className="explorer-footer">
        <span>{project.workUnits.length} {t("工作单元", "WorkUnits")}</span>
        <span>
          {itemCount} {t('对象', 'objects')}
        </span>
      </div>
    </aside>
  );
}

function Bindings({
  entity,
  kind,
  project,
  mediaOnlyGain = false,
  edit,
  t,
}: {
  entity: Sound | Event;
  kind: 'sounds' | 'events';
  project: Project;
  mediaOnlyGain?: boolean;
  edit: Edit;
  t: Translate;
}) {
  const change = (apply: (bindings: NonNullable<Sound['bindings']>) => void) =>
    edit('RTPC binding', (p) => {
      const obj = p[kind].find((v) => v.uuid === entity.uuid);
      if (obj) {
        obj.bindings ??= [];
        apply(obj.bindings);
      }
    });

  return (
    <section className="bindings">
      <h4>RTPC {t('绑定', 'Bindings')}</h4>
      {(entity.bindings ?? []).map((b, i) => (
        <div className="binding-row" key={i}>
          <select
            aria-label={`Binding parameter ${i}`}
            value={b.parameterId}
            onChange={(e) =>
              change((bs) => {
                bs[i]!.parameterId = e.target.value;
              })
            }
          >
            {project.params
              .filter((p) => p.type === 'rtpc')
              .map((p) => (
                <option key={p.uuid} value={p.uuid}>
                  {p.name}
                </option>
              ))}
          </select>
          <select
            aria-label={`Binding target ${i}`}
            value={b.target}
            onChange={(e) =>
              change((bs) => {
                bs[i]!.target = e.target.value as 'gain' | 'pitch' | 'filter';
              })
            }
          >
            {(['gain', 'pitch', 'filter'] as const).map((v) => (
              <option key={v} value={v} disabled={mediaOnlyGain && v !== 'gain'}>
                {v}
              </option>
            ))}
          </select>
          <button className="btn icon-only compact" style={{ width: 26, height: 26 }} aria-label={t("移除绑定", "Remove binding")} onClick={() => change((bs) => bs.splice(i, 1))}>
            <IconClose size={11} />
          </button>
        </div>
      ))}
      <button
        className="btn compact"
        disabled={!project.params.some((p) => p.type === 'rtpc')}
        onClick={() =>
          change((bs) => {
            const p = project.params.find((item) => item.type === 'rtpc');
            if (p) bs.push({ parameterId: p.uuid, target: 'gain' });
          })
        }
      >
        <IconPlus size={12} /> {t('添加绑定', 'Add binding')}
      </button>
    </section>
  );
}

function SoundBindingsEditor({
  sound,
  project,
  edit,
  liveSyncs,
  onApplySync,
  onSelectObject,
  onAddParam,
  onAttachStateGroup,
  onDetachStateGroup,
  onSetStateOffset,
  t,
}: {
  sound: Sound;
  project: Project;
  edit: Edit;
  liveSyncs: Record<string, string | number>;
  onApplySync: (paramUuid: string, value: string | number) => void;
  onSelectObject: (kind: Kind, uuid: string) => void;
  onAddParam: (type: Param['type']) => void;
  onAttachStateGroup: (stateParamUuid: string) => void;
  onDetachStateGroup: (stateParamUuid: string) => void;
  onSetStateOffset: (stateParamUuid: string, stateValue: string, gainDb: number) => void;
  t: Translate;
}) {
  const mediaSound = isMediaSound(project, sound.uuid);
  const rtpcParams = project.params.filter((p) => p.type === 'rtpc');
  const stateParams = project.params.filter((p) => p.type === 'state');
  const [pickStateGroupId, setPickStateGroupId] = useState('');

  const attachedGroupIds = [...new Set((sound.stateOffsets ?? []).map((o) => o.parameterId))];
  const attachedGroups = attachedGroupIds
    .map((gid) => stateParams.find((st) => st.uuid === gid))
    .filter((st): st is Extract<Param, { type: 'state' }> => Boolean(st && st.type === 'state'));
  const availableStateGroups = stateParams.filter((st) => !attachedGroupIds.includes(st.uuid));
  const selectedAddGroup =
    availableStateGroups.find((g) => g.uuid === pickStateGroupId)?.uuid ?? availableStateGroups[0]?.uuid ?? '';

  const changeSound = (fn: (s: Sound) => void) =>
    edit('Sound parameter binding', (p) => {
      const target = p.sounds.find((item) => item.uuid === sound.uuid);
      if (target) fn(target);
    });

  return (
    <>
      <div className="editor-heading">
        <div>
          <small>{t("音频对象 / RTPC 与状态绑定", "AUDIO OBJECT / RTPC & STATE BINDINGS")}</small>
          <h1>{nameOf(sound)}</h1>
        </div>
        <span className="chip blue">
          {(sound.bindings?.length ?? 0)} RTPC · {(sound.stateOffsets?.length ?? 0)} {t("状态", "State")}
        </span>
      </div>

      {/* 1. RTPC Continuous Parameter Bindings on this Audio/Sound object */}
      <section className="section">
        <div className="section-title">
          <h3>
            <IconSliders size={13} style={{ verticalAlign: '-2px', marginRight: 6 }} />
            {t('RTPC 连续参数绑定（音频对象驱动曲线）', 'RTPC Continuous Parameter Bindings')}
          </h3>
          <div className="button-row">
            {rtpcParams.length > 0 ? (
              <button
                className="btn compact blue"
                onClick={() =>
                  changeSound((s) => {
                    s.bindings ??= [];
                    s.bindings.push({ parameterId: rtpcParams[0]!.uuid, target: 'gain' });
                  })
                }
              >
                <IconPlus size={12} /> {t('绑定 RTPC', 'Bind RTPC')}
              </button>
            ) : (
              <button className="btn compact" onClick={() => onAddParam('rtpc')}>
                <IconPlus size={12} /> {t('先新建 RTPC 参数', 'Create RTPC Param')}
              </button>
            )}
          </div>
        </div>

        {mediaSound && (
          <p className="muted">
            {t(
              'Media 长音乐仅支持绑定 Gain（dB）调制，不支持 Pitch 或 Filter。',
              'Media BGM supports Gain (dB) bindings only (Pitch & Filter are disabled for Media).',
            )}
          </p>
        )}

        {(sound.bindings ?? []).length ? (
          <div className="binding-cards">
            {(sound.bindings ?? []).map((b, i) => {
              const pr = rtpcParams.find((item) => item.uuid === b.parameterId);
              const liveVal = pr && pr.type === 'rtpc' ? Number(liveSyncs[pr.uuid] ?? pr.default) : 0;
              const evaluated = pr && pr.type === 'rtpc' ? evaluateCurve(pr.curve, liveVal) : 0;
              return (
                <div className="binding-card" key={`${b.parameterId}-${b.target}-${i}`}>
                  <div className="binding-card-row">
                    <Select
                      label={t('RTPC 参数', 'RTPC Parameter')}
                      value={b.parameterId}
                      onChange={(pid) =>
                        changeSound((s) => {
                          if (s.bindings?.[i]) s.bindings[i]!.parameterId = pid;
                        })
                      }
                    >
                      {rtpcParams.map((item) => (
                        <option key={item.uuid} value={item.uuid}>
                          {item.name} ({item.type === 'rtpc' ? `${item.range.min}..${item.range.max} ${item.unit}` : ''})
                        </option>
                      ))}
                    </Select>
                    <Select
                      label={t('调制属性', 'Target Property')}
                      value={b.target}
                      onChange={(target) =>
                        changeSound((s) => {
                          if (s.bindings?.[i]) s.bindings[i]!.target = target as 'gain' | 'pitch' | 'filter';
                        })
                      }
                    >
                      <option value="gain">{t('音量 Gain (dB)', 'Gain (dB)')}</option>
                      <option value="pitch" disabled={mediaSound}>
                        {t('音高 Pitch (st)', 'Pitch (st)')}
                      </option>
                      <option value="filter" disabled={mediaSound}>
                        {t('低通滤波 Filter (Hz)', 'Lowpass Filter (Hz)')}
                      </option>
                    </Select>
                    <div className="binding-eval-pill">
                      <span>{t('当前求值', 'Live Out')}</span>
                      <strong className="mono">
                        {evaluated.toFixed(1)} {b.target === 'gain' ? 'dB' : b.target === 'pitch' ? 'st' : 'Hz'}
                      </strong>
                    </div>
                    <div className="button-row" style={{ alignSelf: 'end' }}>
                      {pr && (
                        <button
                          className="btn compact"
                          title={t('编辑此 RTPC 曲线', 'Edit RTPC Curve')}
                          onClick={() => onSelectObject('params', pr.uuid)}
                        >
                          {t('曲线', 'Curve')} <IconArrowUpRight size={11} />
                        </button>
                      )}
                      <button
                        className="btn icon-only compact"
                        style={{ width: 28, height: 28 }}
                        aria-label={`Remove RTPC binding ${i}`}
                        onClick={() =>
                          changeSound((s) => {
                            s.bindings?.splice(i, 1);
                          })
                        }
                      >
                        <IconClose size={12} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="muted">
            {t(
              '当前声音尚未绑定 RTPC。点击右上角“绑定 RTPC”将游戏实时数值映射到此音频的音量、音高或滤波。',
              'No RTPC bound yet. Click "Bind RTPC" to map continuous game parameters to Gain, Pitch, or Filter.',
            )}
          </p>
        )}
      </section>

      {/* 2. Wwise-style States Tab: Add/Remove State Groups, edit Gain (dB) per State in table */}
      <section className="section">
        <div className="section-title">
          <h3>
            <IconBolt size={13} style={{ verticalAlign: '-2px', marginRight: 6 }} />
            {t('State 状态组响应（Wwise States 表 · 真实运行时平滑生效）', 'State Groups & Property Offsets (Wwise States)')}
          </h3>
          <div className="button-row">
            {availableStateGroups.length > 0 ? (
              <div className="source-join-row">
                <select
                  aria-label={t('选择 State 状态组', 'Select State Group')}
                  value={selectedAddGroup}
                  onChange={(e) => setPickStateGroupId(e.target.value)}
                >
                  {availableStateGroups.map((g) => (
                    <option key={g.uuid} value={g.uuid}>
                      {g.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn compact blue"
                  disabled={!selectedAddGroup}
                  onClick={() => selectedAddGroup && onAttachStateGroup(selectedAddGroup)}
                >
                  <IconPlus size={12} /> {t('添加 State Group', 'Add State Group')}
                </button>
              </div>
            ) : stateParams.length === 0 ? (
              <button className="btn compact" onClick={() => onAddParam('state')}>
                <IconPlus size={12} /> {t('先新建 State 参数', 'Create State Group')}
              </button>
            ) : (
              <span className="muted" style={{ fontSize: 11 }}>{t('已添加全部状态组', 'All State Groups added')}</span>
            )}
          </div>
        </div>

        {attachedGroups.length > 0 ? (
          <div className="wwise-state-group-list">
            {attachedGroups.map((group) => {
              const activeVal = String(liveSyncs[group.uuid] ?? group.default);
              return (
                <div className="wwise-state-group-card" key={group.uuid}>
                  <div className="wwise-state-group-head">
                    <div className="button-row">
                      <span className="wwise-badge sync-state">ST</span>
                      <strong>{group.name}</strong>
                      <span className="chip">{group.smoothingMs} ms</span>
                    </div>
                    <div className="button-row">
                      <button
                        type="button"
                        className="btn compact"
                        onClick={() => onSelectObject('params', group.uuid)}
                      >
                        {t('管理状态组', 'Open Group')} <IconArrowUpRight size={11} />
                      </button>
                      <button
                        type="button"
                        className="btn compact danger"
                        onClick={() => onDetachStateGroup(group.uuid)}
                      >
                        {t('移除状态组', 'Remove Group')}
                      </button>
                    </div>
                  </div>
                  <div className="wwise-state-table">
                    {group.values.map((val) => {
                      const existing = (sound.stateOffsets ?? []).find(
                        (o) => o.parameterId === group.uuid && o.value === val,
                      );
                      const gainVal = existing?.gainDb ?? 0;
                      const isMatched = activeVal === val;
                      const isDefault = group.default === val;
                      return (
                        <div className={`state-offset-row wwise-state-table-row ${isMatched ? 'matched' : ''}`} key={val}>
                          <div className="wwise-state-cell-name">
                            <span className={`sync-value-dot ${isMatched ? 'on' : ''}`} />
                            <strong>{val}</strong>
                            {isDefault && <span className="sync-default-tag">{t('默认', 'Def')}</span>}
                          </div>
                          <NumberField
                            label={t('音量偏移', 'Gain Offset')}
                            value={gainVal}
                            min={-120}
                            max={24}
                            step={0.5}
                            unit="dB"
                            onChange={(v) => onSetStateOffset(group.uuid, val, v)}
                          />
                          <button
                            type="button"
                            className={`btn compact ${isMatched ? 'blue' : ''}`}
                            style={{ alignSelf: 'end' }}
                            title={t('点击切换当前实时状态以试听效果', 'Switch live state to audition this response')}
                            onClick={() => onApplySync(group.uuid, val)}
                          >
                            {isMatched ? t('当前生效', 'Active') : t('试听此状态', 'Test')}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="muted">
            {t(
              '当前声音未挂载任何 State 状态组。点击右上角「添加 State Group」即可像 Wwise 一样为每个状态设置音量偏移（例如 Combat = -6 dB）。',
              'No State Groups attached yet. Click "Add State Group" above to configure per-state Gain offsets (e.g. Combat = -6 dB).',
            )}
          </p>
        )}
      </section>

      {/* 3. Switch Container Branch Overview */}
      <section className="section">
        <div className="section-title">
          <h3>
            <IconSwitch size={13} style={{ verticalAlign: '-2px', marginRight: 6 }} />
            {t('Switch / State 素材切换容器', 'Switch / State Branch Container')}
          </h3>
          {sound.type === 'switch' && (
            <span className="chip blue">
              {project.params.find((pr) => pr.uuid === sound.parameterId)?.name ?? 'Switch'}
            </span>
          )}
        </div>
        {sound.type === 'switch' ? (
          <div className="button-row">
            {sound.branches.map((br) => {
              const pr = project.params.find((item) => item.uuid === sound.parameterId);
              const active = pr && pr.type !== 'rtpc' && String(liveSyncs[pr.uuid] ?? pr.default) === br.value;
              const child = project.sounds.find((s) => s.uuid === br.soundId);
              return (
                <button
                  key={br.value}
                  className={`btn compact ${active ? 'blue' : ''}`}
                  onClick={() => pr && onApplySync(pr.uuid, br.value)}
                >
                  {br.value} → {child ? nameOf(child) : '?'}
                </button>
              );
            })}
          </div>
        ) : (
          <p className="muted">
            {t(
              '如需按材质/状态（Switch / State）切换播放不同音频素材，请在资源树中创建「条件切换容器 (Switch Container)」并在「层次与属性」中指派各分支声音。',
              'To switch between different audio clips based on Switch/State values, use a Switch Container in the Hierarchy.',
            )}
          </p>
        )}
      </section>
    </>
  );
}

function BlueprintNodeInspector({
  event,
  nodeIndex,
  project,
  t,
  onClose,
  onEdit,
  onChangeType,
  onRewireTrigger,
  onRewireSound,
  onSelectSound,
  onDelete,
}: {
  event: Event;
  nodeIndex: number;
  project: Project;
  t: Translate;
  onClose: () => void;
  onEdit: (label: string, apply: (p: Project) => void) => void;
  onChangeType: (mode: BlueprintActionMode) => void;
  onRewireTrigger: (source: TriggerSource) => void;
  onRewireSound: (soundId: string) => void;
  onSelectSound: (soundId: string) => void;
  onDelete: () => void;
}) {
  const action = event.actions[nodeIndex];
  if (!action) return null;
  const mode = actionModeOf(action);
  const stateParams = project.params.filter((p) => p.type === 'state');
  const rtpcParams = project.params.filter((p) => p.type === 'rtpc');
  const delayValue = action.op !== 'delay' && typeof action.delayMs === 'number' ? action.delayMs : 0;

  const triggerCode =
    action.op === 'delay'
      ? 'event'
      : action.unwired
        ? 'none'
        : action.after
          ? `${action.after.index}:${action.after.on}`
          : 'event';

  const applyTriggerCode = (code: string) => {
    if (code === 'none') onRewireTrigger({ from: 'none' });
    else if (code === 'event') onRewireTrigger({ from: 'event' });
    else {
      const [idxStr, port] = code.split(':');
      const idx = Number(idxStr);
      if (Number.isInteger(idx) && (port === 'start' || port === 'end')) {
        onRewireTrigger({ from: idx, on: port });
      }
    }
  };

  const editAction = (fn: (ev: Event) => void) =>
    onEdit('Edit blueprint node', (p) => {
      const target = p.events.find((e) => e.uuid === event.uuid);
      if (target) fn(target);
    });

  const activeState = action.op === 'setState' ? stateParams.find((p) => p.uuid === action.parameterId) : undefined;
  const activeRtpc = action.op === 'setRTPC' ? rtpcParams.find((p) => p.uuid === action.parameterId) : undefined;

  return (
    <div className="bp-inspector-card" aria-label={t('选中蓝图节点属性', 'Selected Blueprint Node')}>
      <div className="bp-inspector-head">
        <span>
          {t('蓝图节点', 'Blueprint Node')} <strong>#{String(nodeIndex + 1).padStart(2, '0')}</strong>
        </span>
        <button
          type="button"
          className="btn icon-only compact"
          style={{ width: 22, height: 22 }}
          title={t('取消选中节点', 'Deselect node')}
          onClick={onClose}
        >
          <IconClose size={11} />
        </button>
      </div>

      {mode !== 'delay' && (
        <Select
          label={t('动作类型（可原地变更）', 'Action Type (In-Place)')}
          value={mode}
          onChange={(v) => onChangeType(v as BlueprintActionMode)}
        >
          <option value="play" disabled={!project.sounds.length}>
            {t('Play Sound · 播放声音', 'Play Sound')}
          </option>
          <option value="setGainBus">{t('Set Bus Vol · 设置总线音量', 'Set Bus Volume')}</option>
          <option value="setGainInstance">{t('Set Inst Vol · 设置实例音量', 'Set Instance Volume')}</option>
          <option value="stopSelf">{t('Stop Self · 停止当前事件', 'Stop Self')}</option>
          <option value="setState" disabled={stateParams.length === 0}>
            {t('Set State · 切换全局状态', 'Set State')}
          </option>
          <option value="setRTPC" disabled={rtpcParams.length === 0}>
            {t('Set RTPC · 设定实时参数', 'Set RTPC')}
          </option>
        </Select>
      )}

      {action.op !== 'delay' && (
        <div className="bp-inspector-trigger">
          <Select label={t('触发连线来源', 'Trigger Connection')} value={triggerCode} onChange={applyTriggerCode}>
            <option value="none">{t('未连接（不执行）', 'Unwired (Inactive)')}</option>
            <option value="event">{t('On Event · 事件并列触发', 'On Event (Parallel)')}</option>
            {event.actions.map((up, upIdx) => {
              if (upIdx === nodeIndex || up.op === 'stopSelf' || up.op === 'delay') return null;
              if (wouldCreateActionCycle(event.actions, nodeIndex, upIdx)) return null;
              const tag = `#${String(upIdx + 1).padStart(2, '0')}`;
              if (up.op === 'play') {
                const upSound = project.sounds.find((s) => s.uuid === up.soundId);
                const sName = upSound ? nameOf(upSound) : t('声音', 'Sound');
                return (
                  <optgroup key={upIdx} label={t('{tag} 播放（{name}）', '{tag} Play ({name})', { tag, name: sName })}>
                    <option value={`${upIdx}:start`}>{t("{tag} 同时（并列分支）", "{tag} On Start (Parallel)", { tag })}</option>
                    <option value={`${upIdx}:end`}>{t("{tag} 播完（顺序串联）", "{tag} On Finished (Sequential)", { tag })}</option>
                  </optgroup>
                );
              }
              return (
                <option key={upIdx} value={`${upIdx}:end`}>
                  {t("在 {tag} 执行 {action} 后", "After {tag} {action}", { tag, action: up.op === 'setGain' ? t('设置增益', 'Set gain') : up.op === 'setState' ? t('设置状态', 'Set State') : t('设置 RTPC', 'Set RTPC') })}
                </option>
              );
            })}
          </Select>
        </div>
      )}

      {action.op === 'play' && (
        <>
          <Select label={t('目标声音', 'Target Sound')} value={action.soundId} onChange={onRewireSound}>
            {project.sounds.map((s) => (
              <option key={s.uuid} value={s.uuid}>
                {nameOf(s)} ({soundTypeLabel(t, s.type)})
              </option>
            ))}
          </Select>
          <div className="bp-inspector-grid2">
            <NumberField
              label={t('延迟', 'Delay')}
              value={delayValue}
              min={0}
              max={60000}
              step={10}
              unit="ms"
              disabled={isMediaEvent(project, event)}
              onChange={(v) =>
                editAction((ev) => {
                  const a = ev.actions[nodeIndex];
                  if (a?.op !== 'play') return;
                  if (v <= 0) delete a.delayMs;
                  else a.delayMs = v;
                })
              }
            />
            <NumberField
              label={t('淡入', 'Fade In')}
              value={typeof action.fadeInMs === 'number' ? action.fadeInMs : 0}
              min={0}
              max={60000}
              step={10}
              unit="ms"
              onChange={(v) =>
                editAction((ev) => {
                  const a = ev.actions[nodeIndex];
                  if (a?.op !== 'play') return;
                  if (v <= 0) delete a.fadeInMs;
                  else a.fadeInMs = v;
                })
              }
            />
          </div>
          <Select
            label={t('循环覆盖', 'Loop Override')}
            value={action.loop === undefined ? 'inherit' : action.loop ? 'loop' : 'once'}
            onChange={(v) =>
              editAction((ev) => {
                const a = ev.actions[nodeIndex];
                if (a?.op !== 'play') return;
                if (v === 'inherit') delete a.loop;
                else a.loop = v === 'loop';
              })
            }
          >
            <option value="inherit">{t('继承源设置', 'Inherit Source')}</option>
            <option value="loop">{t('无限循环 (Loop)', 'Infinite Loop')}</option>
            <option value="once">{t('强制单次 (One-Shot)', 'Force One-Shot')}</option>
          </Select>
          <button type="button" className="btn compact" onClick={() => onSelectSound(action.soundId)}>
            <IconArrowUpRight size={12} /> {t('打开声音对象（Bus / RTPC·State）', 'Inspect Sound Object')}
          </button>
        </>
      )}

      {action.op === 'setGain' && (
        <>
          {action.target === 'bus' && (
            <Select
              label={t('目标混音总线 (Bus)', 'Target Mixer Bus')}
              value={action.busId ?? project.buses[0]?.uuid ?? ''}
              onChange={(v) =>
                editAction((ev) => {
                  const a = ev.actions[nodeIndex];
                  if (a?.op === 'setGain') a.busId = v;
                })
              }
            >
              {project.buses.map((b) => (
                <option key={b.uuid} value={b.uuid}>
                  {b.name}
                </option>
              ))}
            </Select>
          )}
          <NumberField
            label={t('目标音量', 'Target Gain')}
            value={action.gainDb}
            min={-120}
            max={24}
            step={0.5}
            unit="dB"
            onChange={(v) =>
              editAction((ev) => {
                const a = ev.actions[nodeIndex];
                if (a?.op === 'setGain') a.gainDb = Math.max(-120, Math.min(24, v));
              })
            }
          />
          <div className="bp-preset-strip">
            {[
              { label: t('0dB 恢复', '0dB'), db: 0 },
              { label: t('-6dB 闪避', '-6dB'), db: -6 },
              { label: '-12dB', db: -12 },
              { label: t('静音', 'Mute'), db: -96 },
            ].map((preset) => (
              <button
                key={preset.db}
                type="button"
                className={`bp-preset-btn ${Math.abs(action.gainDb - preset.db) < 0.1 ? 'active' : ''}`}
                onClick={() =>
                  editAction((ev) => {
                    const a = ev.actions[nodeIndex];
                    if (a?.op === 'setGain') a.gainDb = preset.db;
                  })
                }
              >
                {preset.label}
              </button>
            ))}
          </div>
          <div className="bp-inspector-grid2">
            <NumberField
              label={t('淡变时间', 'Fade')}
              value={action.fadeMs}
              min={0}
              max={60000}
              step={10}
              unit="ms"
              onChange={(v) =>
                editAction((ev) => {
                  const a = ev.actions[nodeIndex];
                  if (a?.op === 'setGain') a.fadeMs = Math.max(0, v);
                })
              }
            />
            <NumberField
              label={t('延迟', 'Delay')}
              value={delayValue}
              min={0}
              max={60000}
              step={10}
              unit="ms"
              disabled={isMediaEvent(project, event)}
              onChange={(v) =>
                editAction((ev) => {
                  const a = ev.actions[nodeIndex];
                  if (a?.op !== 'setGain') return;
                  if (v <= 0) delete a.delayMs;
                  else a.delayMs = v;
                })
              }
            />
          </div>
        </>
      )}

      {action.op === 'stopSelf' && (
        <>
          <div className="bp-inspector-grid2">
            <NumberField
              label={t('延迟', 'Delay')}
              value={delayValue}
              min={0}
              max={60000}
              step={10}
              unit="ms"
              disabled={isMediaEvent(project, event)}
              onChange={(v) =>
                editAction((ev) => {
                  const a = ev.actions[nodeIndex];
                  if (a?.op !== 'stopSelf') return;
                  if (v <= 0) delete a.delayMs;
                  else a.delayMs = v;
                })
              }
            />
            <NumberField
              label={t('淡出', 'Fade Out')}
              value={action.fadeMs}
              min={0}
              max={60000}
              step={10}
              unit="ms"
              onChange={(v) =>
                editAction((ev) => {
                  const a = ev.actions[nodeIndex];
                  if (a?.op === 'stopSelf') a.fadeMs = Math.max(0, v);
                })
              }
            />
          </div>
          <div className="bp-preset-strip">
            {[
              { label: t('0ms 立即', '0ms'), ms: 0 },
              { label: '120ms', ms: 120 },
              { label: '500ms', ms: 500 },
            ].map((preset) => (
              <button
                key={preset.ms}
                type="button"
                className={`bp-preset-btn ${action.fadeMs === preset.ms ? 'active' : ''}`}
                onClick={() =>
                  editAction((ev) => {
                    const a = ev.actions[nodeIndex];
                    if (a?.op === 'stopSelf') a.fadeMs = preset.ms;
                  })
                }
              >
                {preset.label}
              </button>
            ))}
          </div>
        </>
      )}

      {action.op === 'setState' && (
        <>
          <Select
            label={t('状态参数 (State)', 'State Parameter')}
            value={action.parameterId}
            onChange={(v) =>
              editAction((ev) => {
                const a = ev.actions[nodeIndex];
                const found = stateParams.find((p) => p.uuid === v);
                if (a?.op === 'setState' && found && found.type === 'state') {
                  a.parameterId = found.uuid;
                  a.value = found.default;
                }
              })
            }
          >
            {stateParams.map((p) => (
              <option key={p.uuid} value={p.uuid}>
                {p.name}
              </option>
            ))}
          </Select>
          <Select
            label={t('切换目标值', 'Target Value')}
            value={action.value}
            onChange={(v) =>
              editAction((ev) => {
                const a = ev.actions[nodeIndex];
                if (a?.op === 'setState') a.value = v;
              })
            }
          >
            {(activeState?.type === 'state' ? activeState.values : [action.value]).map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </Select>
          <NumberField
            label={t('延迟', 'Delay')}
            value={delayValue}
            min={0}
            max={60000}
            step={10}
            unit="ms"
            onChange={(v) =>
              editAction((ev) => {
                const a = ev.actions[nodeIndex];
                if (a?.op !== 'setState') return;
                if (v <= 0) delete a.delayMs;
                else a.delayMs = v;
              })
            }
          />
        </>
      )}

      {action.op === 'setRTPC' && (
        <>
          <Select
            label="RTPC"
            value={action.parameterId}
            onChange={(v) =>
              editAction((ev) => {
                const a = ev.actions[nodeIndex];
                const found = rtpcParams.find((p) => p.uuid === v);
                if (a?.op === 'setRTPC' && found && found.type === 'rtpc') {
                  a.parameterId = found.uuid;
                  a.value = found.default;
                }
              })
            }
          >
            {rtpcParams.map((p) => (
              <option key={p.uuid} value={p.uuid}>
                {p.name}
              </option>
            ))}
          </Select>
          <NumberField
            label={t('设定数值', 'Target Value')}
            value={action.value}
            min={activeRtpc?.type === 'rtpc' ? activeRtpc.range.min : -1000}
            max={activeRtpc?.type === 'rtpc' ? activeRtpc.range.max : 1000}
            step={1}
            unit={activeRtpc?.type === 'rtpc' ? activeRtpc.unit : ''}
            onChange={(v) =>
              editAction((ev) => {
                const a = ev.actions[nodeIndex];
                if (a?.op === 'setRTPC') a.value = v;
              })
            }
          />
          <NumberField
            label={t('延迟', 'Delay')}
            value={delayValue}
            min={0}
            max={60000}
            step={10}
            unit="ms"
            onChange={(v) =>
              editAction((ev) => {
                const a = ev.actions[nodeIndex];
                if (a?.op !== 'setRTPC') return;
                if (v <= 0) delete a.delayMs;
                else a.delayMs = v;
              })
            }
          />
        </>
      )}

      <div className="bp-inspector-actions">
        {triggerCode !== 'none' && action.op !== 'delay' && (
          <button type="button" className="btn compact" onClick={() => onRewireTrigger({ from: 'none' })}>
            {t('断开连线', 'Disconnect')}
          </button>
        )}
        <button
          type="button"
          className="btn compact danger"
          disabled={event.actions.length <= 1}
          onClick={onDelete}
        >
          <IconTrash size={11} /> {t('删除节点', 'Delete')}
        </button>
      </div>
    </div>
  );
}

function SoundEditor({
  sound,
  project,
  edit,
  t,
  add,
  onConvertContainerType,
  onDropObject,
  onReorderChild,
  onSelectObject,
  onOpenBindings,
}: {
  sound: Sound;
  project: Project;
  edit: Edit;
  t: Translate;
  add(type: Sound['type']): void;
  onConvertContainerType(nextType: 'random' | 'sequence' | 'layer'): void;
  onDropObject: (kind: Kind, uuid: string) => void;
  onReorderChild: (from: number, to: number) => void;
  onSelectObject: (kind: Kind, uuid: string) => void;
  onOpenBindings: () => void;
}) {
  const [dragOver, setDragOver] = useState(false);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [rollHistory, setRollHistory] = useState<string[]>([]);
  const change = (fn: (s: Sound) => void) =>
    edit('Sound container', (p) => {
      const s = p.sounds.find((item) => item.uuid === sound.uuid);
      if (s) fn(s);
    });
  // Exclude self, cyclic ancestors, and media-backed single sounds when populating buffer containers
  const candidates = project.sounds.filter(
    (s) =>
      !wouldCreateSoundCycle(project.sounds, sound.uuid, s.uuid) &&
      (s.type !== 'single' || project.assets.find((a) => a.uuid === s.assetId)?.playbackMode !== 'media'),
  );

  const testRandomRoll = () => {
    if (sound.type !== 'random') return;
    const total = sound.weights.reduce((acc, w) => acc + Math.max(0, w), 0);
    if (total <= 0) return;
    const last = rollHistory[0];
    const items = sound.children.map((cid, i) => ({
      name: nameOf(project.sounds.find((s) => s.uuid === cid) ?? { name: '?' }),
      w: Math.max(0, sound.weights[i] ?? 0),
    }));
    const pool = sound.noRepeat && items.length > 1 ? items.filter((x) => x.name !== last) : items;
    const poolTotal = pool.reduce((a, b) => a + b.w, 0) || 1;
    let r = Math.random() * poolTotal;
    let pick = pool[pool.length - 1]!.name;
    for (const item of pool) {
      r -= item.w;
      if (r <= 0) {
        pick = item.name;
        break;
      }
    }
    setRollHistory((old) => [pick, ...old.slice(0, 7)]);
  };

  return (
    <>
      <div className="editor-heading">
        <div>
          <small>{t("容器与播放列表", "WWISE ACTOR-MIXER / CONTAINER & PLAYLIST")}</small>
          <h1>{nameOf(sound)}</h1>
        </div>
        <div className="button-row">
          <button className="btn compact blue" onClick={onOpenBindings}>
            <IconLink size={12} /> {t('RTPC / State 绑定', 'RTPC & State')} (
            {(sound.bindings?.length ?? 0) + (sound.stateOffsets?.length ?? 0)})
          </button>
          <span className="chip blue">
            {sound.type === 'sequence'
              ? t('序列播放列表 · SEQUENCE', 'PLAYLIST · SEQUENCE')
              : sound.type === 'layer'
                ? t('并列混层 · LAYER', 'PARALLEL · LAYER')
                : sound.type === 'random'
                  ? t('随机变化 · RANDOM', 'VARIATION · RANDOM')
                  : sound.type.toUpperCase()}
          </span>
        </div>
      </div>

      <div className="container-toolbar-row">
        {(sound.type === 'random' || sound.type === 'sequence' || sound.type === 'layer') && (
          <div className="segmented-pills" role="group" aria-label={t('容器播放模式', 'Container playback mode')}>
            {([
              ['random', t('随机', 'Random')],
              ['sequence', t('顺序', 'Sequence')],
              ['layer', t('混层', 'Layer')],
            ] as const).map(([modeKey, label]) => (
              <button
                key={modeKey}
                type="button"
                className={sound.type === modeKey ? 'active' : ''}
                aria-pressed={sound.type === modeKey}
                onClick={() => onConvertContainerType(modeKey)}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        <div className="button-row">
          {(['random', 'sequence', 'layer', 'switch'] as const).map((type) => (
            <button className="btn compact" key={type} onClick={() => add(type)}>
              <IconPlus size={12} /> {soundTypeLabel(t, type)}
            </button>
          ))}
        </div>
      </div>

      {/* Audio/Sound-level Mixer Bus Routing & Voice Polyphony Limits (Real Backend-Backed) */}
      <section className="section">
        <div className="section-title">
          <h3>{t('混音路由与发声限制（真实运行时生效）', 'Mixer Bus Routing & Voice Limits (Runtime Enforced)')}</h3>
          <span className="muted">{t('子声音可覆盖父事件默认 Bus 与最大声部数', 'Overrides Event fallback Bus & voice cap')}</span>
        </div>
        <div className="three-columns">
          <Select
            label={t('输出混音 Bus', 'Output Bus')}
            value={sound.busId ?? ''}
            onChange={(v) =>
              change((s) => {
                if (!v) delete s.busId;
                else s.busId = v;
              })
            }
          >
            <option value="">{t('继承事件默认 Bus', 'Inherit Event Bus')}</option>
            {project.buses.map((b) => (
              <option key={b.uuid} value={b.uuid}>
                {b.name}
              </option>
            ))}
          </Select>
          <NumberField
            label={t('最大声部数', 'Max Voices')}
            value={sound.maxInstances ?? 8}
            min={1}
            max={256}
            onChange={(v) =>
              change((s) => {
                s.maxInstances = Math.max(1, Math.round(v));
              })
            }
          />
          <NumberField
            label={t('触发冷却', 'Cooldown')}
            value={sound.cooldownMs ?? 0}
            min={0}
            max={60000}
            unit="ms"
            onChange={(v) =>
              change((s) => {
                s.cooldownMs = Math.max(0, Math.round(v));
              })
            }
          />
        </div>
      </section>

      {sound.type === 'single' ? (
        <section className="section">
          <Select
            label={t('音频素材', 'Audio asset')}
            value={sound.assetId}
            onChange={(assetId) =>
              change((s) => {
                if (s.type === 'single') s.assetId = assetId;
              })
            }
          >
            {project.assets.map((a) => (
              <option key={a.uuid} value={a.uuid}>
                {nameOf(a)} ({a.playbackMode})
              </option>
            ))}
          </Select>
          <button className="btn compact" onClick={() => onSelectObject('assets', sound.assetId)}>
            {t('跳转到源素材波形与 Loop 设置', 'Jump to Source Waveform & Loop')}
          </button>
        </section>
      ) : sound.type === 'switch' ? (
        <section className="section">
          <Select
            label={t('离散状态/切换参数 (State / Switch)', 'Discrete Parameter (State / Switch)')}
            value={sound.parameterId}
            onChange={(paramId) =>
              change((s) => {
                const found = project.params.find((p) => p.uuid === paramId);
                if (s.type === 'switch' && found && found.type !== 'rtpc') {
                  s.parameterId = paramId;
                  const first = s.branches[0].soundId;
                  const branches = found.values.map((value) => ({ value, soundId: first }));
                  const [head, ...rest] = branches;
                  if (head) s.branches = [head, ...rest];
                }
              })
            }
          >
            {project.params
              .filter((p) => p.type !== 'rtpc')
              .map((p) => (
                <option key={p.uuid} value={p.uuid}>
                  {p.name} ({parameterTypeLabel(t, p.type)})
                </option>
              ))}
          </Select>
          {sound.branches.map((b, i) => (
            <div
              className="child-card"
              key={b.value}
              onDragOver={(e) => {
                if (hasObjectDrag(e)) e.preventDefault();
              }}
              onDrop={(e) => {
                const payload = readObjectDrag(e);
                if (payload?.kind === 'sounds' && payload.uuid !== sound.uuid) {
                  e.preventDefault();
                  edit('Assign switch branch', (d) => {
                    if (isMediaSound(d, payload.uuid)) {
                      throw new Error('Media BGM sounds cannot be placed inside Switch containers');
                    }
                    if (wouldCreateSoundCycle(d.sounds, sound.uuid, payload.uuid)) {
                      throw new Error('Cyclic Container reference is not allowed');
                    }
                    const s = d.sounds.find((item) => item.uuid === sound.uuid);
                    if (s?.type === 'switch') s.branches[i]!.soundId = payload.uuid;
                  });
                }
              }}
            >
              <span className="chip blue">{b.value}</span>
              <Select
                label={t('分支目标声音（支持拖入替换）', 'Branch Sound (Drop to assign)')}
                value={b.soundId}
                onChange={(soundId) =>
                  change((s) => {
                    if (s.type === 'switch') s.branches[i]!.soundId = soundId;
                  })
                }
              >
                {candidates.map((s) => (
                  <option key={s.uuid} value={s.uuid}>
                    {nameOf(s)}
                  </option>
                ))}
              </Select>
              <button
                type="button"
                className="btn icon-only compact"
                style={{ width: 26, height: 26 }}
                title={t('打开该音频源', 'Open audio source')}
                onClick={() => onSelectObject('sounds', b.soundId)}
              >
                <IconArrowUpRight size={12} />
              </button>
            </div>
          ))}
        </section>
      ) : sound.type === 'layer' ? (
        <section
          className={`section ${dragOver ? 'drop-active' : ''}`}
          onDragOver={(e) => {
            if (hasObjectDrag(e)) {
              e.preventDefault();
              setDragOver(true);
            }
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            setDragOver(false);
            const payload = readObjectDrag(e);
            if (payload && (payload.kind === 'sounds' || payload.kind === 'assets')) {
              e.preventDefault();
              onDropObject(payload.kind, payload.uuid);
            }
          }}
        >
          <div className="section-title">
            <h3>{t('并列混层音轨（同时发声 · 适合复合音效与分层互动音乐）', 'Parallel Layer Tracks (Simultaneous Playback)')}</h3>
            <button
              className="btn compact"
              disabled={!candidates.length}
              onClick={() =>
                change((s) => {
                  if (s.type === 'layer') s.children.push(candidates[0]!.uuid);
                })
              }
            >
              <IconPlus size={12} /> {t('添加音轨', 'Add Layer')}
            </button>
          </div>
          <div className="layer-mixer-grid">
            {sound.children.map((cid, i) => {
              const childObj = project.sounds.find((s) => s.uuid === cid);
              return (
                <div className="layer-track-card" key={`${cid}-${i}`}>
                  <div className="section-title">
                    <span className="chip">{t("混合层", "Layer")} {i + 1}</span>
                    <div className="button-row">
                      <button
                        type="button"
                        className="btn icon-only compact"
                        style={{ width: 24, height: 24 }}
                        title={t('打开该音频源', 'Open audio source')}
                        onClick={() => onSelectObject('sounds', cid)}
                      >
                        <IconArrowUpRight size={11} />
                      </button>
                      <button
                        className="btn compact"
                        disabled={sound.children.length < 2}
                        onClick={() =>
                          change((s) => {
                            if (s.type === 'layer') s.children.splice(i, 1);
                          })
                        }
                      >
                        ×
                      </button>
                    </div>
                  </div>
                  <Select
                    label={t('声源对象', 'Track Sound')}
                    value={cid}
                    onChange={(nextId) =>
                      change((s) => {
                        if (s.type === 'layer') s.children[i] = nextId;
                      })
                    }
                  >
                    {candidates.map((s) => (
                      <option key={s.uuid} value={s.uuid}>
                        {nameOf(s)}
                      </option>
                    ))}
                  </Select>
                  {childObj && (
                    <>
                      <label className="field">
                        <span>
                          {t("增益", "Gain")} <small className="mono">{childObj.gainDb} dB</small>
                        </span>
                        <input
                          type="range"
                          min={-48}
                          max={12}
                          step={0.5}
                          value={childObj.gainDb}
                          onChange={(e) =>
                            edit('Layer track gain', (p) => {
                              const target = p.sounds.find((s) => s.uuid === childObj.uuid);
                              if (target) target.gainDb = Number(e.target.value);
                            })
                          }
                        />
                      </label>
                      <NumberField
                        label={t("音高", "Pitch")}
                        unit="st"
                        min={-24}
                        max={24}
                        step={0.5}
                        value={childObj.pitchSemitones}
                        onChange={(v) =>
                          edit('Layer track pitch', (p) => {
                            const target = p.sounds.find((s) => s.uuid === childObj.uuid);
                            if (target) target.pitchSemitones = v;
                          })
                        }
                      />
                    </>
                  )}
                </div>
              );
            })}
          </div>
          <p className="muted">
            {t(
              '提示：可在右侧检查器为各子层分别绑定 RTPC Gain 曲线，实现 Wwise 风格的垂直互动音乐淡入淡出。',
              'Tip: Bind RTPC Gain curves to individual child layers for Wwise-style vertical interactive music crossfades.',
            )}
          </p>
        </section>
      ) : (
        <section
          className={`section ${dragOver ? 'drop-active' : ''}`}
          onDragOver={(e) => {
            if (hasObjectDrag(e)) {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'copy';
              setDragOver(true);
            }
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            setDragOver(false);
            const payload = readObjectDrag(e);
            if (payload && (payload.kind === 'sounds' || payload.kind === 'assets')) {
              e.preventDefault();
              onDropObject(payload.kind, payload.uuid);
            }
          }}
        >
          <div className="section-title">
            <h3>
              {sound.type === 'sequence'
                ? t('序列播放列表（按触发顺序循环步进 1 → 2 → … → 1）', 'Sequence Playlist (Steps 1 → 2 → … → 1 per Emitter)')
                : t('随机容器列表（加权随机 + 概率可视化）', 'Random Variation List (Weighted + Probability)')}
            </h3>
            {sound.type === 'random' && (
              <button className="btn compact blue" onClick={testRandomRoll}>
                {t('模拟抽样', 'Test Roll')}
              </button>
            )}
          </div>

          {sound.children.map((child, i) => {
            const totalW = sound.type === 'random' ? sound.weights.reduce((a, b) => a + Math.max(0, b), 0) : 1;
            const pct = sound.type === 'random' && totalW > 0 ? ((Math.max(0, sound.weights[i] ?? 0) / totalW) * 100) : 0;
            return (
              <div
                className="child-card"
                key={i}
                draggable
                onDragStart={() => setDragIdx(i)}
                onDragOver={(e) => {
                  if (dragIdx !== null && dragIdx !== i) e.preventDefault();
                }}
                onDrop={(e) => {
                  if (dragIdx !== null && dragIdx !== i) {
                    e.preventDefault();
                    e.stopPropagation();
                    onReorderChild(dragIdx, i);
                  }
                  setDragIdx(null);
                }}
                onDragEnd={() => setDragIdx(null)}
              >
                <span className="child-index">{String(i + 1).padStart(2, '0')}</span>
                <Select
                  label={t('子声音（可拖拽重排）', 'Child Sound (Drag to reorder)')}
                  value={child}
                  onChange={(childId) =>
                    change((s) => {
                      if (s.type !== 'single' && s.type !== 'switch') s.children[i] = childId;
                    })
                  }
                >
                  {candidates.map((s) => (
                    <option key={s.uuid} value={s.uuid}>
                      {nameOf(s)} · {soundTypeLabel(t, s.type)}
                    </option>
                  ))}
                </Select>
                {sound.type === 'random' && (
                  <>
                    <NumberField
                      label={t('权重', 'Weight')}
                      value={sound.weights[i] ?? 1}
                      min={0}
                      max={10000}
                      step={0.1}
                      onChange={(v) =>
                        change((s) => {
                          if (s.type === 'random') s.weights[i] = v;
                        })
                      }
                    />
                    <div className="prob-bar-wrap" style={{ alignSelf: 'center' }}>
                      <div className="prob-bar">
                        <i style={{ width: `${pct.toFixed(0)}%` }} />
                      </div>
                      <span>{pct.toFixed(0)}%</span>
                    </div>
                  </>
                )}
                <button
                  type="button"
                  className="btn icon-only compact"
                  style={{ width: 26, height: 26 }}
                  title={t('打开该音频源', 'Open audio source')}
                  onClick={() => onSelectObject('sounds', child)}
                >
                  <IconArrowUpRight size={12} />
                </button>
                <button
                  className="btn icon-only compact"
                  style={{ width: 26, height: 26 }}
                  aria-label={`Move child ${i} up`}
                  disabled={!i}
                  onClick={() => onReorderChild(i, i - 1)}
                >
                  <IconArrowUp size={12} />
                </button>
                <button
                  className="btn icon-only compact"
                  style={{ width: 26, height: 26 }}
                  aria-label={`Delete child ${i}`}
                  disabled={sound.children.length < 2}
                  onClick={() =>
                    change((s) => {
                      if (s.type !== 'single' && s.type !== 'switch') {
                        s.children.splice(i, 1);
                        if (s.type === 'random') s.weights.splice(i, 1);
                      }
                    })
                  }
                >
                  <IconClose size={11} />
                </button>
              </div>
            );
          })}

          <button
            className="btn compact"
            disabled={!candidates.length}
            onClick={() =>
              change((s) => {
                if (s.type !== 'single' && s.type !== 'switch') {
                  s.children.push(candidates[0]!.uuid);
                  if (s.type === 'random') s.weights.push(1);
                }
              })
            }
          >
            <IconPlus size={12} /> {t('添加子项（或从左侧直接拖入）', 'Add Child (or Drop from Explorer)')}
          </button>

          {sound.type === 'random' && (
            <>
              {rollHistory.length > 0 && (
                <div className="roll-log">
                  <span className="muted">{t('最近模拟抽样：', 'Recent rolls:')}</span>
                  {rollHistory.map((item, idx) => (
                    <span className="chip" key={idx} style={{ height: 20, fontSize: 10 }}>
                      {item}
                    </span>
                  ))}
                </div>
              )}
              <label className="check">
                <input
                  type="checkbox"
                  checked={sound.noRepeat}
                  onChange={(e) =>
                    change((s) => {
                      if (s.type === 'random') s.noRepeat = e.target.checked;
                    })
                  }
                />
                {t('避免连续重复 (Avoid repeating last)', 'Avoid repeating last (No consecutive repeat)')}
              </label>
              <div className="two-columns">
                {(['randomGainDb', 'randomPitchSemitones'] as const).map((field) => (
                  <div className="two-columns" key={field}>
                    <NumberField
                      label={field === 'randomGainDb' ? t('随机增益 Min', 'Rand Gain Min') : t('随机音高 Min', 'Rand Pitch Min')}
                      value={sound[field].min}
                      min={-24}
                      max={sound[field].max}
                      step={0.5}
                      onChange={(v) =>
                        change((s) => {
                          if (s.type === 'random') s[field].min = v;
                        })
                      }
                    />
                    <NumberField
                      label={field === 'randomGainDb' ? t('随机增益 Max', 'Rand Gain Max') : t('随机音高 Max', 'Rand Pitch Max')}
                      value={sound[field].max}
                      min={sound[field].min}
                      max={24}
                      step={0.5}
                      onChange={(v) =>
                        change((s) => {
                          if (s.type === 'random') s[field].max = v;
                        })
                      }
                    />
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      )}
    </>
  );
}

function setRtpcRange(project: Project, uuid: string, min: number, max: number) {
  const parameter = project.params.find((item) => item.uuid === uuid);
  if (parameter?.type !== 'rtpc' || !Number.isFinite(min) || !Number.isFinite(max) || min >= max) return;
  const previous = parameter.curve;
  if (parameter.range.min === min && parameter.range.max === max) return;
  parameter.range = { min, max };
  parameter.default = clamp(parameter.default, min, max);
  parameter.curve = normalizeCurve([
    { input: min, output: evaluateCurve(previous, min) },
    ...previous.filter((point) => point.input > min && point.input < max),
    { input: max, output: evaluateCurve(previous, max) },
  ], min, max);
  for (const event of project.events) {
    for (const action of event.actions) {
      if (action.op === 'setRTPC' && action.parameterId === uuid) action.value = clamp(action.value, min, max);
    }
  }
}

function DiscreteNameInput({
  value,
  ariaLabel,
  onCommit,
}: {
  value: string;
  ariaLabel: string;
  onCommit: (next: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const commit = () => {
    const trimmed = draft.trim();
    if (!trimmed || trimmed === value) {
      setDraft(value);
      return;
    }
    onCommit(trimmed);
  };
  return (
    <input
      className="sync-member-input"
      aria-label={ariaLabel}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') {
          setDraft(value);
          e.currentTarget.blur();
        }
      }}
    />
  );
}

function MatrixDbInput({
  value,
  ariaLabel,
  onCommit,
}: {
  value: number;
  ariaLabel: string;
  onCommit: (next: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  const commit = () => {
    const n = Number(draft.trim());
    if (!Number.isFinite(n)) {
      setDraft(String(value));
      return;
    }
    const clamped = Math.max(-120, Math.min(24, n));
    setDraft(String(clamped));
    if (clamped !== value) onCommit(clamped);
  };
  return (
    <input
      className="state-matrix-input mono"
      type="number"
      min={-120}
      max={24}
      step={0.5}
      aria-label={ariaLabel}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
      }}
    />
  );
}

function ParameterEditor({
  param,
  project,
  edit,
  t,
  add,
  liveSyncs,
  onApplySync,
  onSelectObject,
  onAddDiscreteValue,
  onRenameDiscreteValue,
  onRemoveDiscreteValue,
  onAttachStateGroup,
  onDetachStateGroup,
  onSetStateOffset,
  onCreateStateEvent,
  runtimeActive,
  onOpenMenu,
}: {
  param: Param | undefined;
  project: Project;
  edit: Edit;
  t: Translate;
  add(type: Param['type']): void;
  liveSyncs: Record<string, string | number>;
  onApplySync: (paramUuid: string, value: string | number) => void;
  onSelectObject: (kind: Kind, uuid: string) => void;
  onAddDiscreteValue: (paramUuid: string, value: string) => void;
  onRenameDiscreteValue: (paramUuid: string, oldValue: string, nextValue: string) => void;
  onRemoveDiscreteValue: (paramUuid: string, value: string) => void;
  onAttachStateGroup: (soundUuid: string, stateParamUuid: string) => void;
  onDetachStateGroup: (soundUuid: string, stateParamUuid: string) => void;
  onSetStateOffset: (soundUuid: string, stateParamUuid: string, stateValue: string, gainDb: number) => void;
  onCreateStateEvent: (paramUuid: string, value: string) => void;
  runtimeActive: boolean;
  onOpenMenu: (x: number, y: number, items: MenuItem[]) => void;
}) {
  const [newValueName, setNewValueName] = useState('');
  const [targetSoundId, setTargetSoundId] = useState('');

  useEffect(() => {
    setNewValueName('');
    setTargetSoundId('');
  }, [param?.uuid]);

  const change = (fn: (p: Param) => void) =>
    edit('Parameter', (p) => {
      const found = p.params.find((v) => v.uuid === param?.uuid);
      if (found) fn(found);
    });
  const preview =
    param?.type === 'rtpc' ? Number(liveSyncs[param.uuid] ?? param.default) : 0;

  const previewValue = (v: number | string) => {
    if (!param) return;
    onApplySync(param.uuid, v);
  };

  const submitNewValue = () => {
    if (!param || param.type === 'rtpc') return;
    const trimmed = newValueName.trim();
    if (!trimmed) return;
    onAddDiscreteValue(param.uuid, trimmed);
    setNewValueName('');
  };

  const activeDiscrete = param && param.type !== 'rtpc' ? String(liveSyncs[param.uuid] ?? param.default) : '';
  const affectedSounds =
    param?.type === 'state'
      ? project.sounds.filter((s) => (s.stateOffsets ?? []).some((o) => o.parameterId === param.uuid))
      : [];
  const attachableSounds =
    param?.type === 'state'
      ? project.sounds.filter((s) => !(s.stateOffsets ?? []).some((o) => o.parameterId === param.uuid))
      : [];
  const selectedAttachSound =
    attachableSounds.find((s) => s.uuid === targetSoundId)?.uuid ?? attachableSounds[0]?.uuid ?? '';
  const stateEvents =
    param?.type === 'state'
      ? project.events
          .map((ev) => ({
            event: ev,
            values: ev.actions
              .filter((a): a is Extract<Event['actions'][number], { op: 'setState' }> => a.op === 'setState' && a.parameterId === param.uuid)
              .map((a) => a.value),
          }))
          .filter((item) => item.values.length > 0)
      : [];
  const boundSwitchContainers =
    param && param.type !== 'rtpc'
      ? project.sounds.filter((s) => s.type === 'switch' && s.parameterId === param.uuid)
      : [];

  return (
    <>
      <div className="editor-heading">
        <div>
          <small>
            {param?.type === 'state'
              ? t('游戏同步 / WWISE STATE 状态组', 'GAME SYNCS / STATE GROUP')
              : param?.type === 'switch'
                ? t('游戏同步 / SWITCH 切换组', 'GAME SYNCS / SWITCH GROUP')
                : t('游戏同步与参数', 'GAME SYNCS / PARAMETERS')}
          </small>
          <h1>{param?.name ?? t('游戏同步与参数曲线', 'Game Syncs & Parameters')}</h1>
        </div>
        <div className="button-row">
          {param?.type === 'state' && (
            <span className="chip blue">
              {t('全局 · {val}', 'Global · {val}', { val: activeDiscrete })}
            </span>
          )}
          {(['state', 'switch', 'rtpc'] as const).map((v) => (
            <button className="btn compact" key={v} onClick={() => add(v)}>
              <IconPlus size={12} /> {parameterTypeLabel(t, v)}
            </button>
          ))}
        </div>
      </div>

      {param && param.type === 'rtpc' && (
        <>
          <div className="two-columns">
            <Select
              label={t('作用域', 'Scope')}
              value={param.scope}
              onChange={(v) =>
                change((p) => {
                  p.scope = v as Param['scope'];
                })
              }
            >
              <option value="global">{t('全局', 'Global')}</option>
              <option value="emitter">{t('发声体', 'Emitter')}</option>
              <option value="instance">{t('实例', 'Instance')}</option>
            </Select>
            <NumberField
              label={t('平滑时间', 'Smoothing')}
              value={param.smoothingMs}
              min={0}
              max={60000}
              unit="ms"
              onChange={(v) =>
                change((p) => {
                  p.smoothingMs = v;
                })
              }
            />
          </div>

          <RtpcCurveChart
            key={param.uuid}
            curve={param.curve}
            minInput={param.range.min}
            maxInput={param.range.max}
            previewInput={preview}
            unit={param.unit}
            t={t}
            onOpenMenu={onOpenMenu}
            onPreviewChange={previewValue}
            onCommitCurve={(next) =>
              change((p) => {
                if (p.type === 'rtpc') {
                  p.curve = normalizeCurve(next, p.range.min, p.range.max);
                }
              })
            }
          />

          <section className="section">
            <div className="section-title">
              <h4>{t('实时求值与试听', 'Live Evaluation & Audition')}</h4>
              <span className="rtpc-readout">{evaluateCurve(param.curve, preview).toFixed(2)}</span>
            </div>
            <div className="rtpc-live">
              <input
                aria-label={t("RTPC 试听", "RTPC audition")}
                type="range"
                min={param.range.min}
                max={param.range.max}
                step={(param.range.max - param.range.min) / 1000}
                value={Math.min(param.range.max, Math.max(param.range.min, preview))}
                onChange={(e) => {
                  previewValue(Number(e.target.value));
                }}
              />
              <span className="mono">
                {preview.toFixed(1)} {param.unit}
              </span>
            </div>
          </section>

          <div className="two-columns">
            <NumberField
              label={t('输入最小值', 'Input minimum')}
              value={param.range.min}
              max={param.range.max - 0.001}
              step={0.1}
              onChange={(v) =>
                edit('Edit RTPC range', (d) => setRtpcRange(d, param.uuid, v, param.range.max))
              }
            />
            <NumberField
              label={t('输入最大值', 'Input maximum')}
              value={param.range.max}
              min={param.range.min + 0.001}
              step={0.1}
              onChange={(v) =>
                edit('Edit RTPC range', (d) => setRtpcRange(d, param.uuid, param.range.min, v))
              }
            />
            <NumberField
              label={t('默认输入', 'Default input')}
              value={param.default}
              min={param.range.min}
              max={param.range.max}
              step={0.1}
              onChange={(v) =>
                change((p) => {
                  if (p.type === 'rtpc') p.default = v;
                })
              }
            />
            <TextField
              label={t('输入单位', 'Input unit')}
              value={param.unit}
              onChange={(v) =>
                change((p) => {
                  if (p.type === 'rtpc') p.unit = v;
                })
              }
            />
          </div>

          <section className="section">
            <div className="section-title">
              <h4>{t('曲线控制点', 'Curve Control Points')}</h4>
              <div className="button-row">
                <button
                  className="btn compact"
                  onClick={() =>
                    change((p) => {
                      if (p.type === 'rtpc') {
                        const a = p.curve[0];
                        const b = p.curve[1];
                        p.curve = normalizeCurve(
                          [...p.curve, { input: (a.input + b.input) / 2, output: (a.output + b.output) / 2 }],
                          p.range.min,
                          p.range.max,
                        );
                      }
                    })
                  }
                >
                  <IconPlus size={12} /> {t('添加点', 'Add point')}
                </button>
                {(
                  [
                    ['Gain dB', -24, 0],
                    ['Pitch st', -12, 12],
                    ['Filter Hz', 200, 18000],
                  ] as const
                ).map(([name, min, max]) => (
                  <button
                    className="btn compact"
                    key={name}
                    onClick={() =>
                      change((p) => {
                        if (p.type === 'rtpc') {
                          p.curve = [
                            { input: p.range.min, output: min },
                            { input: p.range.max, output: max },
                          ];
                        }
                      })
                    }
                  >
                    {name}
                  </button>
                ))}
              </div>
            </div>
            <div className="curve-points">
              {param.curve.map((v, i) => (
                <div className="curve-point-row" key={i}>
                  <NumberField
                    label={`Input ${i + 1}`}
                    value={v.input}
                    step={0.1}
                    onChange={(n) =>
                      change((p) => {
                        if (p.type === 'rtpc') {
                          const next = p.curve.map((pt, idx) => (idx === i ? { ...pt, input: n } : pt));
                          p.curve = normalizeCurve(next, p.range.min, p.range.max);
                        }
                      })
                    }
                  />
                  <NumberField
                    label={`Output ${i + 1}`}
                    value={v.output}
                    step={0.1}
                    onChange={(n) =>
                      change((p) => {
                        if (p.type === 'rtpc') p.curve[i]!.output = n;
                      })
                    }
                  />
                  <button
                    className="btn compact"
                    disabled={param.curve.length <= 2}
                    onClick={() =>
                      change((p) => {
                        if (p.type === 'rtpc') p.curve.splice(i, 1);
                      })
                    }
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          </section>
        </>
      )}

      {param && param.type === 'state' && (
        <>
          {/* 1. Wwise State Group Settings: Transition Time + Default State */}
          <section className="section">
            <div className="section-title">
              <h3>{t('状态组基础设置 (Wwise State Group)', 'State Group Settings')}</h3>
              <span className="muted">
                {runtimeActive
                  ? t('已连接编译运行时 · 切换实时生效', 'Connected to Runtime · live updates active')
                  : t('全局作用域 · 实时预览按过渡时间平滑生效', 'Global scope · smooth transition active in live preview')}
              </span>
            </div>
            <div className="two-columns">
              <Select
                label={t('默认初始状态 (Default State)', 'Default State')}
                value={param.default}
                onChange={(v) =>
                  change((p) => {
                    if (p.type === 'state') p.default = v;
                  })
                }
              >
                {param.values.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </Select>
              <div className="state-transition-field">
                <NumberField
                  label={t('状态过渡时间 (Transition Time)', 'Transition Time')}
                  value={param.smoothingMs}
                  min={0}
                  max={60000}
                  step={10}
                  unit="ms"
                  onChange={(v) =>
                    change((p) => {
                      p.smoothingMs = Math.max(0, v);
                    })
                  }
                />
                <div className="state-preset-pills">
                  {[0, 100, 250, 500, 1000].map((ms) => (
                    <button
                      key={ms}
                      type="button"
                      className={`bp-preset-btn ${param.smoothingMs === ms ? 'active' : ''}`}
                      onClick={() =>
                        change((p) => {
                          p.smoothingMs = ms;
                        })
                      }
                    >
                      {ms}ms
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* 2. Child States CRUD: Add / Rename (with ref migration) / Remove / Set Default / Live Activate / Create Event */}
          <section className="section">
            <div className="section-title">
              <h3>{t('状态成员（添加 / 重命名 / 移除 / 实时试听）', 'States (Add / Rename / Remove / Audition)')}</h3>
              <span className="chip">{t('{count} 个状态', '{count} states', { count: param.values.length })}</span>
            </div>
            <div className="sync-add-row">
              <input
                className="sync-add-input"
                aria-label={t('新状态名称', 'New state name')}
                placeholder={t('输入新状态名（如 Paused / Boss / Underwater）…', 'Enter new state name (e.g. Paused / Boss)…')}
                value={newValueName}
                onChange={(e) => setNewValueName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    submitNewValue();
                  }
                }}
              />
              <button
                type="button"
                className="btn compact blue"
                disabled={!newValueName.trim()}
                onClick={submitNewValue}
              >
                <IconPlus size={12} /> {t('添加状态', 'Add State')}
              </button>
            </div>
            <div className="sync-member-list">
              {param.values.map((val) => {
                const isActive = activeDiscrete === val;
                const isDefault = param.default === val;
                return (
                  <div className={`sync-member-row ${isActive ? 'matched' : ''}`} key={val}>
                    <button
                      type="button"
                      className={`btn compact sync-live-btn ${isActive ? 'blue' : ''}`}
                      title={t('点击立即切换此状态并试听平滑过渡', 'Activate this state live to audition transition')}
                      onClick={() => previewValue(val)}
                    >
                      <span className={`sync-value-dot ${isActive ? 'on' : ''}`} />
                      {isActive ? t('生效中', 'Active') : t('切换', 'Test')}
                    </button>
                    <DiscreteNameInput
                      value={val}
                      ariaLabel={`State name ${val}`}
                      onCommit={(next) => onRenameDiscreteValue(param.uuid, val, next)}
                    />
                    <button
                      type="button"
                      className={`btn compact ${isDefault ? 'blue' : ''}`}
                      disabled={isDefault}
                      onClick={() =>
                        change((p) => {
                          if (p.type === 'state') p.default = val;
                        })
                      }
                    >
                      {isDefault ? t('默认', 'Default') : t('设为默认', 'Set Default')}
                    </button>
                    <button
                      type="button"
                      className="btn compact"
                      title={t('创建触发此状态的 Set State 事件', 'Create a Set State Event for this state')}
                      onClick={() => onCreateStateEvent(param.uuid, val)}
                    >
                      <IconBolt size={11} /> {t('生成事件', 'New Event')}
                    </button>
                    <button
                      type="button"
                      className="btn icon-only compact"
                      style={{ width: 26, height: 26 }}
                      aria-label={`Remove state ${val}`}
                      title={t('移除此状态', 'Remove State')}
                      disabled={param.values.length <= 1}
                      onClick={() => onRemoveDiscreteValue(param.uuid, val)}
                    >
                      <IconClose size={11} />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          {/* 3. Wwise State Response Matrix: directly manage affected Audio Objects & per-State Gain dB offsets */}
          <section className="section">
            <div className="section-title">
              <h3>{t('受控音频对象矩阵 (State Response Matrix)', 'Affected Audio Objects (State Matrix)')}</h3>
              {attachableSounds.length > 0 && (
                <div className="source-join-row">
                  <select
                    aria-label={t('选择受控音频对象', 'Select audio object')}
                    value={selectedAttachSound}
                    onChange={(e) => setTargetSoundId(e.target.value)}
                  >
                    {attachableSounds.map((s) => (
                      <option key={s.uuid} value={s.uuid}>
                        {nameOf(s)} ({soundTypeLabel(t, s.type)})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="btn compact blue"
                    disabled={!selectedAttachSound}
                    onClick={() => selectedAttachSound && onAttachStateGroup(selectedAttachSound, param.uuid)}
                  >
                    <IconPlus size={12} /> {t('添加受控对象', 'Add Audio Object')}
                  </button>
                </div>
              )}
            </div>

            {affectedSounds.length > 0 ? (
              <div className="state-matrix-wrap">
                <table className="state-matrix-table">
                  <thead>
                    <tr>
                      <th>{t('音频源 / 容器', 'Audio / Container')}</th>
                      {param.values.map((val) => (
                        <th key={val} className={activeDiscrete === val ? 'active-col' : ''}>
                          <span>{val}</span>
                          <small>dB</small>
                        </th>
                      ))}
                      <th aria-label={t('操作', 'Actions')} />
                    </tr>
                  </thead>
                  <tbody>
                    {affectedSounds.map((s) => (
                      <tr key={s.uuid}>
                        <td>
                          <button
                            type="button"
                            className="state-matrix-obj-link"
                            onClick={() => onSelectObject('sounds', s.uuid)}
                          >
                            <span>{nameOf(s)}</span>
                            <IconArrowUpRight size={11} />
                          </button>
                        </td>
                        {param.values.map((val) => {
                          const existing = (s.stateOffsets ?? []).find(
                            (o) => o.parameterId === param.uuid && o.value === val,
                          );
                          return (
                            <td key={val} className={activeDiscrete === val ? 'active-col' : ''}>
                              <MatrixDbInput
                                value={existing?.gainDb ?? 0}
                                ariaLabel={`${nameOf(s)} ${val} dB`}
                                onCommit={(db) => onSetStateOffset(s.uuid, param.uuid, val, db)}
                              />
                            </td>
                          );
                        })}
                        <td className="state-matrix-actions">
                          <button
                            type="button"
                            className="btn icon-only compact"
                            style={{ width: 24, height: 24 }}
                            aria-label={`Detach ${nameOf(s)} from ${param.name}`}
                            title={t('移除此对象的状态响应', 'Remove object from State Group')}
                            onClick={() => onDetachStateGroup(s.uuid, param.uuid)}
                          >
                            <IconClose size={11} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="muted">
                {t(
                  '暂无音频对象响应此状态组。可直接在上方下拉选择音频源/容器点击「添加受控对象」，或在任意音频对象的「RTPC / State 绑定」页挂载此状态组。',
                  'No audio objects respond to this State Group yet. Pick an audio source or container above and click "Add Audio Object".',
                )}
              </p>
            )}
          </section>

          {/* 4. Events & Switch Containers using this State Group */}
          <section className="section">
            <div className="section-title">
              <h3>{t('事件蓝图中的运用 (Set State Events)', 'Usage in Events & Switch Containers')}</h3>
              <span className="muted">{t('支持从左侧拖入事件蓝图，或在蓝图底部点击 + 状态', 'Drag into Event Blueprint or click + State in Blueprint')}</span>
            </div>
            {stateEvents.length > 0 || boundSwitchContainers.length > 0 ? (
              <div className="source-parent-containers">
                {stateEvents.map(({ event: ev, values }) => (
                  <button
                    key={ev.uuid}
                    type="button"
                    className="btn compact source-parent-pill"
                    onClick={() => onSelectObject('events', ev.uuid)}
                  >
                    <IconBolt size={11} />
                    <span>{ev.uniqueName}</span>
                    <small className="mono">→ {values.join(', ')}</small>
                    <IconArrowUpRight size={11} />
                  </button>
                ))}
                {boundSwitchContainers.map((sw) => (
                  <button
                    key={sw.uuid}
                    type="button"
                    className="btn compact source-parent-pill"
                    onClick={() => onSelectObject('sounds', sw.uuid)}
                  >
                    <span className="wwise-badge switch">SW</span>
                    <span>{nameOf(sw)}</span>
                    <IconArrowUpRight size={11} />
                  </button>
                ))}
              </div>
            ) : (
              <p className="muted">
                {t(
                  '尚无事件调用此状态组。点击上方任意状态行的「生成事件」即可一键创建 Set State 事件，或将状态直接拖入现有事件蓝图。',
                  'No events reference this State Group yet. Click "New Event" on any state row above, or drag a state directly into an Event Blueprint.',
                )}
              </p>
            )}
          </section>
        </>
      )}

      {param && param.type === 'switch' && (
        <>
          <section className="section">
            <div className="section-title">
              <h3>{t('切换组基础设置 (Wwise Switch Group)', 'Switch Group Settings')}</h3>
              <span className="muted">{t('按发声体 (Emitter) 区分材质/状态分支', 'Per-emitter discrete branch selector')}</span>
            </div>
            <div className="two-columns">
              <Select
                label={t('作用域', 'Scope')}
                value={param.scope}
                onChange={(v) =>
                  change((p) => {
                    p.scope = v as Param['scope'];
                  })
                }
              >
                <option value="emitter">{t('发声体', 'Emitter')}</option>
                <option value="instance">{t('实例', 'Instance')}</option>
                <option value="global">{t('全局', 'Global')}</option>
              </Select>
              <Select
                label={t('默认值', 'Default value')}
                value={param.default}
                onChange={(v) =>
                  change((p) => {
                    if (p.type === 'switch') p.default = v;
                  })
                }
              >
                {param.values.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </Select>
            </div>
          </section>

          <section className="section">
            <div className="section-title">
              <h3>{t('切换值成员（添加 / 重命名 / 移除 / 试听）', 'Switches (Add / Rename / Remove / Audition)')}</h3>
              <span className="chip">{t('{count} 个分支', '{count} switches', { count: param.values.length })}</span>
            </div>
            <div className="sync-add-row">
              <input
                className="sync-add-input"
                aria-label={t('新切换值名称', 'New switch name')}
                placeholder={t('输入新切换值（如 Wood / Grass / Water）…', 'Enter new switch value (e.g. Wood / Grass)…')}
                value={newValueName}
                onChange={(e) => setNewValueName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    submitNewValue();
                  }
                }}
              />
              <button
                type="button"
                className="btn compact blue"
                disabled={!newValueName.trim()}
                onClick={submitNewValue}
              >
                <IconPlus size={12} /> {t('添加切换值', 'Add Switch')}
              </button>
            </div>
            <div className="sync-member-list">
              {param.values.map((val) => {
                const isActive = activeDiscrete === val;
                const isDefault = param.default === val;
                return (
                  <div className={`sync-member-row ${isActive ? 'matched' : ''}`} key={val}>
                    <button
                      type="button"
                      className={`btn compact sync-live-btn ${isActive ? 'blue' : ''}`}
                      onClick={() => previewValue(val)}
                    >
                      <span className={`sync-value-dot ${isActive ? 'on' : ''}`} />
                      {isActive ? t('生效中', 'Active') : t('切换', 'Test')}
                    </button>
                    <DiscreteNameInput
                      value={val}
                      ariaLabel={`Switch name ${val}`}
                      onCommit={(next) => onRenameDiscreteValue(param.uuid, val, next)}
                    />
                    <button
                      type="button"
                      className={`btn compact ${isDefault ? 'blue' : ''}`}
                      disabled={isDefault}
                      onClick={() =>
                        change((p) => {
                          if (p.type === 'switch') p.default = val;
                        })
                      }
                    >
                      {isDefault ? t('默认', 'Default') : t('设为默认', 'Set Default')}
                    </button>
                    <button
                      type="button"
                      className="btn icon-only compact"
                      style={{ width: 26, height: 26 }}
                      aria-label={`Remove switch ${val}`}
                      title={t('移除此切换值', 'Remove Switch')}
                      disabled={param.values.length <= 1}
                      onClick={() => onRemoveDiscreteValue(param.uuid, val)}
                    >
                      <IconClose size={11} />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="section">
            <div className="section-title">
              <h3>{t('使用此切换组的 Switch 容器', 'Switch Containers Using This Group')}</h3>
            </div>
            {boundSwitchContainers.length > 0 ? (
              <div className="source-parent-containers">
                {boundSwitchContainers.map((sw) => (
                  <button
                    key={sw.uuid}
                    type="button"
                    className="btn compact source-parent-pill"
                    onClick={() => onSelectObject('sounds', sw.uuid)}
                  >
                    <span className="wwise-badge switch">SW</span>
                    <span>{nameOf(sw)}</span>
                    <IconArrowUpRight size={11} />
                  </button>
                ))}
              </div>
            ) : (
              <p className="muted">
                {t(
                  '暂无容器绑定此切换组。可在音频源页点击「设为切换容器」创建分支切换。',
                  'No Switch Containers bound yet. Open an audio source and click "Wrap in Switch" to create one.',
                )}
              </p>
            )}
          </section>
        </>
      )}
    </>
  );
}

function BankEditor({
  bank,
  project,
  codec,
  edit,
  t,
  add,
  build,
  job,
  onDropObject,
  onSelectObject,
}: {
  bank: Bank | undefined;
  project: Project;
  codec: string;
  edit: Edit;
  t: Translate;
  add(): void;
  build: BuildOutput | undefined;
  job: Job | null;
  onDropObject: (kind: Kind | 'workUnit', uuid: string) => void;
  onSelectObject: (kind: Kind, uuid: string) => void;
}) {
  const [dragOver, setDragOver] = useState(false);
  const toggle = (field: 'entryEvents' | 'dynamicKeep' | 'dependencies', uuid: string) =>
    edit('Bank membership', (d) => {
      const b = d.banks.find((v) => v.uuid === bank?.uuid);
      if (b) {
        const index = b[field].indexOf(uuid);
        if (index >= 0) b[field].splice(index, 1);
        else {
          if (field === 'dependencies' && wouldCreateBankCycle(d.banks, b.uuid, uuid)) {
            throw new Error('Cannot add dependency: cyclic SoundBank dependency is not allowed.');
          }
          b[field].push(uuid);
        }
      }
    });

  const [preflight, setPreflight] = useState<{project: Project; codec: string; banks: {uuid: string; residentPcmBytes: number}[]}>();
  useEffect(() => {
    let current = true;
    // During an edit use the draft estimate until the compiler has validated this exact revision.
    const timer = setTimeout(() => {
      void call<{banks: {uuid: string; residentPcmBytes: number}[]}>('project_preflight', {project, codec})
        .then(({banks}) => { if (current) setPreflight({project,codec,banks}); })
        .catch(() => { if (current) setPreflight(undefined); });
    }, 100);
    return () => { current = false; clearTimeout(timer); };
  }, [project,codec]);
  const closure = useMemo(() => bank ? resolveBankClosure(project, bank, codec) : null, [project,bank,codec]);
  const used = (preflight?.project === project && preflight.codec === codec
    ? preflight.banks.find((item) => item.uuid === bank?.uuid)?.residentPcmBytes : undefined) ?? closure?.estimatedPcmBytes ?? 0;
  const budgetRatio = bank && closure ? used / Math.max(1, bank.budgetBytes) : 0;

  return (
    <>
      <div className="editor-heading">
        <div>
          <small>{t("音频包 / 包含项与打包", "SOUNDBANK / INCLUSION & PACKAGING")}</small>
          <h1>{bank?.name ?? t('音频包', 'SoundBanks')}</h1>
        </div>
        <button className="btn" onClick={add}>
          <IconPlus size={14} /> {t("音频包", "Bank")}
        </button>
      </div>

      {bank && closure && (
        <>
          <div
            className={`bank-columns ${dragOver ? 'drop-active' : ''}`}
            style={{ borderRadius: 13 }}
            onDragOver={(e) => {
              if (hasObjectDrag(e)) {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
                setDragOver(true);
              }
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              setDragOver(false);
              const payload = readObjectDrag(e);
              if (
                payload &&
                (payload.kind === 'events' ||
                  payload.kind === 'assets' ||
                  payload.kind === 'sounds' ||
                  payload.kind === 'banks' ||
                  payload.kind === 'workUnit')
              ) {
                e.preventDefault();
                onDropObject(payload.kind, payload.uuid);
              }
            }}
          >
            <section className="section">
              <h3>{t('置放规则 · 入口 Event（支持拖入事件/WorkUnit）', 'Inclusion · Entry Events (Drop Event / WorkUnit)')}</h3>
              {project.events.map((e) => (
                <label className="check bank-check" key={e.uuid}>
                  <input
                    type="checkbox"
                    checked={bank.entryEvents.includes(e.uuid)}
                    onChange={() => toggle('entryEvents', e.uuid)}
                  />
                  {e.uniqueName}
                </label>
              ))}
            </section>
            <section className="section">
              <h3>{t('显式保留 (Dynamic Keep) / Bank 依赖', 'Dynamic Keep / Bank Dependencies')}</h3>
              {project.assets.map((a) => (
                <label className="check bank-check" key={a.uuid}>
                  <input
                    type="checkbox"
                    checked={bank.dynamicKeep.includes(a.uuid)}
                    onChange={() => toggle('dynamicKeep', a.uuid)}
                  />
                  {nameOf(a)}
                </label>
              ))}
              {project.banks
                .filter((b) => b.uuid !== bank.uuid)
                .map((b) => (
                  <label className="check bank-check" key={b.uuid}>
                    <input
                      type="checkbox"
                      checked={bank.dependencies.includes(b.uuid)}
                      onChange={() => toggle('dependencies', b.uuid)}
                    />
                    {b.name}
                  </label>
                ))}
            </section>
          </div>

          <section className="section">
            <div className="section-title">
              <h3>{t('自动收归路径与预算预览', 'Resolved Closure & Packaging Paths')}</h3>
              <span className="chip">
                {t('事件：{count}', 'Events: {count}', { count: closure.events.length })} · {t('容器：{count}', 'Containers: {count}', { count: closure.sounds.length })} · {t('素材：{count}', 'Assets: {count}', { count: closure.assets.length })}
              </span>
            </div>

            <div className="budget-meter">
              <div className="section-title" style={{ fontSize: 11 }}>
                <span>{t('本 Bank 驻留 PCM 估算', 'Estimated Bank Resident PCM')}</span>
                <span className="mono">
                  {formatSize(used)} / {formatSize(bank.budgetBytes)} ({(budgetRatio * 100).toFixed(1)}%)
                </span>
              </div>
              <div className="budget-bar">
                <div
                  className={`budget-fill ${budgetRatio > 1 ? 'over' : budgetRatio > 0.8 ? 'warn' : ''}`}
                  style={{ width: `${Math.min(100, budgetRatio * 100).toFixed(1)}%` }}
                />
              </div>
            </div>

            {(closure.unreviewedAssets.length > 0 || closure.prohibitedAssets.length > 0) && (
              <div className="notice warning">
                <span>
                  {t("未审核素材：{pending}。禁止分发的素材：{blocked}。请在设置中审核素材许可后再构建。", "Unreviewed assets: {pending}. Prohibited assets: {blocked}. Review asset licenses in Settings before building.", { pending: closure.unreviewedAssets.length, blocked: closure.prohibitedAssets.length })}
                </span>
              </div>
            )}

            <div className="packaging-list">
              <div className="packaging-row">
                <span>manifest.json</span>
                <span className="muted">{t('运行时总索引', 'Runtime Manifest')}</span>
              </div>
              <div className="packaging-row">
                <span>banks/{project.registry.entries.find((e) => !e.deleted && e.uuid === bank.uuid)?.id ?? "ID"}.json</span>
                <span className="muted">
                  {t('卸载策略', 'Unload policy')}: {bank.unloadPolicy} · {t('事件：{count}', 'Events: {count}', { count: closure.events.length })}
                </span>
              </div>
              {closure.assets.map((a) => {
                const ext = a.loop || codec === 'pcm' ? 'wav' : 'opus';
                const rule = a.playbackMode === 'media' ? 'Media (200-only)' : a.loop ? 'PCM (Loop)' : codec.toUpperCase();
                return (
                  <div className="packaging-row" key={a.uuid} style={{ cursor: 'pointer' }} onClick={() => onSelectObject('assets', a.uuid)}>
                    <span>
                      media/{a.sourceHash.slice(0, 12)}…{ext} ← {nameOf(a)}
                    </span>
                    <span className="muted">{rule}</span>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}

      <section className="section">
        <div className="section-title">
          <h3>{t('真实构建报告', 'Build Report')}</h3>
          <span data-build-status={job?.status} className={`chip ${job?.status === 'succeeded' ? 'success' : job?.status === 'failed' ? 'warning' : ''}`}>
            {job?.status === 'running' ? t('构建中', 'Building')
              : job?.status === 'succeeded' ? t('构建成功', 'Build complete')
                : job?.status === 'failed' ? t('构建失败', 'Build failed')
                  : job?.status === 'cancelled' ? t('构建已取消', 'Build cancelled') : t('尚未构建', 'Not built')}
          </span>
        </div>
        {job?.status === 'running' && (
          <p className="muted">
            {job.stage} · {job.completed} / {job.total}
          </p>
        )}
        {job?.error && <p className="error-text">{job.error}</p>}
        {build ? (
          <>
            <div className="metadata">
              <div>{t('完整文件数', 'Complete files')}<strong>{String(build.report.fileCount)}</strong></div>
              <div>{t('整站总大小', 'Total size')}<strong>{formatSize(build.report.totalBytes)}</strong></div>
              <div>{t('构建范围', 'Build scope')}<strong>{build.report.scope}</strong></div>
              <div>{t('人工音质门禁', 'Listening gate')}<strong>{t("待验收", "PENDING")}</strong></div>
            </div>
            <table className="build-table">
              <thead>
                <tr>
                  <th>{t("素材 ID", "Asset ID")}</th>
                  <th>{t('编码格式', 'Codec')}</th>
                  <th>{t('编码大小', 'Encoded size')}</th>
                  <th>Δ RMS</th>
                  <th>{t("真峰值", "True Peak")}</th>
                  <th>LUFS</th>
                </tr>
              </thead>
              <tbody>
                {build.report.media.map((m) => (
                  <tr key={m.id}>
                    <td className="mono">{m.id}</td>
                    <td>{m.codec ?? '—'}</td>
                    <td className="mono">{formatSize(m.bytes)}</td>
                    <td className="mono">{m.levelDeltaDb != null ? `${m.levelDeltaDb.toFixed(3)} dB` : '—'}</td>
                    <td className="mono">
                      {m.qc?.truePeakDbtp != null ? `${m.qc.truePeakDbtp.toFixed(2)} dBTP` : '—'}
                    </td>
                    <td className="mono">
                      {m.qc?.integratedLufs != null ? `${m.qc.integratedLufs.toFixed(1)} LUFS` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="hash mono">{t('构建 ID', 'Build ID')}: {build.buildId}</p>
          </>
        ) : (
          <p className="muted">
            {t(
              '点击右上角“构建音频包”后显示真实编码/QC、文件清单和体积；未构建不展示模拟通过状态。',
              'Click "Build Bank" to inspect real encoding/QC, file inventory, and size.',
            )}
          </p>
        )}
      </section>
    </>
  );
}

