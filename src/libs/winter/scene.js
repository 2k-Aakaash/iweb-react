// What the wallpaper tells the snow.
//
// The wallpaper is a photograph, so the snow has to take everything from the picture itself:
//
//   where snow settles   the upward-facing edges of everything in it (a hat's brim, a horse's
//                        back, a hill's crest, branches, roofs, the tips of the grass): dark
//                        shapes with open, brighter sky above them. Stored as a signed distance
//                        field (how far below, or above, the nearest such edge each point is),
//                        so the renderer can draw snow of any thickness on them, smooth at any
//                        size, and let it build up over time;
//   how it's lit         a small blurred copy of the wallpaper: a flake in front of the sun
//                        glows, one against a dark hill is a faint grey; snow on a silhouette
//                        takes the colour of the sky above it;
//   the ground           for snowballs to roll on (terrain.js).
//
// Everything is computed once per wallpaper (and screen shape) on a reduced copy, cropped the
// way the page shows it (background-size: cover, centred).

import { detectGround, sceneLight } from './terrain.js';

/** How far below an edge (texels) the field records; and above it (for the snow's crown). */
export const DOWN = 24;
export const UP = 8;
/** The lighting copy's width (texels). */
export const GLOW_W = 64;

const LUMA = [0.2126, 0.7152, 0.0722];
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The cover field's size for a `vw` × `vh` screen: about one texel per 2.4 CSS px. */
export function coverSize(vw, vh) {
  const w = Math.round(Math.min(800, Math.max(320, vw / 2.4)));
  return { w, h: Math.max(80, Math.round((w * vh) / vw)) };
}

/** Edges shorter than this (texels, about 2.4 CSS px each) hold no snow. */
export const MIN_RUN = 7;
/** Over how many texels a cap rounds off at each end. */
const END = 5;

/**
 * Snow lies along whole edges, not on every flicker of contrast: follows each edge from left
 * to right (it may step a row up or down), drops the short ones (a few white dashes on a
 * wallpaper read as a rendering fault, not snow) and rounds off the ends of the rest, the way
 * a cap of snow thins out over the end of a branch rather than stopping square. In place.
 */
function shapeRuns(even, w, h) {
  const seen = new Uint8Array(w * h);
  const run = [];
  for (let x = 0; x < w; x += 1) {
    for (let y = 0; y < h; y += 1) {
      const start = y * w + x;
      if (!(even[start] > 0) || seen[start]) continue;
      run.length = 0;
      // A branch off an edge already followed: joined at its start, so neither cut short nor
      // rounded off there.
      let joined = false;
      for (let dy = -1; dy <= 1 && x > 0; dy += 1) {
        const ny = y + dy;
        if (ny >= 0 && ny < h && seen[ny * w + x - 1]) joined = true;
      }
      let cx = x;
      let cy = y;
      for (;;) {
        const i = cy * w + cx;
        seen[i] = 1;
        run.push(i);
        if (cx + 1 >= w) break;
        let next = -1;
        for (const dy of [0, -1, 1]) {
          const ny = cy + dy;
          if (ny < 0 || ny >= h) continue;
          const j = ny * w + cx + 1;
          if (even[j] > 0 && !seen[j]) {
            next = ny;
            break;
          }
        }
        if (next < 0) break;
        cx += 1;
        cy = next;
      }
      const len = run.length;
      const drop = len < (joined ? 3 : MIN_RUN);
      for (let k = 0; k < len; k += 1) {
        if (drop) {
          even[run[k]] = 0;
          continue;
        }
        // An elliptical end: thin at the very tip, full within END texels.
        const fromEnd = joined ? len - 1 - k : Math.min(k, len - 1 - k);
        const u = Math.min(1, (fromEnd + 0.5) / END);
        even[run[k]] *= Math.sqrt(1 - (1 - u) * (1 - u));
      }
    }
  }
}

/**
 * Where snow can settle in a luminance image (`w` × `h`, row-major, 0–1).
 * Returns RGBA bytes per texel:
 *   R  signed distance (texels) from the nearest upward-facing edge, measured down the column:
 *      negative above it (in open sky, up to UP), positive below it (inside the same dark shape,
 *      up to DOWN), as (d + UP) / (UP + DOWN) × 254; 255 where there is no edge
 *   G  that edge's strength (0–255): contrast, and how level it is (snow slides off steep ones)
 *   B, A  unused (0, 255)
 * Edges are placed between texels (to a fraction of one), so as the GPU blends neighbouring
 * texels a sloping edge gives a smooth slope of snow, not steps.
 */
