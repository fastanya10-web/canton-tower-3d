import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/* -------------------------------------------------------------------------- */
/* Constants & tiny utilities                                                 */
/* -------------------------------------------------------------------------- */

const TOWER_H = 450;
const TOTAL_H = 600;
const TWIST = THREE.MathUtils.degToRad(135);
const N_COLS = 24;
const N_RINGS = 46;
const BASE_Y = 6;
const DEG = Math.PI / 180;
const TAU = Math.PI * 2;

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOutQuint = (t) => 1 - Math.pow(1 - t, 5);

function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const random = mulberry32(0x600c0de);
const randomBetween = (a, b) => a + random() * (b - a);

function colorFromHex(hex) {
  return new THREE.Color(hex);
}

function setProgress(value, label) {
  const bar = document.getElementById("loadBar");
  const percent = document.getElementById("loadPercent");
  const status = document.getElementById("loadStatus");
  if (bar) bar.style.width = `${clamp(value, 0, 100).toFixed(1)}%`;
  if (percent) percent.textContent = `${String(Math.round(clamp(value, 0, 100))).padStart(2, "0")}%`;
  if (status && label) status.textContent = label;
}

function failScene(message) {
  window.__APP_ERRORS.push(String(message));
  const loader = document.getElementById("loader");
  const err = document.getElementById("loadError");
  if (loader) loader.classList.add("has-error");
  if (err) err.textContent = message;
}

/* -------------------------------------------------------------------------- */
/* DOM                                                                        */
/* -------------------------------------------------------------------------- */

const canvas = document.getElementById("scene");
const liveClock = document.getElementById("live-clock");
const paletteName = document.getElementById("paletteName");
const spots = [...document.querySelectorAll(".spot")];
const viewButtons = [...document.querySelectorAll("[data-view]")];
const paletteButtons = [...document.querySelectorAll("[data-palette]")];
const orbitToggle = document.getElementById("orbitToggle");
const labelToggle = document.getElementById("labelToggle");
const fullscreenBtn = document.getElementById("fullscreenBtn");
const towerExplodeBtn = document.getElementById("towerExplodeBtn");
const bridgeExplodeBtn = document.getElementById("bridgeExplodeBtn");
const followChip = document.getElementById("followChip");
const followName = document.getElementById("followName");
const exitFollowBtn = document.getElementById("exitFollowBtn");
const raceToast = document.getElementById("raceToast");
const watchRaceBtn = document.getElementById("watchRaceBtn");

const timeDial = document.getElementById("timeDial");
const dialThumb = document.getElementById("dialThumb");
const dialHand = document.getElementById("dialHand");
const dialTicks = document.getElementById("dialTicks");
const dialTime = document.getElementById("dialTime");
const dialPhase = document.getElementById("dialPhase");
const timeNowBtn = document.getElementById("timeNowBtn");
const dialHourButtons = [...document.querySelectorAll("[data-hour]")];

const heightControl = document.getElementById("heightControl");
const heightRail = document.getElementById("heightRail");
const heightHandle = document.getElementById("heightHandle");
const heightValue = document.getElementById("heightValue");
const heightMinorTicks = document.getElementById("heightMinorTicks");
const heightMajorTicks = document.getElementById("heightMajorTicks");

/* -------------------------------------------------------------------------- */
/* Renderer, scene, camera, controls                                          */
/* -------------------------------------------------------------------------- */

const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.7);
let renderer;

try {
  renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
    stencil: false,
  });
} catch (error) {
  failScene("无法创建 WebGL 渲染器，请更新浏览器或启用硬件加速。");
  throw error;
}

renderer.setPixelRatio(pixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.info.autoReset = true;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x8b7470, 0.00017);

const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 1, 14000);
camera.position.set(570, 322, 1030);

const controls = new OrbitControls(camera, canvas);
controls.target.set(0, 282, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.055;
controls.enablePan = false;
controls.autoRotate = true;
controls.autoRotateSpeed = 0.22;
controls.rotateSpeed = 0.55;
controls.zoomSpeed = 0.72;
controls.minDistance = 115;
controls.maxDistance = 2500;
controls.minPolarAngle = 0.12;
controls.maxPolarAngle = Math.PI / 2 - 0.018;
controls.update();

const composerTarget = new THREE.WebGLRenderTarget(1, 1, {
  type: THREE.HalfFloatType,
  samples: 2,
  colorSpace: THREE.LinearSRGBColorSpace,
});
const composer = new EffectComposer(renderer, composerTarget);
composer.setPixelRatio(pixelRatio);
composer.setSize(window.innerWidth, window.innerHeight);

const renderPass = new RenderPass(scene, camera);
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.44,
  0.68,
  0.82
);
const outputPass = new OutputPass();
composer.addPass(renderPass);
composer.addPass(bloomPass);
composer.addPass(outputPass);

/* -------------------------------------------------------------------------- */
/* Shared state                                                               */
/* -------------------------------------------------------------------------- */

const state = {
  timeOfDay: 18.7,
  phase: "黄昏",
  phaseEn: "GOLDEN HOUR",
  timeScrubbing: false,
  heightScrubbing: false,
  palette: "aurora",
  structure: false,
  towerExploded: false,
  bridgeExploded: false,
  autoRotate: true,
  labels: true,
  followedVehicle: null,
  introDone: false,
  userInteracted: false,
  elapsed: 0,
  cameraTween: null,
  currentFocus: "overview",
  quality: pixelRatio > 1.6 ? 1 : 0.85,
};

const MOODS = {
  day: {
    label: "日间",
    time: "10:24",
    skyZenith: 0x1e5a94,
    skyHorizon: 0xc4dae0,
    skyGround: 0x667069,
    sunColor: 0xfff4de,
    cloudLight: 0xffffff,
    cloudDark: 0x8da3b2,
    cloudCover: 0.22,
    sunDir: [-0.48, 0.60, 0.35],
    sunPower: 1.2,
    diskPower: 1.5,
    exposure: 0.94,
    fogColor: 0x9fb8bd,
    fogDensity: 0.000095,
    hemiSky: 0xb1d2e5,
    hemiGround: 0x59614e,
    hemiIntensity: 0.98,
    sunIntensity: 2.65,
    fillIntensity: 0.26,
    envIntensity: 0.92,
    stars: 0.0,
    led: 0.012,
    ledCols: 0.008,
    windows: 0.03,
    lamps: 0.02,
    interior: 0.06,
    envelope: 0.15,
    glass: 0.27,
    bloom: 0.13,
    waterDeep: 0x214854,
    waterSky: 0x789ca6,
    waterGlint: 1.05,
    waterTower: 0.015,
    dust: 0.0,
    tram: 0.18,
    beacons: 0.08,
    cloudSpeed: 0.42,
    base: 0.01,
  },
  dusk: {
    label: "黄昏",
    time: "18:42",
    skyZenith: 0x0a1d3c,
    skyHorizon: 0xed8b5f,
    skyGround: 0x1e2123,
    sunColor: 0xffb678,
    cloudLight: 0xffb987,
    cloudDark: 0x171f35,
    cloudCover: 0.24,
    sunDir: [-0.60, 0.20, -0.77],
    sunPower: 1.1,
    diskPower: 1.25,
    exposure: 1.01,
    fogColor: 0x3e474e,
    fogDensity: 0.00015,
    hemiSky: 0x506b8f,
    hemiGround: 0x27241f,
    hemiIntensity: 0.34,
    sunIntensity: 1.25,
    fillIntensity: 0.1,
    envIntensity: 0.48,
    stars: 0.28,
    led: 2.7,
    ledCols: 1.65,
    windows: 1.02,
    lamps: 0.86,
    interior: 0.24,
    envelope: 0.4,
    glass: 0.34,
    bloom: 0.6,
    waterDeep: 0x07141b,
    waterSky: 0x354c58,
    waterGlint: 0.65,
    waterTower: 0.55,
    dust: 0.3,
    tram: 1.25,
    beacons: 1.05,
    cloudSpeed: 0.66,
    base: 0.78,
  },
  night: {
    label: "夜色",
    time: "21:17",
    skyZenith: 0x010713,
    skyHorizon: 0x092130,
    skyGround: 0x020508,
    sunColor: 0xa7cee1,
    cloudLight: 0x3f5f78,
    cloudDark: 0x07111d,
    cloudCover: 0.08,
    sunDir: [-0.70, 0.23, -0.72],
    sunPower: 0.0,
    diskPower: 0.0,
    exposure: 1.06,
    fogColor: 0x03101a,
    fogDensity: 0.0002,
    hemiSky: 0x18344b,
    hemiGround: 0x040709,
    hemiIntensity: 0.21,
    sunIntensity: 0.24,
    fillIntensity: 0.04,
    envIntensity: 0.2,
    stars: 1.0,
    led: 2.5,
    ledCols: 1.7,
    windows: 1.1,
    lamps: 1.08,
    interior: 0.3,
    envelope: 0.52,
    glass: 0.38,
    bloom: 0.82,
    waterDeep: 0x020a12,
    waterSky: 0x0b1c29,
    waterGlint: 0.3,
    waterTower: 0.68,
    dust: 0.38,
    tram: 1.5,
    beacons: 1.3,
    cloudSpeed: 0.2,
    base: 0.95,
  },
};

const PALETTES = {
  aurora: {
    name: "极光",
    colors: [0x2cdcff, 0x6bffd2, 0x8b87ff],
  },
  pearl: {
    name: "珠光",
    colors: [0xffe9c4, 0xf4fbff, 0x9ee1d8],
  },
  ember: {
    name: "鎏金",
    colors: [0xffcd6d, 0xff8f4d, 0xff5b83],
  },
  canton: {
    name: "花城",
    colors: [0xff7dbb, 0xac8cff, 0x5de4ff],
  },
};

/* -------------------------------------------------------------------------- */
/* Environment map                                                           */
/* -------------------------------------------------------------------------- */

function makeEnvironmentMap() {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 512;
  const ctx = c.getContext("2d");
  const sky = ctx.createLinearGradient(0, 0, 0, 512);
  sky.addColorStop(0, "#3e6d9b");
  sky.addColorStop(0.43, "#a8c6d7");
  sky.addColorStop(0.54, "#e6d3b3");
  sky.addColorStop(0.57, "#6b6557");
  sky.addColorStop(1, "#171b1d");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 1024, 512);

  const glow = ctx.createRadialGradient(780, 255, 0, 780, 255, 130);
  glow.addColorStop(0, "rgba(255, 238, 201, .95)");
  glow.addColorStop(0.15, "rgba(255, 209, 147, .55)");
  glow.addColorStop(1, "rgba(255, 190, 125, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(620, 95, 330, 330);

  const texture = new THREE.CanvasTexture(c);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromEquirectangular(texture).texture;
  pmrem.dispose();
  texture.dispose();
  scene.environment = env;
}

makeEnvironmentMap();
setProgress(18, "正在搭建珠江岸线");

/* -------------------------------------------------------------------------- */
/* Lights                                                                     */
/* -------------------------------------------------------------------------- */

const hemi = new THREE.HemisphereLight(0x8da7ce, 0x4d4138, 0.72);
scene.add(hemi);

const sunLight = new THREE.DirectionalLight(0xffc68d, 2.1);
sunLight.position.set(-900, 480, -420);
sunLight.target.position.set(0, 220, 0);
sunLight.castShadow = true;
const shadowMapSize = Math.min(window.innerWidth, window.innerHeight) < 720 ? 1024 : 2048;
sunLight.shadow.mapSize.set(shadowMapSize, shadowMapSize);
sunLight.shadow.camera.near = 10;
sunLight.shadow.camera.far = 2800;
sunLight.shadow.camera.left = -430;
sunLight.shadow.camera.right = 430;
sunLight.shadow.camera.top = 760;
sunLight.shadow.camera.bottom = -160;
sunLight.shadow.bias = -0.00035;
sunLight.shadow.normalBias = 1.2;
sunLight.shadow.radius = 2.4;
scene.add(sunLight);
scene.add(sunLight.target);

const fillLight = new THREE.DirectionalLight(0x6e94b5, 0.28);
fillLight.position.set(600, 520, 860);
scene.add(fillLight);

const baseLights = [];
for (let i = 0; i < 4; i += 1) {
  const light = new THREE.PointLight(i % 2 === 0 ? 0xffc887 : 0x90dcdf, 0, 250, 2);
  const a = (i / 4) * TAU + 0.6;
  light.position.set(Math.cos(a) * 60, 15, Math.sin(a) * 60);
  scene.add(light);
  baseLights.push(light);
}

/* -------------------------------------------------------------------------- */
/* Sky dome                                                                   */
/* -------------------------------------------------------------------------- */

const skyUniforms = {
  uZenith: { value: colorFromHex(MOODS.dusk.skyZenith) },
  uHorizon: { value: colorFromHex(MOODS.dusk.skyHorizon) },
  uGround: { value: colorFromHex(MOODS.dusk.skyGround) },
  uSunColor: { value: colorFromHex(MOODS.dusk.sunColor) },
  uCloudLight: { value: colorFromHex(MOODS.dusk.cloudLight) },
  uCloudDark: { value: colorFromHex(MOODS.dusk.cloudDark) },
  uSunDir: { value: new THREE.Vector3(-0.78, 0.19, -0.44).normalize() },
  uSunPower: { value: 3.0 },
  uDiskPower: { value: 2.6 },
  uCloudCover: { value: 0.47 },
  uCloudSpeed: { value: 0.72 },
  uTime: { value: 0 },
};

const sky = new THREE.Mesh(
  new THREE.SphereGeometry(6200, 48, 32),
  new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      uniform vec3 uSunColor;
      uniform vec3 uCloudLight;
      uniform vec3 uCloudDark;
      uniform vec3 uSunDir;
      uniform float uSunPower;
      uniform float uDiskPower;
      uniform float uCloudCover;
      uniform float uCloudSpeed;
      uniform float uTime;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float valueNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbm(vec2 p) {
        float value = 0.0;
        float amplitude = 0.5;
        mat2 rotate = mat2(0.8, -0.6, 0.6, 0.8);
        for (int i = 0; i < 4; i++) {
          value += amplitude * valueNoise(p);
          p = rotate * p * 2.03 + 17.1;
          amplitude *= 0.5;
        }
        return value;
      }

      void main() {
        vec3 dir = normalize(vDir);
        float height = dir.y;
        float sunrise = smoothstep(-0.02, 0.22, height);

        vec3 col = mix(uHorizon, uZenith, pow(sunrise, 0.78));
        col = mix(col, uZenith * 0.9, smoothstep(0.24, 0.95, height) * 0.32);

        float horizonGlow = exp(-max(height, 0.0) * 10.0);
        col = mix(col, uHorizon, horizonGlow * 0.34);

        vec3 sunDir = normalize(uSunDir);
        float sunDot = max(dot(dir, sunDir), 0.0);
        vec3 sunHorizontal = normalize(vec3(sunDir.x, 0.0, sunDir.z));
        vec3 dirHorizontal = normalize(vec3(dir.x, 0.0, dir.z));
        float sideGlow = pow(max(dot(dirHorizontal, sunHorizontal), 0.0), 12.0);
        float sunsetBand = sideGlow * exp(-max(height, 0.0) * 7.0);
        col += uSunColor * sunsetBand * 0.22 * uSunPower;

        float sunDisc = pow(sunDot, 2400.0);
        float sunHalo = pow(sunDot, 110.0);
        float sunWide = pow(sunDot, 9.0);
        col += uSunColor * sunDisc * 2.5 * uDiskPower;
        col += uSunColor * sunHalo * 0.18 * uSunPower;
        col += uSunColor * sunWide * 0.012 * uSunPower;

        vec2 cloudUv = dir.xz / (abs(dir.y) + 0.16);
        cloudUv += vec2(uTime * uCloudSpeed * 0.004, uTime * uCloudSpeed * 0.0018);
        float warp = fbm(cloudUv * 0.55 + vec2(4.2, 8.7));
        cloudUv += (warp - 0.5) * 0.62;
        float cloudNoise = fbm(cloudUv * 1.65 + vec2(11.3, 2.4));
        float cloudMask = smoothstep(0.46, 0.62, cloudNoise);
        cloudMask *= smoothstep(0.006, 0.1, height);
        cloudMask *= 1.0 - smoothstep(0.52, 0.86, height);
        cloudMask *= mix(1.0, 0.16, pow(sunDot, 6.0));
        cloudMask *= uCloudCover;

        float wispNoise = fbm(cloudUv * 3.2 + vec2(3.6, 7.1) + uTime * 0.002);
        float wispMask = smoothstep(0.5, 0.67, wispNoise);
        wispMask *= smoothstep(0.045, 0.16, height);
        wispMask *= (1.0 - smoothstep(0.4, 0.74, height));
        wispMask *= uCloudCover * 0.34;

        float cloudLight = clamp(pow(sunDot, 5.0) * 1.15 + horizonGlow * 0.4 + 0.05, 0.0, 1.0);
        vec3 cloudColor = mix(uCloudDark, uCloudLight, cloudLight);
        col = mix(col, cloudColor, clamp(cloudMask * 0.88 + wispMask * 0.3, 0.0, 0.82));

        float groundMask = smoothstep(0.012, -0.10, height);
        col = mix(col, uGround, groundMask);

        float dither = hash21(gl_FragCoord.xy + uTime * 31.0) * 0.004 - 0.002;
        col += dither;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  })
);
sky.renderOrder = -1000;
sky.frustumCulled = false;
scene.add(sky);

/* -------------------------------------------------------------------------- */
/* Stars                                                                      */
/* -------------------------------------------------------------------------- */

const starCount = 1450;
const starPositions = new Float32Array(starCount * 3);
const starSizes = new Float32Array(starCount);
const starPhases = new Float32Array(starCount);
const starRandom = mulberry32(0x5aaa91);

for (let i = 0; i < starCount; i += 1) {
  const theta = starRandom() * TAU;
  const v = starRandom() * 0.95 + 0.05;
  const phi = Math.acos(1 - v);
  const radius = 5200;
  starPositions[i * 3] = Math.sin(phi) * Math.cos(theta) * radius;
  starPositions[i * 3 + 1] = Math.abs(Math.cos(phi)) * radius + 20;
  starPositions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * radius;
  const roll = starRandom();
  starSizes[i] = roll > 0.94 ? randomBetween(2.0, 3.3) : randomBetween(0.75, 1.75);
  starPhases[i] = starRandom() * TAU;
}

const starGeometry = new THREE.BufferGeometry();
starGeometry.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
starGeometry.setAttribute("aSize", new THREE.BufferAttribute(starSizes, 1));
starGeometry.setAttribute("aPhase", new THREE.BufferAttribute(starPhases, 1));

const starMaterial = new THREE.ShaderMaterial({
  uniforms: {
    uTime: { value: 0 },
    uOpacity: { value: 0.0 },
    uPixelRatio: { value: pixelRatio },
  },
  transparent: true,
  depthWrite: false,
  depthTest: true,
  blending: THREE.AdditiveBlending,
  fog: false,
  vertexShader: /* glsl */ `
    attribute float aSize;
    attribute float aPhase;
    uniform float uTime;
    uniform float uPixelRatio;
    varying float vAlpha;
    varying float vGlow;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mv;
      float twinkle = 0.64 + 0.36 * sin(uTime * 0.72 + aPhase * 5.0);
      gl_PointSize = aSize * uPixelRatio * 1.24 * (0.86 + 0.14 * twinkle);
      vAlpha = twinkle;
      vGlow = aSize > 2.0 ? 1.0 : 0.0;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform float uOpacity;
    varying float vAlpha;
    varying float vGlow;
    void main() {
      vec2 p = gl_PointCoord - 0.5;
      float d = length(p);
      float core = smoothstep(0.17, 0.0, d);
      float halo = smoothstep(0.5, 0.0, d) * 0.25;
      float alpha = (core + halo) * uOpacity * vAlpha;
      vec3 col = mix(vec3(0.65, 0.82, 1.0), vec3(1.0, 0.92, 0.78), vGlow) * 1.55;
      if (alpha < 0.003) discard;
      gl_FragColor = vec4(col, alpha);
    }
  `,
});
const stars = new THREE.Points(starGeometry, starMaterial);
stars.frustumCulled = false;
stars.renderOrder = -900;
scene.add(stars);

/* -------------------------------------------------------------------------- */
/* Water                                                                      */
/* -------------------------------------------------------------------------- */

const waterUniforms = {
  uTime: { value: 0 },
  uDeep: { value: colorFromHex(MOODS.dusk.waterDeep) },
  uSky: { value: colorFromHex(MOODS.dusk.waterSky) },
  uSunColor: { value: colorFromHex(MOODS.dusk.sunColor) },
  uSunDir: { value: new THREE.Vector3(-0.78, 0.19, -0.44).normalize() },
  uGlint: { value: 1.1 },
  uTowerGlow: { value: 0.35 },
  uTowerColor: { value: colorFromHex(PALETTES.aurora.colors[0]) },
  uFogColor: { value: colorFromHex(MOODS.dusk.fogColor) },
  uFogDensity: { value: MOODS.dusk.fogDensity },
};

