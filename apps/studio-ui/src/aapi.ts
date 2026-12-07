import { aapiControl, call, type Job } from './host.js';
import { CommandModel, id, nameOf, type Asset, type Event, type Project } from './model.js';

export interface AapiStatus {
  enabled: boolean;
  endpoint?: string;
  sessionId?: string;
  grants?: AapiGrant[];
  requests?: (AapiGrant & { revoked: boolean })[];
  error?: string;
}
interface AapiGrant { id: string; label: string; write: boolean }

export const aapiPorts = [53871, 53873, 53879] as const;
export type AapiPort = typeof aapiPorts[number];
export interface AapiPreferences { enabled: boolean; port: AapiPort | null; localWrites: boolean }
const preferencesKey = 'audivren-aapi-preferences-v1';

export function loadAapiPreferences(): AapiPreferences {
  try {
    const value = JSON.parse(localStorage.getItem(preferencesKey) ?? '{}');
    return { enabled: value?.enabled !== false, port: aapiPorts.find((port) => port === value?.port) ?? null,
      localWrites: value?.localWrites !== false };
  } catch {
    return { enabled: true, port: null, localWrites: true };
  }
}

export function storeAapiPreferences(preferences: AapiPreferences) {
  localStorage.setItem(preferencesKey, JSON.stringify(preferences));
}
export interface AapiRequest { id: string; method: string; params: Record<string, unknown> }
export interface AapiEditor {
  model: CommandModel;
  savedVersion: number;
  savedHostRevision: number;
  closing: boolean;
  save(): Promise<void>;
}

const kinds = ['workUnits', 'assets', 'sounds', 'events', 'params', 'buses', 'banks'] as const;
type ObjectKind = typeof kinds[number];
type Obj = Project[ObjectKind][number];

class AapiError extends Error {
  constructor(code: string, readonly detail?: unknown) { super(code); }
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new AapiError('INVALID_PARAMS');
  return value as Record<string, unknown>;
}

function text(value: unknown, max = 128): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max || [...value].some((letter) => letter.charCodeAt(0) < 32)) {
    throw new AapiError('INVALID_PARAMS');
  }
  return value.trim();
}

function uuid(value: unknown): string {
  const valueText = text(value, 36);
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(valueText)) throw new AapiError('INVALID_PARAMS');
  return valueText.toLowerCase();
}

function integer(value: unknown, max: number, min = 0): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) throw new AapiError('INVALID_PARAMS');
  return value;
}

function objectKind(value: unknown): ObjectKind {
  if (!kinds.some((kind) => kind === value)) throw new AapiError('INVALID_PARAMS');
  return value as ObjectKind;
}

function find<K extends ObjectKind>(project: Project, kind: K, key: string): Project[K][number] {
  const entity = project[kind].find((item) => item.uuid === key);
  if (!entity) throw new AapiError('OBJECT_NOT_FOUND', { kind, uuid: key });
  return entity;
}

function freshId(project: Project, value: unknown): string {
  if (value === undefined) return id();
  const key = uuid(value);
  if (kinds.some((kind) => project[kind].some((item) => item.uuid === key))
      || project.registry.entries.some((item) => item.uuid === key)) throw new AapiError('DUPLICATE_UUID', { uuid: key });
  return key;
}

function workUnit(project: Project, value: unknown): Project["workUnits"][number] {
  if (value !== undefined) return find(project, 'workUnits', uuid(value));
  if (project.workUnits.length) return project.workUnits[0]!;
  const unit: Project["workUnits"][number] = { uuid: id(), name: 'WU_Main', objects: [], dependencies: [] };
  project.workUnits.push(unit);
  return unit;
}

function summary(project: Project, kind: ObjectKind, object: Obj) {
  return {
    kind, uuid: object.uuid, name: nameOf(object),
    workUnitId: project.workUnits.find((unit) => unit.objects.includes(object.uuid))?.uuid ?? null,
    runtimeId: project.registry.entries.find((entry) => entry.uuid === object.uuid && !entry.deleted)?.id ?? null,
    object,
  };
}

