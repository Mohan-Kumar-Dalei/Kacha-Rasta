import * as THREE from 'three';

// The swing line: a thin, fibrous silk strand. It flies out with a wavy
// whip, pulls taut while swinging, then slackens and falls away on release.
// Where it hits, a small web splat sticks to the wall and fades.

const SEG = 24;

function strandGeometry() {
  const radial = 5;
  const pos = [];
  const idx = [];
  for (let i = 0; i <= SEG; i++) {
    for (let k = 0; k < radial; k++) {
      const a = (k / radial) * Math.PI * 2;
      pos.push(Math.cos(a), i / SEG, Math.sin(a));
    }
  }
  for (let i = 0; i < SEG; i++) {
    for (let k = 0; k < radial; k++) {
      const a = i * radial + k, b = i * radial + ((k + 1) % radial);
      idx.push(a, a + radial, b, b, a + radial, b + radial);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

function splatTexture() {
  const S = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  g.translate(S / 2, S / 2);
  g.strokeStyle = 'rgba(240,244,248,0.95)';
  g.lineCap = 'round';
  const spokes = 11;
  const ang = [];
  for (let i = 0; i < spokes; i++) ang.push((i / spokes) * Math.PI * 2 + (Math.random() - 0.5) * 0.35);
  g.lineWidth = 3;
  for (const a of ang) {
    g.beginPath(); g.moveTo(0, 0);
    const L = S * (0.36 + Math.random() * 0.12);
    g.lineTo(Math.cos(a) * L, Math.sin(a) * L); g.stroke();
  }
  g.lineWidth = 2;
  for (let ring = 1; ring <= 5; ring++) {
    const r = ring * S * 0.07;
    g.beginPath();
    for (let i = 0; i <= spokes; i++) {
      const a = ang[i % spokes];
      const rr = r * (0.9 + Math.random() * 0.2);
      // sagging threads between spokes
      if (i === 0) g.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
      else {
        const pa = ang[(i - 1) % spokes];
        const mid = (pa + (a < pa ? a + Math.PI * 2 : a)) / 2;
        g.quadraticCurveTo(Math.cos(mid) * rr * 0.82, Math.sin(mid) * rr * 0.82, Math.cos(a) * rr, Math.sin(a) * rr);
      }
    }
    g.stroke();
  }
  g.fillStyle = 'rgba(245,248,250,0.95)';
  g.beginPath(); g.arc(0, 0, S * 0.05, 0, Math.PI * 2); g.fill();
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Rope {
  constructor(scene, shared) {
    this.uni = {
      uFrom: { value: new THREE.Vector3() },
      uTo: { value: new THREE.Vector3() },
      uSag: { value: new THREE.Vector3() },
      uWave: { value: 0 },
      uR: { value: 0.02 },
      uAlpha: { value: 1 },
      uTime: shared ? shared.uTime : { value: 0 },
      uNight: shared ? shared.uNight : { value: 1 },
    };
    this.mat = new THREE.ShaderMaterial({
      uniforms: this.uni,
      transparent: true,
      vertexShader: /* glsl */ `
        uniform vec3 uFrom, uTo, uSag; uniform float uWave, uR, uTime;
        varying float vT; varying vec3 vN; varying vec3 vW;
        void main(){
          vec3 d = uTo - uFrom;
          vec3 dir = normalize(d);
          vec3 a = normalize(cross(dir, abs(dir.y) < 0.98 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
          vec3 b = cross(dir, a);
          float t = position.y;
          float env = 4.0 * t * (1.0 - t);
          vec3 c = uFrom + d * t + uSag * env
                 + (a * sin(t * 19.0 - uTime * 38.0) + b * cos(t * 13.0 - uTime * 29.0)) * uWave * env;
          // braided fibres: thickness varies along the strand, a touch thicker at the hand
          float r = uR * (0.75 + 0.25 * sin(t * 140.0)) * (1.0 + 0.6 * (1.0 - t) * (1.0 - t));
          vec3 n = a * position.x + b * position.z;
          vec3 p = c + n * r;
          vT = t; vN = n; vW = p;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uAlpha, uNight;
        varying float vT; varying vec3 vN; varying vec3 vW;
        void main(){
          vec3 v = normalize(cameraPosition - vW);
          float rim = 1.0 - abs(dot(normalize(vN), v));
          float fib = 0.85 + 0.15 * sin(vT * 900.0);
          vec3 base = mix(vec3(0.92, 0.94, 0.96), vec3(0.62, 0.66, 0.74), uNight);
          vec3 col = base * fib * (0.75 + 0.45 * rim);
          gl_FragColor = vec4(col, uAlpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    this.mesh = new THREE.Mesh(strandGeometry(), this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    scene.add(this.mesh);

    // web splat decals (a few pooled so old ones can fade while new ones land)
    const tex = splatTexture();
    this.splats = [];
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(1.6, 1.6),
        new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, color: 0xdfe4ea })
      );
      m.visible = false;
      m.userData.life = 0;
      scene.add(m);
      this.splats.push(m);
    }
    this.splatI = 0;

    this.anchor = new THREE.Vector3();
    this.normal = new THREE.Vector3(0, 1, 0);
    this.state = 'off';
    this.t = 0;
    this._d = new THREE.Vector3();
    this._a = new THREE.Vector3();
    this._from = new THREE.Vector3();
    this._fall = new THREE.Vector3();
  }

  attach(anchor, normal) {
    this.anchor.copy(anchor);
    if (normal) this.normal.copy(normal);
    this.state = 'shoot';
    this.t = 0;
  }

  release() {
    if (this.state === 'off' || this.state === 'retract') return;
    this.state = 'retract';
    this.t = 0;
    this._fall.set(0, 0, 0);
  }

  off() { this.state = 'off'; this.mesh.visible = false; }

  _splat() {
    const s = this.splats[this.splatI++ % this.splats.length];
    s.position.copy(this.anchor).addScaledVector(this.normal, 0.06);
    s.lookAt(this._a.copy(s.position).add(this.normal));
    s.rotateZ(Math.random() * 6.28);
    s.scale.setScalar(0.8 + Math.random() * 0.5);
    s.userData.life = 1;
    s.visible = true;
  }

  update(dt, hand, camPos) {
    for (const s of this.splats) {
      if (!s.visible) continue;
      s.userData.life -= dt / 6;
      s.material.opacity = Math.min(1, s.userData.life * 3);
      if (s.userData.life <= 0) s.visible = false;
    }
    if (this.state === 'off') return;
    this.t += dt;
    const from = this._from.copy(hand);
    const to = this._a.copy(this.anchor);
    const len0 = from.distanceTo(to);
    let alpha = 1, wave = 0;
    const sag = this.uni.uSag.value.set(0, 0, 0);
    if (this.state === 'shoot') {
      // the strand flies out fast with a whip-like wave
      const dur = THREE.MathUtils.clamp(len0 / 260, 0.05, 0.16);
      const k = Math.min(1, this.t / dur);
      to.lerpVectors(from, this.anchor, 1 - (1 - k) * (1 - k));
      wave = 0.35 * (1 - k);
      sag.set(0, -len0 * 0.04 * (1 - k), 0);
      if (k >= 1) { this.state = 'hold'; this.t = 0; this._splat(); }
    } else if (this.state === 'hold') {
      // a quick twang as it snaps taut
      wave = 0.12 * Math.exp(-this.t * 14);
    } else if (this.state === 'retract') {
      // let go: the hand end drops and the line goes slack, then vanishes
      const k = Math.min(1, this.t / 0.45);
      this._fall.y -= 30 * dt;
      from.copy(hand).lerp(this.anchor, k * 0.35).addScaledVector(this._fall, 0.2);
      sag.set(0, -len0 * 0.18 * k, 0);
      alpha = 1 - k * k;
      if (k >= 1) { this.off(); return; }
    }
    this.mesh.visible = true;
    this.uni.uFrom.value.copy(from);
    this.uni.uTo.value.copy(to);
    this.uni.uWave.value = wave;
    // real silk is thin; keep at least ~1px on screen when far away
    const mid = this._d.copy(from).add(to).multiplyScalar(0.5);
    this.uni.uR.value = Math.max(0.012, mid.distanceTo(camPos) * 0.0011);
    this.uni.uAlpha.value = alpha;
  }
}
