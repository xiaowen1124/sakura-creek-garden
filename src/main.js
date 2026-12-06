import './styles.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

import {
  CAMERA_VIEWS,
  LIGHT_THEMES,
  SEASON_PRESETS,
  WATER_Y,
  WEATHER_PRESETS,
  getTerrainHeight,
} from './scene/layout.js';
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
import { buildVolumetricClouds } from './scene/clouds.js';
import { buildWeatherSystem } from './scene/weather.js';
import { buildGardenCharacters } from './characters/gardenCharacters.js';
import { buildGardenWildlife } from './scene/wildlife.js';
import { buildVegetableGarden } from './scene/vegetableGarden.js';
import { buildWoodlandPlayground } from './scene/playground.js';
import { buildLawnPets } from './scene/pets.js';
import { buildWalkinHouse } from './scene/walkinHouse.js';
import { buildSeasonalOrchard } from './scene/orchard.js';
import { GardenAmbientAudio } from './audio/ambientAudio.js';

// =========================================================================
// 1. RENDERER, SCENE & CAMERA (Native Hardware MSAA + ACES Filmic)
// =========================================================================
const canvas = document.getElementById('garden-canvas');
const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(pixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const fog = new THREE.FogExp2('#cfd8cb', 0.0155);
scene.fog = fog;

const camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.15, 340);
camera.position.set(...CAMERA_VIEWS.bridge.pos);

const controls = new OrbitControls(camera, canvas);
controls.target.set(...CAMERA_VIEWS.bridge.target);
controls.enableDamping = true;
controls.dampingFactor = 0.055;
controls.maxPolarAngle = Math.PI * 0.475;
controls.minPolarAngle = 0.14;
controls.minDistance = 1.4;
controls.maxDistance = 78.0;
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
sunLight.shadow.mapSize.set(1536, 1536);
sunLight.shadow.camera.near = 2;
sunLight.shadow.camera.far = 136;
const dShadow = 52;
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

// Single smart roaming warm accent PointLight serving Tea Pavilion, Playground, Veg Garden & House Porch at Dusk/Night!
// Keeps total global PointLights at 5 instead of 12 (cutting PBR fragment light loops by 58% across every pixel!).
const roamingAccentLight = new THREE.PointLight('#ffae4c', 0, 15.0, 1.5);
scene.add(roamingAccentLight);
const accentLanternAnchors = [
  new THREE.Vector3(7.45, 3.15, 0.35),   // Tea Pavilion
  new THREE.Vector3(-24.5, 5.65, 3.5),   // Woodland Playground
  new THREE.Vector3(23.55, 4.75, 2.45),  // Vegetable Garden Gate
  new THREE.Vector3(-25.8, 5.45, -8.1),  // Walk-in House Porch
];

// =========================================================================
// 3. BUILD GARDEN WORLD (WITH CLOUDS, WEATHER & FOUR SEASONS)
// =========================================================================
const foliageUniforms = createFoliageUniforms();
const envUniforms = {
  uSnowAmount: { value: 0.0 },
  uSnowColor: { value: new THREE.Color('#eef4fb') },
};
const terrainUniforms = {
  uTime: foliageUniforms.uTime,
  uSunColor: { value: new THREE.Color('#fff3d6') },
  uCausticIntensity: { value: 1.0 },
};

const atmosphere = buildAtmosphere(pixelRatio);
scene.add(atmosphere.group);

const clouds = buildVolumetricClouds();
scene.add(clouds.mesh);

const terrain = buildTerrain(terrainUniforms, envUniforms);
scene.add(terrain.group);

const water = createCreekWater(renderer);
scene.add(water.mesh);

const koiSchool = buildKoiSchool();
scene.add(koiSchool.group);

const architecture = buildArchitecture(envUniforms);
scene.add(architecture.group);

const gardenProps = buildGardenProps(envUniforms);
scene.add(gardenProps.group);

const trees = buildTreesAndShrubs(foliageUniforms, envUniforms);
scene.add(trees.group);

const groundFlora = buildGroundFlora(foliageUniforms);
scene.add(groundFlora.group);

const petals = buildSakuraPetalSystem(trees.petalSpawnZones);
scene.add(petals.group);

const weatherFx = buildWeatherSystem(pixelRatio);
scene.add(weatherFx.group);

const vegGarden = buildVegetableGarden(envUniforms);
scene.add(vegGarden.group);

const playground = buildWoodlandPlayground(envUniforms);
scene.add(playground.group);

const gardenBears = buildGardenCharacters({ playground });
scene.add(gardenBears.group);

const wildlife = buildGardenWildlife({
  lilyPadAnchors: groundFlora.lilyPadAnchors,
  boulderPerches: gardenProps.boulderPerches,
  lanternPerches: gardenProps.lanternPerches,
  branchPerches: trees.branchPerches,
  bloomShrubs: trees.bloomShrubs,
});
scene.add(wildlife.group);

const lawnPets = buildLawnPets();
scene.add(lawnPets.group);

const walkinHouse = buildWalkinHouse(envUniforms);
scene.add(walkinHouse.group);

const orchard = buildSeasonalOrchard(foliageUniforms, envUniforms);
scene.add(orchard.group);

