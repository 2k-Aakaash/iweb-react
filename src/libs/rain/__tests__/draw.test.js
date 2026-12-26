// The rain's Canvas 2D renderer (draw.js) on a context that keeps every call with the alpha it was
// made at: the lightning stays faint at its brightest, only what the scene has is drawn, and a
// frame never resizes the canvas.
import { describe, expect, it } from 'vitest';
import { createRainRenderer } from '../draw.js';
import { GLOW_ALPHA } from '../sprites.js';
import { createRainfall } from '../rainfall.js';
import { createGlass } from '../glass.js';
import { fakeSpriteCanvas } from './fakeGL.js';

const VW = 1440;
const VH = 900;

function recordingContext() {
  const log = [];
  const gradient = () => ({ addColorStop() {} });
  const ctx = { log, globalAlpha: 1, lineWidth: 1, lineCap: 'butt', strokeStyle: '', fillStyle: '', createLinearGradient: gradient, createRadialGradient: gradient };
  for (const name of ['save', 'restore', 'translate', 'scale', 'setTransform', 'fillRect', 'clearRect', 'beginPath', 'moveTo', 'lineTo', 'stroke', 'fill', 'arc', 'drawImage']) {
    ctx[name] = () => log.push({ name, alpha: ctx.globalAlpha });
  }
  return ctx;
}

function make() {
  const ctx = recordingContext();
  const canvas = { width: 0, height: 0, getContext: (kind) => (kind === '2d' ? ctx : null) };
  const renderer = createRainRenderer(canvas, { makeCanvas: fakeSpriteCanvas, glassCapacity: 14 * 7 });
  renderer.resize(VW, VH, 1);
  return { ctx, canvas, renderer };
}

const calls = (ctx, name) => ctx.log.filter((c) => c.name === name);

// A scene as the engine makes it (engine.js: compose).
function sceneWith({ drops = 300, glass = true, overcast = 0.8, flash = 0 } = {}) {
  const rain = createRainfall(2000);
  rain.resize(VW, VH);
  if (drops) rain.fill(drops, 0.1);
  let g = null;
  if (glass) {
    g = createGlass(14);
    g.resize(VW, VH, 1);
    for (let t = 0; t < 30; t += 0.25) g.step(0.25, { count: 14, wet: 0.8 });
  }
  return { overcast, clouds: overcast > 0 ? 2 : 0, cloudX: [5000, -300], cloudAlpha: overcast, flash, flashX: 0.4, rain: drops ? rain : null, rainAlpha: 1, glass: g, glassAlpha: 1 };
}

describe('the rain’s Canvas 2D renderer', () => {
  it('draws lightning as a faint glow, even at its brightest', () => {
    expect(GLOW_ALPHA).toBeLessThanOrEqual(0.13);
    const { ctx, renderer } = make();
    renderer.render(sceneWith({ drops: 0, glass: false, overcast: 0, flash: 1 }));
    const glow = calls(ctx, 'drawImage');
    expect(glow).toHaveLength(1); // the glow, and nothing else
    expect(glow[0].alpha).toBeCloseTo(GLOW_ALPHA);
    ctx.log.length = 0;
    renderer.render(sceneWith({ drops: 0, glass: false, overcast: 0, flash: 7 })); // never brighter
    expect(calls(ctx, 'drawImage')[0].alpha).toBeLessThanOrEqual(GLOW_ALPHA);
    expect(ctx.globalAlpha).toBe(1); // left as it found it
  });

  it('draws only what the scene has: no sky without an overcast, no glow without a flash', () => {
    const { ctx, renderer } = make();
    ctx.log.length = 0; // (sized)
    renderer.render(sceneWith({ drops: 0, glass: false, overcast: 0, flash: 0 }));
    expect(ctx.log.map((c) => c.name)).toEqual(['clearRect']);
    ctx.log.length = 0;
    renderer.render(sceneWith());
    expect(calls(ctx, 'fillRect')).toHaveLength(1); // the overcast, in one fill
    expect(calls(ctx, 'stroke').length).toBeGreaterThan(0); // the rain
    expect(calls(ctx, 'drawImage').length).toBeGreaterThan(4); // two cloud bands of two copies, and the drops on the glass
    ctx.log.length = 0;
    renderer.render(sceneWith({ overcast: 0 }));
    expect(calls(ctx, 'fillRect')).toHaveLength(0);
    expect(calls(ctx, 'stroke').length).toBeGreaterThan(0);
  });

  it('never resizes in a frame: the canvas and its transform change only when the screen does', () => {
    const { ctx, canvas, renderer } = make();
    expect(calls(ctx, 'setTransform')).toHaveLength(1);
    const scene = sceneWith();
    for (let k = 0; k < 30; k += 1) renderer.render(scene);
    expect(calls(ctx, 'setTransform')).toHaveLength(1);
    expect([canvas.width, canvas.height]).toEqual([VW, VH]);
    renderer.resize(1000, 700, 1.25);
    expect(calls(ctx, 'setTransform')).toHaveLength(2);
    expect([canvas.width, canvas.height]).toEqual([1250, 875]);
  });
});
