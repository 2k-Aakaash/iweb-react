// The rain's Canvas 2D renderer, where WebGL isn't available (or the GPU dropped it): the same
// scene as webgl.js, on the rain's one canvas, drawn each frame back to front:
//   the overcast   one fill of a cached vertical gradient (sprites.js: SKY)
//   the clouds     the cloud sprite, drawn once at low resolution (soft without any blur filter)
//                  and stretched over the sky: the fainter, mirrored band behind, then the front
//   lightning      now and then a soft glow in the clouds (one pre-drawn sprite)
//   the rain       for each depth, two strokes: the streaks' fainter tails, then their brighter
//                  heads, so a drop reads as moving without a gradient per drop
//   the glass      the drops on the glass and their trails, each one pre-drawn sprite
//
// Everything that's expensive to make (gradients, sprites, colour strings) is made once; a frame
// allocates nothing. Measured, Canvas 2D costs more than WebGL for the same rain, and more as
// the drops and pixels grow (PHASE_01_2_IMPLEMENTATION_REPORT.md), so its quality profiles have
// fewer drops, at the screen's CSS pixels (quality.js: CANVAS_PROFILES).

import { BANDS, BAND_WIDTH, GLOW_ALPHA, GLOW_RECT, HEAD, SKY, STREAKS, defaultMakeCanvas, makeClouds, makeDrop, makeGlow, packGlass, release, rgba } from './sprites.js';

const STYLES = STREAKS.map((s) => Object.freeze({ width: s.width, tail: rgba(s.rgb, s.tail), head: rgba(s.rgb, s.head) }));

/**
 * `canvas`: the rain's canvas (engine.js makes and places it). `makeCanvas(w, h)`: makes the
 * offscreen canvases the sprites are drawn on (tests give a fake). Throws if there's no 2D
 * context to be had.
 */
export function createRainRenderer(canvas, { makeCanvas = defaultMakeCanvas, seed = 9, glassCapacity = 128 } = {}) {
  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) throw new Error('There’s no 2D canvas to draw the rain on.');
  const clouds = makeClouds(makeCanvas, seed);
  const drop = makeDrop(makeCanvas);
  const glow = makeGlow(makeCanvas);
  const glassDrops = new Float32Array(glassCapacity * 4);
  let vw = 1;
  let vh = 1;
  let dpr = 1;
  let sky = null; // the overcast's gradient (it depends on the screen's height)
  let disposed = false;

  function makeSky() {
    const g = ctx.createLinearGradient(0, 0, 0, vh);
    for (const [at, rgb, a] of SKY) g.addColorStop(at, rgba(rgb, a));
    return g;
  }

  // The streaks at depth `d`: the tails (from the streak's end to where its head begins), or
  // the heads (from there to the drop).
  function strokeDepth(rain, d, heads) {
    const { x, y, len, live, depth } = rain;
    const n = rain.high;
    const slant = rain.slant(d);
    const style = STYLES[d];
    ctx.beginPath();
    let any = false;
    for (let i = 0; i < n; i += 1) {
      if (!live[i] || depth[i] !== d) continue;
      const l = len[i];
      const hx = x[i];
      const hy = y[i];
      if (hy < 0 || hy - l > vh) continue;
      const split = l * HEAD;
      if (heads) {
        ctx.moveTo(hx - slant * split, hy - split);
        ctx.lineTo(hx, hy);
      } else {
        ctx.moveTo(hx - slant * l, hy - l);
        ctx.lineTo(hx - slant * split, hy - split);
      }
      any = true;
    }
    if (!any) return;
    ctx.lineWidth = style.width;
    ctx.strokeStyle = heads ? style.head : style.tail;
    ctx.stroke();
  }

  // Each band is two copies of the cloud sprite side by side, `cloudX[k]` px further right than
  // where it began, wrapping round; the one behind first.
  function drawClouds(scene) {
    const bandW = vw * BAND_WIDTH;
    for (let k = Math.min(scene.clouds, BANDS.length) - 1; k >= 0; k -= 1) {
      const band = BANDS[k];
      const h = vh * band.height;
      const top = vh * band.top;
      const alpha = scene.cloudAlpha * band.alpha;
      if (alpha <= 0.002) continue;
      const left = (((scene.cloudX[k] % bandW) + bandW) % bandW) - bandW; // in [-bandW, 0)
      ctx.globalAlpha = alpha;
      if (band.mirrored) {
        // Mirrored, a copy's left edge is drawn at -(its right edge).
        ctx.save();
        ctx.scale(-1, 1);
        ctx.drawImage(clouds, -(left + bandW), top, bandW, h);
        ctx.drawImage(clouds, -(left + 2 * bandW), top, bandW, h);
        ctx.restore();
      } else {
        ctx.drawImage(clouds, left, top, bandW, h);
        ctx.drawImage(clouds, left + bandW, top, bandW, h);
      }
    }
  }

  function drawGlass(glass, alpha) {
    const n = packGlass(glass, glassDrops);
    for (let k = 0; k < n; k += 1) {
      const o = k * 4;
      const s = glassDrops[o + 2];
      ctx.globalAlpha = glassDrops[o + 3] * alpha;
      ctx.drawImage(drop, glassDrops[o] - s, glassDrops[o + 1] - s, s * 2, s * 2);
    }
  }

  return {
    kind: 'canvas',
    /** The screen's size (CSS px) and the pixel ratio to draw at. */
    resize(w, h, ratio = 1) {
      vw = w;
      vh = h;
      dpr = ratio;
      canvas.width = Math.max(1, Math.round(vw * dpr));
      canvas.height = Math.max(1, Math.round(vh * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.lineCap = 'butt';
      sky = makeSky();
    },
    /**
     * Draws a frame. `scene` (engine.js, one object reused every frame):
     *   overcast     the overcast's strength, 0–1 (0: none)
     *   clouds       how many cloud bands (0–2); cloudX: [px, px] how far each has drifted
     *                right; cloudAlpha: 0–1
     *   flash        lightning's brightness, 0–1; flashX: where, 0–1
     *   rain         the rainfall (rainfall.js), or null; rainAlpha: 0–1
     *   glass        the drops on the glass (glass.js), or null; glassAlpha: 0–1
     */
    render(scene) {
      if (disposed) return;
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, vw, vh);
      if (scene.overcast > 0.002) {
        ctx.globalAlpha = Math.min(1, scene.overcast);
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, vw, vh);
        if (scene.clouds > 0) drawClouds(scene);
      }
      if (scene.flash > 0.002) {
        ctx.globalAlpha = Math.min(1, scene.flash) * GLOW_ALPHA;
        const w = vw * GLOW_RECT.width;
        const h = vh * GLOW_RECT.height;
        ctx.drawImage(glow, scene.flashX * vw - w / 2, h * GLOW_RECT.top, w, h);
      }
      const rain = scene.rain;
      if (rain && scene.rainAlpha > 0.002 && rain.high > 0) {
        ctx.globalAlpha = Math.min(1, scene.rainAlpha);
        for (let d = 0; d < 3; d += 1) {
          strokeDepth(rain, d, false);
          strokeDepth(rain, d, true);
        }
      }
      if (scene.glass && scene.glassAlpha > 0.002) drawGlass(scene.glass, Math.min(1, scene.glassAlpha));
      ctx.globalAlpha = 1;
    },
    /** Nothing on the canvas. */
    clear() {
      if (disposed) return;
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, vw, vh);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const c of [clouds, drop, glow]) release(c);
      release(canvas);
    },
  };
}
