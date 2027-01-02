// Server side of the Theme Store for the website, shared by the Vercel function (api/themes.js)
// and the Vite dev-server middleware (vite.config.js).
//
// GET /api/themes?file=<name>&v=<asset id> → a file of the themes repo's `store` release.
// GitHub sends release downloads without CORS headers, so a web page can't read them; the
// extension can, and doesn't use this. Only that one release can be reached. Files are passed
// on as they arrive (a theme can be up to 25 MB) and always as a plain download, so nothing
// from a theme can open as a page of iWeb's. `v` changes with each upload, which makes a file
// safe to keep in the CDN; iWeb checks a theme's SHA-256 itself (src/libs/theme/storeIndex.js).
// Files starting with "_" in /api are not deployed as their own Vercel functions.

export const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
};

const STORE = 'https://github.com/2k-Aakaash/iweb-themes/releases/download/store/';
const FILE = /^(index\.json|[a-z0-9][\w.-]{0,110}\.(zip|png|jpe?g|webp|avif|gif|svg))$/i;
const MAX_BYTES = 25 * 1024 * 1024;
const HEADERS_TIMEOUT_MS = 10000;

const fail = (status, body) => ({ status, headers: { ...CORS_HEADERS, 'content-type': 'text/plain', 'cache-control': 'no-store' }, body });

/**
 * @param {URLSearchParams} query
 * @returns {Promise<{ status: number, headers: Record<string,string>, body: string | ReadableStream }>}
 */
export async function proxyThemes(query) {
  const file = query.get('file') || '';
  if (!FILE.test(file) || file.includes('..')) return fail(400, 'Invalid file.');
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), HEADERS_TIMEOUT_MS);
  let res;
  try {
    res = await fetch(STORE + file, { signal: ctl.signal });
  } catch {
    return fail(502, 'The Theme Store could not be reached.');
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 404) return fail(404, 'Not in the Theme Store.');
  if (!res.ok || !res.body) return fail(502, 'The Theme Store could not be reached.');
  if (Number(res.headers.get('content-length')) > MAX_BYTES) {
    await res.body.cancel();
    return fail(502, 'This file is larger than allowed.');
  }
  return {
    status: 200,
    headers: {
      ...CORS_HEADERS,
      'content-type': 'application/octet-stream',
      'content-disposition': 'attachment',
      'x-content-type-options': 'nosniff',
      'cache-control': /^\d{1,20}$/.test(query.get('v') || '') ? 'public, max-age=3600, s-maxage=604800' : 'no-store',
    },
    body: res.body,
  };
}

/** Writes a result to a Node response, passing a stream on as it arrives. */
export async function sendThemes(result, res) {
  res.writeHead(result.status, result.headers);
  if (typeof result.body === 'string') {
    res.end(result.body);
    return;
  }
  const { Readable } = await import('node:stream');
  const { pipeline } = await import('node:stream/promises');
  await pipeline(Readable.fromWeb(result.body), res).catch(() => {}); // the reader went away
}