function query(project: Project, revision: number, params: Record<string, unknown>) {
  const chosen = params.kind === undefined ? kinds : [objectKind(params.kind)];
  const unit = params.workUnitId === undefined ? undefined : find(project, 'workUnits', uuid(params.workUnitId));
  const needle = params.name === undefined ? undefined : text(params.name).toLowerCase();
  const limit = params.limit === undefined ? 50 : integer(params.limit, 100, 1);
  const cursor = params.cursor === undefined ? undefined : record(params.cursor);
  if (cursor && cursor.revision !== revision) throw new AapiError('STALE_REVISION', { revision });
  const offset = cursor ? integer(cursor.offset, Number.MAX_SAFE_INTEGER) : 0;
  const filtered = chosen.flatMap((kind) => project[kind]
    .filter((item) => (!unit || unit.objects.includes(item.uuid)) && (!needle || nameOf(item).toLowerCase().includes(needle)))
    .map((item) => ({ kind, item })));
  return {
    revision,
    items: filtered.slice(offset, offset + limit).map(({ kind, item }) => summary(project, kind, item)),
    nextCursor: offset + limit < filtered.length ? { revision, offset: offset + limit } : null,
  };
}

function actions(value: unknown): Event['actions'] {
  if (!Array.isArray(value) || value.length === 0 || value.length > 100) throw new AapiError('INVALID_PARAMS');
  // Normalize UUID fields inside actions to lowercase for Rust schema parity before validation.
  return value.map((item) => {
    const rec = { ...record(item) };
    for (const key of ['soundId', 'busId', 'parameterId'] as const) {
      if (typeof rec[key] === 'string') rec[key] = uuid(rec[key]);
    }
    return rec;
  }) as unknown as Event['actions'];
}

function addUnreviewedLicense(project: Project) {
  project.licenses ??= [];
  if (!project.licenses.some((license) => license.id === 'owner-import-unreviewed')) {
    project.licenses.push({ id: 'owner-import-unreviewed', name: 'Imported audio', rights: 'unreviewed', source: 'Local import (unreviewed)' });
  }
}