const water = new THREE.Mesh(
  new THREE.PlaneGeometry(6200, 900, 1, 1),
  new THREE.ShaderMaterial({
    uniforms: waterUniforms,
    transparent: false,
    depthWrite: true,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vWorld;
      uniform float uTime;
      uniform vec3 uDeep;
      uniform vec3 uSky;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      uniform vec3 uTowerColor;
      uniform float uGlint;
      uniform float uTowerGlow;
      uniform vec3 uFogColor;
      uniform float uFogDensity;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise21(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        vec2 p = vWorld.xz;
        float wave1 = sin(p.x * 0.045 + uTime * 0.48) * 0.5 + sin(p.y * 0.085 - uTime * 0.32) * 0.5;
        float wave2 = sin((p.x + p.y) * 0.105 + uTime * 0.58) * 0.5;
        float wave3 = sin(p.x * 0.012 - p.y * 0.036 + uTime * 0.19) * 0.5;
        vec3 normal = normalize(vec3(
          -0.034 * wave1 - 0.014 * wave2,
          1.0,
          -0.028 * wave2 - 0.012 * wave3
        ));

        vec3 viewDir = normalize(cameraPosition - vWorld);
        float fresnel = pow(1.0 - clamp(dot(normal, viewDir), 0.0, 1.0), 2.35);
        vec3 color = mix(uDeep, uSky, 0.08 + fresnel * 0.62);

        vec3 sunDir = normalize(uSunDir);
        vec3 reflected = reflect(-sunDir, normal);
        float glint = pow(max(dot(reflected, viewDir), 0.0), 260.0);
        color += uSunColor * glint * (0.2 + uGlint * 0.4);

        float softNoise = noise21(vec2(p.x * 0.022, p.y * 0.055 + uTime * 0.025));
        float rippleHighlight = smoothstep(0.58, 0.86, softNoise);
        color += uSky * rippleHighlight * (0.07 + fresnel * 0.08);

        // Broken reflections of the far-bank skyline.
        float nearFarBank = 1.0 - smoothstep(-1120.0, -780.0, vWorld.z);
        float skylineStreak = smoothstep(
          0.4,
          0.82,
          noise21(vec2(vWorld.x * 0.02, 2.4)) * 0.62 +
          sin(vWorld.x * 0.032 + uTime * 0.025) * 0.18 + 0.28
        );
        float rippleBand = 0.58 + 0.42 * sin(vWorld.z * 0.09 - uTime * 0.82 + vWorld.x * 0.017);
        vec3 cityReflectionColor = mix(vec3(0.25, 0.4, 0.5), uSunColor, 0.55);
        color += cityReflectionColor * nearFarBank * skylineStreak * rippleBand * 0.095;

        // Softly broken tower light reflection near the south bank.
        float towerGlowBand = exp(-abs(vWorld.x) * 0.016) *
          smoothstep(-820.0, -205.0, vWorld.z);
        float shimmer = 0.5 + 0.5 * sin(p.y * 0.12 - uTime * 1.05 + p.x * 0.026);
        float longRipple = 0.6 + 0.4 * sin(p.y * 0.032 + p.x * 0.012 + uTime * 0.4);
        color += uTowerColor * towerGlowBand * shimmer * longRipple * uTowerGlow * 0.3;

        float distanceToCamera = length(cameraPosition - vWorld);
        float fogFactor = 1.0 - exp(-pow(uFogDensity * distanceToCamera, 2.0));
        color = mix(color, uFogColor, clamp(fogFactor, 0.0, 1.0));
        gl_FragColor = vec4(color, 1.0);
      }
    `,
  })
);
water.rotation.x = -Math.PI / 2;
water.position.set(0, -1.8, -670);
scene.add(water);

setProgress(26, "正在生成双曲面网格");


/* -------------------------------------------------------------------------- */
/* Profile & structural math                                                  */
/* -------------------------------------------------------------------------- */

const PROFILE_POINTS = [
  [0, 41.0, 30.2],
  [22, 40.1, 29.5],
  [58, 37.4, 27.5],
  [105, 34.0, 25.0],
  [150, 30.2, 22.2],
  [192, 26.1, 19.2],
  [228, 22.4, 16.6],
  [258, 19.6, 14.7],
  [278, 18.2, 13.7],
  [296, 18.1, 13.6],
  [320, 19.1, 14.3],
  [352, 21.3, 15.9],
  [386, 23.8, 17.7],
  [414, 25.9, 19.3],
  [434, 27.4, 20.5],
  [444, 28.2, 21.1],
  [450, 28.6, 21.4],
];

function makeMonotoneSpline(points) {
  const xs = points.map((point) => point[0]);
  const ys = points.map((point) => point[1]);
  const n = xs.length;
  const delta = new Array(n - 1);
  const slope = new Array(n);

  for (let i = 0; i < n - 1; i += 1) {
    delta[i] = (ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]);
  }

  slope[0] = delta[0];
  slope[n - 1] = delta[n - 2];
  for (let i = 1; i < n - 1; i += 1) {
    slope[i] = (delta[i - 1] + delta[i]) * 0.5;
  }

  for (let i = 0; i < n - 1; i += 1) {
    if (Math.abs(delta[i]) < 1e-7) {
      slope[i] = 0;
      slope[i + 1] = 0;
      continue;
    }
    const a = slope[i] / delta[i];
    const b = slope[i + 1] / delta[i];
    const magnitude = a * a + b * b;
    if (magnitude > 9) {
      const factor = 3 / Math.sqrt(magnitude);
      slope[i] = factor * a * delta[i];
      slope[i + 1] = factor * b * delta[i];
    }
  }

  return function evaluate(x) {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let lo = 0;
    let hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (xs[mid] <= x) lo = mid;
      else hi = mid;
    }
    const h = xs[lo + 1] - xs[lo];
    const t = (x - xs[lo]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * ys[lo] +
      (t3 - 2 * t2 + t) * h * slope[lo] +
      (-2 * t3 + 3 * t2) * ys[lo + 1] +
      (t3 - t2) * h * slope[lo + 1]
    );
  };
}

const profileRX = makeMonotoneSpline(PROFILE_POINTS.map((point) => [point[0], point[1]]));
const profileRZ = makeMonotoneSpline(PROFILE_POINTS.map((point) => [point[0], point[2]]));

function profileAt(y) {
  return { rx: profileRX(y), rz: profileRZ(y) };
}

function twistAt(y) {
  const t = clamp(y / TOWER_H, 0, 1);
  return TWIST * Math.pow(t, 1.08);
}

function columnPoint(index, y, offset = 0) {
  const angle = (index / N_COLS) * TAU + twistAt(y);
  const { rx, rz } = profileAt(y);
  return new THREE.Vector3(
    (rx + offset) * Math.cos(angle),
    y,
    (rz + offset) * Math.sin(angle)
  );
}

function ellipsePoint(y, rx, rz, angle) {
  return new THREE.Vector3(rx * Math.cos(angle), y, rz * Math.sin(angle));
}

/* -------------------------------------------------------------------------- */
/* Geometry helpers                                                           */
/* -------------------------------------------------------------------------- */

function createEllipseTubeGeometry(y, rx, rz, phase = 0, tubeRadius = 0.34, tubularSegments = 128, radialSegments = 6) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i < tubularSegments; i += 1) {
    const u = i / tubularSegments;
    const angle = u * TAU + phase;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const cx = rx * cos;
    const cz = rz * sin;

    for (let j = 0; j < radialSegments; j += 1) {
      const v = j / radialSegments;
      const beta = v * TAU;
      const cosB = Math.cos(beta);
      const sinB = Math.sin(beta);
      const nx = cos * cosB;
      const ny = sinB;
      const nz = sin * cosB;
      positions.push(cx + nx * tubeRadius, y + ny * tubeRadius, cz + nz * tubeRadius);
      normals.push(nx, ny, nz);
      uvs.push(u, v);
    }
  }

  for (let i = 0; i < tubularSegments; i += 1) {
    const nextI = (i + 1) % tubularSegments;
    for (let j = 0; j < radialSegments; j += 1) {
      const nextJ = (j + 1) % radialSegments;
      const a = i * radialSegments + j;
      const b = nextI * radialSegments + j;
      const c = nextI * radialSegments + nextJ;
      const d = i * radialSegments + nextJ;
      indices.push(a, b, d, b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

function createColumnGeometry(index, offset = 0, radiusStart = 0.82, radiusEnd = 0.38, radialSegments = 7) {
  const points = [];
  const steps = 72;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const y = BASE_Y + (TOWER_H - BASE_Y - 1.8) * t;
    points.push(columnPoint(index, y, offset));
  }

  const curve = new THREE.CatmullRomCurve3(points, false, "catmullrom", 0.5);
  const tubularSegments = 132;
  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= tubularSegments; i += 1) {
    const t = i / tubularSegments;
    const point = curve.getPointAt(t);
    const radius = lerp(radiusStart, radiusEnd, Math.pow(t, 0.72));
    const normal = frames.normals[i];
    const binormal = frames.binormals[i];

    for (let j = 0; j <= radialSegments; j += 1) {
      const v = j / radialSegments;
      const angle = v * TAU;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const nx = normal.x * cos + binormal.x * sin;
      const ny = normal.y * cos + binormal.y * sin;
      const nz = normal.z * cos + binormal.z * sin;
      positions.push(point.x + nx * radius, point.y + ny * radius, point.z + nz * radius);
      normals.push(nx, ny, nz);
      uvs.push(t * 9, v);
    }
  }

  for (let i = 0; i < tubularSegments; i += 1) {
    for (let j = 0; j < radialSegments; j += 1) {
      const a = i * (radialSegments + 1) + j;
      const b = (i + 1) * (radialSegments + 1) + j;
      const c = (i + 1) * (radialSegments + 1) + j + 1;
      const d = i * (radialSegments + 1) + j + 1;
      indices.push(a, b, d, b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

function createFlatAnnulusGeometry(rxOuter, rzOuter, rxInner, rzInner, y, segments = 96) {
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let i = 0; i < segments; i += 1) {
    const angle = (i / segments) * TAU;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    positions.push(rxOuter * cos, y, rzOuter * sin);
    uvs.push(0.5 + cos * 0.5, 0.5 + sin * 0.5);
    positions.push(rxInner * cos, y, rzInner * sin);
    uvs.push(0.5 + cos * 0.5, 0.5 + sin * 0.5);
  }
  for (let i = 0; i < segments; i += 1) {
    const next = (i + 1) % segments;
    const a = i * 2;
    const b = next * 2;
    indices.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function addStrutGeometry(target, from, to, radius = 0.16, radialSegments = 5) {
  const direction = new THREE.Vector3().subVectors(to, from);
  const length = direction.length();
  if (length < 0.001) return;
  const geometry = new THREE.CylinderGeometry(radius, radius, length, radialSegments, 1, true);
  const quaternion = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    direction.normalize()
  );
  const midpoint = new THREE.Vector3().addVectors(from, to).multiplyScalar(0.5);
  geometry.applyMatrix4(new THREE.Matrix4().compose(midpoint, quaternion, new THREE.Vector3(1, 1, 1)));
  target.push(geometry);
}

function addVerticalPost(target, x, y, z, height, radius = 0.055) {
  const geometry = new THREE.CylinderGeometry(radius, radius, height, 4, 1, true);
  geometry.translate(x, y + height * 0.5, z);
  target.push(geometry);
}

function createRadialGlowTexture(size = 128) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.12, "rgba(255,255,255,.95)");
  gradient.addColorStop(0.34, "rgba(255,255,255,.35)");
  gradient.addColorStop(0.72, "rgba(255,255,255,.05)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const glowTexture = createRadialGlowTexture(128);

/* -------------------------------------------------------------------------- */
/* Materials                                                                  */
/* -------------------------------------------------------------------------- */

const steelMaterial = new THREE.MeshStandardMaterial({
  color: 0xc8cfd4,
  metalness: 0.92,
  roughness: 0.29,
  envMapIntensity: 1.25,
});

const steelDarkMaterial = new THREE.MeshStandardMaterial({
  color: 0x7d878e,
  metalness: 0.88,
  roughness: 0.36,
  envMapIntensity: 1.0,
});

const deckMaterial = new THREE.MeshStandardMaterial({
  color: 0x262a2c,
  metalness: 0.52,
  roughness: 0.42,
  envMapIntensity: 0.9,
});

const darkMetalMaterial = new THREE.MeshStandardMaterial({
  color: 0x161c20,
  metalness: 0.7,
  roughness: 0.48,
  envMapIntensity: 0.8,
});

const trimMaterial = new THREE.MeshStandardMaterial({
  color: 0xb99a67,
  metalness: 0.88,
  roughness: 0.27,
  envMapIntensity: 1.2,
  emissive: 0x3a240d,
  emissiveIntensity: 0.25,
});

const glassMaterial = new THREE.MeshPhysicalMaterial({
  color: 0xa7d0d8,
  metalness: 0.05,
  roughness: 0.045,
  transparent: true,
  opacity: 0.22,
  side: THREE.DoubleSide,
  depthWrite: false,
  envMapIntensity: 1.8,
  clearcoat: 1,
  clearcoatRoughness: 0.08,
});

const darkGlassMaterial = new THREE.MeshPhysicalMaterial({
  color: 0x16242b,
  metalness: 0.5,
  roughness: 0.12,
  transparent: true,
  opacity: 0.62,
  side: THREE.DoubleSide,
  depthWrite: false,
  envMapIntensity: 1.2,
  clearcoat: 1,
  clearcoatRoughness: 0.08,
});

const towerGlassMaterial = new THREE.ShaderMaterial({
  uniforms: {
    uTime: { value: 0 },
    uOpacity: { value: 0.28 },
    uTint: { value: colorFromHex(0x6cb9c6) },
    uWarm: { value: colorFromHex(0xe0bb86) },
    uIntensity: { value: 0.85 },
  },
  transparent: true,
  depthWrite: false,
  side: THREE.DoubleSide,
  blending: THREE.NormalBlending,
  vertexShader: /* glsl */ `
    varying vec3 vWorld;
    varying vec3 vNormalW;
    varying vec2 vUv;
    void main() {
      vec4 world = modelMatrix * vec4(position, 1.0);
      vWorld = world.xyz;
      vNormalW = normalize(mat3(modelMatrix) * normal);
      vUv = uv;
      gl_Position = projectionMatrix * viewMatrix * world;
    }
  `,
  fragmentShader: /* glsl */ `
    varying vec3 vWorld;
    varying vec3 vNormalW;
    varying vec2 vUv;
    uniform float uTime;
    uniform float uOpacity;
    uniform vec3 uTint;
    uniform vec3 uWarm;
    uniform float uIntensity;

    void main() {
      vec3 viewDir = normalize(cameraPosition - vWorld);
      float fresnel = pow(1.0 - abs(dot(normalize(vNormalW), viewDir)), 2.35);
      float scan = smoothstep(0.60, 1.0, sin(vWorld.y * 0.55 - uTime * 0.22 + atan(vWorld.z, vWorld.x) * 2.0));
      float heightMix = smoothstep(30.0, 450.0, vWorld.y);
      vec3 tint = mix(uTint, uWarm, heightMix * 0.42);
      float alpha = uOpacity * (0.024 + fresnel * 0.56 + scan * 0.02);
      gl_FragColor = vec4(tint * uIntensity * (0.7 + fresnel * 0.8), alpha);
    }
  `,
});

const interiorMaterial = new THREE.MeshBasicMaterial({
  vertexColors: true,
  transparent: true,
  opacity: 0.72,
  side: THREE.DoubleSide,
  depthWrite: false,
});

const goldGlowMaterial = new THREE.MeshBasicMaterial({
  color: new THREE.Color(0xffdda0).multiplyScalar(1.5),
  transparent: true,
  opacity: 0.8,
});

const coolGlowMaterial = new THREE.MeshBasicMaterial({
  color: new THREE.Color(0xa8e9ff).multiplyScalar(1.2),
  transparent: true,
  opacity: 0.6,
});

const tramGlowMaterial = new THREE.MeshBasicMaterial({
  color: new THREE.Color(0xffd39c).multiplyScalar(1.5),
  transparent: true,
  opacity: 0.9,
});

/* Animated LED ribbons ----------------------------------------------------- */

const structureGlowColor = colorFromHex(0x10565e);
const ledVisuals = [];
let lastLEDUpdate = -10;

function createLEDVisual(geometries, kind) {
  const geometry = mergeGeometries(geometries, false);
  const positions = geometry.attributes.position;
  const colorArray = new Float32Array(positions.count * 3);
  const colorAttribute = new THREE.BufferAttribute(colorArray, 3);
  colorAttribute.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("color", colorAttribute);

  const material = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    fog: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = 3;

  const visual = {
    mesh,
    geometry,
    kind,
    colorAttribute,
    colorArray,
    positions,
    boost: kind === "ring" ? 1.0 : 0.72,
  };
  ledVisuals.push(visual);
  return mesh;
}

const ledColorA = new THREE.Color();
const ledColorB = new THREE.Color();
const ledColorC = new THREE.Color();
const ledMixed = new THREE.Color();

function updateLEDVisuals(time) {
  ledColorA.copy(currentPalette.a);
  ledColorB.copy(currentPalette.b);
  ledColorC.copy(currentPalette.c);

  for (const visual of ledVisuals) {
    const positionArray = visual.positions.array;
    const colorArray = visual.colorArray;
    const count = visual.positions.count;
    const isRing = visual.kind === "ring";

    for (let i = 0; i < count; i += 1) {
      const x = positionArray[i * 3];
      const y = positionArray[i * 3 + 1];
      const z = positionArray[i * 3 + 2];
      const angle = Math.atan2(z, x);
      const rawFlow = y * 0.00165 + angle * 0.105 + time * 0.018;
      const flow = rawFlow - Math.floor(rawFlow);

      if (flow < 0.52) {
        ledMixed.copy(ledColorA).lerp(ledColorB, flow / 0.52);
      } else {
        ledMixed.copy(ledColorB).lerp(ledColorC, (flow - 0.52) / 0.48);
      }

      const wave = 0.7 + 0.3 * Math.sin(y * 0.042 - time * 1.85 + angle * 4.0);
      const pulse = 0.84 + 0.16 * Math.sin(time * 0.9 + y * 0.01);
      const intensity = visual.boost * (isRing ? 1.75 : 1.38) * wave * pulse;

      colorArray[i * 3] = ledMixed.r * intensity;
      colorArray[i * 3 + 1] = ledMixed.g * intensity;
      colorArray[i * 3 + 2] = ledMixed.b * intensity;
    }

    visual.colorAttribute.needsUpdate = true;
  }
  lastLEDUpdate = time;
}

const animated = {
  glassMaterials: [glassMaterial, darkGlassMaterial],
  interiorMaterials: [interiorMaterial],
  glowMaterials: [goldGlowMaterial, coolGlowMaterial, tramGlowMaterial],
  beacons: [],
  capsules: [],
  elevatorCars: [],
  envLights: baseLights,
};

/* -------------------------------------------------------------------------- */
/* Tower                                                                      */
/* -------------------------------------------------------------------------- */

const towerGroup = new THREE.Group();
towerGroup.name = "CantonTower";
scene.add(towerGroup);

setProgress(36, "编织 24 根空间钢柱");

/* Outer structural cage ---------------------------------------------------- */

const ringGeometries = [];
const ledRingGeometries = [];
const ringHeights = [];

for (let i = 0; i < N_RINGS; i += 1) {
  const y = BASE_Y + (i / (N_RINGS - 1)) * (TOWER_H - BASE_Y);
  const { rx, rz } = profileAt(y);
  const phase = twistAt(y);
  const thickness = lerp(0.47, 0.25, i / (N_RINGS - 1));
  ringHeights.push(y);

  ringGeometries.push(
    createEllipseTubeGeometry(y, rx, rz, phase, thickness, 136, 6)
  );

  if (i % 2 === 0 && i > 1) {
    ledRingGeometries.push(
      createEllipseTubeGeometry(y + thickness + 0.04, rx + 0.92, rz + 0.92, phase, 0.125, 160, 5)
    );
  }
}

const ringMesh = new THREE.Mesh(mergeGeometries(ringGeometries, false), steelMaterial);
ringMesh.castShadow = true;
ringMesh.receiveShadow = true;
towerGroup.add(ringMesh);

const ledRingMesh = createLEDVisual(ledRingGeometries, "ring");
towerGroup.add(ledRingMesh);

const columnGeometries = [];
const ledColumnGeometries = [];

for (let i = 0; i < N_COLS; i += 1) {
  columnGeometries.push(createColumnGeometry(i, 0, 0.80, 0.36, 7));
  const ledPoints = [];
  for (let step = 0; step <= 80; step += 1) {
    const t = step / 80;
    const y = 13 + t * (TOWER_H - 25);
    ledPoints.push(columnPoint(i, y, 1.42));
  }
  const ledCurve = new THREE.CatmullRomCurve3(ledPoints, false, "catmullrom", 0.5);
  ledColumnGeometries.push(new THREE.TubeGeometry(ledCurve, 96, 0.085, 4, false));
}

const columnMesh = new THREE.Mesh(mergeGeometries(columnGeometries, false), steelMaterial);
columnMesh.castShadow = true;
columnMesh.receiveShadow = true;
towerGroup.add(columnMesh);

const ledColumnMesh = createLEDVisual(ledColumnGeometries, "columns");
towerGroup.add(ledColumnMesh);

/* Nodes -------------------------------------------------------------------- */

const nodeGeometry = new THREE.SphereGeometry(0.64, 8, 6);
const nodeMaterial = new THREE.MeshStandardMaterial({
  color: 0x9ea7ac,
  metalness: 0.95,
  roughness: 0.22,
  envMapIntensity: 1.35,
});
const nodeMesh = new THREE.InstancedMesh(nodeGeometry, nodeMaterial, N_RINGS * N_COLS);
nodeMesh.castShadow = false;
nodeMesh.receiveShadow = true;
const nodeDummy = new THREE.Object3D();
let nodeIndex = 0;
for (let i = 0; i < N_RINGS; i += 1) {
  const y = ringHeights[i];
  for (let j = 0; j < N_COLS; j += 1) {
    const point = columnPoint(j, y, 0);
    nodeDummy.position.copy(point);
    const scale = i < 10 ? 1.12 : 0.9;
    nodeDummy.scale.setScalar(scale);
    nodeDummy.rotation.set(0, 0, 0);
    nodeDummy.updateMatrix();
    nodeMesh.setMatrixAt(nodeIndex, nodeDummy.matrix);
    nodeIndex += 1;
  }
}
nodeMesh.instanceMatrix.needsUpdate = true;
towerGroup.add(nodeMesh);

/* Diagonal cross bracing --------------------------------------------------- */

const braceGeometry = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true);
const braceMaterial = new THREE.MeshStandardMaterial({
  color: 0xaab1b4,
  metalness: 0.9,
  roughness: 0.34,
  envMapIntensity: 1.05,
});
const braceMesh = new THREE.InstancedMesh(braceGeometry, braceMaterial, (N_RINGS - 1) * N_COLS * 2);
const braceDummy = new THREE.Object3D();
let braceIndex = 0;
const upVector = new THREE.Vector3(0, 1, 0);

for (let ring = 0; ring < N_RINGS - 1; ring += 1) {
  const yA = ringHeights[ring];
  const yB = ringHeights[ring + 1];
  for (let col = 0; col < N_COLS; col += 1) {
    const next = (col + 1) % N_COLS;
    const pairs = [
      [columnPoint(col, yA, 0), columnPoint(next, yB, 0)],
      [columnPoint(next, yA, 0), columnPoint(col, yB, 0)],
    ];
    for (let p = 0; p < 2; p += 1) {
      const from = pairs[p][0];
      const to = pairs[p][1];
      const direction = new THREE.Vector3().subVectors(to, from);
      const length = direction.length();
      const thickness = lerp(0.21, 0.125, ring / (N_RINGS - 1));
      braceDummy.position.copy(from).add(to).multiplyScalar(0.5);
      braceDummy.quaternion.setFromUnitVectors(upVector, direction.normalize());
      braceDummy.scale.set(thickness, length, thickness);
      braceDummy.updateMatrix();
      braceMesh.setMatrixAt(braceIndex, braceDummy.matrix);
      braceIndex += 1;
    }
  }
}
braceMesh.instanceMatrix.needsUpdate = true;
braceMesh.castShadow = false;
towerGroup.add(braceMesh);

/* Glass envelope ----------------------------------------------------------- */

function createEnvelopeGeometry() {
  const segmentsU = 144;
  const segmentsV = 92;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let j = 0; j <= segmentsV; j += 1) {
    const v = j / segmentsV;
    const y = 3 + v * (TOWER_H - 3);
    const { rx, rz } = profileAt(y);
    const phase = twistAt(y);
    for (let i = 0; i <= segmentsU; i += 1) {
      const u = i / segmentsU;
      const angle = u * TAU + phase;
      const bulge = 0.11;
      positions.push((rx + bulge) * Math.cos(angle), y, (rz + bulge) * Math.sin(angle));
      uvs.push(u, v);
    }
  }

  for (let j = 0; j < segmentsV; j += 1) {
    for (let i = 0; i < segmentsU; i += 1) {
      const a = j * (segmentsU + 1) + i;
      const b = a + segmentsU + 1;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

const envelopeMesh = new THREE.Mesh(createEnvelopeGeometry(), towerGlassMaterial);
envelopeMesh.renderOrder = 2;
envelopeMesh.frustumCulled = false;
towerGroup.add(envelopeMesh);

/* Inner core, floors & elevators ------------------------------------------ */

const coreRadiusX = 5.8;
const coreRadiusZ = 4.6;
const coreMesh = new THREE.Mesh(
  new THREE.CylinderGeometry(1, 1, TOWER_H - 34, 48, 1, false),
  darkMetalMaterial
);
coreMesh.scale.set(coreRadiusX, 1, coreRadiusZ);
coreMesh.position.y = 34 + (TOWER_H - 34) * 0.5;
coreMesh.castShadow = true;
coreMesh.receiveShadow = true;
towerGroup.add(coreMesh);

const coreRibGeometries = [];
for (let i = 0; i < 12; i += 1) {
  const angle = (i / 12) * TAU;
  addVerticalPost(
    coreRibGeometries,
    Math.cos(angle) * coreRadiusX * 1.025,
    24,
    Math.sin(angle) * coreRadiusZ * 1.025,
    TOWER_H - 40,
    0.09
  );
}
if (coreRibGeometries.length) {
  const coreRibs = new THREE.Mesh(mergeGeometries(coreRibGeometries, false), steelDarkMaterial);
  towerGroup.add(coreRibs);
}

const interiorGeometry = (() => {
  const positions = [];
  const colors = [];
  const indices = [];
  let vertexOffset = 0;
  const floorSegments = 72;
  const warmA = new THREE.Color(0xffcf95);
  const warmB = new THREE.Color(0xf5eadb);
  const cool = new THREE.Color(0xa4d6df);

  for (let y = 24; y < 438; y += 10.4) {
    const { rx, rz } = profileAt(y);
    const outerX = Math.max(8.8, rx - 2.1);
    const outerZ = Math.max(7.1, rz - 2.1);
    const innerX = coreRadiusX + 0.45;
    const innerZ = coreRadiusZ + 0.45;
    const level = Math.floor(y / 10.4);
    const colorPick = random();
    const tone = colorPick > 0.86 ? cool : warmA.clone().lerp(warmB, random());
    tone.multiplyScalar(lerp(0.28, 0.72, random()));

    for (let i = 0; i < floorSegments; i += 1) {
      const angle = (i / floorSegments) * TAU;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      positions.push(outerX * cos, y, outerZ * sin);
      positions.push(innerX * cos, y, innerZ * sin);
      const edgeFade = level % 5 === 0 ? 1.0 : 0.72;
      colors.push(tone.r * edgeFade, tone.g * edgeFade, tone.b * edgeFade);
      colors.push(tone.r * 0.68, tone.g * 0.68, tone.b * 0.68);
    }

    for (let i = 0; i < floorSegments; i += 1) {
      const next = (i + 1) % floorSegments;
      const a = vertexOffset + i * 2;
      const b = vertexOffset + next * 2;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
    vertexOffset += floorSegments * 2;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  return geometry;
})();

const interiorMesh = new THREE.Mesh(interiorGeometry, interiorMaterial);
interiorMesh.renderOrder = 1;
towerGroup.add(interiorMesh);

const elevatorRails = [];
const elevatorPositions = [
  { angle: 0.8, offset: 7.05 },
  { angle: 2.7, offset: 7.05 },
];

for (const entry of elevatorPositions) {
  const railX = Math.cos(entry.angle) * entry.offset;
  const railZ = Math.sin(entry.angle) * entry.offset;
  addVerticalPost(elevatorRails, railX - 0.35, 22, railZ, 418, 0.055);
  addVerticalPost(elevatorRails, railX + 0.35, 22, railZ, 418, 0.055);
  addVerticalPost(elevatorRails, railX, 22, railZ - 0.35, 418, 0.03);
  addVerticalPost(elevatorRails, railX, 22, railZ + 0.35, 418, 0.03);
}
if (elevatorRails.length) {
  const railsMesh = new THREE.Mesh(mergeGeometries(elevatorRails, false), steelDarkMaterial);
  towerGroup.add(railsMesh);
}

for (let i = 0; i < 2; i += 1) {
  const angle = elevatorPositions[i].angle;
  const radius = elevatorPositions[i].offset;
  const car = new THREE.Group();
  const shell = new THREE.Mesh(
    new THREE.CylinderGeometry(1.15, 1.15, 6.3, 12, 1, false),
    glassMaterial
  );
  shell.scale.set(1, 1, 0.85);
  const capTop = new THREE.Mesh(
    new THREE.CylinderGeometry(1.22, 1.22, 0.22, 12),
    steelDarkMaterial
  );
  capTop.position.y = 3.22;
  const capBottom = capTop.clone();
  capBottom.position.y = -3.22;
  const lightBand = new THREE.Mesh(
    new THREE.CylinderGeometry(1.17, 1.17, 0.06, 12, 1, true),
    coolGlowMaterial
  );
  lightBand.position.y = 3.0;
  car.add(shell, capTop, capBottom, lightBand);
  car.position.set(Math.cos(angle) * radius, 80, Math.sin(angle) * radius);
  car.userData.phase = i * 0.52;
  car.userData.angle = angle;
  car.userData.radius = radius;
  towerGroup.add(car);
  animated.elevatorCars.push(car);
}

/* Observation decks -------------------------------------------------------- */

function createDeck(options) {
  const {
    y,
    rx,
    rz,
    thickness = 2.0,
    railHeight = 2.3,
    railGlass = true,
    supports = 16,
    supportDepth = 24,
    withTrim = true,
  } = options;

  const group = new THREE.Group();
  const slab = new THREE.Mesh(
    new THREE.CylinderGeometry(1, 1, thickness, 96, 1, false),
    deckMaterial
  );
  slab.scale.set(rx, 1, rz);
  slab.position.y = y - thickness * 0.5;
  slab.receiveShadow = true;
  slab.castShadow = true;
  group.add(slab);

  const underside = new THREE.Mesh(
    createEllipseTubeGeometry(y - thickness + 0.04, rx - 0.05, rz - 0.05, 0, 0.11, 160, 4),
    goldGlowMaterial
  );
  group.add(underside);

  if (railGlass) {
    const railing = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1, railHeight, 96, 1, true),
      glassMaterial
    );
    railing.scale.set(rx - 0.12, 1, rz - 0.12);
    railing.position.y = y + railHeight * 0.5;
    railing.renderOrder = 4;
    group.add(railing);
  }

  const posts = [];
  for (let i = 0; i < 36; i += 1) {
    const angle = (i / 36) * TAU;
    addVerticalPost(
      posts,
      (rx - 0.2) * Math.cos(angle),
      y,
      (rz - 0.2) * Math.sin(angle),
      railHeight,
      0.052
    );
  }
  const postsMesh = new THREE.Mesh(mergeGeometries(posts, false), trimMaterial);
  group.add(postsMesh);

  const handrail = new THREE.Mesh(
    createEllipseTubeGeometry(y + railHeight, rx - 0.16, rz - 0.16, 0, 0.075, 160, 4),
    trimMaterial
  );
  group.add(handrail);

  if (withTrim) {
    const trim = new THREE.Mesh(
      createEllipseTubeGeometry(y - 0.22, rx + 0.06, rz + 0.06, 0, 0.10, 160, 4),
      goldGlowMaterial
    );
    group.add(trim);
  }

  if (supports > 0) {
    const supportGeometries = [];
    for (let i = 0; i < supports; i += 1) {
      const angle = (i / supports) * TAU + 0.04;
      const { rx: lowRx, rz: lowRz } = profileAt(Math.max(12, y - supportDepth));
      const from = new THREE.Vector3(lowRx * Math.cos(angle), y - supportDepth, lowRz * Math.sin(angle));
      const to = new THREE.Vector3(
        (rx - 0.4) * Math.cos(angle + 0.035),
        y - thickness,
        (rz - 0.4) * Math.sin(angle + 0.035)
      );
      addStrutGeometry(supportGeometries, from, to, 0.16, 5);
      const inner = new THREE.Vector3(lowRx * Math.cos(angle), y - supportDepth * 0.42, lowRz * Math.sin(angle));
      addStrutGeometry(supportGeometries, inner, to, 0.095, 4);
    }
    const supportsMesh = new THREE.Mesh(mergeGeometries(supportGeometries, false), steelDarkMaterial);
    supportsMesh.castShadow = true;
    group.add(supportsMesh);
  }

  towerGroup.add(group);
  return group;
}

function createGlassDrum({ y0, y1, rx, rz, mullions = 36, bandCount = 2, glow = true }) {
  const group = new THREE.Group();
  const height = y1 - y0;
  const wall = new THREE.Mesh(
    new THREE.CylinderGeometry(1, 1, height, 96, 1, true),
    glassMaterial
  );
  wall.scale.set(rx, 1, rz);
  wall.position.y = (y0 + y1) * 0.5;
  wall.renderOrder = 4;
  group.add(wall);

  const mullionGeometries = [];
  for (let i = 0; i < mullions; i += 1) {
    const angle = (i / mullions) * TAU;
    addVerticalPost(
      mullionGeometries,
      rx * Math.cos(angle),
      y0,
      rz * Math.sin(angle),
      height,
      0.055
    );
  }
  const mullionMesh = new THREE.Mesh(mergeGeometries(mullionGeometries, false), trimMaterial);
  group.add(mullionMesh);

  for (let i = 0; i < bandCount; i += 1) {
    const ty = y0 + (height * (i + 1)) / (bandCount + 1);
    const band = new THREE.Mesh(
      createEllipseTubeGeometry(ty, rx + 0.02, rz + 0.02, 0, 0.065, 160, 4),
      trimMaterial
    );
    group.add(band);
  }

  if (glow) {
    const lightRing = new THREE.Mesh(
      createEllipseTubeGeometry(y0 + 0.18, rx + 0.05, rz + 0.05, 0, 0.045, 160, 4),
      goldGlowMaterial
    );
    group.add(lightRing);
  }

  towerGroup.add(group);
  return group;
}

/* Base lobby & lower decks ------------------------------------------------ */

createGlassDrum({ y0: 6.8, y1: 25.6, rx: 43.6, rz: 33.2, mullions: 48, bandCount: 2 });

const lowDeck = createDeck({
  y: 32.5,
  rx: 45.0,
  rz: 34.2,
  thickness: 2.6,
  railHeight: 2.1,
  supports: 20,
  supportDepth: 18,
});

const midDeck = createDeck({
  y: 116,
  rx: 36.0,
  rz: 27.2,
  thickness: 1.6,
  railHeight: 1.8,
  supports: 16,
  supportDepth: 18,
});

const upperDeck = createDeck({
  y: 168,
  rx: 31.4,
  rz: 23.9,
  thickness: 1.7,
  railHeight: 2.0,
  supports: 16,
  supportDepth: 20,
});

/* Top observation hall & crown -------------------------------------------- */

createGlassDrum({ y0: 421, y1: 443.6, rx: 29.6, rz: 22.8, mullions: 40, bandCount: 3 });

const hallDeck = createDeck({
  y: 445,
  rx: 31.4,
  rz: 24.2,
  thickness: 1.4,
  railHeight: 1.35,
  supports: 18,
  supportDepth: 20,
});

const crownDeck = createDeck({
  y: 450,
  rx: 34.2,
  rz: 26.3,
  thickness: 3.2,
  railHeight: 0.95,
  supports: 20,
  supportDepth: 24,
});

/* Radial crown beams and roof details ------------------------------------- */

const crownDetailGeometries = [];
for (let i = 0; i < 24; i += 1) {
  const angle = (i / 24) * TAU;
  const from = new THREE.Vector3(coreRadiusX * 1.4 * Math.cos(angle), 450.25, coreRadiusZ * 1.4 * Math.sin(angle));
  const to = new THREE.Vector3(33.2 * Math.cos(angle), 450.25, 25.5 * Math.sin(angle));
  addStrutGeometry(crownDetailGeometries, from, to, 0.065, 4);
}
for (let i = 0; i < 12; i += 1) {
  const angle = (i / 12) * TAU + 0.12;
  addVerticalPost(
    crownDetailGeometries,
    33.6 * Math.cos(angle),
    450.3,
    25.8 * Math.sin(angle),
    1.1,
    0.055
  );
}
const crownDetails = new THREE.Mesh(mergeGeometries(crownDetailGeometries, false), trimMaterial);
towerGroup.add(crownDetails);

const crownRing = new THREE.Mesh(
  createEllipseTubeGeometry(450.16, 34.0, 26.1, 0, 0.12, 180, 5),
  goldGlowMaterial
);
towerGroup.add(crownRing);

/* Bubble tram / Ferris wheel ---------------------------------------------- */

function createBubbleTram() {
  const group = new THREE.Group();
  group.name = "BubbleTram";
  const trackRadiusX = 37.0;
  const trackRadiusZ = 28.6;
  const trackY = 457.1;

  const trackParts = [
    createEllipseTubeGeometry(trackY, trackRadiusX, trackRadiusZ, 0, 0.18, 200, 5),
    createEllipseTubeGeometry(trackY + 0.9, trackRadiusX, trackRadiusZ, 0, 0.13, 200, 5),
  ];
  const trackMesh = new THREE.Mesh(mergeGeometries(trackParts, false), trimMaterial);
  trackMesh.castShadow = true;
  group.add(trackMesh);

  const crossTies = [];
  const supportGeometries = [];
  for (let i = 0; i < 40; i += 1) {
    const angle = (i / 40) * TAU;
    const x = trackRadiusX * Math.cos(angle);
    const z = trackRadiusZ * Math.sin(angle);
    addVerticalPost(crossTies, x, trackY, z, 0.9, 0.035);
    const from = new THREE.Vector3(33.4 * Math.cos(angle), 450.3, 25.7 * Math.sin(angle));
    const to = new THREE.Vector3(x, trackY, z);
    addStrutGeometry(supportGeometries, from, to, 0.085, 4);
  }
  group.add(new THREE.Mesh(mergeGeometries(crossTies, false), steelDarkMaterial));
  group.add(new THREE.Mesh(mergeGeometries(supportGeometries, false), steelDarkMaterial));

  const tramLight = new THREE.Mesh(
    createEllipseTubeGeometry(trackY - 0.22, trackRadiusX + 0.02, trackRadiusZ + 0.02, 0, 0.075, 200, 4),
    tramGlowMaterial
  );
  group.add(tramLight);

  const bubbleGlass = new THREE.MeshPhysicalMaterial({
    color: 0xbfeff0,
    metalness: 0.08,
    roughness: 0.045,
    transparent: true,
    opacity: 0.34,
    side: THREE.DoubleSide,
    depthWrite: false,
    envMapIntensity: 2.2,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    emissive: 0x183d44,
    emissiveIntensity: 0.6,
  });

  const capsuleCount = 16;
  for (let i = 0; i < capsuleCount; i += 1) {
    const capsule = new THREE.Group();
    const bubble = new THREE.Mesh(new THREE.SphereGeometry(1, 22, 14), bubbleGlass);
    bubble.scale.set(1.9, 1.3, 1.9);
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(1.83, 0.085, 6, 32),
      trimMaterial
    );
    rim.rotation.x = Math.PI / 2;
    rim.scale.z = 1.0;
    const roof = new THREE.Mesh(
      new THREE.CylinderGeometry(1.05, 1.05, 0.16, 18),
      steelDarkMaterial
    );
    roof.position.y = 1.32;
    const underGlow = new THREE.Mesh(
      new THREE.TorusGeometry(1.48, 0.085, 5, 28),
      tramGlowMaterial
    );
    underGlow.rotation.x = Math.PI / 2;
    underGlow.position.y = -0.98;

    const cabinGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTexture,
        color: i % 3 === 0 ? 0xffd39c : 0xbdefff,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: true,
      })
    );
    cabinGlow.position.y = -1.08;
    cabinGlow.scale.set(4.5, 4.5, 1);

    const seatGeometry = new THREE.BoxGeometry(0.62, 0.18, 0.7);
    const seatMaterial = new THREE.MeshStandardMaterial({
      color: 0x48392d,
      roughness: 0.8,
      metalness: 0.1,
    });
    const seatA = new THREE.Mesh(seatGeometry, seatMaterial);
    seatA.position.set(0, -0.2, 0.64);
    const seatB = seatA.clone();
    seatB.position.z = -0.64;

    const roofPost = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.055, 1.3, 5),
      steelDarkMaterial
    );
    roofPost.position.y = 1.96;
    const hangerA = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.035, 1.6, 4),
      steelDarkMaterial
    );
    hangerA.position.set(-0.58, 2.25, 0);
    hangerA.rotation.z = -0.08;
    const hangerB = hangerA.clone();
    hangerB.position.x = 0.58;
    hangerB.rotation.z = 0.08;

    capsule.add(bubble, rim, roof, underGlow, cabinGlow, seatA, seatB, roofPost, hangerA, hangerB);
    capsule.userData.angle = (i / capsuleCount) * TAU;
    capsule.userData.phase = i * 0.37;
    group.add(capsule);
    animated.capsules.push(capsule);
  }

  group.userData.trackRadiusX = trackRadiusX;
  group.userData.trackRadiusZ = trackRadiusZ;
  group.userData.trackY = trackY;
  towerGroup.add(group);
  return group;
}

const bubbleTram = createBubbleTram();

/* Antenna mast ------------------------------------------------------------- */

function createAntennaMast() {
  const group = new THREE.Group();
  group.name = "AntennaMast";
  const baseY = 448;
  const levels = [];
  for (let y = baseY; y <= TOTAL_H + 0.01; y += 6) {
    levels.push(y);
  }
  if (levels[levels.length - 1] < TOTAL_H) levels.push(TOTAL_H);

  const radiusAt = (y) => {
    const t = clamp((y - 450) / 150, 0, 1);
    return 7.6 * Math.pow(1 - t, 0.7) + 0.34;
  };
  const sides = 8;
  const mastTwist = TWIST * 0.26;
  const strutGeometry = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true);
  const struts = [];
  const dummy = new THREE.Object3D();

  const pointAt = (levelIndex, side) => {
    const y = levels[levelIndex];
    const radius = radiusAt(y);
    const angle = (side / sides) * TAU + (mastTwist * (y - 450)) / 150;
    return new THREE.Vector3(radius * Math.cos(angle), y, radius * Math.sin(angle));
  };

  for (let level = 0; level < levels.length; level += 1) {
    const y = levels[level];
    const lowerRadius = radiusAt(y);
    for (let side = 0; side < sides; side += 1) {
      struts.push({
        from: pointAt(level, side),
        to: pointAt(level, (side + 1) % sides),
        radius: 0.085,
      });
      if (level < levels.length - 1) {
        struts.push({
          from: pointAt(level, side),
          to: pointAt(level + 1, side),
          radius: 0.115,
        });
        const nextSide = (side + 1) % sides;
        struts.push({
          from: pointAt(level, side),
          to: pointAt(level + 1, nextSide),
          radius: 0.065,
        });
        struts.push({
          from: pointAt(level, side),
          to: pointAt(level + 1, (side + sides - 1) % sides),
          radius: 0.052,
        });
      }
    }
    if (lowerRadius < 2.0) break;
  }

  const instanced = new THREE.InstancedMesh(strutGeometry, steelMaterial, struts.length);
  const from = new THREE.Vector3();
  const to = new THREE.Vector3();
  const direction = new THREE.Vector3();
  for (let i = 0; i < struts.length; i += 1) {
    const item = struts[i];
    from.copy(item.from);
    to.copy(item.to);
    direction.subVectors(to, from);
    const length = direction.length();
    dummy.position.copy(from).add(to).multiplyScalar(0.5);
    dummy.quaternion.setFromUnitVectors(upVector, direction.normalize());
    dummy.scale.set(item.radius, length, item.radius);
    dummy.updateMatrix();
    instanced.setMatrixAt(i, dummy.matrix);
  }
  instanced.instanceMatrix.needsUpdate = true;
  instanced.castShadow = true;
  group.add(instanced);

  const platformY = 488;
  const platform = new THREE.Mesh(
    new THREE.CylinderGeometry(10.4, 10.4, 0.7, 48),
    deckMaterial
  );
  platform.position.y = platformY;
  platform.castShadow = true;
  group.add(platform);

  const platformRailPosts = [];
  for (let i = 0; i < 28; i += 1) {
    const angle = (i / 28) * TAU;
    addVerticalPost(platformRailPosts, 10.0 * Math.cos(angle), platformY + 0.35, 10.0 * Math.sin(angle), 1.5, 0.045);
  }
  group.add(new THREE.Mesh(mergeGeometries(platformRailPosts, false), trimMaterial));
  group.add(new THREE.Mesh(createEllipseTubeGeometry(platformY + 1.85, 10.0, 10.0, 0, 0.06, 80, 4), trimMaterial));
  group.add(new THREE.Mesh(createEllipseTubeGeometry(platformY + 0.38, 10.1, 10.1, 0, 0.055, 80, 4), goldGlowMaterial));

  const upperPlatformY = 522;
  const upperPlatform = new THREE.Mesh(
    new THREE.CylinderGeometry(6.8, 6.8, 0.55, 40),
    deckMaterial
  );
  upperPlatform.position.y = upperPlatformY;
  group.add(upperPlatform);
  const upperPosts = [];
  for (let i = 0; i < 20; i += 1) {
    const angle = (i / 20) * TAU;
    addVerticalPost(upperPosts, 6.5 * Math.cos(angle), upperPlatformY + 0.28, 6.5 * Math.sin(angle), 1.2, 0.04);
  }
  group.add(new THREE.Mesh(mergeGeometries(upperPosts, false), trimMaterial));

  /* Drop ride rails & car at 488 m */
  const ride = new THREE.Group();
  const rideX = 0;
  const rideZ = 10.8;
  const rideRailMaterial = new THREE.MeshStandardMaterial({
    color: 0x4e2220,
    metalness: 0.55,
    roughness: 0.4,
    emissive: 0x3a0d08,
    emissiveIntensity: 0.4,
  });
  for (const x of [-1.6, 1.6]) {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 31, 8), rideRailMaterial);
    rail.position.set(x, 470.5, rideZ);
    ride.add(rail);
  }
  const rideCar = new THREE.Mesh(new THREE.BoxGeometry(4.1, 2.3, 2.6), rideRailMaterial);
  rideCar.position.set(0, 480.5, rideZ + 0.4);
  ride.add(rideCar);
  const rideGlow = new THREE.Mesh(
    new THREE.BoxGeometry(3.4, 0.1, 1.6),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff8a45).multiplyScalar(1.6) })
  );
  rideGlow.position.set(0, 479.28, rideZ + 0.4);
  ride.add(rideGlow);
  group.add(ride);

  /* Ladder */
  const ladder = [];
  addVerticalPost(ladder, -0.42, 455, 4.4, 139, 0.045);
  addVerticalPost(ladder, 0.42, 455, 4.4, 139, 0.045);
  for (let y = 456; y < 594; y += 2.1) {
    const rung = new THREE.CylinderGeometry(0.026, 0.026, 0.84, 4);
    rung.rotateZ(Math.PI / 2);
    rung.translate(0, y, 4.4);
    ladder.push(rung);
  }
  group.add(new THREE.Mesh(mergeGeometries(ladder, false), steelDarkMaterial));

  /* Communication dishes */
  const dishMaterial = new THREE.MeshStandardMaterial({
    color: 0xd8d8d2,
    metalness: 0.5,
    roughness: 0.55,
  });

  function makeDish(radius, depth) {
    const points = [];
    for (let i = 0; i <= 12; i += 1) {
      const t = i / 12;
      points.push(new THREE.Vector2(Math.max(0.02, t * radius), Math.pow(t, 2) * depth));
    }
    const dish = new THREE.Mesh(new THREE.LatheGeometry(points, 24), dishMaterial);
    dish.rotation.x = Math.PI / 2;
    return dish;
  }

  for (const dishData of [
    { y: 500, radius: 3.4, angle: 0.2 },
    { y: 508, radius: 2.6, angle: 2.4 },
    { y: 536, radius: 2.1, angle: 1.0 },
  ]) {
    const dish = new THREE.Group();
    const bowl = makeDish(dishData.radius, 0.85);
    bowl.rotation.z = dishData.angle;
    dish.add(bowl);
    const boom = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.035, dishData.radius * 1.3, 4),
      steelDarkMaterial
    );
    boom.rotation.x = Math.PI / 2;
    boom.position.z = dishData.radius * 0.5;
    dish.add(boom);
    dish.position.set(
      Math.cos(dishData.angle) * (radiusAt(dishData.y) + 1.4),
      dishData.y,
      Math.sin(dishData.angle) * (radiusAt(dishData.y) + 1.4)
    );
    dish.rotation.y = -dishData.angle + 0.3;
    group.add(dish);
  }

  /* Antenna panels */
  const panelMaterial = new THREE.MeshStandardMaterial({
    color: 0xdde1df,
    metalness: 0.45,
    roughness: 0.62,
  });
  const panels = [];
  for (let i = 0; i < 10; i += 1) {
    const y = 493 + i * 9.2;
    const angle = i * 1.7;
    const radius = radiusAt(y) + 1.0;
    const panel = new THREE.BoxGeometry(0.55, 2.4, 0.9);
    const mesh = new THREE.Mesh(panel, panelMaterial);
    mesh.position.set(radius * Math.cos(angle), y, radius * Math.sin(angle));
    mesh.rotation.y = -angle;
    mesh.rotation.z = 0.08;
    group.add(mesh);
    panels.push(mesh);
  }

  /* Aviation beacons */
  const beaconPositions = [
    [0, 468, 0],
    [0, 492, 0],
    [0, 520, 0],
    [0, 548, 0],
    [0, 575, 0],
    [0, TOTAL_H + 0.2, 0],
  ];
  const beaconMaterial = new THREE.SpriteMaterial({
    map: glowTexture,
    color: 0xff4a37,
    transparent: true,
    opacity: 0.8,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
  });
  for (let i = 0; i < beaconPositions.length; i += 1) {
    const sprite = new THREE.Sprite(beaconMaterial.clone());
    sprite.position.set(...beaconPositions[i]);
    const size = i === beaconPositions.length - 1 ? 12 : 5.5;
    sprite.scale.set(size, size, 1);
    sprite.userData.phase = i * 0.6;
    group.add(sprite);
    animated.beacons.push(sprite);
  }

  const spike = new THREE.Mesh(
    new THREE.CylinderGeometry(0.34, 1.05, 18, 8),
    steelMaterial
  );
  spike.position.y = 588;
  group.add(spike);

  const mastGlow = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.22, 8, 8),
    tramGlowMaterial
  );
  mastGlow.position.y = 598;
  group.add(mastGlow);

  const antennaTip = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.18, 5.4, 6),
    steelDarkMaterial
  );
  antennaTip.position.y = 597.3;
  group.add(antennaTip);

  towerGroup.add(group);
  return group;
}

const antennaMast = createAntennaMast();

/* Spider walk -------------------------------------------------------------- */

function createSpiderWalk() {
  const startY = 166.5;
  const endY = 334;
  const samples = 164;
  const positions = [];
  const uvs = [];
  const indices = [];
  const railOuterPoints = [];
  const railInnerPoints = [];

  for (let i = 0; i < samples; i += 1) {
    const t = i / (samples - 1);
    const y = lerp(startY, endY, t);
    const angle = twistAt(y) + 2.05 + t * 3.35;
    const { rx, rz } = profileAt(y);
    const offset = 2.15;
    const cx = (rx + offset) * Math.cos(angle);
    const cz = (rz + offset) * Math.sin(angle);
    const dirX = Math.cos(angle);
    const dirZ = Math.sin(angle);
    const halfWidth = 0.72;
    const outerX = cx + dirX * halfWidth;
    const outerZ = cz + dirZ * halfWidth;
    const innerX = cx - dirX * halfWidth;
    const innerZ = cz - dirZ * halfWidth;

    positions.push(outerX, y, outerZ, innerX, y, innerZ);
    uvs.push(0, t, 1, t);
    railOuterPoints.push(new THREE.Vector3(outerX + dirX * 0.14, y + 1.05, outerZ + dirZ * 0.14));
    railInnerPoints.push(new THREE.Vector3(innerX - dirX * 0.14, y + 1.05, innerZ - dirZ * 0.14));
  }

  for (let i = 0; i < samples - 1; i += 1) {
    const a = i * 2;
    const b = (i + 1) * 2;
    indices.push(a, b, a + 1, b, b + 1, a + 1);
  }

  const walkGeometry = new THREE.BufferGeometry();
  walkGeometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  walkGeometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  walkGeometry.setIndex(indices);
  walkGeometry.computeVertexNormals();

  const walkMaterial = new THREE.MeshStandardMaterial({
    color: 0x303437,
    metalness: 0.72,
    roughness: 0.44,
    side: THREE.DoubleSide,
    envMapIntensity: 0.8,
  });
  const walk = new THREE.Mesh(walkGeometry, walkMaterial);
  walk.castShadow = true;
  towerGroup.add(walk);

  const outerCurve = new THREE.CatmullRomCurve3(railOuterPoints, false, "catmullrom", 0.3);
  const innerCurve = new THREE.CatmullRomCurve3(railInnerPoints, false, "catmullrom", 0.3);
  const outerRail = new THREE.Mesh(
    new THREE.TubeGeometry(outerCurve, 220, 0.045, 4, false),
    trimMaterial
  );
  const innerRail = new THREE.Mesh(
    new THREE.TubeGeometry(innerCurve, 220, 0.045, 4, false),
    trimMaterial
  );
  towerGroup.add(outerRail, innerRail);

  const railPosts = [];
  for (let i = 0; i < samples; i += 5) {
    const t = i / (samples - 1);
    const y = lerp(startY, endY, t);
    const angle = twistAt(y) + 2.05 + t * 3.35;
    const { rx, rz } = profileAt(y);
    const offset = 2.15;
    const dirX = Math.cos(angle);
    const dirZ = Math.sin(angle);
    const cx = (rx + offset) * Math.cos(angle);
    const cz = (rz + offset) * Math.sin(angle);
    addVerticalPost(railPosts, cx + dirX * 0.86, y, cz + dirZ * 0.86, 1.05, 0.035);
    addVerticalPost(railPosts, cx - dirX * 0.86, y, cz - dirZ * 0.86, 1.05, 0.035);
  }
  const railPostsMesh = new THREE.Mesh(mergeGeometries(railPosts, false), steelDarkMaterial);
  towerGroup.add(railPostsMesh);

  const lightStripPoints = railOuterPoints.map((point) => point.clone().setY(point.y + 0.03));
  const lightCurve = new THREE.CatmullRomCurve3(lightStripPoints, false, "catmullrom", 0.3);
  const lightStrip = new THREE.Mesh(
    new THREE.TubeGeometry(lightCurve, 220, 0.022, 3, false),
    goldGlowMaterial
  );
  towerGroup.add(lightStrip);

  return { walk, startY, endY };
}

const spiderWalk = createSpiderWalk();

/* -------------------------------------------------------------------------- */
/* Base, plaza & pools                                                        */
/* -------------------------------------------------------------------------- */

function makePlazaTexture() {
  const size = 2048;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  const center = size * 0.5;

  const base = ctx.createRadialGradient(center, center, 0, center, center, center);
  base.addColorStop(0, "#242829");
  base.addColorStop(0.26, "#1c2021");
  base.addColorStop(0.63, "#171b1b");
  base.addColorStop(0.92, "#111514");
  base.addColorStop(1, "#0c100f");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);

  for (let ring = 0; ring < 30; ring += 1) {
    const radius = 220 + ring * 28;
    ctx.beginPath();
    ctx.arc(center, center, radius, 0, TAU);
    ctx.strokeStyle = ring % 5 === 0 ? "rgba(185, 161, 115, .23)" : "rgba(220, 218, 204, .055)";
    ctx.lineWidth = ring % 5 === 0 ? 2.4 : 1.2;
    ctx.stroke();
  }

  for (let ray = 0; ray < 48; ray += 1) {
    const angle = (ray / 48) * TAU;
    ctx.beginPath();
    ctx.moveTo(center + Math.cos(angle) * 255, center + Math.sin(angle) * 255);
    ctx.lineTo(center + Math.cos(angle) * size * 0.49, center + Math.sin(angle) * size * 0.49);
    ctx.strokeStyle = ray % 4 === 0 ? "rgba(213, 193, 155, .15)" : "rgba(222, 220, 208, .045)";
    ctx.lineWidth = ray % 4 === 0 ? 2 : 1;
    ctx.stroke();
  }

  ctx.beginPath();
  ctx.arc(center, center, 195, 0, TAU);
  ctx.strokeStyle = "rgba(223, 194, 139, .28)";
  ctx.lineWidth = 5;
  ctx.stroke();

  for (let i = 0; i < 5200; i += 1) {
    const angle = random() * TAU;
    const distance = Math.sqrt(random()) * size * 0.48;
    const x = center + Math.cos(angle) * distance;
    const y = center + Math.sin(angle) * distance;
    ctx.fillStyle = random() > 0.5 ? "rgba(255,255,255,.035)" : "rgba(0,0,0,.08)";
    ctx.fillRect(x, y, 1 + random() * 2, 1 + random() * 2);
  }

  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return texture;
}

const plazaMaterial = new THREE.MeshStandardMaterial({
  map: makePlazaTexture(),
  roughness: 0.78,
  metalness: 0.16,
  envMapIntensity: 0.8,
});
const plaza = new THREE.Mesh(new THREE.CircleGeometry(162, 128), plazaMaterial);
plaza.rotation.x = -Math.PI / 2;
plaza.position.y = 0.05;
plaza.receiveShadow = true;
scene.add(plaza);

const stepMaterial = new THREE.MeshStandardMaterial({
  color: 0x302f2a,
  metalness: 0.22,
  roughness: 0.48,
  envMapIntensity: 0.7,
});
const stepGeometries = [];
const stepSpecs = [
  { radiusX: 54.5, radiusZ: 42.0, height: 1.2, centerY: 0.6 },
  { radiusX: 50.5, radiusZ: 38.8, height: 1.2, centerY: 1.8 },
  { radiusX: 46.6, radiusZ: 35.7, height: 1.2, centerY: 3.0 },
  { radiusX: 43.2, radiusZ: 33.0, height: 1.2, centerY: 4.2 },
];
for (const step of stepSpecs) {
  const geometry = new THREE.CylinderGeometry(1, 1, step.height, 96, 1, false);
  geometry.scale(step.radiusX, 1, step.radiusZ);
  geometry.translate(0, step.centerY, 0);
  stepGeometries.push(geometry);
}
const plinth = new THREE.Mesh(mergeGeometries(stepGeometries, false), stepMaterial);
plinth.receiveShadow = true;
plinth.castShadow = true;
scene.add(plinth);

const plinthTrims = [];
for (const step of stepSpecs) {
  plinthTrims.push(
    createEllipseTubeGeometry(step.centerY + step.height * 0.5 - 0.02, step.radiusX - 0.16, step.radiusZ - 0.16, 0, 0.075, 140, 4)
  );
}
const trimMesh = new THREE.Mesh(mergeGeometries(plinthTrims, false), trimMaterial);
scene.add(trimMesh);

/* Tower footings */
const footingGeometries = [];
for (let i = 0; i < N_COLS; i += 1) {
  const base = columnPoint(i, BASE_Y, 0);
  const footing = new THREE.CylinderGeometry(1.5, 2.15, 2.8, 8);
  footing.translate(base.x, BASE_Y - 1.4, base.z);
  footingGeometries.push(footing);
  const cap = new THREE.CylinderGeometry(1.18, 1.18, 0.32, 12);
  cap.translate(base.x, BASE_Y + 0.36, base.z);
  footingGeometries.push(cap);
}
const footings = new THREE.Mesh(mergeGeometries(footingGeometries, false), steelDarkMaterial);
footings.castShadow = true;
footings.receiveShadow = true;
towerGroup.add(footings);

/* Entrance canopy and sign at the foot */
function createEntranceCanopy() {
  const group = new THREE.Group();
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(43, 0.65, 8.5), trimMaterial);
  canopy.position.set(0, 20.8, 36.2);
  canopy.rotation.x = -0.045;
  canopy.castShadow = true;
  group.add(canopy);

  const underlight = new THREE.Mesh(new THREE.BoxGeometry(41.4, 0.05, 7.2), goldGlowMaterial);
  underlight.position.set(0, 20.4, 36.2);
  group.add(underlight);

  const columns = [];
  for (const x of [-17, 17]) {
    addVerticalPost(columns, x, 5.0, 36.0, 15.8, 0.22);
    addVerticalPost(columns, x, 5.0, 33.9, 15.8, 0.12);
  }
  group.add(new THREE.Mesh(mergeGeometries(columns, false), steelDarkMaterial));

  const signCanvas = document.createElement("canvas");
  signCanvas.width = 1024;
  signCanvas.height = 192;
  const ctx = signCanvas.getContext("2d");
  ctx.clearRect(0, 0, 1024, 192);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#f1d6a0";
  ctx.font = "500 76px 'Songti SC', 'SimSun', serif";
  ctx.fillText("广州塔", 512, 64);
  ctx.fillStyle = "rgba(241, 214, 160, .72)";
  ctx.font = "400 27px 'Helvetica Neue', sans-serif";
  ctx.letterSpacing = "9px";
  ctx.fillText("CANTON TOWER", 512, 138);
  const signTexture = new THREE.CanvasTexture(signCanvas);
  signTexture.colorSpace = THREE.SRGBColorSpace;
  const signMaterial = new THREE.MeshBasicMaterial({
    map: signTexture,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(19, 3.55), signMaterial);
  sign.position.set(0, 15.1, 38.4);
  group.add(sign);

  scene.add(group);
  return group;
}
createEntranceCanopy();

/* Reflecting pools */
function createReflectingPool(x) {
  const group = new THREE.Group();
  const poolMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x0b222b,
    metalness: 0.74,
    roughness: 0.08,
    envMapIntensity: 1.7,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
  });
  const waterSurface = new THREE.Mesh(new THREE.PlaneGeometry(52, 14.5), poolMaterial);
  waterSurface.rotation.x = -Math.PI / 2;
  waterSurface.position.y = 0.34;
  group.add(waterSurface);

  const rimMaterial = new THREE.MeshStandardMaterial({
    color: 0x3b3932,
    roughness: 0.52,
    metalness: 0.2,
  });
  for (const z of [-7.6, 7.6]) {
    const rim = new THREE.Mesh(new THREE.BoxGeometry(54, 0.6, 0.7), rimMaterial);
    rim.position.set(0, 0.32, z);
    rim.receiveShadow = true;
    group.add(rim);
  }
  for (const sx of [-27, 27]) {
    const rim = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.6, 15.2), rimMaterial);
    rim.position.set(sx, 0.32, 0);
    rim.receiveShadow = true;
    group.add(rim);
  }
  const line = new THREE.Mesh(
    new THREE.BoxGeometry(52.2, 0.035, 0.07),
    coolGlowMaterial
  );
  line.position.set(0, 0.37, -7.62);
  group.add(line);
  const line2 = line.clone();
  line2.position.z = 7.62;
  group.add(line2);

  group.position.set(x, 0, 73);
  scene.add(group);
  return group;
}
createReflectingPool(-67);
createReflectingPool(67);

/* Warm pool of light at the foot of the tower ----------------------------- */

const baseGlowMaterial = new THREE.MeshBasicMaterial({
  map: glowTexture,
  color: new THREE.Color(0xffc985).multiplyScalar(1.05),
  transparent: true,
  opacity: 0.16,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  depthTest: true,
  toneMapped: true,
});
const baseGlow = new THREE.Mesh(new THREE.PlaneGeometry(245, 245), baseGlowMaterial);
baseGlow.rotation.x = -Math.PI / 2;
baseGlow.position.y = 0.18;
baseGlow.renderOrder = 1;
scene.add(baseGlow);

const baseHaloMaterial = new THREE.MeshBasicMaterial({
  map: glowTexture,
  color: new THREE.Color(0x84dadd).multiplyScalar(0.7),
  transparent: true,
  opacity: 0.08,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  depthTest: true,
  toneMapped: true,
});
const baseHalo = new THREE.Mesh(new THREE.PlaneGeometry(150, 150), baseHaloMaterial);
baseHalo.rotation.x = -Math.PI / 2;
baseHalo.position.y = 0.22;
baseHalo.renderOrder = 2;
scene.add(baseHalo);

/* A few plaza details: benches and bollards -------------------------------- */

const benchGeometries = [];
for (let i = 0; i < 14; i += 1) {
  const angle = (i / 14) * TAU + 0.09;
  const x = Math.cos(angle) * 128;
  const z = Math.sin(angle) * 128;
  const seat = new THREE.BoxGeometry(4.2, 0.28, 1.4);
  seat.translate(x, 0.68, z);
  const baseA = new THREE.BoxGeometry(0.45, 0.62, 1.2);
  baseA.translate(x - 1.5, 0.32, z);
  const baseB = baseA.clone();
  baseB.translate(3, 0, 0);
  benchGeometries.push(seat, baseA, baseB);
}
const benchMesh = new THREE.Mesh(
  mergeGeometries(benchGeometries, false),
  new THREE.MeshStandardMaterial({ color: 0x3c2f22, roughness: 0.78, metalness: 0.12 })
);
benchMesh.receiveShadow = true;
benchMesh.castShadow = true;
scene.add(benchMesh);

const bollardGeometries = [];
for (let i = 0; i < 28; i += 1) {
  const angle = (i / 28) * TAU + 0.05;
  const x = Math.cos(angle) * 154;
  const z = Math.sin(angle) * 154;
  const bollard = new THREE.CylinderGeometry(0.08, 0.12, 1.05, 5);
  bollard.translate(x, 0.54, z);
  bollardGeometries.push(bollard);
}
const bollardMesh = new THREE.Mesh(mergeGeometries(bollardGeometries, false), steelDarkMaterial);
scene.add(bollardMesh);

setProgress(53, "安装塔顶摩天轮与观景层");

/* -------------------------------------------------------------------------- */
/* River bank, park & city ground                                             */
/* -------------------------------------------------------------------------- */

const RIVER_NEAR_Z = -220;
const RIVER_FAR_Z = -1120;

/* Liede Bridge / Liede Avenue corridor ------------------------------------- */

const LIEDE_BRIDGE_X = 980;
const BRIDGE_DECK_Y = 17.8;
const BRIDGE_DECK_HALF_WIDTH = 17;
const BRIDGE_PYLON_Z = -670;
const BRIDGE_RAMP_SOUTH_END = 460;
const BRIDGE_RAMP_NORTH_END = -1450;
const ROAD_NORTH_END = -3200;
const ROAD_Y = 0.18;
const ROAD_HALF_WIDTH = 22;
const LIEDE_CORRIDOR_HALF = 72;

function isInLiedeCorridor(x, z, margin = LIEDE_CORRIDOR_HALF) {
  return (
    z < BRIDGE_RAMP_SOUTH_END + 35 &&
    z > ROAD_NORTH_END - 40 &&
    Math.abs(x - LIEDE_BRIDGE_X) < margin
  );
}

function shiftOutOfLiedeCorridor(x, z, margin = LIEDE_CORRIDOR_HALF + 28) {
  if (z > -860 || z < ROAD_NORTH_END - 20) return x;
  if (Math.abs(x - LIEDE_BRIDGE_X) >= margin) return x;
  return LIEDE_BRIDGE_X + (x < LIEDE_BRIDGE_X ? -margin : margin);
}

const southGroundMaterial = new THREE.MeshStandardMaterial({
  color: 0x1b2820,
  roughness: 0.97,
  metalness: 0.02,
});
const northGroundMaterial = new THREE.MeshStandardMaterial({
  color: 0x141d21,
  roughness: 0.95,
  metalness: 0.04,
});
const bankMaterial = new THREE.MeshStandardMaterial({
  color: 0x20292a,
  roughness: 0.82,
  metalness: 0.12,
});

const southGround = new THREE.Mesh(new THREE.PlaneGeometry(6400, 3400), southGroundMaterial);
southGround.rotation.x = -Math.PI / 2;
southGround.position.set(0, -0.2, 1480);
southGround.receiveShadow = true;
scene.add(southGround);

const northGround = new THREE.Mesh(new THREE.PlaneGeometry(6400, 3000), northGroundMaterial);
northGround.rotation.x = -Math.PI / 2;
northGround.position.set(0, -0.2, -2620);
northGround.receiveShadow = true;
scene.add(northGround);

const parkGround = new THREE.Mesh(
  new THREE.CircleGeometry(330, 128),
  new THREE.MeshStandardMaterial({ color: 0x1e2d22, roughness: 0.96, metalness: 0.01 })
);
parkGround.rotation.x = -Math.PI / 2;
parkGround.position.y = -0.05;
parkGround.receiveShadow = true;
scene.add(parkGround);

for (const side of ["south", "north"]) {
  const z = side === "south" ? RIVER_NEAR_Z : RIVER_FAR_Z;
  const wall = new THREE.Mesh(new THREE.BoxGeometry(6400, 7.5, 8), bankMaterial);
  wall.position.set(0, -3.0, z);
  wall.receiveShadow = true;
  scene.add(wall);

  const promenadeZ = side === "south" ? z + 15 : z - 15;
  const promenade = new THREE.Mesh(new THREE.BoxGeometry(6400, 0.35, 22), bankMaterial);
  promenade.position.set(0, 0.28, promenadeZ);
  promenade.receiveShadow = true;
  scene.add(promenade);

  const rail = new THREE.Mesh(new THREE.BoxGeometry(6400, 0.08, 0.08), trimMaterial);
  rail.position.set(0, 1.55, z + (side === "south" ? 1.2 : -1.2));
  scene.add(rail);

  const postGeometry = new THREE.CylinderGeometry(0.06, 0.06, 1.35, 4);
  const posts = new THREE.InstancedMesh(postGeometry, steelDarkMaterial, 180);
  const postDummy = new THREE.Object3D();
  for (let i = 0; i < 180; i += 1) {
    postDummy.position.set(-3150 + i * 35.3, 0.83, z + (side === "south" ? 1.2 : -1.2));
    postDummy.updateMatrix();
    posts.setMatrixAt(i, postDummy.matrix);
  }
  posts.instanceMatrix.needsUpdate = true;
  scene.add(posts);
}

/* Ring road & plaza edge --------------------------------------------------- */

const sidewalkMaterial = new THREE.MeshStandardMaterial({
  color: 0x3a3d3a,
  roughness: 0.75,
  metalness: 0.12,
});
const asphaltMaterial = new THREE.MeshStandardMaterial({
  color: 0x101619,
  roughness: 0.62,
  metalness: 0.18,
});

const innerWalk = new THREE.Mesh(
  createFlatAnnulusGeometry(167.3, 167.3, 162.2, 162.2, 0.11, 160),
  sidewalkMaterial
);
innerWalk.receiveShadow = true;
scene.add(innerWalk);

const ringRoad = new THREE.Mesh(
  createFlatAnnulusGeometry(181.5, 181.5, 167.3, 167.3, 0.095, 160),
  asphaltMaterial
);
ringRoad.receiveShadow = true;
scene.add(ringRoad);

const outerWalk = new THREE.Mesh(
  createFlatAnnulusGeometry(188.8, 188.8, 181.5, 181.5, 0.12, 160),
  sidewalkMaterial
);
outerWalk.receiveShadow = true;
scene.add(outerWalk);

const laneMarkerMaterial = new THREE.MeshBasicMaterial({
  color: new THREE.Color(0xe3d3b2).multiplyScalar(0.62),
  transparent: true,
  opacity: 0.48,
});
const laneMarkers = [];
for (const radius of [171.4, 177.2]) {
  for (let i = 0; i < 64; i += 1) {
    const angle = (i / 64) * TAU;
    const marker = new THREE.BoxGeometry(0.34, 0.035, 3.2);
    marker.rotateY(-angle);
    marker.translate(Math.cos(angle) * radius, 0.145, Math.sin(angle) * radius);
    laneMarkers.push(marker);
  }
}
const laneMarkerMesh = new THREE.Mesh(mergeGeometries(laneMarkers, false), laneMarkerMaterial);
scene.add(laneMarkerMesh);

/* -------------------------------------------------------------------------- */
/* Trees                                                                      */
/* -------------------------------------------------------------------------- */

const treeData = [];

function addTreeCandidate(x, z, scaleMin = 0.8, scaleMax = 1.45) {
  if (z < RIVER_NEAR_Z + 16 && z > RIVER_FAR_Z - 16) return;
  if (Math.hypot(x, z) < 152) return;
  if (Math.hypot(x, z) > 1800) return;
  if (isInLiedeCorridor(x, z, 52)) return;
  treeData.push({
    x,
    z,
    scale: randomBetween(scaleMin, scaleMax),
    rotation: random() * TAU,
    crownTint: random(),
  });
}

for (let i = 0; i < 78; i += 1) {
  const angle = random() * TAU;
  const radius = 197 + Math.sqrt(random()) * 125;
  const x = Math.cos(angle) * radius;
  const z = Math.sin(angle) * radius;
  addTreeCandidate(x, z, 0.9, 1.6);
}

for (let i = 0; i < 36; i += 1) {
  addTreeCandidate(
    randomBetween(-900, 900),
    RIVER_NEAR_Z + 17 + random() * 30,
    0.8,
    1.35
  );
}

for (let i = 0; i < 54; i += 1) {
  addTreeCandidate(
    randomBetween(-1500, 1500),
    RIVER_FAR_Z - 20 - random() * 40,
    0.85,
    1.5
  );
}

for (let i = 0; i < 22; i += 1) {
  const angle = random() * TAU;
  const radius = 108 + Math.sqrt(random()) * 42;
  addTreeCandidate(Math.cos(angle) * radius, Math.sin(angle) * radius, 0.7, 1.25);
}

const trunkGeometry = new THREE.CylinderGeometry(0.3, 0.46, 1, 6);
trunkGeometry.translate(0, 0.5, 0);
const trunkMaterial = new THREE.MeshStandardMaterial({
  color: 0x483a2c,
  roughness: 0.96,
  metalness: 0,
});
const trunkMesh = new THREE.InstancedMesh(trunkGeometry, trunkMaterial, treeData.length);
trunkMesh.castShadow = true;
trunkMesh.receiveShadow = true;

const crownParts = [];
const crownBase = new THREE.IcosahedronGeometry(1, 1);
crownBase.scale(1.0, 0.82, 1.0);
crownParts.push(crownBase);
const crownSideA = new THREE.IcosahedronGeometry(0.72, 1);
crownSideA.translate(0.62, 0.23, 0.2);
crownParts.push(crownSideA);
const crownSideB = new THREE.IcosahedronGeometry(0.62, 1);
crownSideB.translate(-0.5, 0.35, -0.28);
crownParts.push(crownSideB);
const crownGeometry = mergeGeometries(crownParts, false);

const crownMaterial = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  roughness: 0.9,
  metalness: 0,
  flatShading: true,
});
const crownMesh = new THREE.InstancedMesh(crownGeometry, crownMaterial, treeData.length);
crownMesh.castShadow = true;
crownMesh.receiveShadow = false;

const treeDummy = new THREE.Object3D();
const treeColor = new THREE.Color();
for (let i = 0; i < treeData.length; i += 1) {
  const tree = treeData[i];
  const trunkHeight = tree.scale * randomBetween(4.5, 7.5);
  const crownRadius = tree.scale * randomBetween(2.8, 4.2);

  treeDummy.position.set(tree.x, 0, tree.z);
  treeDummy.rotation.set(0, tree.rotation, 0);
  treeDummy.scale.set(tree.scale * 0.9, trunkHeight, tree.scale * 0.9);
  treeDummy.updateMatrix();
  trunkMesh.setMatrixAt(i, treeDummy.matrix);

  treeDummy.position.set(tree.x, trunkHeight * 0.88, tree.z);
  treeDummy.rotation.set(0, tree.rotation, 0);
  treeDummy.scale.set(crownRadius, crownRadius * randomBetween(0.9, 1.25), crownRadius);
  treeDummy.updateMatrix();
  crownMesh.setMatrixAt(i, treeDummy.matrix);

  if (tree.crownTint > 0.91) {
    treeColor.setHSL(
      0.93 + (tree.crownTint - 0.91) * 0.55,
      0.32 + tree.crownTint * 0.12,
      0.23 + tree.crownTint * 0.06
    );
  } else {
    treeColor.setHSL(
      0.3 + tree.crownTint * 0.035,
      0.2 + tree.crownTint * 0.16,
      0.15 + tree.crownTint * 0.1
    );
  }
  crownMesh.setColorAt(i, treeColor);
}
trunkMesh.instanceMatrix.needsUpdate = true;
crownMesh.instanceMatrix.needsUpdate = true;
if (crownMesh.instanceColor) crownMesh.instanceColor.needsUpdate = true;
scene.add(trunkMesh, crownMesh);

/* -------------------------------------------------------------------------- */
/* Street lamps                                                               */
/* -------------------------------------------------------------------------- */

const lampGlowMaterial = new THREE.MeshBasicMaterial({
  color: new THREE.Color(0xffd7a0).multiplyScalar(1.75),
  transparent: true,
  opacity: 0.8,
});

const lampData = [];
for (let i = 0; i < 28; i += 1) {
  const angle = (i / 28) * TAU + 0.025;
  lampData.push({ x: Math.cos(angle) * 188.5, z: Math.sin(angle) * 188.5, h: 8.2 });
}
for (let i = 0; i < 24; i += 1) {
  lampData.push({ x: -840 + i * 73, z: RIVER_NEAR_Z + 14, h: 7.0 });
}
for (let i = 0; i < 18; i += 1) {
  lampData.push({ x: -1120 + i * 132, z: RIVER_FAR_Z - 15, h: 8.0 });
}

const poleGeometry = new THREE.CylinderGeometry(0.09, 0.14, 1, 5);
poleGeometry.translate(0, 0.5, 0);
const poleMesh = new THREE.InstancedMesh(poleGeometry, steelDarkMaterial, lampData.length);
const orbGeometry = new THREE.SphereGeometry(0.3, 8, 6);
const orbMesh = new THREE.InstancedMesh(orbGeometry, lampGlowMaterial, lampData.length);
const lampDummy = new THREE.Object3D();
for (let i = 0; i < lampData.length; i += 1) {
  const lamp = lampData[i];
  lampDummy.position.set(lamp.x, 0, lamp.z);
  lampDummy.scale.set(1, lamp.h, 1);
  lampDummy.rotation.set(0, 0, 0);
  lampDummy.updateMatrix();
  poleMesh.setMatrixAt(i, lampDummy.matrix);

  lampDummy.position.set(lamp.x, lamp.h + 0.16, lamp.z);
  lampDummy.scale.set(1, 1, 1);
  lampDummy.updateMatrix();
  orbMesh.setMatrixAt(i, lampDummy.matrix);
}
poleMesh.instanceMatrix.needsUpdate = true;
orbMesh.instanceMatrix.needsUpdate = true;
poleMesh.castShadow = true;
scene.add(poleMesh, orbMesh);

const lampHaloPositions = [];
for (const lamp of lampData) {
  lampHaloPositions.push(lamp.x, lamp.h + 0.22, lamp.z);
}
const lampHaloGeometry = new THREE.BufferGeometry();
lampHaloGeometry.setAttribute(
  "position",
  new THREE.Float32BufferAttribute(lampHaloPositions, 3)
);
const lampHaloMaterial = new THREE.PointsMaterial({
  size: 3.4,
  sizeAttenuation: false,
  map: glowTexture,
  color: new THREE.Color(0xffd39c).multiplyScalar(1.2),
  transparent: true,
  opacity: 0.55,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  alphaTest: 0.01,
  fog: false,
});
const lampHalos = new THREE.Points(lampHaloGeometry, lampHaloMaterial);
lampHalos.frustumCulled = false;
scene.add(lampHalos);

/* -------------------------------------------------------------------------- */
/* Zhujiang New Town skyline                                                  */
/* -------------------------------------------------------------------------- */

setProgress(64, "点亮珠江新城天际线");

const cityGroup = new THREE.Group();
cityGroup.name = "ZhujiangNewTown";
scene.add(cityGroup);

const skylineBuildingData = [];
const cityWindowPositions = [];
const cityWindowColors = [];
const cityBeaconPositions = [];
const cityBeaconColors = [];

function pushBuildingWindows(building) {
  const { x, z, w, d, h } = building;
  const count = clamp(Math.round((w + d) * h * 0.0048), 12, 42);
  for (let i = 0; i < count; i += 1) {
    const face = Math.floor(random() * 4);
    let wx = x;
    let wz = z;
    let wy = randomBetween(4, Math.max(7, h - 4));
    if (face === 0) {
      wx = x + randomBetween(-w * 0.45, w * 0.45);
      wz = z + d * 0.501;
    } else if (face === 1) {
      wx = x + randomBetween(-w * 0.45, w * 0.45);
      wz = z - d * 0.501;
    } else if (face === 2) {
      wx = x + w * 0.501;
      wz = z + randomBetween(-d * 0.45, d * 0.45);
    } else {
      wx = x - w * 0.501;
      wz = z + randomBetween(-d * 0.45, d * 0.45);
    }
    cityWindowPositions.push(wx, wy, wz);
    const warm = random() > 0.24;
    if (warm) {
      const strength = randomBetween(0.75, 1.15);
      cityWindowColors.push(1.0 * strength, 0.68 * strength, 0.34 * strength);
    } else {
      const strength = randomBetween(0.65, 1.0);
      cityWindowColors.push(0.52 * strength, 0.75 * strength, 0.94 * strength);
    }
  }
}

const paletteBuildingColors = [
  new THREE.Color(0x1d2c35),
  new THREE.Color(0x172831),
  new THREE.Color(0x26333a),
  new THREE.Color(0x13242d),
  new THREE.Color(0x212c2d),
  new THREE.Color(0x2c3538),
];

const buildingCount = 96;
const buildingGeometry = new THREE.BoxGeometry(1, 1, 1);
const buildingMaterial = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  roughness: 0.74,
  metalness: 0.28,
  emissive: 0x08131a,
  emissiveIntensity: 0.62,
  envMapIntensity: 0.46,
});
const buildingMesh = new THREE.InstancedMesh(buildingGeometry, buildingMaterial, buildingCount);
const roofMesh = new THREE.InstancedMesh(
  buildingGeometry,
  new THREE.MeshStandardMaterial({
    color: 0x151f24,
    roughness: 0.75,
    metalness: 0.3,
    emissive: 0x050c10,
    emissiveIntensity: 0.4,
  }),
  buildingCount
);
const buildingDummy = new THREE.Object3D();
const roofDummy = new THREE.Object3D();

for (let i = 0; i < buildingCount; i += 1) {
  const central = random() < 0.58;
  let x = central ? randomBetween(-860, 820) : randomBetween(-2050, 2050);
  const z = central ? randomBetween(-1390, -2320) : randomBetween(-1460, -3040);
  x = shiftOutOfLiedeCorridor(x, z);
  const tall = random();
  let h;
  if (tall > 0.92) h = randomBetween(190, 272);
  else if (tall > 0.69) h = randomBetween(105, 186);
  else if (tall > 0.3) h = randomBetween(42, 108);
  else h = randomBetween(18, 46);
  const w = randomBetween(22, h > 130 ? 62 : 50);
  const d = randomBetween(24, h > 130 ? 56 : 46);
  const rotation = randomBetween(-0.06, 0.06);

  buildingDummy.position.set(x, h * 0.5 + 0.3, z);
  buildingDummy.scale.set(w, h, d);
  buildingDummy.rotation.set(0, rotation, 0);
  buildingDummy.updateMatrix();
  buildingMesh.setMatrixAt(i, buildingDummy.matrix);
  const tint = paletteBuildingColors[Math.floor(random() * paletteBuildingColors.length)].clone();
  tint.offsetHSL(0, randomBetween(-0.02, 0.04), randomBetween(-0.018, 0.03));
  buildingMesh.setColorAt(i, tint);

  if (h > 78) {
    const roofHeight = randomBetween(3.5, 9);
    roofDummy.position.set(x, h + 0.3 + roofHeight * 0.5, z);
    roofDummy.scale.set(w * randomBetween(0.22, 0.44), roofHeight, d * randomBetween(0.22, 0.44));
    roofDummy.rotation.set(0, rotation, 0);
    roofDummy.updateMatrix();
    roofMesh.setMatrixAt(i, roofDummy.matrix);
  } else {
    roofDummy.position.set(x, -50, z);
    roofDummy.scale.set(0.001, 0.001, 0.001);
    roofDummy.updateMatrix();
    roofMesh.setMatrixAt(i, roofDummy.matrix);
  }

  const building = { x, z, w, d, h };
  skylineBuildingData.push(building);
  pushBuildingWindows(building);

  if (h > 138) {
    cityBeaconPositions.push(x, h + 2.4, z);
    cityBeaconColors.push(1.0, 0.24, 0.15);
  }
}
buildingMesh.instanceMatrix.needsUpdate = true;
if (buildingMesh.instanceColor) buildingMesh.instanceColor.needsUpdate = true;
roofMesh.instanceMatrix.needsUpdate = true;
buildingMesh.castShadow = false;
buildingMesh.receiveShadow = false;
roofMesh.castShadow = false;
cityGroup.add(buildingMesh, roofMesh);

/* Landmark towers ---------------------------------------------------------- */

function createTaperedBoxGeometry(width, depth, height, topWidth, topDepth) {
  const geometry = new THREE.BoxGeometry(width, height, depth, 1, 1, 1);
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i += 1) {
    const y = position.getY(i);
    const t = (y + height * 0.5) / height;
    const sx = lerp(1, topWidth / width, t);
    const sz = lerp(1, topDepth / depth, t);
    position.setX(i, position.getX(i) * sx);
    position.setZ(i, position.getZ(i) * sz);
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  return geometry;
}

const landmarkGlassMaterial = new THREE.MeshStandardMaterial({
  color: 0x2b3a40,
  metalness: 0.68,
  roughness: 0.36,
  emissive: 0x08141a,
  emissiveIntensity: 0.55,
  envMapIntensity: 0.72,
});
const landmarkTrimMaterial = new THREE.MeshBasicMaterial({
  color: new THREE.Color(0x87b5c0).multiplyScalar(0.75),
  transparent: true,
  opacity: 0.46,
});

function createCTF() {
  const group = new THREE.Group();
  const baseX = 880;
  const baseZ = -2420;

  const sections = [
    { w: 70, d: 62, h: 126, topW: 59, topD: 53, y: 0 },
    { w: 59, d: 53, h: 108, topW: 47, topD: 43, y: 126 },
    { w: 47, d: 43, h: 76, topW: 34, topD: 31, y: 234 },
    { w: 34, d: 31, h: 28, topW: 20, topD: 18, y: 310 },
  ];
  for (const section of sections) {
    const mesh = new THREE.Mesh(
      createTaperedBoxGeometry(section.w, section.d, section.h, section.topW, section.topD),
      landmarkGlassMaterial
    );
    mesh.position.y = section.y + section.h * 0.5;
    group.add(mesh);
  }

  const crownCap = new THREE.Mesh(
    new THREE.BoxGeometry(20, 3.5, 18),
    landmarkGlassMaterial
  );
  crownCap.position.y = 340;
  group.add(crownCap);

  const antenna = new THREE.Mesh(
    new THREE.CylinderGeometry(0.35, 0.9, 24, 6),
    steelDarkMaterial
  );
  antenna.position.y = 352;
  group.add(antenna);

  const spireGlow = new THREE.Mesh(
    new THREE.CylinderGeometry(0.1, 0.1, 10, 4),
    landmarkTrimMaterial
  );
  spireGlow.position.y = 364;
  group.add(spireGlow);

  group.position.set(baseX, 0.1, baseZ);
  cityGroup.add(group);

  const landmarkBuilding = { x: baseX, z: baseZ, w: 68, d: 60, h: 338 };
  pushBuildingWindows(landmarkBuilding);
  cityBeaconPositions.push(baseX, 370, baseZ);
  cityBeaconColors.push(1.0, 0.28, 0.16);
  return group;
}

function createIFC() {
  const group = new THREE.Group();
  const baseX = -790;
  const baseZ = -2120;

  const main = new THREE.Mesh(
    createTaperedBoxGeometry(57, 45, 286, 34, 29),
    landmarkGlassMaterial
  );
  main.position.y = 143;
  group.add(main);

  const upper = new THREE.Mesh(
    createTaperedBoxGeometry(34, 29, 62, 18, 19),
    landmarkGlassMaterial
  );
  upper.position.y = 317;
  group.add(upper);

  const crown = new THREE.Mesh(
    new THREE.CylinderGeometry(8.5, 11.5, 8, 4),
    landmarkGlassMaterial
  );
  crown.position.y = 351;
  crown.rotation.y = Math.PI / 4;
  group.add(crown);

  const mast = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.55, 30, 5),
    steelDarkMaterial
  );
  mast.position.y = 370;
  group.add(mast);

  group.position.set(baseX, 0.1, baseZ);
  cityGroup.add(group);

  const landmarkBuilding = { x: baseX, z: baseZ, w: 56, d: 44, h: 350 };
  pushBuildingWindows(landmarkBuilding);
  cityBeaconPositions.push(baseX, 386, baseZ);
  cityBeaconColors.push(1.0, 0.24, 0.15);
  return group;
}

createCTF();
createIFC();

/* Opera house-like shells -------------------------------------------------- */

function createOperaHouse() {
  const group = new THREE.Group();
  const shellMaterial = new THREE.MeshStandardMaterial({
    color: 0xa9a79f,
    roughness: 0.62,
    metalness: 0.1,
    emissive: 0x1d1b16,
    emissiveIntensity: 0.4,
  });
  const shellA = new THREE.Mesh(
    new THREE.SphereGeometry(1, 28, 14, 0, TAU, 0, Math.PI / 2),
    shellMaterial
  );
  shellA.scale.set(56, 22, 38);
  shellA.rotation.y = -0.24;
  const shellB = shellA.clone();
  shellB.scale.set(38, 16, 28);
  shellB.position.set(52, 0, 10);
  shellB.rotation.y = 0.5;
  group.add(shellA, shellB);

  const glassSlot = new THREE.Mesh(
    new THREE.BoxGeometry(90, 5.5, 34),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xffd09c).multiplyScalar(0.9),
      transparent: true,
      opacity: 0.5,
    })
  );
  glassSlot.position.set(24, 2.2, 0);
  group.add(glassSlot);

  group.position.set(760, 0.2, -1265);
  cityGroup.add(group);
}
createOperaHouse();

/* Second cluster of low-rise blocks by the river -------------------------- */

const lowRiseCount = 34;
const lowRiseMesh = new THREE.InstancedMesh(
  new THREE.BoxGeometry(1, 1, 1),
  new THREE.MeshStandardMaterial({
    color: 0x2b3334,
    roughness: 0.8,
    metalness: 0.1,
    emissive: 0x050a0b,
    emissiveIntensity: 0.2,
  }),
  lowRiseCount
);
const lowRiseDummy = new THREE.Object3D();
for (let i = 0; i < lowRiseCount; i += 1) {
  const side = random() > 0.5 ? 1 : -1;
  let x = side * randomBetween(520, 1950);
  const z = randomBetween(-1220, -1420);
  x = shiftOutOfLiedeCorridor(x, z, 92);
  const h = randomBetween(12, 48);
  const w = randomBetween(22, 72);
  const d = randomBetween(18, 46);
  lowRiseDummy.position.set(x, h * 0.5, z);
  lowRiseDummy.scale.set(w, h, d);
  lowRiseDummy.rotation.y = randomBetween(-0.1, 0.1);
  lowRiseDummy.updateMatrix();
  lowRiseMesh.setMatrixAt(i, lowRiseDummy.matrix);
  pushBuildingWindows({ x, z, w, d, h });
}
lowRiseMesh.instanceMatrix.needsUpdate = true;
cityGroup.add(lowRiseMesh);

/* City windows and beacons ------------------------------------------------- */

const cityWindowGeometry = new THREE.BufferGeometry();
cityWindowGeometry.setAttribute("position", new THREE.Float32BufferAttribute(cityWindowPositions, 3));
cityWindowGeometry.setAttribute("color", new THREE.Float32BufferAttribute(cityWindowColors, 3));
const cityWindowMaterial = new THREE.PointsMaterial({
  size: 2.9,
  sizeAttenuation: false,
  map: glowTexture,
  transparent: true,
  opacity: 0.95,
  vertexColors: true,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  alphaTest: 0.01,
  fog: false,
});
const cityWindows = new THREE.Points(cityWindowGeometry, cityWindowMaterial);
cityWindows.frustumCulled = false;
cityGroup.add(cityWindows);

const cityBeaconGeometry = new THREE.BufferGeometry();
cityBeaconGeometry.setAttribute("position", new THREE.Float32BufferAttribute(cityBeaconPositions, 3));
cityBeaconGeometry.setAttribute("color", new THREE.Float32BufferAttribute(cityBeaconColors, 3));
const cityBeaconMaterial = new THREE.PointsMaterial({
  size: 3.6,
  sizeAttenuation: false,
  map: glowTexture,
  transparent: true,
  opacity: 0.7,
  vertexColors: true,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  alphaTest: 0.01,
  fog: false,
});
const cityBeacons = new THREE.Points(cityBeaconGeometry, cityBeaconMaterial);
cityBeacons.frustumCulled = false;
cityGroup.add(cityBeacons);

/* River-edge lights -------------------------------------------------------- */

const riverLightPositions = [];
const riverLightColors = [];
for (let i = 0; i < 90; i += 1) {
  const x = randomBetween(-2100, 2100);
  riverLightPositions.push(x, 1.6, RIVER_NEAR_Z - randomBetween(0, 3));
  riverLightColors.push(1.0, 0.69, 0.38);
}
for (let i = 0; i < 110; i += 1) {
  const x = randomBetween(-2300, 2300);
  riverLightPositions.push(x, 1.6, RIVER_FAR_Z + randomBetween(0, 3));
  riverLightColors.push(0.74, 0.88, 1.0);
}
for (let i = 0; i < 120; i += 1) {
  const x = randomBetween(-2100, 2100);
  riverLightPositions.push(x, 2.2, RIVER_FAR_Z - randomBetween(45, 72));
  riverLightColors.push(1.0, 0.67, 0.34);
}
for (let i = 0; i < 70; i += 1) {
  const x = randomBetween(-1600, 1600);
  riverLightPositions.push(x, 1.8, RIVER_NEAR_Z + randomBetween(22, 48));
  riverLightColors.push(0.94, 0.74, 0.48);
}
const riverLightsGeometry = new THREE.BufferGeometry();
riverLightsGeometry.setAttribute("position", new THREE.Float32BufferAttribute(riverLightPositions, 3));
riverLightsGeometry.setAttribute("color", new THREE.Float32BufferAttribute(riverLightColors, 3));
const riverLightsMaterial = new THREE.PointsMaterial({
  size: 2.2,
  sizeAttenuation: false,
  map: glowTexture,
  transparent: true,
  opacity: 0.7,
  vertexColors: true,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  alphaTest: 0.01,
  fog: false,
});
const riverLights = new THREE.Points(riverLightsGeometry, riverLightsMaterial);
cityGroup.add(riverLights);

/* -------------------------------------------------------------------------- */
/* Liede Bridge & Liede Avenue                                                */
/* -------------------------------------------------------------------------- */

const LIEDE_LANE_CENTERS = [2.75, 6.25, 9.75];
const AVENUE_LANE_CENTERS = [3.75, 7.25, 10.75, 14.25];
const BRIDGE_SEGMENT_LENGTH = 30;

const liedeBridgeGroup = new THREE.Group();
liedeBridgeGroup.name = "LiedeBridge";
liedeBridgeGroup.position.x = LIEDE_BRIDGE_X;
scene.add(liedeBridgeGroup);

const liedeRoadGroup = new THREE.Group();
liedeRoadGroup.name = "LiedeAvenue";
liedeRoadGroup.position.x = LIEDE_BRIDGE_X;
scene.add(liedeRoadGroup);

const liedeExplodeParts = [];
const liedeLightSources = [];
const liedeGlowPositions = [];
const liedeCableGlowPositions = [];
const liedeTrafficLightMaterials = [];

function registerLiedeExplodePart(object, offset, delay = 0, rotationOffset = null) {
  liedeExplodeParts.push({
    object,
    basePosition: object.position.clone(),
    baseQuaternion: object.quaternion.clone(),
    offset,
    rotationOffset: rotationOffset || new THREE.Euler(0, 0, 0),
    delay,
  });
}

const bridgeBodyMaterial = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.58,
  metalness: 0.28,
});

const bridgeMarkingMaterial = new THREE.MeshBasicMaterial({
  color: new THREE.Color(0xded8c8).multiplyScalar(0.82),
  transparent: true,
  opacity: 0.72,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: -2,
  polygonOffsetUnits: -2,
});

const bridgePylonMaterial = new THREE.MeshStandardMaterial({
  color: 0xd9d8d0,
  metalness: 0.38,
  roughness: 0.32,
  envMapIntensity: 1.1,
  side: THREE.DoubleSide,
});

const bridgeCableMaterial = new THREE.MeshStandardMaterial({
  color: 0xc5cbc7,
  metalness: 0.34,
  roughness: 0.4,
  envMapIntensity: 0.72,
});

const bridgeConcreteMaterial = new THREE.MeshStandardMaterial({
  color: 0x555a59,
  metalness: 0.06,
  roughness: 0.9,
});

const bridgeLampMaterial = new THREE.MeshBasicMaterial({
  color: new THREE.Color(0xffd8a0).multiplyScalar(2.1),
  transparent: true,
  opacity: 0.9,
});

const bridgeHangerMaterial = new THREE.LineBasicMaterial({
  color: 0x596062,
  transparent: true,
  opacity: 0.34,
  depthWrite: false,
});

const bridgeBaseMaterial = new THREE.MeshStandardMaterial({
  color: 0x8e2e26,
  roughness: 0.68,
  metalness: 0.12,
});

const bridgeSaddleMaterial = new THREE.MeshStandardMaterial({
  color: 0x59605f,
  roughness: 0.4,
  metalness: 0.55,
});

function createLiedeNameTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.shadowColor = "rgba(74, 8, 4, 0.32)";
  ctx.shadowBlur = 3;
  ctx.shadowOffsetX = 2;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle = "#a31d14";
  ctx.font = '700 148px "STKaiti", "KaiTi", "Microsoft YaHei", serif';
  ctx.fillText("猎德大桥", 512, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return texture;
}

const liedeNameTexture = createLiedeNameTexture();

const bridgeCableGlowMaterial = new THREE.PointsMaterial({
  size: 2.4,
  sizeAttenuation: false,
  map: glowTexture,
  color: new THREE.Color(0xffd59b).multiplyScalar(1.35),
  transparent: true,
  opacity: 0.34,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  alphaTest: 0.01,
  fog: false,
});
liedeTrafficLightMaterials.push(bridgeLampMaterial, bridgeCableGlowMaterial);

const liedeExplosionEdgeMaterial = new THREE.LineBasicMaterial({
  color: new THREE.Color(0xbde9ec).multiplyScalar(0.9),
  transparent: true,
  opacity: 0.62,
  depthWrite: false,
});
const liedeExplosionEdges = [];

function addLiedeExplosionEdges(parent, geometry, threshold = 35) {
  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(geometry, threshold),
    liedeExplosionEdgeMaterial
  );
  edges.visible = false;
  edges.renderOrder = 4;
  parent.add(edges);
  liedeExplosionEdges.push(edges);
  return edges;
}

function makeColoredParts() {
  return [];
}

function addColoredBox(parts, width, height, depth, x, y, z, color, rotY = 0, rotX = 0) {
  const geometry = new THREE.BoxGeometry(width, height, depth).toNonIndexed();
  if (rotX) geometry.rotateX(rotX);
  if (rotY) geometry.rotateY(rotY);
  geometry.translate(x, y, z);
  const c = colorFromHex(color);
  const colors = new Float32Array(geometry.attributes.position.count * 3);
  for (let i = 0; i < colors.length; i += 3) {
    colors[i] = c.r;
    colors[i + 1] = c.g;
    colors[i + 2] = c.b;
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  parts.push(geometry);
}

function finalizeColoredParts(parts, material = bridgeBodyMaterial) {
  if (!parts.length) return null;
  const geometry = mergeGeometries(parts, false);
  parts.forEach((part) => part.dispose());
  return new THREE.Mesh(geometry, material);
}

function addMarkingBox(parts, width, depth, x, z, y = 0.025) {
  parts.push(
    new THREE.BoxGeometry(width, 0.018, depth)
      .toNonIndexed()
      .translate(x, y, z)
  );
}

function finalizeMarkings(parts) {
  if (!parts.length) return null;
  const geometry = mergeGeometries(parts, false);
  parts.forEach((part) => part.dispose());
  const mesh = new THREE.Mesh(geometry, bridgeMarkingMaterial);
  mesh.renderOrder = 2;
  return mesh;
}

function buildDeckSegment({
  zCenter,
  length = BRIDGE_SEGMENT_LENGTH,
  topY = BRIDGE_DECK_Y,
  width = BRIDGE_DECK_HALF_WIDTH * 2,
  slope = 0,
  index = 0,
  register = true,
  laneCenters = LIEDE_LANE_CENTERS,
  markings = true,
}) {
  const group = new THREE.Group();
  group.position.set(0, topY, zCenter);
  group.rotation.x = slope;

  const parts = makeColoredParts();
  addColoredBox(parts, width - 2.6, 0.5, length - 0.08, 0, -0.25, 0, 0x151a1c);
  addColoredBox(parts, width - 7, 1.55, length - 0.4, 0, -1.55, 0, 0x2b3031);
  addColoredBox(parts, 1.15, 2.2, length, -(width / 2 - 0.9), -1.2, 0, 0x444b4c);
  addColoredBox(parts, 1.15, 2.2, length, width / 2 - 0.9, -1.2, 0, 0x444b4c);
  addColoredBox(parts, width - 1.4, 0.34, 0.85, 0, -2.75, 0, 0x383e3f);
  addColoredBox(parts, 0.65, 0.72, length, 0, 0.36, 0, 0x777872);

  for (const side of [-1, 1]) {
    const sidewalkX = side * (width / 2 - 1.75);
    addColoredBox(parts, 2.7, 0.28, length - 0.12, sidewalkX, 0.14, 0, 0x4d4f4b);
    addColoredBox(parts, 0.28, 0.34, length - 0.12, side * (width / 2 - 3.25), 0.15, 0, 0x8a8980);
    addColoredBox(parts, 0.11, 1.35, length - 0.2, side * (width / 2 - 0.36), 1.0, 0, 0x8b9091);
    for (let postZ = -length / 2 + 2; postZ < length / 2; postZ += 5.2) {
      addColoredBox(parts, 0.12, 1.45, 0.12, side * (width / 2 - 0.36), 0.86, postZ, 0x8b9091);
    }
  }

  // Steel cross-frames under the deck.
  for (let frameZ = -length / 2 + 3; frameZ < length / 2; frameZ += 6) {
    addColoredBox(parts, width - 4.5, 0.26, 0.32, 0, -2.6, frameZ, 0x555b5b);
  }

  const body = finalizeColoredParts(parts);
  group.add(body);
  if (body) addLiedeExplosionEdges(body, body.geometry, 36);

  if (markings) {
    const marks = [];
    for (const x of [-8.0, -4.5, 4.5, 8.0]) {
      for (let markZ = -length / 2 + 2; markZ < length / 2 - 1; markZ += 8.2) {
        addMarkingBox(marks, 0.12, 3.3, x, markZ);
      }
    }
    addMarkingBox(marks, 0.17, length - 1, -11.65, 0);
    addMarkingBox(marks, 0.17, length - 1, 11.65, 0);
    const markMesh = finalizeMarkings(marks);
    group.add(markMesh);
  }

  // Bridge/avenue lamps live as glowing points; slim poles are part of the deck.
  if (index % 2 === 0) {
    const lampParts = [];
    for (const side of [-1, 1]) {
      const lampX = side * (width / 2 - 2.1);
      const lampZ = length * 0.22;
      addColoredBox(lampParts, 0.18, 8.1, 0.18, lampX, 4.05, lampZ, 0x6b7070);
      addColoredBox(lampParts, 1.25, 0.12, 0.18, lampX - side * 0.55, 8.12, lampZ, 0x6b7070);
      liedeLightSources.push({
        x: LIEDE_BRIDGE_X + lampX - side * 0.96,
        y: topY + Math.cos(slope) * 8.15 + Math.sin(slope) * lampZ,
        z: zCenter + Math.cos(slope) * lampZ - Math.sin(slope) * 8.15,
        h: 8.2,
      });
      liedeGlowPositions.push(
        LIEDE_BRIDGE_X + lampX - side * 0.96,
        topY + Math.cos(slope) * 8.16 + Math.sin(slope) * lampZ,
        zCenter + Math.cos(slope) * lampZ - Math.sin(slope) * 8.16
      );
    }
    const lampMesh = finalizeColoredParts(lampParts);
    if (lampMesh) group.add(lampMesh);
  }

  liedeBridgeGroup.add(group);
  if (register) {
    const side = index % 2 === 0 ? 1 : -1;
    const offset = new THREE.Vector3(
      side * (24 + (index % 5) * 8),
      18 + (index % 4) * 11,
      ((index % 3) - 1) * 14
    );
    registerLiedeExplodePart(group, offset, (index % 6) * 0.025);
  }
  return group;
}

setProgress(68, "架设猎德大桥主缆与桥面");

const bridgeDeckSegments = [];
let bridgeSegmentIndex = 0;
for (let z = RIVER_FAR_Z; z < RIVER_NEAR_Z - 0.1; z += BRIDGE_SEGMENT_LENGTH) {
  const zCenter = Math.min(z + BRIDGE_SEGMENT_LENGTH * 0.5, RIVER_NEAR_Z - BRIDGE_SEGMENT_LENGTH * 0.5);
  const length = Math.min(BRIDGE_SEGMENT_LENGTH, RIVER_NEAR_Z - z);
  if (length < 1) break;
  bridgeDeckSegments.push(
    buildDeckSegment({
      zCenter,
      length,
      topY: BRIDGE_DECK_Y,
      index: bridgeSegmentIndex,
      register: true,
    })
  );
  bridgeSegmentIndex += 1;
}

/* Slow sloped approach viaducts ------------------------------------------- */

const approachSupports = [];

function addApproachSegment(zCenter, length, topY, slope, index, width = 34) {
  const group = buildDeckSegment({
    zCenter,
    length,
    topY,
    width,
    slope,
    index: index + 40,
    register: true,
    laneCenters: LIEDE_LANE_CENTERS,
    markings: true,
  });
  return group;
}

let approachIndex = 0;
const southRampLength = BRIDGE_RAMP_SOUTH_END - RIVER_NEAR_Z;
const southRampSegmentLength = 36;
for (let z = RIVER_NEAR_Z; z < BRIDGE_RAMP_SOUTH_END - 0.1; z += southRampSegmentLength) {
  const length = Math.min(southRampSegmentLength, BRIDGE_RAMP_SOUTH_END - z);
  const zCenter = z + length * 0.5;
  const t = (zCenter - RIVER_NEAR_Z) / southRampLength;
  const topY = lerp(BRIDGE_DECK_Y, ROAD_Y, t);
  const slope = Math.atan2(BRIDGE_DECK_Y - ROAD_Y, southRampLength);
  addApproachSegment(zCenter, length, topY, slope, approachIndex, 34);
  approachIndex += 1;

  if (approachIndex % 2 === 0) {
    const supportTop = topY - 3.2;
    const support = new THREE.Mesh(
      new THREE.CylinderGeometry(1.6, 2.25, Math.max(1, supportTop - 0.2), 10),
      bridgeConcreteMaterial
    );
    support.position.set(0, (supportTop + 0.2) * 0.5, zCenter);
    support.castShadow = true;
    support.receiveShadow = true;
    liedeBridgeGroup.add(support);
    registerLiedeExplodePart(
      support,
      new THREE.Vector3((approachIndex % 4 === 0 ? 1 : -1) * 38, -24, 4),
      0.1
    );
    approachSupports.push(support);
  }
}

const northRampLength = RIVER_FAR_Z - BRIDGE_RAMP_NORTH_END;
const northRampSegmentLength = 38;
for (let z = RIVER_FAR_Z - northRampSegmentLength; z > BRIDGE_RAMP_NORTH_END - 0.1; z -= northRampSegmentLength) {
  const start = Math.max(BRIDGE_RAMP_NORTH_END, z);
  const end = z + northRampSegmentLength;
  const zCenter = (start + end) * 0.5;
  const t = (RIVER_FAR_Z - zCenter) / northRampLength;
  const topY = lerp(BRIDGE_DECK_Y, ROAD_Y, t);
  const slope = -Math.atan2(BRIDGE_DECK_Y - ROAD_Y, northRampLength);
  addApproachSegment(zCenter, Math.abs(end - start), topY, slope, approachIndex, 36);
  approachIndex += 1;

  if (approachIndex % 2 === 1) {
    const supportTop = topY - 3.2;
    const support = new THREE.Mesh(
      new THREE.CylinderGeometry(1.7, 2.4, Math.max(1, supportTop - 0.2), 10),
      bridgeConcreteMaterial
    );
    support.position.set(0, (supportTop + 0.2) * 0.5, zCenter);
    support.castShadow = true;
    support.receiveShadow = true;
    liedeBridgeGroup.add(support);
    registerLiedeExplodePart(
      support,
      new THREE.Vector3((approachIndex % 4 === 0 ? -1 : 1) * 42, -24, -4),
      0.12
    );
    approachSupports.push(support);
  }
}

/* Pylon, cables and piers -------------------------------------------------- */

function liedeSurfaceY(z) {
  if (z >= RIVER_NEAR_Z) {
    if (z >= BRIDGE_RAMP_SOUTH_END) return ROAD_Y;
    const t = clamp((BRIDGE_RAMP_SOUTH_END - z) / (BRIDGE_RAMP_SOUTH_END - RIVER_NEAR_Z), 0, 1);
    return lerp(ROAD_Y, BRIDGE_DECK_Y, t);
  }
  if (z >= RIVER_FAR_Z) return BRIDGE_DECK_Y;
  if (z >= BRIDGE_RAMP_NORTH_END) {
    const t = clamp((RIVER_FAR_Z - z) / (RIVER_FAR_Z - BRIDGE_RAMP_NORTH_END), 0, 1);
    return lerp(BRIDGE_DECK_Y, ROAD_Y, t);
  }
  return ROAD_Y;
}

const PYLON_TOP_Y = 129;
const PYLON_CABLE_Y = 116;
const PYLON_LEG_CENTER_X = 24;
const PYLON_SHELL_DEPTH = 3.05;
const PYLON_SHELL_OFFSET = 3.02;

function makePylonShellShape() {
  const shape = new THREE.Shape();
  shape.moveTo(-28, 4);
  shape.bezierCurveTo(-28, 30, -27, 55, -25, 75);
  shape.bezierCurveTo(-24, 86, -22, 94, -20, 100);
  shape.bezierCurveTo(-20, 112, -16, 122, -10, 126);
  shape.bezierCurveTo(-6, 129, -2, 129.4, 0, 129.4);
  shape.bezierCurveTo(2, 129.4, 6, 129, 10, 126);
  shape.bezierCurveTo(16, 122, 20, 112, 20, 100);
  shape.bezierCurveTo(22, 94, 24, 86, 25, 75);
  shape.bezierCurveTo(27, 55, 28, 30, 28, 4);
  shape.lineTo(19, 4);
  const segments = 18;
  for (let i = 1; i <= segments; i += 1) {
    const angle = (i / segments) * Math.PI * 0.5;
    shape.lineTo(19 * Math.cos(angle), 4 + 90 * Math.sin(angle));
  }
  for (let i = 1; i <= segments; i += 1) {
    const angle = Math.PI * 0.5 + (i / segments) * Math.PI * 0.5;
    shape.lineTo(19 * Math.cos(angle), 4 + 90 * Math.sin(angle));
  }
  shape.lineTo(-28, 4);
  const hole = new THREE.Path();
  hole.moveTo(-14, 105);
  hole.lineTo(14, 105);
  hole.bezierCurveTo(14, 114, 8, 123, 0, 123);
  hole.bezierCurveTo(-8, 123, -14, 114, -14, 105);
  shape.holes.push(hole);
  return shape;
}

function addPylonShell(shape, zOffset, explodeOffset, delay, rotationOffset = new THREE.Euler()) {
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: PYLON_SHELL_DEPTH,
    bevelEnabled: true,
    bevelThickness: 0.12,
    bevelSize: 0.12,
    bevelSegments: 2,
    steps: 1,
    curveSegments: 24,
  });
  const mesh = new THREE.Mesh(geometry, bridgePylonMaterial);
  mesh.position.set(0, 0, BRIDGE_PYLON_Z + zOffset - PYLON_SHELL_DEPTH / 2);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  liedeBridgeGroup.add(mesh);
  addLiedeExplosionEdges(mesh, geometry, 30);
  registerLiedeExplodePart(mesh, explodeOffset, delay, rotationOffset);
  return mesh;
}

const pylonShellShape = makePylonShellShape();
addPylonShell(
  pylonShellShape,
  PYLON_SHELL_OFFSET,
  new THREE.Vector3(0, 62, 50),
  0.02,
  new THREE.Euler(0, 0.035, 0)
);
addPylonShell(
  pylonShellShape,
  -PYLON_SHELL_OFFSET,
  new THREE.Vector3(0, 62, -50),
  0.03,
  new THREE.Euler(0, -0.035, 0)
);

const pylonNameMaterial = new THREE.MeshBasicMaterial({
  map: liedeNameTexture,
  transparent: true,
  side: THREE.FrontSide,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: -2,
  polygonOffsetUnits: -2,
});
const pylonSign = new THREE.Group();
pylonSign.position.set(0, 99.5, BRIDGE_PYLON_Z);
const pylonNameFront = new THREE.Mesh(
  new THREE.PlaneGeometry(23, 5.75),
  pylonNameMaterial
);
pylonNameFront.position.z = 4.76;
pylonNameFront.renderOrder = 5;
pylonSign.add(pylonNameFront);
const pylonNameBack = new THREE.Mesh(
  new THREE.PlaneGeometry(23, 5.75),
  pylonNameMaterial
);
pylonNameBack.position.z = -4.76;
pylonNameBack.rotation.y = Math.PI;
pylonNameBack.renderOrder = 5;
pylonSign.add(pylonNameBack);
liedeBridgeGroup.add(pylonSign);
registerLiedeExplodePart(
  pylonSign,
  new THREE.Vector3(0, 72, 24),
  0.09,
  new THREE.Euler(0.02, 0.03, 0)
);

const pylonSaddle = new THREE.Mesh(
  new THREE.BoxGeometry(4.8, 1.0, 9.42),
  bridgeSaddleMaterial
);
pylonSaddle.position.set(0, PYLON_CABLE_Y - 0.4, BRIDGE_PYLON_Z);
pylonSaddle.castShadow = true;
liedeBridgeGroup.add(pylonSaddle);
registerLiedeExplodePart(
  pylonSaddle,
  new THREE.Vector3(0, 54, -14),
  0.11,
  new THREE.Euler(0.04, 0.03, 0)
);

// Edge lighting follows the actual shell contour rather than generic poles.
for (const z of [-4.42, 4.42]) {
  for (const [x, y] of [
    [-28, 6], [-28, 30], [-27, 55], [-25, 75], [-22, 90],
    [-20, 100], [-18, 110], [-14, 119], [-5, 128], [0, 129],
    [5, 128], [14, 119], [18, 110], [20, 100], [22, 90],
    [25, 75], [27, 55], [28, 30], [28, 6],
  ]) {
    liedeGlowPositions.push(LIEDE_BRIDGE_X + x, y, BRIDGE_PYLON_Z + z);
  }
}

/* Main cable planes + hangers --------------------------------------------- */

const CABLE_SOUTH_ANCHOR = RIVER_NEAR_Z + 48;
const CABLE_NORTH_ANCHOR = RIVER_FAR_Z - 48;
const CABLE_ANCHOR_X = 13.55;

function mainCablePoint(side, z) {
  const atSouth = z >= BRIDGE_PYLON_Z;
  const anchorZ = atSouth ? CABLE_SOUTH_ANCHOR : CABLE_NORTH_ANCHOR;
  const s = clamp(Math.abs(z - BRIDGE_PYLON_Z) / Math.abs(anchorZ - BRIDGE_PYLON_Z), 0, 1);
  const anchorY = liedeSurfaceY(anchorZ) + 2.1;
  const y = PYLON_CABLE_Y - (PYLON_CABLE_Y - anchorY) * Math.pow(s, 0.68);
  const x = side * (2.2 + (CABLE_ANCHOR_X - 2.2) * Math.pow(s, 0.72));
  return new THREE.Vector3(x, y, z);
}

const cableSampleZ = [];
for (let z = CABLE_SOUTH_ANCHOR; z > CABLE_NORTH_ANCHOR - 0.01; z -= 18) {
  cableSampleZ.push(Math.max(CABLE_NORTH_ANCHOR, z));
}
if (cableSampleZ[cableSampleZ.length - 1] > CABLE_NORTH_ANCHOR) {
  cableSampleZ.push(CABLE_NORTH_ANCHOR);
}

const cableMeshes = [];
for (const side of [-1, 1]) {
  const points = cableSampleZ.map((z) => mainCablePoint(side, z));
  const chunkCount = 12;
  for (let i = 0; i < chunkCount; i += 1) {
    const startIndex = Math.floor((i / chunkCount) * (points.length - 1));
    const endIndex = Math.min(
      points.length - 1,
      Math.ceil(((i + 1.15) / chunkCount) * (points.length - 1))
    );
    const chunkPoints = points.slice(
      Math.max(0, startIndex - 1),
      Math.min(points.length, endIndex + 2)
    );
    if (chunkPoints.length < 2) continue;
    const mid = chunkPoints[Math.floor(chunkPoints.length / 2)].clone();
    const localPoints = chunkPoints.map((point) => point.clone().sub(mid));
    const curve = new THREE.CatmullRomCurve3(localPoints, false, "catmullrom", 0.2);
    const geometry = new THREE.TubeGeometry(
      curve,
      Math.max(6, chunkPoints.length * 3),
      0.24,
      5,
      false
    );
    const mesh = new THREE.Mesh(geometry, bridgeCableMaterial);
    mesh.position.copy(mid);
    mesh.castShadow = false;
    liedeBridgeGroup.add(mesh);
    cableMeshes.push(mesh);
    registerLiedeExplodePart(
      mesh,
      new THREE.Vector3(side * (44 + i * 2.4), 32 + i * 2.1, (i % 3 - 1) * 12),
      i * 0.016,
      new THREE.Euler(0, 0, side * (0.05 + i * 0.012))
    );
    liedeCableGlowPositions.push(
      LIEDE_BRIDGE_X + mid.x,
      mid.y,
      mid.z
    );
  }
}

function buildHangerSet(side) {
  const group = new THREE.Group();
  const hangerParts = [];
  const bandParts = [];
  const up = new THREE.Vector3(0, 1, 0);
  for (let z = CABLE_SOUTH_ANCHOR - 16; z > CABLE_NORTH_ANCHOR + 16; z -= 17) {
    if (Math.abs(z - BRIDGE_PYLON_Z) < 22) continue;
    const top = mainCablePoint(side, z);
    const deckY = liedeSurfaceY(z);
    const bottomX = side * 10.7;
    const bottom = new THREE.Vector3(bottomX, deckY + 0.5, z);
    const direction = new THREE.Vector3().subVectors(bottom, top);
    const length = direction.length();
    const hanger = new THREE.CylinderGeometry(0.075, 0.075, length, 4, 1, true);
    const midpoint = top.clone().add(bottom).multiplyScalar(0.5);
    const quaternion = new THREE.Quaternion().setFromUnitVectors(up, direction.normalize());
    hanger.applyMatrix4(
      new THREE.Matrix4().compose(midpoint, quaternion, new THREE.Vector3(1, 1, 1))
    );
    hangerParts.push(hanger);
    addColoredBox(
      bandParts,
      0.46,
      0.32,
      0.58,
      top.x,
      top.y,
      z,
      0x8f9694
    );
    liedeCableGlowPositions.push(LIEDE_BRIDGE_X + top.x, top.y + 0.3, z);
  }
  if (hangerParts.length) {
    const hangerGeometry = mergeGeometries(hangerParts, false);
    hangerParts.forEach((part) => part.dispose());
    const hangers = new THREE.Mesh(hangerGeometry, bridgeCableMaterial);
    hangers.castShadow = false;
    group.add(hangers);
  }
  const bands = finalizeColoredParts(bandParts, bridgeBodyMaterial);
  if (bands) group.add(bands);
  liedeBridgeGroup.add(group);
  registerLiedeExplodePart(
    group,
    new THREE.Vector3(side * 58, 38, 0),
    0.12,
    new THREE.Euler(0, 0, side * 0.06)
  );
  return group;
}

buildHangerSet(-1);
buildHangerSet(1);

/* Piers and pylon foundations --------------------------------------------- */

function createBridgePier(z, width = 25) {
  const group = new THREE.Group();
  const deckBottom = BRIDGE_DECK_Y - 3.1;
  const columnHeight = deckBottom + 2.2;
  for (const side of [-1, 1]) {
    const column = new THREE.Mesh(
      new THREE.CylinderGeometry(2.5, 3.1, columnHeight, 10),
      bridgeConcreteMaterial
    );
    column.position.set(side * width * 0.28, -2.2 + columnHeight * 0.5, 0);
    column.castShadow = true;
    column.receiveShadow = true;
    group.add(column);
  }
  const cap = new THREE.Mesh(
    new THREE.BoxGeometry(width, 2.1, 7.6),
    bridgeConcreteMaterial
  );
  cap.position.y = deckBottom - 0.8;
  cap.castShadow = true;
  group.add(cap);
  group.position.set(0, 0, z);
  liedeBridgeGroup.add(group);
  registerLiedeExplodePart(
    group,
    new THREE.Vector3(0, -38, (z < BRIDGE_PYLON_Z ? -1 : 1) * 18),
    0.06
  );
  return group;
}

createBridgePier(-318, 25);
createBridgePier(-1012, 25);

const pylonPier = new THREE.Group();
for (const side of [-1, 1]) {
  const caisson = new THREE.Mesh(
    new THREE.CylinderGeometry(7.4, 8.5, 8.2, 18),
    bridgeBaseMaterial
  );
  caisson.position.set(side * PYLON_LEG_CENTER_X, 4.1, 0);
  caisson.scale.z = 0.78;
  caisson.castShadow = true;
  caisson.receiveShadow = true;
  pylonPier.add(caisson);
  const cap = new THREE.Mesh(
    new THREE.CylinderGeometry(6.9, 7.4, 1.4, 18),
    bridgePylonMaterial
  );
  cap.position.set(side * PYLON_LEG_CENTER_X, 8.4, 0);
  cap.scale.z = 0.78;
  cap.castShadow = true;
  pylonPier.add(cap);
}
pylonPier.position.z = BRIDGE_PYLON_Z;
liedeBridgeGroup.add(pylonPier);
registerLiedeExplodePart(
  pylonPier,
  new THREE.Vector3(0, -44, 0),
  0.04,
  new THREE.Euler(0, 0.05, 0)
);

/* Cable anchorages --------------------------------------------------------- */

for (const anchorZ of [CABLE_SOUTH_ANCHOR, CABLE_NORTH_ANCHOR]) {
  const anchorGroup = new THREE.Group();
  anchorGroup.position.set(0, 0, anchorZ);
  for (const side of [-1, 1]) {
    const anchorage = new THREE.Mesh(
      new THREE.BoxGeometry(6.5, 4.8, 10.5),
      bridgeConcreteMaterial
    );
    anchorage.position.set(side * CABLE_ANCHOR_X, liedeSurfaceY(anchorZ) - 0.8, 0);
    anchorage.castShadow = true;
    anchorGroup.add(anchorage);
  }
  liedeBridgeGroup.add(anchorGroup);
  registerLiedeExplodePart(
    anchorGroup,
    new THREE.Vector3(0, 24, anchorZ < BRIDGE_PYLON_Z ? -25 : 25),
    0.12
  );
}

/* Ground-level continuation behind the south abutment ---------------------- */

buildDeckSegment({
  zCenter: 500,
  length: 80,
  topY: ROAD_Y,
  width: 34,
  index: 87,
  register: false,
  laneCenters: LIEDE_LANE_CENTERS,
});
buildDeckSegment({
  zCenter: 590,
  length: 100,
  topY: ROAD_Y,
  width: 34,
  index: 88,
  register: false,
  laneCenters: LIEDE_LANE_CENTERS,
});

/* Liede Avenue (Tianhe trunk road) ---------------------------------------- */

const avenueStartZ = BRIDGE_RAMP_NORTH_END;
const avenueEndZ = ROAD_NORTH_END;
const avenueLength = avenueStartZ - avenueEndZ;
const avenueCenterZ = (avenueStartZ + avenueEndZ) * 0.5;
const avenueParts = makeColoredParts();

addColoredBox(avenueParts, ROAD_HALF_WIDTH * 2, 0.62, avenueLength, 0, ROAD_Y - 0.31, avenueCenterZ, 0x151a1c);
addColoredBox(avenueParts, 4.2, 0.55, avenueLength, 0, ROAD_Y + 0.1, avenueCenterZ, 0x44463f);
addColoredBox(avenueParts, 3.8, 0.28, avenueLength, 0, ROAD_Y + 0.42, avenueCenterZ, 0x303b2b);
for (const side of [-1, 1]) {
  addColoredBox(avenueParts, 4.8, 0.28, avenueLength, side * 19.45, ROAD_Y + 0.14, avenueCenterZ, 0x5a5d58);
  addColoredBox(avenueParts, 0.34, 0.42, avenueLength, side * 16.7, ROAD_Y + 0.21, avenueCenterZ, 0x8f8d82);
  addColoredBox(avenueParts, 0.22, 1.0, avenueLength, side * 21.7, ROAD_Y + 0.5, avenueCenterZ, 0x5a5f60);
  for (let z = avenueStartZ - 20; z > avenueEndZ + 30; z -= 84) {
    const trunkHeight = randomBetween(4.6, 7.2);
    addColoredBox(avenueParts, 0.38, trunkHeight, 0.38, side * 19.9, ROAD_Y + trunkHeight * 0.5, z, 0x493b2a);
    addColoredBox(avenueParts, 4.8, 3.1, 4.4, side * 19.9, ROAD_Y + trunkHeight + 1.4, z, 0x283d2b);
    addColoredBox(avenueParts, 3.5, 1.8, 3.4, side * 19.9, ROAD_Y + trunkHeight + 3.2, z, 0x31472f);
  }
}

// Street lamps along both sidewalks.
for (let z = avenueStartZ - 28; z > avenueEndZ + 20; z -= 46) {
  for (const side of [-1, 1]) {
    const lampX = side * 17.8;
    addColoredBox(avenueParts, 0.16, 9.4, 0.16, lampX, ROAD_Y + 4.7, z, 0x6b7171);
    addColoredBox(avenueParts, 1.45, 0.12, 0.16, lampX - side * 0.62, ROAD_Y + 9.42, z, 0x6b7171);
    liedeGlowPositions.push(
      LIEDE_BRIDGE_X + lampX - side * 1.12,
      ROAD_Y + 9.35,
      z
    );
    liedeLightSources.push({
      x: LIEDE_BRIDGE_X + lampX - side * 1.12,
      y: ROAD_Y + 9.35,
      z,
      h: 9.5,
    });
  }
}

// Median hedges and a few small trees.
for (let z = avenueStartZ - 55; z > avenueEndZ + 50; z -= 62) {
  addColoredBox(avenueParts, 2.2, 0.8, 28, 0, ROAD_Y + 0.72, z, 0x2d3a2b);
  if (z % 124 < 62) {
    addColoredBox(avenueParts, 0.3, 3.5, 0.3, 0, ROAD_Y + 2.1, z, 0x4a3a29);
    addColoredBox(avenueParts, 3.1, 2.3, 3.1, 0, ROAD_Y + 4.4, z, 0x263c2a);
  }
}

const avenueBody = finalizeColoredParts(avenueParts);
if (avenueBody) {
  avenueBody.receiveShadow = true;
  liedeRoadGroup.add(avenueBody);
}

// Dashed lane boundaries, two solid edge lines, and median edge lines.
const avenueDashGeometry = new THREE.BoxGeometry(0.15, 0.018, 6.1);
const avenueDashPositions = [];
for (const x of [-12.45, -8.95, -5.45, 5.45, 8.95, 12.45]) {
  for (let z = avenueStartZ - 18; z > avenueEndZ + 30; z -= 15.5) {
    avenueDashPositions.push(x, ROAD_Y + 0.02, z);
  }
}
const avenueDashMesh = new THREE.InstancedMesh(
  avenueDashGeometry,
  bridgeMarkingMaterial,
  avenueDashPositions.length / 3
);
const avenueDashDummy = new THREE.Object3D();
for (let i = 0; i < avenueDashPositions.length / 3; i += 1) {
  avenueDashDummy.position.set(
    avenueDashPositions[i * 3],
    avenueDashPositions[i * 3 + 1],
    avenueDashPositions[i * 3 + 2]
  );
  avenueDashDummy.updateMatrix();
  avenueDashMesh.setMatrixAt(i, avenueDashDummy.matrix);
}
avenueDashMesh.instanceMatrix.needsUpdate = true;
avenueDashMesh.frustumCulled = false;
liedeRoadGroup.add(avenueDashMesh);

const roadEdgeParts = [];
for (const side of [-1, 1]) {
  addMarkingBox(roadEdgeParts, 0.18, avenueLength - 4, side * 16.2, avenueCenterZ, ROAD_Y + 0.025);
  addMarkingBox(roadEdgeParts, 0.12, avenueLength - 4, side * 2.1, avenueCenterZ, ROAD_Y + 0.025);
}
const roadsideMarkings = finalizeMarkings(roadEdgeParts);
if (roadsideMarkings) liedeRoadGroup.add(roadsideMarkings);

/* Directional arrows on the avenue ---------------------------------------- */

function createLaneArrowGeometry(direction) {
  const shape = new THREE.Shape();
  shape.moveTo(-0.38, -2.2);
  shape.lineTo(0.38, -2.2);
  shape.lineTo(0.38, 0.25);
  shape.lineTo(1.15, 0.25);
  shape.lineTo(0, 2.55);
  shape.lineTo(-1.15, 0.25);
  shape.lineTo(-0.38, 0.25);
  shape.closePath();
  const geometry = new THREE.ShapeGeometry(shape).toNonIndexed();
  geometry.rotateX(-Math.PI / 2);
  if (direction > 0) geometry.rotateY(Math.PI);
  return geometry;
}

const laneArrowGeometries = [];
for (const z of [-1545, -2100, -2680]) {
  for (const x of AVENUE_LANE_CENTERS) {
    const north = createLaneArrowGeometry(-1);
    north.translate(x, ROAD_Y + 0.04, z);
    laneArrowGeometries.push(north);
    const south = createLaneArrowGeometry(1);
    south.translate(-x, ROAD_Y + 0.04, z);
    laneArrowGeometries.push(south);
  }
}
const laneArrowMesh = new THREE.Mesh(
  mergeGeometries(laneArrowGeometries, false),
  bridgeMarkingMaterial
);
laneArrowGeometries.forEach((geometry) => geometry.dispose());
laneArrowMesh.renderOrder = 2;
liedeRoadGroup.add(laneArrowMesh);

/* Green expressway signage ------------------------------------------------ */

function createRoadSignTexture(title, subtitle, arrow = "↑") {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 320;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#0d4a3b";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = "rgba(238, 242, 229, 0.9)";
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);
  ctx.fillStyle = "#f4f0e5";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "600 86px 'Helvetica Neue', 'Microsoft YaHei', sans-serif";
  ctx.fillText(title, 455, 125);
  ctx.font = "500 38px 'Helvetica Neue', 'Microsoft YaHei', sans-serif";
  ctx.fillStyle = "rgba(239, 239, 227, 0.78)";
  ctx.fillText(subtitle, 455, 220);
  ctx.font = "700 140px 'Helvetica Neue', sans-serif";
  ctx.fillStyle = "#f4f0e5";
  ctx.fillText(arrow, 900, 150);
  ctx.font = "500 28px 'Helvetica Neue', sans-serif";
  ctx.fillStyle = "rgba(239, 239, 227, 0.7)";
  ctx.fillText("LIEDE AVE", 900, 220);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return texture;
}

function createRoadSign(z, title, subtitle) {
  const group = new THREE.Group();
  const poleMaterial = new THREE.MeshStandardMaterial({
    color: 0x6e7473,
    metalness: 0.6,
    roughness: 0.42,
  });
  for (const side of [-1, 1]) {
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.26, 0.32, 10.2, 8),
      poleMaterial
    );
    pole.position.set(side * 16.7, ROAD_Y + 5.1, z);
    pole.castShadow = true;
    group.add(pole);
  }
  const beam = new THREE.Mesh(
    new THREE.BoxGeometry(34.4, 0.32, 0.32),
    poleMaterial
  );
  beam.position.set(0, ROAD_Y + 10.05, z);
  group.add(beam);

  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(24.6, 7.7),
    new THREE.MeshBasicMaterial({
      map: createRoadSignTexture(title, subtitle),
      side: THREE.DoubleSide,
    })
  );
  sign.position.set(0, ROAD_Y + 7.25, z + 0.18);
  group.add(sign);
  liedeRoadGroup.add(group);
  return group;
}

createRoadSign(-1610, "天河区 TIANHE", "猎德大道 · LIEDE AVENUE");
createRoadSign(-2440, "珠江新城 ZHUJIANG", "花城大道 · HUACHENG");

/* Lighting point clouds for the bridge, avenue and cables ------------------ */

const liedeLampPointsMaterial = new THREE.PointsMaterial({
  size: 2.8,
  sizeAttenuation: false,
  map: glowTexture,
  color: new THREE.Color(0xffd39a).multiplyScalar(1.25),
  transparent: true,
  opacity: 0.55,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  alphaTest: 0.01,
  fog: false,
});
liedeTrafficLightMaterials.push(liedeLampPointsMaterial);

const liedeLampGeometry = new THREE.BufferGeometry();
liedeLampGeometry.setAttribute(
  "position",
  new THREE.Float32BufferAttribute(liedeGlowPositions, 3)
);
const liedeLampPoints = new THREE.Points(liedeLampGeometry, liedeLampPointsMaterial);
liedeLampPoints.frustumCulled = false;
scene.add(liedeLampPoints);

const liedeCableGlowGeometry = new THREE.BufferGeometry();
liedeCableGlowGeometry.setAttribute(
  "position",
  new THREE.Float32BufferAttribute(liedeCableGlowPositions, 3)
);
const liedeCableGlowPoints = new THREE.Points(
  liedeCableGlowGeometry,
  bridgeCableGlowMaterial
);
liedeCableGlowPoints.frustumCulled = false;
scene.add(liedeCableGlowPoints);

/* Continuous low-glare edge line for the bridge and avenue at night. */
const bridgeRimLightMaterial = new THREE.LineBasicMaterial({
  color: new THREE.Color(0xffd19a).multiplyScalar(0.82),
  transparent: true,
  opacity: 0,
  depthWrite: false,
});
const bridgeRimLines = [];
for (const side of [-1, 1]) {
  const points = [];
  for (let z = ROAD_NORTH_END; z <= BRIDGE_RAMP_SOUTH_END; z += 16) {
    const x = LIEDE_BRIDGE_X + side * (z < BRIDGE_RAMP_NORTH_END ? 16.2 : 16.55);
    points.push(new THREE.Vector3(x, liedeSurfaceY(z) + 1.48, z));
  }
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  const line = new THREE.Line(geometry, bridgeRimLightMaterial);
  line.frustumCulled = false;
  scene.add(line);
  bridgeRimLines.push(line);
}

/* A faint warm uplight for the pylon silhouette at night. */
const pylonNightMaterial = new THREE.MeshBasicMaterial({
  color: new THREE.Color(0xffd9a2).multiplyScalar(0.8),
  transparent: true,
  opacity: 0,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});
liedeTrafficLightMaterials.push(pylonNightMaterial);

/* -------------------------------------------------------------------------- */
/* Vehicles                                                                   */
/* -------------------------------------------------------------------------- */

const CAR_MODELS = {
  tesla3: {
    brand: "TESLA",
    name: "Model 3",
    length: 4.72,
    width: 1.85,
    belt: 0.78,
    roof: 1.44,
    wheelbase: 2.87,
    track: 1.6,
    wheelRadius: 0.335,
    wheelWidth: 0.24,
    cabinRear: 0.92,
    cabinFront: 1.02,
    roofRearSlope: 0.35,
    roofFrontSlope: 0.52,
    colors: ["#e9eae7", "#1e2326", "#8e2e2a", "#315d86"],
    grille: "ev",
    lamps: "bar",
    weight: 11,
  },
  modelY: {
    brand: "TESLA",
    name: "Model Y",
    length: 4.75,
    width: 1.92,
    belt: 0.96,
    roof: 1.63,
    wheelbase: 2.89,
    track: 1.63,
    wheelRadius: 0.36,
    wheelWidth: 0.25,
    cabinRear: 0.56,
    cabinFront: 0.74,
    roofRearSlope: 0.24,
    roofFrontSlope: 0.4,
    colors: ["#eceeea", "#1b2023", "#355d85"],
    grille: "ev",
    lamps: "bar",
    roofRails: true,
    weight: 9,
  },
  bydHan: {
    brand: "BYD",
    name: "汉 EV",
    length: 4.98,
    width: 1.91,
    belt: 0.83,
    roof: 1.47,
    wheelbase: 2.92,
    track: 1.64,
    wheelRadius: 0.35,
    wheelWidth: 0.25,
    cabinRear: 0.86,
    cabinFront: 0.98,
    roofRearSlope: 0.36,
    roofFrontSlope: 0.55,
    colors: ["#1b2838", "#eceeea", "#15191c", "#8a2d31"],
    grille: "ev",
    lamps: "bar",
    weight: 8,
  },
  aionS: {
    brand: "GAC AION",
    name: "Aion S",
    length: 4.76,
    width: 1.88,
    belt: 0.82,
    roof: 1.5,
    wheelbase: 2.75,
    track: 1.6,
    wheelRadius: 0.34,
    wheelWidth: 0.23,
    cabinRear: 0.86,
    cabinFront: 0.94,
    roofRearSlope: 0.4,
    roofFrontSlope: 0.53,
    colors: ["#eef0ec", "#7ad2b2", "#24282a"],
    grille: "ev",
    lamps: "slim",
    weight: 12,
  },
  camry: {
    brand: "TOYOTA",
    name: "Camry",
    length: 4.88,
    width: 1.84,
    belt: 0.8,
    roof: 1.44,
    wheelbase: 2.82,
    track: 1.59,
    wheelRadius: 0.34,
    wheelWidth: 0.23,
    cabinRear: 0.78,
    cabinFront: 0.98,
    roofRearSlope: 0.4,
    roofFrontSlope: 0.59,
    colors: ["#eceeea", "#9ba0a0", "#1b2022"],
    grille: "toyota",
    lamps: "slim",
    weight: 12,
  },
  accord: {
    brand: "HONDA",
    name: "Accord",
    length: 4.98,
    width: 1.86,
    belt: 0.78,
    roof: 1.42,
    wheelbase: 2.83,
    track: 1.6,
    wheelRadius: 0.34,
    wheelWidth: 0.23,
    cabinRear: 0.8,
    cabinFront: 0.98,
    roofRearSlope: 0.38,
    roofFrontSlope: 0.62,
    colors: ["#eceeea", "#1a1f21", "#42525b"],
    grille: "honda",
    lamps: "slim",
    weight: 10,
  },
  bmw3: {
    brand: "BMW",
    name: "3 Series",
    length: 4.71,
    width: 1.83,
    belt: 0.79,
    roof: 1.43,
    wheelbase: 2.85,
    track: 1.58,
    wheelRadius: 0.34,
    wheelWidth: 0.24,
    cabinRear: 0.78,
    cabinFront: 0.93,
    roofRearSlope: 0.42,
    roofFrontSlope: 0.56,
    colors: ["#315f90", "#eceeea", "#181c1e"],
    grille: "kidney",
    lamps: "split",
    weight: 7,
  },
  mercedesC: {
    brand: "MERCEDES",
    name: "C-Class",
    length: 4.75,
    width: 1.82,
    belt: 0.8,
    roof: 1.43,
    wheelbase: 2.86,
    track: 1.58,
    wheelRadius: 0.34,
    wheelWidth: 0.24,
    cabinRear: 0.78,
    cabinFront: 0.93,
    roofRearSlope: 0.4,
    roofFrontSlope: 0.55,
    colors: ["#181c1e", "#c4c7c4", "#eceeea"],
    grille: "star",
    lamps: "slim",
    weight: 7,
  },
  audiA6: {
    brand: "AUDI",
    name: "A6L",
    length: 5.05,
    width: 1.89,
    belt: 0.83,
    roof: 1.46,
    wheelbase: 3.02,
    track: 1.63,
    wheelRadius: 0.35,
    wheelWidth: 0.25,
    cabinRear: 0.82,
    cabinFront: 1.0,
    roofRearSlope: 0.4,
    roofFrontSlope: 0.57,
    colors: ["#191d1f", "#434b4f", "#e9eae7"],
    grille: "audi",
    lamps: "slim",
    weight: 6,
  },
  porsche911: {
    brand: "PORSCHE",
    name: "911 Carrera",
    length: 4.52,
    width: 1.85,
    belt: 0.7,
    roof: 1.27,
    wheelbase: 2.45,
    track: 1.6,
    wheelRadius: 0.35,
    wheelWidth: 0.27,
    cabinRear: 0.8,
    cabinFront: 1.15,
    roofRearSlope: 0.44,
    roofFrontSlope: 0.72,
    colors: ["#c9cbc8", "#b5322d", "#d6b451", "#151a1c"],
    grille: "sport",
    lamps: "round",
    spoiler: true,
    weight: 3,
  },
  ferrari296: {
    brand: "FERRARI",
    name: "296 GTB",
    length: 4.57,
    width: 1.96,
    belt: 0.67,
    roof: 1.2,
    wheelbase: 2.6,
    track: 1.68,
    wheelRadius: 0.35,
    wheelWidth: 0.28,
    cabinRear: 0.85,
    cabinFront: 1.2,
    roofRearSlope: 0.4,
    roofFrontSlope: 0.76,
    colors: ["#b8241e", "#e0b342", "#181b1c"],
    grille: "sport",
    lamps: "slim",
    spoiler: true,
    weight: 1,
  },
  liL7: {
    brand: "LI AUTO",
    name: "L7",
    length: 5.05,
    width: 1.96,
    belt: 1.02,
    roof: 1.74,
    wheelbase: 3.0,
    track: 1.67,
    wheelRadius: 0.37,
    wheelWidth: 0.27,
    cabinRear: 0.52,
    cabinFront: 0.7,
    roofRearSlope: 0.22,
    roofFrontSlope: 0.37,
    colors: ["#151a1d", "#eceeea", "#4e6658"],
    grille: "ev",
    lamps: "bar",
    roofRails: true,
    weight: 6,
  },
  gl8: {
    brand: "BUICK",
    name: "GL8",
    length: 5.24,
    width: 1.88,
    belt: 1.03,
    roof: 1.8,
    wheelbase: 3.1,
    track: 1.62,
    wheelRadius: 0.36,
    wheelWidth: 0.25,
    cabinRear: 0.4,
    cabinFront: 0.66,
    roofRearSlope: 0.16,
    roofFrontSlope: 0.3,
    colors: ["#101416", "#b9bcb9", "#eceeea"],
    grille: "business",
    lamps: "slim",
    roofRails: true,
    weight: 5,
  },
};

const CAR_MODEL_POOL = Object.entries(CAR_MODELS).flatMap(([id, model]) =>
  Array.from({ length: model.weight }, () => id)
);

const carTemplateCache = new Map();

function addCarGeometry(parts, geometry, matrix = null) {
  const geo = geometry.index ? geometry.toNonIndexed() : geometry;
  if (matrix) geo.applyMatrix4(matrix);
  parts.push(geo);
}

function addCarBox(parts, width, height, depth, x, y, z, rotY = 0, rotZ = 0, rotX = 0) {
  const geo = new THREE.BoxGeometry(width, height, depth).toNonIndexed();
  if (rotX) geo.rotateX(rotX);
  if (rotZ) geo.rotateZ(rotZ);
  if (rotY) geo.rotateY(rotY);
  geo.translate(x, y, z);
  parts.push(geo);
}

function mergeCarParts(parts) {
  if (!parts.length) return null;
  const merged = mergeGeometries(parts, false);
  parts.forEach((part) => part.dispose());
  return merged;
}

function createCarExtrudedProfile(points, width, bevel = 0.035) {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i += 1) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    steps: 1,
    curveSegments: 8,
  });
  geo.translate(0, 0, -width / 2);
  return geo.toNonIndexed();
}

function coloredGeometry(geometry, hex) {
  const geo = geometry.index ? geometry.toNonIndexed() : geometry;
  const color = colorFromHex(hex);
  const colors = new Float32Array(geo.attributes.position.count * 3);
  for (let i = 0; i < colors.length; i += 3) {
    colors[i] = color.r;
    colors[i + 1] = color.g;
    colors[i + 2] = color.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geo;
}

function addColoredCarPrimitive(parts, geometry, hex, matrix = null) {
  if (matrix) geometry.applyMatrix4(matrix);
  parts.push(coloredGeometry(geometry, hex));
}

function createCarBadgeTexture(brand, name) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(237, 233, 221, 0.92)";
  ctx.font = "600 46px 'Helvetica Neue', 'Arial Narrow', sans-serif";
  ctx.fillText(brand, 256, 66);
  ctx.fillStyle = "rgba(230, 200, 147, 0.8)";
  ctx.font = "400 28px 'Helvetica Neue', 'Microsoft YaHei', sans-serif";
  ctx.fillText(name, 256, 116);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return texture;
}

function createPlateTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#e8e7dd";
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = "#2a3540";
  ctx.lineWidth = 8;
  ctx.strokeRect(5, 5, 502, 118);
  ctx.fillStyle = "#1a3048";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "600 58px 'Arial Narrow', 'Microsoft YaHei', sans-serif";
  ctx.fillText("粤A·8U8U8", 256, 66);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return texture;
}

const carPlateTexture = createPlateTexture();
const carPlateMaterial = new THREE.MeshBasicMaterial({
  map: carPlateTexture,
  transparent: true,
  side: THREE.DoubleSide,
});
const carBadgeMaterials = new Map();

function getCarBadgeMaterial(model) {
  if (!carBadgeMaterials.has(model.brand)) {
    carBadgeMaterials.set(
      model.brand,
      new THREE.MeshBasicMaterial({
        map: createCarBadgeTexture(model.brand, model.name),
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
  }
  return carBadgeMaterials.get(model.brand);
}

function createWheelGeometry(spec) {
  const parts = [];
  const r = spec.wheelRadius;
  const w = spec.wheelWidth;
  const tireTube = w * 0.52;
  const tireMajor = Math.max(0.05, r - tireTube);
  const tire = new THREE.TorusGeometry(tireMajor, tireTube, 8, 20);
  addColoredCarPrimitive(parts, tire, 0x080a0a);
  for (let i = 0; i < 18; i += 1) {
    const angle = (i / 18) * TAU;
    const tread = new THREE.BoxGeometry(w * 0.78, 0.033, 0.07);
    tread.rotateY(Math.PI / 2);
    tread.rotateZ(angle);
    tread.translate(Math.cos(angle) * (r - 0.018), Math.sin(angle) * (r - 0.018), 0);
    addColoredCarPrimitive(parts, tread, 0x121515);
  }
  const barrel = new THREE.CylinderGeometry(r * 0.63, r * 0.63, w * 0.66, 18);
  barrel.rotateX(Math.PI / 2);
  addColoredCarPrimitive(parts, barrel, 0x1d2021);
  const disc = new THREE.CylinderGeometry(r * 0.56, r * 0.56, 0.022, 20);
  disc.rotateX(Math.PI / 2);
  addColoredCarPrimitive(parts, disc, 0x555856);
  for (const side of [-1, 1]) {
    const z = side * (w * 0.56);
    const lip = new THREE.TorusGeometry(r * 0.67, 0.02, 5, 26);
    lip.translate(0, 0, z);
    addColoredCarPrimitive(parts, lip, 0x9aa29f);
    for (let i = 0; i < 10; i += 1) {
      const angle = (i / 10) * TAU;
      const spoke = new THREE.BoxGeometry(r * 0.54, 0.044, 0.028);
      spoke.translate(r * 0.315, 0, z);
      spoke.rotateZ(angle);
      addColoredCarPrimitive(parts, spoke, 0x9ba3a0);
    }
    const cap = new THREE.CylinderGeometry(0.045, 0.045, 0.035, 12);
    cap.rotateX(Math.PI / 2);
    cap.translate(0, 0, z + side * 0.018);
    addColoredCarPrimitive(parts, cap, 0xaeb4b0);
    const caliper = new THREE.BoxGeometry(0.06, 0.14, 0.03);
    caliper.translate(Math.cos(2.35) * r * 0.55, Math.sin(2.35) * r * 0.55, z + side * 0.012);
    addColoredCarPrimitive(parts, caliper, 0x8f2d24);
  }
  const merged = mergeGeometries(parts, false);
  parts.forEach((part) => part.dispose());
  return merged;
}

function buildCarTemplate(modelId) {
  const spec = CAR_MODELS[modelId];
  const L = spec.length;
  const W = spec.width;
  const belt = spec.belt;
  const roof = spec.roof;
  const paintParts = [];
  const glassParts = [];
  const trimParts = [];
  const headParts = [];
  const tailParts = [];
  const lowDarkParts = [];

  const rearBase = -L / 2 + spec.cabinRear;
  const frontBase = L / 2 - spec.cabinFront;
  const rearRoof = rearBase + spec.roofRearSlope;
  const frontRoof = frontBase - spec.roofFrontSlope;
  const sideDetailZ = W / 2 + 0.06;

  const bodyBottom = 0.23;
  const wheelArchHalf = spec.wheelRadius + 0.2;
  const wheelArchRise = Math.min(
    spec.wheelRadius * 2 + 0.04 - bodyBottom,
    belt - bodyBottom - 0.07
  );
  const frontAxle = spec.wheelbase / 2;
  const rearAxle = -spec.wheelbase / 2;
  const lowerProfile = [
    [-L / 2, 0.27],
    [-L / 2 + 0.035, belt * 0.72],
    [-L / 2 + 0.11, belt - 0.06],
    [rearBase - 0.3, belt - 0.045],
    [rearBase, belt + 0.005],
    [rearBase + 0.03, belt + 0.018],
    [frontBase - 0.03, belt + 0.018],
    [frontBase, belt - 0.02],
    [L / 2 - 0.9, belt - 0.055],
    [L / 2 - 0.27, belt - 0.16],
    [L / 2 - 0.04, 0.4],
    [L / 2 - 0.035, 0.25],
    [frontAxle + wheelArchHalf, bodyBottom],
  ];
  for (let i = 1; i <= 9; i += 1) {
    const angle = (i / 9) * Math.PI;
    lowerProfile.push([
      frontAxle + Math.cos(angle) * wheelArchHalf,
      bodyBottom + Math.sin(angle) * wheelArchRise,
    ]);
  }
  lowerProfile.push([rearAxle + wheelArchHalf, bodyBottom]);
  for (let i = 1; i <= 9; i += 1) {
    const angle = (i / 9) * Math.PI;
    lowerProfile.push([
      rearAxle + Math.cos(angle) * wheelArchHalf,
      bodyBottom + Math.sin(angle) * wheelArchRise,
    ]);
  }
  lowerProfile.push([-L / 2 + 0.06, bodyBottom]);
  const lowerGeo = createCarExtrudedProfile(lowerProfile, W - 0.07, 0.075);
  addCarGeometry(paintParts, lowerGeo.clone());

  const sideWindowBottom = belt + 0.045;
  const sideWindowTop = roof - 0.075;
  const coupe = spec.brand === "PORSCHE" || spec.brand === "FERRARI";

  // The glasshouse is a separate, narrower volume; it reads as real glazing
  // instead of a dark decal buried inside the body side.
  const cabinProfile = [
    [rearBase + 0.03, belt + 0.005],
    [rearBase + 0.15, belt + 0.12],
    [rearRoof - 0.02, roof - 0.07],
    [rearRoof + 0.07, roof],
    [(rearRoof + frontRoof) * 0.5, roof + 0.014],
    [frontRoof - 0.04, roof],
    [frontRoof + 0.07, roof - 0.06],
    [frontBase - 0.16, belt + 0.12],
    [frontBase - 0.02, belt + 0.005],
  ];
  glassParts.push(createCarExtrudedProfile(cabinProfile, W - 0.22, 0.04));

  const roofLength = Math.max(0.55, frontRoof - rearRoof + 0.14);
  addCarBox(paintParts, roofLength, 0.035, W - 0.26, (rearRoof + frontRoof) * 0.5, roof + 0.026, 0);
  addCarBox(trimParts, roofLength * 0.52, 0.014, W * 0.42, (rearRoof + frontRoof) * 0.5, roof + 0.047, 0);

  const addRoofPillar = (x1, y1, x2, y2) => {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const length = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx);
    for (const side of [-1, 1]) {
      addCarBox(
        paintParts,
        length,
        0.058,
        0.05,
        (x1 + x2) * 0.5,
        (y1 + y2) * 0.5,
        side * (W / 2 - 0.028),
        0,
        angle
      );
    }
  };
  addRoofPillar(frontBase - 0.04, belt + 0.02, frontRoof - 0.02, roof - 0.02);
  addRoofPillar(rearBase + 0.04, belt + 0.02, rearRoof + 0.02, roof - 0.02);
  if (!coupe) {
    for (const side of [-1, 1]) {
      addCarBox(
        trimParts,
        0.042,
        sideWindowTop - sideWindowBottom,
        0.05,
        0.035,
        (sideWindowTop + sideWindowBottom) * 0.5,
        side * (W / 2 - 0.03)
      );
    }
  }

  // Thin chrome window sills.
  for (const side of [-1, 1]) {
    addCarBox(trimParts, frontBase - rearBase - 0.14, 0.022, 0.035, (frontBase + rearBase) * 0.5, belt + 0.038, side * (sideDetailZ + 0.004));
    addCarBox(trimParts, L - 1.8, 0.024, 0.03, -0.08, belt - 0.14, side * (sideDetailZ + 0.003));
  }

  // Wheel-arch lips.
  for (const axle of [-spec.wheelbase / 2, spec.wheelbase / 2]) {
    for (const side of [-1, 1]) {
      const arch = new THREE.TorusGeometry(spec.wheelRadius + 0.065, 0.035, 4, 16, Math.PI);
      arch.translate(axle, spec.wheelRadius, side * (W / 2 + 0.008));
      addCarGeometry(trimParts, arch);
    }
  }

  // Bumpers / aprons / side skirts.
  addCarBox(paintParts, 0.18, 0.27, W * 0.94, L / 2 - 0.03, 0.42, 0);
  addCarBox(paintParts, 0.17, 0.25, W * 0.93, -L / 2 + 0.02, 0.42, 0);
  addCarBox(trimParts, 0.1, 0.12, W * 0.62, L / 2 - 0.02, 0.25, 0);
  addCarBox(trimParts, 0.12, 0.12, W * 0.62, -L / 2 + 0.01, 0.23, 0);
  addCarBox(trimParts, 0.09, 0.09, W * 0.68, -L / 2 + 0.015, 0.15, 0);
  for (const side of [-1, 1]) {
    const exhaust = new THREE.CylinderGeometry(0.045, 0.052, 0.18, 10);
    exhaust.rotateZ(Math.PI / 2);
    exhaust.translate(-L / 2 + 0.03, 0.205, side * W * 0.24);
    addCarGeometry(trimParts, exhaust);
  }
  if (coupe || spec.grille === "sport") {
    addCarBox(paintParts, 0.22, 0.035, W * 0.78, -L / 2 + 0.2, belt + 0.055, 0);
  } else {
    addCarBox(paintParts, 0.13, 0.028, W * 0.68, -L / 2 + 0.18, belt - 0.015, 0);
  }
  addCarBox(trimParts, 0.055, 0.085, 0.16, rearRoof + 0.19, roof + 0.06, 0);
  for (const side of [-1, 1]) {
    addCarBox(trimParts, roofLength, 0.017, 0.02, (rearRoof + frontRoof) * 0.5, roof + 0.009, side * (W / 2 - 0.13));
  }
  // Door handles and subtle door seams.
  for (const side of [-1, 1]) {
    addCarBox(trimParts, spec.wheelbase * 0.52, 0.07, 0.045, 0, 0.245, side * sideDetailZ);
    addCarBox(trimParts, 0.07, 0.11, 0.05, 0.32, belt - 0.03, side * (sideDetailZ + 0.004));
    addCarBox(trimParts, 0.07, 0.11, 0.05, -0.56, belt - 0.03, side * (sideDetailZ + 0.004));
    addCarBox(trimParts, 0.016, belt - 0.2, 0.025, 0.42, (belt + 0.27) * 0.5, side * (sideDetailZ + 0.002));
    addCarBox(trimParts, 0.016, belt - 0.22, 0.025, -0.38, (belt + 0.25) * 0.5, side * (sideDetailZ + 0.002));
    addCarBox(paintParts, 0.23, 0.1, 0.19, frontBase - 0.32, belt + 0.15, side * (W / 2 + 0.14));
    addCarBox(trimParts, 0.08, 0.04, 0.12, frontBase - 0.25, belt + 0.1, side * (W / 2 + 0.1));
  }

  // Grille and brand details.
  const grilleY = Math.min(belt - 0.2, 0.58);
  if (spec.grille === "kidney") {
    for (const z of [-0.24, 0.24]) {
      addCarBox(trimParts, 0.065, 0.27, 0.3, L / 2 - 0.02, grilleY, z);
      addCarBox(trimParts, 0.075, 0.3, 0.35, L / 2 - 0.035, grilleY, z);
    }
    addCarBox(trimParts, 0.06, 0.06, 0.07, L / 2 - 0.02, grilleY + 0.16, 0);
  } else if (spec.grille === "audi") {
    addCarBox(trimParts, 0.065, 0.32, W * 0.47, L / 2 - 0.02, grilleY, 0);
    addCarBox(trimParts, 0.07, 0.34, W * 0.5, L / 2 - 0.038, grilleY, 0);
  } else if (spec.grille === "toyota") {
    addCarBox(trimParts, 0.065, 0.25, W * 0.46, L / 2 - 0.02, grilleY, 0);
    addCarBox(trimParts, 0.072, 0.035, W * 0.45, L / 2 - 0.03, grilleY + 0.12, 0);
    addCarBox(trimParts, 0.072, 0.035, W * 0.45, L / 2 - 0.03, grilleY - 0.08, 0);
  } else if (spec.grille === "honda") {
    addCarBox(trimParts, 0.06, 0.25, W * 0.44, L / 2 - 0.02, grilleY - 0.02, 0);
    addCarBox(trimParts, 0.07, 0.04, W * 0.46, L / 2 - 0.03, grilleY + 0.12, 0);
  } else if (spec.grille === "star") {
    addCarBox(trimParts, 0.06, 0.26, W * 0.4, L / 2 - 0.02, grilleY, 0);
    addCarBox(paintParts, 0.065, 0.035, W * 0.44, L / 2 - 0.03, grilleY + 0.12, 0);
    const star = new THREE.CylinderGeometry(0.07, 0.07, 0.02, 5);
    star.rotateZ(Math.PI / 2);
    star.translate(L / 2 + 0.02, grilleY, 0);
    addCarGeometry(trimParts, star);
  } else if (spec.grille === "business") {
    addCarBox(trimParts, 0.06, 0.28, W * 0.45, L / 2 - 0.02, grilleY, 0);
    for (let i = 0; i < 4; i += 1) {
      addCarBox(trimParts, 0.075, 0.025, W * 0.4, L / 2 - 0.035, grilleY - 0.08 + i * 0.055, 0);
    }
  } else if (spec.grille === "sport") {
    addCarBox(trimParts, 0.06, 0.2, W * 0.55, L / 2 - 0.02, 0.32, 0);
    addCarBox(trimParts, 0.07, 0.04, W * 0.62, L / 2 - 0.035, 0.5, 0);
    addCarBox(trimParts, 0.08, 0.065, W * 0.82, L / 2 - 0.03, 0.23, 0);
  } else {
    addCarBox(trimParts, 0.055, 0.15, W * 0.5, L / 2 - 0.025, 0.34, 0);
    addCarBox(paintParts, 0.065, 0.04, W * 0.48, L / 2 - 0.035, 0.46, 0);
  }

  // Headlamps.
  const headX = L / 2 - 0.005;
  if (spec.lamps === "round") {
    for (const z of [-W * 0.31, W * 0.31]) {
      const lens = new THREE.CylinderGeometry(0.115, 0.115, 0.045, 14);
      lens.rotateZ(Math.PI / 2);
      lens.translate(headX, belt - 0.08, z);
      addCarGeometry(headParts, lens);
    }
  } else if (spec.lamps === "split") {
    for (const z of [-W * 0.32, W * 0.32]) {
      addCarBox(headParts, 0.06, 0.085, 0.33, headX, belt - 0.07, z);
      addCarBox(headParts, 0.06, 0.055, 0.2, headX, belt - 0.18, z);
    }
  } else if (spec.lamps === "bar") {
    addCarBox(headParts, 0.055, 0.06, W * 0.58, headX, belt - 0.075, 0);
    for (const z of [-W * 0.35, W * 0.35]) {
      addCarBox(headParts, 0.06, 0.1, 0.34, headX, belt - 0.08, z);
    }
  } else {
    for (const z of [-W * 0.33, W * 0.33]) {
      addCarBox(headParts, 0.06, 0.1, 0.42, headX, belt - 0.075, z);
    }
  }

  // Taillamps.
  const tailX = -L / 2 + 0.006;
  if (spec.lamps === "round") {
    for (const z of [-W * 0.3, W * 0.3]) {
      const lens = new THREE.CylinderGeometry(0.085, 0.085, 0.04, 14);
      lens.rotateZ(Math.PI / 2);
      lens.translate(tailX, belt - 0.08, z);
      addCarGeometry(tailParts, lens);
    }
  } else if (spec.lamps === "bar") {
    addCarBox(tailParts, 0.05, 0.055, W * 0.62, tailX, belt - 0.08, 0);
    for (const z of [-W * 0.34, W * 0.34]) {
      addCarBox(tailParts, 0.055, 0.09, 0.34, tailX, belt - 0.08, z);
    }
  } else {
    for (const z of [-W * 0.33, W * 0.33]) {
      addCarBox(tailParts, 0.055, 0.09, 0.38, tailX, belt - 0.075, z);
    }
    if (spec.brand === "PORSCHE" || spec.brand === "FERRARI") {
      addCarBox(tailParts, 0.05, 0.035, W * 0.55, tailX, belt - 0.02, 0);
    }
  }

  // Exhaust tips for combustion cars.
  if (spec.brand !== "TESLA" && spec.brand !== "BYD" && spec.brand !== "LI AUTO") {
    for (const z of [-W * 0.23, W * 0.23]) {
      const tip = new THREE.CylinderGeometry(0.047, 0.055, 0.18, 8);
      tip.rotateZ(Math.PI / 2);
      tip.translate(-L / 2 - 0.03, 0.24, z);
      addCarGeometry(trimParts, tip);
    }
  }

  // Roof features.
  if (spec.spoiler) {
    addCarBox(paintParts, 0.28, 0.045, W * 0.78, -L / 2 + 0.42, belt + 0.18, 0);
    addCarBox(trimParts, 0.035, 0.14, 0.045, -L / 2 + 0.45, belt + 0.1, -W * 0.28);
    addCarBox(trimParts, 0.035, 0.14, 0.045, -L / 2 + 0.45, belt + 0.1, W * 0.28);
  }
  if (spec.roofRails) {
    for (const side of [-1, 1]) {
      addCarBox(paintParts, (frontRoof - rearRoof) * 0.86, 0.035, 0.04, (rearRoof + frontRoof) * 0.5, roof + 0.07, side * W * 0.33);
    }
  }

  // Plates and brand badge.
  const plateParts = [];
  const plateFront = new THREE.PlaneGeometry(0.62, 0.16);
  plateFront.rotateY(Math.PI / 2);
  plateFront.translate(L / 2 + 0.012, 0.46, 0);
  addCarGeometry(plateParts, plateFront);
  const plateRear = new THREE.PlaneGeometry(0.62, 0.16);
  plateRear.rotateY(-Math.PI / 2);
  plateRear.translate(-L / 2 - 0.012, 0.46, 0);
  addCarGeometry(plateParts, plateRear);

  const badgeParts = [];
  const badgeRear = new THREE.PlaneGeometry(0.52, 0.16);
  badgeRear.rotateY(-Math.PI / 2);
  badgeRear.translate(-L / 2 - 0.024, belt - 0.02, 0);
  addCarGeometry(badgeParts, badgeRear);
  const badgeFront = new THREE.PlaneGeometry(0.28, 0.085);
  badgeFront.rotateY(Math.PI / 2);
  badgeFront.translate(L / 2 + 0.026, belt - 0.22, 0);
  addCarGeometry(badgeParts, badgeFront);

  // Low-detail silhouette (seen from the city overview).
  const lowPaintParts = [lowerGeo.clone()];
  const lowPaintGeo = mergeCarParts(lowPaintParts);
  for (const side of [-1, 1]) {
    addCarBox(
      lowDarkParts,
      Math.max(0.2, frontBase - rearBase - 0.16),
      Math.max(0.16, roof - belt - 0.18),
      0.035,
      (rearBase + frontBase) * 0.5,
      (belt + roof) * 0.5,
      side * (W / 2 + 0.055)
    );
  }
  for (const axle of [-spec.wheelbase / 2, spec.wheelbase / 2]) {
    for (const side of [-1, 1]) {
      const wheel = new THREE.CylinderGeometry(spec.wheelRadius, spec.wheelRadius, spec.wheelWidth, 10);
      wheel.rotateX(Math.PI / 2);
      wheel.translate(axle, spec.wheelRadius, side * spec.track / 2);
      addCarGeometry(lowDarkParts, wheel);
    }
  }
  const lowDarkGeo = mergeCarParts(lowDarkParts);

  const paintGeo = mergeCarParts(paintParts);
  const glassGeo = mergeCarParts(glassParts);
  const trimGeo = mergeCarParts(trimParts);
  const headGeo = mergeCarParts(headParts);
  const tailGeo = mergeCarParts(tailParts);
  const plateGeo = mergeCarParts(plateParts);
  const badgeGeo = mergeCarParts(badgeParts);
  const wheelGeo = createWheelGeometry(spec);

  return {
    spec,
    paintGeo,
    glassGeo,
    trimGeo,
    headGeo,
    tailGeo,
    plateGeo,
    badgeGeo,
    wheelGeo,
    lowPaintGeo,
    lowDarkGeo,
    badgeMaterial: getCarBadgeMaterial(spec),
  };
}

function getCarTemplate(modelId) {
  if (!carTemplateCache.has(modelId)) {
    carTemplateCache.set(modelId, buildCarTemplate(modelId));
  }
  return carTemplateCache.get(modelId);
}

const carGlassMaterial = new THREE.MeshStandardMaterial({
  color: 0x061015,
  metalness: 0.02,
  roughness: 0.52,
  envMapIntensity: 0.2,
  side: THREE.DoubleSide,
});

const carTrimMaterial = new THREE.MeshStandardMaterial({
  color: 0x111517,
  metalness: 0.56,
  roughness: 0.45,
});

const carWheelMaterial = new THREE.MeshStandardMaterial({
  vertexColors: true,
  metalness: 0.58,
  roughness: 0.36,
});

const carLowDarkMaterial = new THREE.MeshStandardMaterial({
  color: 0x080c0e,
  metalness: 0.3,
  roughness: 0.52,
});

const carHeadlightMaterial = new THREE.MeshBasicMaterial({
  color: 0x34393a,
});

const carTaillightMaterial = new THREE.MeshBasicMaterial({
  color: 0x2a0b08,
});

const carBeamMaterial = new THREE.MeshBasicMaterial({
  map: glowTexture,
  color: new THREE.Color(0xffe8c2).multiplyScalar(1.1),
  transparent: true,
  opacity: 0,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: -1,
});

const taxiSignMaterial = new THREE.MeshBasicMaterial({
  color: new THREE.Color(0xffe0a0).multiplyScalar(1.3),
});
const taxiSignGeometry = new THREE.BoxGeometry(0.62, 0.17, 0.27);
const carBeamGeometry = new THREE.PlaneGeometry(9.5, 3.0);
carBeamGeometry.rotateX(-Math.PI / 2);

const carLightMaterials = [
  carHeadlightMaterial,
  carTaillightMaterial,
  carBeamMaterial,
];

function pickCarColor(spec, rng = random) {
  return spec.colors[Math.floor(rng() * spec.colors.length)];
}

function createCarInstance(modelId, options = {}) {
  const template = getCarTemplate(modelId);
  const spec = template.spec;
  const color = options.color || pickCarColor(spec);
  const paintMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    metalness: 0.44,
    roughness: 0.34,
    envMapIntensity: 0.85,
  });

  const root = new THREE.Group();
  root.name = options.name || `${spec.brand} ${spec.name}`;
  root.rotation.order = "YXZ";
  const tilt = new THREE.Group();
  root.add(tilt);

  const lowPaint = new THREE.Mesh(template.lowPaintGeo, paintMaterial);
  lowPaint.castShadow = false;
  lowPaint.receiveShadow = false;
  const lowDark = new THREE.Mesh(template.lowDarkGeo, carLowDarkMaterial);
  lowDark.castShadow = false;
  lowDark.receiveShadow = false;
  tilt.add(lowPaint, lowDark);

  const detail = new THREE.Group();
  tilt.add(detail);

  const paint = new THREE.Mesh(template.paintGeo, paintMaterial);
  paint.castShadow = false;
  paint.receiveShadow = false;
  const glass = new THREE.Mesh(template.glassGeo, carGlassMaterial);
  glass.renderOrder = 2;
  const trim = new THREE.Mesh(template.trimGeo, carTrimMaterial);
  const head = new THREE.Mesh(template.headGeo, carHeadlightMaterial);
  const tail = new THREE.Mesh(template.tailGeo, carTaillightMaterial);
  const plate = new THREE.Mesh(template.plateGeo, carPlateMaterial);
  plate.renderOrder = 3;
  const badge = new THREE.Mesh(template.badgeGeo, template.badgeMaterial);
  badge.renderOrder = 3;
  detail.add(paint, glass, trim, head, tail, plate, badge);

  if (options.taxi || spec.taxi) {
    const sign = new THREE.Mesh(taxiSignGeometry, taxiSignMaterial);
    sign.position.set(-0.08, spec.roof + 0.13, 0);
    detail.add(sign);
  }

  const beam = new THREE.Mesh(carBeamGeometry, carBeamMaterial);
  beam.position.set(spec.length * 0.5 + 4.2, 0.035, 0);
  beam.renderOrder = 1;
  detail.add(beam);

  const wheels = [];
  for (const axleX of [-spec.wheelbase / 2, spec.wheelbase / 2]) {
    for (const side of [-1, 1]) {
      const wheelGroup = new THREE.Group();
      wheelGroup.position.set(axleX, spec.wheelRadius, side * (spec.track / 2 + 0.005));
      const spin = new THREE.Group();
      const wheelMesh = new THREE.Mesh(template.wheelGeo, carWheelMaterial);
      spin.add(wheelMesh);
      wheelGroup.add(spin);
      detail.add(wheelGroup);
      wheels.push(spin);
    }
  }

  lowPaint.visible = true;
  lowDark.visible = true;
  detail.visible = false;
  root.userData.kind = "vehicle";

  const car = {
    modelId,
    spec,
    brand: spec.brand,
    name: spec.name,
    color,
    root,
    tilt,
    detail,
    lowPaint,
    lowDark,
    paint,
    beam,
    wheels,
    active: false,
    distance: 0,
    lane: null,
    racing: false,
    wheelAngle: 0,
    get position() {
      return root.position;
    },
  };
  root.traverse((child) => {
    if (child.isMesh) child.userData.vehicle = car;
  });
  return car;
}

function setCarDetailVisible(car, detailed) {
  if (car.racing) detailed = true;
  car.detail.visible = detailed;
  car.lowPaint.visible = !detailed;
  car.lowDark.visible = !detailed;
}

function angleLerp(from, to, t) {
  let delta = ((to - from + Math.PI) % TAU) - Math.PI;
  if (delta < -Math.PI) delta += TAU;
  return from + delta * t;
}

/* -------------------------------------------------------------------------- */
/* Lane network, traffic schedule and night run                              */
/* -------------------------------------------------------------------------- */

setProgress(82, "安排猎德大道车流");

const trafficGroup = new THREE.Group();
trafficGroup.name = "Traffic";
scene.add(trafficGroup);

/* A small pool of real lights makes the night bridge and avenue readable. */
const trafficNightFill = new THREE.DirectionalLight(0xa9c8e0, 0);
trafficNightFill.position.set(300, 700, 500);
trafficNightFill.target.position.set(700, 0, -1800);
scene.add(trafficNightFill, trafficNightFill.target);

const trafficStreetLights = [];
for (const [x, y, z, base] of [
  [LIEDE_BRIDGE_X - 1, 25, -420, 130],
  [LIEDE_BRIDGE_X + 1, 25, -930, 140],
  [LIEDE_BRIDGE_X - 1, 11, -1830, 170],
  [LIEDE_BRIDGE_X + 1, 11, -2560, 160],
]) {
  const light = new THREE.PointLight(0xffd9a2, 0, 165, 1.7);
  light.position.set(x, y, z);
  light.userData.nightBase = base;
  scene.add(light);
  trafficStreetLights.push(light);
}

const trafficLanes = [];
const trafficVehicles = [];

const TRAFFIC_BRIDGE_CAPACITY = 18;
const TRAFFIC_ROAD_CAPACITY = 8;
const TRAFFIC_BRIDGE_START_Z = 620;
const TRAFFIC_BRIDGE_END_Z = -2600;
const TRAFFIC_ROAD_ONLY_START_Z = -1580;
const TRAFFIC_ROAD_ONLY_END_Z = -3180;

const TRAFFIC_PROFILE_KEYS = [
  { hour: 0, density: 0.26, north: 0.82, south: 0.82, speed: 18.5 },
  { hour: 5.2, density: 0.3, north: 0.85, south: 0.8, speed: 17.5 },
  { hour: 6.6, density: 0.56, north: 1.12, south: 0.78, speed: 13.2 },
  { hour: 7.6, density: 0.96, north: 1.34, south: 0.64, speed: 8.1 },
  { hour: 9.4, density: 0.9, north: 1.18, south: 0.8, speed: 9.4 },
  { hour: 11.8, density: 0.55, north: 0.95, south: 0.95, speed: 14.0 },
  { hour: 15.8, density: 0.73, north: 0.88, south: 1.0, speed: 12.3 },
  { hour: 17.2, density: 0.97, north: 0.64, south: 1.34, speed: 8.0 },
  { hour: 19.4, density: 0.78, north: 0.8, south: 1.08, speed: 10.8 },
  { hour: 21.6, density: 0.55, north: 0.85, south: 0.9, speed: 14.6 },
  { hour: 22.8, density: 0.38, north: 0.86, south: 0.86, speed: 17.2 },
  { hour: 23.9, density: 0.3, north: 0.82, south: 0.82, speed: 18.6 },
  { hour: 24, density: 0.26, north: 0.82, south: 0.82, speed: 18.5 },
];

function getTrafficProfile(hour) {
  const h = ((hour % 24) + 24) % 24;
  let from = TRAFFIC_PROFILE_KEYS[0];
  let to = TRAFFIC_PROFILE_KEYS[TRAFFIC_PROFILE_KEYS.length - 1];
  for (let i = 0; i < TRAFFIC_PROFILE_KEYS.length - 1; i += 1) {
    if (h >= TRAFFIC_PROFILE_KEYS[i].hour && h <= TRAFFIC_PROFILE_KEYS[i + 1].hour) {
      from = TRAFFIC_PROFILE_KEYS[i];
      to = TRAFFIC_PROFILE_KEYS[i + 1];
      break;
    }
  }
  const t = clamp((h - from.hour) / Math.max(0.001, to.hour - from.hour), 0, 1);
  return {
    density: lerp(from.density, to.density, t),
    north: lerp(from.north, to.north, t),
    south: lerp(from.south, to.south, t),
    speed: lerp(from.speed, to.speed, t),
  };
}

function getNightFactor(hour) {
  const h = ((hour % 24) + 24) % 24;
  if (h >= 18.95 || h < 5.7) return 1;
  if (h < 6.7) return clamp((6.7 - h) / 1.0, 0, 1);
  if (h > 17.9) return clamp((h - 17.9) / 1.05, 0, 1);
  return 0;
}

function isLateNight(hour) {
  const h = ((hour % 24) + 24) % 24;
  return h >= 22.5 || h < 1.5;
}

function laneOffsetAt(direction, laneIndex, z, roadOnly) {
  const side = direction === "north" ? 1 : -1;
  if (roadOnly) return side * AVENUE_LANE_CENTERS[3];
  const bridgeOffset = side * LIEDE_LANE_CENTERS[laneIndex];
  const roadOffset = side * AVENUE_LANE_CENTERS[laneIndex];
  if (z >= RIVER_FAR_Z) return bridgeOffset;
  if (z >= BRIDGE_RAMP_NORTH_END) {
    const t = clamp((RIVER_FAR_Z - z) / (RIVER_FAR_Z - BRIDGE_RAMP_NORTH_END), 0, 1);
    return lerp(bridgeOffset, roadOffset, t * t * (3 - 2 * t));
  }
  return roadOffset;
}

function makeTrafficLanePoints(direction, laneIndex, roadOnly) {
  const roadSamples = [
    -1580, -1700, -1830, -1970, -2130, -2310, -2510, -2720, -2920, -3100, -3180,
  ];
  const bridgeSamples = [
    620, 540, 450, 360, 270, 180, 90, 0, -90, -180, -220, -280, -360, -450, -540,
    -630, -720, -810, -900, -990, -1080, -1120, -1190, -1260, -1330, -1400, -1450,
    -1520, -1620, -1750, -1900, -2050, -2200, -2350, -2500, -2600,
  ];
  let zValues = roadOnly ? roadSamples : bridgeSamples;
  if (direction === "south") zValues = zValues.slice().reverse();
  const points = [];
  for (const z of zValues) {
    const x = LIEDE_BRIDGE_X + laneOffsetAt(direction, laneIndex, z, roadOnly);
    const y = liedeSurfaceY(z) + 0.04;
    points.push(new THREE.Vector3(x, y, z));
  }
  const curve = new THREE.CatmullRomCurve3(points, false, "catmullrom", 0.02);
  curve.arcLengthDivisions = Math.max(200, points.length * 12);
  const length = curve.getLength();
  return { curve, length };
}

function chooseTrafficModel(direction, laneIndex, roadOnly, slot) {
  const night = getNightFactor(state.timeOfDay) > 0.5;
  if (night && !roadOnly && slot % 13 === 5 && random() < 0.36) {
    return random() < 0.55 ? "porsche911" : "ferrari296";
  }
  if (roadOnly) {
    const pool = ["camry", "accord", "modelY", "liL7", "gl8", "aionS", "bydHan", "tesla3"];
    return pool[Math.floor(random() * pool.length)];
  }
  return CAR_MODEL_POOL[Math.floor(random() * CAR_MODEL_POOL.length)];
}

function chooseTaxiColor(spec, taxi) {
  if (taxi) return random() < 0.72 ? "#eceee9" : "#79cfad";
  return pickCarColor(spec);
}

function createTrafficLane(direction, laneIndex, roadOnly = false) {
  const { curve, length } = makeTrafficLanePoints(direction, laneIndex, roadOnly);
  const capacity = roadOnly ? TRAFFIC_ROAD_CAPACITY : TRAFFIC_BRIDGE_CAPACITY;
  const lane = {
    direction,
    laneIndex,
    roadOnly,
    curve,
    length,
    capacity,
    vehicles: [],
    activeCount: 0,
    activeSlots: new Set(),
    speed: 12,
    targetSpeed: 12,
    phase: random() * length,
    raceSuppressed: false,
    isBridgeLane: !roadOnly && direction === "north",
  };
  for (let slot = 0; slot < capacity; slot += 1) {
    const modelId = chooseTrafficModel(direction, laneIndex, roadOnly, slot);
    const spec = CAR_MODELS[modelId];
    const taxi = modelId === "aionS" && random() < 0.46;
    const color = chooseTaxiColor(spec, taxi);
    const car = createCarInstance(modelId, {
      color,
      taxi,
      name: `${spec.brand} ${spec.name}`,
    });
    car.lane = lane;
    car.slot = slot;
    car.distance = ((slot + 0.5) / capacity) * length + lane.phase;
    car.distance %= length;
    car.root.visible = false;
    car.root.rotation.y = direction === "north" ? Math.PI / 2 : -Math.PI / 2;
    trafficGroup.add(car.root);
    lane.vehicles.push(car);
    trafficVehicles.push(car);
  }
  trafficLanes.push(lane);
  return lane;
}

for (const direction of ["north", "south"]) {
  for (let laneIndex = 0; laneIndex < 3; laneIndex += 1) {
    createTrafficLane(direction, laneIndex, false);
  }
  createTrafficLane(direction, 3, true);
}

/* Headlight / taillight points for the whole traffic stream. */
const carLightCapacity = (trafficVehicles.length + 8) * 2;
const carLightPositions = new Float32Array(carLightCapacity * 3);
const carLightColors = new Float32Array(carLightCapacity * 3);
for (let i = 0; i < carLightCapacity; i += 1) {
  const isTail = i % 2 === 1;
  carLightColors[i * 3] = isTail ? 1.0 : 1.0;
  carLightColors[i * 3 + 1] = isTail ? 0.06 : 0.88;
  carLightColors[i * 3 + 2] = isTail ? 0.03 : 0.67;
}
const carLightGeometry = new THREE.BufferGeometry();
carLightGeometry.setAttribute("position", new THREE.BufferAttribute(carLightPositions, 3));
carLightGeometry.setAttribute("color", new THREE.BufferAttribute(carLightColors, 3));
carLightGeometry.setDrawRange(0, 0);
const carLightPointsMaterial = new THREE.PointsMaterial({
  size: 3.1,
  sizeAttenuation: false,
  map: glowTexture,
  transparent: true,
  opacity: 0,
  vertexColors: true,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  alphaTest: 0.01,
  fog: false,
});
const carLightPoints = new THREE.Points(carLightGeometry, carLightPointsMaterial);
carLightPoints.frustumCulled = false;
scene.add(carLightPoints);

/* The late-night two-car run ------------------------------------------------ */

const nightRace = {
  active: false,
  elapsed: 0,
  distance: 0,
  speed: 0,
  nextAt: Infinity,
  endDistance: 0,
  cars: [],
  late: false,
  toastTime: 0,
};

const raceCars = [
  createCarInstance("porsche911", { color: "#d8d9d4", name: "PORSCHE 911 · NIGHT RUN" }),
  createCarInstance("ferrari296", { color: "#b8241e", name: "FERRARI 296 · NIGHT RUN" }),
];
nightRace.endDistance = 860;
for (const raceCar of raceCars) {
  raceCar.racing = true;
  setCarDetailVisible(raceCar, true);
  raceCar.root.visible = false;
  raceCar.root.rotation.y = Math.PI / 2;
  trafficGroup.add(raceCar.root);
}

function setRaceToast(visible) {
  const toast = document.getElementById("raceToast");
  if (!toast) return;
  if (visible && state.followedVehicle) return;
  toast.classList.toggle("is-visible", visible);
}

function suppressRaceLanes(suppressed) {
  for (const lane of trafficLanes) {
    if (lane.isBridgeLane && lane.laneIndex < 2) {
      lane.raceSuppressed = suppressed;
    }
  }
}

function startNightRace() {
  if (nightRace.active || trafficPaused || !nightRace.late) return;
  nightRace.active = true;
  nightRace.elapsed = 0;
  nightRace.distance = 0;
  nightRace.speed = 6;
  nightRace.toastTime = 0;
  suppressRaceLanes(true);
  for (const raceCar of raceCars) {
    raceCar.root.visible = true;
    raceCar.detail.visible = true;
    raceCar.lowPaint.visible = false;
    raceCar.lowDark.visible = false;
  }
  setRaceToast(true);
}

function stopNightRace(options = {}) {
  nightRace.active = false;
  suppressRaceLanes(false);
  for (const raceCar of raceCars) {
    raceCar.root.visible = false;
  }
  if (!options.keepToast) setRaceToast(false);
  if (options.scheduleNext) {
    nightRace.nextAt = state.elapsed + 46;
  }
}

function updateNightRace(dt) {
  if (nightRace.active) {
    nightRace.elapsed += dt;
    nightRace.speed = Math.min(43, nightRace.speed + 14.5 * dt);
    nightRace.distance += nightRace.speed * dt;
    if (nightRace.distance >= nightRace.endDistance) {
      stopNightRace({ scheduleNext: true });
      return;
    }
    for (let i = 0; i < raceCars.length; i += 1) {
      const raceCar = raceCars[i];
      const z = -238 - nightRace.distance;
      const x = LIEDE_BRIDGE_X + [2.75, 6.25][i];
      raceCar.root.position.set(x, BRIDGE_DECK_Y + 0.035, z);
      raceCar.root.rotation.y = Math.PI / 2;
      raceCar.tilt.rotation.z = 0;
      raceCar.wheels.forEach((spin) => {
        spin.rotation.z -= (nightRace.speed * dt) / raceCar.spec.wheelRadius;
      });
    }
    if (nightRace.elapsed > 4.6) {
      setRaceToast(false);
    }
    return;
  }
  if (trafficPaused) return;
  if (nightRace.late && state.elapsed >= nightRace.nextAt) {
    startNightRace();
  }
}

function refreshRaceWindow(late) {
  if (!late) {
    nightRace.late = false;
    nightRace.nextAt = Infinity;
    if (nightRace.active) stopNightRace();
    setRaceToast(false);
    return;
  }
  if (!nightRace.late) {
    nightRace.late = true;
    nightRace.nextAt = state.elapsed + 2.2;
  }
}

function updateTrafficLighting(nightFactor) {
  const headOn = 0.12 + 0.88 * nightFactor;
  carHeadlightMaterial.color.setRGB(
    0.16 + headOn * 0.84,
    0.17 + headOn * 0.77,
    0.18 + headOn * 0.61
  );
  carTaillightMaterial.color.setRGB(
    0.14 + nightFactor * 0.86,
    0.04 + nightFactor * 0.1,
    0.03 + nightFactor * 0.06
  );
  carBeamMaterial.opacity = nightFactor * 0.22;
  carLightPointsMaterial.opacity = nightFactor * 0.95;
  liedeLampPointsMaterial.opacity = 0.06 + nightFactor * 0.7;
  bridgeCableGlowMaterial.opacity = 0.02 + nightFactor * 0.46;
  bridgeHangerMaterial.opacity = 0.25 + nightFactor * 0.13;
  bridgeRimLightMaterial.opacity = 0.03 + nightFactor * 0.52;
  bridgePylonMaterial.emissive.setRGB(
    0.13 * nightFactor,
    0.095 * nightFactor,
    0.05 * nightFactor
  );
  bridgePylonMaterial.emissiveIntensity = nightFactor * 0.9;
  trafficNightFill.intensity = nightFactor * 0.38;
  for (const light of trafficStreetLights) {
    light.intensity = light.userData.nightBase * nightFactor;
    light.visible = nightFactor > 0.035;
  }
  trafficNightFactor = nightFactor;
}

let trafficPaused = false;
let trafficNightFactor = 0;
let currentTrafficProfile = getTrafficProfile(18.7);

function refreshTrafficSchedule() {
  if (!trafficLanes.length) return;
  const profile = getTrafficProfile(state.timeOfDay);
  currentTrafficProfile = profile;
  const nightFactor = getNightFactor(state.timeOfDay);
  const late = isLateNight(state.timeOfDay);
  refreshRaceWindow(late);
  updateTrafficLighting(nightFactor);
  for (const lane of trafficLanes) {
    const sideFactor = lane.direction === "north" ? profile.north : profile.south;
    const baseCapacity = lane.capacity;
    const active = clamp(
      Math.round(baseCapacity * profile.density * sideFactor),
      0,
      baseCapacity
    );
    lane.activeCount = active;
    lane.activeSlots.clear();
    if (active > 0) {
      for (let i = 0; i < active; i += 1) {
        lane.activeSlots.add(Math.round((i * baseCapacity) / active) % baseCapacity);
      }
    }
    const laneBias = 0.95 + lane.laneIndex * 0.035 + (lane.roadOnly ? 0.06 : 0);
    lane.targetSpeed = profile.speed * laneBias;
    if (lane.speed === 0) lane.speed = lane.targetSpeed;
  }
}

function setTrafficPaused(paused) {
  trafficPaused = Boolean(paused);
  if (trafficPaused) {
    stopNightRace();
    for (const car of trafficVehicles) car.root.visible = false;
    carLightGeometry.setDrawRange(0, 0);
    carLightPointsMaterial.opacity = 0;
  } else {
    updateTrafficLighting(getNightFactor(state.timeOfDay));
    refreshTrafficSchedule();
  }
}

function updateTraffic(dt) {
  if (trafficPaused) {
    updateNightRace(dt);
    return;
  }

  const detailDistance = window.innerWidth < 760 ? 185 : 340;
  const cameraPosition = camera.position;
  let lightIndex = 0;
  const forward = new THREE.Vector3();
  const worldPoint = new THREE.Vector3();
  const tangent = new THREE.Vector3();

  for (const lane of trafficLanes) {
    lane.speed = damp(lane.speed, lane.targetSpeed, 1.6, dt);
    for (let slot = 0; slot < lane.vehicles.length; slot += 1) {
      const car = lane.vehicles[slot];
      car.distance += lane.speed * dt;
      if (car.distance > lane.length) car.distance %= lane.length;
      const isActive = !lane.raceSuppressed && lane.activeSlots.has(slot);
      car.root.visible = isActive;
      car.active = isActive;
      if (!isActive) continue;

      const t = clamp(car.distance / lane.length, 0, 1);
      lane.curve.getPointAt(t, worldPoint);
      lane.curve.getTangentAt(t, tangent);
      car.root.position.copy(worldPoint);
      const yaw = Math.atan2(-tangent.z, tangent.x);
      car.root.rotation.y = yaw;
      car.tilt.rotation.z = Math.asin(clamp(tangent.y, -0.2, 0.2));
      car.root.updateMatrix();

      const distanceToCamera = cameraPosition.distanceToSquared(worldPoint);
      const forcedDetail = state.followedVehicle === car;
      const detailed = forcedDetail || distanceToCamera < detailDistance * detailDistance;
      if (car.detail.visible !== detailed) setCarDetailVisible(car, detailed);
      if (detailed) {
        car.wheels.forEach((spin) => {
          spin.rotation.z -= (lane.speed * dt) / car.spec.wheelRadius;
        });
      }

      forward.set(1, 0, 0).applyQuaternion(car.root.quaternion);
      const baseY = worldPoint.y;
      const frontX = worldPoint.x + forward.x * (car.spec.length * 0.48);
      const frontZ = worldPoint.z + forward.z * (car.spec.length * 0.48);
      const rearX = worldPoint.x - forward.x * (car.spec.length * 0.48);
      const rearZ = worldPoint.z - forward.z * (car.spec.length * 0.48);
      if (lightIndex < carLightCapacity / 2) {
        carLightPositions[lightIndex * 6 + 0] = frontX;
        carLightPositions[lightIndex * 6 + 1] = baseY + 0.62;
        carLightPositions[lightIndex * 6 + 2] = frontZ;
        carLightPositions[lightIndex * 6 + 3] = rearX;
        carLightPositions[lightIndex * 6 + 4] = baseY + 0.7;
        carLightPositions[lightIndex * 6 + 5] = rearZ;
        lightIndex += 1;
      }
    }
  }

  if (nightRace.active) {
    for (const raceCar of raceCars) {
      if (!raceCar.root.visible) continue;
      forward.set(1, 0, 0).applyQuaternion(raceCar.root.quaternion);
      const baseY = raceCar.root.position.y;
      const frontX = raceCar.root.position.x + forward.x * raceCar.spec.length * 0.48;
      const frontZ = raceCar.root.position.z + forward.z * raceCar.spec.length * 0.48;
      const rearX = raceCar.root.position.x - forward.x * raceCar.spec.length * 0.48;
      const rearZ = raceCar.root.position.z - forward.z * raceCar.spec.length * 0.48;
      if (lightIndex < carLightCapacity / 2) {
        carLightPositions[lightIndex * 6 + 0] = frontX;
        carLightPositions[lightIndex * 6 + 1] = baseY + 0.62;
        carLightPositions[lightIndex * 6 + 2] = frontZ;
        carLightPositions[lightIndex * 6 + 3] = rearX;
        carLightPositions[lightIndex * 6 + 4] = baseY + 0.7;
        carLightPositions[lightIndex * 6 + 5] = rearZ;
        lightIndex += 1;
      }
    }
  }

  carLightGeometry.setDrawRange(0, lightIndex * 2);
  carLightGeometry.attributes.position.needsUpdate = true;
  carLightPoints.visible = trafficNightFactor > 0.04 && lightIndex > 0;

  updateNightRace(dt);
}

/* Vehicle follow camera ----------------------------------------------------- */

const followForward = new THREE.Vector3();
const followSide = new THREE.Vector3();
const followDesired = new THREE.Vector3();
const followLookAt = new THREE.Vector3();
const followRaycaster = new THREE.Raycaster();
const followPointer = new THREE.Vector2();
let followRestoreAutoRotate = false;
let vehiclePointerDown = null;
const vehicleFollowLight = new THREE.PointLight(0xffdfb4, 0, 44, 1.55);
scene.add(vehicleFollowLight);

function enterVehicleFollow(car) {
  if (!car || !car.root.visible) return;
  if (tweenState.active) {
    tweenState.active = null;
    state.introDone = true;
  }
  followRestoreAutoRotate = controls.autoRotate;
  state.followedVehicle = car;
  state.userInteracted = true;
  controls.autoRotate = false;
  controls.enabled = false;
  setCarDetailVisible(car, true);
  vehicleFollowLight.intensity = car.racing ? 18 : 12;
  document.body.classList.add("is-following");
  if (followChip) followChip.hidden = false;
  if (followName) followName.textContent = `${car.brand} · ${car.name}`;
  setRaceToast(false);
  state.currentFocus = null;
  setViewButtonsActive(null);
}

function exitVehicleFollow() {
  if (!state.followedVehicle) return;
  const car = state.followedVehicle;
  state.followedVehicle = null;
  controls.enabled = true;
  controls.minDistance = Math.min(controls.minDistance, 2.2);
  followForward.set(1, 0, 0).applyQuaternion(car.root.quaternion);
  controls.target.copy(car.root.position).addScaledVector(followForward, 4);
  controls.target.y = car.root.position.y + 0.7;
  controls.autoRotate = followRestoreAutoRotate && state.autoRotate;
  controls.update();
  vehicleFollowLight.intensity = 0;
  document.body.classList.remove("is-following");
  if (followChip) followChip.hidden = true;
  updateHeightUI(true);
}

function updateVehicleFollow(dt) {
  const car = state.followedVehicle;
  if (!car) return;
  if (!car.root.visible) {
    exitVehicleFollow();
    return;
  }
  followForward.set(1, 0, 0).applyQuaternion(car.root.quaternion);
  followSide.set(0, 0, 1).applyQuaternion(car.root.quaternion);
  const back = car.racing ? car.spec.length * 3.0 + 1.8 : car.spec.length * 2.4 + 1.2;
  const side = car.racing ? 6.1 : 5.4;
  followDesired
    .copy(car.root.position)
    .addScaledVector(followForward, -back)
    .addScaledVector(followSide, side);
  followDesired.y = car.root.position.y + (car.racing ? 3.0 : 4.35);
  followLookAt
    .copy(car.root.position)
    .addScaledVector(followForward, car.spec.length * 0.36);
  followLookAt.y = car.root.position.y + 0.56;
  const cameraK = 1 - Math.exp(-4.4 * dt);
  const targetK = 1 - Math.exp(-7.0 * dt);
  camera.position.lerp(followDesired, cameraK);
  controls.target.lerp(followLookAt, targetK);
  vehicleFollowLight.position
    .copy(car.root.position)
    .addScaledVector(followSide, 4.1)
    .addScaledVector(followForward, -0.4);
  vehicleFollowLight.position.y += 3.15;
  vehicleFollowLight.intensity = car.racing ? 18 : 12;
  const desiredFov = car.racing ? 50 : 43;
  camera.fov = lerp(camera.fov, desiredFov, 1 - Math.exp(-3.5 * dt));
  camera.updateProjectionMatrix();
  camera.lookAt(controls.target);
}

function getPickableVehicles() {
  const cars = [];
  for (const car of trafficVehicles) {
    if (car.root.visible) cars.push(car);
  }
  for (const car of raceCars) {
    if (car.root.visible) cars.push(car);
  }
  return cars;
}

function pickVehicleAt(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  followPointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  followPointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  followRaycaster.setFromCamera(followPointer, camera);
  const cars = getPickableVehicles();
  const intersections = followRaycaster.intersectObjects(
    cars.map((car) => car.root),
    true
  );
  for (const hit of intersections) {
    let node = hit.object;
    while (node && !node.userData.vehicle) node = node.parent;
    if (node?.userData.vehicle) {
      enterVehicleFollow(node.userData.vehicle);
      return true;
    }
  }
  let nearest = null;
  let nearestDistance = 38 * 38;
  for (const car of cars) {
    const projected = car.root.position.clone().project(camera);
    if (projected.z < -1 || projected.z > 1) continue;
    const x = (projected.x * 0.5 + 0.5) * rect.width + rect.left;
    const y = (-projected.y * 0.5 + 0.5) * rect.height + rect.top;
    const distance = (x - clientX) ** 2 + (y - clientY) ** 2;
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearest = car;
    }
  }
  if (nearest) {
    enterVehicleFollow(nearest);
    return true;
  }
  if (state.followedVehicle) exitVehicleFollow();
  return false;
}

/* -------------------------------------------------------------------------- */
/* Exploded structural views                                                  */
/* -------------------------------------------------------------------------- */

function explodeEase(value) {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
}

let towerExplodeTarget = 0;
let towerExplodeProgress = 0;
let bridgeExplodeTarget = 0;
let bridgeExplodeProgress = 0;
const bridgeRotateEuler = new THREE.Euler();
const bridgeRotateQuat = new THREE.Quaternion();

const towerExplodeGroup = new THREE.Group();
towerExplodeGroup.name = "CantonTowerExploded";
towerExplodeGroup.visible = false;
const towerCageExplodeParts = [];
const towerAssemblyExplodeParts = [];
const towerExplodeElevators = animated.elevatorCars.slice();

const towerExplodedSteelMaterial = new THREE.MeshStandardMaterial({
  color: 0xd9d5ca,
  metalness: 0.38,
  roughness: 0.34,
  emissive: 0x1f2a2d,
  emissiveIntensity: 0.55,
  envMapIntensity: 1.1,
});
const towerExplodedNodeMaterial = nodeMaterial.clone();
towerExplodedNodeMaterial.color.setHex(0xded9cc);
towerExplodedNodeMaterial.emissive = new THREE.Color(0x11191a);
towerExplodedNodeMaterial.emissiveIntensity = 0.4;
const towerExplodedBraceMaterial = braceMaterial.clone();
towerExplodedBraceMaterial.color.setHex(0xcfcabc);
towerExplodedBraceMaterial.emissive = new THREE.Color(0x101718);
towerExplodedBraceMaterial.emissiveIntensity = 0.36;

const towerExplodeLight = new THREE.DirectionalLight(0xffdfb0, 0);
towerExplodeLight.position.set(650, 840, 1100);
towerExplodeLight.target.position.set(0, 260, 0);
scene.add(towerExplodeLight, towerExplodeLight.target);
const bridgeExplodeLight = new THREE.DirectionalLight(0xcce8ff, 0);
bridgeExplodeLight.position.set(560, 600, 800);
bridgeExplodeLight.target.position.set(980, 60, -670);
scene.add(bridgeExplodeLight, bridgeExplodeLight.target);

const towerCageNormal = new Set([
  ringMesh,
  ledRingMesh,
  columnMesh,
  ledColumnMesh,
  nodeMesh,
  braceMesh,
  envelopeMesh,
]);

for (const child of towerGroup.children.slice()) {
  if (towerCageNormal.has(child) || towerExplodeElevators.includes(child)) continue;
  if (child === towerExplodeGroup) continue;
  const index = towerAssemblyExplodeParts.length;
  const angle = index * 2.39996 + 0.3;
  const radius = 44 + (index % 5) * 16;
  towerAssemblyExplodeParts.push({
    object: child,
    basePosition: child.position.clone(),
    baseQuaternion: child.quaternion.clone(),
    offset: new THREE.Vector3(
      Math.cos(angle) * radius,
      28 + (index % 4) * 17,
      Math.sin(angle) * radius
    ),
  });
}

const towerRingExplodeParts = [];
for (let i = 0; i < ringHeights.length; i += 1) {
  const y = ringHeights[i];
  const { rx, rz } = profileAt(y);
  const thickness = lerp(0.47, 0.25, i / Math.max(1, ringHeights.length - 1));
  const mesh = new THREE.Mesh(
    createEllipseTubeGeometry(y, rx, rz, twistAt(y), thickness * 2.45, 96, 6),
    towerExplodedSteelMaterial
  );
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  towerExplodeGroup.add(mesh);
  const angle = i * 2.39996;
  const radius = 40 + (i % 7) * 11;
  const offset = new THREE.Vector3(
    Math.cos(angle) * radius,
    14 + i * 1.15,
    Math.sin(angle) * radius
  );
  towerCageExplodeParts.push({ mesh, offset, delay: i * 0.0018 });
  towerRingExplodeParts.push(mesh);
}

const towerColumnExplodeParts = [];
for (let i = 0; i < N_COLS; i += 1) {
  const mesh = new THREE.Mesh(
    createColumnGeometry(i, 0, 1.95, 0.9, 8),
    towerExplodedSteelMaterial
  );
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  towerExplodeGroup.add(mesh);
  const anchor = columnPoint(i, 250, 0);
  const dir = new THREE.Vector3(anchor.x, 0, anchor.z).normalize();
  const radius = 72 + (i % 5) * 12;
  const offset = new THREE.Vector3(dir.x * radius, 10 + (i % 4) * 6, dir.z * radius);
  towerCageExplodeParts.push({ mesh, offset, delay: 0.04 + i * 0.0022 });
  towerColumnExplodeParts.push(mesh);
}

const towerNodeBaseMatrices = Float32Array.from(nodeMesh.instanceMatrix.array);
const towerNodeOffsets = new Float32Array(nodeMesh.count * 3);
for (let i = 0; i < nodeMesh.count; i += 1) {
  const base = i * 16;
  const x = towerNodeBaseMatrices[base + 12];
  const y = towerNodeBaseMatrices[base + 13];
  const z = towerNodeBaseMatrices[base + 14];
  const length = Math.max(0.001, Math.hypot(x, z));
  const angle = Math.atan2(z, x) + (i % 7) * 0.045;
  const radius = 32 + (i % 9) * 5.4;
  towerNodeOffsets[i * 3] = Math.cos(angle) * radius;
  towerNodeOffsets[i * 3 + 1] = 7 + (i % 13) * 1.1 + y * 0.008;
  towerNodeOffsets[i * 3 + 2] = Math.sin(angle) * radius;
}

const towerBraceBaseMatrices = Float32Array.from(braceMesh.instanceMatrix.array);
const towerBraceOffsets = new Float32Array(braceMesh.count * 3);
for (let i = 0; i < braceMesh.count; i += 1) {
  const base = i * 16;
  const x = towerBraceBaseMatrices[base + 12];
  const y = towerBraceBaseMatrices[base + 13];
  const z = towerBraceBaseMatrices[base + 14];
  const angle = Math.atan2(z, x) + (i % 5) * 0.07;
  const radius = 44 + (i % 11) * 4.2;
  towerBraceOffsets[i * 3] = Math.cos(angle) * radius;
  towerBraceOffsets[i * 3 + 1] = 8 + (i % 17) * 1.2 + y * 0.007;
  towerBraceOffsets[i * 3 + 2] = Math.sin(angle) * radius;
}

const explodeNodeGeometry = new THREE.SphereGeometry(1.15, 8, 6);
const explodeBraceGeometry = new THREE.CylinderGeometry(1.9, 1.9, 1, 5, 1, true);
const explodeNodeMesh = new THREE.InstancedMesh(explodeNodeGeometry, towerExplodedNodeMaterial, nodeMesh.count);
explodeNodeMesh.instanceMatrix.array.set(towerNodeBaseMatrices);
explodeNodeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
explodeNodeMesh.instanceMatrix.needsUpdate = true;
explodeNodeMesh.frustumCulled = false;
explodeNodeMesh.count = nodeMesh.count;
towerExplodeGroup.add(explodeNodeMesh);

const explodeBraceMesh = new THREE.InstancedMesh(explodeBraceGeometry, towerExplodedBraceMaterial, braceMesh.count);
explodeBraceMesh.instanceMatrix.array.set(towerBraceBaseMatrices);
explodeBraceMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
explodeBraceMesh.instanceMatrix.needsUpdate = true;
explodeBraceMesh.frustumCulled = false;
explodeBraceMesh.count = braceMesh.count;
towerExplodeGroup.add(explodeBraceMesh);

towerGroup.add(towerExplodeGroup);

function updateInstancedExplode(mesh, baseMatrices, offsets, eased) {
  const array = mesh.instanceMatrix.array;
  for (let i = 0; i < mesh.count; i += 1) {
    const base = i * 16;
    array[base + 12] = baseMatrices[base + 12] + offsets[i * 3] * eased;
    array[base + 13] = baseMatrices[base + 13] + offsets[i * 3 + 1] * eased;
    array[base + 14] = baseMatrices[base + 14] + offsets[i * 3 + 2] * eased;
  }
  mesh.instanceMatrix.needsUpdate = true;
}

function setTowerExplodedVisibility(exploded) {
  const showNormal = !exploded;
  ringMesh.visible = showNormal;
  ledRingMesh.visible = showNormal;
  columnMesh.visible = showNormal;
  ledColumnMesh.visible = showNormal;
  nodeMesh.visible = showNormal;
  braceMesh.visible = showNormal;
  envelopeMesh.visible = showNormal;
  for (const car of towerExplodeElevators) car.visible = showNormal;
  towerExplodeGroup.visible = exploded;
}

function applyTowerExplosionProgress(progress) {
  const globalEase = explodeEase(progress);
  for (const part of towerCageExplodeParts) {
    const t = clamp((progress - part.delay) / Math.max(0.001, 1 - part.delay), 0, 1);
    const eased = explodeEase(t);
    part.mesh.position.copy(part.offset).multiplyScalar(eased);
  }
  updateInstancedExplode(explodeNodeMesh, towerNodeBaseMatrices, towerNodeOffsets, globalEase);
  updateInstancedExplode(explodeBraceMesh, towerBraceBaseMatrices, towerBraceOffsets, globalEase);
  for (const part of towerAssemblyExplodeParts) {
    part.object.position.copy(part.basePosition).addScaledVector(part.offset, globalEase);
    part.object.quaternion.copy(part.baseQuaternion);
  }
}

function toggleTowerExplosion() {
  state.towerExploded = !state.towerExploded;
  towerExplodeTarget = state.towerExploded ? 1 : 0;
  document.body.classList.toggle("is-tower-exploded", state.towerExploded);
  if (towerExplodeBtn) {
    towerExplodeBtn.classList.toggle("is-active", state.towerExploded);
    towerExplodeBtn.setAttribute("aria-pressed", String(state.towerExploded));
  }
  if (state.towerExploded) {
    exitVehicleFollow();
    if (state.structure) {
      state.structure = false;
      document.body.classList.remove("structure-mode");
    }
    setTowerExplodedVisibility(true);
    focusPreset("towerExplode");
  } else {
    if (state.bridgeExploded) {
      focusPreset("bridgeExplode");
    } else {
      focusPreset("overview");
    }
    if (towerExplodeProgress <= 0.001) {
      setTowerExplodedVisibility(false);
    }
  }
}

function applyBridgeExplosionProgress(progress) {
  for (const part of liedeExplodeParts) {
    const t = clamp((progress - part.delay) / Math.max(0.001, 1 - part.delay), 0, 1);
    const eased = explodeEase(t);
    part.object.position.copy(part.basePosition).addScaledVector(part.offset, eased);
    bridgeRotateEuler.set(
      part.rotationOffset.x * eased,
      part.rotationOffset.y * eased,
      part.rotationOffset.z * eased
    );
    bridgeRotateQuat.setFromEuler(bridgeRotateEuler);
    part.object.quaternion.copy(part.baseQuaternion).multiply(bridgeRotateQuat);
  }
}

function toggleBridgeExplosion() {
  state.bridgeExploded = !state.bridgeExploded;
  bridgeExplodeTarget = state.bridgeExploded ? 1 : 0;
  document.body.classList.toggle("is-bridge-exploded", state.bridgeExploded);
  if (bridgeExplodeBtn) {
    bridgeExplodeBtn.classList.toggle("is-active", state.bridgeExploded);
    bridgeExplodeBtn.setAttribute("aria-pressed", String(state.bridgeExploded));
  }
  if (state.bridgeExploded) {
    exitVehicleFollow();
    setTrafficPaused(true);
    liedeLampPoints.visible = false;
    liedeCableGlowPoints.visible = false;
    for (const line of bridgeRimLines) line.visible = false;
    focusPreset("bridgeExplode");
  } else {
    if (state.towerExploded) {
      focusPreset("towerExplode");
    } else {
      focusPreset("bridge");
    }
    if (bridgeExplodeProgress <= 0.001) {
      liedeLampPoints.visible = true;
      liedeCableGlowPoints.visible = true;
      for (const line of bridgeRimLines) line.visible = true;
      if (trafficPaused) setTrafficPaused(false);
    }
  }
}

function updateExplosionSystems(dt) {
  towerExplodeLight.intensity = state.towerExploded || towerExplodeProgress > 0.02
    ? 1.15 + towerExplodeProgress * 1.35
    : 0;
  bridgeExplodeLight.intensity = state.bridgeExploded || bridgeExplodeProgress > 0.02
    ? 1.25 + bridgeExplodeProgress * 1.5
    : 0;
  const showBridgeEdges = state.bridgeExploded || bridgeExplodeProgress > 0.02;
  for (const edge of liedeExplosionEdges) {
    edge.visible = showBridgeEdges;
  }

  if (towerExplodeProgress !== towerExplodeTarget) {
    towerExplodeProgress = damp(towerExplodeProgress, towerExplodeTarget, 3.1, dt);
    if (Math.abs(towerExplodeProgress - towerExplodeTarget) < 0.003) {
      towerExplodeProgress = towerExplodeTarget;
    }
    applyTowerExplosionProgress(towerExplodeProgress);
    if (towerExplodeProgress <= 0.0001 && !state.towerExploded) {
      setTowerExplodedVisibility(false);
    }
  }

  if (bridgeExplodeProgress !== bridgeExplodeTarget) {
    bridgeExplodeProgress = damp(bridgeExplodeProgress, bridgeExplodeTarget, 2.85, dt);
    if (Math.abs(bridgeExplodeProgress - bridgeExplodeTarget) < 0.003) {
      bridgeExplodeProgress = bridgeExplodeTarget;
    }
    applyBridgeExplosionProgress(bridgeExplodeProgress);
    if (bridgeExplodeProgress <= 0.0001 && !state.bridgeExploded) {
      liedeLampPoints.visible = true;
      liedeCableGlowPoints.visible = true;
      for (const line of bridgeRimLines) line.visible = true;
      if (trafficPaused) setTrafficPaused(false);
    }
  }
}

refreshTrafficSchedule();

window.__TRAFFIC_DEBUG = {
  lanes: trafficLanes,
  vehicles: trafficVehicles,
  raceCars,
  nightRace,
  refreshTrafficSchedule,
  startNightRace,
  stopNightRace,
};

function createBridge() {
  const group = new THREE.Group();
  group.name = "LiedeBridge";
  const bridgeX = -980;
  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(42, 5, 900),
    new THREE.MeshStandardMaterial({ color: 0x262d30, roughness: 0.74, metalness: 0.3 })
  );
  deck.position.set(bridgeX, 14, -670);
  group.add(deck);

  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.7, 900), trimMaterial);
    rail.position.set(bridgeX + side * 20, 17.3, -670);
    group.add(rail);
  }

  const pylonMaterial = new THREE.MeshStandardMaterial({
    color: 0x3d4548,
    roughness: 0.58,
    metalness: 0.35,
  });
  const cablePositions = [];
  for (const pz of [-430, -910]) {
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 3.8, 155, 6), pylonMaterial);
      leg.position.set(bridgeX + side * 9, 86, pz);
      leg.rotation.z = side * -0.12;
      group.add(leg);
    }
    const cap = new THREE.Mesh(new THREE.BoxGeometry(42, 5.5, 5.4), pylonMaterial);
    cap.position.set(bridgeX, 155, pz);
    group.add(cap);

    for (const direction of [-1, 1]) {
      for (let i = 1; i <= 7; i += 1) {
        const cableZ = pz + direction * (i * 25 + 26);
        if (cableZ < -1120 || cableZ > -220) continue;
        cablePositions.push(
          bridgeX - 18, 152 - i * 2.5, pz,
          bridgeX - 18, 17.5, cableZ,
          bridgeX + 18, 152 - i * 2.5, pz,
          bridgeX + 18, 17.5, cableZ
        );
      }
    }
  }
  const cableGeometry = new THREE.BufferGeometry();
  cableGeometry.setAttribute("position", new THREE.Float32BufferAttribute(cablePositions, 3));
  const cableMaterial = new THREE.LineBasicMaterial({
    color: 0xffd8a3,
    transparent: true,
    opacity: 0.38,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  group.add(new THREE.LineSegments(cableGeometry, cableMaterial));

  const deckLights = [];
  for (let i = 0; i < 34; i += 1) {
    deckLights.push(
      bridgeX - 17,
      18.4,
      -1080 + i * 26,
      bridgeX + 17,
      18.4,
      -1080 + i * 26
    );
  }
  const deckLightGeometry = new THREE.BufferGeometry();
  deckLightGeometry.setAttribute("position", new THREE.Float32BufferAttribute(deckLights, 3));
  const deckLightMaterial = new THREE.PointsMaterial({
    size: 1.5,
    sizeAttenuation: false,
    map: glowTexture,
    color: 0xffd19a,
    transparent: true,
    opacity: 0.6,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    alphaTest: 0.01,
  });
  group.add(new THREE.Points(deckLightGeometry, deckLightMaterial));

  scene.add(group);
  animated.bridgeCableMaterial = cableMaterial;
  animated.bridgeLightMaterial = deckLightMaterial;
  return group;
}
// The cable-stayed bridge is intentionally not mounted in the hero view; it
// competes with the tower silhouette. The low riverbank light line carries the
// sense of scale instead.

/* -------------------------------------------------------------------------- */
/* Traffic lights on the ring road & boats on the river                      */
/* -------------------------------------------------------------------------- */

const carData = [];
const carPointCount = 28 * 2;
const carPositions = new Float32Array(carPointCount * 3);
const carColors = new Float32Array(carPointCount * 3);
for (let i = 0; i < 28; i += 1) {
  carData.push({
    angle: random() * TAU,
    radius: random() > 0.5 ? 171.3 : 177.2,
    speed: randomBetween(0.018, 0.038) * (random() > 0.5 ? 1 : -1),
    phase: random() * 0.25,
  });
}
for (let i = 0; i < 28; i += 1) {
  carColors[i * 6 + 0] = 1.0;
  carColors[i * 6 + 1] = 0.87;
  carColors[i * 6 + 2] = 0.64;
  carColors[i * 6 + 3] = 1.0;
  carColors[i * 6 + 4] = 0.22;
  carColors[i * 6 + 5] = 0.16;
}
const carGeometry = new THREE.BufferGeometry();
carGeometry.setAttribute("position", new THREE.BufferAttribute(carPositions, 3));
carGeometry.setAttribute("color", new THREE.BufferAttribute(carColors, 3));
const carMaterial = new THREE.PointsMaterial({
  size: 2.0,
  sizeAttenuation: false,
  map: glowTexture,
  transparent: true,
  opacity: 0.55,
  vertexColors: true,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  alphaTest: 0.01,
});
const carLights = new THREE.Points(carGeometry, carMaterial);
carLights.frustumCulled = false;
scene.add(carLights);

function updateCarLights(time) {
  const position = carGeometry.attributes.position.array;
  for (let i = 0; i < carData.length; i += 1) {
    const car = carData[i];
    const angle = car.angle + time * car.speed + car.phase;
    const front = 0.013 * Math.sign(car.speed);
    const x = Math.cos(angle) * car.radius;
    const z = Math.sin(angle) * car.radius;
    const x2 = Math.cos(angle + front) * car.radius;
    const z2 = Math.sin(angle + front) * car.radius;
    position[i * 6 + 0] = x;
    position[i * 6 + 1] = 1.0;
    position[i * 6 + 2] = z;
    position[i * 6 + 3] = x2;
    position[i * 6 + 4] = 1.0;
    position[i * 6 + 5] = z2;
  }
  carGeometry.attributes.position.needsUpdate = true;
}

function createBoat(x, z, length, speed, phase) {
  const boat = new THREE.Group();
  const hullMaterial = new THREE.MeshStandardMaterial({
    color: 0xd6d5cc,
    roughness: 0.4,
    metalness: 0.22,
  });
  const hull = new THREE.Mesh(new THREE.CapsuleGeometry(1.6, length, 5, 10), hullMaterial);
  hull.rotation.z = Math.PI / 2;
  hull.scale.set(1, 0.55, 0.78);
  hull.position.y = 0.4;
  boat.add(hull);

  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(length * 0.42, 2.6, 4.2),
    new THREE.MeshStandardMaterial({ color: 0x333a3d, roughness: 0.3, metalness: 0.45 })
  );
  cabin.position.y = 2.1;
  boat.add(cabin);

  const windowBand = new THREE.Mesh(
    new THREE.BoxGeometry(length * 0.4, 0.82, 4.35),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xffd29b).multiplyScalar(1.3),
      transparent: true,
      opacity: 0.78,
    })
  );
  windowBand.position.y = 2.35;
  boat.add(windowBand);

  const mast = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.1, 9, 5),
    steelDarkMaterial
  );
  mast.position.y = 6.5;
  boat.add(mast);

  const navRed = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture,
    color: 0xff4d3b,
    transparent: true,
    opacity: 0.8,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  navRed.position.set(0, 11, 0);
  navRed.scale.set(2.6, 2.6, 1);
  boat.add(navRed);

  for (let i = -1; i <= 1; i += 1) {
    const cabinGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture,
      color: 0xffcf9a,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
    }));
    cabinGlow.position.set(i * length * 0.14, 2.6, 2.2);
    cabinGlow.scale.set(8, 5, 1);
    boat.add(cabinGlow);
  }

  boat.position.set(x, -0.2, z);
  boat.userData = { baseX: x, z, speed, phase };
  scene.add(boat);
  animated.boats = animated.boats || [];
  animated.boats.push(boat);
  return boat;
}

createBoat(280, -540, 36, 0.013, 0.6);
createBoat(-590, -860, 29, 0.008, 2.1);

/* -------------------------------------------------------------------------- */
/* Atmospheric dust & distant hills                                          */
/* -------------------------------------------------------------------------- */

const moteCount = 220;
const motePositions = new Float32Array(moteCount * 3);
for (let i = 0; i < moteCount; i += 1) {
  const angle = random() * TAU;
  const radius = 85 + Math.random() * 190;
  motePositions[i * 3] = Math.cos(angle) * radius;
  motePositions[i * 3 + 1] = 4 + Math.pow(random(), 1.6) * 330;
  motePositions[i * 3 + 2] = Math.sin(angle) * radius;
}
const moteGeometry = new THREE.BufferGeometry();
moteGeometry.setAttribute("position", new THREE.BufferAttribute(motePositions, 3));
const moteMaterial = new THREE.PointsMaterial({
  size: 2.3,
  map: glowTexture,
  color: 0xffd09d,
  transparent: true,
  opacity: 0.24,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  alphaTest: 0.01,
  sizeAttenuation: true,
});
const motes = new THREE.Points(moteGeometry, moteMaterial);
motes.frustumCulled = false;
scene.add(motes);

// Distant mountains were removed: the Pearl River delta reads better with a
// clean horizon behind the illuminated skyline.

setProgress(76, "校准城市灯火与夜色");

/* -------------------------------------------------------------------------- */
/* Exposure & tone helpers for the mode transition                            */
/* -------------------------------------------------------------------------- */

const colorFields = [
  "skyZenith",
  "skyHorizon",
  "skyGround",
  "sunColor",
  "cloudLight",
  "cloudDark",
  "fogColor",
  "hemiSky",
  "hemiGround",
  "waterDeep",
  "waterSky",
];
const numberFields = [
  "cloudCover",
  "sunPower",
  "diskPower",
  "exposure",
  "fogDensity",
  "hemiIntensity",
  "sunIntensity",
  "fillIntensity",
  "envIntensity",
  "stars",
  "led",
  "ledCols",
  "windows",
  "lamps",
  "interior",
  "envelope",
  "glass",
  "bloom",
  "waterGlint",
  "waterTower",
  "dust",
  "tram",
  "beacons",
  "cloudSpeed",
  "base",
];

function makeEnvironmentStateFromData(data) {
  const env = {
    sunDir: new THREE.Vector3(...data.sunDir).normalize(),
  };
  for (const field of numberFields) env[field] = data[field];
  for (const field of colorFields) env[field] = colorFromHex(data[field]);
  return env;
}

const currentEnv = makeEnvironmentStateFromData(MOODS.dusk);
const targetEnv = makeEnvironmentStateFromData(MOODS.dusk);
const currentSunDir = new THREE.Vector3().copy(currentEnv.sunDir);
const currentPalette = {
  a: colorFromHex(PALETTES.aurora.colors[0]),
  b: colorFromHex(PALETTES.aurora.colors[1]),
  c: colorFromHex(PALETTES.aurora.colors[2]),
};
const targetPalette = {
  a: colorFromHex(PALETTES.aurora.colors[0]),
  b: colorFromHex(PALETTES.aurora.colors[1]),
  c: colorFromHex(PALETTES.aurora.colors[2]),
};

/* -------------------------------------------------------------------------- */
/* 24-hour keyframes                                                          */
/* -------------------------------------------------------------------------- */

const MIDNIGHT_OVERRIDES = {
  skyZenith: 0x010611,
  skyHorizon: 0x071c29,
  skyGround: 0x020407,
  sunColor: 0x9dc7dc,
  cloudLight: 0x2e475b,
  cloudDark: 0x050f19,
  cloudCover: 0.07,
  sunDir: [-0.62, 0.3, -0.72],
  sunPower: 0.0,
  diskPower: 0.0,
  exposure: 1.055,
  fogColor: 0x020b12,
  fogDensity: 0.000205,
  hemiSky: 0x132d42,
  hemiGround: 0x030607,
  hemiIntensity: 0.19,
  sunIntensity: 0.2,
  fillIntensity: 0.03,
  envIntensity: 0.18,
  stars: 1.08,
  led: 2.4,
  ledCols: 1.58,
  windows: 0.95,
  lamps: 0.95,
  interior: 0.27,
  envelope: 0.5,
  glass: 0.37,
  bloom: 0.8,
  waterDeep: 0x01080f,
  waterSky: 0x08161f,
  waterGlint: 0.25,
  waterTower: 0.65,
  dust: 0.36,
  tram: 1.4,
  beacons: 1.25,
  cloudSpeed: 0.16,
  base: 0.9,
};

const PREDAWN_OVERRIDES = {
  skyZenith: 0x081528,
  skyHorizon: 0x263a50,
  skyGround: 0x05090e,
  sunColor: 0xffbc8d,
  cloudLight: 0x3a4b5f,
  cloudDark: 0x08131f,
  cloudCover: 0.15,
  sunDir: [0.82, 0.015, -0.57],
  sunPower: 0.15,
  diskPower: 0.35,
  exposure: 1.04,
  fogColor: 0x0a1620,
  fogDensity: 0.000195,
  hemiSky: 0x2c455c,
  hemiGround: 0x080b0d,
  hemiIntensity: 0.3,
  sunIntensity: 0.4,
  fillIntensity: 0.07,
  envIntensity: 0.32,
  stars: 0.75,
  led: 2.25,
  ledCols: 1.45,
  windows: 1.0,
  lamps: 0.9,
  interior: 0.27,
  envelope: 0.48,
  glass: 0.36,
  bloom: 0.72,
  waterDeep: 0x020c14,
  waterSky: 0x122a3a,
  waterGlint: 0.3,
  waterTower: 0.55,
  dust: 0.32,
  tram: 1.3,
  beacons: 1.05,
  cloudSpeed: 0.28,
  base: 0.88,
};

const DAWN_OVERRIDES = {
  skyZenith: 0x23415e,
  skyHorizon: 0xf4a375,
  skyGround: 0x4a443d,
  sunColor: 0xffc695,
  cloudLight: 0xffd6b0,
  cloudDark: 0x3a4d60,
  cloudCover: 0.28,
  sunDir: [0.62, 0.18, -0.78],
  sunPower: 0.72,
  diskPower: 0.95,
  exposure: 0.99,
  fogColor: 0x7e7167,
  fogDensity: 0.000135,
  hemiSky: 0x6a7e99,
  hemiGround: 0x3e352b,
  hemiIntensity: 0.64,
  sunIntensity: 1.22,
  fillIntensity: 0.11,
  envIntensity: 0.55,
  stars: 0.05,
  led: 0.06,
  ledCols: 0.03,
  windows: 0.14,
  lamps: 0.08,
  interior: 0.08,
  envelope: 0.19,
  glass: 0.3,
  bloom: 0.24,
  waterDeep: 0x0b1a22,
  waterSky: 0x605d5e,
  waterGlint: 0.55,
  waterTower: 0.06,
  dust: 0.06,
  tram: 0.25,
  beacons: 0.3,
  cloudSpeed: 0.48,
  base: 0.15,
};

const MORNING_OVERRIDES = {
  skyZenith: 0x1e5a90,
  skyHorizon: 0xc3dae2,
  skyGround: 0x6a7067,
  sunColor: 0xfff1d9,
  cloudLight: 0xffffff,
  cloudDark: 0x8ba1b1,
  cloudCover: 0.24,
  sunDir: [0.4, 0.43, -0.81],
  sunPower: 1.1,
  diskPower: 1.35,
  exposure: 0.95,
  fogColor: 0xa2b8bd,
  fogDensity: 0.00009,
  hemiSky: 0xa8cadd,
  hemiGround: 0x58614c,
  hemiIntensity: 0.92,
  sunIntensity: 2.45,
  fillIntensity: 0.25,
  envIntensity: 0.78,
  stars: 0.0,
  led: 0.012,
  ledCols: 0.008,
  windows: 0.025,
  lamps: 0.012,
  interior: 0.06,
  envelope: 0.15,
  glass: 0.27,
  bloom: 0.12,
  waterDeep: 0x214854,
  waterSky: 0x789ca6,
  waterGlint: 1.0,
  waterTower: 0.015,
  dust: 0.0,
  tram: 0.18,
  beacons: 0.07,
  cloudSpeed: 0.45,
  base: 0.01,
};

const NOON_OVERRIDES = {
  skyZenith: 0x1b578e,
  skyHorizon: 0xcde1e7,
  skyGround: 0x677168,
  sunColor: 0xfff8e8,
  cloudLight: 0xffffff,
  cloudDark: 0x829aaa,
  cloudCover: 0.3,
  sunDir: [0.02, 0.9, -0.34],
  sunPower: 1.05,
  diskPower: 1.4,
  exposure: 0.92,
  fogColor: 0xb6c8cc,
  fogDensity: 0.000075,
  hemiSky: 0xb8d4e4,
  hemiGround: 0x5f6854,
  hemiIntensity: 1.05,
  sunIntensity: 2.95,
  fillIntensity: 0.3,
  envIntensity: 0.92,
  stars: 0.0,
  led: 0.01,
  ledCols: 0.006,
  windows: 0.015,
  lamps: 0.006,
  interior: 0.05,
  envelope: 0.14,
  glass: 0.27,
  bloom: 0.1,
  waterDeep: 0x1f4753,
  waterSky: 0x82a6b1,
  waterGlint: 1.15,
  waterTower: 0.01,
  dust: 0.0,
  tram: 0.15,
  beacons: 0.06,
  cloudSpeed: 0.4,
  base: 0.0,
};

const AFTERNOON_OVERRIDES = {
  skyZenith: 0x285f8f,
  skyHorizon: 0xd6c6b2,
  skyGround: 0x6e6755,
  sunColor: 0xffe2b8,
  cloudLight: 0xffeddb,
  cloudDark: 0x8696a2,
  cloudCover: 0.22,
  sunDir: [-0.5, 0.48, -0.5],
  sunPower: 1.25,
  diskPower: 1.35,
  exposure: 0.945,
  fogColor: 0xaab4b1,
  fogDensity: 0.000095,
  hemiSky: 0xb4c5d1,
  hemiGround: 0x635c4b,
  hemiIntensity: 0.88,
  sunIntensity: 2.5,
  fillIntensity: 0.26,
  envIntensity: 0.82,
  stars: 0.0,
  led: 0.02,
  ledCols: 0.012,
  windows: 0.035,
  lamps: 0.025,
  interior: 0.06,
  envelope: 0.15,
  glass: 0.28,
  bloom: 0.13,
  waterDeep: 0x224a56,
  waterSky: 0x7e9ba0,
  waterGlint: 1.0,
  waterTower: 0.015,
  dust: 0.0,
  tram: 0.18,
  beacons: 0.07,
  cloudSpeed: 0.5,
  base: 0.01,
};

const GOLDEN_OVERRIDES = {
  skyZenith: 0x1b3352,
  skyHorizon: 0xf2ae79,
  skyGround: 0x2d2925,
  sunColor: 0xffc78f,
  cloudLight: 0xffcd9c,
  cloudDark: 0x30384a,
  cloudCover: 0.3,
  sunDir: [-0.74, 0.22, -0.57],
  sunPower: 1.35,
  diskPower: 1.2,
  exposure: 1.0,
  fogColor: 0x6c665f,
  fogDensity: 0.000135,
  hemiSky: 0x7288a6,
  hemiGround: 0x3b332b,
  hemiIntensity: 0.5,
  sunIntensity: 1.75,
  fillIntensity: 0.16,
  envIntensity: 0.58,
  stars: 0.015,
  led: 0.55,
  ledCols: 0.38,
  windows: 0.42,
  lamps: 0.34,
  interior: 0.14,
  envelope: 0.27,
  glass: 0.31,
  bloom: 0.34,
  waterDeep: 0x101b20,
  waterSky: 0x5f5c5c,
  waterGlint: 0.9,
  waterTower: 0.35,
  dust: 0.16,
  tram: 0.75,
  beacons: 0.7,
  cloudSpeed: 0.6,
  base: 0.42,
};

const BLUEHOUR_OVERRIDES = {
  skyZenith: 0x06142c,
  skyHorizon: 0x243b50,
  skyGround: 0x12161a,
  sunColor: 0xa3bfd2,
  cloudLight: 0x394f62,
  cloudDark: 0x08131f,
  cloudCover: 0.16,
  sunDir: [-0.56, 0.03, -0.83],
  sunPower: 0.0,
  diskPower: 0.0,
  exposure: 1.045,
  fogColor: 0x0a1823,
  fogDensity: 0.000175,
  hemiSky: 0x28455e,
  hemiGround: 0x0e0f10,
  hemiIntensity: 0.3,
  sunIntensity: 0.5,
  fillIntensity: 0.055,
  envIntensity: 0.28,
  stars: 0.38,
  led: 2.35,
  ledCols: 1.55,
  windows: 1.08,
  lamps: 1.0,
  interior: 0.27,
  envelope: 0.46,
  glass: 0.36,
  bloom: 0.7,
  waterDeep: 0x03101a,
  waterSky: 0x142b39,
  waterGlint: 0.42,
  waterTower: 0.6,
  dust: 0.3,
  tram: 1.2,
  beacons: 1.12,
  cloudSpeed: 0.32,
  base: 0.82,
};

const LATE_NIGHT_OVERRIDES = {
  skyZenith: 0x010510,
  skyHorizon: 0x061822,
  skyGround: 0x010304,
  sunColor: 0x98bfd4,
  cloudCover: 0.06,
  sunDir: [-0.62, 0.3, -0.73],
  sunPower: 0.0,
  diskPower: 0.0,
  exposure: 1.06,
  fogDensity: 0.00021,
  hemiIntensity: 0.18,
  sunIntensity: 0.16,
  stars: 1.06,
  led: 2.25,
  ledCols: 1.5,
  windows: 0.86,
  lamps: 0.9,
  interior: 0.25,
  envelope: 0.48,
  glass: 0.37,
  bloom: 0.76,
  base: 0.86,
};

const DAY_CYCLE_CONFIG = [
  { hour: 0, base: "night", overrides: MIDNIGHT_OVERRIDES },
  { hour: 4.6, base: "night", overrides: PREDAWN_OVERRIDES },
  { hour: 6.1, base: "day", overrides: DAWN_OVERRIDES },
  { hour: 8.2, base: "day", overrides: MORNING_OVERRIDES },
  { hour: 12, base: "day", overrides: NOON_OVERRIDES },
  { hour: 16, base: "day", overrides: AFTERNOON_OVERRIDES },
  { hour: 17.55, base: "dusk", overrides: GOLDEN_OVERRIDES },
  { hour: 18.7, base: "dusk" },
  { hour: 19.7, base: "dusk", overrides: BLUEHOUR_OVERRIDES },
  { hour: 21.2, base: "night" },
  { hour: 23.5, base: "night", overrides: LATE_NIGHT_OVERRIDES },
  { hour: 24, base: "night", overrides: MIDNIGHT_OVERRIDES },
];

function makeCycleEnv(hour, baseName, overrides) {
  const data = Object.assign({}, MOODS[baseName], overrides || {});
  const env = makeEnvironmentStateFromData(data);
  env.hour = hour;
  return env;
}

const dayCycleKeys = DAY_CYCLE_CONFIG.map((key) =>
  makeCycleEnv(key.hour, key.base, key.overrides)
);

const TIME_PHASES = [
  { from: 0, to: 4.5, cn: "深夜", en: "LATE NIGHT", night: true, type: "night" },
  { from: 4.5, to: 6, cn: "拂晓", en: "PRE-DAWN", night: true, type: "dawn" },
  { from: 6, to: 7.5, cn: "日出", en: "SUNRISE", night: false, type: "dawn" },
  { from: 7.5, to: 11.5, cn: "上午", en: "MORNING", night: false, type: "day" },
  { from: 11.5, to: 13.5, cn: "正午", en: "NOON", night: false, type: "day" },
  { from: 13.5, to: 16.5, cn: "午后", en: "AFTERNOON", night: false, type: "day" },
  { from: 16.5, to: 17.8, cn: "黄金时刻", en: "GOLDEN HOUR", night: false, type: "golden" },
  { from: 17.8, to: 19.2, cn: "黄昏", en: "GOLDEN HOUR", night: false, type: "dusk" },
  { from: 19.2, to: 20.5, cn: "蓝调时刻", en: "BLUE HOUR", night: true, type: "dusk" },
  { from: 20.5, to: 24, cn: "夜色", en: "NIGHT", night: true, type: "night" },
];

function getTimePhase(hour) {
  const h = ((hour % 24) + 24) % 24;
  return TIME_PHASES.find((phase) => h >= phase.from && h < phase.to) || TIME_PHASES[TIME_PHASES.length - 1];
}

function formatTime(hour) {
  const minuteOfDay = ((Math.round(hour * 60) % 1440) + 1440) % 1440;
  const hh = Math.floor(minuteOfDay / 60);
  const mm = minuteOfDay % 60;
  return {
    minuteOfDay,
    text: `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`,
  };
}

function sampleDayCycleInto(hour, outEnv) {
  const h = ((hour % 24) + 24) % 24;
  let index = 0;
  for (let i = 0; i < dayCycleKeys.length - 1; i += 1) {
    if (h >= dayCycleKeys[i].hour && h <= dayCycleKeys[i + 1].hour) {
      index = i;
      break;
    }
  }
  const from = dayCycleKeys[index];
  const to = dayCycleKeys[Math.min(index + 1, dayCycleKeys.length - 1)];
  const span = Math.max(0.0001, to.hour - from.hour);
  const t = clamp((h - from.hour) / span, 0, 1);

  for (const field of numberFields) {
    outEnv[field] = lerp(from[field], to[field], t);
  }
  for (const field of colorFields) {
    outEnv[field].copy(from[field]).lerp(to[field], t);
  }
  outEnv.sunDir.copy(from.sunDir).lerp(to.sunDir, t);
  if (outEnv.sunDir.lengthSq() > 0.0001) outEnv.sunDir.normalize();
}

function snapEnvironmentToTarget() {
  for (const field of numberFields) currentEnv[field] = targetEnv[field];
  for (const field of colorFields) currentEnv[field].copy(targetEnv[field]);
  currentSunDir.copy(targetEnv.sunDir);
}

function updateTimeUI() {
  const phase = getTimePhase(state.timeOfDay);
  const clock = formatTime(state.timeOfDay);
  const angle = (state.timeOfDay / 24) * 360;
  state.phase = phase.cn;
  state.phaseEn = phase.en;

  if (dialHand) dialHand.style.setProperty("--dial-angle", `${angle.toFixed(2)}deg`);
  if (dialTime) dialTime.textContent = clock.text;
  if (dialPhase) dialPhase.textContent = `${phase.cn} / ${phase.en}`;
  if (timeDial) {
    timeDial.classList.toggle("is-night", phase.night);
    timeDial.setAttribute("aria-valuenow", String(clock.minuteOfDay));
    timeDial.setAttribute("aria-valuetext", `${clock.text} ${phase.cn}`);
  }
  if (liveClock) liveClock.innerHTML = `<b>${clock.text}</b> / GUANGZHOU`;
  document.body.dataset.phase = phase.type;
  if (typeof refreshTrafficSchedule === "function") refreshTrafficSchedule();
}

function setTimeOfDay(hour, options = {}) {
  if (!Number.isFinite(hour)) return;
  const minuteOfDay = ((Math.round(hour * 60) % 1440) + 1440) % 1440;
  state.timeOfDay = minuteOfDay / 60;
  sampleDayCycleInto(state.timeOfDay, targetEnv);
  updateTimeUI();
  if (options.immediate) snapEnvironmentToTarget();
}

function setTargetPalette(paletteKey) {
  const palette = PALETTES[paletteKey];
  if (!palette) return;
  state.palette = paletteKey;
  targetPalette.a.copy(colorFromHex(palette.colors[0]));
  targetPalette.b.copy(colorFromHex(palette.colors[1]));
  targetPalette.c.copy(colorFromHex(palette.colors[2]));
  if (paletteName) paletteName.textContent = palette.name;
  paletteButtons.forEach((button) => {
    button.classList.toggle("is-active", button.dataset.palette === paletteKey);
  });
}

/* -------------------------------------------------------------------------- */
/* The final app is completed below                                           */
/* -------------------------------------------------------------------------- */

const CAMERA_PRESETS = {
  overview: {
    position: new THREE.Vector3(570, 322, 1030),
    target: new THREE.Vector3(0, 282, 0),
    fov: 38,
  },
  waist: {
    position: new THREE.Vector3(205, 318, 455),
    target: new THREE.Vector3(0, 296, 0),
    fov: 42,
  },
  top: {
    position: new THREE.Vector3(172, 552, 378),
    target: new THREE.Vector3(0, 493, 0),
    fov: 43,
  },
  structure: {
    position: new THREE.Vector3(420, 282, 762),
    target: new THREE.Vector3(0, 290, 0),
    fov: 44,
  },
  bridge: {
    position: new THREE.Vector3(880, 108, -390),
    target: new THREE.Vector3(980, 90, -670),
    fov: 44,
    minDistance: 6,
  },
  traffic: {
    position: new THREE.Vector3(964, 25.5, -320),
    target: new THREE.Vector3(982, 19.2, -760),
    fov: 50,
    minDistance: 2.6,
  },
  avenue: {
    position: new THREE.Vector3(963, 34, -1420),
    target: new THREE.Vector3(980, 8, -2260),
    fov: 55,
    minDistance: 3,
  },
  towerExplode: {
    position: new THREE.Vector3(490, 315, 980),
    target: new THREE.Vector3(0, 265, 0),
    fov: 46,
    minDistance: 130,
  },
  bridgeExplode: {
    position: new THREE.Vector3(720, 198, 70),
    target: new THREE.Vector3(980, 90, -660),
    fov: 54,
    minDistance: 8,
  },
};

const tweenState = {
  active: null,
  introStarted: false,
};

/* -------------------------------------------------------------------------- */
/* Height rail & time dial interaction                                        */
/* -------------------------------------------------------------------------- */

const HEIGHT_LABELS = [600, 488, 450, 280, 168, 0];
const HEIGHT_MAJOR_TICKS = new Set([600, 488, 450, 280, 168, 0]);
const HEIGHT_EDGE_PERCENT = 4;

let lastHeightUI = Number.NaN;
let heightHaloPulseUntil = 0;
let heightPointerId = null;
let timePointerId = null;
let scrubCount = 0;
let autoRotateBeforeScrub = false;

function heightToPercent(height) {
  const ratio = clamp(height / TOTAL_H, 0, 1);
  return HEIGHT_EDGE_PERCENT + (1 - ratio) * (100 - HEIGHT_EDGE_PERCENT * 2);
}

const heightHaloGroup = new THREE.Group();
const heightHaloMaterial = new THREE.LineBasicMaterial({
  color: 0x92e8df,
  transparent: true,
  opacity: 0,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  depthTest: true,
});
const heightHaloPoints = [];
for (let i = 0; i < 160; i += 1) {
  const angle = (i / 160) * TAU;
  heightHaloPoints.push(new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle)));
}
const heightHaloGeometry = new THREE.BufferGeometry().setFromPoints(heightHaloPoints);
const heightHaloInner = new THREE.LineLoop(heightHaloGeometry, heightHaloMaterial);
const heightHaloOuter = new THREE.LineLoop(heightHaloGeometry, heightHaloMaterial);
heightHaloOuter.scale.setScalar(1.008);
heightHaloGroup.add(heightHaloInner, heightHaloOuter);
heightHaloGroup.visible = false;
heightHaloGroup.renderOrder = 4;
scene.add(heightHaloGroup);

function buildDialTicks() {
  if (!dialTicks) return;
  let markup = "";
  for (let i = 0; i < 24; i += 1) {
    const angle = (i / 24) * TAU - Math.PI / 2;
    const major = i % 6 === 0;
    const inner = major ? 78 : 82;
    const outer = major ? 90 : 86;
    const x1 = 100 + Math.cos(angle) * inner;
    const y1 = 100 + Math.sin(angle) * inner;
    const x2 = 100 + Math.cos(angle) * outer;
    const y2 = 100 + Math.sin(angle) * outer;
    markup += `<line class="${major ? "major" : ""}" x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" />`;
  }
  dialTicks.innerHTML = markup;
}

function buildHeightControl() {
  if (!heightMinorTicks || !heightMajorTicks) return;
  let minorMarkup = "";
  for (let h = 0; h <= TOTAL_H; h += 50) {
    const major = HEIGHT_MAJOR_TICKS.has(h);
    minorMarkup += `<span class="height-minor-tick${major ? " is-major" : ""}" style="top:${heightToPercent(h).toFixed(2)}%"></span>`;
  }
  heightMinorTicks.innerHTML = minorMarkup;

  let majorMarkup = "";
  for (const value of HEIGHT_LABELS) {
    majorMarkup += `<button type="button" class="height-tick-btn" data-height="${value}" style="top:${heightToPercent(value).toFixed(2)}%" aria-label="跳转到 ${value} 米">${value}</button>`;
  }
  heightMajorTicks.innerHTML = majorMarkup;

  heightMajorTicks.querySelectorAll("button").forEach((button) => {
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      setViewHeight(Number(button.dataset.height), { pulse: true });
    });
  });
}

