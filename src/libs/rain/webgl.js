// The rain's WebGL renderer: everything the rain draws, on its one canvas, in three passes a
// frame, back to front:
//   the sky     one full-screen pass: the overcast's gradient, the two cloud bands (one
//               texture, made once, sampled twice as it drifts) and the lightning's glow, all
//               worked out per pixel
//   the rain    one quad per falling drop (instanced): a streak, its tail fading into its
//               brighter head, its edges smoothed in the shader at any width
//   the glass   one quad per drop on the glass and per drop of a trail (instanced), from one
//               texture
// A frame uploads only the falling drops (16 bytes each, into a buffer made once, through views
// made once) and a few uniforms; nothing is allocated. The look is sprites.js's, the same as the
// Canvas 2D renderer's (draw.js).
//
// Why WebGL: measured on the same page against Canvas 2D (PHASE_01_2_IMPLEMENTATION_REPORT.md),
// it took about 40% less GPU time and about a third less of the GPU process, and its cost stayed
// flat from 300 drops to 3000, where Canvas 2D's grew with the drops and the pixels.
//
// WebGL 1 with ANGLE_instanced_arrays (everywhere WebGL 1 is). Without them, createGLRain returns
// null and the rain draws with Canvas 2D. If the GPU drops the context, `onLost` is called and
// nothing more is drawn here (the engine carries on with Canvas 2D on a new canvas).

import { BANDS, BAND_WIDTH, GLOW, GLOW_ALPHA, GLOW_RECT, HEAD, SKY, STREAKS, defaultMakeCanvas, makeClouds, makeDrop, packGlass, release } from './sprites.js';