async function stageEdits(sessionId: string, request: AapiRequest, project: Project) {
  const operations = request.params.operations;
  if (!Array.isArray(operations) || operations.length === 0 || operations.length > 64) throw new AapiError('INVALID_PARAMS');
  const scratch = new CommandModel(project);
  const results: { kind: string; uuid: string; soundId?: string; eventId?: string; bankId?: string }[] = [];
  const uploads = new Set<string>();
  for (const item of operations) {
    const data = record(item);
    const draft = scratch.project;
    switch (data.type) {
      case 'sound.create': {
        const key = freshId(draft, data.uuid);
        const asset = find(draft, 'assets', uuid(data.assetId));
        const bus = find(draft, 'buses', uuid(data.busId));
        const name = text(data.name);
        if (draft.sounds.some((sound) => sound.name === name)) throw new AapiError('NAME_EXISTS');
        draft.sounds.push({ uuid: key, type: 'single', name, assetId: asset.uuid, busId: bus.uuid, gainDb: 0, pitchSemitones: 0,
          maxInstances: asset.playbackMode === 'media' ? 1 : 8, cooldownMs: 0 });
        workUnit(draft, data.workUnitId).objects.push(key);
        results.push({ kind: 'sounds', uuid: key });
        break;
      }
      case 'event.create':
      case 'event.update': {
        const create = data.type === 'event.create';
        const key = create ? freshId(draft, data.uuid) : uuid(data.uuid);
        const event: Event = create ? {
          uuid: key, uniqueName: '', busId: uuid(data.busId), actions: actions(data.actions), priority: 50, maxInstances: 8, cooldownMs: 0,
        } : find(draft, 'events', key);
        if (create || data.uniqueName !== undefined) {
          const name = text(data.uniqueName, 64);
          if (draft.events.some((other) => other.uuid !== key && other.uniqueName === name)) throw new AapiError('NAME_EXISTS');
          event.uniqueName = name;
        }
        if (!create) {
          if (data.actions !== undefined) event.actions = actions(data.actions);
          if (data.busId !== undefined) event.busId = uuid(data.busId);
        } else {
          draft.events.push(event);
          workUnit(draft, data.workUnitId).objects.push(key);
        }
        find(draft, 'buses', event.busId);
        results.push({ kind: 'events', uuid: key });
        break;
      }
      case 'bank.create':
      case 'bank.update': {
        const create = data.type === 'bank.create';
        const key = create ? freshId(draft, data.uuid) : uuid(data.uuid);
        const bank: Project['banks'][number] = create ? {
          uuid: key, name: '', entryEvents: [], dynamicKeep: [], dependencies: [], budgetBytes: 64 * 1024 * 1024, unloadPolicy: 'stop',
        } : find(draft, 'banks', key);
        if (create || data.name !== undefined) {
          const name = text(data.name);
          if (draft.banks.some((other) => other.uuid !== key && other.name === name)) throw new AapiError('NAME_EXISTS');
          bank.name = name;
        }
        if (data.entryEvents !== undefined) {
          if (!Array.isArray(data.entryEvents)) throw new AapiError('INVALID_PARAMS');
          bank.entryEvents = [...new Set(data.entryEvents.map(uuid))];
        }
        if (data.addEvents !== undefined) {
          if (!Array.isArray(data.addEvents)) throw new AapiError('INVALID_PARAMS');
          bank.entryEvents = [...new Set([...bank.entryEvents, ...data.addEvents.map(uuid)])];
        }
        for (const eventId of bank.entryEvents) find(draft, 'events', eventId);
        if (create) draft.banks.push(bank);
        results.push({ kind: 'banks', uuid: key });
        break;
      }
      case 'media.import':
      case 'media.replace': {
        const uploadId = uuid(data.uploadId);
        if (uploads.has(uploadId)) throw new AapiError('UPLOAD_ALREADY_USED');
        const asset = await aapiControl<Asset>({ command: 'upload_info', session_id: sessionId, id: request.id, upload_id: uploadId });
        if (data.type === 'media.import') {
          const unit = workUnit(draft, data.workUnitId);
          if (data.bankId === undefined && draft.banks.length) throw new AapiError('BANK_REQUIRED');
          const bank = data.bankId === undefined ? undefined : find(draft, 'banks', uuid(data.bankId));
          if (data.displayName !== undefined) asset.name = text(data.displayName);
          scratch.import([asset], unit.uuid);
          const sound = scratch.project.sounds.at(-1)!;
          const eventId = scratch.createEventForSound(sound.uuid)!;
          if (bank) scratch.dropOntoBank(bank.uuid, 'events', eventId);
          results.push({ kind: 'assets', uuid: asset.uuid, soundId: sound.uuid, eventId, ...(bank ? { bankId: bank.uuid } : {}) });
        } else {
          const target = find(draft, 'assets', uuid(data.assetId));
          if (target.sourceHash !== text(data.expectedSourceHash, 64)) throw new AapiError('SOURCE_CHANGED');
          if (target.channels !== asset.channels || target.sampleRateHz !== asset.sampleRateHz) throw new AapiError('MEDIA_FORMAT_MISMATCH');
          if (target.loop && target.loop.endFrame > asset.frames) throw new AapiError('LOOP_OUT_OF_RANGE');
          if (target.sourceHash !== asset.sourceHash) {
            addUnreviewedLicense(draft);
            Object.assign(target, { path: asset.path, sourceHash: asset.sourceHash, frames: asset.frames, licenseRef: asset.licenseRef });
          }
          results.push({ kind: 'assets', uuid: target.uuid });
        }
        uploads.add(uploadId);
        break;
      }
      default:
        throw new AapiError('INVALID_PARAMS', { type: data.type });
    }
  }
  return { project: scratch.project, uploads: [...uploads], results };
}

async function validate(project: Project) {
  return call<{ valid: boolean; issues: unknown[] }>('aapi_validate', { project });
}

function externalJob(job: Job) {
  return {
    id: job.id, status: job.status, stage: job.stage, completed: job.completed, total: job.total, revision: job.revision,
    error: job.error?.split(':', 1)[0] ?? null,
    result: job.result ? { buildId: job.result.buildId, relativePath: job.result.relativePath,
      fileCount: job.result.report.fileCount, totalBytes: job.result.report.totalBytes } : null,
  };
}

