import { createSpatialMediaAudioRuntime } from '@audivren/runtime-web/standard-spatial-media';
import {
  FetchAssetProvider,
  readRuntimeDocuments,
  attachPageLifecycle,
  createProfilerSender,
} from '@audivren/host-web';

const unlock = document.querySelector('#unlock'),
  play = document.querySelector('#play'),
  release = document.querySelector('#release');
const log = (message) => {
  document.querySelector('#log').textContent = message;
};
const unwrap = (r) => {
  if (!r.ok) throw new Error(r.error.code);
  return r.value;
};
const activeHandles = new Set();
let context, audio, firstEvent, detach, profiler;
async function close() {
  detach?.();
  profiler?.dispose();
  activeHandles.clear();
  if (audio) await audio.dispose();
  if (context && context.state !== 'closed') await context.close();
  context = audio = firstEvent = detach = profiler = undefined;
  unlock.disabled = false;
  play.disabled = release.disabled = true;
}
unlock.addEventListener('click', async () => {
  if (unlock.disabled) return;
  unlock.disabled = true;
  try {
    context = new AudioContext();
    await context.resume();
    const assets = new FetchAssetProvider('./');
    const docs = unwrap(await readRuntimeDocuments(assets, 'manifest.json'));
    const bank = docs.banks.find((b) => b.events.length);
    if (!bank) throw new Error('NO_PLAYABLE_BANK');
    audio = unwrap(createSpatialMediaAudioRuntime({ ...docs, assets, context, baseUrl: './' }));
    unwrap(await audio.unlock());
    unwrap(await audio.loadBank(bank.id));
    firstEvent = bank.events[0];
    detach = attachPageLifecycle({ context, activeHandles: () => activeHandles });
    profiler = createProfilerSender('web-starter');
    release.disabled = play.disabled = false;
    log('Ready');
  } catch (e) {
    await close();
    log(String(e));
  }
});
play.addEventListener('click', async () => {
  const session = audio;
  if (!session) return;
  try {
    const lease = unwrap(await session.prepareEvent(firstEvent));
    try {
      for (const h of activeHandles)
        if (['Ended', 'Failed', 'Cancelled'].includes(h.state())) activeHandles.delete(h);
      const handle = unwrap(session.postEvent(firstEvent));
      activeHandles.add(handle);
      profiler?.emitEvent('event', 'postEvent', String(firstEvent));
      log('Playing instance ' + handle.id);
    } finally {
      lease.release();
    }
  } catch (e) {
    log(String(e));
  }
});
release.addEventListener('click', async () => {
  await close();
  log('Audio released.');
});