function beginControlScrub() {
  scrubCount += 1;
  if (scrubCount === 1) {
    autoRotateBeforeScrub = controls.autoRotate || (state.autoRotate && Boolean(tweenState.active));
    controls.autoRotate = false;
  }
}

function endControlScrub() {
  scrubCount = Math.max(0, scrubCount - 1);
  if (scrubCount === 0) {
    if (autoRotateBeforeScrub && state.autoRotate && !tweenState.active) {
      controls.autoRotate = true;
    }
    autoRotateBeforeScrub = false;
  }
}

function cancelCameraTween() {
  if (!tweenState.active) return;
  const wasIntro = tweenState.active.intro;
  tweenState.active = null;
  if (wasIntro) state.introDone = true;
  if (state.timeScrubbing || state.heightScrubbing) controls.autoRotate = false;
}

function updateHeightUI(force = false) {
  if (!heightHandle || !heightValue || !heightRail) return;
  const height = clamp(controls.target.y, 0, TOTAL_H);
  if (!force && Math.abs(height - lastHeightUI) < 0.12) return;
  lastHeightUI = height;

  heightValue.textContent = String(Math.round(height));
  heightHandle.style.top = `${heightToPercent(height).toFixed(2)}%`;
  heightRail.setAttribute("aria-valuenow", String(Math.round(height)));
  heightRail.setAttribute("aria-valuetext", `${Math.round(height)} 米`);

  heightMajorTicks.querySelectorAll("button").forEach((button) => {
    button.classList.toggle("is-current", Math.abs(height - Number(button.dataset.height)) < 4);
  });

  const profile = profileAt(Math.min(height, TOWER_H));
  let ringX = profile.rx + 16;
  let ringZ = profile.rz + 16;
  if (height > TOWER_H) {
    const t = clamp((height - TOWER_H) / (TOTAL_H - TOWER_H), 0, 1);
    ringX = lerp(42, 15, t);
    ringZ = lerp(31, 11, t);
  }
  heightHaloGroup.position.y = height + 0.28;
  heightHaloGroup.scale.set(Math.max(12, ringX), 1, Math.max(10, ringZ));
}

