// The snow behind the desktop: the snow lying in the picture and the flakes falling through
// it, drawn together on one canvas (one WebGL context, two draws a frame; Canvas 2D without
// WebGL).
//
// Lying snow: the wallpaper's cover field (scene.js) says how far each point is from the top
// edge of something in the picture; the shader draws snow of the current thickness along
// those edges (sharp at any size, building up as it falls), plus the snow on the ground,
// which snowballs dig into (a small texture of its depth along the ground), or a drift along
// the bottom of the screen. It takes its light from the sky just above it.
//
// Falling flakes: each is a fixed set of numbers made once (where it starts, its depth, its
// own fall speed, flutter and size); its position at any moment is a function of those, the
// fall clock, the time and the wind. Nothing is stored or updated per flake per frame: the
// vertex shader places all of them in one draw call. On top of each flake's own flutter, a
// slowly turning field of eddies moves neighbouring flakes together, as air does. Each flake
// takes its light from the wallpaper behind it (one in front of the sun glows, one against a
// dark hill is a faint grey), near ones are out of focus (a lens's bokeh), far ones fade into
// the air, fast ones streak a little, and now and then one catches the light as it turns.

import { seeded } from '../ambience/random.js';
import { DOWN, UP, glowAt, snowLight } from './scene.js';
import { N as NCOL } from './snowpack.js';

export const STRIDE = 8;

/**
 * The flakes' fixed numbers: `count` × [x0, y0, z, seed, speed, sway, swayFreq, size].
 * `depth` 0–1: how far back the snowfall reaches (more of the flakes small, slow and hazy).
 */
export function makeFlakes(count, depth = 0.6, seed = 3) {
  const rng = seeded(seed);
  const out = new Float32Array(count * STRIDE);
  const curve = 1 + depth * 1.4; // more depth: more of the flakes are far away
  for (let i = 0; i < count; i += 1) {
    const z = rng() ** curve;
    const near = z > 0.9;
    const o = i * STRIDE;
    out[o] = rng();
    out[o + 1] = rng();
    out[o + 2] = z;
    out[o + 3] = rng();
    out[o + 4] = (22 + 70 * z) * (0.8 + rng() * 0.4); // each its own terminal velocity
    out[o + 5] = (2 + 12 * z) * (0.5 + rng());
    out[o + 6] = 0.6 + rng() * 1.4;
    out[o + 7] = near ? 9 + rng() * 9 : 1.5 + 4.2 * z * (0.75 + rng() * 0.5);
  }
  return out;
}

const PRECISION = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
`;

const FLAKE_VERT = `
attribute vec4 a0;
attribute vec4 a1;
uniform vec2 uRes;
uniform float uTime;
uniform float uFall;
uniform float uFallRate;
uniform float uDrift;
uniform float uWind;
uniform float uTurb;
uniform float uScale;
uniform float uDpr;
uniform float uMaxPoint;
uniform vec3 uPointer;
uniform vec2 uPVel;
uniform float uHaze;
uniform float uPresence;
varying float vAlpha;
varying float vSoft;
varying float vStretch;
varying float vGlint;
varying float vHaze;
varying vec2 vDir;

// Eddies: the curl of a few slow travelling waves (no sources or sinks, so the snow swirls
// without bunching), the same field for every flake at a depth.
vec2 swirl(vec2 p, float t) {
  vec2 v = vec2(0.0);
  vec2 k = vec2(0.0031, 0.0047);
  v += cos(dot(k, p) + t * 0.23 + 1.3) * vec2(k.y, -k.x) / length(k);
  k = vec2(-0.0052, 0.0029);
  v += 0.7 * cos(dot(k, p) + t * 0.37 + 4.1) * vec2(k.y, -k.x) / length(k);
  k = vec2(0.0083, -0.0061);
  v += 0.45 * cos(dot(k, p) + t * 0.51 + 2.2) * vec2(k.y, -k.x) / length(k);
  return v;
}

