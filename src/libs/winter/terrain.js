// The ground snowballs roll along (and where the snow on the ground lies).
//
// The wallpaper is a photograph, not a 3D scene, so the ground is a curve across the screen:
// taken from the wallpaper when it has a clear one (a hill's silhouette against the sky; read
// by scene.js on a small copy cropped the way the page shows it), otherwise a drift along the
// bottom of the screen. Coordinates are fractions of the screen.

export const COLS = 128;

function median(values) {
  const s = [...values].sort((a, b) => a - b);
  return s[s.length >> 1];
}

/**
 * The ground line in a luminance image (row-major, `w` × `h`, values 0–1): for each of COLS
 * columns the ground's height as a fraction of the screen (0 top, 1 bottom), or null when the
 * image has no clear ground line (no strong, consistent sky-to-ground edge in its lower half).
 */
export function detectGround(lum, w, h) {
  const top = Math.floor(h * 0.42);
  const bottom = Math.floor(h * 0.97);
  const ys = new Float32Array(w).fill(NaN);
  let found = 0;
  const at = (x, y) => lum[y * w + Math.min(w - 1, Math.max(0, x))];
  const band = (x, y) => (at(x - 1, y) + at(x, y) * 2 + at(x + 1, y)) / 4;
  for (let x = 0; x < w; x += 1) {
    let best = 0;
    let bestY = -1;
    for (let y = top + 3; y < bottom - 3; y += 1) {
      const above = (band(x, y - 3) + band(x, y - 2) + band(x, y - 1)) / 3;
      const below = (band(x, y) + band(x, y + 1) + band(x, y + 2)) / 3;
      const diff = above - below; // brighter sky above, darker ground below
      if (diff > best) {
        best = diff;
        bestY = y;
      }
    }
    if (best >= 0.07) {
      ys[x] = bestY / h;
      found += 1;
    }
  }
  if (found / w < 0.6) return null;
  // Gaps from neighbours, then a median (drops stray edges) and two smoothing passes.
  for (let x = 0; x < w; x += 1) {
    if (!Number.isNaN(ys[x])) continue;
    let l = x - 1;
    while (l >= 0 && Number.isNaN(ys[l])) l -= 1;
    let r = x + 1;
    while (r < w && Number.isNaN(ys[r])) r += 1;
    ys[x] = l < 0 ? ys[r] : r >= w ? ys[l] : ys[l] + ((ys[r] - ys[l]) * (x - l)) / (r - l);
  }
  let line = Float32Array.from(ys, (_, x) => median(ys.slice(Math.max(0, x - 4), x + 5)));
  // Something standing on the ground (a person, a post) isn't ground: narrow rises are taken
  // off (an opening: the lowest point over a window, then the highest of those), so snowballs
  // roll along the ground and not over a figure's head. Hills and mesas are wider than that.
  const win = Math.max(2, Math.round(w * 0.06));
  const low = Float32Array.from(line, (_, x) => Math.max(...line.slice(Math.max(0, x - win), x + win + 1)));
  line = Float32Array.from(low, (_, x) => Math.min(...low.slice(Math.max(0, x - win), x + win + 1)));
  for (let pass = 0; pass < 2; pass += 1) {
    line = Float32Array.from(line, (_, x) => {
      const s = line.slice(Math.max(0, x - 3), x + 4);
      return s.reduce((a, b) => a + b, 0) / s.length;
    });
  }
  // A real ground line is mostly smooth: a jagged one is texture (a city, a forest floor).
  let rough = 0;
  for (let x = 1; x < w; x += 1) rough += Math.abs(line[x] - line[x - 1]);
  if (rough / (w - 1) > 0.02) return null;
  const out = new Float32Array(COLS);
  for (let i = 0; i < COLS; i += 1) {
    const fx = (i / (COLS - 1)) * (w - 1);
    const x0 = Math.floor(fx);
    const x1 = Math.min(w - 1, x0 + 1);
    out[i] = Math.min(0.95, Math.max(0.5, line[x0] + (line[x1] - line[x0]) * (fx - x0)));
  }
  return out;
}

/** How lit a scene is (0.55–1) from its mean luminance (0–1). */
export const sceneLight = (mean) => Math.min(1, Math.max(0.55, 0.42 + mean * 1.25));

// The wallpaper's ground is where snowballs roll only when it's the near ground, low on the
// screen (a meadow, a hill's crest in front). A horizon or a ridge higher up is far away: a
// snowman there would stand among the mountains, at the wrong size, across the clock. Then
// snowballs roll in the foreground, on a drift along the bottom of the screen, and the far
// ground just gets its snow (scene.js).
const NEAR_TOP = 0.66; // never higher than this (fraction of the screen's height)
const NEAR_MOST = 0.7; // and three quarters of it below this

/** Whether a detected ground line (fractions of the height per column) is the near ground. */
export function isNearGround(ground) {
  if (!ground || ground.length !== COLS) return false;
  const sorted = Float32Array.from(ground).sort();
  return sorted[Math.floor(COLS * 0.25)] >= NEAR_MOST;
}

/**
 * The ground for a `vw` × `vh` screen: `mode` 'auto' (the wallpaper's own ground when it has
 * a near one) or 'bottom' (snow gathering along the bottom of the screen, as on a window's ledge: also
 * where 'auto' goes when the wallpaper has no clear ground).
 * Returns { cols (CSS px y per column), y(x), slope(x), top, fromWallpaper }.
 */
export function buildTerrain({ mode = 'auto', ground = null, vw, vh }) {
  const cols = new Float32Array(COLS);
  const fromWallpaper = mode === 'auto' && isNearGround(ground);
  for (let i = 0; i < COLS; i += 1) {
    const u = i / (COLS - 1);
    if (fromWallpaper) cols[i] = Math.min(vh * 0.96, Math.max(vh * NEAR_TOP, ground[i] * vh));
    else {
      // A drift, a little uneven: higher toward the corners, where snow banks up.
      const wave = 0.5 * Math.sin(Math.PI * 2 * u * 1.3 + 0.7) + 0.3 * Math.sin(Math.PI * 2 * u * 3.1 + 2.1);
      const corners = (Math.abs(u - 0.5) * 2) ** 3;
      cols[i] = vh * (0.985 - 0.006 * wave - 0.012 * corners);
    }
  }
  const step = vw / (COLS - 1);
  const y = (x) => {
    const f = Math.min(COLS - 1, Math.max(0, x / step));
    const i = Math.min(COLS - 2, Math.floor(f));
    return cols[i] + (cols[i + 1] - cols[i]) * (f - i);
  };
  const slope = (x) => (y(x + step) - y(x - step)) / (2 * step);
  return { cols, y, slope, top: Math.min(...cols), fromWallpaper: Boolean(fromWallpaper) };
}
