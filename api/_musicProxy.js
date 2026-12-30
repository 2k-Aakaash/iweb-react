// Jamendo's API for the Music app, shared by the Vercel function (api/music.js) and the Vite dev
// server (vite.config.js). A server is needed because Jamendo's terms make the client ID
// personal: it must not be in the extension or the website. The audio itself goes straight from
// Jamendo to the browser.
//
//   GET ?op=status            { jamendo: boolean }   whether this server has a client ID
//   GET ?op=search&q=&offset= { tracks, next }
//   GET ?op=track&id=         { track }              with a current stream address
// Files starting with "_" in /api are not deployed as their own Vercel functions.

const JAMENDO = 'https://api.jamendo.com/v3.0/tracks/';
const TIMEOUT_MS = 10000;
const PAGE = 20;
const FIELDS = ['id', 'name', 'duration', 'artist_name', 'album_name', 'image', 'shareurl', 'license_ccurl', 'audio'];

export const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
};

const json = (status, body, cache = 'no-store') => ({
  status,
  headers: { ...CORS_HEADERS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': cache },
  body: JSON.stringify(body),
});
const failure = (status, code) => json(status, { error: { code } });

async function tracks(clientId, params, fetcher) {
  const url = new URL(JAMENDO);
  Object.entries({ client_id: clientId, format: 'json', audioformat: 'mp32', imagesize: 200, ...params }).forEach(([k, v]) => url.searchParams.set(k, v));
  const response = await fetcher(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  const body = await response.json();
  // Jamendo reports its errors with HTTP 200 and a status in the body.
  if (!response.ok || body?.headers?.status !== 'success' || !Array.isArray(body.results)) throw new Error('Jamendo failed');
  return body.results.map((t) => Object.fromEntries(FIELDS.map((k) => [k, t[k]])));
}

/** @returns {{ status, headers, body }} */
export async function proxyMusic(query, clientId, fetcher = fetch) {
  const op = query.get('op');
  if (op === 'status') return json(200, { jamendo: Boolean(clientId) }, 'public, max-age=300');
  if (op !== 'search' && op !== 'track') return failure(400, 'BAD_OP');
  if (!clientId) return failure(503, 'NOT_CONFIGURED');
  try {
    if (op === 'track') {
      const id = query.get('id') ?? '';
      if (!/^\d{1,12}$/.test(id)) return failure(400, 'BAD_ID');
      const [track] = await tracks(clientId, { id }, fetcher);
      return json(200, { track: track ?? null });
    }
    const q = (query.get('q') ?? '').replace(/\s+/g, ' ').trim();
    const offset = Number(query.get('offset') ?? 0);
    if (q.length < 2 || q.length > 100) return failure(400, 'BAD_QUERY');
    if (!Number.isInteger(offset) || offset < 0 || offset > 1000) return failure(400, 'BAD_OFFSET');
    const found = await tracks(clientId, { search: q, limit: PAGE, offset }, fetcher);
    // Stream addresses are fetched when a song plays, so they are left out here.
    return json(200, { tracks: found.map((t) => ({ ...t, audio: undefined })), next: found.length === PAGE ? offset + PAGE : null });
  } catch {
    return failure(502, 'UPSTREAM');
  }
}
