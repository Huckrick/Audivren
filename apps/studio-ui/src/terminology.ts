import type { Asset, Kind, Param, Sound } from './model.js';
import type { Translate } from './localization.js';

export function objectKindLabel(t: Translate, kind: Kind): string {
  const labels = {
    assets: t('音频源', 'Audio'),
    sounds: t('层次容器', 'Hierarchy'),
    events: t('事件', 'Events'),
    params: t('游戏同步', 'Syncs'),
    buses: t('混音', 'Mixer'),
    banks: t('音频包', 'Banks'),
  };
  return labels[kind];
}

export function soundTypeLabel(t: Translate, type: Sound['type']): string {
  const labels = {
    single: t('单一声音', 'Single sound'),
    random: t('随机', 'Random'),
    sequence: t('顺序', 'Sequence'),
    layer: t('混合层', 'Layer'),
    switch: t('切换', 'Switch'),
  };
  return labels[type];
}

export function parameterTypeLabel(t: Translate, type: Param['type']): string {
  const labels = { rtpc: 'RTPC', state: t('状态', 'State'), switch: t('切换', 'Switch') };
  return labels[type];
}

export function loadPolicyLabel(t: Translate, policy: Asset['loadPolicy']): string {
  const labels = {
    resident: t('常驻缓冲', 'Resident buffer'),
    'on-demand': t('按需缓冲', 'On-demand buffer'),
    media: t('媒体播放', 'Media playback'),
  };
  return labels[policy];
}
