import { useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent, ReactNode } from 'react';
import { isMediaEvent, nameOf } from './model.js';
import type { Asset, Bank, Event, Kind, Param, Project, Sound } from './model.js';
import { hasObjectDrag, readObjectDrag, startObjectDrag } from './interactions.js';
import type { Translate } from './components.js';
import {
  IconBolt,
  IconBox,
  IconChevronDown,
  IconChevronRight,
  IconFolder,
  IconMusic,
  IconPlus,
  IconSliders,
  IconSwitch,
  IconWave,
} from './icons.js';

export type HierarchyKind = 'assets' | 'sounds' | 'events' | 'banks';

export function WwiseHierarchyTree({
  project,
  kind,
  query,
  selectedId,
  selectedKind,
  renamingId,
  onClearRename,
  onCommitRenameWorkUnit,
  onCommitRenameObject,
  t,
  onSelect,
  onOpenObjectMenu,
  onOpenWorkUnitMenu,
  onDropOnWorkUnit,
  onDropOnContainer,
}: {
  project: Project;
  kind: HierarchyKind;
  query: string;
  selectedId: string;
  selectedKind: Kind;
  renamingId: string | null;
  onClearRename: () => void;
  onCommitRenameWorkUnit: (wuId: string, name: string) => void;
  onCommitRenameObject: (k: Kind, uuid: string, name: string) => void;
  t: Translate;
  onSelect: (k: Kind, uuid: string) => void;
  onOpenObjectMenu: (e: ReactMouseEvent, k: Kind, item: { uuid: string; [key: string]: unknown }) => void;
  onOpenWorkUnitMenu: (e: ReactMouseEvent, workUnitUuid: string, treeKind: HierarchyKind) => void;
  onDropOnWorkUnit: (workUnitUuid: string, droppedKind: Kind, droppedUuid: string) => void;
  onDropOnContainer: (containerUuid: string, droppedKind: Kind, droppedUuid: string) => void;
}) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const renameInputRef = useRef<HTMLInputElement>(null);
  const renameCancelledRef = useRef(false);
  const q = query.trim().toLowerCase();

  useEffect(() => {
    if (!renamingId) return;
    renameCancelledRef.current = false;
    const wu = project.workUnits.find((w) => w.uuid === renamingId);
    if (wu) {
      setRenameText(wu.name);
    } else {
      const obj =
        project.sounds.find((s) => s.uuid === renamingId) ??
        project.assets.find((a) => a.uuid === renamingId) ??
        project.events.find((e) => e.uuid === renamingId) ??
        project.banks.find((b) => b.uuid === renamingId);
      if (obj) setRenameText(nameOf(obj));
    }
    requestAnimationFrame(() => {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    });
  }, [renamingId]);

  const toggle = (key: string) => setCollapsed((prev) => ({ ...prev, [key]: !prev[key] }));
  const { soundMap, assetMap, busMap, groups } = useMemo(() => {
    const sMap = new Map(project.sounds.map((s) => [s.uuid, s]));
    const aMap = new Map(project.assets.map((a) => [a.uuid, a]));
    const bMap = new Map(project.buses.map((b) => [b.uuid, b]));

    const childSoundIds = new Set<string>();
    const wrappedAssetIds = new Set<string>();
    if (kind === 'sounds') {
      for (const s of project.sounds) {
        if (s.type === 'single') wrappedAssetIds.add(s.assetId);
        else if (!q) {
          if (s.type === 'switch') s.branches.forEach((b) => childSoundIds.add(b.soundId));
          else s.children.forEach((c) => childSoundIds.add(c));
        }
      }
    }
    const orphanAssets = kind === 'sounds' ? project.assets.filter((a) => !wrappedAssetIds.has(a.uuid)) : [];
    const matchesQuery = (item: Asset | Sound | Event | Bank) => {
      if (!q) return true;
      if (nameOf(item).toLowerCase().includes(q)) return true;
      if (kind === 'sounds' && 'type' in item && item.type === 'single' && 'assetId' in item && typeof item.assetId === 'string') {
        const linked = aMap.get(item.assetId);
        if (linked && nameOf(linked).toLowerCase().includes(q)) return true;
      }
      return false;
    };

    const assigned = new Set<string>();
    const assignedOrphans = new Set<string>();
    const list: {
      uuid: string;
      name: string;
      isVirtual?: boolean;
      items: (Asset | Sound | Event | Bank)[];
      orphanAssets: Asset[];
    }[] = [];

    for (const wu of project.workUnits) {
      const wuSet = new Set(wu.objects);
      const items = project[kind].filter((item) => {
        if (!wuSet.has(item.uuid)) return false;
        assigned.add(item.uuid);
        if (!matchesQuery(item)) return false;
        if (kind === 'sounds' && !q && childSoundIds.has(item.uuid)) return false;
        return true;
      });
      const orphans = orphanAssets.filter((a) => {
        if (!wuSet.has(a.uuid)) return false;
        assignedOrphans.add(a.uuid);
        return matchesQuery(a);
      });
      list.push({ uuid: wu.uuid, name: wu.name, items, orphanAssets: orphans });
    }

    const unassigned = project[kind].filter((item) => {
      if (assigned.has(item.uuid)) return false;
      if (!matchesQuery(item)) return false;
      if (kind === 'sounds' && !q && childSoundIds.has(item.uuid)) return false;
      return true;
    });
    const unassignedOrphans = orphanAssets.filter((a) => !assignedOrphans.has(a.uuid) && matchesQuery(a));
    if (unassigned.length > 0 || unassignedOrphans.length > 0 || list.length === 0) {
      list.push({
        uuid: '__default__',
        name: t('未归类对象', 'Unassigned'),
        isVirtual: true,
        items: unassigned,
        orphanAssets: unassignedOrphans,
      });
    }
    return { soundMap: sMap, assetMap: aMap, busMap: bMap, groups: list };
  }, [project, kind, q, t]);

  const renderInlineRename = (k: Kind, uuid: string) => (
    <input
      ref={renameInputRef}
      className="inline-rename-input"
      value={renameText}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => setRenameText(e.target.value)}
      onBlur={() => {
        if (!renameCancelledRef.current) onCommitRenameObject(k, uuid, renameText);
        onClearRename();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') {
          renameCancelledRef.current = true;
          onClearRename();
        }
      }}
    />
  );

  const renderSoundNode = (
    sound: Sound,
    depth: number,
    branchLabel?: string,
    ancestors = new Set<string>(),
    siblingIdx = 0,
  ): ReactNode => {
    if (ancestors.has(sound.uuid)) return null;
    const nextAncestors = new Set(ancestors);
    nextAncestors.add(sound.uuid);
    const isContainer = sound.type !== 'single';
    const isExpanded = !collapsed[`snd:${sound.uuid}`];
    const isSelected =
      (selectedKind === 'sounds' && selectedId === sound.uuid) ||
      (selectedKind === 'assets' && sound.type === 'single' && sound.assetId === selectedId);
    const isRenaming = renamingId === sound.uuid;
    const canDropChild = sound.type === 'random' || sound.type === 'layer' || sound.type === 'sequence';

    const children: { label?: string; sound: Sound }[] =
      sound.type === 'switch'
        ? sound.branches
            .map((b) => ({ label: b.value, sound: soundMap.get(b.soundId) }))
            .filter((x): x is { label: string; sound: Sound } => Boolean(x.sound))
        : sound.type !== 'single'
          ? sound.children
              .map((cid, idx) => ({
                label: sound.type === 'random' ? `w:${sound.weights[idx] ?? 1}` : `#${idx + 1}`,
                sound: soundMap.get(cid),
              }))
              .filter((x): x is { label: string; sound: Sound } => Boolean(x.sound))
          : [];

    const linkedAsset = sound.type === 'single' ? assetMap.get(sound.assetId) : undefined;
    const isMusicOrMedia = linkedAsset && (linkedAsset.playbackMode === 'media' || linkedAsset.qualityClass === 'music');
    const busName = sound.busId ? busMap.get(sound.busId)?.name : undefined;

    return (
      <div key={`${sound.uuid}-${siblingIdx}-${branchLabel ?? depth}`}>
        <div
          draggable={!isRenaming}
          className={`wwise-row ${isSelected ? 'selected' : ''} ${dropTarget === `snd:${sound.uuid}` ? 'drop-active' : ''}`}
          style={{ paddingLeft: 10 + depth * 14 }}
          onClick={() => onSelect('sounds', sound.uuid)}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onOpenObjectMenu(e, 'sounds', sound);
          }}
          onDragStart={(e) => {
            e.stopPropagation();
            startObjectDrag(e, { kind: 'sounds', uuid: sound.uuid, name: nameOf(sound) });
          }}
          onDragOver={(e) => {
            if (canDropChild && hasObjectDrag(e)) {
              e.preventDefault();
              e.stopPropagation();
              setDropTarget(`snd:${sound.uuid}`);
            }
          }}
          onDragLeave={() => setDropTarget(null)}
          onDrop={(e) => {
            setDropTarget(null);
            if (!canDropChild) return;
            const payload = readObjectDrag(e);
            if (payload && (payload.kind === 'sounds' || payload.kind === 'assets')) {
              e.preventDefault();
              e.stopPropagation();
              onDropOnContainer(sound.uuid, payload.kind, payload.uuid);
            }
          }}
        >
          {isContainer ? (
            <button
              type="button"
              className="tree-chevron"
              aria-label={t("展开或折叠容器", "Toggle container")}
              onClick={(e) => {
                e.stopPropagation();
                toggle(`snd:${sound.uuid}`);
              }}
            >
              {isExpanded ? <IconChevronDown size={11} /> : <IconChevronRight size={11} />}
            </button>
          ) : (
            <span className="tree-chevron-spacer" />
          )}
          <span className={`wwise-badge ${isMusicOrMedia ? 'music' : sound.type}`}>
            {sound.type === 'random'
              ? 'RND'
              : sound.type === 'layer'
                ? 'LYR'
                : sound.type === 'sequence'
                  ? 'SEQ'
                  : sound.type === 'switch'
                    ? 'SW'
                    : isMusicOrMedia
                      ? 'MUS'
                      : 'SFX'}
          </span>
          <span className="wwise-row-copy">
            {isRenaming ? (
              renderInlineRename('sounds', sound.uuid)
            ) : (
              <strong>
                {branchLabel && <em className="branch-pill">{branchLabel}</em>}
                {nameOf(sound)}
              </strong>
            )}
            <small>
              {isContainer ? (
                <>
                  {children.length} {t('子项', 'items')}
                  {busName ? ` · ${busName}` : ''}
                </>
              ) : linkedAsset ? (
                <>
                  {linkedAsset.spatial ? '3D' : '2D'} · {linkedAsset.channels === 1 ? 'Mono' : 'Stereo'} ·{' '}
                  {(linkedAsset.frames / linkedAsset.sampleRateHz).toFixed(2)}s
                  {linkedAsset.loop && <> · {t('循环', 'Loop')}</>}
                </>
              ) : (
                'single'
              )}
            </small>
          </span>
        </div>
        {isContainer &&
          isExpanded &&
          depth < project.settings.maxContainerDepth &&
          children.map((c, idx) => renderSoundNode(c.sound, depth + 1, c.label, nextAncestors, idx))}
      </div>
    );
  };

  return (
    <div className="wwise-tree">
      {groups.map((group) => {
        const isExpanded = !collapsed[`wu:${group.uuid}`];
        const isRenamingFolder = !group.isVirtual && renamingId === group.uuid;
        return (
          <div className="wwise-group" key={group.uuid}>
            <div
              draggable={!group.isVirtual && !isRenamingFolder}
              className={`wwise-folder ${dropTarget === `wu:${group.uuid}` ? 'drop-active' : ''}`}
              onClick={() => !isRenamingFolder && toggle(`wu:${group.uuid}`)}
              onContextMenu={(e) => {
                if (!group.isVirtual) {
                  e.preventDefault();
                  e.stopPropagation();
                  onOpenWorkUnitMenu(e, group.uuid, kind);
                }
              }}
              onDragStart={(e) => {
                if (!group.isVirtual) {
                  startObjectDrag(e, { kind: 'workUnit', uuid: group.uuid, name: group.name });
                }
              }}
              onDragOver={(e) => {
                if (!group.isVirtual && hasObjectDrag(e)) {
                  e.preventDefault();
                  setDropTarget(`wu:${group.uuid}`);
                }
              }}
              onDragLeave={() => setDropTarget(null)}
              onDrop={(e) => {
                setDropTarget(null);
                if (group.isVirtual) return;
                const payload = readObjectDrag(e);
                if (payload && payload.kind !== 'workUnit' && payload.kind !== 'params' && payload.kind !== 'buses') {
                  e.preventDefault();
                  e.stopPropagation();
                  onDropOnWorkUnit(group.uuid, payload.kind, payload.uuid);
                }
              }}
            >
              <span className="tree-chevron">
                {isExpanded ? <IconChevronDown size={11} /> : <IconChevronRight size={11} />}
              </span>
              <IconFolder size={13} />
              {isRenamingFolder ? (
                <input
                  ref={renameInputRef}
                  className="inline-rename-input"
                  value={renameText}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => setRenameText(e.target.value)}
                  onBlur={() => {
                    if (!renameCancelledRef.current) onCommitRenameWorkUnit(group.uuid, renameText);
                    onClearRename();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                    if (e.key === 'Escape') {
                      renameCancelledRef.current = true;
                      onClearRename();
                    }
                  }}
                />
              ) : (
                <strong className="wwise-folder-name">{group.name}</strong>
              )}
              <span className="wwise-count">{group.items.length + group.orphanAssets.length}</span>
              {!group.isVirtual && (
                <button
                  type="button"
                  className="folder-quick-add"
                  title={t('在此工作单元下新建或管理', 'Actions for this WorkUnit')}
                  aria-label={`Actions for ${group.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenWorkUnitMenu(e, group.uuid, kind);
                  }}
                >
                  <IconPlus size={11} />
                </button>
              )}
            </div>

            {isExpanded && (
              <div className="wwise-group-body">
                {group.items.length === 0 && group.orphanAssets.length === 0 ? (
                  <p className="wwise-empty">{t('空目录（右键或点 + 新建）', 'Empty (right-click or +)')}</p>
                ) : kind === 'sounds' ? (
                  <>
                    {(group.items as Sound[]).map((s) => renderSoundNode(s, 0))}
                    {group.orphanAssets.map((a) => {
                      const isSelected = selectedKind === 'assets' && selectedId === a.uuid;
                      return (
                        <div
                          key={a.uuid}
                          draggable={renamingId !== a.uuid}
                          className={`wwise-row ${isSelected ? 'selected' : ''}`}
                          style={{ paddingLeft: 18 }}
                          onClick={() => onSelect('assets', a.uuid)}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            onOpenObjectMenu(e, 'assets', a);
                          }}
                          onDragStart={(e) => startObjectDrag(e, { kind: 'assets', uuid: a.uuid, name: nameOf(a) })}
                        >
                          <span className={`object-icon small ${a.playbackMode === 'media' ? 'media-tint' : ''}`}>
                            {a.playbackMode === 'media' ? <IconMusic size={12} /> : <IconWave size={12} />}
                          </span>
                          <span className="wwise-row-copy">
                            {renamingId === a.uuid ? renderInlineRename('assets', a.uuid) : <strong>{nameOf(a)}</strong>}
                            <small>
                              {a.spatial ? '3D' : '2D'} · {a.channels === 1 ? 'Mono' : 'Stereo'} · {(a.frames / a.sampleRateHz).toFixed(2)}s
                              {a.loop && <> · {t('循环', 'Loop')}</>}
                            </small>
                          </span>
                        </div>
                      );
                    })}
                  </>
                ) : kind === 'assets' ? (
                  (group.items as Asset[]).map((a) => {
                    const isSelected = selectedKind === 'assets' && selectedId === a.uuid;
                    return (
                      <div
                        key={a.uuid}
                        draggable={renamingId !== a.uuid}
                        className={`wwise-row ${isSelected ? 'selected' : ''}`}
                        style={{ paddingLeft: 18 }}
                        onClick={() => onSelect('assets', a.uuid)}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          onOpenObjectMenu(e, 'assets', a);
                        }}
                        onDragStart={(e) => startObjectDrag(e, { kind: 'assets', uuid: a.uuid, name: nameOf(a) })}
                      >
                        <span className={`object-icon small ${a.playbackMode === 'media' ? 'media-tint' : ''}`}>
                          {a.playbackMode === 'media' ? <IconMusic size={12} /> : <IconWave size={12} />}
                        </span>
                        <span className="wwise-row-copy">
                          {renamingId === a.uuid ? renderInlineRename('assets', a.uuid) : <strong>{nameOf(a)}</strong>}
                          <small>
                            {a.spatial ? '3D' : '2D'} · {a.channels === 1 ? 'Mono' : 'Stereo'} · {(a.frames / a.sampleRateHz).toFixed(2)}s
                            {a.loop && <> · {t('循环', 'Loop')}</>}
                          </small>
                        </span>
                      </div>
                    );
                  })
                ) : kind === 'events' ? (
                  (group.items as Event[]).map((ev) => {
                    const isSelected = selectedKind === 'events' && selectedId === ev.uuid;
                    return (
                      <div
                        key={ev.uuid}
                        draggable={renamingId !== ev.uuid}
                        className={`wwise-row ${isSelected ? 'selected' : ''}`}
                        style={{ paddingLeft: 18 }}
                        onClick={() => onSelect('events', ev.uuid)}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          onOpenObjectMenu(e, 'events', ev);
                        }}
                        onDragStart={(e) => startObjectDrag(e, { kind: 'events', uuid: ev.uuid, name: ev.uniqueName })}
                      >
                        <span className="object-icon small">
                          <IconBolt size={12} />
                        </span>
                        <span className="wwise-row-copy">
                          {renamingId === ev.uuid ? renderInlineRename('events', ev.uuid) : <strong>{ev.uniqueName}</strong>}
                          <small>
                            {isMediaEvent(project, ev) ? 'BGM' : 'SFX'} · {t('动作：{count}', 'Actions: {count}', { count: ev.actions.length })}
                          </small>
                        </span>
                      </div>
                    );
                  })
                ) : (
                  (group.items as Bank[]).map((b) => {
                    const isSelected = selectedKind === 'banks' && selectedId === b.uuid;
                    return (
                      <div
                        key={b.uuid}
                        draggable={renamingId !== b.uuid}
                        className={`wwise-row ${isSelected ? 'selected' : ''}`}
                        style={{ paddingLeft: 18 }}
                        onClick={() => onSelect('banks', b.uuid)}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          onOpenObjectMenu(e, 'banks', b);
                        }}
                        onDragStart={(e) => startObjectDrag(e, { kind: 'banks', uuid: b.uuid, name: b.name })}
                      >
                        <span className="object-icon small">
                          <IconBox size={12} />
                        </span>
                        <span className="wwise-row-copy">
                          {renamingId === b.uuid ? renderInlineRename('banks', b.uuid) : <strong>{b.name}</strong>}
                          <small>
                            {t('事件：{count}', 'Events: {count}', { count: b.entryEvents.length })} · {Math.round(b.budgetBytes / 1048576)} MiB
                          </small>
                        </span>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Wwise-style Game Syncs Tree grouped into States, Switches, and RTPC with expandable child values & Blueprint drag. */
export function WwiseSyncsTree({
  project,
  query,
  selectedId,
  selectedKind,
  liveSyncs,
  renamingId,
  onClearRename,
  onCommitRenameObject,
  t,
  onSelect,
  onAddParam,
  onApplySync,
  onOpenObjectMenu,
  onOpenValueMenu,
}: {
  project: Project;
  query: string;
  selectedId: string;
  selectedKind: Kind;
  liveSyncs: Record<string, string | number>;
  renamingId: string | null;
  onClearRename: () => void;
  onCommitRenameObject: (k: Kind, uuid: string, name: string) => void;
  t: Translate;
  onSelect: (k: Kind, uuid: string) => void;
  onAddParam: (type: Param['type']) => void;
  onApplySync: (paramUuid: string, value: string | number) => void;
  onOpenObjectMenu: (e: ReactMouseEvent, k: Kind, item: { uuid: string; [key: string]: unknown }) => void;
  onOpenValueMenu: (e: ReactMouseEvent, param: Param, value: string) => void;
}) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [renameText, setRenameText] = useState('');
  const renameInputRef = useRef<HTMLInputElement>(null);
  const renameCancelledRef = useRef(false);
  const q = query.trim().toLowerCase();

  useEffect(() => {
    if (!renamingId) return;
    renameCancelledRef.current = false;
    const obj = project.params.find((p) => p.uuid === renamingId);
    if (!obj) return;
    setRenameText(obj.name);
    requestAnimationFrame(() => {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    });
  }, [renamingId]);

  const toggle = (key: string) => setCollapsed((prev) => ({ ...prev, [key]: !prev[key] }));

  const groups: {
    type: Param['type'];
    title: string;
    addLabel: string;
    icon: ReactNode;
    items: Param[];
  }[] = [
    {
      type: 'state',
      title: t('状态组 (States)', 'States'),
      addLabel: t('新建 State 状态组', 'New State Group'),
      icon: <IconBolt size={12} />,
      items: project.params.filter(
        (p) => p.type === 'state' && (!q || p.name.toLowerCase().includes(q) || p.values.some((v) => v.toLowerCase().includes(q))),
      ),
    },
    {
      type: 'switch',
      title: t('切换组 (Switches)', 'Switches'),
      addLabel: t('新建 Switch 切换组', 'New Switch Group'),
      icon: <IconSwitch size={12} />,
      items: project.params.filter(
        (p) => p.type === 'switch' && (!q || p.name.toLowerCase().includes(q) || p.values.some((v) => v.toLowerCase().includes(q))),
      ),
    },
    {
      type: 'rtpc',
      title: t('游戏参数 (RTPC)', 'RTPC Parameters'),
      addLabel: t('新建 RTPC 参数', 'New RTPC'),
      icon: <IconSliders size={12} />,
      items: project.params.filter((p) => p.type === 'rtpc' && (!q || p.name.toLowerCase().includes(q))),
    },
  ];

  return (
    <div className="wwise-tree">
      {groups.map((group) => {
        const isOpen = !collapsed[`sync-cat:${group.type}`];
        return (
          <div className="wwise-group" key={group.type}>
            <div className="wwise-folder" onClick={() => toggle(`sync-cat:${group.type}`)}>
              <span className="tree-chevron">
                {isOpen ? <IconChevronDown size={11} /> : <IconChevronRight size={11} />}
              </span>
              {group.icon}
              <strong className="wwise-folder-name">{group.title}</strong>
              <span className="wwise-count">{group.items.length}</span>
              <button
                type="button"
                className="folder-quick-add"
                title={group.addLabel}
                aria-label={group.addLabel}
                onClick={(e) => {
                  e.stopPropagation();
                  onAddParam(group.type);
                }}
              >
                <IconPlus size={11} />
              </button>
            </div>

            {isOpen && (
              <div className="wwise-group-body">
                {group.items.length === 0 ? (
                  <p className="wwise-empty">{t('暂无条目（点 + 新建）', 'None yet (click +)')}</p>
                ) : (
                  group.items.map((param) => {
                    const isSelected = selectedKind === 'params' && selectedId === param.uuid;
                    const isRenaming = renamingId === param.uuid;
                    const isDiscrete = param.type !== 'rtpc';
                    const expanded = !collapsed[`sync:${param.uuid}`];
                    const activeVal = isDiscrete ? String(liveSyncs[param.uuid] ?? param.default) : '';
                    const badge = param.type === 'state' ? 'ST' : param.type === 'switch' ? 'SW' : 'RTPC';
                    return (
                      <div key={param.uuid}>
                        <div
                          draggable={!isRenaming}
                          className={`wwise-row ${isSelected ? 'selected' : ''}`}
                          style={{ paddingLeft: 10 }}
                          onClick={() => onSelect('params', param.uuid)}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            onOpenObjectMenu(e, 'params', param);
                          }}
                          onDragStart={(e) => {
                            e.stopPropagation();
                            startObjectDrag(e, { kind: 'params', uuid: param.uuid, name: param.name });
                          }}
                        >
                          {isDiscrete ? (
                            <button
                              type="button"
                              className="tree-chevron"
                              aria-label={t('展开或折叠状态值', 'Toggle values')}
                              onClick={(e) => {
                                e.stopPropagation();
                                toggle(`sync:${param.uuid}`);
                              }}
                            >
                              {expanded ? <IconChevronDown size={11} /> : <IconChevronRight size={11} />}
                            </button>
                          ) : (
                            <span className="tree-chevron-spacer" />
                          )}
                          <span className={`wwise-badge sync-${param.type}`}>{badge}</span>
                          <span className="wwise-row-copy">
                            {isRenaming ? (
                              <input
                                ref={renameInputRef}
                                className="inline-rename-input"
                                value={renameText}
                                onClick={(e) => e.stopPropagation()}
                                onChange={(e) => setRenameText(e.target.value)}
                                onBlur={() => {
                                  if (!renameCancelledRef.current) onCommitRenameObject('params', param.uuid, renameText);
                                  onClearRename();
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') e.currentTarget.blur();
                                  if (e.key === 'Escape') {
                                    renameCancelledRef.current = true;
                                    onClearRename();
                                  }
                                }}
                              />
                            ) : (
                              <strong>{param.name}</strong>
                            )}
                            <small>
                              {param.type === 'rtpc'
                                ? `${param.range.min}..${param.range.max} ${param.unit} · ${param.smoothingMs}ms`
                                : param.type === 'state'
                                  ? `${param.values.length} · ${param.smoothingMs}ms · ${activeVal}`
                                  : `${param.values.length} · ${param.scope} · ${activeVal}`}
                            </small>
                          </span>
                        </div>

                        {isDiscrete && expanded && (
                          <div className="sync-children-list">
                            {param.values.map((val) => {
                              const isActive = activeVal === val;
                              const isDefault = param.default === val;
                              return (
                                <div
                                  key={val}
                                  draggable={param.type === 'state'}
                                  className={`wwise-row sync-value-row ${isActive ? 'sync-active' : ''}`}
                                  style={{ paddingLeft: 28 }}
                                  title={
                                    param.type === 'state'
                                      ? t('点击激活此状态 · 拖入事件蓝图可创建 Set State', 'Click to activate state · Drag into Event Blueprint to Set State')
                                      : t('点击切换当前试听值', 'Click to set live switch value')
                                  }
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onSelect('params', param.uuid);
                                    onApplySync(param.uuid, val);
                                  }}
                                  onContextMenu={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    onOpenValueMenu(e, param, val);
                                  }}
                                  onDragStart={(e) => {
                                    if (param.type !== 'state') return;
                                    e.stopPropagation();
                                    startObjectDrag(e, {
                                      kind: 'params',
                                      uuid: param.uuid,
                                      name: `${param.name} = ${val}`,
                                      stateValue: val,
                                    });
                                  }}
                                >
                                  <span className={`sync-value-dot ${isActive ? 'on' : ''}`} />
                                  <span className="wwise-row-copy">
                                    <strong>{val}</strong>
                                  </span>
                                  {isDefault && <span className="sync-default-tag">{t('默认', 'Def')}</span>}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
