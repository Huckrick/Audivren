/** Immutable wiring for one revision. Delay nodes also serve as legacy sequential gates. */
export interface ActionWire {
  op: string;
  after?: { index: number; on: 'start' | 'end' };
  unwired?: boolean;
  delayMs?: number;
}

export function wireActions(actions: readonly ActionWire[]) {
  const roots: number[] = [],
    detached: number[] = [];
  const start = actions.map((): number[] => []);
  const end = actions.map((): number[] => []);
  let gate: number | undefined;
  actions.forEach((action, index) => {
    if (action.unwired) {
      detached.push(index);
      return;
    }
    const parent = action.after?.index ?? gate;
    if (parent === undefined) roots.push(index);
    else (action.after?.on === 'start' ? start : end)[parent]?.push(index);
    if (action.op === 'delay') gate = index;
  });

  return { roots, detached, start, end };
}

export function planActions(actions: readonly ActionWire[]) {
  const { roots, detached, start, end } = wireActions(actions);
  const eager = new Set<number>(), queue = [...roots, ...detached], lazy = new Set(detached);
  const hasParam = actions.some((a) => !a.unwired && (a.op === 'setState' || a.op === 'setRTPC'));
  for (let cursor = 0; cursor < queue.length; cursor++) {
    const index = queue[cursor]!, act = actions[index]!, op = act.op;
    const deferred = lazy.has(index) || hasParam || op === 'delay' || !!act.delayMs;
    if (op === 'play' && !deferred) eager.add(index);
    for (const child of [...start[index]!, ...end[index]!]) {
      if (deferred) lazy.add(child);
      queue.push(child);
    }
  }
  if (queue.length !== actions.length) throw new RangeError();
  return { roots, start, end, eager };
}
