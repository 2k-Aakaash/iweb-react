// Vercel serverless function: GET /api/themes?file=<name>&v=<asset id>
// The Theme Store's downloads for the website; see _themesProxy.js.

import { CORS_HEADERS, proxyThemes, sendThemes } from './_themesProxy.js';

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, CORS_HEADERS).end();
    return;
  }
  if (req.method !== 'GET') {
    res.writeHead(405, { ...CORS_HEADERS, Allow: 'GET, OPTIONS' }).end();
    return;
  }

  await sendThemes(await proxyThemes(new URL(req.url, 'http://localhost').searchParams), res);
}
