import * as THREE from 'three';

// Materials for the city.
//  - Surfaces (buildings, streets, props, cars, trees, grass) are three.js
//    PBR materials (MeshStandardMaterial) patched with onBeforeCompile, so
//    they get real sun/moon light, shadows, sky reflections and fog, plus
//    procedural detail: windows, interiors lit at night, road markings,
//    wetness and puddles with planar reflections.
//  - Light sources (lamps, neon, car lights) and the sky/water are small
//    custom shaders.
// All of them share one set of uniforms (time of day, weather, wind).

export function makeShared(scene) {
  return {
    uFogColor: { value: scene.fog.color },
    uFogDensity: { value: scene.fog.density },
    uTime: { value: 0 },
    uNight: { value: 1 },          // 0 = full day, 1 = full night
    uWet: { value: 0 },            // surface wetness 0..1
    uRain: { value: 0 },           // rain intensity 0..1
    uCloud: { value: 0.3 },        // cloud cover 0..1
    uFlash: { value: 0 },          // lightning flash
    uWind: { value: new THREE.Vector2(1.5, 0.6) },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uLightDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunColor: { value: new THREE.Color(1, 1, 1) },
    uZenith: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uReflTex: { value: null },
    uReflMatrix: { value: new THREE.Matrix4() },
    uReflOn: { value: 0 },
  };
}

const HASH = /* glsl */ `
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
`;

const COMMON = /* glsl */ `
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uTime;
uniform float uNight;
${HASH}
vec3 applyFog(vec3 col, vec3 wpos, float k){
  float d = length(wpos - cameraPosition);
  float f = 1.0 - exp(-uFogDensity * uFogDensity * d * d * k);
  return mix(col, uFogColor, clamp(f, 0.0, 1.0));
}
`;