void main() {
  float z = a0.z;
  float par = mix(0.25, 1.0, z);
  float m = 60.0 * uScale;
  vec2 span = uRes + 2.0 * m;
  float y = mod(a0.y * span.y + uFall * a1.x * uScale, span.y) - m;
  float ph = a0.w * 6.2831853;
  float fl = sin(uTime * a1.z + ph) * a1.y + sin(uTime * a1.z * 2.3 + ph * 2.7) * a1.y * 0.3;
  float xb = a0.x * span.x + uDrift * par;
  vec2 sw = swirl(vec2(xb, y) / uScale + vec2(z * 900.0, 0.0), uTime) * uTurb * (8.0 + 24.0 * z) * uScale;
  float x = mod(xb + fl * uScale + sw.x, span.x) - m;
  y += sw.y * 0.5;
  vec2 p = vec2(x, y);
  // The pointer: flakes part around it, carried a little by its motion.
  vec2 d = p - uPointer.xy;
  float dist = length(d);
  float f = uPointer.z * (1.0 - smoothstep(0.0, 140.0 * uScale, dist)) * par;
  p += (dist > 0.001 ? d / dist : vec2(0.0)) * f * 36.0 * uScale + uPVel * f * 0.06;
  vec2 clip = (p / uRes) * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);

  // Its motion on screen (px/s): a short streak, as a camera's exposure would show.
  float flv = cos(uTime * a1.z + ph) * a1.y * a1.z * uScale;
  vec2 vel = vec2(uWind * par + flv, uFallRate * a1.x * uScale);
  float speed = length(vel);
  float size = a1.w * uScale;
  vStretch = clamp(speed * 0.016 / max(size, 1.0), 0.0, 2.5);
  vDir = speed > 0.001 ? vel / speed : vec2(0.0, 1.0);
  float flutter = 0.88 + 0.12 * sin(uTime * (1.5 + a0.w * 2.0) + a0.w * 40.0);
  gl_PointSize = min(uMaxPoint, size * (1.0 + vStretch) * uDpr * flutter);
  vSoft = smoothstep(0.86, 0.97, z);
  // How much of the snowfall is here (0–1): each flake has its own threshold (its seed), so as
  // snow arrives or stops, flakes fade in or out one by one, never all at once.
  float here = smoothstep(a0.w, a0.w + 0.08, uPresence * 1.1);
  vAlpha = mix(0.38, 0.95, z) * mix(1.0, 0.42, vSoft) * here;
  if (here <= 0.0) gl_PointSize = 0.0; // not here: no fill at all
  vHaze = uHaze * (1.0 - z) * 0.6;
  // A crystal catching the light as it turns.
  vGlint = step(0.35, z) * pow(max(0.0, sin(uTime * (0.9 + a0.w * 2.3) + a0.w * 91.0)), 40.0);
}`;

const FLAKE_FRAG = `${PRECISION}
uniform sampler2D uScene;
uniform vec2 uFrame;
uniform vec3 uTint;
uniform float uLevel;
varying float vAlpha;
varying float vSoft;
varying float vStretch;
varying float vGlint;
varying float vHaze;
varying vec2 vDir;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float along = dot(q, vDir);
  float across = dot(q, vec2(-vDir.y, vDir.x)) * (1.0 + vStretch);
  float r = length(vec2(along, across));
  float sharp = 1.0 - smoothstep(0.28, 1.0, r);
  // Out of focus: a soft glow.
  float bokeh = 1.0 - smoothstep(0.15, 1.0, r);
  float a = mix(sharp, bokeh, vSoft) * vAlpha;
  if (a < 0.004) discard;
  vec3 bg = texture2D(uScene, gl_FragCoord.xy / uFrame).rgb;
  float L = dot(bg, vec3(0.2126, 0.7152, 0.0722));
  vec3 lit = mix(vec3(0.93, 0.95, 1.0), uTint, 0.45) * mix(0.6, 1.0, uLevel);
  float back = smoothstep(0.4, 0.92, L); // light behind it shines through
  vec3 col = lit * mix(0.72 + 0.28 * L, 1.0, vSoft) + bg * back * (0.6 + 0.5 * vSoft) + vGlint * (0.45 + back);
  col = mix(col, bg * 0.92 + 0.1, vHaze);
  gl_FragColor = vec4(col * a, a);
}`;

const COVER_VERT = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;

const COVER_FRAG = `${PRECISION}
uniform sampler2D uCover;
uniform sampler2D uScene;
uniform sampler2D uGround;
uniform vec2 uFrame;
uniform vec2 uRes;
uniform float uDpr;
uniform float uCell;
uniform float uThick;
uniform float uThickGround;
uniform float uMode;
uniform float uHasCover;
uniform float uTime;
uniform float uVeil;
uniform vec3 uTint;
uniform float uLevel;
const float DOWN = ${DOWN.toFixed(1)};
const float UP = ${UP.toFixed(1)};
const float NCOL = ${NCOL.toFixed(1)};
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

