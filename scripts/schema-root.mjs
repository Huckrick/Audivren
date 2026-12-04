/** Extract reachable definitions so generators do not create duplicate named roots. */
export function rootSchema(source, name) {
  const definitions = {};
  const pending = [];
  function visit(value) {
    if (!value || typeof value !== 'object') return;
    if (typeof value.$ref === 'string') {
      const ref = value.$ref.replace('#/definitions/', '');
      if (!Object.hasOwn(definitions, ref) && !pending.includes(ref)) pending.push(ref);
    }
    for (const child of Object.values(value)) visit(child);
  }
  const root = structuredClone(source.definitions[name]); visit(root);
  while (pending.length) {
    const ref = pending.shift();
    if (ref === name || !source.definitions[ref]) throw new Error('Unsupported recursive/external schema root');
    definitions[ref] = structuredClone(source.definitions[ref]); visit(definitions[ref]);
  }
  return { $schema: source.$schema, title: name, ...root, definitions };
}