function setViewHeight(nextHeight, options = {}) {
  exitVehicleFollow();
  const height = clamp(nextHeight, 0, TOTAL_H);
  cancelCameraTween();

  const verticalOffset = camera.position.y - controls.target.y;
  controls.target.y = height;
  camera.position.y = Math.max(3.5, height + verticalOffset);
  controls.update();

  state.currentFocus = null;
  if (!state.structure) setViewButtonsActive(null);
  if (options.pulse) heightHaloPulseUntil = state.elapsed + 1.15;
  updateHeightUI(true);
}

function heightFromPointer(event) {
  const rect = heightRail.getBoundingClientRect();
  const ratio = clamp((event.clientY - rect.top) / Math.max(1, rect.height), 0, 1);
  return (1 - ratio) * TOTAL_H;
}

function finishHeightScrub(pointerId) {
  if (heightPointerId === null || (pointerId !== undefined && pointerId !== heightPointerId)) return;
  const releasedId = heightPointerId;
  heightPointerId = null;
  state.heightScrubbing = false;
  heightControl.classList.remove("is-scrubbing");
  if (heightRail.hasPointerCapture?.(releasedId)) {
    heightRail.releasePointerCapture(releasedId);
  }
  heightHaloPulseUntil = state.elapsed + 1.05;
  endControlScrub();
}

