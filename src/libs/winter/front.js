// The front layer: what sits in front of the desktop rather than in the picture.
//
//   snow on the Dock and widgets  a soft drift along each one's top edge, lit like the scene,
//                                 that builds up while it snows. Touch one (the pointer over it)
//                                 and its snow slides off in clumps; it gathers again later.
//                                 A drift is only drawn while its edge is really showing (not
//                                 under a window or a panel), and never where it would hide
//                                 anything: it sits above the edge, overlapping it by a pixel;
//   close flakes                  a few large flakes right in front of the camera, out of focus.
//
// The layer is above the Dock and widgets and below windows, panels and menus.

import { seeded } from '../ambience/random.js';
import { glowAt, snowLight } from './scene.js';

const SELECTOR = '[data-iw="dock"], [data-iw="widget"]';
const MAX_CLUMPS = 160;
const TAU = Math.PI * 2;

export function createLedges() {
  const byEl = new Map(); // element → ledge
  let list = [];
  let seed = 1;
  const clumps = {
    x: new Float32Array(MAX_CLUMPS),
    y: new Float32Array(MAX_CLUMPS),
    vx: new Float32Array(MAX_CLUMPS),
    vy: new Float32Array(MAX_CLUMPS),
    r: new Float32Array(MAX_CLUMPS),
    life: new Float32Array(MAX_CLUMPS),
    alive: 0,
  };

  function measure(el) {
    const glass = el.matches('.glass-host') ? el : el.querySelector('.glass-host') || el;
    const r = glass.getBoundingClientRect();
    if (r.width < 40 || r.height < 20) return null;
    // Really showing: the element is what's at its top edge (not a window, a panel, a menu).
    const probe = (fx) => {
      const hit = document.elementFromPoint(r.left + r.width * fx, r.top + 3);
      return Boolean(hit && (el.contains(hit) || hit.contains(el)));
    };
    const visible = probe(0.3) && probe(0.7);
    const radius = parseFloat(getComputedStyle(glass).borderTopLeftRadius) || 0;
    return { left: r.left, top: r.top, w: r.width, h: r.height, radius, visible };
  }

  return {
    get list() {
      return list;
    },
    clumps,
    /**
     * Finds the Dock and widgets again and where they are. A ledge whose element moved or
     * changed size loses its snow (it was shaken off), once it had stood still for a few
     * readings: the page settling as it loads shakes nothing off. `start` 0–1: how much snow a
     * ledge found for the first time has. Returns true when anything changed.
     */
    refresh(start = 0) {
      const els = [...document.querySelectorAll(SELECTOR)];
      const next = [];
      let moved = false;
      for (const el of els) {
        const m = measure(el);
        if (!m) continue;
        let l = byEl.get(el);
        if (l && (l.top !== m.top || l.left !== m.left || l.w !== m.w || l.visible !== m.visible || l.radius !== m.radius)) moved = true;
        if (!l) {
          const rng = seeded((seed += 7));
          l = { el, amount: start, wait: 0, still: 0, bumps: Array.from({ length: 15 }, () => rng()), dock: el.matches('[data-iw="dock"]') };
          byEl.set(el, l);
        } else if (Math.abs(l.top - m.top) > 2 || Math.abs(l.w - m.w) > 4 || Math.abs(l.left - m.left) > 4) {
          if (l.still >= 3) {
            l.amount = 0;
            l.wait = 3;
          }
          l.still = 0;
        } else l.still += 1;
        Object.assign(l, m);
        next.push(l);
      }
      for (const el of byEl.keys()) if (!els.includes(el)) byEl.delete(el);
      const changed = moved || next.length !== list.length || next.some((l, i) => l !== list[i]);
      list = next;
      return changed;
    },
    /** Snow gathers (`rate` of full per second), up to `cap` 0–1. Returns true when any drift grew. */
    grow(dt, rate, cap) {
      let grew = false;
      for (const l of list) {
        if (l.wait > 0) {
          l.wait -= dt;
          continue;
        }
        if (l.amount < cap) {
          l.amount = Math.min(cap, l.amount + rate * dt);
          grew = true;
        } else if (l.amount > cap) l.amount = cap;
      }
      return grew;
    },
    /**
     * The pointer at (x, y) moving at `vx`: a ledge it touches loses its snow, in clumps.
     * Returns true when any snow fell.
     */
    touch(x, y, vx, scale) {
      let fell = false;
      for (const l of list) {
        if (!l.visible || l.amount < 0.06) continue;
        if (x < l.left - 4 || x > l.left + l.w + 4 || y < l.top - 16 * scale || y > l.top + l.h) continue;
        const H = (l.dock ? 12 : 9) * scale * l.amount;
        const inset = Math.max(6, l.radius * 0.55);
        const n = Math.min(40, Math.round(((l.w - inset * 2) / (7 * scale)) * (0.4 + l.amount)));
        for (let k = 0; k < n; k += 1) {
          let i = -1;
          for (let j = 0; j < MAX_CLUMPS; j += 1) {
            if (clumps.life[j] <= 0) {
              i = j;
              break;
            }
          }
          if (i < 0) break;
          clumps.x[i] = l.left + inset + Math.random() * (l.w - inset * 2);
          clumps.y[i] = l.top - Math.random() * H;
          clumps.vx[i] = (Math.random() - 0.5) * 70 * scale + vx * 0.15;
          clumps.vy[i] = -Math.random() * 60 * scale;
          clumps.r[i] = (0.9 + Math.random() * 1.9) * scale;
          clumps.life[i] = 0.9 + Math.random() * 0.8;
          clumps.alive += 1;
        }
        l.amount = 0;
        l.wait = 4;
        fell = true;
      }
      return fell;
    },
    /** Falling clumps. Returns true while any are falling. */
    step(dt, vh, scale) {
      if (!clumps.alive) return false;
      let alive = 0;
      const G = 1400 * scale;
      for (let i = 0; i < MAX_CLUMPS; i += 1) {
        if (clumps.life[i] <= 0) continue;
        clumps.vy[i] += G * dt;
        clumps.vx[i] *= 1 - Math.min(1, dt * 1.5);
        clumps.x[i] += clumps.vx[i] * dt;
        clumps.y[i] += clumps.vy[i] * dt;
        clumps.life[i] -= dt;
        if (clumps.y[i] > vh + 10) clumps.life[i] = 0;
        if (clumps.life[i] > 0) alive += 1;
      }
      clumps.alive = alive;
      return alive > 0;
    },
    clear() {
      for (const l of list) l.amount = 0;
    },
  };
}