// Objects temporarily hidden during wavy planar creek reflection pass (invisible in creek mirror -> >90% faster!)
const reflectionHideList = [
  wildlife.group,
  weatherFx.group,
  vegGarden.group,
  playground.group,
  orchard.group,
  lawnPets.group,
  walkinHouse.interiorGroup,
  groundFlora.grassInst,
  groundFlora.flowerStemInst,
  groundFlora.flowerPetalInst,
  ...gardenBears.furShellGroups,
];

const audio = new GardenAmbientAudio();

// =========================================================================
// 4. COMPOSITE ENVIRONMENT ENGINE (TIME × SEASON × WEATHER)
// =========================================================================
let activeLightId = 'morning';
let activeSeasonId = 'spring';
let activeWeatherId = 'clear';
let userWind = 1.0;
let userPetalDensity = 1.0;
let userCloudScale = 1.0;

function computeTargetEnv(lightId, seasonId, weatherId) {
  const lt = LIGHT_THEMES[lightId];
  const sn = SEASON_PRESETS[seasonId];
  const wt = WEATHER_PRESETS[weatherId];

  const skyHue = new THREE.Color(sn.skyHueTint);
  const fogTint = new THREE.Color(sn.fogTint);
  const overcastGrey = new THREE.Color(lightId === 'night' ? '#253145' : lightId === 'dusk' ? '#79686e' : '#9eabac');

  const skyZenith = new THREE.Color(lt.skyZenith).multiply(skyHue).lerp(overcastGrey, wt.fogGreyBlend * 0.72);
  const skyMid = new THREE.Color(lt.skyMid).multiply(skyHue).lerp(overcastGrey, wt.fogGreyBlend * 0.65);
  const skyHorizon = new THREE.Color(lt.skyHorizon).multiply(fogTint).lerp(overcastGrey, wt.fogGreyBlend * 0.55);
  const fogColor = new THREE.Color(lt.fogColor).multiply(fogTint).lerp(overcastGrey, wt.fogGreyBlend * 0.62);

  // Cloud lighting adapts authentically to morning ivory, dusk alpenglow, night silver-indigo & rain storm darkening
  const cloudTop = new THREE.Color(
    lightId === 'morning' ? '#fdfaf3' : lightId === 'dusk' ? '#ffd0a6' : '#587096'
  ).lerp(new THREE.Color(lightId === 'night' ? '#29354a' : '#859096'), wt.cloudDarkness);

  const cloudBottom = new THREE.Color(
    lightId === 'morning' ? '#b8c6c9' : lightId === 'dusk' ? '#8c697a' : '#25344f'
  ).lerp(new THREE.Color(lightId === 'night' ? '#172032' : '#56626a'), wt.cloudDarkness);

  const cloudRim = new THREE.Color(
    lightId === 'morning' ? '#fff7e0' : lightId === 'dusk' ? '#ffae70' : '#a8c4ef'
  ).multiplyScalar(Math.max(0.25, 1.0 - wt.cloudDarkness * 1.1));

  // Snow accumulation: full winter blanket (1.0), or gentle romantic dusting if user turns on Snow in Spring/Autumn
  const snowAmount = Math.min(1.0, Math.max(sn.snowAmount, wt.extraSnowDust));
  const snowColor = new THREE.Color(
    lightId === 'morning' ? '#f1f6fc' : lightId === 'dusk' ? '#edd9d0' : '#b7cbe4'
  );

  const precipTint = new THREE.Color(
    lightId === 'morning' ? '#eef5f8' : lightId === 'dusk' ? '#f5d4c2' : '#b8d0ee'
  );

  // Celestial visibility dimmed naturally behind heavy rain/snow clouds
  const skyClearFactor = Math.max(0.12, 1.0 - wt.cloudDarkness * 1.65 - (wt.snowStrength * 0.65));

  return {
    skyZenith,
    skyMid,
    skyHorizon,
    fogColor,
    fogDensity: lt.fogDensity * wt.fogMult,
    sunColor: new THREE.Color(lt.sunColor),
    sunIntensity: lt.sunIntensity * wt.sunMult,
    sunPos: new THREE.Vector3(...lt.sunPos),
    hemiSky: new THREE.Color(lt.hemiSky).lerp(overcastGrey, wt.fogGreyBlend * 0.4),
    hemiGround: new THREE.Color(lt.hemiGround).lerp(new THREE.Color('#8e9baa'), snowAmount * 0.45),
    hemiIntensity: lt.hemiIntensity * wt.hemiMult,
    fillColor: new THREE.Color(lt.fillColor),
    fillIntensity: lt.fillIntensity,
    waterDeep: new THREE.Color(lt.waterDeep),
    waterShallow: new THREE.Color(lt.waterShallow),
    waterSpec: new THREE.Color(lt.waterSpec),
    shojiGlow: lt.shojiGlow + (wt.rainStrength * 0.35) + (sn.snowAmount * 0.25),
    lanternIntensity: lt.lanternIntensity + (wt.rainStrength * 0.65) + (sn.snowAmount * 0.45),
    lanternGlow: lt.lanternGlow + (wt.rainStrength * 0.32) + (sn.snowAmount * 0.25),
    exposure: lt.exposure * (1.0 - wt.cloudDarkness * 0.08),
    fireflyOpacity: lt.fireflyOpacity * sn.fireflyBoost * (1.0 - wt.rainStrength * 0.85),
    starOpacity: lt.starOpacity * skyClearFactor,
    moonOpacity: lt.moonOpacity * Math.max(0.22, skyClearFactor),
    sunDiscOpacity: lt.sunDiscOpacity * skyClearFactor,
    sunDiscColor: new THREE.Color(lt.sunDiscColor),
    mistOpacity: Math.min(0.62, lt.mistOpacity + wt.mistBonus),
    mistColor: new THREE.Color(lt.mistColor).multiply(fogTint).lerp(overcastGrey, wt.fogGreyBlend * 0.5),
    sssTint: new THREE.Color(sn.sssOverride || lt.sssTint),
    sssStrength: lt.sssStrength * Math.max(0.45, wt.sunMult),
    cloudTop,
    cloudBottom,
    cloudRim,
    cloudOpacity: wt.cloudOpacity,
    cloudCoverage: wt.cloudCoverage,
    rainStrength: wt.rainStrength,
    snowStrength: wt.snowStrength,
    snowAmount,
    snowColor,
    precipTint,
    windBonus: wt.windBonus,
    terrainTint: new THREE.Color(sn.terrainTint),
    grassTint: new THREE.Color(sn.grassTint),
    fernTint: new THREE.Color(sn.fernTint),
    sakuraTint: new THREE.Color(sn.sakuraTint),
    mapleTint: new THREE.Color(sn.mapleTint),
    pineTint: new THREE.Color(sn.pineTint),
    shrubTint: new THREE.Color(sn.shrubTint),
    lilyPadScale: sn.lilyPadScale,
    lilyBloomVisible: sn.lilyBloomVisible,
  };
}

