import { generate } from './worldgen.js';
import { groundTextures } from './textures.js';
self.onmessage = (e) => {
  if (e.data.job === 'world') { const w = generate(e.data.seed, (p) => postMessage({ p })); postMessage({ done: w }, [w.H.buffer, w.hf.buffer, w.S.buffer, w.trees.buffer, w.rocks.buffer, w.bushes.buffer]); }
  else { const t = groundTextures((p) => postMessage({ p })); postMessage({ done: t }, [t.A.buffer, t.B.buffer]); }
};