// ── Drawing ────────────────────────────────────────────────────────────────────────────────

const css = (rgb, a = 1) => `rgba(${Math.round(rgb[0] * 255)},${Math.round(rgb[1] * 255)},${Math.round(rgb[2] * 255)},${a})`;

// A flake right in front of the lens: a soft glow in the scene's light, never a hard disc.
let bokeh = null;
let bokehKey = '';
function bokehSprite(rgb) {
  const key = rgb.map((v) => v.toFixed(2)).join();
  if (bokeh && key === bokehKey) return bokeh;
  bokehKey = key;
  bokeh ??= document.createElement('canvas');
  bokeh.width = 64;
  bokeh.height = 64;
  const g = bokeh.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, css(rgb, 0.62));
  grad.addColorStop(0.35, css(rgb, 0.5));
  grad.addColorStop(0.7, css(rgb, 0.2));
  grad.addColorStop(1, css(rgb, 0));
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return bokeh;
}

export function releaseFrontSprites() {
  bokeh = null;
  bokehKey = '';
}
const sky = [0, 0, 0];

function drawLedge(g, l, light, scale) {
  const H = (l.dock ? 12 : 9) * scale * l.amount;
  if (H < 0.35 || !l.visible) return;
  const inset = Math.max(6, l.radius * 0.55);
  const x0 = l.left + inset;
  const x1 = l.left + l.w - inset;
  if (x1 - x0 < 16) return;
  const base = l.top + 1.2;
  const S = Math.max(8, Math.round((x1 - x0) / 14));
  const height = (u) => {
    const b = l.bumps;
    const k = u * (b.length - 1);
    const i = Math.min(b.length - 2, Math.floor(k));
    const n = b[i] + (b[i + 1] - b[i]) * (k - i);
    return H * Math.sin(Math.PI * u) ** 0.32 * (0.66 + 0.34 * n);
  };
  const path = new Path2D();
  path.moveTo(x0 - 3, base);
  let px = x0;
  let py = base - height(0);
  path.lineTo(px, py);
  for (let k = 1; k <= S; k += 1) {
    const u = k / S;
    const x = x0 + (x1 - x0) * u;
    const y = base - height(u);
    path.quadraticCurveTo(px, py, (px + x) / 2, (py + y) / 2);
    px = x;
    py = y;
  }
  path.lineTo(x1, py);
  path.lineTo(x1 + 3, base);
  path.closePath();
  // Its light: the scene's own (the Dock is in front of the picture, not in it), warmed or
  // cooled a little by the picture just above it.
  const local = light.glow ? snowLight(glowAt(light.glow, (x0 + x1) / 2, l.top - 40, light.vw, light.vh, sky), light.tint, light.level) : light.snow;
  const lit = light.snow.map((c, k) => Math.min(1, c * 0.8 + local[k] * 0.2 + 0.06));
  // A soft shadow on the glass just under it.
  const sh = g.createLinearGradient(0, base - 1, 0, base + 5 * scale);
  sh.addColorStop(0, `rgba(0,0,0,${(0.16 * Math.min(1, l.amount * 1.5)).toFixed(3)})`);
  sh.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = sh;
  g.fillRect(x0, base - 1, x1 - x0, 5 * scale + 1);
  // The drift: brightest on top.
  const grad = g.createLinearGradient(0, base - H, 0, base);
  grad.addColorStop(0, css(lit.map((c) => Math.min(1, c * 1.06 + 0.03)), 0.98));
  grad.addColorStop(1, css(lit.map((c) => c * 0.84), 0.96));
  g.fillStyle = grad;
  g.fill(path);
  g.save();
  g.clip(path);
  g.strokeStyle = 'rgba(255,255,255,0.5)';
  g.lineWidth = 0.9;
  g.translate(0, 0.6);
  g.stroke(path);
  g.restore();
}