const curEnv = computeTargetEnv(activeLightId, activeSeasonId, activeWeatherId);
let targetEnv = computeTargetEnv(activeLightId, activeSeasonId, activeWeatherId);
let envDirty = true;
const _tmpMountainBase = new THREE.Color();

function applyEnvState(st) {
  atmosphere.skyUniforms.uZenithColor.value.copy(st.skyZenith);
  atmosphere.skyUniforms.uMidColor.value.copy(st.skyMid);
  atmosphere.skyUniforms.uHorizonColor.value.copy(st.skyHorizon);
  atmosphere.skyUniforms.uSunDir.value.copy(st.sunPos).normalize();
  atmosphere.skyUniforms.uSunDiscColor.value.copy(st.sunDiscColor);
  atmosphere.skyUniforms.uSunDiscOpacity.value = st.sunDiscOpacity;
  atmosphere.skyUniforms.uMoonOpacity.value = st.moonOpacity;
  atmosphere.starUniforms.uOpacity.value = st.starOpacity;
  atmosphere.fireflyUniforms.uOpacity.value = st.fireflyOpacity;

  // Volumetric 3D Clouds
  clouds.uniforms.uTopColor.value.copy(st.cloudTop);
  clouds.uniforms.uBottomColor.value.copy(st.cloudBottom);
  clouds.uniforms.uRimColor.value.copy(st.cloudRim);
  clouds.uniforms.uSunDir.value.copy(st.sunPos).normalize();
  clouds.uniforms.uFogColor.value.copy(st.fogColor);
  clouds.uniforms.uOpacity.value = st.cloudOpacity * Math.min(1.15, userCloudScale);
  clouds.uniforms.uCoverage.value = Math.min(1.1, st.cloudCoverage * userCloudScale);
  clouds.mesh.visible = userCloudScale > 0.02;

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

  // Water & riverbed caustics + raindrop ripple dimples
  water.uniforms.uSunDir.value.copy(st.sunPos).normalize();
  water.uniforms.uSunColor.value.copy(st.sunColor);
  water.uniforms.uDeepColor.value.copy(st.waterDeep);
  water.uniforms.uShallowColor.value.copy(st.waterShallow);
  water.uniforms.uSpecColor.value.copy(st.waterSpec);
  water.uniforms.uFogColor.value.copy(st.fogColor);
  water.uniforms.uFogDensity.value = st.fogDensity;
  water.uniforms.uRainStrength.value = st.rainStrength;

  terrainUniforms.uSunColor.value.copy(st.sunColor);
  terrainUniforms.uCausticIntensity.value = Math.max(0.12, st.sunIntensity * 0.45 * (1.0 - st.rainStrength * 0.65));

  // Shared snow accumulation across terrain, roofs, bridge, stones, lanterns & tree branches
  envUniforms.uSnowAmount.value = st.snowAmount;
  envUniforms.uSnowColor.value.copy(st.snowColor);

  // Seasonal material tinting
  terrain.terrainMat.color.copy(st.terrainTint);
  trees.applySeasonalTints(st.sakuraTint, st.mapleTint, st.pineTint, st.shrubTint);
  groundFlora.applySeasonState(st.grassTint, st.fernTint, st.lilyPadScale, st.lilyBloomVisible, st.snowAmount);

  // Foliage backlit SSS sync
  foliageUniforms.uSunDir.value.copy(st.sunPos).normalize();
  foliageUniforms.uSssColor.value.copy(st.sssTint);
  foliageUniforms.uSssStrength.value = st.sssStrength;

  // Distant mountain atmospheric tinting (dusted pale in Winter snow)
  _tmpMountainBase.copy(st.fogColor).lerp(st.snowColor, st.snowAmount * 0.32);
  terrain.mountainMats[0].color.copy(_tmpMountainBase).multiplyScalar(0.68);
  terrain.mountainMats[1].color.copy(_tmpMountainBase).multiplyScalar(0.80);
  terrain.mountainMats[2].color.copy(_tmpMountainBase).multiplyScalar(0.92);

  // Shoji windows, warm veranda halo & Yukimi-doro stone lanterns glow
  for (const sm of architecture.shojiMaterials) {
    sm.emissiveIntensity = st.shojiGlow;
  }
  architecture.interiorLight.intensity = st.lanternIntensity * 0.92;
  if (architecture.shojiHalo) {
    architecture.shojiHalo.material.opacity = Math.max(0, (st.shojiGlow - 0.2) * 0.16);
  }

  gardenProps.lanternGlowMat.emissiveIntensity = st.lanternGlow;
  for (const l of gardenProps.lanternLights) {
    l.userData.baseIntensity = st.lanternIntensity;
    if (st.lanternIntensity < 0.02) l.intensity = 0;
  }

  petals.petalMat.emissiveIntensity = st.moonOpacity > 0.4 ? 0.24 : 0.14;
  gardenBears.updateLighting(sunLight.position, st.sunColor, st.hemiSky, st.fogColor, st.fogDensity);
  renderer.toneMappingExposure = st.exposure;
}

