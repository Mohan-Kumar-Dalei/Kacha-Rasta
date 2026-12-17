import * as THREE from 'three';
import { skyMaterial } from './shaders.js';

// Time of day, weather, sun/moon light with shadows, sky reflections (env
// map), rain, lightning and wet-street planar reflections.

// [hour, zenith, horizon, sunColor, sunIntensity, hemiSky, hemiGround, hemiIntensity, fog]
const KEYS = [
  [0, '#03060f', '#1b1428', '#9fb4ff', 0.0, '#3c4478', '#3a2a20', 0.7, '#161320'],
  [4.8, '#050a1c', '#241a30', '#9fb4ff', 0.0, '#3c4478', '#3a2a20', 0.7, '#1a1626'],
  [5.8, '#1b2650', '#c06a58', '#ff8a50', 0.6, '#5a6290', '#4a3226', 0.65, '#6a4a52'],
  [6.8, '#3560a0', '#f0b88a', '#ffc690', 2.4, '#a0acc4', '#5e4a38', 0.85, '#b0a098'],
  [9, '#2d6ac4', '#b0cde8', '#fff0dc', 3.2, '#b4c2dc', '#6a5a48', 0.95, '#a8bfd6'],
  [15, '#2d6ac4', '#b6d0e8', '#fff4e4', 3.2, '#b4c2dc', '#6a5a48', 0.95, '#aac0d6'],
  [17.4, '#3762a8', '#f0c890', '#ffcf98', 2.6, '#a8aec0', '#6a5040', 0.85, '#c0a890'],
  [18.4, '#2a3070', '#ff7f48', '#ff7030', 0.9, '#6a6090', '#5a3828', 0.7, '#a0604c'],
  [19.3, '#0d1236', '#5a2c50', '#9fb4ff', 0.0, '#454a80', '#3a2620', 0.7, '#2c1c34'],
  [24, '#03060f', '#1b1428', '#9fb4ff', 0.0, '#3c4478', '#3a2a20', 0.7, '#161320'],
].map(([h, ...c]) => ({
  h,
  zenith: new THREE.Color(c[0]), horizon: new THREE.Color(c[1]), sun: new THREE.Color(c[2]), sunI: c[3],
  hemiSky: new THREE.Color(c[4]), hemiGround: new THREE.Color(c[5]), hemiI: c[6], fog: new THREE.Color(c[7]),
}));

export const WEATHER = {
  clear: { cloud: 0.12, rain: 0, fog: 1, wind: 1 },
  cloudy: { cloud: 0.7, rain: 0, fog: 1.25, wind: 1.6 },
  rain: { cloud: 0.92, rain: 0.65, fog: 1.4, wind: 2.2 },
  storm: { cloud: 1, rain: 1, fog: 1.6, wind: 3.2, lightning: true },
};
export const WEATHER_NAMES = Object.keys(WEATHER);

const _c = new THREE.Color();
const _v = new THREE.Vector3();
const _m = new THREE.Matrix4();
const GREY = new THREE.Color('#7d8288');
const GREY_N = new THREE.Color('#141418');

function lerpKeys(h) {
  let a = KEYS[0], b = KEYS[1];
  for (let i = 0; i < KEYS.length - 1; i++) {
    if (h >= KEYS[i].h && h <= KEYS[i + 1].h) { a = KEYS[i]; b = KEYS[i + 1]; break; }
  }
  const t = THREE.MathUtils.smoothstep(h, a.h, b.h);
  return { a, b, t };
}

export class World {
  constructor(renderer, scene, camera, shared, quality) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.shared = shared;
    this.quality = quality;
    this.hour = 17.2;
    this.timeSpeed = 1 / 50;         // game hours per real second (a day ≈ 20 min)
    this.cycle = true;
    this.weatherName = 'clear';
    this.autoWeather = true;
    this.weatherTimer = 70;
    this.cur = { cloud: 0.12, rain: 0, fog: 1, wind: 1, wet: 0 };
    this.onThunder = null;

