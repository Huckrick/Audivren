export function assetRoot(baseUrl: string): URL {
  const fallback = typeof location !== 'undefined' && typeof location.href === 'string' ? location.href : undefined;
  const root = fallback ? new URL(baseUrl, fallback) : new URL(baseUrl);
  const desktop = root.href.startsWith('audivren://app/') && fallback?.startsWith('audivren://app/');
  if (!(desktop || ['http:', 'https:'].includes(root.protocol)) || !root.pathname.endsWith('/') || root.username || root.password) throw new TypeError('Invalid asset root');
  return root;
}
export function resolveAssetURL(root: URL, relative: string): URL {
  if (!relative || relative.trim() !== relative || /[\\%:?#]|\p{Cc}/u.test(relative) || relative.startsWith('/') || relative.split('/').some((s) => !s || s === '.' || s === '..')) throw { code: 'INVALID_ARGUMENT' };
  const url = new URL(relative, root);
  if (url.origin !== root.origin || !url.pathname.startsWith(root.pathname)) throw { code: 'INVALID_ARGUMENT' };
  return url;
}