export async function serveAapi(sessionId: string, current: () => AapiEditor, active: () => boolean) {
  const jobs = new Set<string>();
  const control = <T>(command: string, extra: Record<string, unknown> = {}) =>
    aapiControl<T>({ command, session_id: sessionId, ...extra });
  while (active()) {
    let request: AapiRequest | null;
    try { request = await control<AapiRequest | null>('next'); } catch { return; }
    if (!request || !active()) continue;
    const editor = current();
    const model = editor.model;
    const revision = model.version;
    const params = request.params;
    const check = () => {
      if (!active() || current().model !== model || model.version !== revision) {
        throw new AapiError('STALE_REVISION', { revision: current().model.version });
      }
    };
    const writeCheck = () => {
      if (current().closing) throw new AapiError('STALE_REVISION', { revision: current().model.version });
      if (params.sessionId !== sessionId) throw new AapiError('SESSION_REVOKED');
      if (params.revision !== revision) throw new AapiError('STALE_REVISION', { revision });
      check();
    };
    const claim = async (uploadIds: string[] = []) => {
      writeCheck();
      await control('claim', { id: request.id, upload_ids: uploadIds });
      writeCheck();
    };
    const execute = async (): Promise<unknown> => {
      switch (request.method) {
        case 'project.get':
          return { sessionId, revision, savedRevision: editor.savedVersion, dirty: revision !== editor.savedVersion,
            projectId: model.project.projectId, name: model.project.name, schemaVersion: model.project.schemaVersion };
        case 'object.list':
          return query(model.project, revision, params);
        case 'object.get': {
          const kind = objectKind(params.kind);
          return { revision, ...summary(model.project, kind, find(model.project, kind, uuid(params.uuid))) };
        }
        case 'project.validate': {
          const result = await validate(model.project);
          check();
          return { revision, ...result };
        }
        case 'edit.apply': {
          writeCheck();
          const batch = await stageEdits(sessionId, request, model.project);
          check();
          const result = await validate(batch.project);
          check();
          if (!result.valid) throw new AapiError('INVALID_PROJECT', result.issues);
          await claim(batch.uploads);
          model.execute(text(params.label ?? 'AAPI edit'), (draft) => {
            const liveRegistry = draft.registry;
            Object.assign(draft, batch.project, { registry: liveRegistry });
          });
          return { revision: model.version, results: batch.results };
        }
        case 'project.save':
          writeCheck();
          await claim();
          await editor.save();
          if (!active() || current().model !== model) throw new AapiError('SESSION_REVOKED');
          return { revision, savedRevision: revision };
        case 'build.start': {
          writeCheck();
          if (revision !== editor.savedVersion) throw new AapiError('PROJECT_UNSAVED');
          const codec = params.codec ?? 'opus';
          const bitrate = params.bitrateKbps ?? 256;
          if ((codec !== 'pcm' && codec !== 'opus') || ![192, 256, 320].includes(Number(bitrate))) throw new AapiError('INVALID_PARAMS');
          await claim();
          const job = await control<Job>('build', { id: request.id, saved_revision: editor.savedHostRevision, codec, bitrate_kbps: bitrate });
          jobs.clear();
          jobs.add(job.id);
          return { ...externalJob(job), sourceRevision: revision };
        }
        case 'build.status':
        case 'build.cancel': {
          const jobId = uuid(params.jobId);
          if (!jobs.has(jobId)) throw new AapiError('JOB_NOT_FOUND');
          if (request.method === 'build.cancel') {
            writeCheck();
            await claim();
            await call('aapi_cancel', { job_id: jobId });
          }
          const job = await call<Job | null>('compiler_status');
          if (!job || job.id !== jobId) throw new AapiError('JOB_NOT_FOUND');
          return externalJob(job);
        }
        default:
          throw new AapiError('METHOD_NOT_FOUND');
      }
    };
    let reply: Record<string, unknown>;
    try { reply = { kind: 'ok', value: await execute() }; }
    catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      reply = { kind: 'error', code: /^[A-Z][A-Z0-9_]*$/.test(message) ? message : 'AAPI_FAILED',
        data: error instanceof AapiError ? error.detail ?? null : null };
    }
    try { await control('finish', { id: request.id, reply }); } catch { return; }
  }
}
