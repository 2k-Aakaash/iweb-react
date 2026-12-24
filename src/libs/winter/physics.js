// The snow's physics: a small 2D world of circles, stepped at a fixed 1/120 s.
//
//   snowballs    roll along the ground (gravity, the ground's slope, rolling resistance that
//                grows in deep snow, angular motion), gather snow as they roll (growing, and
//                leaving a track in the snowpack), break apart when they hit the screen's side
//                hard or land hard (a knock chips some off), collide with each other (impulses, so
//                momentum carries), and stack: a smaller ball coming to rest on a larger one
//                is eased onto its centre and held there (a stable snowman, wobbling a little
//                when nudged). A dragged ball is pulled by a spring, so heavy balls lag and sag.
//   projectiles  thrown snowballs: gravity and a little wind; they splat on the ground or a
//                ball (knocking off a snowman's hat, or a ball, if hard enough)
//   pieces       accessories knocked off a snowman, tumbling to the ground and fading
//   debris       a fixed pool of tiny snow particles (trails, splats, puffs)
//
// Distances are CSS px; `scale` is 1 on a 1440 × 900 screen. Nothing is allocated per step
// except when something is created (a ball, a throw, a piece).

export const STEP = 1 / 120;
const MAX_STEPS = 8; // per frame: after a long gap, the world doesn't try to catch up
export const MAX_BALLS = 8;
const MAX_PROJECTILES = 6;
const DEBRIS = 260;
const MAX_PIECES = 8;

// Snowman sizes (radius, scale units): base 44–60, middle 30–42, head 20–29. A snowball stops
// growing at R_MAX: a snowman stays a snowman on the desktop, not a wall in front of it.
export const SIZES = { base: [44, 60], middle: [30, 42], head: [20, 29] };
const R_NEW = 10;
const R_MAX = 62;
const GROW = 0.1; // radius gained per px rolled, in full snow
const BREAK_SPEED = 900; // px/s into the screen's side: it breaks apart
const CHIP_SPEED = 380; // …and above this, some snow chips off
const LAND_BREAK = 1250; // px/s landing on the ground: dropped from high up, it breaks
const SINK = 0.55; // how far a ball sits into the lying snow (of its depth)

