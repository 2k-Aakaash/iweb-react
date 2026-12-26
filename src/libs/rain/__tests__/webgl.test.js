// The rain's WebGL renderer (webgl.js) on a fake context (fakeGL.js): when it can't be had, what
// a frame draws, that a frame allocates nothing, a lost context, and giving the context back.
// And the packing both renderers share (sprites.js: packGlass).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createGLRain, packRain } from '../webgl.js';
import { BAND_WIDTH, GLOW_ALPHA, packGlass } from '../sprites.js';
import { createRainfall } from '../rainfall.js';
import { createGlass } from '../glass.js';
import { fakeGL, fakeSpriteCanvas } from './fakeGL.js';

const VW = 1440;
const VH = 900;

function glCanvas(gl) {
  const handlers = {};
  const c = {
    width: 0,
    height: 0,
    asked: [],
    getContext: (kind, attrs) => {
      c.asked.push({ kind, attrs });
      return kind === 'webgl' ? gl : null;
    },
    addEventListener: (type, fn) => {
      handlers[type] = fn;
    },
    removeEventListener: (type, fn) => {
      if (handlers[type] === fn) delete handlers[type];
    },
    fire: (type) => handlers[type]?.({ preventDefault() {} }),
    get handlers() {
      return Object.keys(handlers);
    },
  };
  return c;
}

const make = (gl = fakeGL(), o = {}) => {
  const canvas = glCanvas(gl);
  const renderer = createGLRain(canvas, { makeCanvas: fakeSpriteCanvas, drops: 2000, glass: 14 * 7, ...o });
  return { gl, canvas, renderer };
};

// A scene as the engine makes it: some rain, some drops on the glass, an overcast sky.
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
  return { overcast, clouds: 2, cloudX: [5000, -300], cloudAlpha: overcast, flash, flashX: 0.4, rain: drops ? rain : null, rainAlpha: 1, glass: g, glassAlpha: 1 };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('packing the drops for drawing', () => {
  it('packs only the falling drops on the screen, four numbers each, within the space it has', () => {
    const rain = createRainfall(100);
    rain.resize(VW, VH);
    rain.fill(60, 0);
    rain.y[0] = -5; // above the screen
    rain.y[1] = VH + rain.len[1] + 5; // below it
    rain.live[2] = 0; // not falling
    const out = new Float32Array(100 * 4);
    const n = packRain(rain, out, VH);
    expect(n).toBe(57);
    for (let k = 0; k < n; k += 1) {
      expect(out[k * 4 + 1]).toBeGreaterThanOrEqual(0);
      expect([0, 1, 2]).toContain(out[k * 4 + 3]);
    }
    expect(out[0]).toBe(rain.x[3]); // the first packed is the first that shows
    expect(packRain(rain, new Float32Array(10 * 4), VH)).toBeLessThanOrEqual(10);
  });

  it('packs the drops on the glass and their trails, fainter as a trail dries', () => {
    const glass = createGlass(14);
    glass.resize(VW, VH, 1);
    for (let t = 0; t < 240; t += 0.1) glass.step(0.1, { count: 14, wet: 0.8 });
    const out = new Float32Array((glass.capacity + glass.trail.capacity) * 4);
    const n = packGlass(glass, out);
    const trails = [...glass.trail.life].filter((l) => l > 0).length;
    expect(n).toBeGreaterThan(trails);
    expect(n).toBeLessThanOrEqual(glass.capacity + glass.trail.capacity);
    for (let k = 0; k < n; k += 1) {
      expect(out[k * 4 + 2]).toBeGreaterThan(0); // a radius
      expect(out[k * 4 + 3]).toBeGreaterThan(0); // an alpha…
      expect(out[k * 4 + 3]).toBeLessThanOrEqual(1);
    }
  });
});