const ENV_COLOR_KEYS = [
  'skyZenith', 'skyMid', 'skyHorizon', 'fogColor', 'sunColor', 'hemiSky', 'hemiGround',
  'fillColor', 'waterDeep', 'waterShallow', 'waterSpec', 'sunDiscColor', 'mistColor',
  'sssTint', 'cloudTop', 'cloudBottom', 'cloudRim', 'snowColor', 'precipTint',
  'terrainTint', 'grassTint', 'fernTint', 'sakuraTint', 'mapleTint', 'pineTint', 'shrubTint',
];
const ENV_NUM_KEYS = [
  'fogDensity', 'sunIntensity', 'hemiIntensity', 'fillIntensity', 'shojiGlow',
  'lanternIntensity', 'lanternGlow', 'exposure', 'fireflyOpacity', 'starOpacity',
  'moonOpacity', 'sunDiscOpacity', 'mistOpacity', 'sssStrength', 'cloudOpacity',
  'cloudCoverage', 'rainStrength', 'snowStrength', 'snowAmount', 'windBonus', 'lilyPadScale',
];

function lerpEnv(dt) {
  if (!envDirty) return;
  const k = 1 - Math.exp(-dt * 2.4);
  let maxDiff = 0;

  for (let i = 0; i < ENV_COLOR_KEYS.length; i++) {
    const key = ENV_COLOR_KEYS[i];
    const c = curEnv[key];
    const t = targetEnv[key];
    const d = Math.abs(c.r - t.r) + Math.abs(c.g - t.g) + Math.abs(c.b - t.b);
    if (d > maxDiff) maxDiff = d;
    c.lerp(t, k);
  }
  const sunDiff = curEnv.sunPos.distanceTo(targetEnv.sunPos);
  if (sunDiff > maxDiff) maxDiff = sunDiff;
  curEnv.sunPos.lerp(targetEnv.sunPos, k);

  for (let i = 0; i < ENV_NUM_KEYS.length; i++) {
    const key = ENV_NUM_KEYS[i];
    const d = Math.abs(targetEnv[key] - curEnv[key]);
    if (d > maxDiff) maxDiff = d;
    curEnv[key] += (targetEnv[key] - curEnv[key]) * k;
  }
  curEnv.lilyBloomVisible = targetEnv.lilyBloomVisible;

  if (maxDiff < 0.0012) {
    for (let i = 0; i < ENV_COLOR_KEYS.length; i++) curEnv[ENV_COLOR_KEYS[i]].copy(targetEnv[ENV_COLOR_KEYS[i]]);
    curEnv.sunPos.copy(targetEnv.sunPos);
    for (let i = 0; i < ENV_NUM_KEYS.length; i++) curEnv[ENV_NUM_KEYS[i]] = targetEnv[ENV_NUM_KEYS[i]];
    envDirty = false;
  }

  applyEnvState(curEnv);
}

applyEnvState(curEnv);
envDirty = false;

// =========================================================================
// 5. CAMERA PRESET FLY-TO, SEASON / WEATHER / LIGHTING & UI BINDINGS
// =========================================================================
let camAnim = null;
let userInteracting = false;
let gentleDriftEnabled = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const viewButtons = Array.from(document.querySelectorAll('.view-buttons .pill-btn'));
const lightButtons = Array.from(document.querySelectorAll('.light-buttons .pill-btn'));
const seasonButtons = Array.from(document.querySelectorAll('.season-buttons .pill-btn'));
const weatherButtons = Array.from(document.querySelectorAll('.weather-buttons .pill-btn'));
const timeCaptionText = document.getElementById('time-caption-text');
const gardenTitleEl = document.getElementById('garden-title');
const gardenSubtitleEl = document.getElementById('garden-subtitle');

