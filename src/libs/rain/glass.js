// Raindrops on the glass: a few drops gathering near the edges of the screen, as on a window the
// wallpaper is seen through. Each forms, sits a while (growing a little while it rains), and
// either dries away or, once heavy enough, runs slowly down, wavering, leaving a trail of tiny
// drops that dry behind it. Never more than a handful, never in the middle of the screen, and no
// water physics: a drop is a position, a size and a life.
//
// Kept in typed arrays sized once and stepped in place (nothing allocated per frame). Pure and
// seeded (tested in rain.test.js); the renderer draws each drop from one pre-drawn sprite.

import { seeded } from '../ambience/random.js';

const EMPTY = 0;
const FORMING = 1;
const SITTING = 2;
const RUNNING = 3;
const DRYING = 4;
export const GLASS_STATES = Object.freeze({ EMPTY, FORMING, SITTING, RUNNING, DRYING });

const EDGE = 0.075; // the side bands: this share of the width at each side
const TRAILS_PER_DROP = 6;

export function createGlass(capacity, seed = 5) {
  const rng = seeded(seed);
  const x = new Float32Array(capacity);
  const y = new Float32Array(capacity);
  const r = new Float32Array(capacity); // radius, px
  const a = new Float32Array(capacity); // how visible, 0–1
  const st = new Uint8Array(capacity);
  const t = new Float32Array(capacity); // time in its state, s (EMPTY: time until it forms)
  const dur = new Float32Array(capacity);
  const vy = new Float32Array(capacity);
  const top = new Float32Array(capacity); // a running drop's speed when it's under way
  const wob = new Float32Array(capacity);
  const lastTrail = new Float32Array(capacity);
  for (let i = 0; i < capacity; i += 1) t[i] = rng() * 3; // the first ones form over a few seconds

  const trailCap = Math.max(1, capacity * TRAILS_PER_DROP);
  const tx = new Float32Array(trailCap);
  const ty = new Float32Array(trailCap);
  const tr = new Float32Array(trailCap);
  const ta = new Float32Array(trailCap); // remaining life, s (0: none)
  const tLife = new Float32Array(trailCap);
  let next = 0; // the trail slot used next (the oldest is overwritten when all are in use)

  let vw = 1;
  let vh = 1;
  let scale = 1;

  function place(i) {
    const side = rng();
    if (side < 0.84) {
      // The side bands, top to bottom (not quite to the bottom: the Dock's corners).
      const left = side < 0.42;
      const off = 6 + rng() ** 1.6 * vw * EDGE;
      x[i] = left ? off : vw - off;
      y[i] = vh * (0.05 + rng() * 0.83);
    } else {
      // The top corners, below the menu bar.
      const u = rng();
      x[i] = vw * (u < 0.5 ? 0.06 + u * 0.36 : 0.76 + (u - 0.5) * 0.36);
      y[i] = vh * (0.05 + rng() * 0.08);
    }
    r[i] = (1.5 + rng() ** 2 * 4.2) * scale;
    a[i] = 0;
    wob[i] = rng() * Math.PI * 2;
    vy[i] = 0;
  }

  function trail(i) {
    tx[next] = x[i] + (rng() - 0.5) * r[i] * 0.6;
    ty[next] = y[i] - r[i] * 0.9;
    tr[next] = Math.max(0.6 * scale, r[i] * (0.18 + rng() * 0.2));
    tLife[next] = 3 + rng() * 5;
    ta[next] = tLife[next];
    next = (next + 1) % trailCap;
  }

  const inBand = (i) => x[i] > -r[i] && x[i] < vw + r[i] && y[i] < vh * 0.97;

  return {
    capacity,
    x,
    y,
    r,
    a,
    st,
    trail: { x: tx, y: ty, r: tr, life: ta, total: tLife, capacity: trailCap },
    resize(w, h, s = 1) {
      const sx = w / vw;
      const sy = h / vh;
      for (let i = 0; i < capacity; i += 1) {
        x[i] *= sx;
        y[i] *= sy;
      }
      for (let k = 0; k < trailCap; k += 1) {
        tx[k] *= sx;
        ty[k] *= sy;
      }
      vw = w;
      vh = h;
      scale = s;
    },
    /**
     * Moves on by `dt` seconds. `count`: how many drops may be on the glass; `wet`: how hard it's
     * raining, 0–1 (drops form sooner and grow faster in heavier rain); `slope`: the wind's.
     */
    step(dt, { count = capacity, wet = 0.7, slope = 0 } = {}) {
      if (!(dt > 0)) return;
      const n = Math.min(capacity, Math.max(0, Math.round(count)));
      for (let i = 0; i < capacity; i += 1) {
        t[i] += st[i] === EMPTY ? -dt : dt;
        switch (st[i]) {
          case EMPTY:
            if (i < n && t[i] <= 0 && wet > 0) {
              place(i);
              st[i] = FORMING;
              t[i] = 0;
              dur[i] = 0.9 + rng() * 0.8;
            }
            break;
          case FORMING:
            a[i] = Math.min(1, t[i] / dur[i]);
            if (i >= n) {
              st[i] = DRYING;
              t[i] = (1 - a[i]) * 1.4;
              dur[i] = 1.4;
            } else if (t[i] >= dur[i]) {
              st[i] = SITTING;
              t[i] = 0;
              dur[i] = 6 + rng() * 22;
            }
            break;
          case SITTING:
            r[i] = Math.min(7.5 * scale, r[i] + dt * 0.05 * scale * wet);
            if (i >= n || t[i] >= dur[i]) {
              if (i < n && r[i] > 3.4 * scale && rng() < 0.5) {
                st[i] = RUNNING;
                top[i] = (22 + rng() * 40) * scale;
                lastTrail[i] = y[i];
              } else {
                st[i] = DRYING;
                dur[i] = 1.2 + rng() * 1.2;
              }
              t[i] = 0;
            }
            break;
          case RUNNING:
            vy[i] += (top[i] - vy[i]) * Math.min(1, dt * 1.4);
            y[i] += vy[i] * dt;
            x[i] += (Math.sin(wob[i] + t[i] * 2.1) * 5 + slope * 10) * dt * scale;
            r[i] = Math.max(0, r[i] - dt * 0.14 * scale); // it leaves water behind
            if (y[i] - lastTrail[i] > (10 + rng() * 8) * scale) {
              trail(i);
              lastTrail[i] = y[i];
            }
            if (!inBand(i) || r[i] < 1.3 * scale || i >= n) {
              st[i] = DRYING;
              t[i] = 0;
              dur[i] = 0.9;
            }
            break;
          case DRYING:
            a[i] = Math.max(0, 1 - t[i] / dur[i]);
            if (t[i] >= dur[i]) {
              st[i] = EMPTY;
              a[i] = 0;
              t[i] = 1 + rng() * 6 * (1.2 - Math.min(1, wet));
            }
            break;
          default:
            st[i] = EMPTY;
        }
      }
      for (let k = 0; k < trailCap; k += 1) if (ta[k] > 0) ta[k] = Math.max(0, ta[k] - dt);
    },
    /** No drops on the glass. */
    clear() {
      st.fill(EMPTY);
      a.fill(0);
      ta.fill(0);
      for (let i = 0; i < capacity; i += 1) t[i] = rng() * 3;
    },
    /** How many drops are showing (any state but empty). */
    get showing() {
      let c = 0;
      for (let i = 0; i < capacity; i += 1) if (st[i] !== EMPTY) c += 1;
      return c;
    },
  };
}