describe('the rain’s WebGL renderer', () => {
  it('is there only where WebGL with instancing is, and gives back a context it can’t use', () => {
    expect(createGLRain(glCanvas(null))).toBeNull();
    expect(createGLRain({ getContext: () => { throw new Error('blocked'); } })).toBeNull();
    const plain = fakeGL({ instancing: false });
    expect(make(plain).renderer).toBeNull();
    expect(plain.lost).toBe(true); // given back at once, not when it's collected
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const broken = fakeGL({ compiles: false });
    expect(make(broken).renderer).toBeNull();
    expect(broken.lost).toBe(true);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('asks for a light context: no depth, stencil or antialiasing, premultiplied, low power', () => {
    const { canvas, renderer } = make();
    expect(renderer.kind).toBe('webgl');
    expect(canvas.asked[0]).toEqual({ kind: 'webgl', attrs: expect.objectContaining({ alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false, powerPreference: 'low-power' }) });
    renderer.dispose();
  });

  it('draws a frame in three passes: the sky, then one instance per falling drop, then the glass', () => {
    const { gl, canvas, renderer } = make();
    renderer.resize(VW, VH, 1.25);
    expect([canvas.width, canvas.height]).toEqual([1800, 1125]);
    const scene = sceneWith({ drops: 300 });
    renderer.render(scene);
    expect(gl.draws).toHaveLength(3);
    expect(gl.draws[0]).toMatchObject({ kind: 'arrays', count: 3 }); // the sky: one triangle over the screen
    expect(gl.draws[1]).toMatchObject({ kind: 'instanced', count: 4, instances: packRain(scene.rain, new Float32Array(8000), VH) });
    expect(gl.draws[1].instances).toBeGreaterThan(250);
    expect(gl.draws[2]).toMatchObject({ kind: 'instanced', count: 4 });
    expect(gl.uniforms.uDpr).toEqual([1.25]);
    // The clouds' left edges stay within a band's width, however far they've drifted.
    const [a, b] = gl.uniforms.uCloudLeft;
    for (const left of [a, b]) {
      expect(left).toBeGreaterThanOrEqual(-VW * BAND_WIDTH);
      expect(left).toBeLessThan(0);
    }
    renderer.dispose();
  });

  it('draws only what the scene has', () => {
    const { gl, renderer } = make();
    renderer.resize(VW, VH, 1);
    renderer.render(sceneWith({ drops: 300, glass: false, overcast: 0 }));
    expect(gl.draws.map((d) => d.kind)).toEqual(['instanced']); // no sky, no glass
    gl.draws.length = 0;
    renderer.render(sceneWith({ drops: 0, glass: false, overcast: 0, flash: 0.8 }));
    expect(gl.draws.map((d) => d.kind)).toEqual(['arrays']); // lightning alone is drawn in the sky's pass
    expect(gl.uniforms.uOvercast).toEqual([0]);
    gl.draws.length = 0;
    renderer.render(sceneWith({ drops: 0, glass: false, overcast: 0 }));
    expect(gl.draws).toEqual([]);
    expect(gl.calls.clear).toBe(3); // each frame starts clear
    renderer.dispose();
  });

  it('draws lightning faintly, even at its brightest', () => {
    const { gl, renderer } = make();
    renderer.resize(VW, VH, 1);
    renderer.render(sceneWith({ flash: 1 }));
    expect(gl.uniforms.uFlash[0]).toBeCloseTo(GLOW_ALPHA);
    expect(GLOW_ALPHA).toBeLessThanOrEqual(0.13);
    renderer.render(sceneWith({ flash: 7 })); // never brighter
    expect(gl.uniforms.uFlash[0]).toBeLessThanOrEqual(GLOW_ALPHA);
    renderer.render(sceneWith({ flash: 0 }));
    expect(gl.uniforms.uFlash).toEqual([0]);
    renderer.dispose();
  });

  it('never resizes in a frame: the canvas and viewport change only when the screen does', () => {
    const { gl, canvas, renderer } = make();
    renderer.resize(VW, VH, 1);
    const viewports = gl.calls.viewport;
    const scene = sceneWith();
    for (let k = 0; k < 30; k += 1) renderer.render(scene);
    expect(gl.calls.viewport).toBe(viewports);
    expect([canvas.width, canvas.height]).toEqual([VW, VH]);
    renderer.resize(1000, 700, 1.25);
    expect(gl.calls.viewport).toBe(viewports + 1);
    renderer.dispose();
  });

  it('allocates nothing for a frame: the drops go up through the same few views of one buffer', () => {
    const { gl, renderer } = make();
    renderer.resize(VW, VH, 1);
    const scene = sceneWith({ drops: 600 });
    renderer.render(scene);
    const first = gl.uploads.slice();
    for (let k = 0; k < 20; k += 1) {
      scene.rain.step(1 / 30, 600, 0.1);
      renderer.render(scene);
    }
    const rainUploads = gl.uploads.filter((u) => u.buffer === first[0].buffer);
    const glassUploads = gl.uploads.filter((u) => u.buffer === first[1].buffer);
    expect(rainUploads.length + glassUploads.length).toBe(gl.uploads.length); // two arrays, no others
    expect(new Set(rainUploads).size).toBeLessThanOrEqual(2); // a view per 128 drops' step, made once
    expect(new Set(glassUploads).size).toBeLessThanOrEqual(2);
    expect(first[0].length % (128 * 4)).toBe(0);
    renderer.dispose();
  });

  it('stops drawing when the GPU drops the context, and says so once', () => {
    const onLost = vi.fn();
    const { gl, canvas, renderer } = make(fakeGL(), { onLost });
    renderer.resize(VW, VH, 1);
    canvas.fire('webglcontextlost');
    canvas.fire('webglcontextlost');
    expect(onLost).toHaveBeenCalledTimes(1);
    renderer.render(sceneWith());
    renderer.clear();
    expect(gl.draws).toEqual([]);
    renderer.dispose();
    expect(gl.deleted).toEqual({ buffers: 0, textures: 0, programs: 0 }); // they went with the context
    expect(canvas.handlers).toEqual([]);
  });

  it('gives its context back when it’s disposed, its buffers, textures and programs first', () => {
    const { gl, canvas, renderer } = make();
    renderer.resize(VW, VH, 1);
    renderer.render(sceneWith());
    expect(canvas.handlers).toEqual(['webglcontextlost']);
    renderer.dispose();
    expect(gl.deleted).toEqual({ buffers: 4, textures: 2, programs: 3 });
    expect(gl.lost).toBe(true);
    expect([canvas.width, canvas.height]).toEqual([0, 0]); // the canvas's pixels too
    expect(canvas.handlers).toEqual([]);
    const draws = gl.draws.length;
    renderer.render(sceneWith());
    expect(gl.draws).toHaveLength(draws);
    renderer.dispose(); // twice is fine
  });
});