function updatePoeticHeader() {
  const sn = SEASON_PRESETS[activeSeasonId];
  const wt = WEATHER_PRESETS[activeWeatherId];
  const timeWord = activeLightId === 'morning' ? '晨光' : activeLightId === 'dusk' ? '暮色' : '月光';
  const periodWord = activeLightId === 'night' ? sn.nightWord : sn.dayWord;
  timeCaptionText.textContent = `${periodWord} · ${timeWord}${wt.captionSuffix}`;
  gardenTitleEl.textContent = sn.titleZh;
  gardenSubtitleEl.textContent = sn.titleEn;
}

function refreshTargetEnv() {
  targetEnv = computeTargetEnv(activeLightId, activeSeasonId, activeWeatherId);
  envDirty = true;
  updatePoeticHeader();
  audio.setMode(activeLightId);
  audio.setRain(WEATHER_PRESETS[activeWeatherId].rainStrength);
}

function setActiveGroupButton(buttons, dataKey, activeVal) {
  for (const btn of buttons) {
    const active = btn.dataset[dataKey] === activeVal;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
}

const houseTourBar = document.getElementById('house-tour-bar');
const houseRoomButtons = Array.from(document.querySelectorAll('#house-tour-bar [data-room]'));
let activeHouseRoom = null;

function setHouseTourVisible(show, activeRoom = null) {
  if (!houseTourBar) return;
  houseTourBar.hidden = !show;
  activeHouseRoom = activeRoom;
  for (const btn of houseRoomButtons) {
    const active = btn.dataset.room === activeRoom;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
}

function flyToHouseRoom(roomId) {
  const rv = walkinHouse.roomViews[roomId];
  if (!rv) return;
  const goingInside = roomId !== 'exterior';
  walkinHouse.setDoorOpen(goingInside);
  setActiveGroupButton(viewButtons, 'view', 'house');
  setHouseTourVisible(true, roomId);
  controls.minDistance = goingInside ? 0.55 : 1.4;
  camAnim = {
    startPos: camera.position.clone(),
    endPos: rv.pos.clone(),
    startTarget: controls.target.clone(),
    endTarget: rv.target.clone(),
    elapsed: 0,
    duration: 1.35,
  };
}

houseRoomButtons.forEach((btn) =>
  btn.addEventListener('click', () => flyToHouseRoom(btn.dataset.room))
);

function flyToView(viewId) {
  const preset = CAMERA_VIEWS[viewId];
  if (!preset) return;
  setActiveGroupButton(viewButtons, 'view', viewId);
  walkinHouse.setDoorOpen(false);
  controls.minDistance = 1.4;
  setHouseTourVisible(viewId === 'house', viewId === 'house' ? 'exterior' : null);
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
  if (!LIGHT_THEMES[modeId]) return;
  activeLightId = modeId;
  setActiveGroupButton(lightButtons, 'light', modeId);
  refreshTargetEnv();
}

function setWeatherMode(weatherId) {
  if (!WEATHER_PRESETS[weatherId]) return;
  activeWeatherId = weatherId;
  setActiveGroupButton(weatherButtons, 'weather', weatherId);
  refreshTargetEnv();
}

function setSeasonMode(seasonId) {
  if (!SEASON_PRESETS[seasonId]) return;
  const prevSeason = activeSeasonId;
  activeSeasonId = seasonId;
  setActiveGroupButton(seasonButtons, 'season', seasonId);

  // Swap seasonal botanical canopy textures & falling/floating/resting leaf systems
  trees.setSeason(seasonId);
  petals.setSeason(seasonId);
  vegGarden.setSeason(seasonId);
  orchard.setSeason(seasonId);

  // Thoughtful weather pairing: entering Winter gently invites snowfall; leaving snowy Winter returns to clear sky
  if (seasonId === 'winter' && activeWeatherId === 'clear') {
    activeWeatherId = 'snow';
    setActiveGroupButton(weatherButtons, 'weather', 'snow');
  } else if (prevSeason === 'winter' && seasonId !== 'winter' && activeWeatherId === 'snow') {
    activeWeatherId = 'clear';
    setActiveGroupButton(weatherButtons, 'weather', 'clear');
  }

  refreshTargetEnv();
}

viewButtons.forEach((btn) => btn.addEventListener('click', () => flyToView(btn.dataset.view)));
lightButtons.forEach((btn) => btn.addEventListener('click', () => setLightingMode(btn.dataset.light)));
seasonButtons.forEach((btn) => btn.addEventListener('click', () => setSeasonMode(btn.dataset.season)));
weatherButtons.forEach((btn) => btn.addEventListener('click', () => setWeatherMode(btn.dataset.weather)));

controls.addEventListener('start', () => {
  userInteracting = true;
  camAnim = null;
  setActiveGroupButton(viewButtons, 'view', null);
});
controls.addEventListener('end', () => {
  userInteracting = false;
});

// Top Action Buttons: Yier & Bubu Panel, Atmosphere Tune Panel, Audio, Fullscreen
const btnBears = document.getElementById('btn-bears');
const bearsPanel = document.getElementById('bears-panel');
const toggleBears = document.getElementById('toggle-bears');
const bearsControlsBody = document.getElementById('bears-controls-body');
const btnFocusBears = document.getElementById('btn-focus-bears');
const toggleBearAcc = document.getElementById('toggle-bear-acc');
const spotButtons = Array.from(document.querySelectorAll('.spot-buttons .mini-btn'));
const poseButtons = Array.from(document.querySelectorAll('.pose-buttons .mini-btn'));
const petToastEl = document.getElementById('pet-toast');
let petToastTimer = null;

function showPetToast(text) {
  if (!petToastEl) return;
  petToastEl.textContent = text;
  petToastEl.classList.add('is-visible');
  clearTimeout(petToastTimer);
  petToastTimer = setTimeout(() => {
    petToastEl.classList.remove('is-visible');
  }, 2100);
}

function flyToCoords(posArr, targetArr, duration = 1.35) {
  setActiveGroupButton(viewButtons, 'view', null);
  camAnim = {
    startPos: camera.position.clone(),
    endPos: new THREE.Vector3(...posArr),
    startTarget: controls.target.clone(),
    endTarget: new THREE.Vector3(...targetArr),
    elapsed: 0,
    duration,
  };
}

function syncBearsVisibilityUI(isOn) {
  toggleBears.checked = isOn;
  btnBears.classList.toggle('is-bears-on', isOn);
  bearsControlsBody.classList.toggle('is-disabled', !isOn);
}

function selectBearSpot(spotId, glideCamera = true) {
  if (!gardenBears.visible) {
    gardenBears.setVisible(true);
    syncBearsVisibilityUI(true);
  }
  setHouseTourVisible(false);
  controls.minDistance = 1.4;
  const sp = gardenBears.applySpot(spotId, true);
  if (!sp) return;
  setActiveGroupButton(spotButtons, 'spot', spotId);
  setActiveGroupButton(poseButtons, 'pose', sp.defaultPose);
  if (glideCamera) {
    flyToCoords(sp.camPos, sp.camTarget, 1.35);
  }
  showPetToast(`一二布布来到了 · ${sp.desc}`);
}

const btnTune = document.getElementById('btn-tune');
const tunePanel = document.getElementById('tune-panel');
const btnSound = document.getElementById('btn-sound');
const btnFullscreen = document.getElementById('btn-fullscreen');

btnBears.addEventListener('click', () => {
  const open = bearsPanel.hidden;
  bearsPanel.hidden = !open;
  btnBears.setAttribute('aria-expanded', open ? 'true' : 'false');
  if (open && !tunePanel.hidden) {
    tunePanel.hidden = true;
    btnTune.setAttribute('aria-expanded', 'false');
  }
});

btnTune.addEventListener('click', () => {
  const open = tunePanel.hidden;
  tunePanel.hidden = !open;
  btnTune.setAttribute('aria-expanded', open ? 'true' : 'false');
  if (open && !bearsPanel.hidden) {
    bearsPanel.hidden = true;
    btnBears.setAttribute('aria-expanded', 'false');
  }
});

toggleBears.addEventListener('change', () => {
  const on = toggleBears.checked;
  gardenBears.setVisible(on);
  syncBearsVisibilityUI(on);
  if (on) applyEnvState(curEnv);
  showPetToast(on ? '一二布布回到了庭院' : '已暂时隐藏一二布布');
});

btnFocusBears.addEventListener('click', () => {
  const sp = gardenBears.spots[gardenBears.currentSpotId];
  if (sp) flyToCoords(sp.camPos, sp.camTarget, 1.25);
});

spotButtons.forEach((btn) => {
  btn.addEventListener('click', () => selectBearSpot(btn.dataset.spot, true));
});

poseButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const pose = btn.dataset.pose;
    gardenBears.setPose(pose);
    setActiveGroupButton(poseButtons, 'pose', pose);
  });
});