const PRECISION = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
`;

const SKY_VERT = `
attribute vec2 aPos;
varying vec2 vUV; // 0–1 across and down the screen
void main() {
  vUV = vec2(0.5 + 0.5 * aPos.x, 0.5 - 0.5 * aPos.y);
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const SKY_FRAG = `${PRECISION}
varying vec2 vUV;
uniform vec2 uRes;          // the screen, CSS px
uniform float uOvercast;    // 0–1
uniform float uClouds;      // bands: 0, 1 or 2
uniform vec2 uCloudLeft;    // each band's left edge, px, in [-band width, 0)
uniform float uCloudAlpha;
uniform float uFlash;       // the lightning's brightness × its alpha
uniform float uFlashX;
uniform sampler2D uCloud;
uniform vec4 uSkyAt;        // the gradient's stops (0 top – 1 bottom)
uniform vec4 uSky0;
uniform vec4 uSky1;
uniform vec4 uSky2;
uniform vec4 uSky3;
uniform vec3 uGlowAt;       // the glow's stops (0 middle – 1 edge)
uniform vec4 uGlow0;
uniform vec4 uGlow1;
uniform vec4 uGlow2;
uniform vec4 uBand0;        // height, top, alpha, mirrored
uniform vec4 uBand1;
uniform vec3 uGlowRect;     // width, height, top (of the screen)
uniform float uBandWidth;   // of the screen's width

vec4 over(vec4 src, vec4 dst) { return src + dst * (1.0 - src.a); }
vec4 premul(vec4 c) { return vec4(c.rgb * c.a, c.a); }

vec4 sky(float y) {
  if (y < uSkyAt.y) return mix(uSky0, uSky1, clamp((y - uSkyAt.x) / (uSkyAt.y - uSkyAt.x), 0.0, 1.0));
  if (y < uSkyAt.z) return mix(uSky1, uSky2, (y - uSkyAt.y) / (uSkyAt.z - uSkyAt.y));
  return mix(uSky2, uSky3, clamp((y - uSkyAt.z) / (uSkyAt.w - uSkyAt.z), 0.0, 1.0));
}

// A cloud band at this pixel (premultiplied), the sprite repeating across, mirrored or not.
vec4 band(vec2 px, float left, vec4 b) {
  float v = (px.y - b.y * uRes.y) / (b.x * uRes.y);
  if (v < 0.0 || v > 1.0) return vec4(0.0);
  float u = fract((px.x - left) / (uRes.x * uBandWidth));
  if (b.w > 0.5) u = 1.0 - u;
  return texture2D(uCloud, vec2(u, v)) * (uCloudAlpha * b.z);
}

void main() {
  vec2 px = vUV * uRes;
  vec4 c = vec4(0.0);
  if (uOvercast > 0.0) {
    c = premul(sky(vUV.y)) * uOvercast;
    if (uClouds > 1.5) c = over(band(px, uCloudLeft.y, uBand1), c);
    if (uClouds > 0.5) c = over(band(px, uCloudLeft.x, uBand0), c);
  }
  if (uFlash > 0.0) {
    vec2 size = uRes * uGlowRect.xy;
    vec2 middle = vec2(uFlashX * uRes.x, (uGlowRect.z + 0.5) * size.y);
    float d = length((px - middle) / (0.5 * size));
    vec4 g = d < uGlowAt.y ? mix(uGlow0, uGlow1, d / uGlowAt.y) : mix(uGlow1, uGlow2, clamp((d - uGlowAt.y) / (uGlowAt.z - uGlowAt.y), 0.0, 1.0));
    c = over(premul(g) * uFlash, c);
  }
  gl_FragColor = c;
}`;

const RAIN_VERT = `
attribute vec2 aCorner;  // x: side (-1, 1); y: along (0 the tail's end, 1 the drop)
attribute vec4 aDrop;    // the drop (CSS px), the streak's length (px), its depth (0, 1, 2)
uniform vec2 uRes;
uniform float uDpr;
uniform vec3 uSlant;     // sideways travel per px fallen, at each depth
uniform vec3 uHalf;      // half the streak's width, CSS px, at each depth
uniform vec3 uTail;      // the tail's alpha, at each depth
uniform vec3 uHead;      // the head's alpha, at each depth
uniform vec3 uColor0;
uniform vec3 uColor1;
uniform vec3 uColor2;
varying float vAlong;
varying float vAcross;   // device px from the streak's middle
varying float vHalf;     // device px
varying float vTail;
varying float vHead;
varying vec3 vColor;
void main() {
  float d = aDrop.w;
  float slant = d < 0.5 ? uSlant.x : (d < 1.5 ? uSlant.y : uSlant.z);
  float hw = d < 0.5 ? uHalf.x : (d < 1.5 ? uHalf.y : uHalf.z);
  vTail = d < 0.5 ? uTail.x : (d < 1.5 ? uTail.y : uTail.z);
  vHead = d < 0.5 ? uHead.x : (d < 1.5 ? uHead.y : uHead.z);
  vColor = d < 0.5 ? uColor0 : (d < 1.5 ? uColor1 : uColor2);
  vec2 head = aDrop.xy;
  vec2 tail = head - vec2(slant, 1.0) * aDrop.z;
  vec2 dir = normalize(vec2(slant, 1.0));
  vec2 across = vec2(dir.y, -dir.x);
  float pad = hw + 0.75 / uDpr; // room for the smoothed edge
  vec2 p = mix(tail, head, aCorner.y) + across * (aCorner.x * pad);
  vAlong = aCorner.y;
  vAcross = aCorner.x * pad * uDpr;
  vHalf = hw * uDpr;
  vec2 c = p / uRes * 2.0 - 1.0;
  gl_Position = vec4(c.x, -c.y, 0.0, 1.0);
}`;

const RAIN_FRAG = `
precision mediump float;
varying float vAlong;
varying float vAcross;
varying float vHalf;
varying float vTail;
varying float vHead;
varying vec3 vColor;
uniform float uAlpha;
uniform float uHeadAt;   // where along the streak its head begins
void main() {
  float cover = clamp(vHalf + 0.5 - abs(vAcross), 0.0, 1.0);
  float a = mix(vTail, vHead, smoothstep(uHeadAt - 0.08, uHeadAt + 0.08, vAlong)) * smoothstep(0.0, 0.18, vAlong);
  a *= cover * uAlpha;
  gl_FragColor = vec4(vColor * a, a);
}`;

const GLASS_VERT = `
attribute vec2 aCorner;
attribute vec4 aDrop;    // x, y, radius (CSS px), alpha
uniform vec2 uRes;
varying vec2 vUV;
varying float vA;
void main() {
  vec2 uv = vec2(aCorner.x * 0.5 + 0.5, aCorner.y);
  vec2 p = aDrop.xy + (uv * 2.0 - 1.0) * aDrop.z;
  vUV = uv;
  vA = aDrop.w;
  vec2 c = p / uRes * 2.0 - 1.0;
  gl_Position = vec4(c.x, -c.y, 0.0, 1.0);
}`;

const GLASS_FRAG = `
precision mediump float;
varying vec2 vUV;
varying float vA;
uniform sampler2D uDrop;
uniform float uAlpha;
void main() {
  gl_FragColor = texture2D(uDrop, vUV) * (vA * uAlpha);
}`;

const CHUNK = 128; // drops: the upload views come in steps of this many

function compile(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(`The rain’s shader didn’t compile: ${log}`);
  }
  return sh;
}

