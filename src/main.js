import './styles.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

import { CAMERA_VIEWS, LIGHT_THEMES, WATER_Y } from './scene/layout.js';
import { createFoliageUniforms } from './shaders/foliageShader.js';
import { buildTerrain } from './scene/terrain.js';
import { createCreekWater } from './scene/water.js';
import { buildKoiSchool } from './scene/koi.js';
import { buildArchitecture } from './scene/architecture.js';
import { buildGardenProps } from './scene/gardenProps.js';
import { buildTreesAndShrubs } from './scene/trees.js';
import { buildGroundFlora } from './scene/groundFlora.js';
import { buildSakuraPetalSystem } from './scene/petals.js';
import { buildAtmosphere } from './scene/atmosphere.js';
import { GardenAmbientAudio } from './audio/ambientAudio.js';

// =========================================================================
// 1. RENDERER, SCENE & CAMERA (Native Hardware MSAA + ACES Filmic)
// =========================================================================
const canvas = document.getElementById('garden-canvas');
const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(pixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const fog = new THREE.FogExp2('#cfd8cb', 0.0155);
scene.fog = fog;

const camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.15, 220);
camera.position.set(...CAMERA_VIEWS.bridge.pos);

const controls = new OrbitControls(camera, canvas);
controls.target.set(...CAMERA_VIEWS.bridge.target);
controls.enableDamping = true;
controls.dampingFactor = 0.055;
controls.maxPolarAngle = Math.PI * 0.475;
controls.minPolarAngle = 0.16;
controls.minDistance = 3.0;
controls.maxDistance = 26.5;
controls.panSpeed = 0.65;
controls.rotateSpeed = 0.62;
controls.zoomSpeed = 0.85;
controls.update();

// =========================================================================
// 2. LIGHTING RIG
// =========================================================================
const hemiLight = new THREE.HemisphereLight('#d2e6ec', '#4a5739', 1.05);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight('#fff3d6', 2.35);
sunLight.position.set(18, 22, 13);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.near = 2;
sunLight.shadow.camera.far = 68;
const dShadow = 21;
sunLight.shadow.camera.left = -dShadow;
sunLight.shadow.camera.right = dShadow;
sunLight.shadow.camera.top = dShadow;
sunLight.shadow.camera.bottom = -dShadow;
sunLight.shadow.bias = -0.00045;
sunLight.shadow.normalBias = 0.025;
scene.add(sunLight);

const fillLight = new THREE.DirectionalLight('#f5dbe2', 0.38);
fillLight.position.set(-14, 10, 16);
scene.add(fillLight);

// =========================================================================
// 3. BUILD GARDEN WORLD
// =========================================================================
const foliageUniforms = createFoliageUniforms();
const terrainUniforms = {
  uTime: foliageUniforms.uTime,
  uSunColor: { value: new THREE.Color('#fff3d6') },
  uCausticIntensity: { value: 1.0 },
};

const atmosphere = buildAtmosphere(pixelRatio);
scene.add(atmosphere.group);

const terrain = buildTerrain(terrainUniforms);
scene.add(terrain.group);

const water = createCreekWater(renderer);
scene.add(water.mesh);

const koiSchool = buildKoiSchool();
scene.add(koiSchool.group);

const architecture = buildArchitecture();
scene.add(architecture.group);

const gardenProps = buildGardenProps();
scene.add(gardenProps.group);

const trees = buildTreesAndShrubs(foliageUniforms);
scene.add(trees.group);

const groundFlora = buildGroundFlora(foliageUniforms);
scene.add(groundFlora.group);

const petals = buildSakuraPetalSystem(trees.petalSpawnZones);
scene.add(petals.group);

const audio = new GardenAmbientAudio();