function timeFromPointer(event) {
  const rect = timeDial.getBoundingClientRect();
  const x = event.clientX - (rect.left + rect.width / 2);
  const y = event.clientY - (rect.top + rect.height / 2);
  if (Math.hypot(x, y) < rect.width * 0.34) return null;
  let angle = Math.atan2(x, -y);
  if (angle < 0) angle += TAU;
  return (angle / TAU) * 24;
}

function finishTimeScrub(pointerId) {
  if (timePointerId === null || (pointerId !== undefined && pointerId !== timePointerId)) return;
  const releasedId = timePointerId;
  timePointerId = null;
  state.timeScrubbing = false;
  timeDial.classList.remove("is-scrubbing");
  if (timeDial.hasPointerCapture?.(releasedId)) {
    timeDial.releasePointerCapture(releasedId);
  }
  endControlScrub();
}

function getGuangzhouNowHour() {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Shanghai",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date());
    const hour = Number(parts.find((part) => part.type === "hour")?.value ?? 18);
    const minute = Number(parts.find((part) => part.type === "minute")?.value ?? 42);
    return (hour + minute / 60) % 24;
  } catch (error) {
    const now = new Date();
    return now.getHours() + now.getMinutes() / 60;
  }
}

function jumpToGuangzhouNow() {
  setTimeOfDay(getGuangzhouNowHour());
}