// A hash without sin() (whose precision varies by GPU, and makes patterns on some).
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float vnoise(float x) {
  float i = floor(x);
  float f = fract(x);
  return mix(hash(vec2(i, 7.0)), hash(vec2(i + 1.0, 7.0)), f * f * (3.0 - 2.0 * f));
}

void main() {
  vec2 uv = gl_FragCoord.xy / uFrame;
  vec2 css = vec2(gl_FragCoord.x, uFrame.y - gl_FragCoord.y) / uDpr;
  // The ground under this column and the snow's depth on it (two columns, blended).
  float fx = clamp(css.x / uRes.x, 0.0, 1.0) * (NCOL - 1.0);
  float i0 = floor(fx);
  vec4 g0 = texture2D(uGround, vec2((i0 + 0.5) / NCOL, 0.5));
  vec4 g1 = texture2D(uGround, vec2((min(i0 + 1.0, NCOL - 1.0) + 0.5) / NCOL, 0.5));
  float t = fx - i0;
  float depth = mix(g0.r, g1.r, t);
  float gy = mix(g0.g * 65280.0 + g0.b * 255.0, g1.g * 65280.0 + g1.b * 255.0, t) / 65535.0 * uRes.y;

  float a = 0.0;
  float shade = 1.0;
  float rim = 0.0;
  float drift = 0.0;
  if (uHasCover > 0.5) {
    vec4 c = texture2D(uCover, uv);
    if (c.r < 0.996) {
      // On the wallpaper's own ground the snow is as deep as it lies there (tracks show).
      float nearG = (1.0 - uMode) * (1.0 - smoothstep(6.0, 18.0, abs(css.y - gy)));
      float T = mix(uThick, uThickGround * depth, nearG) / uCell;
      float d = c.r * (255.0 / 254.0) * (UP + DOWN) - UP; // texels: < 0 above the edge
      // Uneven, as real snow is: thicker and thinner along the edge, a ragged underside, a
      // rounded crown above it.
      float lump = T * c.g * (0.7 + 0.6 * vnoise(css.x / 18.0));
      float tD = lump * (0.8 + 0.4 * vnoise(css.x / 4.5 + 31.0));
      float tU = lump * 0.55;
      float aa = 0.75 / (uCell * uDpr);
      a = smoothstep(-tU - aa, -tU + aa, d) * (1.0 - smoothstep(tD - aa * 1.5, tD + aa * 1.5, d)) * smoothstep(0.35, 0.8, tD + tU); // not a hairline
      float v = clamp((d + tU) / max(tU + tD, 0.01), 0.0, 1.0); // 0 at its top, 1 underneath
      shade = 1.0 - 0.2 * v * v;
      rim = (1.0 - smoothstep(0.0, 0.4, v)) * 0.7;
    }
  }
  if (uMode > 0.5) {
    // A drift along the bottom of the screen.
    float top = gy - depth * uThickGround;
    float ad = smoothstep(top - 0.6, top + 0.6, css.y) * smoothstep(0.0, 0.04, depth);
    if (ad > a) {
      shade = 1.0 - 0.22 * clamp((css.y - top) / max(uThickGround, 1.0), 0.0, 1.0);
      rim = 1.0 - smoothstep(0.0, 2.5, css.y - top);
      drift = ad;
    }
    a = max(a, ad);
  }

  // Its light: from the sky just above it (a drift: the scene's own light).
  vec3 sky = texture2D(uScene, uv + vec2(0.0, 0.04)).rgb;
  float sl = dot(sky, LUMA);
  vec3 snow = (mix(vec3(sl), sky, 0.55) * 1.08 + 0.06) * 0.75 + uTint * uLevel * 0.25;
  snow = mix(snow, uTint * mix(0.62, 0.98, uLevel), drift);
  snow = clamp(snow, vec3(0.16, 0.18, 0.22), vec3(1.0));
  snow = snow * shade + rim * 0.16 * (0.5 + sl);
  // A few grains catch the light, now and then.
  float h = hash(floor(css * 0.8));
  snow += step(0.993, h) * step(0.6, a) * pow(0.5 + 0.5 * sin(uTime * (0.6 + h * 3.0) + h * 80.0), 8.0) * 0.7;
  a *= 0.97;
  // Heavy snow: the air itself goes pale.
  vec3 veil = uTint * mix(0.55, 0.95, uLevel);
  float alpha = a + uVeil * (1.0 - a);
  if (alpha < 0.002) discard;
  gl_FragColor = vec4(snow * a + veil * uVeil * (1.0 - a), alpha);
}`;

function compile(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(`Winter: shader: ${log}`);
  }
  return sh;
}

function program(gl, vert, frag) {
  const vs = compile(gl, gl.VERTEX_SHADER, vert);
  const fs = compile(gl, gl.FRAGMENT_SHADER, frag);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(`Winter: link: ${gl.getProgramInfoLog(prog)}`);
  return prog;
}

const uniforms = (gl, prog, names) => Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(prog, n)]));

/** The ground's bytes for the renderer: per column, the snow's depth and the ground's height. */
export function groundBytes(pack, terrain, vw, vh, out = new Uint8Array(NCOL * 4)) {
  for (let i = 0; i < NCOL; i += 1) {
    const y = Math.round((Math.min(vh, Math.max(0, terrain.y((i / (NCOL - 1)) * vw))) / vh) * 65535);
    out[i * 4] = Math.round(Math.min(1, Math.max(0, pack.depth[i])) * 255);
    out[i * 4 + 1] = y >> 8;
    out[i * 4 + 2] = y & 255;
    out[i * 4 + 3] = 255;
  }
  return out;
}

/** The WebGL renderer, or null when WebGL isn't available. `onLost` is called if the GPU drops it. */
export function createGLSnow(canvas, flakes, { onLost } = {}) {
  let gl;
  try {
    gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false, powerPreference: 'low-power' });
  } catch {
    gl = null;
  }
  if (!gl) return null;
  let flakeProg;
  let coverProg;
  try {
    flakeProg = program(gl, FLAKE_VERT, FLAKE_FRAG);
    coverProg = program(gl, COVER_VERT, COVER_FRAG);
  } catch (err) {
    console.warn(err);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return null;
  }
  const UF = uniforms(gl, flakeProg, ['uRes', 'uTime', 'uFall', 'uFallRate', 'uDrift', 'uWind', 'uTurb', 'uScale', 'uDpr', 'uMaxPoint', 'uPointer', 'uPVel', 'uHaze', 'uPresence', 'uScene', 'uFrame', 'uTint', 'uLevel']);
  const UC = uniforms(gl, coverProg, ['uCover', 'uScene', 'uGround', 'uFrame', 'uRes', 'uDpr', 'uCell', 'uThick', 'uThickGround', 'uMode', 'uHasCover', 'uTime', 'uVeil', 'uTint', 'uLevel']);
  const a0 = gl.getAttribLocation(flakeProg, 'a0');
  const a1 = gl.getAttribLocation(flakeProg, 'a1');
  const aPos = gl.getAttribLocation(coverProg, 'aPos');
  const maxPoint = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE)?.[1] || 64;
  const maxTexture = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096;

  const flakeBuf = gl.createBuffer();
  const triBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, triBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const upload = (data) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, flakeBuf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  };
  upload(flakes);

  // Textures: 0 the cover field, 1 the scene's light, 2 the ground.
  const texture = (unit, filter) => {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 0, 255, 0]));
    return t;
  };
  const coverTex = texture(0, gl.LINEAR);
  const sceneTex = texture(1, gl.LINEAR);
  const groundTex = texture(2, gl.NEAREST);
  const put = (unit, tex, w, h, data, flip) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flip);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  };
  put(1, sceneTex, 1, 1, new Uint8Array([150, 156, 170, 255]), false);
  let hasCover = false;
  let coverW = 1;

  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(0, 0, 0, 0);

  let lost = false;
  const handleLost = (e) => {
    e.preventDefault();
    lost = true;
    onLost?.();
  };
  canvas.addEventListener('webglcontextlost', handleLost);

  return {
    kind: 'webgl',
    maxTexture,
    setFlakes(data) {
      if (!lost) upload(data);
    },
    /** The wallpaper's cover field and light (scene.js); either may be null. */
    setScene({ cover, glow }) {
      if (lost) return;
      hasCover = Boolean(cover);
      if (cover) {
        coverW = cover.w;
        put(0, coverTex, cover.w, cover.h, cover.data, true);
      }
      if (glow) put(1, sceneTex, glow.w, glow.h, glow.data, true);
    },
    /** The ground and the snow on it (groundBytes). */
    setGround(bytes) {
      if (!lost) put(2, groundTex, NCOL, 1, bytes, false);
    },
    resize(width, height, dpr) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      if (!lost) gl.viewport(0, 0, canvas.width, canvas.height);
    },
    /**
     * u: { w, h, dpr, time, fall, fallRate, drift, wind, turb, scale, pointer: [x, y, push],
     *      pvel: [vx, vy], haze, presence (0–1: how much of the snowfall is here), count,
     *      thick, thickGround, mode, veil, tint, level }
     */
    render(u) {
      if (lost) return;
      gl.clear(gl.COLOR_BUFFER_BIT);
      // The lying snow.
      if (hasCover || u.mode > 0.5 || u.veil > 0) {
        gl.useProgram(coverProg);
        gl.bindBuffer(gl.ARRAY_BUFFER, triBuf);
        gl.disableVertexAttribArray(a1);
        gl.enableVertexAttribArray(aPos);
        gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
        gl.uniform1i(UC.uCover, 0);
        gl.uniform1i(UC.uScene, 1);
        gl.uniform1i(UC.uGround, 2);
        gl.uniform2f(UC.uFrame, canvas.width, canvas.height);
        gl.uniform2f(UC.uRes, u.w, u.h);
        gl.uniform1f(UC.uDpr, canvas.width / u.w);
        gl.uniform1f(UC.uCell, u.w / coverW);
        gl.uniform1f(UC.uThick, u.thick);
        gl.uniform1f(UC.uThickGround, u.thickGround);
        gl.uniform1f(UC.uMode, u.mode);
        gl.uniform1f(UC.uHasCover, hasCover ? 1 : 0);
        gl.uniform1f(UC.uTime, u.time);
        gl.uniform1f(UC.uVeil, u.veil);
        gl.uniform3f(UC.uTint, u.tint[0], u.tint[1], u.tint[2]);
        gl.uniform1f(UC.uLevel, u.level);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.disableVertexAttribArray(aPos);
      }
      // The falling flakes.
      if (!u.count) return;
      gl.useProgram(flakeProg);
      gl.bindBuffer(gl.ARRAY_BUFFER, flakeBuf);
      gl.enableVertexAttribArray(a0);
      gl.vertexAttribPointer(a0, 4, gl.FLOAT, false, STRIDE * 4, 0);
      gl.enableVertexAttribArray(a1);
      gl.vertexAttribPointer(a1, 4, gl.FLOAT, false, STRIDE * 4, 16);
      gl.uniform2f(UF.uRes, u.w, u.h);
      gl.uniform1f(UF.uTime, u.time);
      gl.uniform1f(UF.uFall, u.fall);
      gl.uniform1f(UF.uFallRate, u.fallRate);
      gl.uniform1f(UF.uDrift, u.drift);
      gl.uniform1f(UF.uWind, u.wind);
      gl.uniform1f(UF.uTurb, u.turb);
      gl.uniform1f(UF.uScale, u.scale);
      gl.uniform1f(UF.uDpr, canvas.width / u.w);
      gl.uniform1f(UF.uMaxPoint, maxPoint);
      gl.uniform3f(UF.uPointer, u.pointer[0], u.pointer[1], u.pointer[2]);
      gl.uniform2f(UF.uPVel, u.pvel[0], u.pvel[1]);
      gl.uniform1f(UF.uHaze, u.haze);
      gl.uniform1f(UF.uPresence, u.presence ?? 1);
      gl.uniform1i(UF.uScene, 1);
      gl.uniform2f(UF.uFrame, canvas.width, canvas.height);
      gl.uniform3f(UF.uTint, u.tint[0], u.tint[1], u.tint[2]);
      gl.uniform1f(UF.uLevel, u.level);
      gl.drawArrays(gl.POINTS, 0, u.count);
      gl.disableVertexAttribArray(a0);
      gl.disableVertexAttribArray(a1);
    },
    clear() {
      if (!lost) gl.clear(gl.COLOR_BUFFER_BIT);
    },
    dispose() {
      canvas.removeEventListener('webglcontextlost', handleLost);
      if (!lost) {
        gl.deleteBuffer(flakeBuf);
        gl.deleteBuffer(triBuf);
        for (const t of [coverTex, sceneTex, groundTex]) gl.deleteTexture(t);
        gl.deleteProgram(flakeProg);
        gl.deleteProgram(coverProg);
        gl.getExtension('WEBGL_lose_context')?.loseContext(); // give the context back now
      }
      canvas.width = 0;
      canvas.height = 0;
    },
  };
}

// ── Canvas 2D fallback ─────────────────────────────────────────────────────────────────────

const mod = (a, n) => ((a % n) + n) % n;

/** One flake's position, as the shader computes it, without the eddies (`out` = [x, y, alpha, size, soft]). */
export function flakeAt(f, o, u, out) {
  const z = f[o + 2];
  const par = 0.25 + 0.75 * z;
  const m = 60 * u.scale;
  const sw = u.w + 2 * m;
  const sh = u.h + 2 * m;
  const ph = f[o + 3] * 6.2831853;
  let y = mod(f[o + 1] * sh + u.fall * f[o + 4] * u.scale, sh) - m;
  const sway = Math.sin(u.time * f[o + 6] + ph) * f[o + 5] + Math.sin(u.time * f[o + 6] * 2.3 + ph * 2.7) * f[o + 5] * 0.3;
  let x = mod(f[o] * sw + u.drift * par + sway * u.scale, sw) - m;
  const dx = x - u.pointer[0];
  const dy = y - u.pointer[1];
  const dist = Math.hypot(dx, dy);
  const r = 140 * u.scale;
  if (u.pointer[2] > 0 && dist < r && dist > 0.001) {
    const t = dist / r;
    const k = u.pointer[2] * (1 - t * t * (3 - 2 * t)) * par;
    x += (dx / dist) * k * 36 * u.scale + u.pvel[0] * k * 0.06;
    y += (dy / dist) * k * 36 * u.scale + u.pvel[1] * k * 0.06;
  }
  const soft = z > 0.86 ? Math.min(1, (z - 0.86) / 0.11) : 0;
  // As the shader: each flake fades in or out at its own threshold.
  const t = Math.min(1, Math.max(0, ((u.presence ?? 1) * 1.1 - f[o + 3]) / 0.08));
  out[0] = x;
  out[1] = y;
  out[2] = (0.38 + 0.57 * z) * (1 - u.haze * 0.6 * (1 - z)) * (1 - 0.5 * soft) * t * t * (3 - 2 * t);
  out[3] = f[o + 7] * u.scale;
  out[4] = soft;
  return out;
}

function flakeSprite(soft, rgb) {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const g = c.getContext('2d');
  const col = rgb.map((v) => Math.round(v * 255)).join(',');
  const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, `rgba(${col},${soft ? 0.8 : 1})`);
  grad.addColorStop(soft ? 0.7 : 0.3, `rgba(${col},${soft ? 0.85 : 1})`);
  grad.addColorStop(1, `rgba(${col},0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, 32, 32);
  return c;
}