// A program with its attributes where every pass expects them: 0 the corner (or the sky's
// triangle), 1 the drop.
function program(gl, vs, fs) {
  const prog = gl.createProgram();
  const v = compile(gl, gl.VERTEX_SHADER, vs);
  const f = compile(gl, gl.FRAGMENT_SHADER, fs);
  gl.attachShader(prog, v);
  gl.attachShader(prog, f);
  gl.bindAttribLocation(prog, 0, vs.includes('aPos') ? 'aPos' : 'aCorner');
  if (vs.includes('aDrop')) gl.bindAttribLocation(prog, 1, 'aDrop');
  gl.linkProgram(prog);
  gl.deleteShader(v);
  gl.deleteShader(f);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog);
    gl.deleteProgram(prog);
    throw new Error(`The rain’s shaders didn’t link: ${log}`);
  }
  return prog;
}

const locations = (gl, prog, names) => Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(prog, n)]));
const unit = (rgb, a) => [rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, a];
// A cloud band's left edge, `x` px drifted right, wrapping round every band's width: in
// [-width, 0), so the shader's numbers stay small however long it rains.
const bandLeft = (x, width) => (((x % width) + width) % width) - width;

/**
 * The falling drops, packed for drawing: [x, y, length, depth] each, into `out`, leaving out
 * those not falling and those off the screen (`vh` tall). Returns how many.
 */
export function packRain(rain, out, vh) {
  const { x, y, len, live, depth } = rain;
  const n = Math.min(rain.high, out.length >> 2);
  let k = 0;
  for (let i = 0; i < n; i += 1) {
    if (!live[i]) continue;
    const hy = y[i];
    if (hy < 0 || hy - len[i] > vh) continue;
    const o = k * 4;
    out[o] = x[i];
    out[o + 1] = hy;
    out[o + 2] = len[i];
    out[o + 3] = depth[i];
    k += 1;
  }
  return k;
}

/**
 * The WebGL renderer on `canvas`, or null when WebGL (with instancing) isn't available or won't
 * work (its shaders won't build, say): then the context it got is given back at once. `drops`:
 * the most falling drops it will be given (rainfall's capacity); `glass`: the most drops and
 * trail drops on the glass. `onLost` is called if the GPU drops the context.
 */
export function createGLRain(canvas, options = {}) {
  let gl;
  try {
    gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false, powerPreference: 'low-power' });
  } catch {
    gl = null;
  }
  if (!gl) return null;
  let renderer = null;
  try {
    renderer = build(gl, canvas, options);
  } catch (err) {
    console.warn('[rain] WebGL isn’t usable here; drawing with Canvas 2D.', err);
  }
  if (!renderer) gl.getExtension('WEBGL_lose_context')?.loseContext();
  return renderer;
}