toggleBearAcc.addEventListener('change', () => {
  gardenBears.setAccessories(toggleBearAcc.checked);
});

document.addEventListener('pointerdown', (e) => {
  if (!tunePanel.hidden && !tunePanel.contains(e.target) && !btnTune.contains(e.target)) {
    tunePanel.hidden = true;
    btnTune.setAttribute('aria-expanded', 'false');
  }
  if (!bearsPanel.hidden && !bearsPanel.contains(e.target) && !btnBears.contains(e.target)) {
    bearsPanel.hidden = true;
    btnBears.setAttribute('aria-expanded', 'false');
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
const sliderClouds = document.getElementById('slider-clouds');
const valClouds = document.getElementById('val-clouds');
const toggleDrift = document.getElementById('toggle-drift');
toggleDrift.checked = gentleDriftEnabled;

function describeWind(v) {
  if (v < 0.25) return '静谧';
  if (v < 0.85) return '轻风';
  if (v < 1.45) return '微风';
  if (v < 1.95) return '和风';
  return '疾风吹雪';
}
function describePetals(v) {
  if (v < 0.6) return '疏落';
  if (v < 1.25) return '适中';
  if (v < 1.65) return '纷飞';
  return '漫天飞舞';
}
function describeClouds(v) {
  if (v < 0.15) return '碧空';
  if (v < 0.65) return '淡云';
  if (v < 1.15) return '舒卷';
  return '云涌';
}

sliderWind.addEventListener('input', () => {
  userWind = parseFloat(sliderWind.value);
  valWind.textContent = describeWind(userWind);
  audio.setWind(userWind + curEnv.windBonus);
});

sliderPetals.addEventListener('input', () => {
  userPetalDensity = parseFloat(sliderPetals.value);
  valPetals.textContent = describePetals(userPetalDensity);
});

sliderClouds.addEventListener('input', () => {
  userCloudScale = parseFloat(sliderClouds.value);
  valClouds.textContent = describeClouds(userCloudScale);
  applyEnvState(curEnv);
});

toggleDrift.addEventListener('change', () => {
  gentleDriftEnabled = toggleDrift.checked;
});

// Interactive Bear Gaze, Petting & Water Ripple Clicking
const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2();
const waterPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -WATER_Y);
const hitPoint = new THREE.Vector3();
let downPos = { x: 0, y: 0 };

const BEAR_PET_LINES = {
  yier: ['轻摸了一二软乎乎的小脑袋', '一二开心地晃了晃黑耳朵', '一二脸颊红扑扑地笑啦'],
  bubu: ['轻摸了布布毛茸茸的小脑袋', '布布温柔地弯起了眼睛', '布布的小尾巴开心地摇呀摇'],
  dog: ['小柴犬汪汪地摇起了蓬松小尾巴', '轻摸了小狗软乎乎的小耳朵'],
  cat: ['橘白小猫喵呜一声扑了过来', '小猫咪翘起尾巴开心地打着呼噜'],
};

canvas.addEventListener('pointermove', (e) => {
  const rect = canvas.getBoundingClientRect();
  pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  gardenBears.setPointer(pointerNDC.x, pointerNDC.y);

  raycaster.setFromCamera(pointerNDC, camera);
  const hitBear = gardenBears.visible ? gardenBears.checkHit(raycaster) : null;
  const hitPet = !hitBear ? lawnPets.checkHit(raycaster) : null;
  const hitDoor = !hitBear && !hitPet ? walkinHouse.checkDoorHit(raycaster) : false;
  canvas.classList.toggle('is-pettable', Boolean(hitBear || hitPet || hitDoor));
});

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

  // First check if user tapped Yier/Bubu, the lawn puppy/kitten, or the enterable house door!
  const hitBear = gardenBears.checkHit(raycaster);
  if (hitBear) {
    gardenBears.pet(hitBear, audio.enabled);
    const lines = BEAR_PET_LINES[hitBear];
    showPetToast(lines[Math.floor(Math.random() * lines.length)]);
    return;
  }

  const hitPet = lawnPets.checkHit(raycaster);
  if (hitPet) {
    lawnPets.pet(hitPet);
    audio.playPetCall(hitPet);
    const lines = BEAR_PET_LINES[hitPet];
    showPetToast(lines[Math.floor(Math.random() * lines.length)]);
    return;
  }

  if (walkinHouse.checkDoorHit(raycaster)) {
    const insideNow = walkinHouse.isPointInside(camera.position);
    flyToHouseRoom(insideNow ? 'exterior' : 'living');
    showPetToast(insideNow ? '走出了林间小屋' : '推开木门，欢迎来到林间小屋');
    return;
  }

  const hits = raycaster.intersectObject(water.mesh, false);
  if (hits.length > 0) {
    const pt = hits[0].point;
    water.addRipple(pt.x, pt.z, 1.15);
    koiSchool.attractTo(pt.x, pt.z);
    wildlife.startleNear(pt.x, pt.z, (rx, rz, str) => water.addRipple(rx, rz, str));
    audio.playRipplePlink();
  } else if (raycaster.ray.intersectPlane(waterPlane, hitPoint)) {
    if (Math.abs(hitPoint.x) < 6 && hitPoint.z > -18 && hitPoint.z < 14) {
      water.addRipple(hitPoint.x, hitPoint.z, 0.9);
      koiSchool.attractTo(hitPoint.x, hitPoint.z);
      wildlife.startleNear(hitPoint.x, hitPoint.z, (rx, rz, str) => water.addRipple(rx, rz, str));
      audio.playRipplePlink();
    }
  }
});