const OUT = /* glsl */ `
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

// shared uniform objects are passed by reference so updates reach every program
function link(shader, shared, names) {
  for (const n of names) shader.uniforms[n] = shared[n];
}

// ---------------------------------------------------------------- buildings
export function buildingMaterial(shared) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.0 });
  m.onBeforeCompile = (sh) => {
    link(sh, shared, ['uTime', 'uNight', 'uWet']);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 bLocal; varying vec3 bWorld; varying vec3 bN;
        flat varying vec3 bScale; flat varying float bBase; flat varying float bSeed;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        bLocal = position; bN = normal;
        bScale = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        bBase = instanceMatrix[3].y - 0.5 * bScale.y;
        bSeed = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
        bWorld = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uTime; uniform float uNight; uniform float uWet;
        varying vec3 bLocal; varying vec3 bWorld; varying vec3 bN;
        flat varying vec3 bScale; flat varying float bBase; flat varying float bSeed;
        ${HASH}
        float gWin = 0.0; float gRough = 0.85; float gMetal = 0.0; vec3 gEmis = vec3(0.0);`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 n = bN;
          float height = bWorld.y - bBase;
          float topDist = bBase + bScale.y - bWorld.y;
          vec3 wall = diffuseColor.rgb;
          bool tower = bScale.y > 95.0 || fract(bSeed * 5.0) > 0.86;   // glass curtain wall
          if (abs(n.y) > 0.5) {
            // roof: gravel/membrane, darker, puddles when wet
            float g = vnoise(bWorld.xz * 0.8);
            diffuseColor.rgb = wall * (0.62 + 0.25 * g);
            float puddle = smoothstep(0.55, 0.75, fbm(bWorld.xz * 0.15)) * uWet;
            gRough = mix(0.9, 0.06, puddle);
            gRough = mix(gRough, 0.35, uWet * (1.0 - puddle));
          } else {
            bool xFace = abs(n.x) > 0.5;
            float faceW = xFace ? bScale.z : bScale.x;
            float u = xFace ? (bLocal.z + 0.5) * bScale.z : (bLocal.x + 0.5) * bScale.x;
            float colW = tower ? 2.6 : 3.4;
            float cols = max(1.0, floor(faceW / colW));
            float cw = faceW / cols;
            float floorH = tower ? 3.8 : 3.6;
            vec2 cell = vec2(u / cw, height / floorH);
            vec2 id = floor(cell);
            vec2 f = fract(cell);
            float ww = tower ? 0.92 : mix(0.5, 0.72, fract(bSeed * 7.0));
            float wh0 = tower ? 0.06 : 0.22, wh1 = tower ? 0.94 : 0.8;
            float win = step(0.5 - ww * 0.5, f.x) * step(f.x, 0.5 + ww * 0.5) * step(wh0, f.y) * step(f.y, wh1);
            win *= step(1.4, topDist);
            float groundFloor = step(bBase, 1.0) * step(height, 4.6);
            win *= 1.0 - groundFloor;
            // stone ledges every 4 floors on older buildings
            float ledge = tower ? 0.0 : step(fract(height / (floorH * 4.0)), 0.04);
            vec3 wallCol = wall * (1.0 + ledge * 0.35);
            // glass: tinted, reflective
            vec3 glassTint = mix(vec3(0.16, 0.2, 0.24), vec3(0.22, 0.3, 0.32), fract(bSeed * 11.0));
            if (tower) glassTint = mix(vec3(0.12, 0.2, 0.28), vec3(0.3, 0.32, 0.3), fract(bSeed * 3.0));
            // interiors lit at night (and a few by day)
            float h = hash12(id + vec2(bSeed * 91.0, n.x * 3.1 + n.z * 7.3));
            float litRatio = mix(0.14, 0.42, fract(bSeed * 13.0)) * (0.25 + 0.75 * uNight);
            float lit = step(1.0 - litRatio, h);
            float cool = step(0.78, hash12(id * 1.7 + bSeed * 31.0));
            vec3 warm = mix(vec3(1.0, 0.62, 0.3), vec3(1.0, 0.82, 0.55), hash12(id + 5.3));
            vec3 litCol = mix(warm, vec3(0.6, 0.82, 1.0), cool) * (0.6 + 0.9 * hash12(id + 3.1));
            // fake room depth: ceiling light falloff + a darker floor band
            float wy = (f.y - wh0) / (wh1 - wh0);
            float room = mix(0.45, 1.15, smoothstep(0.1, 0.95, wy)) * (0.85 + 0.15 * sin(f.x * 6.28 * 2.0 + h * 9.0));
            float blinds = step(0.82, hash12(id + 9.7)) * step(0.5, fract(wy * 9.0));
            room *= 1.0 - blinds * 0.6;
            // fade the grid to its average far away (no shimmer)
            vec2 fw = fwidth(cell);
            float aa = clamp(1.0 - max(fw.x, fw.y) * 1.5, 0.0, 1.0);
            float winA = mix(ww * (wh1 - wh0), win, aa);
            float litA = mix(litRatio, lit, aa);
            diffuseColor.rgb = mix(wallCol, glassTint, winA);
            gWin = winA;
            gRough = mix(mix(0.85, 0.55, uWet), 0.04, winA);
            gMetal = winA * 0.9;
            gEmis = litCol * room * 1.15 * litA * winA * (0.1 + 0.9 * uNight);
            // street-level shops: glass, signage glow
            if (groundFloor > 0.5) {
              float shop = hash12(vec2(floor(u / 7.0), bSeed * 50.0 + n.x + n.z * 2.0));
              vec3 shopCol = shop > 0.8 ? vec3(0.45, 0.85, 1.0) : (shop > 0.6 ? vec3(1.0, 0.55, 0.75) : vec3(1.0, 0.78, 0.55));
              float sx = fract(u / 7.0), sy = height / 3.8;
              float shelves = 0.55 + 0.45 * step(0.5, fract(sy * 4.0 + hash12(vec2(floor(u / 7.0), 3.0)))) ;
              float inner = (0.6 + 0.4 * smoothstep(0.0, 0.5, min(sx, 1.0 - sx))) * shelves;
              float glassArea = step(0.6, height) * step(height, 3.8) * step(0.08, fract(u / 7.0)) * step(fract(u / 7.0), 0.92) * step(0.25, shop);
              diffuseColor.rgb = mix(wall * 0.5, vec3(0.08, 0.09, 0.1), glassArea);
              gRough = mix(0.7, 0.05, glassArea);
              gMetal = glassArea * 0.6;
              gEmis = shopCol * inner * glassArea * mix(0.04, 0.55, uNight);
              gEmis += shopCol * 2.2 * smoothstep(0.25, 0.0, abs(height - 4.25)) * step(0.25, shop) * mix(0.12, 1.0, uNight);
            }
            // neon trims and corner strips on some buildings
            float accent = step(0.66, fract(bSeed * 17.0));
            vec3 accentCol = fract(bSeed * 29.0) > 0.5 ? vec3(0.1, 0.85, 1.0) : vec3(1.0, 0.25, 0.75);
            if (fract(bSeed * 41.0) > 0.75) accentCol = vec3(1.0, 0.6, 0.1);
            float trim = smoothstep(0.5, 0.2, abs(topDist - 0.6));
            float edgeU = min(u, faceW - u);
            float corner = step(edgeU, 0.3) * step(fract(bSeed * 3.0), 0.5);
            gEmis += accentCol * 2.4 * max(trim, corner) * accent * mix(0.02, 1.0, uNight);
            // wet walls are darker
            diffuseColor.rgb *= 1.0 - 0.3 * uWet * (1.0 - winA);
          }
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = gRough;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = gMetal;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += gEmis;');
  };
  m.customProgramCacheKey = () => 'toofan-building';
  return m;
}

