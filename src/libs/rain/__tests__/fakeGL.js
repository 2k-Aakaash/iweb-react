// A WebGL context for tests: it takes whatever the rain's WebGL renderer (webgl.js) asks of it,
// and keeps what it was given: the draws, the arrays uploaded, the uniforms last set (by name),
// what was deleted, and whether the context was given back. Constants are their own names.
//   instancing: false   no ANGLE_instanced_arrays
//   compiles: false     no shader compiles
export function fakeGL({ instancing = true, compiles = true } = {}) {
  const calls = {};
  const count = (name) => {
    calls[name] = (calls[name] || 0) + 1;
  };
  const draws = []; // { kind: 'arrays' | 'instanced', count, instances }
  const uploads = []; // the arrays given to bufferSubData, in order
  const uniforms = {};
  const deleted = { buffers: 0, textures: 0, programs: 0 };
  let lost = false;
  const instanced = {
    vertexAttribDivisorANGLE: () => count('vertexAttribDivisorANGLE'),
    drawArraysInstancedANGLE: (mode, first, n, instances) => draws.push({ kind: 'instanced', mode, count: n, instances }),
  };
  const loser = {
    loseContext: () => {
      lost = true;
    },
  };
  const own = {
    calls,
    draws,
    uploads,
    uniforms,
    deleted,
    get lost() {
      return lost;
    },
    getExtension: (name) => {
      if (name === 'ANGLE_instanced_arrays') return instancing ? instanced : null;
      if (name === 'WEBGL_lose_context') return loser;
      return null;
    },
    getShaderParameter: () => compiles,
    getProgramParameter: () => true,
    getShaderInfoLog: () => 'ERROR: 0:1: it doesn’t compile here',
    getProgramInfoLog: () => '',
    getUniformLocation: (prog, name) => ({ name }),
    bufferSubData: (target, offset, data) => uploads.push(data),
    drawArrays: (mode, first, n) => draws.push({ kind: 'arrays', mode, count: n }),
    deleteBuffer: () => (deleted.buffers += 1),
    deleteTexture: () => (deleted.textures += 1),
    deleteProgram: () => (deleted.programs += 1),
  };
  return new Proxy(own, {
    get(target, key) {
      if (key in target) return target[key];
      if (typeof key !== 'string') return undefined;
      if (/^[A-Z0-9_]+$/.test(key)) return key; // a constant
      if (key.startsWith('uniform')) {
        return (loc, ...values) => {
          count(key);
          uniforms[loc.name] = values;
        };
      }
      return () => {
        count(key);
        return { made: key }; // a buffer, texture, shader or program
      };
    },
  });
}

/** A canvas for the sprites (and Canvas 2D): a context that takes anything. */
export function fakeSpriteCanvas(w = 0, h = 0) {
  const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ctx), set: (t, k, v) => ((t[k] = v), true) });
  return { width: w, height: h, getContext: () => ctx };
}
