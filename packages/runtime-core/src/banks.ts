import type { CancelToken, EventHandle, Id, PreparationHandle, Result, RuntimeBank, Scheduler, StandardPostOptions } from '@audivren/contracts';
import { CancellationSource } from './cancellation.js';
import type { ResourceManager, ResourceSpec } from './resources.js';
import type { M0Plan } from './m0-plan.js';
import { fail, good as ok, pFail, pGood as pOk } from './result.js';
type BankState = 'Unloaded' | 'Loading' | 'Ready' | 'Unloading' | 'Failed';
interface Bank {
  id: Id; assets: Id[]; events: Set<Id>; deps: Id[]; budget: number;
  exp: boolean; parents: Set<Id>; st: BankState; gen: number;
  cancel: CancellationSource; pins: (() => void)[];
  load?: Promise<Result<void>>; unload?: Promise<Result<void>>;
}
export interface BankPlan { assets: ResourceSpec[]; resident: Set<Id>; events: { id: Id; assets: Id[] }[]; banks: RuntimeBank[] }
export type BankResources = Pick<ResourceManager, 'physicalId' | 'prepare' | 'prepareUntilReleased' | 'pinBank'>;
export interface BankEventEngine<H extends EventHandle = EventHandle> {
  postEvent(id: Id, options: StandardPostOptions & { ownerId: Id }): Result<H>;
  stopOwner(id: Id, fadeMs: number): void;
  ownerInstances(id: Id): number;
}
const firstErr = <T>(list: Result<T>[]): Result<never> | undefined => (list.find((r) => !r.ok && r.error.code !== 'CANCELLED') ?? list.find((r) => !r.ok)) as Result<never> | undefined;
const releaseAll = (fns: (() => void)[]) => { for (const f of fns.reverse()) f(); };
/** Shared Bank transactions; event semantics are owned by the injected engine. */
export class BankManager<H extends EventHandle = EventHandle> {
  readonly #resident: Set<Id>;
  readonly #resources: BankResources;
  readonly #engine: BankEventEngine<H>;
  readonly #scheduler: Scheduler;
  readonly #rate: number;
  readonly #ttl: number;
  readonly #banks = new Map<Id, Bank>();
  readonly #assetIndex = new Map<Id, ResourceSpec>();
  readonly #eventAssets = new Map<Id, Id[]>();
  readonly #preps = new Set<() => void>();
  readonly #tasks = new Set<Promise<Result<void>>>();
  #disposed = false;
  #nextPrep = 0;
  constructor(plan: BankPlan, resources: BankResources, engine: BankEventEngine<H>, scheduler: Scheduler, sampleRateHz: number, leaseTtlMs = 30000) {
    this.#resources = resources; this.#engine = engine; this.#scheduler = scheduler; this.#rate = sampleRateHz; this.#ttl = leaseTtlMs;
    function bad(): never { throw new TypeError(); }
    if (plan.banks.length > 10000 || !Number.isSafeInteger(leaseTtlMs) || leaseTtlMs < 1 || plan.assets.some((a) => resources.physicalId(a.id) === undefined)) bad();
    this.#resident = new Set(plan.resident);
    for (const a of plan.assets) this.#assetIndex.set(a.id, { ...a });
    for (const b of plan.banks) this.#banks.set(b.id, { id: b.id, assets: [...b.assets], events: new Set(b.events), deps: [...b.dependencies], budget: b.budgetBytes, exp: false, parents: new Set(), st: 'Unloaded', gen: 0, cancel: new CancellationSource(), pins: [] });
    for (const e of plan.events) this.#eventAssets.set(e.id, [...new Set(e.assets)]);
    if (this.#assetIndex.size !== plan.assets.length || this.#banks.size !== plan.banks.length || this.#eventAssets.size !== plan.events.length || plan.events.some((e) => e.assets.some((id) => !this.#assetIndex.has(id))) || [...plan.resident].some((id) => !this.#assetIndex.has(id))) bad();
    const seen = new Set<Id>(), stack = new Set<Id>();
    const visit = (id: Id) => {
      if (stack.has(id) || stack.size >= 256) bad();
      if (seen.has(id)) return; const b = this.#banks.get(id); if (!b) bad();
      if (!Number.isSafeInteger(b.budget) || b.budget <= 0 || b.assets.some((a) => !this.#assetIndex.has(a)) || [...b.events].some((e) => !this.#eventAssets.has(e) || this.#eventAssets.get(e)!.some((a) => !b.assets.includes(a)))) bad();
      stack.add(id); for (const d of b.deps) visit(d); stack.delete(id); seen.add(id);
    };
    for (const id of this.#banks.keys()) visit(id);
  }
  #track(p: Promise<Result<void>>): Promise<Result<void>> { this.#tasks.add(p); void p.finally(() => this.#tasks.delete(p)); return p; }
  #awaitShared(p: Promise<Result<void>>, tok: CancelToken): Promise<Result<void>> {
    if (tok.cancelled) return pFail('CANCELLED');
    return new Promise((res) => { const off = tok.subscribe(() => res(fail('CANCELLED'))); void p.then((r) => { off(); res(r); }, () => { off(); res(fail('BACKEND_FAILED')); }); });
  }
  loadBank(id: Id): Promise<Result<void>> {
    if (this.#disposed) return pFail('DISPOSED');
    const b = this.#banks.get(id); if (!b) return pFail('UNKNOWN_ID');
    b.exp = true; return this.#ensure(b);
  }
  #ensure(b: Bank): Promise<Result<void>> {
    if (this.#disposed) return pFail('DISPOSED');
    if (b.st === 'Ready') return pOk();
    if (b.st === 'Loading') return b.load!;
    if (b.st === 'Unloading') return b.unload!.then((r) => r.ok && !this.#disposed && (b.exp || b.parents.size > 0) ? this.#ensure(b) : r);
    if (b.pins.length || this.#engine.ownerInstances(b.id)) return pFail('BACKEND_FAILED');
    b.st = 'Loading'; const gen = ++b.gen; b.cancel = new CancellationSource();
    b.load = this.#track(Promise.resolve().then(async () => {
      const acquired: (() => void)[] = [], deps: Bank[] = []; let success = false;
      try {
        for (const id of b.deps) {
          if (b.cancel.token.cancelled) return fail('CANCELLED');
          const d = this.#banks.get(id)!; d.parents.add(b.id); deps.push(d);
          const r = await this.#awaitShared(this.#ensure(d), b.cancel.token); if (!r.ok) return r;
        }
        const phys = new Map<Id | undefined, Id>();
        for (const id of b.assets) if (this.#resident.has(id)) phys.set(this.#resources.physicalId(id), id);
        let est = 0;
        for (const id of phys.values()) { const a = this.#assetIndex.get(id)!; est += (Math.ceil(a.frames * this.#rate / a.sampleRateHz) + 2) * a.channels * 4; }
        if (est > b.budget) return fail('BUDGET_EXCEEDED');
        const results = await Promise.all([...phys.values()].map(async (id): Promise<Result<void>> => {
          const p = await this.#resources.prepare(id, b.cancel.token);
          if (!p.ok) { b.cancel.cancel(); return p; }
          if (b.cancel.token.cancelled) { p.value.release(); return fail('CANCELLED'); }
          const pin = this.#resources.pinBank(id); p.value.release();
          if (!pin.ok) { b.cancel.cancel(); return pin; }
          acquired.push(pin.value); return ok();
        }));
        const err = firstErr(results);
        if (err) return err;
        if (this.#disposed || gen !== b.gen || b.cancel.token.cancelled) return fail('CANCELLED');
        b.pins = acquired; b.st = 'Ready'; success = true; return ok();
      } catch { return fail('BACKEND_FAILED'); }
      finally {
        if (!success) {
          b.cancel.cancel(); releaseAll(acquired);
          for (const d of deps.reverse()) { d.parents.delete(b.id); if (!d.exp && !d.parents.size) await this.#drop(d); }
          if (gen === b.gen && b.st === 'Loading') b.st = 'Failed';
        }
      }
    }));
    return b.load;
  }
  unloadBank(id: Id): Promise<Result<void>> {
    if (this.#disposed) return pFail('DISPOSED');
    const b = this.#banks.get(id); if (!b) return pFail('UNKNOWN_ID');
    b.exp = false; return b.parents.size ? pOk() : this.#drop(b);
  }
  #drop(b: Bank): Promise<Result<void>> {
    if (b.st === 'Unloaded') return pOk();
    if (b.st === 'Unloading') return b.unload!;
    b.st = 'Unloading'; b.gen++; b.cancel.cancel(); const load = b.load;
    b.unload = this.#track(Promise.resolve().then(async () => {
      if (load) await load;
      this.#engine.stopOwner(b.id, 0);
      let wakes = 0;
      while (this.#engine.ownerInstances(b.id)) {
        if (wakes++ >= 1000 || this.#disposed) { b.st = 'Failed'; return fail('BACKEND_FAILED'); }
        await new Promise<void>((res) => this.#scheduler.wakeAfter(10, res));
      }
      releaseAll(b.pins); b.pins = [];
      for (const id of b.deps) { const d = this.#banks.get(id)!; d.parents.delete(b.id); if (!d.exp && !d.parents.size) { const r = await this.#drop(d); if (!r.ok) { b.st = 'Failed'; return r; } } }
      b.st = 'Unloaded'; return ok();
    }));
    return b.unload;
  }
  #owner(event: Id, bankId?: Id): Bank | undefined {
    if (bankId !== undefined) { const b = this.#banks.get(bankId); return b?.st === 'Ready' && b.events.has(event) ? b : undefined; }
    for (const b of this.#banks.values()) if (b.st === 'Ready' && b.events.has(event)) return b;
    return undefined;
  }
  postEvent(id: Id, options: StandardPostOptions & { bankId?: Id } = {}): Result<H> {
    if (this.#disposed) return fail('DISPOSED');
    if (!this.#eventAssets.has(id)) return fail('UNKNOWN_ID');
    const b = this.#owner(id, options.bankId); if (!b) return fail('BANK_NOT_LOADED');
    const opts: StandardPostOptions & { ownerId: Id } = { ownerId: b.id };
    if (options.emitterId !== undefined) opts.emitterId = options.emitterId;
    if (options.rtpc !== undefined) opts.rtpc = options.rtpc;
    if (options.switches !== undefined) opts.switches = options.switches;
    return this.#engine.postEvent(id, opts);
  }
  async prepareEvent(id: Id, token: CancelToken, bankId?: Id): Promise<Result<PreparationHandle>> {
    if (this.#disposed) return fail('DISPOSED');
    const assets = this.#eventAssets.get(id); if (assets === undefined) return fail('UNKNOWN_ID');
    if (this.#nextPrep >= 0xffff_ffff) return fail('VOICE_LIMIT');
    const b = this.#owner(id, bankId); if (!b) return fail('BANK_NOT_LOADED');
    const src = new CancellationSource();
    const offBank = b.cancel.token.subscribe(() => src.cancel()), offCaller = token.subscribe(() => src.cancel());
    const phys = new Map(assets.map((aid) => [this.#resources.physicalId(aid), aid]));
    const results = await Promise.all([...phys.values()].map(async (aid) => { const r = await this.#resources.prepareUntilReleased(aid, src.token); if (!r.ok) src.cancel(); return r; }));
    const err = firstErr(results);
    const leases = results.flatMap((r) => r.ok ? [r.value.release] : []);
    if (err || src.token.cancelled || this.#disposed) { src.cancel(); releaseAll(leases); offBank(); offCaller(); return err ?? fail(this.#disposed ? 'DISPOSED' : 'CANCELLED'); }
    let rel = false, cancelExp = () => {}, offCan = () => {};
    const release = () => { if (rel) return; rel = true; cancelExp(); offBank(); offCaller(); offCan(); releaseAll(leases); this.#preps.delete(release); };
    offCan = src.token.subscribe(() => release());
    if (rel) return fail('CANCELLED');
    try { cancelExp = this.#scheduler.wakeAfter(this.#ttl, release); } catch { release(); return fail('BACKEND_FAILED'); }
    this.#preps.add(release);
    return { ok: true, value: { id: ++this.#nextPrep, generation: b.gen, release } };
  }
  inspect() { return [...this.#banks.values()].map((b) => ({ id: b.id, state: b.st, generation: b.gen, explicit: b.exp, parentReferences: b.parents.size, residentPins: b.pins.length })); }
  cancelAll(): void { if (this.#disposed) return; this.#disposed = true; for (const b of this.#banks.values()) b.cancel.cancel(); for (const r of this.#preps) r(); }
  async dispose(): Promise<Result<void>> {
    this.cancelAll(); await Promise.all(this.#tasks);
    let busy = false;
    for (const b of this.#banks.values()) {
      if (this.#engine.ownerInstances(b.id)) { busy = true; continue; }
      releaseAll(b.pins); b.pins = []; b.parents.clear(); b.st = 'Unloaded';
    }
    if (busy) return fail('BACKEND_FAILED');
    this.#banks.clear(); return ok();
  }
}
/** Compatibility adapter for the previously validated single/play M0 fixture. */
export class M0Banks extends BankManager {
  constructor(plan: M0Plan, resources: ResourceManager, engine: BankEventEngine, scheduler: Scheduler, sampleRateHz: number, leaseTtlMs = 30000) {
    super({ assets: plan.assets, resident: plan.resident, events: plan.events.map((e) => ({ id: e.id, assets: [e.assetId] })), banks: plan.banks }, resources, engine, scheduler, sampleRateHz, leaseTtlMs);
  }
}