// ---------------------------------------------------------------- streets
export function groundMaterial(shared, city, parks) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0 });
  const parkVec = parks.map((p) => new THREE.Vector4(p.x0, p.z0, p.x1, p.z1));
  while (parkVec.length < 4) parkVec.push(new THREE.Vector4(1e5, 1e5, 1e5, 1e5));
  m.onBeforeCompile = (sh) => {
    link(sh, shared, ['uTime', 'uNight', 'uWet', 'uRain', 'uReflTex', 'uReflMatrix', 'uReflOn']);
    sh.uniforms.uHalf = { value: city.half };
    sh.uniforms.uPitch = { value: city.pitch };
    sh.uniforms.uStreet = { value: city.street };
    sh.uniforms.uParks = { value: parkVec };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n varying vec3 gW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n gW = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uTime, uNight, uWet, uRain, uReflOn, uHalf, uPitch, uStreet;
        uniform vec4 uParks[4];
        uniform sampler2D uReflTex;
        uniform mat4 uReflMatrix;
        varying vec3 gW;
        ${HASH}
        float gRough = 0.9; vec3 gEmis = vec3(0.0); float gPuddle = 0.0; float gReflK = 0.0;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec2 p = gW.xz;
          vec2 l = mod(p + uHalf, uPitch);
          vec2 d = min(l, uPitch - l);
          float hs = uStreet * 0.5;
          float rh = hs - 3.0;
          float n = vnoise(p * 2.5) * 0.6 + vnoise(p * 9.0) * 0.4;
          vec3 col = vec3(0.16, 0.155, 0.15) * (0.85 + 0.3 * n);           // plaza paving
          bool nearX = d.y < hs, nearZ = d.x < hs;
          if (nearX || nearZ) {                                              // sidewalk slabs
            vec2 slab = fract(p / 1.5);
            float joint = step(0.96, max(slab.x, slab.y));
            col = vec3(0.3, 0.29, 0.28) * (0.85 + 0.25 * n) * (1.0 - joint * 0.35);
          }
          bool roadX = d.y < rh, roadZ = d.x < rh;
          float isRoad = 0.0;
          if (roadX || roadZ) {
            isRoad = 1.0;
            col = vec3(0.075, 0.075, 0.08) * (0.75 + 0.5 * n);              // asphalt
            col *= 1.0 - 0.25 * smoothstep(0.4, 0.8, vnoise(p * 0.35));     // patches
            vec3 paint = vec3(0.0);
            if (roadX && !roadZ) {
              if (abs(d.y - 0.22) < 0.1) paint = vec3(0.75, 0.55, 0.12);
              if (abs(d.y - 3.5) < 0.1 && fract(p.x / 6.0) < 0.5) paint = vec3(0.7);
            }
            if (roadZ && !roadX) {
              if (abs(d.x - 0.22) < 0.1) paint = vec3(0.75, 0.55, 0.12);
              if (abs(d.x - 3.5) < 0.1 && fract(p.y / 6.0) < 0.5) paint = vec3(0.7);
            }
            if (roadX && d.x > hs + 0.6 && d.x < hs + 3.6 && fract(p.y * 0.7) < 0.5) paint = vec3(0.7);
            if (roadZ && d.y > hs + 0.6 && d.y < hs + 3.6 && fract(p.x * 0.7) < 0.5) paint = vec3(0.7);
            if (paint.r > 0.0) col = paint * (0.75 + 0.25 * n);
          }
          for (int i = 0; i < 4; i++) {
            vec4 pk = uParks[i];
            if (p.x > pk.x && p.x < pk.z && p.y > pk.y && p.y < pk.w) {
              vec2 c = (pk.xy + pk.zw) * 0.5;
              vec2 q = abs(p - c);
              col = mix(vec3(0.05, 0.1, 0.03), vec3(0.09, 0.14, 0.04), vnoise(p * 0.7)) * (0.8 + 0.4 * n);
              if (min(q.x, q.y) < 1.5 || abs(length(p - c) - 14.0) < 1.5) col = vec3(0.32, 0.28, 0.22) * (0.85 + 0.2 * n);
              isRoad = 0.0;
            }
          }
          diffuseColor.rgb = col;
          // wetness: puddles collect in low spots of the road
          gPuddle = smoothstep(0.5, 0.68, fbm(p * 0.09)) * uWet * (0.4 + 0.6 * isRoad);
          gRough = mix(0.88, 0.3, uWet);
          gRough = mix(gRough, 0.02, gPuddle);
          diffuseColor.rgb *= 1.0 - 0.45 * uWet;
          gReflK = uWet * (0.18 + 0.75 * gPuddle);
          // street-light pools at night
          float lx = l.x - hs, lz = l.y - hs;
          float dxl = min(abs(lx - 13.0), abs(lx - 39.0));
          float dzl = min(abs(lz - 13.0), abs(lz - 39.0));
          float poolA = exp(-(dxl * dxl + pow(d.y - (hs - 1.0), 2.0)) / 45.0);
          float poolB = exp(-(dzl * dzl + pow(d.x - (hs - 1.0), 2.0)) / 45.0);
          gEmis = vec3(1.0, 0.6, 0.25) * 0.09 * (poolA + poolB) * uNight * (1.0 + uWet);
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = gRough;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += gEmis;')
      .replace('#include <opaque_fragment>', `
        if (uReflOn > 0.5 && gReflK > 0.001) {
          vec4 rc = uReflMatrix * vec4(gW, 1.0);
          vec2 ruv = rc.xy / rc.w;
          // rain ripples + rough-surface smear
          float rip = (vnoise(gW.xz * 9.0 + uTime * 4.0) - 0.5) * (0.0012 + 0.0022 * uRain);
          ruv += vec2(rip, rip * 0.5) * (1.0 - gPuddle * 0.6);
          vec3 refl = texture2D(uReflTex, ruv).rgb * 0.5
                    + texture2D(uReflTex, ruv + vec2(0.0, 0.006 * (1.0 - gPuddle))).rgb * 0.25
                    + texture2D(uReflTex, ruv - vec2(0.0, 0.006 * (1.0 - gPuddle))).rgb * 0.25;
          vec3 v = normalize(vViewPosition);
          float fres = 0.25 + 0.75 * pow(1.0 - clamp(dot(-v, normal), 0.0, 1.0), 4.0);
          outgoingLight = mix(outgoingLight, refl, clamp(gReflK * fres, 0.0, 0.92));
        }
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'toofan-ground';
  return m;
}

// ---------------------------------------------------------------- props / cars
export function propMaterial(shared, { vertexColors = false, roughness = 0.7, metalness = 0.1 } = {}) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness, metalness, vertexColors });
  m.onBeforeCompile = (sh) => {
    link(sh, shared, ['uWet']);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n uniform float uWet;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.35, uWet);');
  };
  m.customProgramCacheKey = () => 'toofan-prop' + (vertexColors ? 'v' : '') + roughness + metalness;
  return m;
}

// ---------------------------------------------------------------- vegetation
// Wind sway: displacement grows with height and follows gusts.
const SWAY = /* glsl */ `
  {
    vec3 ip = vec3(0.0);
    #ifdef USE_INSTANCING
      ip = instanceMatrix[3].xyz;
    #endif
    float ph = dot(ip.xz, vec2(0.13, 0.17));
    float gust = 0.6 + 0.4 * sin(uTime * 0.7 + ip.x * 0.02);
    float k = smoothstep(SWAY_FROM, SWAY_TO, transformed.y) * SWAY_AMP * (1.0 + 2.0 * uRain) * gust;
    transformed.x += (sin(uTime * 1.9 + ph) + 0.5 * sin(uTime * 4.7 + ph * 2.0)) * k * uWind.x * 0.5;
    transformed.z += (cos(uTime * 1.6 + ph) + 0.5 * sin(uTime * 5.3 + ph)) * k * uWind.y * 0.5;
  }
`;

export function foliageMaterial(shared, { map = null, from = 1.5, to = 7, amp = 0.12, roughness = 0.8 } = {}) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness, metalness: 0, vertexColors: true, side: THREE.DoubleSide, map, alphaTest: 0.5 });
  m.onBeforeCompile = (sh) => {
    link(sh, shared, ['uTime', 'uRain', 'uWind']);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n uniform float uTime; uniform float uRain; uniform vec2 uWind;
        #define SWAY_FROM ${from.toFixed(2)}
        #define SWAY_TO ${to.toFixed(2)}
        #define SWAY_AMP ${amp.toFixed(3)}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + SWAY);
  };
  m.customProgramCacheKey = () => `toofan-foliage-${from}-${to}-${amp}`;
  return m;
}

// ---------------------------------------------------------------- light sources
const INSTANCED_VERT = /* glsl */ `
varying vec3 vWorld;
varying vec3 vColor;
flat varying float vSeed;
void main(){
  vec4 lp = vec4(position, 1.0);
  vSeed = 0.5;
  #ifdef USE_INSTANCING
    lp = instanceMatrix * lp;
    vSeed = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
  #endif
  vec4 wp = modelMatrix * lp;
  vWorld = wp.xyz;
  #ifdef USE_INSTANCING_COLOR
    vColor = instanceColor;
  #else
    vColor = vec3(1.0);
  #endif
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

// mode: 'night' = only on at night (street lamps), 'always' (car lights), 'blink' (antennas)
export function glowMaterial(shared, { mode = 'always', intensity = 2.0 } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared, uIntensity: { value: intensity } },
    defines: { MODE_NIGHT: mode === 'night' ? 1 : 0, MODE_BLINK: mode === 'blink' ? 1 : 0 },
    vertexShader: INSTANCED_VERT,
    fragmentShader: /* glsl */ `
      ${COMMON}
      uniform float uIntensity;
      varying vec3 vWorld; varying vec3 vColor; flat varying float vSeed;
      void main(){
        vec3 col = vColor * uIntensity;
        #if MODE_NIGHT
          col *= mix(0.12, 1.0, uNight);
        #else
          col *= mix(0.55, 1.0, uNight);
        #endif
        #if MODE_BLINK
          col *= 0.15 + 0.85 * step(0.55, fract(uTime * 0.7 + vSeed));
        #endif
        col = applyFog(col, vWorld, 0.45);
        ${OUT}
      }
    `,
  });
}