export function coverField(lum, w, h) {
  const n = w * h;
  // A little horizontal smoothing: JPEG noise isn't an edge.
  const L = new Float32Array(n);
  for (let y = 0; y < h; y += 1) {
    const row = y * w;
    for (let x = 0; x < w; x += 1) {
      const l = lum[row + Math.max(0, x - 1)];
      const r = lum[row + Math.min(w - 1, x + 1)];
      L[row + x] = (l + lum[row + x] * 2 + r) / 4;
    }
  }
  // Upward-facing edges, between rows y − 1 and y: brighter above, darker below, the lower
  // side dark in itself.
  const resp = new Float32Array(n);
  const strength = new Float32Array(n);
  const mid = new Float32Array(n);
  for (let y = 3; y < h - 3; y += 1) {
    for (let x = 2; x < w - 2; x += 1) {
      const i = y * w + x;
      const above = (L[i - w] + L[i - 2 * w] + L[i - 3 * w]) / 3;
      const below = (L[i] + L[i + w] + L[i + 2 * w]) / 3;
      const e = above - below;
      if (e < 0.05 || below > 0.62 || below > above * 0.8) continue;
      const gx = Math.abs(L[i + 2] + L[i + w + 2] - L[i - 2] - L[i + w - 2]) / 2;
      const level = e / 3 / (e / 3 + gx / 4 + 1e-4);
      const s = smooth(0.05, 0.2, e) * smooth(0.42, 0.82, level);
      if (s <= 0.02) continue;
      resp[i] = e;
      strength[i] = s;
      mid[i] = (above + below) / 2;
    }
  }
  // One row per edge (the strongest), not a band; where it really is, to a fraction of a row.
  const edge = new Float32Array(n);
  const at = new Float32Array(n);
  for (let i = w; i < n - w; i += 1) {
    const r1 = resp[i];
    if (!(r1 > 0 && r1 >= resp[i - w] && r1 > resp[i + w])) continue;
    edge[i] = strength[i];
    const r0 = resp[i - w];
    const r2 = resp[i + w];
    const den = r0 - 2 * r1 + r2;
    at[i] = den < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (r0 - r2)) / den)) : 0;
  }
  // Close one-texel gaps along an edge (a sloping edge's steps), so its snow doesn't break.
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const i = y * w + x;
      if (edge[i] || edge[i - w] || edge[i + w]) continue;
      const left = Math.max(edge[i - 1], edge[i - 1 - w], edge[i - 1 + w]);
      const right = Math.max(edge[i + 1], edge[i + 1 - w], edge[i + 1 + w]);
      if (left > 0 && right > 0 && edge[i - 1] + edge[i + 1] > 0) {
        edge[i] = (left + right) / 2;
        mid[i] = (mid[i - 1] || mid[i + 1] || mid[i - 1 - w] || mid[i - 1 + w]);
      }
    }
  }
  // Along each edge its strength evens out (no speckled snow).
  const even = new Float32Array(n);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = y * w + x;
      if (!edge[i]) continue;
      let sum = 0;
      let k = 0;
      for (let dx = -2; dx <= 2; dx += 1) {
        const xx = x + dx;
        if (xx < 0 || xx >= w) continue;
        // The neighbour's edge may be a row up or down.
        const v = Math.max(edge[i + dx], y > 0 ? edge[i + dx - w] : 0, y < h - 1 ? edge[i + dx + w] : 0);
        sum += v;
        k += 1;
      }
      even[i] = Math.max(edge[i] * 0.6, sum / k);
    }
  }
  shapeRuns(even, w, h);

  const out = new Uint8Array(n * 4);
  const below = new Float32Array(h);
  const belowS = new Float32Array(h);
  const span = UP + DOWN;
  for (let x = 0; x < w; x += 1) {
    // Down from each edge, while still inside the dark shape (snow never hangs below a branch).
    let ey = NaN;
    let es = 0;
    let em = 0;
    for (let y = 0; y < h; y += 1) {
      const i = y * w + x;
      if (even[i] > 0) {
        ey = y + at[i];
        es = even[i];
        em = mid[i];
      } else if (ey === ey && L[i] > em + 0.03) ey = NaN;
      const d = y + 0.5 - ey;
      below[y] = d === d && d <= DOWN ? d : Infinity;
      belowS[y] = es;
    }
    // Up from each edge into the open sky: room for the snow's rounded crown. Each texel takes
    // the nearer of the two.
    let ny = NaN;
    let ns = 0;
    for (let y = h - 1; y >= 0; y -= 1) {
      const i = y * w + x;
      if (even[i] > 0) {
        ny = y + at[i];
        ns = even[i];
      }
      const up = ny - (y + 0.5);
      let d = below[y];
      let s = belowS[y];
      if (up === up && up > 0 && up <= UP && !(d <= up)) {
        d = -up;
        s = ns;
      }
      const o = i * 4;
      if (d === Infinity) {
        out[o] = 255;
        out[o + 1] = 0;
      } else {
        out[o] = Math.round(((d + UP) / span) * 254);
        out[o + 1] = Math.round(s * 255);
      }
      out[o + 3] = 255;
    }
  }
  return out;
}