/** The Canvas 2D renderer: the same scene, drawn from the CPU (used without WebGL). */
export function createCanvasSnow(canvas, flakes) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  let data = flakes;
  let cover = null;
  let glow = null;
  let ground = null;
  let spriteKey = '';
  let sharp = null;
  let soft = null;
  let coverKey = '';
  let coverAt = 0;
  let coverCanvas = null;
  const p = [0, 0, 0, 0, 0];
  let dpr = 1;
  const sky = [0, 0, 0];

  // The lying snow on the cover field's grid (the shader's rule, per texel).
  function paintCover(u) {
    const { w, h } = cover;
    coverCanvas ??= document.createElement('canvas');
    if (coverCanvas.width !== w || coverCanvas.height !== h) {
      coverCanvas.width = w;
      coverCanvas.height = h;
    }
    const cg = coverCanvas.getContext('2d');
    const img = cg.createImageData(w, h);
    const cell = u.w / w;
    for (let y = 0; y < h; y += 1) {
      const cy = ((y + 0.5) / h) * u.h;
      for (let x = 0; x < w; x += 1) {
        const i = (y * w + x) * 4;
        const cx = ((x + 0.5) / w) * u.w;
        const col = Math.min(NCOL - 1, Math.round((cx / u.w) * (NCOL - 1)));
        const depth = ground ? ground[col * 4] / 255 : 0;
        const gy = ground ? ((ground[col * 4 + 1] * 256 + ground[col * 4 + 2]) / 65535) * u.h : u.h;
        const nearG = u.mode > 0.5 ? 0 : 1 - Math.min(1, Math.max(0, (Math.abs(cy - gy) - 6) / 12));
        const T = (u.thick + (u.thickGround * depth - u.thick) * nearG) / cell;
        const c = cover.data;
        if (c[i] === 255) continue;
        const d = (c[i] / 254) * (UP + DOWN) - UP;
        const t = (T * c[i + 1]) / 255;
        if (t < 0.25 || d < -t * 0.55 || d > t) continue;
        glowAt(glow, cx, cy - u.h * 0.04, u.w, u.h, sky);
        const s = snowLight(glow ? sky : u.tint, u.tint, u.level);
        img.data[i] = s[0] * 255;
        img.data[i + 1] = s[1] * 255;
        img.data[i + 2] = s[2] * 255;
        img.data[i + 3] = 245;
      }
    }
    cg.putImageData(img, 0, 0);
  }

  return {
    kind: 'canvas',
    maxTexture: 4096,
    setFlakes(next) {
      data = next;
    },
    setScene(scene) {
      cover = scene.cover;
      glow = scene.glow;
      coverKey = '';
    },
    setGround(bytes) {
      ground = bytes.slice();
      coverKey = '';
    },
    resize(width, height, nextDpr) {
      dpr = nextDpr;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    },
    render(u) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, u.w, u.h);
      // The lying snow (redrawn when it changes, at most twice a second).
      if (cover) {
        const key = `${u.thick.toFixed(1)}|${u.thickGround.toFixed(1)}|${u.mode}|${u.level.toFixed(2)}`;
        const now = performance.now();
        if (key !== coverKey && now - coverAt > 500) {
          coverKey = key;
          coverAt = now;
          paintCover(u);
        }
        if (coverCanvas) {
          ctx.imageSmoothingEnabled = true;
          ctx.drawImage(coverCanvas, 0, 0, u.w, u.h);
        }
      }
      if (u.mode > 0.5 && ground) {
        const path = new Path2D();
        for (let i = 0; i < NCOL; i += 1) {
          const x = (i / (NCOL - 1)) * u.w;
          const y = ((ground[i * 4 + 1] * 256 + ground[i * 4 + 2]) / 65535) * u.h - (ground[i * 4] / 255) * u.thickGround;
          path[i ? 'lineTo' : 'moveTo'](x, y);
        }
        path.lineTo(u.w, u.h);
        path.lineTo(0, u.h);
        path.closePath();
        const s = u.tint.map((v) => Math.round(v * (0.62 + 0.36 * u.level) * 255));
        ctx.fillStyle = `rgb(${s.join(',')})`;
        ctx.fill(path);
      }
      if (u.veil > 0) {
        ctx.fillStyle = `rgba(${u.tint.map((v) => Math.round(v * 230)).join(',')},${u.veil})`;
        ctx.fillRect(0, 0, u.w, u.h);
      }
      // The flakes, in the scene's light.
      const key = u.tint.map((v) => v.toFixed(2)).join() + u.level.toFixed(2);
      if (key !== spriteKey) {
        spriteKey = key;
        const lit = u.tint.map((v) => (0.93 * 0.55 + v * 0.45) * (0.6 + 0.4 * u.level));
        sharp = flakeSprite(false, lit);
        soft = flakeSprite(true, lit);
      }
      for (let i = 0; i < u.count; i += 1) {
        flakeAt(data, i * STRIDE, u, p);
        if (p[2] <= 0.004) continue;
        const s = p[3] * (p[4] > 0.3 ? 1 : 1.2);
        ctx.globalAlpha = p[2];
        ctx.drawImage(p[4] > 0.3 ? soft : sharp, p[0] - s / 2, p[1] - s / 2, s, s);
      }
      ctx.globalAlpha = 1;
    },
    clear() {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    },
    dispose() {
      canvas.width = 0;
      canvas.height = 0;
      if (coverCanvas) {
        coverCanvas.width = 0;
        coverCanvas.height = 0;
      }
    },
  };
}