export function neonMaterial(shared) {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vWorld; varying vec3 vColor; flat varying float vSeed; flat varying vec2 vSize;
      void main(){
        vUv = uv;
        vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        vSize = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));
        vSeed = fract(sin(dot(instanceMatrix[3].xyz, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(1.0, 0.2, 0.8);
        #endif
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      ${COMMON}
      varying vec2 vUv; varying vec3 vWorld; varying vec3 vColor; flat varying float vSeed; flat varying vec2 vSize;
      void main(){
        vec2 m = vUv * vSize;
        float bw = 0.18;
        float border = 1.0 - step(bw, m.x) * step(bw, m.y) * step(m.x, vSize.x - bw) * step(m.y, vSize.y - bw);
        vec2 g = (m - 0.5) / max(vSize - 1.0, vec2(0.1));
        bool tall = vSize.y > vSize.x;
        vec2 cells = tall ? vec2(1.0, floor(vSize.y / 1.3)) : vec2(floor(vSize.x / 1.1), 1.0);
        vec2 c = g * cells;
        vec2 cid = floor(c);
        vec2 cf = fract(c);
        float inside = step(0.0, g.x) * step(g.x, 1.0) * step(0.0, g.y) * step(g.y, 1.0);
        float r = hash12(cid + vSeed * 40.0);
        float stroke = 0.0;
        stroke += step(0.35, r) * step(abs(cf.x - 0.5), 0.09) * step(abs(cf.y - 0.5), 0.36);
        stroke += step(0.55, fract(r * 7.0)) * step(abs(cf.y - 0.2 - 0.6 * fract(r * 3.0)), 0.07) * step(abs(cf.x - 0.5), 0.32);
        stroke += step(0.7, fract(r * 11.0)) * step(abs(cf.x - 0.2), 0.07) * step(abs(cf.y - 0.5), 0.36);
        float lum = max(border, clamp(stroke, 0.0, 1.0) * inside);
        float flick = 1.0;
        if (vSeed > 0.86) flick = step(0.25, fract(sin(floor(uTime * 9.0) * 3.7 + vSeed * 50.0) * 43758.5));
        vec3 board = vec3(0.04, 0.04, 0.05);
        vec3 col = mix(board, vColor * 2.6 * mix(0.35, 1.0, uNight), lum * flick);
        col = applyFog(col, vWorld, 0.5);
        ${OUT}
      }
    `,
  });
}

// ---------------------------------------------------------------- water
export function waterMaterial(shared) {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared, uEnv: { value: null } },
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vWorld = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }
    `,
    fragmentShader: /* glsl */ `
      ${COMMON}
      uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uSunDir; uniform vec3 uSunColor; uniform float uRain;
      varying vec3 vWorld;
      void main(){
        vec2 p = vWorld.xz;
        float t = uTime;
        // wave normal from layered noise
        float e = 0.6;
        float h0 = fbm(p * 0.05 + t * 0.05) + 0.5 * vnoise(p * 0.4 - t * 0.4);
        float hx = fbm((p + vec2(e, 0.0)) * 0.05 + t * 0.05) + 0.5 * vnoise((p + vec2(e, 0.0)) * 0.4 - t * 0.4);
        float hz = fbm((p + vec2(0.0, e)) * 0.05 + t * 0.05) + 0.5 * vnoise((p + vec2(0.0, e)) * 0.4 - t * 0.4);
        vec3 n = normalize(vec3((h0 - hx) * (2.0 + uRain * 2.0), 1.0, (h0 - hz) * (2.0 + uRain * 2.0)));
        vec3 v = normalize(cameraPosition - vWorld);
        vec3 r = reflect(-v, n);
        float fres = 0.02 + 0.98 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
        vec3 sky = mix(uHorizon, uZenith, smoothstep(0.0, 0.5, max(r.y, 0.0)));
        vec3 deep = mix(vec3(0.01, 0.04, 0.06), vec3(0.002, 0.006, 0.012), uNight);
        vec3 col = mix(deep, sky, fres);
        float spec = pow(max(dot(r, uSunDir), 0.0), 300.0);
        col += uSunColor * spec * 4.0;
        // city lights glinting at night
        col += vec3(1.0, 0.6, 0.35) * step(0.992, hash12(floor(p * 1.6 + floor(t * 2.0)))) * 0.4 * uNight;
        col = applyFog(col, vWorld, 1.0);
        ${OUT}
      }
    `,
  });
}