// =========================================================================
// 4. SMOOTH LIGHTING & ATMOSPHERE THEME ENGINE (晨光 / 黄昏 / 月色)
// =========================================================================
function cloneThemeState(t) {
  return {
    skyZenith: new THREE.Color(t.skyZenith),
    skyMid: new THREE.Color(t.skyMid),
    skyHorizon: new THREE.Color(t.skyHorizon),
    fogColor: new THREE.Color(t.fogColor),
    fogDensity: t.fogDensity,
    sunColor: new THREE.Color(t.sunColor),
    sunIntensity: t.sunIntensity,
    sunPos: new THREE.Vector3(...t.sunPos),
    hemiSky: new THREE.Color(t.hemiSky),
    hemiGround: new THREE.Color(t.hemiGround),
    hemiIntensity: t.hemiIntensity,
    fillColor: new THREE.Color(t.fillColor),
    fillIntensity: t.fillIntensity,
    waterDeep: new THREE.Color(t.waterDeep),
    waterShallow: new THREE.Color(t.waterShallow),
    waterSpec: new THREE.Color(t.waterSpec),
    shojiGlow: t.shojiGlow,
    lanternIntensity: t.lanternIntensity,
    lanternGlow: t.lanternGlow,
    exposure: t.exposure,
    fireflyOpacity: t.fireflyOpacity,
    starOpacity: t.starOpacity,
    moonOpacity: t.moonOpacity,
    sunDiscOpacity: t.sunDiscOpacity,
    sunDiscColor: new THREE.Color(t.sunDiscColor),
    mistOpacity: t.mistOpacity,
    mistColor: new THREE.Color(t.mistColor),
    sssTint: new THREE.Color(t.sssTint),
    sssStrength: t.sssStrength,
  };
}

const curTheme = cloneThemeState(LIGHT_THEMES.morning);
let targetTheme = cloneThemeState(LIGHT_THEMES.morning);

function applyThemeState(st) {
  atmosphere.skyUniforms.uZenithColor.value.copy(st.skyZenith);
  atmosphere.skyUniforms.uMidColor.value.copy(st.skyMid);
  atmosphere.skyUniforms.uHorizonColor.value.copy(st.skyHorizon);
  atmosphere.skyUniforms.uSunDir.value.copy(st.sunPos).normalize();
  atmosphere.skyUniforms.uSunDiscColor.value.copy(st.sunDiscColor);
  atmosphere.skyUniforms.uSunDiscOpacity.value = st.sunDiscOpacity;
  atmosphere.skyUniforms.uMoonOpacity.value = st.moonOpacity;
  atmosphere.starUniforms.uOpacity.value = st.starOpacity;
  atmosphere.fireflyUniforms.uOpacity.value = st.fireflyOpacity;

  fog.color.copy(st.fogColor);
  fog.density = st.fogDensity;

  sunLight.color.copy(st.sunColor);
  sunLight.intensity = st.sunIntensity;
  sunLight.position.copy(st.sunPos);

  hemiLight.color.copy(st.hemiSky);
  hemiLight.groundColor.copy(st.hemiGround);
  hemiLight.intensity = st.hemiIntensity;

  fillLight.color.copy(st.fillColor);
  fillLight.intensity = st.fillIntensity;

  // Water & riverbed caustic lighting sync
  water.uniforms.uSunDir.value.copy(st.sunPos).normalize();
  water.uniforms.uSunColor.value.copy(st.sunColor);
  water.uniforms.uDeepColor.value.copy(st.waterDeep);
  water.uniforms.uShallowColor.value.copy(st.waterShallow);
  water.uniforms.uSpecColor.value.copy(st.waterSpec);
  water.uniforms.uFogColor.value.copy(st.fogColor);
  water.uniforms.uFogDensity.value = st.fogDensity;

  terrainUniforms.uSunColor.value.copy(st.sunColor);
  terrainUniforms.uCausticIntensity.value = Math.max(0.2, st.sunIntensity * 0.45);

  // Foliage backlit SSS sync
  foliageUniforms.uSunDir.value.copy(st.sunPos).normalize();
  foliageUniforms.uSssColor.value.copy(st.sssTint);
  foliageUniforms.uSssStrength.value = st.sssStrength;

  // Distant mountain atmospheric tinting
  terrain.mountainMats[0].color.copy(st.fogColor).multiplyScalar(0.68);
  terrain.mountainMats[1].color.copy(st.fogColor).multiplyScalar(0.80);
  terrain.mountainMats[2].color.copy(st.fogColor).multiplyScalar(0.92);

  // Shoji windows, cottage warm halo & stone lanterns glow
  for (const sm of architecture.shojiMaterials) {
    sm.emissiveIntensity = st.shojiGlow;
  }
  architecture.interiorLight.intensity = st.lanternIntensity * 0.92;
  architecture.pavilionLight.intensity = st.lanternIntensity * 0.52;
  if (architecture.shojiHalo) {
    architecture.shojiHalo.material.opacity = Math.max(0, (st.shojiGlow - 0.2) * 0.16);
  }

  gardenProps.lanternGlowMat.emissiveIntensity = st.lanternGlow;
  for (const l of gardenProps.lanternLights) {
    l.userData.baseIntensity = st.lanternIntensity;
    if (st.lanternIntensity < 0.02) l.intensity = 0;
  }

  // Subtle moonlight petal readability
  petals.petalMat.emissiveIntensity = st.moonOpacity > 0.4 ? 0.24 : 0.14;
  renderer.toneMappingExposure = st.exposure;
}