function build(gl, canvas, { drops = 1024, glass = 128, makeCanvas = defaultMakeCanvas, seed = 9, onLost } = {}) {
  const inst = gl.getExtension('ANGLE_instanced_arrays');
  if (!inst) return null; // WebGL without instancing: rare, and Canvas 2D draws it as well

  const skyProg = program(gl, SKY_VERT, SKY_FRAG);
  const rainProg = program(gl, RAIN_VERT, RAIN_FRAG);
  const glassProg = program(gl, GLASS_VERT, GLASS_FRAG);
  const US = locations(gl, skyProg, ['uRes', 'uOvercast', 'uClouds', 'uCloudLeft', 'uCloudAlpha', 'uFlash', 'uFlashX', 'uCloud', 'uSkyAt', 'uSky0', 'uSky1', 'uSky2', 'uSky3', 'uGlowAt', 'uGlow0', 'uGlow1', 'uGlow2', 'uBand0', 'uBand1', 'uGlowRect', 'uBandWidth']);
  const UR = locations(gl, rainProg, ['uRes', 'uDpr', 'uSlant', 'uHalf', 'uTail', 'uHead', 'uColor0', 'uColor1', 'uColor2', 'uAlpha', 'uHeadAt']);
  const UG = locations(gl, glassProg, ['uRes', 'uDrop', 'uAlpha']);

  // ── Buffers: the sky's triangle, a quad's corners, and the drops (sized once) ──
  const triBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, triBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const cornerBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, cornerBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, 0, 1, 0, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const dropData = new Float32Array(Math.max(1, drops) * 4);
  const dropBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, dropBuf);
  gl.bufferData(gl.ARRAY_BUFFER, dropData.byteLength, gl.DYNAMIC_DRAW);
  const glassData = new Float32Array(Math.max(1, glass) * 4);
  const glassBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, glassBuf);
  gl.bufferData(gl.ARRAY_BUFFER, glassData.byteLength, gl.DYNAMIC_DRAW);
  // Views over the start of each array, made as they're first needed: uploading n drops sends
  // the smallest view that holds them, never a new one.
  const views = (data) => {
    const made = [];
    return (n) => {
      const k = Math.ceil(n / CHUNK);
      if (!made[k]) made[k] = data.subarray(0, Math.min(data.length, k * CHUNK * 4));
      return made[k];
    };
  };
  const dropView = views(dropData);
  const glassView = views(glassData);

  // ── Textures: the cloud band (repeating across) and a drop on the glass ──
  const texture = (source, repeat) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  const cloudSprite = makeClouds(makeCanvas, seed);
  const dropSprite = makeDrop(makeCanvas);
  const cloudTex = texture(cloudSprite, true);
  const dropTex = texture(dropSprite, false);
  release(cloudSprite); // on the GPU now
  release(dropSprite);

  // ── What doesn't change: the look, set once ──
  gl.useProgram(skyProg);
  gl.uniform4f(US.uSkyAt, SKY[0][0], SKY[1][0], SKY[2][0], SKY[3][0]);
  for (let k = 0; k < 4; k += 1) gl.uniform4f(US[`uSky${k}`], ...unit(SKY[k][1], SKY[k][2]));
  gl.uniform3f(US.uGlowAt, GLOW[0][0], GLOW[1][0], GLOW[2][0]);
  for (let k = 0; k < 3; k += 1) gl.uniform4f(US[`uGlow${k}`], ...unit(GLOW[k][1], GLOW[k][2]));
  gl.uniform4f(US.uBand0, BANDS[0].height, BANDS[0].top, BANDS[0].alpha, BANDS[0].mirrored ? 1 : 0);
  gl.uniform4f(US.uBand1, BANDS[1].height, BANDS[1].top, BANDS[1].alpha, BANDS[1].mirrored ? 1 : 0);
  gl.uniform3f(US.uGlowRect, GLOW_RECT.width, GLOW_RECT.height, GLOW_RECT.top);
  gl.uniform1f(US.uBandWidth, BAND_WIDTH);
  gl.uniform1i(US.uCloud, 0);
  gl.useProgram(rainProg);
  gl.uniform3f(UR.uHalf, STREAKS[0].width / 2, STREAKS[1].width / 2, STREAKS[2].width / 2);
  gl.uniform3f(UR.uTail, STREAKS[0].tail, STREAKS[1].tail, STREAKS[2].tail);
  gl.uniform3f(UR.uHead, STREAKS[0].head, STREAKS[1].head, STREAKS[2].head);
  for (let k = 0; k < 3; k += 1) gl.uniform3f(UR[`uColor${k}`], ...unit(STREAKS[k].rgb, 1).slice(0, 3));
  gl.uniform1f(UR.uHeadAt, 1 - HEAD);
  gl.useProgram(glassProg);
  gl.uniform1i(UG.uDrop, 0);

  gl.disable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); // premultiplied
  gl.clearColor(0, 0, 0, 0);
  gl.activeTexture(gl.TEXTURE0);

  let vw = 1;
  let vh = 1;
  let lost = false;
  let disposed = false;
  const handleLost = (e) => {
    e.preventDefault?.();
    if (lost) return;
    lost = true;
    onLost?.();
  };
  canvas.addEventListener('webglcontextlost', handleLost);

  // The quad's corners at 0, a drop's own data at 1 (one per instance).
  function quads(buf, data) {
    gl.bindBuffer(gl.ARRAY_BUFFER, cornerBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);
    inst.vertexAttribDivisorANGLE(1, 1);
  }
  function endQuads() {
    inst.vertexAttribDivisorANGLE(1, 0);
    gl.disableVertexAttribArray(1);
  }

  return {
    kind: 'webgl',
    /** The screen's size (CSS px) and the pixel ratio to draw at. */
    resize(w, h, ratio = 1) {
      vw = w;
      vh = h;
      canvas.width = Math.max(1, Math.round(w * ratio));
      canvas.height = Math.max(1, Math.round(h * ratio));
      if (!lost && !disposed) gl.viewport(0, 0, canvas.width, canvas.height);
    },
    /** Draws a frame of `scene` (as draw.js's render). */
    render(scene) {
      if (lost || disposed) return;
      gl.clear(gl.COLOR_BUFFER_BIT);
      const overcast = scene.overcast > 0.002 ? Math.min(1, scene.overcast) : 0;
      const flash = scene.flash > 0.002 ? Math.min(1, scene.flash) * GLOW_ALPHA : 0;
      if (overcast > 0 || flash > 0) {
        gl.useProgram(skyProg);
        gl.bindBuffer(gl.ARRAY_BUFFER, triBuf);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        gl.bindTexture(gl.TEXTURE_2D, cloudTex);
        const bandW = vw * BAND_WIDTH;
        gl.uniform2f(US.uRes, vw, vh);
        gl.uniform1f(US.uOvercast, overcast);
        gl.uniform1f(US.uClouds, scene.clouds);
        gl.uniform2f(US.uCloudLeft, bandLeft(scene.cloudX[0], bandW), bandLeft(scene.cloudX[1], bandW));
        gl.uniform1f(US.uCloudAlpha, scene.cloudAlpha);
        gl.uniform1f(US.uFlash, flash);
        gl.uniform1f(US.uFlashX, scene.flashX);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      const rain = scene.rain;
      if (rain && scene.rainAlpha > 0.002 && rain.high > 0) {
        const n = packRain(rain, dropData, vh);
        if (n > 0) {
          gl.useProgram(rainProg);
          quads(dropBuf, dropView(n));
          gl.uniform2f(UR.uRes, vw, vh);
          gl.uniform1f(UR.uDpr, canvas.width / vw);
          gl.uniform3f(UR.uSlant, rain.slant(0), rain.slant(1), rain.slant(2));
          gl.uniform1f(UR.uAlpha, Math.min(1, scene.rainAlpha));
          inst.drawArraysInstancedANGLE(gl.TRIANGLE_STRIP, 0, 4, n);
          endQuads();
        }
      }
      if (scene.glass && scene.glassAlpha > 0.002) {
        const n = packGlass(scene.glass, glassData);
        if (n > 0) {
          gl.useProgram(glassProg);
          gl.bindTexture(gl.TEXTURE_2D, dropTex);
          quads(glassBuf, glassView(n));
          gl.uniform2f(UG.uRes, vw, vh);
          gl.uniform1f(UG.uAlpha, Math.min(1, scene.glassAlpha));
          inst.drawArraysInstancedANGLE(gl.TRIANGLE_STRIP, 0, 4, n);
          endQuads();
        }
      }
    },
    /** Nothing on the canvas. */
    clear() {
      if (!lost && !disposed) gl.clear(gl.COLOR_BUFFER_BIT);
    },
    /** Gives the context back now (not when it's garbage collected), and the canvas's pixels. */
    dispose() {
      if (disposed) return;
      disposed = true;
      canvas.removeEventListener('webglcontextlost', handleLost);
      if (!lost) {
        for (const b of [triBuf, cornerBuf, dropBuf, glassBuf]) gl.deleteBuffer(b);
        for (const t of [cloudTex, dropTex]) gl.deleteTexture(t);
        for (const p of [skyProg, rainProg, glassProg]) gl.deleteProgram(p);
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      }
      release(canvas);
    },
  };
}