/**
 * The scene's light: { level (0.55–1, how lit), tint ([r, g, b] 0–1: the colour of its light,
 * kept near white), sun ({ x, y, strength } as fractions of the screen, or null) } from RGBA
 * bytes.
 */
export function sceneLighting(data, w, h) {
  const n = w * h;
  let r = 0;
  let g = 0;
  let b = 0;
  let sum = 0;
  const lum = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    const R = data[i * 4] / 255;
    const G = data[i * 4 + 1] / 255;
    const B = data[i * 4 + 2] / 255;
    r += R;
    g += G;
    b += B;
    lum[i] = R * LUMA[0] + G * LUMA[1] + B * LUMA[2];
    sum += lum[i];
  }
  const mean = sum / n;
  const top = Math.max(r, g, b) || 1;
  const tint = [r / top, g / top, b / top].map((c) => 0.45 + 0.55 * c);
  // The sun (or the brightest light): the brightest few percent, when they are bright and
  // gathered in one place.
  const sorted = Float32Array.from(lum).sort();
  const cut = sorted[Math.floor(n * 0.97)];
  let sx = 0;
  let sy = 0;
  let sw = 0;
  let spread = 0;
  if (cut > 0.62) {
    for (let i = 0; i < n; i += 1) {
      if (lum[i] < cut) continue;
      const wgt = lum[i] - cut + 0.01;
      sx += (i % w) * wgt;
      sy += Math.floor(i / w) * wgt;
      sw += wgt;
    }
    sx /= sw;
    sy /= sw;
    for (let i = 0; i < n; i += 1) {
      if (lum[i] < cut) continue;
      spread += Math.hypot((i % w) - sx, Math.floor(i / w) - sy);
    }
    spread /= Math.max(1, sorted.length - Math.floor(n * 0.97));
  }
  const sun = cut > 0.62 && spread < w * 0.22
    ? { x: sx / w, y: sy / h, strength: Math.min(1, (cut - 0.62) / 0.3 + 0.3) }
    : null;
  return { level: sceneLight(mean), tint, sun, mean };
}

function drawCover(ctx, img, w, h) {
  const s = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const dw = img.naturalWidth * s;
  const dh = img.naturalHeight * s;
  ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
}

/**
 * Reads the wallpaper at `url` as a `vw` × `vh` screen shows it. Never throws: an image that
 * can't be read gives { ground: null, cover: null, glow: null, light: neutral }.
 * Returns { ground, cover: { w, h, data }, glow: { w, h, data }, light }.
 */
export async function analyzeScene(url, vw, vh) {
  const neutral = { level: 0.8, tint: [0.92, 0.95, 1], sun: null, mean: 0.4 };
  const none = { ground: null, cover: null, glow: null, light: neutral };
  if (!url || typeof document === 'undefined') return none;
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';

    // The cover field.
    const cs = coverSize(vw, vh);
    canvas.width = cs.w;
    canvas.height = cs.h;
    drawCover(ctx, img, cs.w, cs.h);
    const px = ctx.getImageData(0, 0, cs.w, cs.h).data;
    const lum = new Float32Array(cs.w * cs.h);
    for (let i = 0; i < lum.length; i += 1) lum[i] = (px[i * 4] * LUMA[0] + px[i * 4 + 1] * LUMA[1] + px[i * 4 + 2] * LUMA[2]) / 255;
    const cover = { w: cs.w, h: cs.h, data: coverField(lum, cs.w, cs.h) };

    // The ground line, on a smaller copy (its own scale: terrain.js).
    const gw = 160;
    const gh = Math.max(40, Math.round((gw * vh) / vw));
    canvas.width = gw;
    canvas.height = gh;
    drawCover(ctx, img, gw, gh);
    const gpx = ctx.getImageData(0, 0, gw, gh).data;
    const glum = new Float32Array(gw * gh);
    for (let i = 0; i < glum.length; i += 1) glum[i] = (gpx[i * 4] * LUMA[0] + gpx[i * 4 + 1] * LUMA[1] + gpx[i * 4 + 2] * LUMA[2]) / 255;
    const ground = detectGround(glum, gw, gh);

    // The light: a small, soft copy.
    const lw = GLOW_W;
    const lh = Math.max(16, Math.round((lw * vh) / vw));
    canvas.width = lw;
    canvas.height = lh;
    ctx.filter = 'blur(1.5px)';
    drawCover(ctx, img, lw, lh);
    ctx.filter = 'none';
    const glowData = new Uint8Array(ctx.getImageData(0, 0, lw, lh).data);
    const light = sceneLighting(glowData, lw, lh);

    canvas.width = 0;
    canvas.height = 0;
    return { ground, cover, glow: { w: lw, h: lh, data: glowData }, light };
  } catch {
    return none;
  }
}