function lerpTheme(dt) {
  const k = 1 - Math.exp(-dt * 2.6);
  curTheme.skyZenith.lerp(targetTheme.skyZenith, k);
  curTheme.skyMid.lerp(targetTheme.skyMid, k);
  curTheme.skyHorizon.lerp(targetTheme.skyHorizon, k);
  curTheme.fogColor.lerp(targetTheme.fogColor, k);
  curTheme.fogDensity += (targetTheme.fogDensity - curTheme.fogDensity) * k;
  curTheme.sunColor.lerp(targetTheme.sunColor, k);
  curTheme.sunIntensity += (targetTheme.sunIntensity - curTheme.sunIntensity) * k;
  curTheme.sunPos.lerp(targetTheme.sunPos, k);
  curTheme.hemiSky.lerp(targetTheme.hemiSky, k);
  curTheme.hemiGround.lerp(targetTheme.hemiGround, k);
  curTheme.hemiIntensity += (targetTheme.hemiIntensity - curTheme.hemiIntensity) * k;
  curTheme.fillColor.lerp(targetTheme.fillColor, k);
  curTheme.fillIntensity += (targetTheme.fillIntensity - curTheme.fillIntensity) * k;
  curTheme.waterDeep.lerp(targetTheme.waterDeep, k);
  curTheme.waterShallow.lerp(targetTheme.waterShallow, k);
  curTheme.waterSpec.lerp(targetTheme.waterSpec, k);
  curTheme.shojiGlow += (targetTheme.shojiGlow - curTheme.shojiGlow) * k;
  curTheme.lanternIntensity += (targetTheme.lanternIntensity - curTheme.lanternIntensity) * k;
  curTheme.lanternGlow += (targetTheme.lanternGlow - curTheme.lanternGlow) * k;
  curTheme.exposure += (targetTheme.exposure - curTheme.exposure) * k;
  curTheme.fireflyOpacity += (targetTheme.fireflyOpacity - curTheme.fireflyOpacity) * k;
  curTheme.starOpacity += (targetTheme.starOpacity - curTheme.starOpacity) * k;
  curTheme.moonOpacity += (targetTheme.moonOpacity - curTheme.moonOpacity) * k;
  curTheme.sunDiscOpacity += (targetTheme.sunDiscOpacity - curTheme.sunDiscOpacity) * k;
  curTheme.sunDiscColor.lerp(targetTheme.sunDiscColor, k);
  curTheme.mistOpacity += (targetTheme.mistOpacity - curTheme.mistOpacity) * k;
  curTheme.mistColor.lerp(targetTheme.mistColor, k);
  curTheme.sssTint.lerp(targetTheme.sssTint, k);
  curTheme.sssStrength += (targetTheme.sssStrength - curTheme.sssStrength) * k;

  applyThemeState(curTheme);
}

applyThemeState(curTheme);

// =========================================================================
// 5. CAMERA PRESET FLY-TO, INTERACTIVE WATER RIPPLES & UI BINDINGS
// =========================================================================
let camAnim = null;
let userInteracting = false;
let gentleDriftEnabled = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let windStrength = 1.0;
let petalDensity = 1.0;

const viewButtons = Array.from(document.querySelectorAll('.view-buttons .pill-btn'));
const lightButtons = Array.from(document.querySelectorAll('.light-buttons .pill-btn'));
const timeCaptionText = document.getElementById('time-caption-text');