function setViewButtonsActive(name) {
  viewButtons.forEach((button) => {
    button.classList.toggle("is-active", button.dataset.view === name);
  });
}

function startCameraTween(position, target, fov = 38, duration = 1.7, intro = false) {
  const fromPosition = camera.position.clone();
  const fromTarget = controls.target.clone();
  const toPosition = position.clone();
  const toTarget = target.clone();
  const mid = new THREE.Vector3().addVectors(fromPosition, toPosition).multiplyScalar(0.5);
  const distance = fromPosition.distanceTo(toPosition);
  const horizontal = new THREE.Vector3(mid.x, 0, mid.z);
  if (horizontal.lengthSq() > 0.01) horizontal.normalize();
  mid.x += horizontal.x * distance * 0.035;
  mid.z += horizontal.z * distance * 0.035;
  mid.y += Math.min(70, distance * 0.055);

  tweenState.active = {
    fromPosition,
    fromTarget,
    toPosition,
    toTarget,
    mid,
    fromFov: camera.fov,
    toFov: fov,
    elapsed: 0,
    duration: Math.max(0.2, duration),
    intro,
  };
  controls.autoRotate = false;
}

function finishCameraTween(tween) {
  tweenState.active = null;
  if (tween && tween.intro) state.introDone = true;
  if (state.autoRotate) controls.autoRotate = true;
}