/** The scene's colour at (x, y) CSS px from the lighting copy ([r, g, b] 0–1), or null. */
export function glowAt(glow, x, y, vw, vh, out = [0, 0, 0]) {
  if (!glow) return null;
  const gx = Math.min(glow.w - 1, Math.max(0, Math.round((x / vw) * (glow.w - 1))));
  const gy = Math.min(glow.h - 1, Math.max(0, Math.round((y / vh) * (glow.h - 1))));
  const i = (gy * glow.w + gx) * 4;
  out[0] = glow.data[i] / 255;
  out[1] = glow.data[i + 1] / 255;
  out[2] = glow.data[i + 2] / 255;
  return out;
}

/**
 * The colour of snow lying where the light comes from `sky` ([r, g, b] 0–1, the scene just
 * above it): white, taking the sky's colour, as bright as the sky (or a little brighter), never
 * black. The renderer's shader does the same.
 */
export function snowLight(sky, tint, level) {
  const l = sky[0] * LUMA[0] + sky[1] * LUMA[1] + sky[2] * LUMA[2];
  return sky.map((c, k) => {
    const v = ((l * 0.45 + c * 0.55) * 1.08 + 0.06) * 0.75 + tint[k] * level * 0.25;
    return Math.min(1, Math.max([0.16, 0.18, 0.22][k], v));
  });
}

/**
 * The light on things standing in front of the picture (a snowman): `key` on its lit side,
 * `fill` on its shadowed side. Snow is the brightest thing in a scene, so it stays white and
 * takes only the hue of its light: the brightest part of the sky for `key` (a sunset's glow),
 * the sky as a whole for `fill`, cooler. Dimmer in a dark scene; with the sun in the picture
 * (backlit) a little dimmer still, as the sun gives it a rim instead. [r, g, b] 0–1 each.
 */
export function frontLight(glow, tint, level, sun = null) {
  const sky = skyLight(glow, tint, level);
  const hue = (c) => {
    const m = Math.max(c[0], c[1], c[2], 1e-3);
    return c.map((v) => v / m);
  };
  const bright = (0.45 + 0.55 * level) * (sun ? 0.93 : 1);
  const key = hue(sky.key).map((v) => Math.min(1, (0.74 + 0.26 * v) * bright));
  const fill = hue(sky.fill).map((v, k) => Math.min(1, (0.6 + 0.18 * v) * bright + [0, 0.02, 0.06][k]));
  return { key, fill };
}

function skyLight(glow, tint, level) {
  if (!glow) {
    const key = tint.map((c) => Math.min(1, c * (0.62 + 0.36 * level) + 0.04));
    return { key, fill: key.map((c, k) => c * 0.8 + [0.02, 0.04, 0.08][k]) };
  }
  const rows = Math.max(1, Math.round(glow.h * 0.7));
  const n = rows * glow.w;
  const lum = new Float32Array(n);
  const mean = [0, 0, 0];
  for (let i = 0; i < n; i += 1) {
    const o = i * 4;
    lum[i] = (glow.data[o] * LUMA[0] + glow.data[o + 1] * LUMA[1] + glow.data[o + 2] * LUMA[2]) / 255;
    for (let k = 0; k < 3; k += 1) mean[k] += glow.data[o + k] / 255 / n;
  }
  const cut = Float32Array.from(lum).sort()[Math.floor(n * 0.8)];
  const bright = [0, 0, 0];
  let m = 0;
  for (let i = 0; i < n; i += 1) {
    if (lum[i] < cut) continue;
    for (let k = 0; k < 3; k += 1) bright[k] += glow.data[i * 4 + k] / 255;
    m += 1;
  }
  const key = snowLight(bright.map((c) => c / Math.max(1, m)), tint, level).map((c) => Math.min(1, c * 1.1 + 0.06));
  const fill = snowLight(mean, tint, level).map((c, k) => Math.min(1, c * 0.84 + [0.01, 0.03, 0.07][k]));
  return { key, fill };
}
