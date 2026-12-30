// Vercel serverless function: GET /api/music?op=status|search|track&...
// Jamendo for the Music app, with the server's own client ID; see _musicProxy.js.

import { CORS_HEADERS, proxyMusic } from './_musicProxy.js';

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, CORS_HEADERS).end();
    return;
  }
  if (req.method !== 'GET') {
    res.writeHead(405, { ...CORS_HEADERS, Allow: 'GET, OPTIONS' }).end();
    return;
  }

  const query = new URL(req.url, 'http://localhost').searchParams;
  const result = await proxyMusic(query, process.env.JAMENDO_CLIENT_ID);
  res.writeHead(result.status, result.headers).end(result.body);
}