// Keyboard accessibility: Arrow keys orbit, WASD walk indoors, +/- zoom, 1-9 camera presets
const viewKeys = ['bridge', 'sakura', 'koi', 'pavilion', 'cottage', 'vegGarden', 'playground', 'house', 'overview'];
window.addEventListener('keydown', (e) => {
  if (e.target && e.target.tagName === 'INPUT') return;
  if (e.key >= '1' && e.key <= '9') {
    flyToView(viewKeys[Number(e.key) - 1]);
    return;
  }
  const lowKey = e.key.toLowerCase();
  if (lowKey === 'w' || lowKey === 's' || lowKey === 'a' || lowKey === 'd') {
    const fwd = new THREE.Vector3();
    camera.getWorldDirection(fwd);
    fwd.y = 0;
    if (fwd.lengthSq() > 0.001) fwd.normalize();
    const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
    const step = 0.55;
    const move = new THREE.Vector3();
    if (lowKey === 'w') move.addScaledVector(fwd, step);
    if (lowKey === 's') move.addScaledVector(fwd, -step);
    if (lowKey === 'd') move.addScaledVector(right, step);
    if (lowKey === 'a') move.addScaledVector(right, -step);
    camAnim = null;
    camera.position.add(move);
    controls.target.add(move);
    controls.update();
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
    setActiveGroupButton(viewButtons, 'view', null);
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
const startMs = performance.now();
let lastMs = startMs;
let firstFrameDone = false;
let frameCount = 0;
let smoothFps = 60;
const _perfStats = { calls: 0, triangles: 0, fps: 60, reflectionActive: false };
window.__perfStats = _perfStats;

function animate(nowMs) {
  requestAnimationFrame(animate);

  const rawDt = Math.max(0.001, (nowMs - lastMs) / 1000);
  const dt = Math.min(0.05, rawDt);
  lastMs = nowMs;
  const elapsed = (nowMs - startMs) / 1000;
  frameCount++;
  smoothFps = smoothFps * 0.92 + (1 / rawDt) * 0.08;

  // Smooth lighting, season & weather crossfading (zero work when settled!)
  lerpEnv(dt);

  const effectiveWind = userWind + curEnv.windBonus;
  foliageUniforms.uTime.value = elapsed;
  foliageUniforms.uWindStrength.value = effectiveWind;
  water.uniforms.uTime.value = elapsed;
  water.uniforms.uWindStrength.value = effectiveWind;
  clouds.uniforms.uTime.value = elapsed;
  clouds.uniforms.uWindSpeed.value = 0.42 + effectiveWind * 0.45;

  // Camera preset fly-to transition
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
  const minCamY = Math.max(0.72, getTerrainHeight(camera.position.x, camera.position.z) + 0.55);
  if (camera.position.y < minCamY) camera.position.y = minCamY;

  // Animate living garden elements & dynamic weather particles
  koiSchool.update(dt, elapsed);
  groundFlora.update(elapsed);
  architecture.update(elapsed);
  gardenProps.update(elapsed, (wx, wz) => {
    water.addRipple(wx, wz, 0.75);
    audio.playBambooKnock();
  });
  petals.update(dt, elapsed, effectiveWind, userPetalDensity);
  weatherFx.update(
    elapsed,
    effectiveWind,
    curEnv.rainStrength,
    curEnv.snowStrength,
    curEnv.precipTint,
    camera.position,
    controls.target
  );
  atmosphere.update(elapsed, curEnv.mistColor, curEnv.mistOpacity);
  vegGarden.update(elapsed, effectiveWind, curEnv.lanternIntensity, curEnv.lanternGlow);
  playground.update(elapsed, effectiveWind, curEnv.lanternIntensity, curEnv.lanternGlow);
  if (gardenBears.visible && (gardenBears.currentSpotId === 'swing' || gardenBears.currentSpotId === 'seesaw')) {
    playground.group.updateMatrixWorld(true);
  }
  gardenBears.update(dt, elapsed, effectiveWind);
  wildlife.update(dt, elapsed, {
    seasonId: activeSeasonId,
    lightId: activeLightId,
    rainStrength: curEnv.rainStrength,
    snowAmount: curEnv.snowAmount,
    windStrength: effectiveWind,
    cameraPos: camera.position,
    onRipple: (rx, rz, str) => water.addRipple(rx, rz, str),
    onFrogCroak: () => audio.playFrogCroak(),
    onBirdChirp: (species) => audio.playBirdChirp(species),
  });
  lawnPets.update(dt, elapsed);
  walkinHouse.update(dt, elapsed, camera.position, curEnv.lanternIntensity, curEnv.lanternGlow);
  const insideWalkinHouse = walkinHouse.isPointInside(camera.position);
  if (insideWalkinHouse && !camAnim && houseTourBar && houseTourBar.hidden) {
    setHouseTourVisible(true, activeHouseRoom || 'living');
    controls.minDistance = 0.55;
  }

  // Reposition single smart outdoor accent PointLight to nearest outdoor lighted landmark at dusk/night!
  if (curEnv.lanternIntensity > 0.05) {
    let bestAnchor = accentLanternAnchors[0];
    let bestDistSq = Infinity;
    for (let i = 0; i < accentLanternAnchors.length; i++) {
      const dSq = controls.target.distanceToSquared(accentLanternAnchors[i]);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestAnchor = accentLanternAnchors[i];
      }
    }
    roamingAccentLight.position.copy(bestAnchor);
    roamingAccentLight.intensity = curEnv.lanternIntensity * 0.78;
  } else {
    roamingAccentLight.intensity = 0;
  }

  // Refresh directional shadow map at half-rate (or immediately during lighting transitions)
  if ((frameCount & 1) === 0 || envDirty || frameCount <= 2) {
    renderer.shadowMap.needsUpdate = true;
  }

  // Real-time planar water reflection pass (auto-skips indoors & when creek is outside frustum, 512x512 half-rate!)
  const reflRan = !insideWalkinHouse
    ? water.updateReflection(scene, camera, reflectionHideList, frameCount <= 2)
    : false;

  // Crisp hardware-MSAA ACES Filmic main render pass
  renderer.render(scene, camera);

  _perfStats.calls = renderer.info.render.calls;
  _perfStats.triangles = renderer.info.render.triangles;
  _perfStats.fps = Math.round(smoothFps);
  _perfStats.reflectionActive = reflRan;

  if (!firstFrameDone && frameCount >= 2) {
    firstFrameDone = true;
    const veil = document.getElementById('loading-veil');
    if (veil) veil.classList.add('is-hidden');
  }
}

requestAnimationFrame(animate);