// ---------------------------------------------------------------- sky
export function skyMaterial(shared, { env = false } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared },
    defines: { ENV_PASS: env ? 1 : 0 },
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main(){
        vDir = position;
        vec4 p = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }
    `,
    fragmentShader: /* glsl */ `
      ${COMMON}
      uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uSunDir; uniform vec3 uSunColor;
      uniform float uCloud; uniform float uFlash; uniform float uRain; uniform vec2 uWind;
      varying vec3 vDir;
      void main(){
        vec3 dir = normalize(vDir);
        float h = dir.y;
        vec3 col = mix(uHorizon, uZenith, pow(smoothstep(-0.02, 0.65, h), 0.55));
        col = mix(col, uHorizon * 0.55, smoothstep(0.0, -0.25, h));
        float day = 1.0 - uNight;
        // sun + atmospheric glow
        float sd = max(dot(dir, uSunDir), 0.0);
        col += uSunColor * (pow(sd, 900.0) * 30.0 + pow(sd, 12.0) * 0.35 + pow(sd, 3.0) * 0.08) * day * (1.0 - uCloud * 0.85);
        // moon + stars
        vec3 moonDir = normalize(vec3(-uSunDir.x, abs(uSunDir.y) * 0.8 + 0.25, -uSunDir.z));
        float md = dot(dir, moonDir);
        col += vec3(1.0, 0.96, 0.88) * smoothstep(0.99935, 0.99965, md) * 2.2 * uNight * (1.0 - uCloud * 0.8);
        col += vec3(0.3, 0.35, 0.5) * pow(max(md, 0.0), 120.0) * 0.4 * uNight;
        vec3 sdir = dir * 260.0;
        float s = hash12(floor(sdir.xz + sdir.y * 1.7));
        float star = step(0.9965, s) * smoothstep(0.08, 0.3, h) * uNight * (1.0 - uCloud);
        col += vec3(0.8, 0.85, 1.0) * star * (0.6 + 0.4 * sin(uTime * 2.0 + s * 100.0));
        // clouds on a plane above the city
        if (h > 0.0) {
          vec2 uv = dir.xz / (h + 0.12) * 0.55 + uWind * uTime * 0.004;
          float n = fbm(uv * 1.3) * 0.7 + fbm(uv * 3.1 + 7.0) * 0.3;
          float cover = smoothstep(1.0 - uCloud - 0.05, 1.0 - uCloud + 0.35, n) * smoothstep(0.0, 0.12, h);
          float thick = smoothstep(0.3, 0.9, n);
          vec3 lit = mix(vec3(0.95), vec3(0.55, 0.57, 0.6), uRain) * (0.6 + 0.5 * pow(sd, 4.0)) * mix(1.0, 0.75, thick);
          vec3 cloudDay = lit * (uHorizon * 0.5 + uSunColor * 0.5);
          vec3 cloudNight = vec3(0.07, 0.045, 0.06) * (1.0 - 0.5 * thick) + vec3(0.06, 0.03, 0.02); // under-lit by the city
          vec3 cloudCol = mix(cloudDay, cloudNight, uNight);
          col = mix(col, cloudCol, cover * 0.95);
          col += vec3(0.75, 0.8, 1.0) * uFlash * (0.08 + cover * 0.45);
        }
        col += vec3(0.6, 0.65, 0.8) * uFlash * 0.05;
        #if ENV_PASS
          // the env map lights the city: soften the blue so up-facing surfaces stay neutral
          col = mix(vec3(dot(col, vec3(0.299, 0.587, 0.114))), col, 0.5);
        #endif
        ${OUT}
      }
    `,
  });
}