function updateCameraTween(dt) {
  const tween = tweenState.active;
  if (!tween) return;
  tween.elapsed += dt;
  const t = clamp(tween.elapsed / tween.duration, 0, 1);
  const eased = easeInOutCubic(t);
  const inv = 1 - eased;
  const x =
    inv * inv * tween.fromPosition.x +
    2 * inv * eased * tween.mid.x +
    eased * eased * tween.toPosition.x;
  const y =
    inv * inv * tween.fromPosition.y +
    2 * inv * eased * tween.mid.y +
    eased * eased * tween.toPosition.y;
  const z =
    inv * inv * tween.fromPosition.z +
    2 * inv * eased * tween.mid.z +
    eased * eased * tween.toPosition.z;

  camera.position.set(x, y, z);
  controls.target.lerpVectors(tween.fromTarget, tween.toTarget, eased);
  camera.fov = lerp(tween.fromFov, tween.toFov, eased);
  camera.updateProjectionMatrix();
  controls.update();

  if (t >= 1) {
    camera.position.copy(tween.toPosition);
    controls.target.copy(tween.toTarget);
    camera.fov = tween.toFov;
    camera.updateProjectionMatrix();
    finishCameraTween(tween);
  }
}

function focusPreset(name, options = {}) {
  const preset = CAMERA_PRESETS[name];
  if (!preset) return;
  if (!options.intro) {
    state.introStarted = true;
    state.introDone = true;
    state.autoRotate = false;
    controls.autoRotate = false;
    orbitToggle.classList.remove("is-on");
    orbitToggle.setAttribute("aria-pressed", "false");
  }
  exitVehicleFollow();
  state.currentFocus = name;
  controls.minDistance = preset.minDistance || 115;
  setViewButtonsActive(name);
  startCameraTween(
    preset.position,
    preset.target,
    preset.fov,
    options.duration || (options.intro ? 4.2 : 1.65),
    Boolean(options.intro)
  );
}

