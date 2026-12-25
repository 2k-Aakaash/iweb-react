// Drawing the play layer (the canvas above the clock, below the Dock and widgets): snowballs,
// the snowman and what it wears, thrown snowballs, the aim guide and loose snow.
//
// A snowball is drawn as rolled snow is: round but lumpy (the lumps turn as it rolls), packed
// grain on its surface, white in the scene's light (warm at sunset, cool at night) with its
// shadowed side bluer, and the sun's rim when the wallpaper has a sun. Where one sits on
// another, snow is packed into the join; a ball on the ground sits in the snow, not on it.

import { seeded } from '../ambience/random.js';

const TAU = Math.PI * 2;

// ── Snowball sprites ───────────────────────────────────────────────────────────────────────

let texture = null;
let dot = null;

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
}

/**
 * A snowball's outline at radius `r`: round, but lumpy as rolled snow is. `seed` makes each
 * ball its own; the lumps turn with `angle` as it rolls.
 */
function lumpyPath(r, seed, angle) {
  const path = new Path2D();
  const n = 44;
  const p1 = seed * 1.7;
  const p2 = seed * 2.9;
  const p3 = seed * 4.3;
  for (let k = 0; k < n; k += 1) {
    const t = (k / n) * TAU;
    const u = t - angle;
    const rr = r * (1 + 0.024 * Math.sin(3 * u + p1) + 0.014 * Math.sin(5 * u + p2) + 0.009 * Math.sin(9 * u + p3));
    if (k) path.lineTo(Math.cos(t) * rr, Math.sin(t) * rr);
    else path.moveTo(Math.cos(t) * rr, Math.sin(t) * rr);
  }
  path.closePath();
  return path;
}

