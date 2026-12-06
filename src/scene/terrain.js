import * as THREE from 'three';
import {
  WATER_Y,
  createRng,
  fbm2D,
  getCreekCenterX,
  getCreekHalfWidth,
  getCreekSignedDist,
  getTerrainHeight,
  smoothstep,
} from './layout.js';
import { createGraniteTextures, createRiverbedCobbleTextures } from '../textures/materialTextures.js';
import { applySnowCapShader } from './weather.js';

// Subtle moss surface grain texture for the garden terrain
function createMossGroundTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = createRng(808);

  ctx.fillStyle = '#c8cfb8';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 600; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 6 + rng() * 24;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const bright = rng() > 0.48;
    g.addColorStop(0, bright ? 'rgba(232, 238, 210, 0.22)' : 'rgba(130, 146, 108, 0.22)');
    g.addColorStop(1, 'rgba(180, 190, 160, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  for (let i = 0; i < 6500; i++) {
    const x = rng() * size;
    const y = rng() * size;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(240, 245, 224, 0.14)' : 'rgba(84, 98, 66, 0.16)';
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(28, 28);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function buildTerrain(sharedUniforms, envUniforms) {
  const group = new THREE.Group();
  group.name = 'GardenTerrain';

  // 1. Main Sculpted Garden Terrain Mesh (164m x 164m, 176x176 segments — 30% lighter with identical curves!)
  const size = 164;
  const segs = 176;
  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cSunMoss = new THREE.Color('#788f49');
  const cDeepMoss = new THREE.Color('#4a6234');
  const cWarmLawn = new THREE.Color('#95a358');
  const cWetBank = new THREE.Color('#434739');
  const cRiverSilt = new THREE.Color('#4a4e42');
  const cPetalDust = new THREE.Color('#dcb4be');
  const tmp = new THREE.Color();

  // Hero sakura centers for subtle fallen petal blush dusting on the moss below
  const sakuraZones = [
    { x: -5.4, z: 1.8, r: 5.4 },
    { x: -34.4, z: -10.8, r: 4.8 },
    { x: 11.4, z: 1.8, r: 4.4 },
    { x: -9.2, z: -13.2, r: 4.2 },
  ];

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getTerrainHeight(x, z);
    pos.setY(i, y);

    const nA = fbm2D(x * 0.14 + 2.3, z * 0.14 - 4.1, 3);
    const nB = fbm2D(x * 0.42 - 1.1, z * 0.42 + 2.7, 2);

    // Rich painterly moss gradient
    tmp.copy(cDeepMoss).lerp(cSunMoss, smoothstep(0.28, 0.75, nA));
    tmp.lerp(cWarmLawn, smoothstep(0.55, 0.9, nB) * 0.45);

    // Subtle shaded darkening under trees & along banks
    const creekDist = getCreekSignedDist(x, z);
    const wetMask = 1.0 - smoothstep(-0.15, 0.95, creekDist);
    tmp.lerp(cWetBank, wetMask * 0.72);

    // Underwater riverbed silt blending
    if (y < WATER_Y - 0.05) {
      const sub = smoothstep(-0.05, -0.65, y);
      tmp.lerp(cRiverSilt, sub * 0.85);
    }

    // Delicate fallen sakura petal carpet tint beneath sakura canopies
    if (y > WATER_Y + 0.12) {
      let dust = 0;
      for (const sz of sakuraZones) {
        const d = Math.hypot(x - sz.x, z - sz.z);
        if (d < sz.r) {
          const f = 1 - d / sz.r;
          dust = Math.max(dust, f * f * (0.35 + 0.65 * nB));
        }
      }
      tmp.lerp(cPetalDust, Math.min(0.42, dust * 0.55));
    }

    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const mossTex = createMossGroundTexture();
  const terrainMat = new THREE.MeshStandardMaterial({
    map: mossTex,
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.0,
  });
  if (envUniforms) {
    applySnowCapShader(terrainMat, envUniforms, {
      minY: 0.14,
      threshold: 0.42,
      strength: 0.96,
      keySuffix: 'terrain',
    });
  }

  const terrainMesh = new THREE.Mesh(geo, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // 2. Sculpted Cobblestone Creekbed with Animated Underwater Caustics
  const cobbleTex = createRiverbedCobbleTextures();
  const lenSegs = 130;
  const widSegs = 22;
  const zMin = -35;
  const zMax = 25;
  const bedGeo = new THREE.BufferGeometry();
  const bedVerts = [];
  const bedUvs = [];
  const bedIndices = [];

  for (let iz = 0; iz <= lenSegs; iz++) {
    const v = iz / lenSegs;
    const z = zMin + v * (zMax - zMin);
    const cx = getCreekCenterX(z);
    const hw = getCreekHalfWidth(z) * 1.18;
    for (let ix = 0; ix <= widSegs; ix++) {
      const u = ix / widSegs;
      const x = cx + (u * 2 - 1) * hw;
      const y = getTerrainHeight(x, z) + 0.025;
      bedVerts.push(x, y, z);
      bedUvs.push(u * 1.8, v * 10.5);
    }
  }
  for (let iz = 0; iz < lenSegs; iz++) {
    for (let ix = 0; ix < widSegs; ix++) {
      const a = iz * (widSegs + 1) + ix;
      const b = a + 1;
      const c = a + (widSegs + 1);
      const d = c + 1;
      bedIndices.push(a, c, b, b, c, d);
    }
  }
  bedGeo.setAttribute('position', new THREE.Float32BufferAttribute(bedVerts, 3));
  bedGeo.setAttribute('uv', new THREE.Float32BufferAttribute(bedUvs, 2));
  bedGeo.setIndex(bedIndices);
  bedGeo.computeVertexNormals();

  const bedMat = new THREE.MeshStandardMaterial({
    map: cobbleTex.map,
    bumpMap: cobbleTex.bumpMap,
    bumpScale: 0.08,
    roughness: 0.85,
    metalness: 0.04,
  });

  // Inject animated shimmering underwater sunlight caustics onto the riverbed!
  bedMat.customProgramCacheKey = () => 'riverbed_caustics_v1';
  bedMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sharedUniforms.uTime;
    shader.uniforms.uSunColor = sharedUniforms.uSunColor;
    shader.uniforms.uCausticIntensity = sharedUniforms.uCausticIntensity;

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBedWorldPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBedWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform vec3 uSunColor;
        uniform float uCausticIntensity;
        varying vec3 vBedWorldPos;

        float causticWave(vec2 p, float t) {
          float c1 = sin(p.x * 3.1 + t * 1.3 + sin(p.y * 2.4 - t * 0.9));
          float c2 = cos(p.y * 3.6 - t * 1.1 + cos(p.x * 2.8 + t * 1.2));
          float c3 = sin((p.x + p.y) * 2.6 - t * 1.5);
          float v = abs(c1 + c2 + c3 * 0.65);
          return pow(clamp(1.0 - v * 0.42, 0.0, 1.0), 3.4);
        }`
      )
      .replace(
        '#include <opaque_fragment>',
        `
        if (vBedWorldPos.y < 0.02) {
          vec2 cp = vBedWorldPos.xz * 0.95 + vec2(0.0, -uTime * 0.24);
          float c = causticWave(cp, uTime) * 0.65 + causticWave(cp * 1.45 + 3.1, uTime * 1.15) * 0.5;
          float depthFade = smoothstep(0.02, -0.18, vBedWorldPos.y) * smoothstep(-1.15, -0.25, vBedWorldPos.y);
          outgoingLight += uSunColor * c * depthFade * uCausticIntensity * 0.52;
        }
        #include <opaque_fragment>
        `
      );
  };

  const bedMesh = new THREE.Mesh(bedGeo, bedMat);
  bedMesh.receiveShadow = true;
  group.add(bedMesh);

  // 3. Instanced 3D Smooth River Stones along the streambed for tactile underwater relief
  const rng = createRng(909);
  const pebbleGeo = new THREE.IcosahedronGeometry(0.13, 2);
  pebbleGeo.scale(1.22, 0.44, 0.94);
  const graniteTex = createGraniteTextures();
  const pebbleMat = new THREE.MeshStandardMaterial({
    map: graniteTex.map,
    bumpMap: graniteTex.bumpMap,
    bumpScale: 0.03,
    roughness: 0.72,
    metalness: 0.05,
  });

  const pebbleCount = 190;
  const pebbles = new THREE.InstancedMesh(pebbleGeo, pebbleMat, pebbleCount);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  for (let i = 0; i < pebbleCount; i++) {
    const z = -22 + rng() * 34;
    const cx = getCreekCenterX(z);
    const hw = getCreekHalfWidth(z);
    const x = cx + (rng() * 2 - 1) * hw * 0.95;
    const y = getTerrainHeight(x, z);
    const s = 0.38 + rng() * 0.85;
    dummy.position.set(x, y + 0.015, z);
    dummy.rotation.set((rng() - 0.5) * 0.3, rng() * Math.PI * 2, (rng() - 0.5) * 0.3);
    dummy.scale.set(s * (0.8 + rng() * 0.5), s * (0.7 + rng() * 0.4), s * (0.8 + rng() * 0.4));
    dummy.updateMatrix();
    pebbles.setMatrixAt(i, dummy.matrix);
    col.setHSL(0.24 + (rng() - 0.5) * 0.08, 0.08 + rng() * 0.08, 0.28 + rng() * 0.22);
    pebbles.setColorAt(i, col);
  }
  pebbles.instanceMatrix.needsUpdate = true;
  pebbles.instanceColor.needsUpdate = true;
  pebbles.receiveShadow = true;
  group.add(pebbles);

  // 4. Layered Distant Misty Mountain Ridges (远山) wrapping the expanded horizon seamlessly
  const mountainGroup = new THREE.Group();
  const mountainRings = [
    { radius: 84, height: 19, baseY: -1.5, color: '#789088', seed: 11 },
    { radius: 120, height: 33, baseY: -2.0, color: '#8ea29b', seed: 29 },
    { radius: 162, height: 48, baseY: -3.0, color: '#a5b5af', seed: 53 },
  ];

  const mountainMats = [];
  for (const ring of mountainRings) {
    const segsM = 96;
    const mGeo = new THREE.CylinderGeometry(ring.radius, ring.radius * 1.08, 1, segsM, 8, true);
    const mPos = mGeo.attributes.position;
    for (let i = 0; i < mPos.count; i++) {
      const vx = mPos.getX(i);
      const vy = mPos.getY(i);
      const vz = mPos.getZ(i);
      const angle = Math.atan2(vz, vx);
      // Higher peaks behind the garden (negative Z) and gentler rolling ridges on sides
      const backWeight = 0.55 + 0.45 * smoothstep(0.6, -0.9, Math.sin(angle));
      const ridge =
        Math.sin(angle * 3 + ring.seed) * 0.34 +
        Math.sin(angle * 7 - ring.seed * 1.7) * 0.22 +
        Math.cos(angle * 13 + ring.seed * 0.6) * 0.11 +
        0.55;
      const topH = Math.max(2.5, ridge * ring.height * backWeight);
      const normY = vy + 0.5; // 0 at bottom, 1 at top
      mPos.setY(i, ring.baseY + normY * topH);
    }
    mGeo.computeVertexNormals();
    const mMat = new THREE.MeshStandardMaterial({
      color: ring.color,
      roughness: 1.0,
      metalness: 0.0,
      side: THREE.BackSide,
    });
    mountainMats.push(mMat);
    mountainGroup.add(new THREE.Mesh(mGeo, mMat));
  }
  group.add(mountainGroup);

  return { group, mountainMats, terrainMat };
}
