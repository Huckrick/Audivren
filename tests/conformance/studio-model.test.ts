import { describe, expect, it } from 'vitest';
import {
  CommandModel,
  eventAssets,
  findAssetForSound,
  isControlOnlyEvent,
  normalizeCurve,
  parentContainersOfSound,
  resolveBankClosure,
  wouldCreateBusCycle,
} from '../../apps/studio-ui/src/model.js';
import type { Project } from '../../apps/studio-ui/src/model.js';

function baseProject(): Project {
  const master = '00000000-0000-4000-8000-000000000001';
  return {
    schemaVersion: 1,
    projectId: '00000000-0000-4000-8000-000000000010',
    name: 'TestProject',
    settings: { sampleRateHz: 48000, maxContainerDepth: 16 },
    registry: { nextId: 1, entries: [] },
    workUnits: [],
    assets: [],
    sounds: [],
    events: [],
    params: [],
    buses: [{ uuid: master, name: 'Master', parentId: null, gainDb: 0, mute: false }],
    banks: [],
    licenses: [],
  };
}

describe('Studio CommandModel', () => {
  it('supports execute, undo, redo and ignores no-op mutations', () => {
    const model = new CommandModel(baseProject());
    expect(model.version).toBe(0);
    expect(model.canUndo).toBe(false);

    model.execute('No-op', () => {});
    expect(model.version).toBe(0);
    expect(model.canUndo).toBe(false);

    model.execute('Rename', (p) => {
      p.name = 'Station_01';
    });
    expect(model.version).toBe(1);
    expect(model.project.name).toBe('Station_01');
    expect(model.canUndo).toBe(true);

    model.undo();
    expect(model.project.name).toBe('TestProject');
    expect(model.canRedo).toBe(true);

    model.redo();
    expect(model.project.name).toBe('Station_01');
    expect(model.canRedo).toBe(false);
  });

  it('imports lossless assets with linked sounds and unreviewed licenses, then links Banks explicitly', () => {
    const model = new CommandModel(baseProject());
    model.import([
      {
        uuid: '00000000-0000-4000-8000-000000000100',
        name: 'Click.wav',
        path: 'sources/abc.wav',
        sourceHash: 'a'.repeat(64),
        channels: 1,
        sampleRateHz: 48000,
        frames: 4800,
        loop: null,
        loadPolicy: 'on-demand',
        playbackMode: 'buffer',
        qualityClass: 'ui',
        licenseRef: 'owner-import-unreviewed',
        trimDb: 0,
      },
    ]);
    expect(model.project.assets).toHaveLength(1);
    expect(model.project.sounds).toHaveLength(1);
    expect(model.project.events).toHaveLength(0);
    expect(model.project.banks).toHaveLength(0);
    expect(model.project.licenses?.[0]?.rights).toBe('unreviewed');

    const eventId = model.createEventForSound(model.project.sounds[0]!.uuid)!;
    expect(model.project.banks).toHaveLength(0);
    const bank = model.createBankForWorkUnit()!;
    expect(model.project.banks[0]!.entryEvents).toEqual([]);
    const otherEvent = model.createEventInWorkUnit()!;
    const copiedEvent = model.duplicate('events', eventId)!;
    expect(model.project.banks[0]!.entryEvents).toEqual([]);

    model.dropOntoBank(bank, 'events', eventId);
    model.dropOntoBank(bank, 'events', otherEvent);
    const otherBank = model.createBankForWorkUnit()!;
    model.dropOntoBank(otherBank, 'events', eventId);
    model.dropOntoBank(otherBank, 'assets', model.project.assets[0]!.uuid);
    const before = structuredClone(model.project);

    model.remove('events', eventId);
    expect(model.project.events.map((e) => e.uuid)).toEqual([otherEvent, copiedEvent]);
    expect(model.project.workUnits[0]!.objects).not.toContain(eventId);
    expect(model.project.banks.map((entry) => entry.entryEvents)).toEqual([[otherEvent], []]);
    expect(model.project.banks[1]!.dynamicKeep).toEqual(before.banks[1]!.dynamicKeep);
    expect(model.project.sounds).toEqual(before.sounds);
    expect(model.project.assets).toEqual(before.assets);
    const deleted = structuredClone(model.project);
    model.undo();
    expect(model.project).toEqual(before);
    model.redo();
    expect(model.project).toEqual(deleted);
    model.remove('events', otherEvent);
    expect(model.project.banks[0]!.entryEvents).toEqual([]);
  });

  it('prevents deleting referenced objects or the Master bus', () => {
    const model = new CommandModel(baseProject());
    const masterId = model.project.buses[0]!.uuid;
    expect(() => model.remove('buses', masterId)).toThrow(/Master bus/);

    model.import([
      {
        uuid: '00000000-0000-4000-8000-000000000200',
        name: 'Ping.wav',
        path: 'sources/def.wav',
        sourceHash: 'b'.repeat(64),
        channels: 2,
        sampleRateHz: 48000,
        frames: 9600,
        loop: null,
        loadPolicy: 'resident',
        playbackMode: 'buffer',
        qualityClass: 'ordinary-sfx',
        licenseRef: 'owner-import-unreviewed',
        trimDb: 0,
      },
    ]);
    const assetId = model.project.assets[0]!.uuid;
    expect(() => model.remove('assets', assetId)).toThrow(/referenced/i);
  });

  it('keeps a newer audio source when an earlier channel conversion completes', () => {
    const model = new CommandModel(baseProject());
    model.import([{
      uuid: '00000000-0000-4000-8000-000000000210',
      name: 'Source.wav',
      path: 'sources/original.wav',
      sourceHash: 'a'.repeat(64),
      channels: 2,
      sampleRateHz: 48000,
      frames: 4800,
      loop: null,
      loadPolicy: 'on-demand',
      playbackMode: 'buffer',
      qualityClass: 'ordinary-sfx',
      licenseRef: 'owner-import-unreviewed',
      trimDb: 0,
    }]);
    const original = model.project.assets[0]!;
    const replacement = { path: 'sources/replacement.wav', sourceHash: 'b'.repeat(64) };
    model.execute('Replace source', (draft) => Object.assign(draft.assets[0]!, replacement));
    const revision = model.version;

    expect(() => model.applyAssetChannelConversion(original, {
      path: 'sources/converted.wav', sourceHash: 'c'.repeat(64), channels: 1,
      sampleRateHz: 48000, frames: 4800,
    })).toThrow('STALE_REVISION');
    expect(model.project.assets[0]).toMatchObject({ ...replacement, channels: 2 });
    expect(model.version).toBe(revision);
  });

  it('supports middleware duplicate, drag-drop linking, and action reordering with undo', () => {
    const model = new CommandModel(baseProject());
    model.import([
      {
        uuid: '00000000-0000-4000-8000-000000000300',
        name: 'Hit.wav',
        path: 'sources/hit.wav',
        sourceHash: 'c'.repeat(64),
        channels: 1,
        sampleRateHz: 48000,
        frames: 4800,
        loop: null,
        loadPolicy: 'resident',
        playbackMode: 'buffer',
        qualityClass: 'ordinary-sfx',
        licenseRef: 'owner-import-unreviewed',
        trimDb: 0,
      },
    ]);
    model.createEventForSound(model.project.sounds[0]!.uuid);
    const ev = model.project.events[0]!;
    const asset = model.project.assets[0]!;
    const dupId = model.duplicate('events', ev.uuid);
    expect(dupId).toBeTruthy();
    expect(model.project.events).toHaveLength(2);

    model.dropOntoEvent(ev.uuid, 'assets', asset.uuid);
    expect(model.project.events[0]!.actions).toHaveLength(2);

    model.execute('Add delay', (p) => {
      p.events[0]!.actions.push({ op: 'delay', ms: 200 });
    });
    model.reorderEventAction(ev.uuid, 2, 0);
    expect(model.project.events[0]!.actions[0]!.op).toBe('delay');

    model.undo();
    expect(model.project.events[0]!.actions[0]!.op).toBe('play');
  });

  it('supports WorkUnit deletion preserving objects, wrapInContainer, media guards, and monotonic curves', () => {
    const model = new CommandModel(baseProject());
    const wuA = model.createWorkUnit('WU_A');
    const wuB = model.createWorkUnit('WU_B');
    model.import(
      [
        {
          uuid: '00000000-0000-4000-8000-000000000400',
          name: 'Step.wav',
          path: 'sources/step.wav',
          sourceHash: 'd'.repeat(64),
          channels: 1,
          sampleRateHz: 48000,
          frames: 4800,
          loop: null,
          loadPolicy: 'resident',
          playbackMode: 'buffer',
          qualityClass: 'ordinary-sfx',
          licenseRef: 'owner-import-unreviewed',
          trimDb: 0,
        },
      ],
      wuB,
    );
    const wrapped = model.wrapInContainer('assets', model.project.assets[0]!.uuid, 'random');
    expect(wrapped).toBeTruthy();
    expect(model.project.sounds.some((s) => s.uuid === wrapped && s.type === 'random')).toBe(true);

    // Deleting WU_B preserves its objects by moving them into WU_A
    model.deleteWorkUnit(wuB);
    expect(model.project.workUnits).toHaveLength(1);
    expect(model.project.workUnits[0]!.uuid).toBe(wuA);
    expect(model.project.workUnits[0]!.objects).toContain(wrapped);

    // Cannot switch an asset used inside a container to Media mode
    expect(() => model.setAssetLoadPolicy(model.project.assets[0]!.uuid, 'media')).toThrow(/Container/);

    // RTPC curve normalization enforces strictly increasing inputs within [min, max]
    const norm = normalizeCurve(
      [
        { input: 50, output: -6 },
        { input: 50, output: -12 },
        { input: -10, output: -24 },
      ],
      0,
      100,
    );
    expect(norm[0].input).toBe(0);
    expect(norm[1].input).toBeGreaterThan(norm[0].input);
    expect(norm[2]!.input).toBeGreaterThan(norm[1].input);
  });

  it('supports DAG blueprint rewiring, cycle prevention, and safe node deletion with index remapping', () => {
    const model = new CommandModel(baseProject());
    model.import([
      {
        uuid: '00000000-0000-4000-8000-000000000500',
        name: 'Bell.wav',
        path: 'sources/bell.wav',
        sourceHash: 'e'.repeat(64),
        channels: 1,
        sampleRateHz: 48000,
        frames: 4800,
        loop: null,
        loadPolicy: 'resident',
        playbackMode: 'buffer',
        qualityClass: 'ordinary-sfx',
        licenseRef: 'owner-import-unreviewed',
        trimDb: 0,
      },
    ]);
    const evId = model.createEventForSound(model.project.sounds[0]!.uuid)!;
    const idx1 = model.insertEventActionWired(evId, 'play', { from: 0, on: 'end' });
    const idx2 = model.insertEventActionWired(evId, 'setGain', { from: idx1!, on: 'end' });
    expect(idx1).toBe(1);
    expect(idx2).toBe(2);

    // Reject creating a cycle: 0 -> 1 -> 2, wiring 0 after 2 must throw
    expect(() => model.rewireEventTrigger(evId, 0, { from: 2, on: 'end' })).toThrow(/Cyclic/);

    // Deleting middle node 1 seamlessly reconnects node 2 (now index 1) to node 0!
    model.deleteEventAction(evId, 1);
    const remaining = model.project.events[0]!.actions;
    expect(remaining).toHaveLength(2);
    expect(remaining[1]!.op).toBe('setGain');
    if (remaining[1]!.op !== 'delay') {
      expect(remaining[1]!.after).toEqual({ index: 0, on: 'end' });
    }

    // Default node creation & drag-drop create UNWIRED nodes (no auto-wiring!)
    const unwiredIdx = model.insertEventActionWired(evId, 'play');
    expect(unwiredIdx).toBe(2);
    const created = model.project.events[0]!.actions[2]!;
    expect(created.op === 'play' && created.unwired).toBe(true);
    expect(created.op === 'play' && created.after).toBeUndefined();

    // Existing wired node can be cleanly disconnected, then re-wired to On Event or another pin
    model.rewireEventTrigger(evId, 1, { from: 'none' });
    const cut = model.project.events[0]!.actions[1]!;
    expect(cut.op !== 'delay' && cut.unwired).toBe(true);
    expect(cut.op !== 'delay' && cut.after).toBeUndefined();

    model.rewireEventTrigger(evId, 1, { from: 'event' });
    const reconnected = model.project.events[0]!.actions[1]!;
    expect(reconnected.op !== 'delay' && reconnected.unwired).toBeUndefined();
    expect(reconnected.op !== 'delay' && reconnected.after).toBeUndefined();

    // Disconnecting an output pin cuts all wires originating from it
    model.disconnectOutputPin(evId, { from: 'event' });
    const allCut = model.project.events[0]!.actions;
    expect(allCut[0]!.op !== 'delay' && allCut[0]!.unwired).toBe(true);
    expect(allCut[1]!.op !== 'delay' && allCut[1]!.unwired).toBe(true);
  });

  it('converts blueprint node action types in-place while preserving wires and safely unwiring StopSelf children', () => {
    const model = new CommandModel(baseProject());
    model.import([
      {
        uuid: '00000000-0000-4000-8000-000000000600',
        name: 'Tone.wav',
        path: 'sources/tone.wav',
        sourceHash: 'f'.repeat(64),
        channels: 1,
        sampleRateHz: 48000,
        frames: 4800,
        loop: null,
        loadPolicy: 'resident',
        playbackMode: 'buffer',
        qualityClass: 'ordinary-sfx',
        licenseRef: 'owner-import-unreviewed',
        trimDb: 0,
      },
    ]);
    model.execute('Add params', (p) => {
      p.params.push(
        {
          uuid: '00000000-0000-4000-8000-000000000610',
          name: 'State_Combat',
          type: 'state',
          scope: 'global',
          smoothingMs: 100,
          default: 'Calm',
          values: ['Calm', 'Combat'],
        },
        {
          uuid: '00000000-0000-4000-8000-000000000611',
          name: 'RTPC_Intensity',
          type: 'rtpc',
          scope: 'global',
          smoothingMs: 50,
          default: 20,
          range: { min: 0, max: 100 },
          unit: '%',
          curve: [
            { input: 0, output: -12 },
            { input: 100, output: 0 },
          ],
        },
      );
    });
    const evId = model.createEventForSound(model.project.sounds[0]!.uuid)!;
    const childIdx = model.insertEventActionWired(evId, 'play', { from: 0, on: 'end' })!;
    model.execute('Set delay', (p) => {
      const a = p.events[0]!.actions[0]!;
      if (a.op === 'play') a.delayMs = 80;
    });

    // Convert Play -> Set Bus Vol -> Set Instance Vol -> Set State -> Set RTPC (preserves delayMs & wiring)
    model.convertEventActionType(evId, 0, 'setGainBus');
    const busVol = model.project.events[0]!.actions[0]!;
    expect(busVol.op).toBe('setGain');
    if (busVol.op === 'setGain') {
      expect(busVol.target).toBe('bus');
      expect(busVol.delayMs).toBe(80);
      expect(busVol.busId).toBeTruthy();
    }

    model.convertEventActionType(evId, 0, 'setGainInstance');
    const instVol = model.project.events[0]!.actions[0]!;
    expect(instVol.op === 'setGain' && instVol.target === 'instance' && instVol.busId === undefined).toBe(true);

    model.convertEventActionType(evId, 0, 'setState');
    expect(model.project.events[0]!.actions[0]!.op).toBe('setState');

    model.convertEventActionType(evId, 0, 'setRTPC');
    expect(model.project.events[0]!.actions[0]!.op).toBe('setRTPC');

    // Converting to Stop Self MUST safely unwire downstream child so DAG stays valid!
    model.convertEventActionType(evId, 0, 'stopSelf');
    expect(model.project.events[0]!.actions[0]!.op).toBe('stopSelf');
    const child = model.project.events[0]!.actions[childIdx]!;
    expect(child.op !== 'delay' && child.after === undefined && child.unwired === true).toBe(true);
  });

  it('prevents cyclic Container/Bank drops, multi-action Media switches, and preserves DAG wires on reorder', () => {
    const model = new CommandModel(baseProject());
    model.import([
      {
        uuid: '00000000-0000-4000-8000-000000000700',
        name: 'Snap.wav',
        path: 'sources/snap.wav',
        sourceHash: '7'.repeat(64),
        channels: 1,
        sampleRateHz: 48000,
        frames: 4800,
        loop: null,
        loadPolicy: 'resident',
        playbackMode: 'buffer',
        qualityClass: 'ordinary-sfx',
        licenseRef: 'owner-import-unreviewed',
        trimDb: 0,
      },
    ]);
    const assetId = model.project.assets[0]!.uuid;
    const evId = model.createEventForSound(model.project.sounds[0]!.uuid)!;

    // 1. Reordering actions remaps after.index cleanly
    model.insertEventActionWired(evId, 'setGainBus', { from: 0, on: 'end' });
    model.reorderEventAction(evId, 0, 1);
    const reordered = model.project.events[0]!.actions;
    expect(reordered[0]!.op).toBe('setGain');
    expect(reordered[0]!.op !== 'delay' && reordered[0]!.after).toEqual({ index: 1, on: 'end' });

    // 2. Switching asset used by multi-action event to Media MUST throw
    expect(() => model.setAssetLoadPolicy(assetId, 'media')).toThrow(/multi-action/i);

    // 3. Container cycle drop MUST throw (A -> B, then B -> A rejected)
    const cA = model.createSoundInWorkUnit('layer')!;
    const cB = model.createSoundInWorkUnit('sequence')!;
    model.dropOntoContainer(cA, 'sounds', cB);
    expect(() => model.dropOntoContainer(cB, 'sounds', cA)).toThrow(/cyclic/i);

    // 4. Bank dependency cycle drop MUST throw (Bank1 -> Bank2, then Bank2 -> Bank1 rejected)
    const bank1 = model.createBankForWorkUnit()!;
    const bank2 = model.createBankForWorkUnit()!;
    model.dropOntoBank(bank1, 'banks', bank2);
    expect(() => model.dropOntoBank(bank2, 'banks', bank1)).toThrow(/cyclic/i);

    // 5. Imported audio license has non-empty schema-valid source string
    const importedLicense = model.project.licenses?.find((l) => l.id === 'owner-import-unreviewed');
    expect(importedLicense?.source).toBe('Local import (unreviewed)');

    // 6. Bus cycle detection catches direct & indirect cycles
    const masterId = model.project.buses[0]!.uuid;
    const busA = '00000000-0000-4000-8000-0000000007a1';
    const busB = '00000000-0000-4000-8000-0000000007a2';
    const buses = [
      ...model.project.buses,
      { uuid: busA, name: 'BusA', parentId: masterId, gainDb: 0, mute: false },
      { uuid: busB, name: 'BusB', parentId: busA, gainDb: 0, mute: false },
    ];
    expect(wouldCreateBusCycle(buses, busA, busA)).toBe(true);
    expect(wouldCreateBusCycle(buses, busA, busB)).toBe(true);
    expect(wouldCreateBusCycle(buses, busB, masterId)).toBe(false);

    // 7. resolveBankClosure excludes unwired blueprint actions from reachable assets & PCM estimate
    const unwiredOnly = new CommandModel(baseProject());
    unwiredOnly.import([
      {
        uuid: '00000000-0000-4000-8000-000000000701',
        name: 'Wired.wav',
        path: 'sources/wired.wav',
        sourceHash: '1'.repeat(64),
        channels: 1,
        sampleRateHz: 48000,
        frames: 4800,
        loop: null,
        loadPolicy: 'resident',
        playbackMode: 'buffer',
        qualityClass: 'ordinary-sfx',
        licenseRef: 'owner-import-unreviewed',
        trimDb: 0,
      },
      {
        uuid: '00000000-0000-4000-8000-000000000702',
        name: 'Unwired.wav',
        path: 'sources/unwired.wav',
        sourceHash: '2'.repeat(64),
        channels: 1,
        sampleRateHz: 48000,
        frames: 9600,
        loop: null,
        loadPolicy: 'resident',
        playbackMode: 'buffer',
        qualityClass: 'ordinary-sfx',
        licenseRef: 'owner-import-unreviewed',
        trimDb: 0,
      },
    ]);
    // Keep only event 0 in bank 0, and attach asset 2 as an unwired blueprint node
    const firstEv = unwiredOnly.createEventForSound(unwiredOnly.project.sounds[0]!.uuid)!;
    const secondSound = unwiredOnly.project.sounds[1]!.uuid;
    const bank = unwiredOnly.createBankForWorkUnit()!;
    unwiredOnly.dropOntoBank(bank, 'events', firstEv);
    unwiredOnly.dropOntoEvent(firstEv, 'sounds', secondSound);
    const closure = resolveBankClosure(unwiredOnly.project, unwiredOnly.project.banks[0]!);
    expect(closure.assets.map((a) => a.uuid)).toEqual(['00000000-0000-4000-8000-000000000701']);
    // Compiler reserves two guard frames after resampling each unique resident source.
    expect(closure.estimatedPcmBytes).toBe((4800 + 2) * 4);
  });

  it('supports unified Audio Source wrapping (including Switch), in-place container conversion, and paired Sound+Asset delete/Undo', () => {
    const model = new CommandModel(baseProject());
    model.execute('Add switch param', (p) => {
      p.params.push({
        uuid: '00000000-0000-4000-8000-000000000810',
        name: 'Switch_Surface',
        type: 'switch',
        scope: 'emitter',
        smoothingMs: 0,
        default: 'Metal',
        values: ['Metal', 'Stone'],
      });
    });
    const imported = model.import([
      {
        uuid: '00000000-0000-4000-8000-000000000801',
        name: 'Footstep.wav',
        path: 'sources/step.wav',
        sourceHash: '8'.repeat(64),
        channels: 1,
        sampleRateHz: 48000,
        frames: 4800,
        loop: null,
        loadPolicy: 'resident',
        playbackMode: 'buffer',
        qualityClass: 'ordinary-sfx',
        licenseRef: 'owner-import-unreviewed',
        trimDb: 0,
      },
    ]);
    const soundId = imported.soundIds[0]!;
    expect(findAssetForSound(model.project, model.project.sounds[0])?.uuid).toBe(imported.assetIds[0]);

    // Wrap into Random, then convert in-place Random -> Sequence -> Layer -> Random while preserving children & bus
    const rndId = model.wrapInContainer('sounds', soundId, 'random')!;
    expect(parentContainersOfSound(model.project, soundId).map((c) => c.uuid)).toEqual([rndId]);
    model.convertContainerType(rndId, 'sequence');
    expect(model.project.sounds.find((s) => s.uuid === rndId)?.type).toBe('sequence');
    model.convertContainerType(rndId, 'layer');
    expect(model.project.sounds.find((s) => s.uuid === rndId)?.type).toBe('layer');
    model.convertContainerType(rndId, 'random');
    const backToRnd = model.project.sounds.find((s) => s.uuid === rndId)!;
    expect(backToRnd.type === 'random' && backToRnd.children).toEqual([soundId]);

    // Wrap into Switch container using existing Switch parameter
    const swId = model.wrapInContainer('sounds', soundId, 'switch')!;
    const sw = model.project.sounds.find((s) => s.uuid === swId)!;
    expect(sw.type === 'switch' && sw.branches.map((b) => b.value)).toEqual(['Metal', 'Stone']);
    expect(parentContainersOfSound(model.project, soundId)).toHaveLength(2);

    // Removing the two containers leaves soundId unreferenced; deleting soundId also removes its paired Asset cleanly, and Undo restores both!
    model.remove('sounds', swId);
    model.remove('sounds', rndId);
    model.remove('sounds', soundId);
    expect(model.project.sounds).toHaveLength(0);
    expect(model.project.assets).toHaveLength(0);
    model.undo();
    expect(model.project.sounds).toHaveLength(1);
    expect(model.project.assets).toHaveLength(1);
  });

  it('supports Wwise State/Switch CRUD, reference-safe rename/remove, State Matrix offsets, Set State Events, and Blueprint sync drops', () => {
    const model = new CommandModel(baseProject());
    const stateId = '00000000-0000-4000-8000-000000000910';
    const switchId = '00000000-0000-4000-8000-000000000911';
    const rtpcId = '00000000-0000-4000-8000-000000000912';
    model.execute('Seed syncs', (p) => {
      p.params.push(
        {
          uuid: stateId,
          name: 'State_Gameplay',
          type: 'state',
          scope: 'global',
          smoothingMs: 250,
          default: 'Explore',
          values: ['Explore', 'Combat'],
        },
        {
          uuid: switchId,
          name: 'Switch_Surface',
          type: 'switch',
          scope: 'emitter',
          smoothingMs: 0,
          default: 'Metal',
          values: ['Metal', 'Stone'],
        },
        {
          uuid: rtpcId,
          name: 'RTPC_Intensity',
          type: 'rtpc',
          scope: 'global',
          smoothingMs: 60,
          default: 25,
          range: { min: 0, max: 100 },
          unit: '%',
          curve: [
            { input: 0, output: -12 },
            { input: 100, output: 0 },
          ],
        },
      );
    });
    const imported = model.import([
      {
        uuid: '00000000-0000-4000-8000-000000000901',
        name: 'Layer_Loop.wav',
        path: 'sources/layer.wav',
        sourceHash: '9'.repeat(64),
        channels: 1,
        sampleRateHz: 48000,
        frames: 4800,
        loop: null,
        loadPolicy: 'resident',
        playbackMode: 'buffer',
        qualityClass: 'ordinary-sfx',
        licenseRef: 'owner-import-unreviewed',
        trimDb: 0,
      },
    ]);
    const soundId = imported.soundIds[0]!;
    const swContainerId = model.wrapInContainer('sounds', soundId, 'switch')!;

    // Attach State Group and set per-state Gain offset
    model.attachStateGroupToSound(soundId, stateId);
    model.setSoundStateGainOffset(soundId, stateId, 'Combat', -6);
    expect(model.project.sounds.find((s) => s.uuid === soundId)?.stateOffsets).toEqual([
      { parameterId: stateId, value: 'Combat', gainDb: -6 },
    ]);

    // 1-click Set State Event creation
    const evId = model.createEventForState(stateId, 'Combat')!;
    const createdEv = model.project.events.find((e) => e.uuid === evId)!;
    expect(createdEv.uniqueName).toBe('state.State_Gameplay.Combat');
    expect(createdEv.actions).toEqual([{ op: 'setState', parameterId: stateId, value: 'Combat' }]);

    // Adding a new State keeps bound Switch Containers schema-valid
    expect(model.addDiscreteValue(stateId, 'Boss')).toBe('Boss');
    const stAfterAdd = model.project.params.find((pr) => pr.uuid === stateId)!;
    expect(stAfterAdd.type === 'state' && stAfterAdd.values).toEqual(['Explore', 'Combat', 'Boss']);
    const swAfterAdd = model.project.sounds.find((s) => s.uuid === swContainerId)!;
    expect(swAfterAdd.type === 'switch' && swAfterAdd.branches.map((b) => b.value)).toEqual([
      'Explore',
      'Combat',
      'Boss',
    ]);

    // Renaming a State migrates values, default, sound stateOffsets, switch branches, and event Set State actions
    model.renameDiscreteValue(stateId, 'Combat', 'Battle');
    model.renameDiscreteValue(stateId, 'Explore', 'Calm');
    const stAfterRename = model.project.params.find((pr) => pr.uuid === stateId)!;
    expect(stAfterRename.type === 'state' && stAfterRename.default).toBe('Calm');
    expect(stAfterRename.type === 'state' && stAfterRename.values).toEqual(['Calm', 'Battle', 'Boss']);
    expect(model.project.sounds.find((s) => s.uuid === soundId)?.stateOffsets?.[0]?.value).toBe('Battle');
    const swAfterRename = model.project.sounds.find((s) => s.uuid === swContainerId)!;
    expect(swAfterRename.type === 'switch' && swAfterRename.branches.map((b) => b.value)).toEqual([
      'Calm',
      'Battle',
      'Boss',
    ]);
    const evAction = model.project.events.find((e) => e.uuid === evId)?.actions[0];
    expect(evAction?.op === 'setState' && evAction.value).toBe('Battle');

    // Removing a State cleans references and falls back Event actions to default; Undo restores everything
    model.removeDiscreteValue(stateId, 'Battle');
    const stAfterRemove = model.project.params.find((pr) => pr.uuid === stateId)!;
    expect(stAfterRemove.type === 'state' && stAfterRemove.values).toEqual(['Calm', 'Boss']);
    expect(model.project.sounds.find((s) => s.uuid === soundId)?.stateOffsets).toBeUndefined();
    const evActionFallback = model.project.events.find((e) => e.uuid === evId)?.actions[0];
    expect(evActionFallback?.op === 'setState' && evActionFallback.value).toBe('Calm');
    model.undo();
    expect(model.project.sounds.find((s) => s.uuid === soundId)?.stateOffsets?.[0]?.value).toBe('Battle');

    // Guard: cannot remove the final remaining value in a group
    model.removeDiscreteValue(stateId, 'Battle');
    model.removeDiscreteValue(stateId, 'Boss');
    expect(() => model.removeDiscreteValue(stateId, 'Calm')).toThrow(/At least one value/);

    // Detach & re-attach State Group on a sound
    model.attachStateGroupToSound(soundId, stateId);
    expect(model.project.sounds.find((s) => s.uuid === soundId)?.stateOffsets).toHaveLength(1);
    model.detachStateGroupFromSound(soundId, stateId);
    expect(model.project.sounds.find((s) => s.uuid === soundId)?.stateOffsets).toBeUndefined();

    // Drag-and-drop State (with specific child stateValue) & RTPC onto Event Blueprint; Switch rejected cleanly
    model.addDiscreteValue(stateId, 'Danger');
    const droppedStateIdx = model.dropOntoEvent(evId, 'params', stateId, 'Danger');
    const droppedRtpcIdx = model.dropOntoEvent(evId, 'params', rtpcId);
    expect(droppedStateIdx).toBe(1);
    expect(droppedRtpcIdx).toBe(2);
    const actions = model.project.events.find((e) => e.uuid === evId)!.actions;
    expect(actions[1]).toEqual({ op: 'setState', parameterId: stateId, value: 'Danger', unwired: true });
    expect(actions[2]).toEqual({ op: 'setRTPC', parameterId: rtpcId, value: 25, unwired: true });
    expect(() => model.dropOntoEvent(evId, 'params', switchId)).toThrow(/Switch/);
  });

  it('guards disconnected islands, Audio->Bank drops, isolated single-sound duplication, paired WorkUnit moves, and Media invariants', () => {
    const model = new CommandModel(baseProject());
    const wuA = model.createWorkUnit('WU_A');
    const wuB = model.createWorkUnit('WU_B');
    const stateId = '00000000-0000-4000-8000-000000000950';
    model.execute('Add state', (p) => {
      p.params.push({
        uuid: stateId,
        name: 'State_Mode',
        type: 'state',
        scope: 'global',
        smoothingMs: 100,
        default: 'Idle',
        values: ['Idle', 'Alert'],
      });
    });
    const imp = model.import(
      [
        {
          uuid: '00000000-0000-4000-8000-000000000951',
          name: 'Ping.wav',
          path: 'sources/ping.wav',
          sourceHash: 'a'.repeat(64),
          channels: 1,
          sampleRateHz: 48000,
          frames: 4800,
          loop: null,
          loadPolicy: 'resident',
          playbackMode: 'buffer',
          qualityClass: 'ordinary-sfx',
          licenseRef: 'owner-import-unreviewed',
          trimDb: 0,
        },
        {
          uuid: '00000000-0000-4000-8000-000000000952',
          name: 'BGM.wav',
          path: 'sources/bgm.wav',
          sourceHash: 'b'.repeat(64),
          channels: 2,
          sampleRateHz: 48000,
          frames: 48000,
          loop: null,
          loadPolicy: 'resident',
          playbackMode: 'buffer',
          qualityClass: 'music',
          licenseRef: 'owner-import-unreviewed',
          trimDb: 0,
        },
      ],
      wuA,
    );
    const pingSoundId = imp.soundIds[0]!;
    const bgmSoundId = imp.soundIds[1]!;
    const bgmAssetId = imp.assetIds[1]!;

    // 1. Disconnected Play island (unwired root -> downstream play) MUST NOT pollute eventAssets or isControlOnlyEvent
    const ctrlEvId = model.createEventForState(stateId, 'Alert')!;
    model.execute('Attach disconnected island', (p) => {
      const ev = p.events.find((e) => e.uuid === ctrlEvId)!;
      ev.actions.push(
        { op: 'setGain', target: 'instance', gainDb: -6, fadeMs: 10, unwired: true },
        { op: 'play', soundId: pingSoundId, after: { index: 1, on: 'end' } },
      );
    });
    const ctrlEv = model.project.events.find((e) => e.uuid === ctrlEvId)!;
    expect(isControlOnlyEvent(ctrlEv)).toBe(true);
    expect(eventAssets(model.project, ctrlEv)).toHaveLength(0);

    // 2. Unified Audio -> Bank drop resolves sounds & containers into bank.dynamicKeep
    const bankId = model.createBankForWorkUnit(wuA)!;
    const rndId = model.wrapInContainer('sounds', pingSoundId, 'random')!;
    model.dropOntoBank(bankId, 'sounds', rndId);
    expect(model.project.banks.find((b) => b.uuid === bankId)?.dynamicKeep).toContain(imp.assetIds[0]);

    // 3. Duplicating a single Sound clones its paired Asset so 3D edits never silently alias the original
    const dupSoundId = model.duplicate('sounds', pingSoundId)!;
    const dupSound = model.project.sounds.find((s) => s.uuid === dupSoundId)!;
    expect(dupSound.type === 'single' && dupSound.assetId).not.toBe(imp.assetIds[0]);
    if (dupSound.type === 'single') {
      model.setAssetSpatial(dupSound.assetId, true);
      expect(model.project.assets.find((a) => a.uuid === imp.assetIds[0])?.spatial).toBeFalsy();
      expect(model.project.assets.find((a) => a.uuid === dupSound.assetId)?.spatial).toBe(true);
    }

    // 4. Moving a single Sound to another WorkUnit brings its paired unshared Asset along
    model.moveToWorkUnit(dupSoundId, wuB);
    const movedWuB = model.project.workUnits.find((w) => w.uuid === wuB)!;
    expect(movedWuB.objects).toContain(dupSoundId);
    if (dupSound.type === 'single') {
      expect(movedWuB.objects).toContain(dupSound.assetId);
    }

    // 5. Media BGM invariants: setAssetLoadPolicy clears delayMs, insertEventActionWired blocks multi-action Media events
    const bgmEvId = model.createEventForSound(bgmSoundId)!;
    model.execute('Set delay on pre-media play', (p) => {
      const a = p.events.find((e) => e.uuid === bgmEvId)!.actions[0]!;
      if (a.op === 'play') a.delayMs = 250;
    });
    model.setAssetLoadPolicy(bgmAssetId, 'media');
    const bgmPlay = model.project.events.find((e) => e.uuid === bgmEvId)!.actions[0]!;
    expect(bgmPlay.op === 'play' && bgmPlay.delayMs).toBeUndefined();
    expect(() => model.insertEventActionWired(bgmEvId, 'setState')).toThrow(/Media BGM/);
  });
});