/** Packed-snow texture (fine grain, faint unevenness, a few seams), turned with the ball as it rolls. */
function snowTexture() {
  if (texture) return texture;
  const S = 256;
  texture = canvas(S, S);
  const g = texture.getContext('2d');
  const rng = seeded(21);
  // Faint, broad unevenness: packed snow isn't one flat white.
  for (let i = 0; i < 40; i += 1) {
    const x = rng() * S;
    const y = rng() * S;
    const r = 24 + rng() * 50;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, rng() < 0.55 ? 'rgba(120,140,175,0.07)' : 'rgba(255,255,255,0.12)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // Grain: cool shadows of tiny clumps, and sparkle.
  for (let i = 0; i < 520; i += 1) {
    const dark = rng() < 0.45;
    g.fillStyle = dark ? `rgba(110,130,165,${0.08 + rng() * 0.12})` : `rgba(255,255,255,${0.35 + rng() * 0.55})`;
    const s = 0.6 + rng() * (dark ? 1.8 : 1.2);
    g.fillRect(rng() * S, rng() * S, s, s);
  }
  // A few seams, where snow was rolled on in layers.
  g.strokeStyle = 'rgba(140,160,190,0.1)';
  g.lineWidth = 1.2;
  for (let i = 0; i < 5; i += 1) {
    g.beginPath();
    const y = rng() * S;
    g.moveTo(0, y);
    g.bezierCurveTo(S * 0.3, y + (rng() - 0.5) * 60, S * 0.7, y + (rng() - 0.5) * 60, S, y + (rng() - 0.5) * 40);
    g.stroke();
  }
  return texture;
}

function dotSprite(soft) {
  const c = canvas(16, 16);
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(8, 8, 0, 8, 8, 8);
  grad.addColorStop(0, 'rgba(250,252,255,1)');
  grad.addColorStop(soft ? 0.05 : 0.45, 'rgba(250,252,255,0.95)');
  grad.addColorStop(1, 'rgba(250,252,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 16, 16);
  return c;
}

/** Frees the cached sprites (when Winter Wonderland is turned off). */
export function releaseSprites() {
  texture = null;
  dot = null;
}

// ── Accessories ────────────────────────────────────────────────────────────────────────────

function coal(g, x, y, r) {
  const grad = g.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
  grad.addColorStop(0, '#4a4a4f');
  grad.addColorStop(1, '#0c0c0e');
  g.fillStyle = grad;
  g.beginPath();
  // Coal isn't round: a slightly irregular lump.
  for (let k = 0; k < 7; k += 1) {
    const a = (k / 7) * TAU;
    const rr = r * (0.86 + 0.14 * Math.sin(k * 2.7 + x));
    g[k ? 'lineTo' : 'moveTo'](x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  g.closePath();
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.45)';
  g.beginPath();
  g.arc(x - r * 0.32, y - r * 0.35, r * 0.2, 0, TAU);
  g.fill();
}

export function drawEyes(g, r) {
  coal(g, -r * 0.3, -r * 0.2, r * 0.11);
  coal(g, r * 0.3, -r * 0.2, r * 0.11);
}

export function drawNose(g, r) {
  g.save();
  g.translate(r * 0.02, r * 0.04);
  g.rotate(0.12);
  const len = r * 0.68;
  const h = r * 0.095;
  const grad = g.createLinearGradient(0, -h, 0, h);
  grad.addColorStop(0, '#ffb15c');
  grad.addColorStop(0.5, '#f27a22');
  grad.addColorStop(1, '#c4520f');
  g.fillStyle = grad;
  g.beginPath();
  g.moveTo(0, -h);
  g.quadraticCurveTo(len * 0.55, -h * 0.55, len, h * 0.1);
  g.quadraticCurveTo(len * 0.55, h * 0.9, 0, h);
  g.quadraticCurveTo(-h * 0.5, 0, 0, -h);
  g.fill();
  g.strokeStyle = 'rgba(140,60,10,0.45)';
  g.lineWidth = Math.max(0.6, r * 0.012);
  for (const t of [0.28, 0.52, 0.74]) {
    const x = len * t;
    const hh = h * (1 - t) * 0.85;
    g.beginPath();
    g.moveTo(x - hh * 0.2, -hh);
    g.quadraticCurveTo(x + hh * 0.25, 0, x - hh * 0.1, hh);
    g.stroke();
  }
  g.restore();
}

export function drawMouth(g, r) {
  for (let k = 0; k < 5; k += 1) {
    const a = Math.PI * (0.3 + 0.1 * k);
    coal(g, Math.cos(a) * r * 0.48, Math.sin(a) * r * 0.36 + r * 0.06, r * 0.06);
  }
}

function stick(g, len, w, sway, flip) {
  g.save();
  g.rotate(sway);
  g.strokeStyle = '#5a3a22';
  g.lineCap = 'round';
  g.lineWidth = w;
  g.beginPath();
  g.moveTo(0, 0);
  g.quadraticCurveTo(len * 0.5, -len * 0.08 * flip, len, -len * 0.02);
  g.stroke();
  g.lineWidth = w * 0.6;
  g.beginPath();
  g.moveTo(len * 0.62, -len * 0.04);
  g.lineTo(len * 0.86, -len * 0.2);
  g.moveTo(len * 0.8, -len * 0.03);
  g.lineTo(len * 1.02, len * 0.07);
  g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.18)';
  g.lineWidth = w * 0.3;
  g.beginPath();
  g.moveTo(len * 0.1, -w * 0.3);
  g.lineTo(len * 0.5, -len * 0.05 - w * 0.3);
  g.stroke();
  g.restore();
}

/** Arms from the middle ball's sides (`r` its radius); `sway` in radians. */
export function drawArms(g, r, sway) {
  g.save();
  g.translate(r * 0.86, -r * 0.18);
  g.rotate(-0.45);
  stick(g, r * 1.05, Math.max(2, r * 0.07), sway, 1);
  g.restore();
  g.save();
  g.translate(-r * 0.86, -r * 0.18);
  g.scale(-1, 1);
  g.rotate(-0.55);
  stick(g, r * 1.0, Math.max(2, r * 0.07), -sway * 0.8, 1);
  g.restore();
}

const KNIT = '#b3222f';
const KNIT_DARK = '#7e1520';
const CREAM = '#efe5d3';

/** A knitted hat with a pom-pom, on a head of radius `r` (drawn above its centre). */
export function drawHat(g, r) {
  g.save();
  g.translate(-r * 0.04, -r * 0.7);
  g.rotate(-0.12);
  const w = r * 0.98;
  // Crown.
  const crown = g.createLinearGradient(-w, 0, w, 0);
  crown.addColorStop(0, KNIT_DARK);
  crown.addColorStop(0.35, KNIT);
  crown.addColorStop(1, KNIT_DARK);
  g.fillStyle = crown;
  g.beginPath();
  g.moveTo(-w * 0.9, 0);
  g.bezierCurveTo(-w * 0.95, -r * 0.75, w * 0.85, -r * 0.82, w * 0.9, 0);
  g.closePath();
  g.fill();
  // A cream stripe round the crown.
  g.save();
  g.clip();
  g.fillStyle = CREAM;
  g.fillRect(-w, -r * 0.42, w * 2, r * 0.12);
  g.restore();
  // The folded brim, ribbed.
  const bh = r * 0.24;
  g.fillStyle = KNIT;
  g.beginPath();
  g.roundRect(-w, -bh * 0.4, w * 2, bh, bh * 0.45);
  g.fill();
  g.strokeStyle = KNIT_DARK;
  g.lineWidth = Math.max(0.6, r * 0.018);
  for (let x = -w + r * 0.08; x < w; x += r * 0.11) {
    g.beginPath();
    g.moveTo(x, -bh * 0.3);
    g.lineTo(x, bh * 0.5);
    g.stroke();
  }
  // Pom-pom.
  const px = r * 0.06;
  const py = -r * 0.66;
  const pr = r * 0.2;
  const pom = g.createRadialGradient(px - pr * 0.3, py - pr * 0.3, pr * 0.1, px, py, pr);
  pom.addColorStop(0, '#fffaf2');
  pom.addColorStop(1, '#d8ccb6');
  g.fillStyle = pom;
  g.beginPath();
  for (let k = 0; k < 14; k += 1) {
    const a = (k / 14) * TAU;
    const rr = pr * (k % 2 ? 0.88 : 1.04);
    g[k ? 'lineTo' : 'moveTo'](px + Math.cos(a) * rr, py + Math.sin(a) * rr);
  }
  g.closePath();
  g.fill();
  g.restore();
}

const SANTA = '#c8202b';
const SANTA_DARK = '#7f0f18';
const FUR = '#fbf8f3';
const FUR_SHADE = '#d9d1c4';

/** A fluffy white shape: fur, or a pom-pom (deterministic bumps, so it doesn't shimmer). */
function fluff(g, x, y, rx, ry, bumps) {
  const grad = g.createLinearGradient(0, y - ry, 0, y + ry);
  grad.addColorStop(0, FUR);
  grad.addColorStop(1, FUR_SHADE);
  g.fillStyle = grad;
  g.beginPath();
  for (let k = 0; k <= bumps; k += 1) {
    const a = (k / bumps) * TAU;
    const rr = k % 2 ? 0.9 : 1.05;
    g[k ? 'lineTo' : 'moveTo'](x + Math.cos(a) * rx * rr, y + Math.sin(a) * ry * rr);
  }
  g.closePath();
  g.fill();
}

/**
 * A Santa hat on a head of radius `r` (drawn above its centre): a red cap rising and flopping
 * over to one side, a white fur brim, a pom-pom on its tip, which `sway` (−1…1) swings.
 */
export function drawSantaHat(g, r, sway = 0) {
  g.save();
  g.translate(-r * 0.04, -r * 0.7);
  g.rotate(-0.1);
  const w = r * 0.98;
  const s = Math.max(-1, Math.min(1, sway));
  const tipX = w * 1.2 + s * r * 0.07;
  const tipY = -r * 0.42 + Math.abs(s) * r * 0.05;
  // The cap: up from the brim, over the top, and hanging down the side to its tip.
  const cap = g.createLinearGradient(-w, -r, w, 0);
  cap.addColorStop(0, SANTA_DARK);
  cap.addColorStop(0.42, SANTA);
  cap.addColorStop(1, SANTA_DARK);
  g.fillStyle = cap;
  g.beginPath();
  g.moveTo(-w * 0.9, 0);
  g.bezierCurveTo(-w * 0.82, -r * 0.78, -w * 0.02, -r * 1.16, w * 0.55, -r * 1.02);
  g.quadraticCurveTo(w * 1.02 + s * r * 0.04, -r * 0.94, tipX, tipY);
  g.quadraticCurveTo(w * 0.96, -r * 0.78, w * 0.62, -r * 0.66);
  g.quadraticCurveTo(w * 0.84, -r * 0.34, w * 0.9, 0);
  g.closePath();
  g.fill();
  // The fold, where it flops over.
  g.strokeStyle = 'rgba(70,6,12,0.45)';
  g.lineWidth = Math.max(0.8, r * 0.035);
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(w * 0.3, -r * 0.92);
  g.quadraticCurveTo(w * 0.52, -r * 0.8, w * 0.64, -r * 0.67);
  g.stroke();
  // The fur brim.
  const bh = r * 0.3;
  fluff(g, 0, -bh * 0.1, w * 1.02, bh * 0.6, 28);
  // The pom-pom.
  fluff(g, tipX, tipY + r * 0.04, r * 0.18, r * 0.18, 14);
  g.restore();
}

/**
 * A knitted scarf round the neck (the top of the middle ball, radius `rm`; head radius `rh`),
 * its loose end lifted by `wind` (−1…1) and fluttering with time `t`.
 */
export function drawScarf(g, rm, rh, wind, t) {
  const w = Math.min(rm, rh * 1.25) * 1.02;
  const h = rh * 0.3;
  g.save();
  // The wrap.
  const band = g.createLinearGradient(0, -h, 0, h);
  band.addColorStop(0, '#d23a44');
  band.addColorStop(1, KNIT_DARK);
  g.fillStyle = band;
  g.beginPath();
  g.ellipse(0, 0, w, h, 0, 0, TAU);
  g.fill();
  g.save();
  g.clip();
  g.fillStyle = CREAM;
  for (let x = -w; x < w; x += w * 0.42) g.fillRect(x, -h, w * 0.1, h * 2);
  g.restore();
  // The hanging end: two knitted panels that swing in the wind.
  const len = rh * 1.15;
  const lift = Math.max(-1.1, Math.min(1.1, wind)) * 0.75;
  const flutter = Math.sin(t * 5.3) * 0.08 * (0.4 + Math.abs(wind)) + Math.sin(t * 8.7) * 0.03;
  g.translate(w * 0.45, h * 0.4);
  g.rotate(-lift + flutter);
  const tw = rh * 0.3;
  g.fillStyle = KNIT;
  g.beginPath();
  g.moveTo(-tw / 2, 0);
  g.lineTo(tw / 2, 0);
  const bend = Math.sin(t * 6.1 + 1) * tw * 0.25 * (0.3 + Math.abs(wind));
  g.quadraticCurveTo(tw / 2 + bend, len * 0.5, tw / 2 + bend * 1.6, len);
  g.lineTo(-tw / 2 + bend * 1.6, len);
  g.quadraticCurveTo(-tw / 2 + bend, len * 0.5, -tw / 2, 0);
  g.fill();
  g.fillStyle = CREAM;
  g.fillRect(-tw / 2 + bend * 1.2, len * 0.62, tw, len * 0.09);
  // Fringe.
  g.strokeStyle = KNIT;
  g.lineWidth = Math.max(1, rh * 0.03);
  for (let k = 0; k < 5; k += 1) {
    const x = -tw / 2 + bend * 1.6 + (tw * (k + 0.5)) / 5;
    g.beginPath();
    g.moveTo(x, len);
    g.lineTo(x + Math.sin(t * 9 + k) * 1.5, len + rh * 0.12);
    g.stroke();
  }
  g.restore();
}

/** A knocked-off accessory on its own (a piece tumbling to the ground). */
function drawPiece(g, p, t, santa) {
  g.save();
  g.translate(p.x, p.y);
  g.rotate(p.angle);
  g.globalAlpha = Math.min(1, p.life);
  const r = p.scale;
  if (p.kind === 'hat') {
    g.translate(0, r * 0.7);
    if (santa) drawSantaHat(g, r);
    else drawHat(g, r);
  } else if (p.kind === 'nose') {
    g.translate(-r * 0.3, 0);
    drawNose(g, r);
  } else if (p.kind === 'eyes') drawEyes(g, r);
  else if (p.kind === 'mouth') drawMouth(g, r * 0.8);
  else if (p.kind === 'arms') stick(g, r * 0.9, Math.max(2, r * 0.07), 0, 1);
  else if (p.kind === 'scarf') {
    g.scale(0.7, 0.7);
    drawScarf(g, r, r * 0.6, 0, t);
  }
  g.restore();
}

// ── The frame ──────────────────────────────────────────────────────────────────────────────

const pose = { x: 0, y: 0, lean: 0, angle: 0 };
const poses = new Map();
const aimPts = new Float32Array(64);

const rgb = (c, a = 1) => `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${a})`;

// The light when the wallpaper gives none: white, with cool shade.
const KEY = [1, 1, 1];
const FILL = [0.8, 0.84, 0.92];
const mix = (a, b, t) => a.map((c, k) => c + (b[k] - c) * t);

/** The light's direction on a ball: from above, leaning toward the sun when there is one. */
function lightDir(dir) {
  const lx = dir ? dir[0] : -0.25;
  const ly = dir ? dir[1] - 0.8 : -1;
  const d = Math.hypot(lx, ly) || 1;
  return [lx / d, ly / d];
}

/**
 * A snowball of radius `r` at the origin (the caller has moved there): `dir` [dx, dy, strength]
 * toward the sun, or null; `seed` and `angle` for its lumps and its turning surface.
 * Returns its outline (for what is drawn against it).
 */
function drawBall(g, r, light, dir, seed, angle, tex) {
  const key = light?.key || KEY;
  const fill = light?.fill || FILL;
  const [lx, ly] = lightDir(dir);
  const path = lumpyPath(r, seed, angle);
  // Lit side to shadowed side.
  const body = g.createRadialGradient(lx * r * 0.42, ly * r * 0.42, r * 0.04, -lx * r * 0.12, -ly * r * 0.12, r * 1.12);
  body.addColorStop(0, rgb(key.map((c) => Math.min(1, c * 1.03 + 0.02))));
  body.addColorStop(0.45, rgb(mix(key, fill, 0.3)));
  body.addColorStop(0.85, rgb(fill));
  body.addColorStop(1, rgb(mix(fill, key, 0.15)));
  g.fillStyle = body;
  g.fill(path);
  // Light bounced up from the snow below.
  const bounce = g.createLinearGradient(0, r * 0.35, 0, r);
  bounce.addColorStop(0, rgb(key, 0));
  bounce.addColorStop(1, rgb(key, 0.2));
  g.fillStyle = bounce;
  g.fill(path);
  // Packed grain, turning as it rolls.
  g.save();
  g.clip(path);
  g.rotate(angle);
  g.globalAlpha = light ? 0.3 + 0.3 * light.level : 0.55;
  g.drawImage(tex, -r, -r, r * 2, r * 2);
  g.restore();
  if (dir) {
    // Backlit: a bright rim on the side toward the sun. The inner circle sits inside the outer
    // one (else the gradient spreads over the whole ball), shifted away from the sun.
    const [dx, dy, k] = dir;
    const rim = g.createRadialGradient(-dx * r * 0.31, -dy * r * 0.31, r * 0.7, 0, 0, r * 1.04);
    rim.addColorStop(0, 'rgba(255,255,255,0)');
    rim.addColorStop(0.55, rgb(light.sunColor, 0.1 * k));
    rim.addColorStop(1, rgb(light.sunColor, 0.5 * k));
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = rim;
    g.fill(path);
    g.globalCompositeOperation = 'source-over';
  }
  return path;
}

/**
 * Snow packed into the join where a ball of radius `rt` sits on one of `rb`, their centres
 * `d` apart (drawn in the upper ball's frame): a lumpy collar over the seam.
 */
function drawJoin(g, rt, rb, d, light, seed) {
  const key = light?.key || KEY;
  const fill = light?.fill || FILL;
  const y = (d * d + rt * rt - rb * rb) / (2 * d); // where the two outlines cross
  const half = Math.sqrt(Math.max(0, rt * rt - y * y));
  if (half < 2) return;
  const w = half * 1.18;
  const h = Math.max(2, rt * 0.13);
  const path = new Path2D();
  const n = 16;
  for (let k = 0; k <= n; k += 1) {
    const u = k / n;
    const x = -w + 2 * w * u;
    const bump = 1 + 0.25 * Math.sin(u * 9 + seed) + 0.12 * Math.sin(u * 23 + seed * 2);
    const top = y - h * Math.sin(Math.PI * u) ** 0.6 * bump;
    if (k) path.lineTo(x, top);
    else path.moveTo(x, top);
  }
  for (let k = n; k >= 0; k -= 1) {
    const u = k / n;
    path.lineTo(-w + 2 * w * u, y + h * 0.7 * Math.sin(Math.PI * u) ** 0.8);
  }
  path.closePath();
  const grad = g.createLinearGradient(0, y - h, 0, y + h);
  grad.addColorStop(0, rgb(mix(key, fill, 0.1)));
  grad.addColorStop(1, rgb(mix(key, fill, 0.75)));
  // Its shadow on the ball below, then the snow.
  g.fillStyle = rgb(fill.map((c) => c * 0.55), 0.22);
  g.beginPath();
  g.ellipse(0, y + h * 0.9, w * 0.95, h * 0.9, 0, 0, TAU);
  g.fill();
  g.fillStyle = grad;
  g.fill(path);
}

/** The snow a ball on the ground sits in: a low, lumpy bank around its foot. */
function drawFoot(g, r, color, scale, seed) {
  // Snow pushed up round the ball as it settled: highest against the ball, tapering to nothing
  // either side, its lower edge melting into the ground rather than ending in a line.
  const w = r * 0.9;
  const h = Math.max(3 * scale, r * 0.2);
  const path = new Path2D();
  const n = 24;
  for (let k = 0; k <= n; k += 1) {
    const u = k / n;
    const x = -w + 2 * w * u;
    const t = Math.abs(x) / w;
    const bump = 1 + 0.18 * Math.sin(u * 13 + seed) + 0.1 * Math.sin(u * 29 + seed * 3);
    const y = -h * (1 - t * t) ** 1.3 * bump;
    if (k) path.lineTo(x, y);
    else path.moveTo(x, y);
  }
  for (let k = n; k >= 0; k -= 1) {
    const x = -w + (2 * w * k) / n;
    const t = Math.abs(x) / w;
    path.lineTo(x, h * 0.25 * (1 - t * t));
  }
  path.closePath();
  const top = rgb(color.map((c) => Math.min(1, c * 1.04)));
  const grad = g.createLinearGradient(0, -h, 0, h * 0.25);
  grad.addColorStop(0, top);
  grad.addColorStop(0.55, rgb(color.map((c) => c * 0.95)));
  grad.addColorStop(1, rgb(color.map((c) => c * 0.9), 0));
  g.fillStyle = grad;
  g.fill(path);
}

/**
 * Draws the play layer. `scene`: { vw, vh, dpr, alpha (interpolation), time, wind (px/s),
 * scale, light ({ glow, tint, level, sun, sunColor, snow, key, fill } from the wallpaper), aim:
 * { x, y, vx, vy } | null, showDress, groundSnow ([r, g, b]: the colour of the snow the balls
 * stand in), look (the experience's touches: { hat: 'santa' } at Christmas) }
 */
export function drawPlay(g, world, scene) {
  const { vw, vh, alpha, time, scale } = scene;
  const light = scene.light;
  g.setTransform(scene.dpr, 0, 0, scene.dpr, 0, 0);
  g.clearRect(0, 0, vw, vh);
  dot ??= dotSprite(false);
  const tex = snowTexture();
  const sun = light?.sun ? [light.sun.x * vw, light.sun.y * vh, light.sun.strength] : null;
  const sunDirOf = (x, y) => {
    if (!sun) return null;
    const dx = sun[0] - x;
    const dy = sun[1] - y;
    const d = Math.hypot(dx, dy) || 1;
    return [dx / d, dy / d, sun[2]];
  };

  // Where each ball is drawn this frame.
  for (const b of world.balls) {
    world.pose(b, alpha, pose);
    let p = poses.get(b);
    if (!p) {
      p = { x: 0, y: 0, lean: 0, angle: 0 };
      poses.set(b, p);
    }
    p.x = pose.x;
    p.y = pose.y;
    p.lean = pose.lean;
    p.angle = pose.angle;
  }
  if (poses.size > world.balls.length) for (const b of poses.keys()) if (!world.balls.includes(b)) poses.delete(b);

  // Contact shadows on the snow (cast away from the sun when there is one).
  // Soft-edged: a shadow on snow has no outline.
  const shade = light && light.level < 0.8 ? '10,14,30' : '40,60,100';
  const shadeA = light && light.level < 0.8 ? 0.3 : 0.22;
  for (const b of world.balls) {
    if (b.on) continue;
    const p = poses.get(b);
    const gy = world.surface(p.x);
    const lift = Math.max(0, gy - (p.y + b.r));
    const k = Math.max(0, 1 - lift / (b.r * 3));
    if (k <= 0) continue;
    const away = sun ? -Math.sign(sun[0] - p.x) * b.r * 0.35 : b.r * 0.12;
    const rx = b.r * (1.05 - 0.3 * (1 - k));
    g.save();
    g.translate(p.x + away, gy - 1);
    g.scale(1, 0.17);
    const grad = g.createRadialGradient(0, 0, 0, 0, 0, rx);
    grad.addColorStop(0, `rgba(${shade},${(shadeA * k).toFixed(3)})`);
    grad.addColorStop(0.6, `rgba(${shade},${(shadeA * k * 0.55).toFixed(3)})`);
    grad.addColorStop(1, `rgba(${shade},0)`);
    g.fillStyle = grad;
    g.beginPath();
    g.arc(0, 0, rx, 0, TAU);
    g.fill();
    g.restore();
  }

  // Snowballs, bottom of each stack first (by level: no sorting, nothing allocated).
  const groundSnow = scene.groundSnow || light?.snow || KEY;
  for (let level = 0; level < 3; level += 1) {
    for (const b of world.balls) {
      if ((b.on ? (b.on.on ? 2 : 1) : 0) !== level) continue;
      const p = poses.get(b);
      g.save();
      g.translate(p.x, p.y);
      g.rotate(p.lean);
      drawBall(g, b.r, light, sunDirOf(p.x, p.y), b.id, p.angle - p.lean, tex);
      if (b.on) {
        const q = poses.get(b.on);
        drawJoin(g, b.r, b.on.r, Math.hypot(q.x - p.x, q.y - p.y), light, b.id);
      }
      g.restore();
      // On the ground, it sits in the snow.
      if (!b.on) {
        const gy = world.surface(p.x);
        if (gy - (p.y + b.r) < 3 * scale) {
          g.save();
          g.translate(p.x, gy + Math.max(1, b.r * 0.04));
          drawFoot(g, b.r, groundSnow, scale, b.id);
          g.restore();
        }
      }
    }
  }

  // The snowman's accessories, in the same light.
  const santa = scene.look?.hat === 'santa';
  const man = world.snowman();
  if (man && scene.showDress) {
    const at = light?.key || KEY;
    const lum = 0.2126 * at[0] + 0.7152 * at[1] + 0.0722 * at[2];
    if (lum < 0.92) g.filter = `brightness(${Math.max(0.35, lum * 1.05).toFixed(2)})`;
    const dress = world.dress;
    const head = poses.get(man.head);
    const mid = poses.get(man.middle);
    const windN = Math.max(-1, Math.min(1, scene.wind / (90 * scale))) + world.scarfKick * 0.6;
    if (dress.arms && !man.small) {
      g.save();
      g.translate(mid.x, mid.y);
      g.rotate(mid.lean);
      drawArms(g, man.middle.r, Math.sin(time * 1.3) * 0.04 + windN * 0.06);
      g.restore();
    }
    if (dress.scarf) {
      g.save();
      g.translate(head.x, head.y);
      g.rotate(head.lean);
      g.translate(0, man.head.r * 0.86);
      drawScarf(g, man.middle.r, man.head.r, windN, time);
      g.restore();
    }
    g.save();
    g.translate(head.x, head.y);
    g.rotate(head.lean);
    if (dress.eyes) drawEyes(g, man.head.r);
    if (dress.mouth) drawMouth(g, man.head.r);
    if (dress.nose) drawNose(g, man.head.r);
    if (dress.hat && santa) drawSantaHat(g, man.head.r, windN);
    else if (dress.hat) drawHat(g, man.head.r);
    g.restore();
    g.filter = 'none';
  }
  for (const piece of world.pieces) drawPiece(g, piece, time, santa);

  // Thrown snowballs.
  for (const p of world.projectiles) {
    g.save();
    g.translate(p.px + (p.x - p.px) * alpha, p.py + (p.y - p.py) * alpha);
    drawBall(g, p.r, light, null, 3, 0, tex);
    g.restore();
  }

  // The aim guide: where the throw will go.
  if (scene.aim) {
    const a = scene.aim;
    const n = world.aimPath(a.x, a.y, a.vx, a.vy, aimPts, 30);
    for (let k = 0; k < n; k += 1) {
      g.globalAlpha = 0.75 * (1 - k / n);
      const s = (3.2 - (2 * k) / n) * scale;
      g.drawImage(dot, aimPts[k * 2] - s, aimPts[k * 2 + 1] - s, s * 2, s * 2);
    }
    g.globalAlpha = 1;
    g.save();
    g.translate(a.x, a.y);
    drawBall(g, 7 * scale, light, null, 3, 0, tex);
    g.restore();
  }

  // Loose snow, in the scene's light.
  const d = world.debris;
  if (world.debrisAlive) {
    const lum = light?.snow ? 0.2126 * light.snow[0] + 0.7152 * light.snow[1] + 0.0722 * light.snow[2] : 1;
    for (let i = 0; i < world.DEBRIS; i += 1) {
      if (d.life[i] <= 0) continue;
      const s = d.size[i];
      g.globalAlpha = Math.min(1, (d.life[i] / d.max[i]) * 1.6) * 0.9 * Math.min(1, 0.35 + lum * 0.7);
      g.drawImage(dot, d.x[i] - s, d.y[i] - s, s * 2, s * 2);
    }
    g.globalAlpha = 1;
  }
}