function enterStructureMode() {
  if (state.structure) return;
  exitVehicleFollow();
  state.preStructureView =
    state.currentFocus && state.currentFocus !== "structure" ? state.currentFocus : "overview";
  state.structure = true;
  document.body.classList.add("structure-mode");
  controls.minDistance = 115;
  state.currentFocus = "structure";
  setViewButtonsActive("structure");
  startCameraTween(
    CAMERA_PRESETS.structure.position,
    CAMERA_PRESETS.structure.target,
    CAMERA_PRESETS.structure.fov,
    1.5
  );
}

function exitStructureMode() {
  if (!state.structure) return;
  state.structure = false;
  document.body.classList.remove("structure-mode");
  const previous = state.preStructureView || "overview";
  if (CAMERA_PRESETS[previous]) {
    focusPreset(previous);
  } else {
    focusPreset("overview");
  }
}

function toggleStructureMode() {
  if (state.structure) exitStructureMode();
  else enterStructureMode();
}

/* -------------------------------------------------------------------------- */
/* Mode transitions & material state                                          */
/* -------------------------------------------------------------------------- */

state.structureMix = 0;

function updateEnvironmentFrame(dt) {
  const envLambda = state.timeScrubbing ? 12 : 2.6;
  const k = 1 - Math.exp(-envLambda * dt);
  for (const field of numberFields) {
    currentEnv[field] = lerp(currentEnv[field], targetEnv[field], k);
  }
  for (const field of colorFields) {
    currentEnv[field].lerp(targetEnv[field], k);
  }
  currentSunDir.lerp(targetEnv.sunDir, k);
  if (currentSunDir.lengthSq() > 0.0001) currentSunDir.normalize();
  currentPalette.a.lerp(targetPalette.a, k);
  currentPalette.b.lerp(targetPalette.b, k);
  currentPalette.c.lerp(targetPalette.c, k);
  state.structureMix = damp(state.structureMix, state.structure ? 1 : 0, 4.2, dt);
  const structure = state.structureMix;

  renderer.toneMappingExposure = currentEnv.exposure;
  bloomPass.strength = currentEnv.bloom;
  scene.fog.color.copy(currentEnv.fogColor);
  scene.fog.density = currentEnv.fogDensity;

  skyUniforms.uZenith.value.copy(currentEnv.skyZenith);
  skyUniforms.uHorizon.value.copy(currentEnv.skyHorizon);
  skyUniforms.uGround.value.copy(currentEnv.skyGround);
  skyUniforms.uSunColor.value.copy(currentEnv.sunColor);
  skyUniforms.uCloudLight.value.copy(currentEnv.cloudLight);
  skyUniforms.uCloudDark.value.copy(currentEnv.cloudDark);
  skyUniforms.uCloudCover.value = currentEnv.cloudCover;
  skyUniforms.uSunPower.value = currentEnv.sunPower;
  skyUniforms.uDiskPower.value = currentEnv.diskPower;
  skyUniforms.uCloudSpeed.value = currentEnv.cloudSpeed;
  skyUniforms.uSunDir.value.copy(currentSunDir);

  hemi.color.copy(currentEnv.hemiSky);
  hemi.groundColor.copy(currentEnv.hemiGround);
  hemi.intensity = currentEnv.hemiIntensity;

  sunLight.color.copy(currentEnv.sunColor);
  sunLight.intensity = currentEnv.sunIntensity;
  sunLight.target.position.set(0, 230, 0);
  sunLight.position.copy(currentSunDir).multiplyScalar(1450).add(sunLight.target.position);
  sunLight.shadow.camera.updateProjectionMatrix();
  fillLight.intensity = currentEnv.fillIntensity;

  for (const light of baseLights) {
    light.intensity = currentEnv.base * 4200;
  }

  scene.environmentIntensity = currentEnv.envIntensity;
  starMaterial.uniforms.uOpacity.value = currentEnv.stars;
  waterUniforms.uDeep.value.copy(currentEnv.waterDeep);
  waterUniforms.uSky.value.copy(currentEnv.waterSky);
  waterUniforms.uSunColor.value.copy(currentEnv.sunColor);
  waterUniforms.uSunDir.value.copy(currentSunDir);
  waterUniforms.uGlint.value = currentEnv.waterGlint;
  waterUniforms.uTowerGlow.value = currentEnv.waterTower;
  waterUniforms.uTowerColor.value.copy(currentPalette.a);
  waterUniforms.uFogColor.value.copy(currentEnv.fogColor);
  waterUniforms.uFogDensity.value = currentEnv.fogDensity;

  const ringOpacity = clamp(currentEnv.led * 0.78, 0, 1) * (1 - structure * 0.5);
  const columnOpacity = clamp(currentEnv.ledCols * 0.86, 0, 1) * (1 - structure * 0.35);
  for (const visual of ledVisuals) {
    visual.mesh.material.opacity =
      visual.kind === "ring" ? ringOpacity : columnOpacity;
  }

  towerGlassMaterial.uniforms.uOpacity.value =
    (currentEnv.envelope + 0.08) * (1 - structure * 0.94);
  towerGlassMaterial.uniforms.uIntensity.value = 0.62 + currentEnv.led * 0.18;
  towerGlassMaterial.uniforms.uTint.value
    .copy(currentEnv.skyZenith)
    .lerp(currentPalette.b, 0.34);

  glassMaterial.opacity = currentEnv.glass * 0.58 * (1 - structure * 0.55);
  interiorMaterial.opacity = currentEnv.interior * (1 - structure * 0.52);
  trimMaterial.emissiveIntensity = 0.12 + currentEnv.lamps * 0.65;
  goldGlowMaterial.opacity = clamp(0.12 + currentEnv.lamps * 0.72, 0, 1);
  coolGlowMaterial.opacity = clamp(0.2 + currentEnv.interior * 0.58, 0, 1);
  tramGlowMaterial.opacity = clamp(0.18 + currentEnv.tram * 0.62, 0, 1);
  lampGlowMaterial.opacity = clamp(0.06 + currentEnv.lamps * 0.9, 0, 1);
  lampHaloMaterial.opacity = clamp(0.03 + currentEnv.lamps * 0.56, 0, 1);
  baseGlowMaterial.opacity = clamp(0.025 + currentEnv.base * 0.24, 0, 0.45);
  baseHaloMaterial.opacity = clamp(0.015 + currentEnv.led * 0.025, 0, 0.2);
  baseHaloMaterial.color.copy(currentPalette.b);

  const towerLEDGlow = clamp(currentEnv.led * 0.12, 0, 0.44) * (1 - structure * 0.35);
  steelMaterial.emissive.copy(currentPalette.a);
  steelMaterial.emissiveIntensity = towerLEDGlow;
  braceMaterial.emissive.copy(currentPalette.b);
  braceMaterial.emissiveIntensity = towerLEDGlow * 0.68;
  nodeMaterial.emissive.copy(currentPalette.c);
  nodeMaterial.emissiveIntensity = towerLEDGlow * 0.9;
  if (structure > 0.001) {
    steelMaterial.emissive.lerp(structureGlowColor, structure * 0.8);
    braceMaterial.emissive.lerp(structureGlowColor, structure * 0.7);
    nodeMaterial.emissive.lerp(structureGlowColor, structure * 0.7);
    steelMaterial.emissiveIntensity = Math.max(towerLEDGlow, structure * 0.52);
    braceMaterial.emissiveIntensity = Math.max(towerLEDGlow * 0.68, structure * 0.35);
    nodeMaterial.emissiveIntensity = Math.max(towerLEDGlow * 0.9, structure * 0.45);
  }

  cityWindowMaterial.opacity = clamp(currentEnv.windows * 0.95, 0, 1);
  cityBeaconMaterial.opacity = clamp(0.08 + currentEnv.beacons * 0.42, 0, 1);
  riverLightsMaterial.opacity = clamp(0.08 + currentEnv.windows * 0.68, 0, 1);
  carMaterial.opacity = clamp(0.04 + currentEnv.lamps * 0.65, 0, 1);
  moteMaterial.opacity = clamp(currentEnv.dust * 0.9, 0, 1);
  steelDarkMaterial.emissive.copy(structureGlowColor);
  steelDarkMaterial.emissiveIntensity = structure * 0.25;
  if (animated.bridgeCableMaterial) {
    animated.bridgeCableMaterial.opacity = 0.04 + currentEnv.lamps * 0.34;
  }
  if (animated.bridgeLightMaterial) {
    animated.bridgeLightMaterial.opacity = 0.03 + currentEnv.lamps * 0.56;
  }
}

/* -------------------------------------------------------------------------- */
/* Scene animation                                                            */
/* -------------------------------------------------------------------------- */

function updateSceneAnimation() {
  const time = state.elapsed;
  if (time - lastLEDUpdate > 1 / 24) updateLEDVisuals(time);
  skyUniforms.uTime.value = time;
  starMaterial.uniforms.uTime.value = time;
  waterUniforms.uTime.value = time;

  const tramData = bubbleTram.userData;
  const tramSpeed = 0.022;
  for (const capsule of animated.capsules) {
    const angle = capsule.userData.angle + time * tramSpeed;
    const bob = Math.sin(time * 0.72 + capsule.userData.phase) * 0.045;
    capsule.position.set(
      tramData.trackRadiusX * Math.cos(angle),
      454.25 + bob,
      tramData.trackRadiusZ * Math.sin(angle)
    );
    capsule.rotation.y = -angle + Math.PI / 2;
    capsule.rotation.z = Math.sin(time * 0.48 + capsule.userData.phase) * 0.018;
  }

  for (let i = 0; i < animated.elevatorCars.length; i += 1) {
    const car = animated.elevatorCars[i];
    const span = 385;
    const cycle = (time * 17.5 + i * 220) % (span * 2);
    const y = 26 + (cycle < span ? cycle : span * 2 - cycle);
    car.position.y = y;
    const angle = car.userData.angle;
    const radius = car.userData.radius;
    car.position.x = Math.cos(angle) * radius;
    car.position.z = Math.sin(angle) * radius;
  }

  for (const sprite of animated.beacons) {
    const phase = sprite.userData.phase || 0;
    const pulse = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(time * 2.25 + phase), 3);
    sprite.material.opacity = clamp(currentEnv.beacons * pulse, 0, 1);
  }

  if (animated.boats) {
    for (let i = 0; i < animated.boats.length; i += 1) {
      const boat = animated.boats[i];
      const data = boat.userData;
      const drift = Math.sin(time * data.speed * 2.5 + data.phase);
      boat.position.x = data.baseX + drift * (i === 0 ? 210 : 280);
      boat.position.z = data.z + Math.cos(time * data.speed * 1.8 + data.phase) * 14;
      boat.position.y = -0.25 + Math.sin(time * 0.7 + data.phase) * 0.08;
      boat.rotation.y = Math.cos(time * data.speed * 2.5 + data.phase) * 0.06;
    }
  }

  updateCarLights(time);
  motes.rotation.y = -time * 0.0075;
  motes.position.y = Math.sin(time * 0.11) * 0.4;

  const cityPulse = 0.76 + 0.24 * Math.sin(time * 1.2);
  cityBeaconMaterial.opacity =
    clamp(0.08 + currentEnv.beacons * 0.42, 0, 1) * cityPulse;

  sky.position.copy(camera.position);
  stars.position.copy(camera.position);
}

/* -------------------------------------------------------------------------- */
/* Labels and altimeter                                                       */
/* -------------------------------------------------------------------------- */

const spotAnchor = new THREE.Vector3();
const spotProjected = new THREE.Vector3();

function updateSpots() {
  const labelsEnabled =
    state.labels && state.introDone && window.innerWidth > 520;
  if (!labelsEnabled) {
    for (const spot of spots) spot.classList.remove("is-visible");
    return;
  }

  const cameraAngle = Math.atan2(
    camera.position.x - controls.target.x,
    camera.position.z - controls.target.z
  );
  const anchorAngle = cameraAngle - Math.PI / 2 - 0.075;

  for (const spot of spots) {
    const height = Number(spot.dataset.height);
    let rx;
    let rz;
    if (height > 520) {
      rx = 1.25;
      rz = 1.25;
    } else if (height >= 440) {
      rx = 34.2;
      rz = 26.3;
    } else if (height >= 160) {
      const profile = profileAt(height);
      rx = profile.rx + 0.9;
      rz = profile.rz + 0.9;
    } else {
      const profile = profileAt(height);
      rx = profile.rx + 0.9;
      rz = profile.rz + 0.9;
    }

    spotAnchor.set(
      rx * Math.cos(anchorAngle),
      Math.min(height, TOTAL_H - 1),
      rz * Math.sin(anchorAngle)
    );
    spotProjected.copy(spotAnchor).project(camera);

    const x = (spotProjected.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-spotProjected.y * 0.5 + 0.5) * window.innerHeight;
    const inFront = spotProjected.z > -1 && spotProjected.z < 1;
    const insideFrame =
      x > 60 &&
      x < window.innerWidth - 235 &&
      y > 82 &&
      y < window.innerHeight - 108;

    if (inFront && insideFrame) {
      spot.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translateY(-50%)`;
      spot.classList.add("is-visible");
    } else {
      spot.classList.remove("is-visible");
    }
  }
}

function updateHeightHalo(dt) {
  const shouldShow = state.heightScrubbing || state.elapsed < heightHaloPulseUntil;
  const targetOpacity = shouldShow ? 0.72 : 0;
  heightHaloMaterial.opacity = damp(heightHaloMaterial.opacity, targetOpacity, 7, dt);
  heightHaloGroup.visible = heightHaloMaterial.opacity > 0.008;
}

/* -------------------------------------------------------------------------- */
/* UI bindings                                                                */
/* -------------------------------------------------------------------------- */

buildDialTicks();
buildHeightControl();
setTargetPalette("aurora");
setTimeOfDay(18.7, { immediate: true });
updateHeightUI(true);

paletteButtons.forEach((button) => {
  button.addEventListener("click", () => {
    setTargetPalette(button.dataset.palette);
  });
});

viewButtons.forEach((button) => {
  button.addEventListener("click", () => {
    const view = button.dataset.view;
    if (view === "structure") {
      toggleStructureMode();
      return;
    }
    if (state.structure) {
      state.structure = false;
      document.body.classList.remove("structure-mode");
    }
    focusPreset(view);
  });
});

if (exitFollowBtn) {
  exitFollowBtn.addEventListener("click", exitVehicleFollow);
}

if (towerExplodeBtn) {
  towerExplodeBtn.addEventListener("click", toggleTowerExplosion);
}

if (bridgeExplodeBtn) {
  bridgeExplodeBtn.addEventListener("click", toggleBridgeExplosion);
}

if (watchRaceBtn) {
  watchRaceBtn.addEventListener("click", () => {
    setRaceToast(false);
    if (nightRace.active) {
      enterVehicleFollow(raceCars[0]);
    } else {
      focusPreset("traffic");
    }
  });
}

canvas.addEventListener("pointerdown", (event) => {
  if (event.pointerType === "mouse" && event.button !== 0) return;
  vehiclePointerDown = {
    x: event.clientX,
    y: event.clientY,
    time: performance.now(),
    id: event.pointerId,
  };
});

canvas.addEventListener("pointerup", (event) => {
  if (!vehiclePointerDown || vehiclePointerDown.id !== event.pointerId) return;
  const start = vehiclePointerDown;
  vehiclePointerDown = null;
  const moved = Math.hypot(event.clientX - start.x, event.clientY - start.y);
  if (moved <= 7 && performance.now() - start.time <= 650) {
    pickVehicleAt(event.clientX, event.clientY);
  }
});

canvas.addEventListener("pointercancel", () => {
  vehiclePointerDown = null;
});

/* 24H dial interactions ---------------------------------------------------- */

dialHourButtons.forEach((button) => {
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    setTimeOfDay(Number(button.dataset.hour));
  });
});

if (timeNowBtn) {
  timeNowBtn.addEventListener("click", jumpToGuangzhouNow);
}

if (timeDial) {
  timeDial.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (event.target.closest("button")) return;
    const hour = timeFromPointer(event);
    if (hour === null) return;
    event.preventDefault();
    state.userInteracted = true;
    state.timeScrubbing = true;
    timePointerId = event.pointerId;
    timeDial.classList.add("is-scrubbing");
    timeDial.focus({ preventScroll: true });
    timeDial.setPointerCapture?.(event.pointerId);
    beginControlScrub();
    setTimeOfDay(hour);
  });

  timeDial.addEventListener("pointermove", (event) => {
    if (timePointerId !== event.pointerId) return;
    const hour = timeFromPointer(event);
    if (hour === null) return;
    event.preventDefault();
    setTimeOfDay(hour);
  });

  timeDial.addEventListener("pointerup", (event) => finishTimeScrub(event.pointerId));
  timeDial.addEventListener("pointercancel", (event) => finishTimeScrub(event.pointerId));
  timeDial.addEventListener("lostpointercapture", () => finishTimeScrub());

  timeDial.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      const step = (event.deltaY > 0 ? 1 : -1) * 15 / 60;
      setTimeOfDay(state.timeOfDay + step);
    },
    { passive: false }
  );

  timeDial.addEventListener("keydown", (event) => {
    let deltaMinutes = 0;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") deltaMinutes = event.shiftKey ? 60 : 15;
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp") deltaMinutes = event.shiftKey ? -60 : -15;
    else if (event.key === "PageUp") deltaMinutes = 60;
    else if (event.key === "PageDown") deltaMinutes = -60;
    else if (event.key === "Home") {
      event.preventDefault();
      setTimeOfDay(0);
      return;
    } else if (event.key === "End") {
      event.preventDefault();
      setTimeOfDay(23 + 59 / 60);
      return;
    }
    if (deltaMinutes !== 0) {
      event.preventDefault();
      event.stopPropagation();
      setTimeOfDay(state.timeOfDay + deltaMinutes / 60);
    }
  });

  timeDial.addEventListener("dblclick", (event) => {
    if (event.target.closest("button")) return;
    jumpToGuangzhouNow();
  });
}

/* Continuous height rail interactions ------------------------------------ */

if (heightRail) {
  heightRail.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (event.target.closest(".height-tick-btn")) return;
    event.preventDefault();
    state.userInteracted = true;
    state.heightScrubbing = true;
    heightPointerId = event.pointerId;
    heightControl.classList.add("is-scrubbing");
    heightRail.focus({ preventScroll: true });
    heightRail.setPointerCapture?.(event.pointerId);
    beginControlScrub();
    cancelCameraTween();
    setViewHeight(heightFromPointer(event));
  });

  heightRail.addEventListener("pointermove", (event) => {
    if (heightPointerId !== event.pointerId) return;
    event.preventDefault();
    setViewHeight(heightFromPointer(event));
  });

  heightRail.addEventListener("pointerup", (event) => finishHeightScrub(event.pointerId));
  heightRail.addEventListener("pointercancel", (event) => finishHeightScrub(event.pointerId));
  heightRail.addEventListener("lostpointercapture", () => finishHeightScrub());

  heightRail.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      const direction = event.deltaY < 0 ? 1 : -1;
      const step = event.shiftKey ? 25 : 5;
      heightHaloPulseUntil = state.elapsed + 1.1;
      setViewHeight(controls.target.y + direction * step);
    },
    { passive: false }
  );

  heightRail.addEventListener("keydown", (event) => {
    let delta = 0;
    if (event.key === "ArrowUp" || event.key === "ArrowRight") delta = event.shiftKey ? 50 : 5;
    else if (event.key === "ArrowDown" || event.key === "ArrowLeft") delta = event.shiftKey ? -50 : -5;
    else if (event.key === "PageUp") delta = 50;
    else if (event.key === "PageDown") delta = -50;
    else if (event.key === "Home") {
      event.preventDefault();
      event.stopPropagation();
      heightHaloPulseUntil = state.elapsed + 1.15;
      setViewHeight(0);
      return;
    } else if (event.key === "End") {
      event.preventDefault();
      event.stopPropagation();
      heightHaloPulseUntil = state.elapsed + 1.15;
      setViewHeight(TOTAL_H);
      return;
    }
    if (delta !== 0) {
      event.preventDefault();
      event.stopPropagation();
      heightHaloPulseUntil = state.elapsed + 1.15;
      setViewHeight(controls.target.y + delta);
    }
  });
}

orbitToggle.addEventListener("click", () => {
  state.autoRotate = !state.autoRotate;
  controls.autoRotate = state.autoRotate && !tweenState.active && !state.timeScrubbing && !state.heightScrubbing;
  orbitToggle.classList.toggle("is-on", state.autoRotate);
  orbitToggle.setAttribute("aria-pressed", String(state.autoRotate));
});

labelToggle.addEventListener("click", () => {
  state.labels = !state.labels;
  document.body.classList.toggle("hide-labels", !state.labels);
  labelToggle.classList.toggle("is-on", state.labels);
  labelToggle.setAttribute("aria-pressed", String(state.labels));
});

fullscreenBtn.addEventListener("click", () => {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen?.().catch(() => {});
  } else {
    document.exitFullscreen?.().catch(() => {});
  }
});

document.addEventListener("fullscreenchange", () => {
  fullscreenBtn.classList.toggle("is-on", Boolean(document.fullscreenElement));
});

controls.addEventListener("start", () => {
  state.userInteracted = true;
  if (tweenState.active) {
    const wasIntro = tweenState.active.intro;
    tweenState.active = null;
    controls.autoRotate = state.autoRotate;
    if (wasIntro) state.introDone = true;
  }
  if (!state.structure) {
    viewButtons.forEach((button) => button.classList.remove("is-active"));
    state.currentFocus = null;
  }
});

window.addEventListener("resize", () => {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const ratio = Math.min(window.devicePixelRatio || 1, width < 760 ? 1.35 : 1.7);
  renderer.setPixelRatio(ratio);
  renderer.setSize(width, height);
  composer.setPixelRatio(ratio);
  composer.setSize(width, height);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  starMaterial.uniforms.uPixelRatio.value = ratio;
  requestAnimationFrame(() => updateHeightUI(true));
});

canvas.addEventListener("webglcontextlost", (event) => {
  event.preventDefault();
  failScene("WebGL 上下文已丢失，请刷新页面重新加载模型。");
});

window.addEventListener("keydown", (event) => {
  const target = event.target;
  if (
    target instanceof HTMLElement &&
    (target.tagName === "INPUT" ||
      target.tagName === "TEXTAREA" ||
      target.tagName === "BUTTON" ||
      target.id === "timeDial" ||
      target.id === "heightRail")
  ) {
    return;
  }
  if (event.key.toLowerCase() === "r") focusPreset("overview");
  if (event.key.toLowerCase() === "s") toggleStructureMode();
  if (event.key.toLowerCase() === "l") labelToggle.click();
  if (event.key.toLowerCase() === "f") fullscreenBtn.click();
  if (event.key.toLowerCase() === "n") jumpToGuangzhouNow();
  if (event.key === "Escape") {
    exitVehicleFollow();
    if (nightRace.active) stopNightRace({ scheduleNext: true });
  }
  if (event.code === "Space") {
    event.preventDefault();
    orbitToggle.click();
  }
});

/* -------------------------------------------------------------------------- */
/* Boot                                                                       */
/* -------------------------------------------------------------------------- */

const introPosition = new THREE.Vector3(790, 430, 1380);
const introTarget = new THREE.Vector3(0, 305, 0);
camera.position.copy(introPosition);
controls.target.copy(introTarget);
controls.autoRotate = false;
controls.update();

state.structureMix = 0;
updateEnvironmentFrame(30);
updateHeightUI(true);
updateCarLights(0);

try {
  renderer.compile(scene, camera);
} catch (error) {
  window.__APP_ERRORS.push(`Shader precompile warning: ${error}`);
}

const clock = new THREE.Clock();
let frameCount = 0;
let bootStarted = false;

function animate() {
  const delta = clock.getDelta();
  const dt = Math.min(delta, 0.05);
  state.elapsed += dt;

  updateEnvironmentFrame(dt);
  updateSceneAnimation();
  updateExplosionSystems(dt);
  updateTraffic(dt);
  if (state.followedVehicle) {
    updateVehicleFollow(dt);
  } else {
    updateCameraTween(dt);
    controls.update();
  }
  updateHeightUI();
  updateHeightHalo(dt);
  updateSpots();

  composer.render();
  frameCount += 1;

  if (frameCount === 2 && !bootStarted) {
    bootStarted = true;
    revealExperience();
  }
}

function revealExperience() {
  window.__APP_READY = true;
  state.introDone = false;
  setProgress(100, "模型就绪");
  document.body.classList.add("is-ready");

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduceMotion) {
    camera.position.copy(CAMERA_PRESETS.overview.position);
    controls.target.copy(CAMERA_PRESETS.overview.target);
    camera.fov = CAMERA_PRESETS.overview.fov;
    camera.updateProjectionMatrix();
    controls.update();
    updateHeightUI(true);
    state.introDone = true;
    state.autoRotate = false;
    controls.autoRotate = false;
    orbitToggle.classList.remove("is-on");
    orbitToggle.setAttribute("aria-pressed", "false");
    setViewButtonsActive("overview");
  } else {
    window.setTimeout(() => {
      if (!state.introStarted) {
        state.introStarted = true;
        focusPreset("overview", { intro: true, duration: 4.2 });
      }
    }, 320);
  }

  window.setTimeout(() => {
    if (!state.introDone) {
      state.introDone = true;
    }
  }, 5600);
}

window.__CANTON = {
  scene,
  camera,
  renderer,
  composer,
  controls,
  towerGroup,
  bubbleTram,
  state,
  currentEnv,
  targetEnv,
  focusPreset,
  setTimeOfDay,
  setViewHeight,
  jumpToGuangzhouNow,
  setPalette: setTargetPalette,
  enterStructureMode,
  exitStructureMode,
  getErrors: () => window.__APP_ERRORS,
  debug: () => ({
    ready: Boolean(window.__APP_READY),
    errors: window.__APP_ERRORS,
    time: state.timeOfDay,
    phase: state.phase,
    palette: state.palette,
    structure: state.structure,
    camera: camera.position.toArray(),
    target: controls.target.toArray(),
    height: controls.target.y,
    drawCalls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
    points: renderer.info.render.points,
  }),
};

renderer.setAnimationLoop(animate);

setProgress(90, "正在合成晨昏与灯火");