function setActiveViewButton(viewId) {
  for (const btn of viewButtons) {
    const active = btn.dataset.view === viewId;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
}

function flyToView(viewId) {
  const preset = CAMERA_VIEWS[viewId];
  if (!preset) return;
  setActiveViewButton(viewId);
  camAnim = {
    startPos: camera.position.clone(),
    endPos: new THREE.Vector3(...preset.pos),
    startTarget: controls.target.clone(),
    endTarget: new THREE.Vector3(...preset.target),
    elapsed: 0,
    duration: 1.45,
  };
}

function setLightingMode(modeId) {
  const theme = LIGHT_THEMES[modeId];
  if (!theme) return;
  targetTheme = cloneThemeState(theme);
  timeCaptionText.textContent = theme.caption;
  audio.setMode(modeId);

  for (const btn of lightButtons) {
    const active = btn.dataset.light === modeId;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
}

viewButtons.forEach((btn) => {
  btn.addEventListener('click', () => flyToView(btn.dataset.view));
});

lightButtons.forEach((btn) => {
  btn.addEventListener('click', () => setLightingMode(btn.dataset.light));
});

controls.addEventListener('start', () => {
  userInteracting = true;
  camAnim = null;
  setActiveViewButton(null);
});
controls.addEventListener('end', () => {
  userInteracting = false;
});

// Top Action Buttons: Atmosphere Tune Panel, Audio, Fullscreen
const btnTune = document.getElementById('btn-tune');
const tunePanel = document.getElementById('tune-panel');
const btnSound = document.getElementById('btn-sound');
const btnFullscreen = document.getElementById('btn-fullscreen');

btnTune.addEventListener('click', () => {
  const open = tunePanel.hidden;
  tunePanel.hidden = !open;
  btnTune.setAttribute('aria-expanded', open ? 'true' : 'false');
});

document.addEventListener('pointerdown', (e) => {
  if (!tunePanel.hidden && !tunePanel.contains(e.target) && !btnTune.contains(e.target)) {
    tunePanel.hidden = true;
    btnTune.setAttribute('aria-expanded', 'false');
  }
});

btnSound.addEventListener('click', async () => {
  const on = await audio.toggle();
  btnSound.setAttribute('aria-pressed', on ? 'true' : 'false');
  btnSound.setAttribute('aria-label', on ? '关闭庭院环境音' : '开启庭院环境音');
});

btnFullscreen.addEventListener('click', async () => {
  try {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen();
      btnFullscreen.setAttribute('aria-pressed', 'true');
    } else {
      await document.exitFullscreen();
      btnFullscreen.setAttribute('aria-pressed', 'false');
    }
  } catch {
    // Fullscreen may be blocked in embedded previews
  }
});

// Sliders inside Atmosphere Tuning Panel
const sliderWind = document.getElementById('slider-wind');
const valWind = document.getElementById('val-wind');
const sliderPetals = document.getElementById('slider-petals');
const valPetals = document.getElementById('val-petals');
const toggleDrift = document.getElementById('toggle-drift');
toggleDrift.checked = gentleDriftEnabled;

function describeWind(v) {
  if (v < 0.25) return '静谧';
  if (v < 0.85) return '轻风';
  if (v < 1.45) return '微风';
  if (v < 1.95) return '和风';
  return '樱吹雪';
}
function describePetals(v) {
  if (v < 0.6) return '疏落';
  if (v < 1.25) return '适中';
  if (v < 1.65) return '纷飞';
  return '繁花如雪';
}

sliderWind.addEventListener('input', () => {
  windStrength = parseFloat(sliderWind.value);
  valWind.textContent = describeWind(windStrength);
  foliageUniforms.uWindStrength.value = windStrength;
  water.uniforms.uWindStrength.value = windStrength;
  audio.setWind(windStrength);
});

sliderPetals.addEventListener('input', () => {
  petalDensity = parseFloat(sliderPetals.value);
  valPetals.textContent = describePetals(petalDensity);
});

toggleDrift.addEventListener('change', () => {
  gentleDriftEnabled = toggleDrift.checked;
});

// Interactive Water Ripple Clicking (distinguishes clean click from orbit drag)
const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2();
const waterPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -WATER_Y);
const hitPoint = new THREE.Vector3();
let downPos = { x: 0, y: 0 };

canvas.addEventListener('pointerdown', (e) => {
  downPos = { x: e.clientX, y: e.clientY };
});

canvas.addEventListener('pointerup', (e) => {
  const moved = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
  if (moved > 7) return;

  const rect = canvas.getBoundingClientRect();
  pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

  raycaster.setFromCamera(pointerNDC, camera);
  const hits = raycaster.intersectObject(water.mesh, false);
  if (hits.length > 0) {
    const pt = hits[0].point;
    water.addRipple(pt.x, pt.z, 1.15);
    koiSchool.attractTo(pt.x, pt.z);
    audio.playRipplePlink();
  } else if (raycaster.ray.intersectPlane(waterPlane, hitPoint)) {
    if (Math.abs(hitPoint.x) < 6 && hitPoint.z > -18 && hitPoint.z < 14) {
      water.addRipple(hitPoint.x, hitPoint.z, 0.9);
      koiSchool.attractTo(hitPoint.x, hitPoint.z);
      audio.playRipplePlink();
    }
  }
});

