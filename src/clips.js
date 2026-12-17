import * as THREE from 'three';

// Baked motion clips (see tools/bake-anims.mjs): 22 bones as bone-space
// quaternions plus the hips offset, 30 frames a second, packed as 16-bit ints.

export const BONES = ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head',
  'clavicle_l', 'upperarm_l', 'lowerarm_l', 'hand_l', 'clavicle_r', 'upperarm_r', 'lowerarm_r', 'hand_r',
  'thigh_l', 'calf_l', 'foot_l', 'ball_l', 'thigh_r', 'calf_r', 'foot_r', 'ball_r'];
export const IX = Object.fromEntries(BONES.map((b, i) => [b, i]));
const N = BONES.length, Q4 = N * 4;

// A pose is a flat array: 22 quaternions, then the hips offset (bone space, metres).
export const newPose = () => { const p = new Float32Array(Q4 + 3); for (let i = 0; i < N; i++) p[i * 4 + 3] = 1; return p; };

// normalised lerp of b into a, per bone weights optional
export function mixPose(a, b, k, mask) {
  for (let i = 0; i < N; i++) {
    const w = mask ? k * mask[i] : k;
    if (w <= 0) continue;
    const o = i * 4;
    const d = a[o] * b[o] + a[o + 1] * b[o + 1] + a[o + 2] * b[o + 2] + a[o + 3] * b[o + 3], s = d < 0 ? -w : w, r = 1 - w;
    let x = a[o] * r + b[o] * s, y = a[o + 1] * r + b[o + 1] * s, z = a[o + 2] * r + b[o + 2] * s, q = a[o + 3] * r + b[o + 3] * s;
    const l = 1 / (Math.hypot(x, y, z, q) || 1);
    a[o] = x * l; a[o + 1] = y * l; a[o + 2] = z * l; a[o + 3] = q * l;
  }
  const w = mask ? k * mask[0] : k;
  for (let c = Q4; c < Q4 + 3; c++) a[c] += (b[c] - a[c]) * w;
  return a;
}

export class ClipBank {
  async load(url) {
    const [meta, buf] = await Promise.all([fetch(url + '.json').then((r) => r.json()), fetch(url + '.bin').then((r) => r.arrayBuffer())]);
    this.meta = meta;
    this.data = new Int16Array(buf);
    this.clips = meta.clips;
    for (const c of Object.values(this.clips)) c.dur = (c.n - 1) / meta.fps;
    return this;
  }

  has(name) { return !!this.clips[name]; }

  // t in seconds; looping clips wrap, others hold their last frame
  sample(name, t, out) {
    const c = this.clips[name], st = this.meta.stride, D = this.data;
    let f = t * this.meta.fps;
    const last = c.n - 1;
    f = c.loop ? ((f % last) + last) % last : THREE.MathUtils.clamp(f, 0, last);
    const i = Math.min(Math.floor(f), last - 1), k = f - i;
    const a = (c.at + i) * st, b = a + st;
    for (let o = 0; o < Q4; o += 4) {
      const x = D[a + o] + (D[b + o] - D[a + o]) * k, y = D[a + o + 1] + (D[b + o + 1] - D[a + o + 1]) * k;
      const z = D[a + o + 2] + (D[b + o + 2] - D[a + o + 2]) * k, w = D[a + o + 3] + (D[b + o + 3] - D[a + o + 3]) * k;
      const l = 1 / (Math.hypot(x, y, z, w) || 1);
      out[o] = x * l; out[o + 1] = y * l; out[o + 2] = z * l; out[o + 3] = w * l;
    }
    for (let o = Q4; o < Q4 + 3; o++) out[o] = (D[a + o] + (D[b + o] - D[a + o]) * k) / 8000;
    return out;
  }
}