export function createWorld() {
  let vw = 1440;
  let vh = 900;
  let s = 1;
  let terrain = null;
  let pack = null;
  let maxDepth = 24;
  const opts = { rolling: true, snowman: true, throwing: true };
  let G = 1900;
  let nextId = 1;
  const balls = [];
  const projectiles = [];
  const pieces = [];
  const d = {
    x: new Float32Array(DEBRIS), y: new Float32Array(DEBRIS), vx: new Float32Array(DEBRIS), vy: new Float32Array(DEBRIS),
    life: new Float32Array(DEBRIS), max: new Float32Array(DEBRIS), size: new Float32Array(DEBRIS),
  };
  let debrisNext = 0;
  let debrisAlive = 0;
  let wind = 0;
  let acc = 0;
  let dress = { eyes: false, nose: false, mouth: false, arms: false, scarf: false, hat: false };
  let scarfKick = 0;
  let events = [];
  let grabbed = null;
  const grabTarget = { x: 0, y: 0 };
  let carry = null; // a lift (liftOnto): { b, t (target ball), time, x0, y0 }

  // The carried ball's path: up (0.5 s), across (0.6 s), down onto the target (0.5 s), let go.
  function stepCarry(dt) {
    const c = carry;
    if (c.b !== grabbed || !balls.includes(c.t)) {
      carry = null;
      return;
    }
    c.time += dt;
    const over = c.t.y - c.t.r - c.b.r * 2.2 - 30 * s;
    const top = c.t.y - (c.t.r + c.b.r) * 0.9;
    const ease = (u) => u * u * (3 - 2 * u);
    if (c.time < 0.5) {
      const u = ease(c.time / 0.5);
      grabTarget.x = c.x0;
      grabTarget.y = c.y0 + (over - c.y0) * u;
    } else if (c.time < 1.1) {
      const u = ease((c.time - 0.5) / 0.6);
      grabTarget.x = c.x0 + (c.t.x - c.x0) * u;
      grabTarget.y = over;
    } else if (c.time < 1.6) {
      const u = ease((c.time - 1.1) / 0.5);
      grabTarget.x = c.t.x;
      grabTarget.y = over + (top - over) * u;
    } else {
      carry = null;
      world.release();
    }
  }

  const surface = (x) => terrain.y(x) - (pack ? pack.at(x, vw) * maxDepth * SINK : 0);

  function makeBall(x, r) {
    const b = { id: nextId, x, y: surface(x) - r, px: x, py: 0, vx: 0, vy: 0, r, angle: 0, pangle: 0, av: 0, on: null, offX: 0, wobble: 0, wobbleV: 0, supVx: 0, noStack: 0, contact: false, rest: 0, asleep: false, grabbed: false };
    nextId += 1;
    b.py = b.y;
    return b;
  }

  const childOf = (b) => balls.find((o) => o.on === b) || null;
  const levelOf = (b) => (b.on ? 1 + levelOf(b.on) : 0);
  const rootOf = (b) => (b.on ? rootOf(b.on) : b);

  /**
   * The snowman: three balls in a stack ({ base, middle, head }), or, until there is one, two
   * (a little snowman: `small`, his middle is his base). Either has a face.
   */
  function snowman() {
    let small = null;
    for (const base of balls) {
      if (base.on) continue;
      const middle = childOf(base);
      if (!middle) continue;
      const head = childOf(middle);
      if (head) return { base, middle, head, small: false };
      small ??= { base, middle: base, head: middle, small: true };
    }
    return small;
  }

  function stage() {
    const man = snowman();
    if (man && !man.small) return 'complete';
    if (balls.some((b) => b.on)) return 'middle';
    if (balls.some((b) => !b.on && b.r >= SIZES.base[0] * 0.8 * s)) return 'base';
    return balls.length ? 'rolling' : 'none';
  }

  function spawnDebris(x, y, vx, vy, size, life) {
    const i = debrisNext;
    debrisNext = (debrisNext + 1) % DEBRIS;
    if (d.life[i] <= 0) debrisAlive += 1;
    d.x[i] = x;
    d.y[i] = y;
    d.vx[i] = vx;
    d.vy[i] = vy;
    d.size[i] = size;
    d.life[i] = life;
    d.max[i] = life;
  }

  function puff(x, y, n, speed, size = 1.6) {
    for (let k = 0; k < n; k += 1) {
      const a = -Math.PI * (0.1 + 0.8 * Math.random());
      const v = speed * (0.3 + 0.7 * Math.random()) * s;
      spawnDebris(x, y, Math.cos(a) * v, Math.sin(a) * v, (size * (0.6 + Math.random() * 0.8)) * s, 0.5 + Math.random() * 0.6);
    }
  }

  function knockOff(kind, from, vx, vy) {
    if (!dress[kind]) return;
    dress = { ...dress, [kind]: false };
    if (pieces.length >= MAX_PIECES) pieces.shift();
    pieces.push({ kind, x: from.x, y: from.y, vx, vy, angle: 0, av: (Math.random() - 0.5) * 12, life: 6, r: (kind === 'hat' ? 18 : 9) * s, scale: from.scale });
    events.push({ type: 'dress' });
  }

  /** A stacked ball comes off its support (and its own stack with it). `shed`: knocked off, so
   *  the snowman's accessories fly off too (lifted off by hand, they're kept for when it's
   *  stacked again). */
  function topple(b, vx, vy, shed = true) {
    if (!b.on) return;
    const man = snowman();
    b.on = null;
    b.offX = 0;
    b.vx = vx;
    b.vy = vy;
    b.asleep = false;
    b.rest = 0;
    b.noStack = shed ? 1.5 : 0; // knocked off: it doesn't land straight back on
    for (let c = childOf(b); c; c = childOf(c)) {
      c.vx = vx * 0.9;
      c.vy = vy;
    }
    // A snowman coming apart loses what it wore.
    if (man && shed) {
      const headPos = { x: man.head.x, y: man.head.y - man.head.r, scale: man.head.r };
      for (const k of ['hat', 'nose', 'eyes', 'mouth']) knockOff(k, headPos, vx * 0.5 + (Math.random() - 0.5) * 300 * s, -300 * s - Math.random() * 200 * s);
      const midPos = { x: man.middle.x, y: man.middle.y - man.middle.r * 0.6, scale: man.middle.r };
      for (const k of ['scarf', 'arms']) knockOff(k, midPos, vx * 0.5 + (Math.random() - 0.5) * 300 * s, -200 * s);
    }
    events.push({ type: 'toppled' });
  }

  /**
   * `b` breaks apart where it hit (x, y), the snow flying back the way it came (`dir` −1, 1, or
   * 0 for a landing). Whatever was stacked on it falls. It's removed after this step.
   */
  function crumble(b, x, y, dir) {
    if (b.broken) return;
    b.broken = true;
    const child = childOf(b);
    if (child) topple(child, b.vx * 0.3, -120 * s);
    if (grabbed === b) world.release();
    const n = Math.min(70, Math.round(14 + b.r / s));
    for (let k = 0; k < n; k += 1) {
      const a = dir ? (dir > 0 ? 0 : Math.PI) + (Math.random() - 0.5) * 2.2 : -Math.PI * (0.05 + 0.9 * Math.random());
      const v = (90 + Math.random() * 260) * s * (0.6 + b.r / (60 * s));
      const px = x + (dir ? dir * Math.random() * b.r * 0.6 : (Math.random() - 0.5) * b.r * 1.4);
      const py = y - Math.random() * b.r * (dir ? 1.6 : 0.5) + (dir ? b.r * 0.6 : 0);
      spawnDebris(px, py, Math.cos(a) * v, Math.sin(a) * v - 80 * s, (1.4 + Math.random() * 2.6) * s * (0.7 + b.r / (80 * s)), 0.6 + Math.random() * 0.7);
    }
    // Its snow goes back to the ground where it broke.
    if (pack) pack.heap(dir ? x + dir * b.r : b.x, b.r * 1.6, Math.min(0.3, b.r / (220 * s)), vw);
    events.push({ type: 'crumbled' });
  }

  /** A knock chips snow off `b` (it gets a little smaller). */
  function chip(b, x, y, dir, speed) {
    const loss = Math.min(0.12, (speed / (BREAK_SPEED * s)) * 0.1);
    b.r = Math.max(R_NEW * s, b.r * (1 - loss));
    puff(x + dir * 2 * s, y, Math.round(6 + loss * 80), 160, 2.2);
  }

  function wake(b) {
    b.asleep = false;
    b.rest = 0;
  }

  function stepBall(b, dt) {
    b.px = b.x;
    b.py = b.y;
    b.pangle = b.angle;
    if (b.on) {
      // Held on its support: eased onto its centre, swaying a little.
      const sup = b.on;
      b.offX += (0 - b.offX) * Math.min(1, dt * 5);
      // The support's acceleration sways it (an inverted pendulum, held by the packed snow).
      const lever = (sup.r + b.r) * 0.86;
      const supAx = (sup.vx - b.supVx) / dt;
      b.supVx = sup.vx;
      b.wobbleV += (-120 * b.wobble - 7 * b.wobbleV - (supAx / lever) * 0.6) * dt;
      b.wobble += b.wobbleV * dt;
      if (Math.abs(b.wobble) > 0.55) {
        // Leaned too far: it falls.
        topple(b, Math.sign(b.wobble) * 260 * s, -80 * s);
        return;
      }
      b.x = sup.x + b.offX;
      b.y = sup.y - (sup.r + b.r) * 0.86;
      b.vx = sup.vx;
      b.vy = sup.vy;
      return;
    }
    if (b.noStack > 0) b.noStack -= dt;
    if (b.asleep && !b.grabbed) return;
    const m = 0.6 + 0.4 * (b.r / (50 * s)) ** 2;
    if (b.grabbed) {
      const K = 110;
      const C = 19;
      b.vx += ((K * (grabTarget.x - b.x) - C * b.vx) / m) * dt;
      b.vy += ((K * (grabTarget.y - b.y) - C * b.vy) / m) * dt;
    }
    b.vy += G * dt;
    const vmax = 2600 * s;
    const v = Math.hypot(b.vx, b.vy);
    if (v > vmax) {
      b.vx *= vmax / v;
      b.vy *= vmax / v;
    }
    const ax = b.vx;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    // The screen's sides: packed snow doesn't bounce. Hit hard, a snowball breaks apart; a
    // knock chips some snow off.
    if (b.x < b.r || b.x > vw - b.r) {
      const left = b.x < b.r;
      const speed = Math.abs(b.vx);
      b.x = left ? b.r : vw - b.r;
      if (speed > BREAK_SPEED * s && !b.grabbed) {
        crumble(b, left ? 0 : vw, b.y, left ? 1 : -1);
        return;
      }
      if (speed > CHIP_SPEED * s) chip(b, left ? 0 : vw, b.y, left ? 1 : -1, speed);
      b.vx = (left ? 1 : -1) * speed * 0.12;
    }
    // The ground.
    const sy = surface(b.x);
    b.contact = false;
    if (b.y + b.r >= sy) {
      b.contact = true;
      const slope = terrain.slope(b.x);
      const len = Math.hypot(1, slope);
      const nx = slope / len;
      const ny = -1 / len;
      const tx = 1 / len;
      const ty = slope / len;
      b.y = sy - b.r;
      const vn = b.vx * nx + b.vy * ny;
      let vt = b.vx * tx + b.vy * ty;
      // A rolling ball: only 5/7 of gravity along the slope accelerates it.
      vt -= (2 / 7) * G * ty * dt;
      // Rolling resistance: more in deep snow (it ploughs), more for a big ball.
      const depth = pack ? pack.at(b.x, vw) : 0;
      const crr = 0.05 + 0.12 * depth + 0.04 * (b.r / (R_MAX * s));
      const decel = crr * G * dt * (b.grabbed ? 0.35 : 1);
      vt = Math.abs(vt) <= decel ? 0 : vt - Math.sign(vt) * decel;
      // Landing hard (dropped or flung from high up) breaks it.
      if (vn < -LAND_BREAK * s && !b.grabbed) {
        crumble(b, b.x, sy, 0);
        return;
      }
      const bounce = vn < -220 * s ? -vn * 0.12 : 0;
      if (vn < -500 * s) puff(b.x, sy, Math.min(14, Math.round(-vn / (120 * s))), 140);
      b.vx = tx * vt + nx * bounce;
      b.vy = ty * vt + ny * bounce;
      b.av = vt / b.r;
      // Gathering snow.
      const dist = Math.abs(vt) * dt;
      if (opts.rolling && dist > 0.02 * s && pack) {
        const found = pack.dig(b.x, b.r * 0.55, dist, vw, 1 + b.r / (60 * s));
        const room = Math.max(0, 1 - b.r / (R_MAX * s));
        if (room > 0) b.r += GROW * dist * Math.min(1, 0.04 + found) * room ** 0.7;
        if (Math.abs(vt) > 70 * s && Math.random() < Math.min(0.9, Math.abs(vt) / (900 * s))) {
          spawnDebris(b.x - Math.sign(vt) * b.r * 0.8, sy - 2 * s, -vt * 0.15 * Math.random(), -(40 + Math.random() * 90) * s, (0.9 + Math.random() * 1.2) * s, 0.35 + Math.random() * 0.3);
        }
      }
      b.angle += b.av * dt;
      if (Math.abs(vt) < 3 * s && !b.grabbed && Math.abs(ax) < 30 * s) {
        b.rest += dt;
        if (b.rest > 0.45) {
          b.asleep = true;
          b.vx = 0;
          b.vy = 0;
          b.av = 0;
        }
      } else b.rest = 0;
    } else {
      b.angle += b.av * dt;
      b.av *= 1 - dt * 0.3;
    }
  }

  function collideBalls() {
    for (let i = 0; i < balls.length; i += 1) {
      for (let j = i + 1; j < balls.length; j += 1) {
        const a = balls[i];
        const b = balls[j];
        if (a.on === b || b.on === a) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const rr = (a.r + b.r) * 0.94; // snow gives a little
        const dist2 = dx * dx + dy * dy;
        if (dist2 >= rr * rr || dist2 < 1e-6) continue;
        const dist = Math.sqrt(dist2);
        const nx = dx / dist;
        const ny = dy / dist;
        // Stacking: a smaller ball settling onto the top of a larger one with a free top.
        const [top, low] = a.y < b.y ? [a, b] : [b, a];
        const vertical = Math.abs(top.x - low.x) < low.r * 0.55 && top.y < low.y - low.r * 0.4;
        if (opts.snowman && vertical && !top.grabbed && !top.on && top.noStack <= 0 && top.r < low.r * 0.97 && !childOf(low) && levelOf(low) < 2 && !childOf(top)) {
          const rel = Math.hypot(top.vx - low.vx, top.vy - low.vy);
          if (rel < 520 * s) {
            top.on = low;
            top.offX = top.x - low.x;
            top.wobble = Math.max(-0.25, Math.min(0.25, (top.x - low.x) / (low.r * 3)));
            top.wobbleV = 0;
            top.asleep = false;
            events.push({ type: 'stacked' });
            continue;
          }
        }
        // Stacked balls take the hit on the whole snowman: it wobbles, or the ball comes off.
        const fixedA = Boolean(a.on);
        const fixedB = Boolean(b.on);
        const ma = fixedA ? Infinity : a.r * a.r * (a.grabbed ? 4 : 1);
        const mb = fixedB ? Infinity : b.r * b.r * (b.grabbed ? 4 : 1);
        if (ma === Infinity && mb === Infinity) continue;
        const overlap = rr - dist;
        const wa = ma === Infinity ? 0 : mb === Infinity ? 1 : mb / (ma + mb);
        const wb = 1 - wa;
        a.x -= nx * overlap * wa;
        a.y -= ny * overlap * wa;
        b.x += nx * overlap * wb;
        b.y += ny * overlap * wb;
        const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (rel >= 0) continue;
        const inv = (ma === Infinity ? 0 : 1 / ma) + (mb === Infinity ? 0 : 1 / mb);
        const jimp = (-(1 + 0.08) * rel) / inv;
        if (ma !== Infinity) {
          a.vx -= (jimp / ma) * nx;
          a.vy -= (jimp / ma) * ny;
          wake(a);
        }
        if (mb !== Infinity) {
          b.vx += (jimp / mb) * nx;
          b.vy += (jimp / mb) * ny;
          wake(b);
        }
        for (const [hit, other] of [[a, b], [b, a]]) {
          if (!hit.on) continue;
          const speed = Math.abs(rel);
          const mover = other.r * other.r;
          const resist = hit.r * hit.r;
          if (speed * (mover / resist) > 900 * s) topple(hit, -nx * (hit === a ? 1 : -1) * speed * 0.4, -120 * s);
          else hit.wobbleV += (hit === a ? -nx : nx) * speed * 0.004 * (mover / resist);
        }
        // Snow off the impact.
        if (Math.abs(rel) > 260 * s) puff(a.x + nx * a.r, a.y + ny * a.r, 6, 160);
      }
    }
  }

  function stepProjectiles(dt) {
    for (let i = projectiles.length - 1; i >= 0; i -= 1) {
      const p = projectiles[i];
      p.px = p.x;
      p.py = p.y;
      p.vy += G * dt;
      p.vx += (wind * 0.4 - p.vx * 0.02) * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      let hit = false;
      // A ball (or a snowman).
      for (const b of balls) {
        const dx = p.x - b.x;
        const dy = p.y - b.y;
        if (dx * dx + dy * dy > (b.r + p.r) ** 2) continue;
        hit = true;
        const dist = Math.hypot(dx, dy) || 1;
        const nx = dx / dist;
        const ny = dy / dist;
        const speed = Math.hypot(p.vx, p.vy);
        const man = snowman();
        if (man && (b === man.head || b === man.middle || b === man.base)) {
          const fromTop = -ny; // 1 at the top of the ball
          if (b === man.head && fromTop > 0.35 && dress.hat) knockOff('hat', { x: b.x, y: b.y - b.r, scale: b.r }, p.vx * 0.35, -260 * s - speed * 0.15);
          else if (b === man.head && Math.abs(ny) < 0.5 && dress.nose && speed > 700 * s) knockOff('nose', { x: b.x + b.r * 0.4, y: b.y, scale: b.r }, p.vx * 0.3, -200 * s);
          else if (b === man.middle && dress.scarf) scarfKick += Math.sign(p.vx || 1) * Math.min(1.6, speed / (700 * s));
          if (b.on) {
            if (speed > 1250 * s && b.r < 70 * s) topple(b, p.vx * 0.25, -150 * s);
            else b.wobbleV += Math.sign(p.vx) * Math.min(2.6, speed / (420 * s)) * (30 * s / b.r);
          } else {
            const head = childOf(b) ? childOf(childOf(b)) || childOf(b) : null;
            if (head) head.wobbleV += Math.sign(p.vx) * Math.min(2, speed / (600 * s));
          }
        } else if (!b.on) {
          const k = (p.r * p.r) / (b.r * b.r);
          b.vx += p.vx * k * 0.8;
          b.vy += Math.min(0, p.vy * k * 0.5);
          wake(b);
        }
        for (let k = 0; k < 14; k += 1) {
          const a = Math.atan2(ny, nx) + (Math.random() - 0.5) * 2.2;
          const v = (60 + Math.random() * 220) * s;
          spawnDebris(b.x + nx * b.r, b.y + ny * b.r, Math.cos(a) * v - p.vx * 0.1, Math.sin(a) * v - 60 * s, (1 + Math.random() * 1.6) * s, 0.5 + Math.random() * 0.5);
        }
        events.push({ type: 'hit' });
        break;
      }
      // The ground: a splat that leaves a little snow.
      if (!hit && p.y + p.r >= surface(p.x)) {
        hit = true;
        const sy = surface(p.x);
        if (pack) pack.heap(p.x, p.r * 3.2, 0.06, vw);
        for (let k = 0; k < 16; k += 1) {
          const a = -Math.PI * (0.05 + 0.9 * Math.random());
          const v = (50 + Math.random() * 200) * s;
          spawnDebris(p.x, sy - 1, Math.cos(a) * v + p.vx * 0.12, Math.sin(a) * v, (1 + Math.random() * 1.4) * s, 0.45 + Math.random() * 0.5);
        }
      }
      if (hit || p.x < -60 * s || p.x > vw + 60 * s || p.y > vh + 60 * s) projectiles.splice(i, 1);
    }
  }

  function stepPieces(dt) {
    for (let i = pieces.length - 1; i >= 0; i -= 1) {
      const p = pieces[i];
      p.vy += G * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.angle += p.av * dt;
      const sy = surface(p.x);
      if (p.y + p.r * 0.4 > sy) {
        p.y = sy - p.r * 0.4;
        p.vy = -Math.abs(p.vy) * 0.25;
        p.vx *= 0.7;
        p.av *= 0.6;
        if (Math.abs(p.vy) < 40 * s) p.vy = 0;
      }
      if (p.x < 0 || p.x > vw) p.vx = -p.vx * 0.5;
      p.life -= dt;
      if (p.life <= 0) pieces.splice(i, 1);
    }
  }

  function stepDebris(dt) {
    if (!debrisAlive) return;
    let alive = 0;
    for (let i = 0; i < DEBRIS; i += 1) {
      if (d.life[i] <= 0) continue;
      d.life[i] -= dt;
      if (d.life[i] <= 0) continue;
      alive += 1;
      d.vy[i] += G * 0.55 * dt;
      d.vx[i] += (wind * 0.5 - d.vx[i]) * dt * 1.5;
      d.x[i] += d.vx[i] * dt;
      d.y[i] += d.vy[i] * dt;
    }
    debrisAlive = alive;
  }

  const world = {
    balls,
    projectiles,
    pieces,
    debris: d,
    get debrisAlive() {
      return debrisAlive;
    },
    DEBRIS,
    get dress() {
      return dress;
    },
    get scarfKick() {
      return scarfKick;
    },
    get grabbed() {
      return grabbed;
    },
    get scale() {
      return s;
    },
    opts,
    snowman,
    stage,
    surface,
    rootOf,
    childOf,
    /** Screen, ground and snow. Keeps the balls where they are across the screen. */
    setSpace(next) {
      const prevW = vw;
      const prevS = s;
      ({ vw, vh, scale: s, terrain, pack, maxDepth } = { pack, ...next });
      G = 1900 * s;
      if (prevW && (prevW !== vw || prevS !== s)) {
        const k = s / prevS;
        for (const b of balls) {
          b.x = (b.x / prevW) * vw;
          b.r *= k;
          wake(b);
        }
        for (const b of balls) if (!b.on) b.y = Math.min(b.y, surface(b.x) - b.r);
        for (const b of balls) if (b.on) b.y = b.on.y - (b.on.r + b.r) * 0.86;
        projectiles.length = 0;
      }
    },
    setWind(w) {
      wind = w;
    },
    /** True while anything moves (the world needs stepping and drawing). */
    get active() {
      if (grabbed || carry || projectiles.length || pieces.length || debrisAlive) return true;
      for (const b of balls) {
        if (!b.asleep && !b.on) return true;
        if (b.on && (Math.abs(b.wobble) > 0.002 || Math.abs(b.wobbleV) > 0.01 || Math.abs(b.offX) > 0.3)) return true;
      }
      return Math.abs(scarfKick) > 0.01;
    },
    /** Steps the world by `elapsed` seconds in fixed steps; returns the interpolation alpha. */
    advance(elapsed) {
      acc += Math.min(elapsed, STEP * MAX_STEPS);
      let n = 0;
      while (acc >= STEP && n < MAX_STEPS) {
        world.step(STEP);
        acc -= STEP;
        n += 1;
      }
      return acc / STEP;
    },
    step(dt) {
      // Supports first, so a stacked ball follows where its support is now.
      if (carry) stepCarry(dt);
      for (const b of balls) if (!b.on) stepBall(b, dt);
      for (const b of balls) if (b.on && !b.on.on) stepBall(b, dt);
      for (const b of balls) if (b.on && b.on.on) stepBall(b, dt);
      for (let i = balls.length - 1; i >= 0; i -= 1) if (balls[i].broken) balls.splice(i, 1);
      collideBalls();
      stepProjectiles(dt);
      stepPieces(dt);
      stepDebris(dt);
      scarfKick *= Math.exp(-dt * 2.2);
    },
    /**
     * Where a ball is drawn, between the last two steps (`alpha`), leaning with its stack:
     * writes { x, y, lean, angle } into `out`.
     */
    pose(b, alpha, out) {
      if (!b.on) {
        out.x = b.px + (b.x - b.px) * alpha;
        out.y = b.py + (b.y - b.py) * alpha;
        out.lean = 0;
        out.angle = b.pangle + (b.angle - b.pangle) * alpha;
        return out;
      }
      world.pose(b.on, alpha, out);
      const lean = out.lean + b.wobble;
      const lever = (b.on.r + b.r) * 0.86;
      out.x += b.offX + Math.sin(lean) * lever;
      out.y -= Math.cos(lean) * lever;
      out.lean = lean;
      out.angle = b.angle;
      return out;
    },
    /** The ball under (x, y), if any (the topmost of a stack first). */
    ballAt(x, y, slop = 6) {
      let best = null;
      for (const b of balls) {
        if (Math.hypot(x - b.x, y - b.y) <= b.r + slop * s && (!best || b.y < best.y)) best = b;
      }
      return best;
    },
    /** A new snowball at x (on the ground), unless there are already as many as there may be. */
    addBall(x, r = R_NEW * s) {
      if (balls.length >= MAX_BALLS) return null;
      const b = makeBall(x, r);
      balls.push(b);
      puff(b.x, b.y + b.r, 6, 90);
      events.push({ type: 'ball' });
      return b;
    },
    grab(b, x, y) {
      if (carry && carry.b !== b) carry = null;
      if (grabbed) grabbed.grabbed = false;
      if (b.on) topple(b, 0, 0, false); // lifted off its snowman
      grabbed = b;
      b.grabbed = true;
      wake(b);
      grabTarget.x = x;
      grabTarget.y = y;
    },
    drag(x, y) {
      grabTarget.x = x;
      grabTarget.y = y;
    },
    release() {
      if (grabbed) grabbed.grabbed = false;
      grabbed = null;
    },
    /**
     * Lifts `b` onto the nearest larger ball with a free top: carried by the same spring as a
     * drag (up, across, down), then let go on top, where it stacks by itself.
     * False when there's nowhere to put it.
     */
    liftOnto(b) {
      if (!b || b.on || carry) return false;
      const targets = balls.filter((o) => o !== b && o.r > b.r * 1.03 && !childOf(o) && levelOf(o) < 2 && o !== rootOf(b));
      if (!targets.length) return false;
      const t = targets.sort((p, q) => Math.abs(p.x - b.x) - Math.abs(q.x - b.x))[0];
      world.grab(b, b.x, b.y);
      carry = { b, t, time: 0, x0: b.x, y0: b.y };
      return true;
    },
    /** Throws a snowball from (x, y) at (vx, vy). */
    throwBall(x, y, vx, vy) {
      if (projectiles.length >= MAX_PROJECTILES) projectiles.shift();
      const p = { x, y, px: x, py: y, vx, vy, r: 7 * s };
      projectiles.push(p);
      return p;
    },
    /** Where a throw from (x, y) at (vx, vy) would go: up to `n` points into `out`. */
    aimPath(x, y, vx, vy, out, n = 24) {
      let px = x;
      let py = y;
      let qx = vx;
      let qy = vy;
      const dt = 0.035;
      let k = 0;
      for (; k < n; k += 1) {
        qy += G * dt;
        px += qx * dt;
        py += qy * dt;
        out[k * 2] = px;
        out[k * 2 + 1] = py;
        if (py > surface(px) || px < 0 || px > vw) {
          k += 1;
          break;
        }
      }
      return k;
    },
    /** Loose snow blown off the ground by the pointer's breeze at (x, y). */
    blow(x, y, vx, n = 3) {
      for (let k = 0; k < n; k += 1) {
        spawnDebris(x + (Math.random() - 0.5) * 30 * s, y - Math.random() * 4 * s, vx * (0.15 + Math.random() * 0.2), -(30 + Math.random() * 90) * s, (0.8 + Math.random()) * s, 0.4 + Math.random() * 0.5);
      }
    },
    /** A click on the snowman: it wobbles and shakes off a little snow. */
    poke(b, x) {
      const man = snowman();
      if (!man) return;
      const dir = x < b.x ? 1 : -1;
      if (!man.small) man.middle.wobbleV += dir * 0.7;
      man.head.wobbleV += dir * 1.4;
      puff(man.head.x, man.head.y - man.head.r, 8, 80, 1.2);
      events.push({ type: 'poke' });
    },
    /** Breaks the snowman (or any stack) into its snowballs. */
    knockDown() {
      const dir = Math.random() < 0.5 ? -1 : 1;
      for (const b of [...balls].sort((p, q) => levelOf(q) - levelOf(p))) {
        if (!b.on) continue;
        // The head one way, the middle the other, so they come apart.
        const way = levelOf(b) === 2 ? dir : -dir;
        topple(b, way * (260 + Math.random() * 160) * s, -(200 + Math.random() * 120) * s);
      }
    },
    /** Crumbles every snowball into snow. */
    clearBalls() {
      for (const b of balls) {
        for (let k = 0; k < Math.min(30, Math.round(b.r / (3 * s))); k += 1) {
          const a = Math.random() * Math.PI * 2;
          const rr = Math.random() * b.r;
          spawnDebris(b.x + Math.cos(a) * rr, b.y + Math.sin(a) * rr, Math.cos(a) * 90 * s, -Math.random() * 160 * s, (1.4 + Math.random() * 2) * s, 0.5 + Math.random() * 0.7);
        }
      }
      if (grabbed) world.release();
      balls.length = 0;
      pieces.length = 0;
      dress = { eyes: false, nose: false, mouth: false, arms: false, scarf: false, hat: false };
      events.push({ type: 'cleared' });
    },
    setDress(next) {
      dress = { ...dress, ...next };
      events.push({ type: 'dress' });
    },
    /** Events since last asked ('ball', 'stacked', 'toppled', 'hit', 'dress', …). */
    takeEvents() {
      if (!events.length) return events;
      const out = events;
      events = [];
      return out;
    },
    /** Settles sleeping balls onto the snow's surface after it has changed. */
    resettle() {
      for (const b of balls) if (!b.on && b.asleep && !b.grabbed) b.y = b.py = surface(b.x) - b.r;
      for (const b of balls) if (b.on) b.y = b.py = b.on.y - (b.on.r + b.r) * 0.86;
    },
    /** The balls to save: supports first. */
    serialize() {
      const order = [...balls].sort((p, q) => levelOf(p) - levelOf(q));
      return order.map((b) => ({ x: +(b.x / vw).toFixed(4), r: +(b.r / s).toFixed(1), on: b.on ? order.indexOf(b.on) : -1, a: +b.angle.toFixed(2) }));
    },
    restore(saved, savedDress) {
      balls.length = 0;
      const made = [];
      // Snowballs saved before the size limit shrink together, keeping their proportions.
      const k = Math.min(1, R_MAX / Math.max(1, ...saved.map((sb) => sb.r)));
      for (const sb of saved) {
        const b = makeBall(sb.x * vw, Math.max(R_NEW, sb.r * k) * s);
        b.angle = b.pangle = sb.a || 0;
        b.asleep = true;
        if (sb.on >= 0 && made[sb.on]) {
          b.on = made[sb.on];
          b.y = b.py = b.on.y - (b.on.r + b.r) * 0.86;
          b.x = b.px = b.on.x;
        }
        made.push(b);
        balls.push(b);
      }
      dress = { ...dress, ...savedDress };
    },
  };
  return world;
}

export { R_MAX, R_NEW };