// Keyboard accessibility: Arrow keys orbit, +/- zoom, 1-6 camera presets
const viewKeys = ['bridge', 'sakura', 'koi', 'pavilion', 'cottage', 'overview'];
window.addEventListener('keydown', (e) => {
  if (e.target && e.target.tagName === 'INPUT') return;
  if (e.key >= '1' && e.key <= '6') {
    flyToView(viewKeys[Number(e.key) - 1]);
    return;
  }
  const offset = camera.position.clone().sub(controls.target);
  const sph = new THREE.Spherical().setFromVector3(offset);
  let handled = false;
  if (e.key === 'ArrowLeft') { sph.theta -= 0.08; handled = true; }
  if (e.key === 'ArrowRight') { sph.theta += 0.08; handled = true; }
  if (e.key === 'ArrowUp') { sph.phi = Math.max(controls.minPolarAngle, sph.phi - 0.06); handled = true; }
  if (e.key === 'ArrowDown') { sph.phi = Math.min(controls.maxPolarAngle, sph.phi + 0.06); handled = true; }
  if (e.key === '+' || e.key === '=') { sph.radius = Math.max(controls.minDistance, sph.radius * 0.92); handled = true; }
  if (e.key === '-' || e.key === '_') { sph.radius = Math.min(controls.maxDistance, sph.radius * 1.08); handled = true; }
  if (handled) {
    camAnim = null;
    setActiveViewButton(null);
    offset.setFromSpherical(sph);
    camera.position.copy(controls.target).add(offset);
    controls.update();
  }
});

// Window Resize Handling
window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
});

// =========================================================================
// 6. MAIN ANIMATION LOOP
// =========================================================================
let startMs = performance.now();
let lastMs = startMs;
let firstFrameDone = false;
let frameCount = 0;

function animate(nowMs) {
  requestAnimationFrame(animate);

  const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
  lastMs = nowMs;
  const elapsed = (nowMs - startMs) / 1000;
  frameCount++;

  // Update shared shader clocks
  foliageUniforms.uTime.value = elapsed;
  water.uniforms.uTime.value = elapsed;

  // Smooth lighting & mood crossfading
  lerpTheme(dt);

  // Camera preset fly-to transition (smooth cubic ease-out)
  if (camAnim) {
    camAnim.elapsed += dt;
    const t = Math.min(1, camAnim.elapsed / camAnim.duration);
    const ease = 1 - Math.pow(1 - t, 3);
    camera.position.lerpVectors(camAnim.startPos, camAnim.endPos, ease);
    controls.target.lerpVectors(camAnim.startTarget, camAnim.endTarget, ease);
    if (t >= 1) camAnim = null;
  } else if (gentleDriftEnabled && !userInteracting) {
    const driftSpeed = 0.00022;
    const offset = camera.position.clone().sub(controls.target);
    const angle = Math.sin(elapsed * 0.14) * driftSpeed;
    offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), angle);
    camera.position.copy(controls.target).add(offset);
  }

  controls.update();
  if (camera.position.y < 0.72) camera.position.y = 0.72;

  // Animate living garden elements
  koiSchool.update(dt, elapsed);
  groundFlora.update(elapsed);
  architecture.update(elapsed);
  gardenProps.update(elapsed, (wx, wz) => {
    water.addRipple(wx, wz, 0.75);
    audio.playBambooKnock();
  });
  petals.update(dt, elapsed, windStrength, petalDensity);
  atmosphere.update(elapsed, curTheme.mistColor, curTheme.mistOpacity);

  // Real-time planar water reflection pass
  water.updateReflection(scene, camera);

  // Crisp hardware-MSAA ACES Filmic main render pass
  renderer.render(scene, camera);

  if (!firstFrameDone && frameCount >= 2) {
    firstFrameDone = true;
    const veil = document.getElementById('loading-veil');
    if (veil) veil.classList.add('is-hidden');
  }
}

requestAnimationFrame(animate);