    // sky dome
    this.skyMat = skyMaterial(shared);
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 16), this.skyMat);
    this.sky.renderOrder = -1;
    this.sky.frustumCulled = false;
    scene.add(this.sky);

    // lights
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 2);
    scene.add(this.sun, this.sun.target);
    this.shadows = quality !== 'low';
    if (this.shadows) {
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFShadowMap;
      renderer.shadowMap.autoUpdate = false;
      const size = quality === 'high' ? 4096 : 2048;
      this.shadowExtent = quality === 'high' ? 210 : 150;
      const s = this.sun.shadow;
      s.mapSize.set(size, size);
      s.camera.left = s.camera.bottom = -this.shadowExtent;
      s.camera.right = s.camera.top = this.shadowExtent;
      s.camera.near = 10;
      s.camera.far = 1600;
      s.bias = -0.00025;
      s.normalBias = 0.12;
      s.radius = 2;
      this.sun.castShadow = true;
    }

    // environment map for reflections on glass, cars and wet surfaces
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envScene = new THREE.Scene();
    const envSky = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), skyMaterial(this.shared, { env: true }));
    this.envScene.add(envSky);
    this.envRT = null;
    this.envStamp = { hour: -99, cloud: -1, t: 0 };

    this._makeRain(quality === 'high' ? 9000 : quality === 'medium' ? 5000 : 2500);
    this._makeBolt();
    this.flash = 0;
    this.nextBolt = 6;

    // wet-street reflection: the scene mirrored in the ground plane
    this.reflect = quality !== 'low';
    if (this.reflect) {
      const scale = quality === 'high' ? 0.5 : 0.35;
      this.reflScale = scale;
      this.reflRT = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType });
      this.mirrorCam = new THREE.PerspectiveCamera();
      this.mirrorCam.layers.set(0);
      shared.uReflTex.value = this.reflRT.texture;
      this.setSize(innerWidth, innerHeight);
    }
    camera.layers.enable(1);
    this.update(0);
  }

  setSize(w, h) {
    if (!this.reflect) return;
    const pr = this.renderer.getPixelRatio();
    this.reflRT.setSize(Math.max(16, Math.floor(w * pr * this.reflScale)), Math.max(16, Math.floor(h * pr * this.reflScale)));
  }

  setHour(h) { this.hour = ((h % 24) + 24) % 24; }

  setWeather(name, instant = false) {
    this.weatherName = name;
    if (instant) Object.assign(this.cur, WEATHER[name], { wet: WEATHER[name].rain > 0 ? 1 : this.cur.wet });
  }

  label() {
    const h = Math.floor(this.hour), m = Math.floor((this.hour - h) * 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')} · ${this.weatherName.toUpperCase()}`;
  }

  _makeRain(n) {
    const g = new THREE.BufferGeometry();
    const seed = new Float32Array(n * 2 * 4);
    const tip = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const a = Math.random(), b = Math.random(), c = Math.random(), d = Math.random();
      for (let k = 0; k < 2; k++) {
        seed.set([a, b, c, d], (i * 2 + k) * 4);
        tip[i * 2 + k] = k;
      }
    }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 2 * 3), 3));
    g.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
    g.setAttribute('tip', new THREE.BufferAttribute(tip, 1));
    const sh = this.shared;
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: sh.uTime, uRain: sh.uRain, uWind: sh.uWind, uNight: sh.uNight, uFlash: sh.uFlash, uCam: { value: new THREE.Vector3() } },
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        uniform float uTime, uRain; uniform vec2 uWind; uniform vec3 uCam;
        attribute vec4 seed; attribute float tip;
        varying float vA;
        void main(){
          const float BOX = 70.0, H = 46.0;
          float speed = 26.0 + seed.w * 8.0;
          vec3 base = uCam - vec3(BOX * 0.5, H * 0.45, BOX * 0.5);
          vec2 drift = uWind * 2.2 * uTime;
          vec3 p;
          p.xz = mod(seed.xz * BOX + drift - base.xz, BOX) + base.xz;
          p.y = mod(seed.y * H - uTime * speed, H) + base.y;
          vec3 dir = normalize(vec3(uWind.x * 0.09, -1.0, uWind.y * 0.09));
          p += dir * tip * (0.55 + 0.35 * seed.w);
          float near = length(p - uCam);
          vA = step(seed.w, uRain) * smoothstep(1.0, 4.0, near) * (1.0 - smoothstep(25.0, 36.0, near)) * step(0.05, p.y);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uNight, uFlash;
        varying float vA;
        void main(){
          if (vA < 0.01) discard;
          vec3 col = mix(vec3(0.75, 0.8, 0.88), vec3(0.55, 0.55, 0.7), uNight) + uFlash;
          gl_FragColor = vec4(col, vA * mix(0.32, 0.42, uNight));
        }
      `,
    });
    this.rain = new THREE.LineSegments(g, mat);
    this.rain.frustumCulled = false;
    this.rain.layers.set(1);
    this.rainMat = mat;
    this.scene.add(this.rain);
  }

  _makeBolt() {
    const pts = [];
    let p = new THREE.Vector3(0, 0, 0);
    pts.push(p.clone());
    for (let i = 0; i < 26; i++) {
      p = p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 40, -22, (Math.random() - 0.5) * 40));
      pts.push(p.clone());
      if (i > 3 && i < 18 && Math.random() < 0.25) {
        // a fork
        let q = p.clone();
        for (let k = 0; k < 4; k++) {
          pts.push(q.clone());
          q = q.clone().add(new THREE.Vector3((Math.random() - 0.5) * 50, -16, (Math.random() - 0.5) * 50));
          pts.push(q.clone());
        }
        pts.push(p.clone());
      }
    }
    const segs = [];
    for (let i = 0; i < pts.length - 1; i++) segs.push(pts[i], pts[i + 1]);
    this.bolt = new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(segs),
      new THREE.LineBasicMaterial({ color: new THREE.Color(4, 4.4, 6), fog: false })
    );
    this.bolt.visible = false;
    this.bolt.frustumCulled = false;
    this.scene.add(this.bolt);
  }

  _strike() {
    const cam = this.camera.position;
    const a = Math.random() * Math.PI * 2;
    const d = 350 + Math.random() * 450;
    this.bolt.position.set(cam.x + Math.cos(a) * d, 560, cam.z + Math.sin(a) * d);
    this.bolt.rotation.y = Math.random() * 6.28;
    this.bolt.visible = true;
    this.flashT = 0;
    this.flashSeq = [1, 0.25, 0.85, 0.15, 0.5];
    if (this.onThunder) this.onThunder(d / 340 * 0.6, 1 - (d - 350) / 450);
  }

  update(dt) {
    const sh = this.shared;
    // ---- time
    if (this.cycle) this.setHour(this.hour + dt * this.timeSpeed);
    // ---- weather
    if (this.autoWeather) {
      this.weatherTimer -= dt;
      if (this.weatherTimer <= 0) {
        const r = Math.random();
        this.weatherName = r < 0.35 ? 'clear' : r < 0.6 ? 'cloudy' : r < 0.85 ? 'rain' : 'storm';
        this.weatherTimer = 90 + Math.random() * 90;
      }
    }
    const W = WEATHER[this.weatherName];
    const c = this.cur;
    const k = 1 - Math.exp(-dt / 6);
    c.cloud += (W.cloud - c.cloud) * k;
    c.rain += (W.rain - c.rain) * (1 - Math.exp(-dt / 4));
    c.fog += (W.fog - c.fog) * k;
    c.wind += (W.wind - c.wind) * k;
    // streets soak fast and dry slowly
    c.wet = c.rain > 0.05 ? Math.min(1, c.wet + dt * 0.08 * (0.3 + c.rain)) : Math.max(0, c.wet - dt * 0.006);

    // ---- sun / moon
    const h = this.hour;
    const ang = ((h - 6) / 12) * Math.PI;
    const sunDir = sh.uSunDir.value.set(Math.cos(ang) * 0.8, Math.sin(ang) * 0.72, 0.55).normalize();
    const moonDir = _v.set(-sunDir.x, Math.abs(sunDir.y) * 0.8 + 0.25, -sunDir.z).normalize();
    const { a, b, t } = lerpKeys(h);
    const night = THREE.MathUtils.clamp(1 - THREE.MathUtils.smoothstep(sunDir.y, -0.12, 0.12), 0, 1);
    sh.uNight.value = night;
    const cloud = c.cloud;
    const grey = _c.copy(GREY).lerp(GREY_N, night);

    sh.uZenith.value.lerpColors(a.zenith, b.zenith, t).lerp(grey.clone().multiplyScalar(0.8), cloud * 0.75);
    sh.uHorizon.value.lerpColors(a.horizon, b.horizon, t).lerp(grey, cloud * 0.7);
    sh.uSunColor.value.lerpColors(a.sun, b.sun, t);

    const sunUp = THREE.MathUtils.smoothstep(sunDir.y, -0.02, 0.1);
    const sunI = THREE.MathUtils.lerp(a.sunI, b.sunI, t) * sunUp * (1 - 0.82 * cloud * cloud);
    const moonI = (1 - sunUp) * 0.45 * (1 - 0.7 * cloud);
    if (sunI >= moonI) {
      sh.uLightDir.value.copy(sunDir);
      this.sun.color.copy(sh.uSunColor.value);
      this.sun.intensity = sunI;
    } else {
      sh.uLightDir.value.copy(moonDir);
      this.sun.color.set('#a9bcff');
      this.sun.intensity = moonI;
    }
    // lightning
    if (W.lightning || this.flashSeq) {
      this.nextBolt -= dt;
      if (W.lightning && this.nextBolt <= 0) { this._strike(); this.nextBolt = 5 + Math.random() * 11; }
    }
    if (this.flashSeq) {
      this.flashT += dt;
      const i = Math.floor(this.flashT / 0.07);
      this.flash = i < this.flashSeq.length ? this.flashSeq[i] : 0;
      if (i >= this.flashSeq.length) { this.flashSeq = null; this.bolt.visible = false; }
      this.bolt.visible = this.flash > 0.3;
    } else this.flash = 0;
    sh.uFlash.value = this.flash;

    this.hemi.color.lerpColors(a.hemiSky, b.hemiSky, t).lerp(grey, cloud * 0.6);
    this.hemi.groundColor.lerpColors(a.hemiGround, b.hemiGround, t);
    this.hemi.intensity = THREE.MathUtils.lerp(a.hemiI, b.hemiI, t) * (1 - 0.25 * cloud) + this.flash * 0.9;

    // fog
    this.scene.fog.color.lerpColors(a.fog, b.fog, t).lerp(grey, cloud * 0.6);
    const dens = THREE.MathUtils.lerp(0.00085, 0.0019, night) * c.fog;
    this.scene.fog.density = dens;
    sh.uFogDensity.value = dens;

    sh.uCloud.value = cloud;
    sh.uRain.value = c.rain;
    sh.uWet.value = c.wet;
    sh.uWind.value.set(1.5, 0.6).multiplyScalar(c.wind);

    this.renderer.toneMappingExposure = THREE.MathUtils.lerp(0.95, 1.15, night);
    this.scene.environmentIntensity = THREE.MathUtils.lerp(0.75, 0.35, night) * (1 - 0.3 * cloud);

    // ---- environment map refresh (cheap enough every couple of seconds)
    const st = this.envStamp;
    st.t -= dt;
    if (!this.envRT || (st.t <= 0 && (Math.abs(st.hour - h) > 0.15 || Math.abs(st.cloud - cloud) > 0.04))) {
      const old = this.envRT;
      const savedFog = this.scene.fog;
      this.envRT = this.pmrem.fromScene(this.envScene, 0.02, 0.1, 100);
      this.scene.environment = this.envRT.texture;
      if (old) old.dispose();
      st.hour = h; st.cloud = cloud; st.t = 1.5;
      this.scene.fog = savedFog;
    }

    // ---- follow the camera
    const cam = this.camera.position;
    this.sky.position.copy(cam);
    this.rainMat.uniforms.uCam.value.copy(cam);
    this.rain.visible = c.rain > 0.01;
    if (this.shadows) this._placeShadow(cam);
  }

  _placeShadow(cam) {
    // centre the shadow box a little ahead of the camera, snapped to texels to avoid shimmer
    const dir = this.shared.uLightDir.value;
    const s = this.sun.shadow;
    const texel = (this.shadowExtent * 2) / s.mapSize.x;
    const fwd = this.camera.getWorldDirection(_v).setY(0).normalize();
    const center = new THREE.Vector3(cam.x + fwd.x * this.shadowExtent * 0.45, 0, cam.z + fwd.z * this.shadowExtent * 0.45);
    // snap in light space
    _m.lookAt(dir, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0));
    const inv = _m.clone().invert();
    center.applyMatrix4(inv);
    center.x = Math.round(center.x / texel) * texel;
    center.y = Math.round(center.y / texel) * texel;
    center.applyMatrix4(_m);
    this.sun.target.position.copy(center);
    this.sun.position.copy(center).addScaledVector(dir, 700);
    this.sun.target.updateMatrixWorld();
    this.renderer.shadowMap.needsUpdate = true;
  }

  // Mirror the camera in the ground plane and render the scene for the wet streets.
  renderReflection() {
    const sh = this.shared;
    const on = this.reflect && sh.uWet.value > 0.02;
    sh.uReflOn.value = on ? 1 : 0;
    if (!on) return;
    const cam = this.camera;
    const mc = this.mirrorCam;
    cam.updateMatrixWorld();
    mc.fov = cam.fov; mc.aspect = cam.aspect; mc.near = cam.near; mc.far = cam.far;
    mc.projectionMatrix.copy(cam.projectionMatrix);
    mc.position.set(cam.position.x, -cam.position.y, cam.position.z);
    const look = cam.getWorldDirection(new THREE.Vector3());
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    mc.up.set(up.x, -up.y, up.z);
    mc.lookAt(mc.position.x + look.x, mc.position.y - look.y, mc.position.z + look.z);
    mc.updateMatrixWorld();
    sh.uReflMatrix.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(mc.projectionMatrix).multiply(mc.matrixWorldInverse);
    this.sky.position.copy(mc.position);
    const r = this.renderer;
    const prev = r.getRenderTarget();
    r.setRenderTarget(this.reflRT);
    r.clear();
    r.render(this.scene, mc);
    r.setRenderTarget(prev);
    this.sky.position.copy(cam.position);
  }
}