/**
 * Draws the front layer (`g` scaled to CSS px by the caller). `light`: { glow, tint, level,
 * snow and flake ([r, g, b]: the scene's snow and flake colours), vw, vh };
 * `fg`: [x, y, size, alpha] × fgCount; `show`: the drifts on the Dock and widgets.
 */
export function drawFront(g, ledges, { vw, vh, scale, light, fg, fgCount, show }) {
  g.clearRect(0, 0, vw, vh);
  if (show) for (const l of ledges.list) drawLedge(g, l, light, scale);
  // Clumps falling from them.
  const c = ledges.clumps;
  if (c.alive) {
    g.fillStyle = css(light.snow);
    for (let i = 0; i < c.x.length; i += 1) {
      if (c.life[i] <= 0) continue;
      g.globalAlpha = Math.min(1, c.life[i] * 2.5);
      g.beginPath();
      g.arc(c.x[i], c.y[i], c.r[i], 0, TAU);
      g.fill();
    }
    g.globalAlpha = 1;
  }
  // Close flakes, out of focus.
  if (fgCount) {
    const img = bokehSprite(light.flake);
    for (let i = 0; i < fgCount; i += 1) {
      const o = i * 4;
      const s = fg[o + 2];
      g.globalAlpha = fg[o + 3];
      g.drawImage(img, fg[o] - s, fg[o + 1] - s, s * 2, s * 2);
    }
  }
  g.globalAlpha = 1;
}
