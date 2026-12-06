import * as THREE from 'three';
import { LANDMARKS, createRng, getTerrainHeight } from './layout.js';
import { createSoftMistTexture, createWoodTextures } from '../textures/materialTextures.js';
import { applySnowCapShader } from './weather.js';
import { batchStaticMeshes } from './perfUtils.js';

// Procedural dark furrowed loamy soil texture + bump map for authentic tilled vegetable beds
function createTilledSoilTextures() {
  const size = 512;
  const cMap = document.createElement('canvas');
  cMap.width = size;
  cMap.height = size;
  const ctx = cMap.getContext('2d');

  const cBump = document.createElement('canvas');
  cBump.width = size;
  cBump.height = size;
  const bCtx = cBump.getContext('2d');

  const rng = createRng(7321);

  ctx.fillStyle = '#483424';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#707070';
  bCtx.fillRect(0, 0, size, size);

  // Parallel plowed soil ridges & dark moist furrows
  const ridgeCount = 6;
  const ridgeH = size / ridgeCount;
  for (let r = 0; r < ridgeCount; r++) {
    const y0 = r * ridgeH;
    const g = ctx.createLinearGradient(0, y0, 0, y0 + ridgeH);
    g.addColorStop(0.0, '#2d1f15');
    g.addColorStop(0.28, '#533c29');
    g.addColorStop(0.50, '#624833');
    g.addColorStop(0.74, '#4b3625');
    g.addColorStop(1.0, '#2c1e14');
    ctx.fillStyle = g;
    ctx.fillRect(0, y0, size, ridgeH);

    const bg = bCtx.createLinearGradient(0, y0, 0, y0 + ridgeH);
    bg.addColorStop(0.0, '#262626');
    bg.addColorStop(0.50, '#d8d8d8');
    bg.addColorStop(1.0, '#242424');
    bCtx.fillStyle = bg;
    bCtx.fillRect(0, y0, size, ridgeH);
  }

  // Organic soil clods & tiny pale pebbles
  for (let i = 0; i < 4800; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const rad = 1 + rng() * 3.2;
    const v = rng();
    ctx.fillStyle =
      v > 0.92
        ? 'rgba(138, 118, 96, 0.42)'
        : v > 0.45
          ? 'rgba(92, 68, 48, 0.36)'
          : 'rgba(30, 20, 13, 0.44)';
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();

    const bv = v > 0.5 ? 185 : 65;
    bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.35)`;
    bCtx.fillRect(x, y, rad, rad);
  }

  const map = new THREE.CanvasTexture(cMap);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1.5, 1.5);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const bumpMap = new THREE.CanvasTexture(cBump);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(1.5, 1.5);
  return { map, bumpMap };
}

// Sculpt a realistic 9-ribbed Japanese Pumpkin / Kabocha geometry
function createRibbedPumpkinGeo(radius = 0.24) {
  const geo = new THREE.SphereGeometry(radius, 24, 14);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const a = Math.atan2(z, x);
    const rHoriz = Math.hypot(x, z);
    const rib = 1.0 + Math.cos(a * 9) * 0.085 * Math.min(1, rHoriz / (radius * 0.45));
    // Slightly squat pumpkin silhouette with subtle top stem hollow
    const ny = y / radius;
    const hollow = ny > 0.72 ? (ny - 0.72) * 0.28 : 0;
    pos.setXYZ(i, x * rib, y * 0.74 - hollow * radius, z * rib);
  }
  geo.computeVertexNormals();
  return geo;
}

// Sculpt a multi-layered cupped Cabbage rosette (卷心菜)
function createCabbageMesh(outerLeafMat, innerHeadMat, scale = 1.0) {
  const g = new THREE.Group();
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.145, 12, 10), innerHeadMat);
  head.scale.set(1.06, 0.86, 1.06);
  head.position.y = 0.11;
  head.castShadow = true;
  g.add(head);

  const leafGeo = new THREE.SphereGeometry(0.155, 8, 6, 0, Math.PI * 0.85, 0.25, Math.PI * 0.55);
  for (let tier = 0; tier < 2; tier++) {
    const count = tier === 0 ? 5 : 6;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + tier * 0.45;
      const leaf = new THREE.Mesh(leafGeo, outerLeafMat);
      leaf.position.set(Math.cos(a) * (0.045 + tier * 0.03), 0.10 - tier * 0.02, Math.sin(a) * (0.045 + tier * 0.03));
      leaf.rotation.set(0.32 + tier * 0.26, -a + Math.PI * 0.5, 0);
      leaf.scale.set(1.0 + tier * 0.22, 0.88, 1.0 + tier * 0.18);
      leaf.castShadow = true;
      g.add(leaf);
    }
  }
  g.scale.setScalar(scale);
  return g;
}

// Sculpt a towering golden Sunflower (向日葵) facing warm morning light
function createSunflowerMesh(stemMat, leafMat, petalMat, discMat, height = 1.35) {
  const g = new THREE.Group();
  const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.034, height, 7), stemMat);
  stalk.position.y = height * 0.5;
  stalk.castShadow = true;
  g.add(stalk);

  // Broad heart-like stem leaves along stalk
  const leafGeo = new THREE.SphereGeometry(0.14, 7, 5);
  leafGeo.scale(1.1, 0.14, 1.55);
  for (let i = 0; i < 4; i++) {
    const a = i * 2.1 + 0.3;
    const ly = height * (0.28 + i * 0.17);
    const leaf = new THREE.Mesh(leafGeo, leafMat);
    leaf.position.set(Math.cos(a) * 0.14, ly, Math.sin(a) * 0.14);
    leaf.rotation.set(0.28, -a + Math.PI * 0.5, 0);
    g.add(leaf);
  }

  // Radiant flower head tilted gently forward
  const head = new THREE.Group();
  head.position.set(0, height + 0.02, 0.05);
  head.rotation.x = 0.42;

  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.11, 0.055, 14), discMat);
  disc.rotation.x = Math.PI * 0.5;
  disc.castShadow = true;
  head.add(disc);

  const petalGeo = new THREE.ConeGeometry(0.036, 0.145, 5);
  petalGeo.scale(1.0, 1.0, 0.26);
  const petalCount = 16;
  for (let p = 0; p < petalCount; p++) {
    const a = (p / petalCount) * Math.PI * 2;
    const pet = new THREE.Mesh(petalGeo, petalMat);
    pet.position.set(Math.cos(a) * 0.168, Math.sin(a) * 0.168, -0.008);
    pet.rotation.z = a - Math.PI * 0.5;
    pet.rotation.x = -0.14;
    head.add(pet);
  }
  g.add(head);
  return g;
}

// Build a charming countryside Straw Scarecrow (稻草人) with conical sugegasa hat & fluttering sleeves
function createScarecrow(woodMat, bambooMat, envUniforms) {
  const group = new THREE.Group();
  group.name = 'CountrysideScarecrow';

  const coatMat = new THREE.MeshStandardMaterial({ color: '#395572', roughness: 0.88 });
  const scarfMat = new THREE.MeshStandardMaterial({ color: '#c44b38', roughness: 0.82 });
  const strawMat = new THREE.MeshStandardMaterial({ color: '#d8bc78', roughness: 0.92 });
  const clothHeadMat = new THREE.MeshStandardMaterial({ color: '#efe4cc', roughness: 0.88 });
  const darkInkMat = new THREE.MeshStandardMaterial({ color: '#241e1b', roughness: 0.8 });

  if (envUniforms) {
    applySnowCapShader(strawMat, envUniforms, { minY: 0.3, threshold: 0.45, strength: 0.92, keySuffix: 'scarecrowHat' });
    applySnowCapShader(coatMat, envUniforms, { minY: 0.3, threshold: 0.52, strength: 0.78, keySuffix: 'scarecrowCoat' });
  }

  // Main wooden vertical post & bamboo crossbar arms
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.046, 1.85, 8), woodMat);
  post.position.y = 0.86;
  post.castShadow = true;
  group.add(post);

  const armPole = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 1.48, 7), bambooMat);
  armPole.rotation.z = Math.PI * 0.5;
  armPole.position.y = 1.30;
  armPole.castShadow = true;
  group.add(armPole);

  // Indigo farmer kimono coat torso
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 0.68, 10), coatMat);
  torso.position.y = 1.06;
  torso.castShadow = true;
  group.add(torso);

  // Red woven waistband & neck bandana
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.23, 0.085, 10), scarfMat);
  belt.position.y = 0.96;
  group.add(belt);

  // Fluttering kimono sleeves + straw hand tufts
  const sleeves = [];
  for (const sx of [-1, 1]) {
    const slPivot = new THREE.Group();
    slPivot.position.set(sx * 0.24, 1.30, 0);
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.24, 0.14), coatMat);
    sleeve.position.set(sx * 0.21, -0.06, 0);
    sleeve.castShadow = true;
    slPivot.add(sleeve);

    // Straw tufts poking from cuffs
    for (let s = 0; s < 5; s++) {
      const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.18, 4), strawMat);
      tuft.position.set(sx * 0.48, -0.05 + (s - 2) * 0.025, (s % 2 - 0.5) * 0.04);
      tuft.rotation.z = sx * (-Math.PI * 0.5 + (s - 2) * 0.16);
      slPivot.add(tuft);
    }
    group.add(slPivot);
    sleeves.push(slPivot);
  }

  // Straw skirt tuft peeking below coat
  const strawSkirt = new THREE.Mesh(new THREE.ConeGeometry(0.27, 0.26, 12, 1, true), strawMat);
  strawSkirt.position.y = 0.68;
  group.add(strawSkirt);

  // Cute cloth-wrapped henohenomoheji head + conical woven straw sugegasa hat
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.165, 14, 12), clothHeadMat);
  head.position.y = 1.56;
  head.castShadow = true;
  group.add(head);

  // Friendly painted ink eyes & smile
  for (const sx of [-0.055, 0.055]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), darkInkMat);
    eye.position.set(sx, 1.57, 0.152);
    group.add(eye);
  }
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.008, 6, 10, Math.PI), darkInkMat);
  smile.position.set(0, 1.535, 0.156);
  smile.rotation.z = Math.PI;
  group.add(smile);

  // Classic conical Japanese straw hat (菅笠)
  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.24, 18), strawMat);
  hat.position.set(0, 1.76, -0.01);
  hat.rotation.x = -0.10;
  hat.castShadow = true;
  group.add(hat);

  return { group, sleeves };
}

export function buildVegetableGarden(envUniforms) {
  const vg = LANDMARKS.vegGarden;
  const root = new THREE.Group();
  root.name = 'CountrysideVegetableGarden';

  // Local anchored terrace group at LANDMARKS.vegGarden
  const farmGroup = new THREE.Group();
  farmGroup.position.set(vg.x, vg.padY, vg.z);
  farmGroup.rotation.y = vg.rotY;
  root.add(farmGroup);

  const rng = createRng(8842);
  const woodTex = createWoodTextures('#8c6848', '#523924', 511);
  const darkWoodTex = createWoodTextures('#573f2c', '#322217', 512);
  const soilTex = createTilledSoilTextures();
  const haloTex = createSoftMistTexture();

  const cedarMat = new THREE.MeshStandardMaterial({
    map: woodTex.map,
    bumpMap: woodTex.bumpMap,
    bumpScale: 0.025,
    roughness: 0.86,
  });
  const darkTimberMat = new THREE.MeshStandardMaterial({
    map: darkWoodTex.map,
    bumpMap: darkWoodTex.bumpMap,
    bumpScale: 0.028,
    roughness: 0.88,
  });
  const bambooMat = new THREE.MeshStandardMaterial({ color: '#8f9658', roughness: 0.56 });
  const soilMat = new THREE.MeshStandardMaterial({
    map: soilTex.map,
    bumpMap: soilTex.bumpMap,
    bumpScale: 0.065,
    roughness: 0.94,
  });
  const pathDirtMat = new THREE.MeshStandardMaterial({ color: '#9c8a6a', roughness: 0.95 });
  const slateRoofMat = new THREE.MeshStandardMaterial({ color: '#454e4c', roughness: 0.74, metalness: 0.1 });

  // Botanical crop materials
  const cropLeafDark = new THREE.MeshStandardMaterial({ color: '#3b6d2e', roughness: 0.72, side: THREE.DoubleSide });
  const cropLeafFresh = new THREE.MeshStandardMaterial({ color: '#5c963b', roughness: 0.68, side: THREE.DoubleSide });
  const cabbageInnerMat = new THREE.MeshStandardMaterial({ color: '#b4d87c', roughness: 0.62 });
  const pumpkinOrangeMat = new THREE.MeshPhysicalMaterial({ color: '#e37722', roughness: 0.42, clearcoat: 0.25 });
  const kabochaGreenMat = new THREE.MeshPhysicalMaterial({ color: '#2e5828', roughness: 0.44, clearcoat: 0.22 });
  const tomatoRedMat = new THREE.MeshPhysicalMaterial({ color: '#d92f24', roughness: 0.18, clearcoat: 0.75 });
  const eggplantMat = new THREE.MeshPhysicalMaterial({ color: '#3d1c4a', roughness: 0.16, clearcoat: 0.85 });
  const daikonWhiteMat = new THREE.MeshStandardMaterial({ color: '#f3f2e8', roughness: 0.52 });
  const carrotOrangeMat = new THREE.MeshStandardMaterial({ color: '#eb6e1f', roughness: 0.55 });
  const sunflowerPetalMat = new THREE.MeshStandardMaterial({ color: '#f5be22', roughness: 0.58, side: THREE.DoubleSide });
  const sunflowerDiscMat = new THREE.MeshStandardMaterial({ color: '#472c18', roughness: 0.92 });
  const cornGoldMat = new THREE.MeshStandardMaterial({ color: '#e8c448', roughness: 0.55 });
  const blossomWhiteMat = new THREE.MeshStandardMaterial({ color: '#fffbf2', roughness: 0.5 });

  if (envUniforms) {
    applySnowCapShader(cedarMat, envUniforms, { minY: 0.4, threshold: 0.48, strength: 0.92, keySuffix: 'farmCedar' });
    applySnowCapShader(darkTimberMat, envUniforms, { minY: 0.4, threshold: 0.48, strength: 0.90, keySuffix: 'farmDarkWood' });
    applySnowCapShader(soilMat, envUniforms, { minY: 0.4, threshold: 0.35, strength: 0.95, keySuffix: 'farmSoil' });
    applySnowCapShader(pathDirtMat, envUniforms, { minY: 0.4, threshold: 0.35, strength: 0.95, keySuffix: 'farmPath' });
    applySnowCapShader(slateRoofMat, envUniforms, { minY: 0.4, threshold: 0.42, strength: 0.96, keySuffix: 'farmRoof' });
    applySnowCapShader(cropLeafDark, envUniforms, { minY: 0.4, threshold: 0.46, strength: 0.88, keySuffix: 'farmLeafD' });
    applySnowCapShader(cropLeafFresh, envUniforms, { minY: 0.4, threshold: 0.46, strength: 0.88, keySuffix: 'farmLeafF' });
    applySnowCapShader(pumpkinOrangeMat, envUniforms, { minY: 0.4, threshold: 0.55, strength: 0.82, keySuffix: 'farmPump' });
  }

  // 1. Compacted warm countryside courtyard dirt pad underlying the beds & walkways
  const padMesh = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.08, 9.0), pathDirtMat);
  padMesh.position.set(0, 0.01, 0);
  padMesh.receiveShadow = true;
  farmGroup.add(padMesh);

  // 2. Rustic Split-Rail Cedar Perimeter Fence with open south-west entrance & bamboo arch
  const fenceHalfW = 5.65;
  const fenceHalfD = 4.45;
  const buildFenceSegment = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const posts = Math.max(2, Math.round(len / 1.85) + 1);
    for (let i = 0; i < posts; i++) {
      const t = i / (posts - 1);
      const px = THREE.MathUtils.lerp(x0, x1, t);
      const pz = THREE.MathUtils.lerp(z0, z1, t);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 1.05, 7), cedarMat);
      post.position.set(px, 0.48, pz);
      post.castShadow = true;
      post.receiveShadow = true;
      farmGroup.add(post);
    }
    const midX = (x0 + x1) * 0.5;
    const midZ = (z0 + z1) * 0.5;
    const yaw = Math.atan2(x1 - x0, z1 - z0);
    for (const ry of [0.36, 0.78]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.085, len + 0.08), cedarMat);
      rail.position.set(midX, ry, midZ);
      rail.rotation.y = yaw;
      rail.castShadow = true;
      farmGroup.add(rail);
    }
  };

  buildFenceSegment(-fenceHalfW, -fenceHalfD, fenceHalfW, -fenceHalfD); // Back North
  buildFenceSegment(fenceHalfW, -fenceHalfD, fenceHalfW, fenceHalfD);   // Right East
  buildFenceSegment(-fenceHalfW, -fenceHalfD, -fenceHalfW, 1.35);       // Left West (leaves inviting gap near SW corner)
  buildFenceSegment(-fenceHalfW, 3.35, -fenceHalfW, fenceHalfD);
  buildFenceSegment(-fenceHalfW, fenceHalfD, -2.15, fenceHalfD);        // Front South left of gate
  buildFenceSegment(0.25, fenceHalfD, fenceHalfW, fenceHalfD);          // Front South right of gate

  // Welcoming Timber & Bamboo Garden Trellis Arch Gate at Front South opening (x = -0.95, z = +4.45)
  const gateX = -0.95;
  const gateZ = fenceHalfD;
  for (const sx of [-1.18, 1.18]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 2.28, 8), darkTimberMat);
    col.position.set(gateX + sx, 1.12, gateZ);
    col.castShadow = true;
    farmGroup.add(col);
  }
  const topBeam = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.11, 0.14), darkTimberMat);
  topBeam.position.set(gateX, 2.22, gateZ);
  topBeam.castShadow = true;
  farmGroup.add(topBeam);
  const subBeam = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.07, 0.09), cedarMat);
  subBeam.position.set(gateX, 1.98, gateZ);
  farmGroup.add(subBeam);

  // Warm Farm Gate Post Lantern (lights up at Dusk & Night!)
  const lanternGlowMat = new THREE.MeshStandardMaterial({
    color: '#fff0cc',
    emissive: new THREE.Color('#ffaa46'),
    emissiveIntensity: 0.12,
    roughness: 0.6,
  });
  const gateLanternBox = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.26, 0.20), lanternGlowMat);
  gateLanternBox.position.set(gateX + 1.18, 2.40, gateZ);
  const gateLanternCap = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.14, 4), slateRoofMat);
  gateLanternCap.rotation.y = Math.PI * 0.25;
  gateLanternCap.position.set(gateX + 1.18, 2.58, gateZ);
  const gateHalo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: haloTex,
      color: '#ffbe66',
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  gateHalo.position.set(gateX + 1.18, 2.42, gateZ);
  gateHalo.scale.set(1.65, 1.65, 1);
  farmGroup.add(gateLanternBox, gateLanternCap, gateHalo);

  // 3. Helper to build a raised cedar-framed tilled vegetable bed
  const buildRaisedBed = (cx, cz, w, d) => {
    const bed = new THREE.Group();
    bed.position.set(cx, 0.05, cz);
    const frameH = 0.26;
    const t = 0.08;
    const frontB = new THREE.Mesh(new THREE.BoxGeometry(w, frameH, t), cedarMat);
    frontB.position.set(0, frameH * 0.5, d * 0.5);
    const backB = frontB.clone();
    backB.position.z = -d * 0.5;
    const leftB = new THREE.Mesh(new THREE.BoxGeometry(t, frameH, d + t), cedarMat);
    leftB.position.set(-w * 0.5, frameH * 0.5, 0);
    const rightB = leftB.clone();
    rightB.position.x = w * 0.5;
    for (const b of [frontB, backB, leftB, rightB]) {
      b.castShadow = true;
      b.receiveShadow = true;
      bed.add(b);
    }

    // Mounded furrowed loamy soil inside the cedar frame
    const soilGeo = new THREE.BoxGeometry(w - t * 1.4, 0.22, d - t * 1.4, 8, 1, 8);
    const sp = soilGeo.attributes.position;
    for (let i = 0; i < sp.count; i++) {
      if (sp.getY(i) > 0) {
        const sx = sp.getX(i);
        const sz = sp.getZ(i);
        const furrow = Math.sin(sz * 6.5) * 0.032 + Math.cos(sx * 2.1) * 0.012;
        sp.setY(i, sp.getY(i) + 0.035 + furrow);
      }
    }
    soilGeo.computeVertexNormals();
    const soil = new THREE.Mesh(soilGeo, soilMat);
    soil.position.y = 0.11;
    soil.receiveShadow = true;
    bed.add(soil);
    farmGroup.add(bed);
    return bed;
  };

  // Seasonal crop foliage container (slightly toned in Autumn, gently snow-covered in Winter)
  const cropGroup = new THREE.Group();
  farmGroup.add(cropGroup);

  // =========================================================================
  // BED 1 (Front-Left): GIANT JAPANESE PUMPKINS & KABOCHA SQUASH VINES (南瓜畦)
  // =========================================================================
  const bed1 = buildRaisedBed(-3.15, 2.05, 3.15, 2.55);
  const pumpGeo = createRibbedPumpkinGeo(0.24);
  const pumpLeafGeo = new THREE.SphereGeometry(0.20, 7, 5);
  pumpLeafGeo.scale(1.15, 0.12, 1.05);
  const pumpSpecs = [
    [-0.88, -0.52, 1.12, true],
    [-0.12, 0.42, 0.96, false],
    [0.72, -0.35, 1.24, true],
    [0.85, 0.56, 0.88, false],
    [-0.78, 0.58, 0.85, true],
    [0.05, -0.58, 0.94, false],
  ];
  for (const [px, pz, sc, isOrange] of pumpSpecs) {
    const pMesh = new THREE.Mesh(pumpGeo, isOrange ? pumpkinOrangeMat : kabochaGreenMat);
    pMesh.position.set(px, 0.36 + (sc - 1) * 0.08, pz);
    pMesh.scale.setScalar(sc);
    pMesh.rotation.y = rng() * Math.PI * 2;
    pMesh.castShadow = true;
    bed1.add(pMesh);

    // Curled woody stem cap
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.034, 0.10, 6), darkTimberMat);
    stem.position.set(px, 0.36 + 0.17 * sc, pz);
    stem.rotation.z = 0.25;
    bed1.add(stem);

    // Broad trailing pumpkin leaves flanking each fruit
    for (let l = 0; l < 3; l++) {
      const a = l * 2.1 + rng() * 0.8;
      const lf = new THREE.Mesh(pumpLeafGeo, l % 2 === 0 ? cropLeafDark : cropLeafFresh);
      lf.position.set(px + Math.cos(a) * 0.34, 0.28 + rng() * 0.05, pz + Math.sin(a) * 0.34);
      lf.rotation.set((rng() - 0.5) * 0.35, a, (rng() - 0.5) * 0.35);
      bed1.add(lf);
    }
  }

  // =========================================================================
  // BED 2 (Front-Center): LAYERED GREEN CABBAGES (卷心菜畦)
  // =========================================================================
  const bed2 = buildRaisedBed(0.55, 2.05, 3.05, 2.55);
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 4; col++) {
      const cx = -1.05 + col * 0.70 + (rng() - 0.5) * 0.08;
      const cz = -0.78 + row * 0.78 + (rng() - 0.5) * 0.08;
      const cab = createCabbageMesh(cropLeafFresh, cabbageInnerMat, 0.88 + rng() * 0.28);
      cab.position.set(cx, 0.24, cz);
      cab.rotation.y = rng() * Math.PI * 2;
      bed2.add(cab);
    }
  }

  // =========================================================================
  // BED 3 (Front-Right): DAIKON RADISHES & ORANGE CARROTS (白萝卜与胡萝卜畦)
  // =========================================================================
  const bed3 = buildRaisedBed(3.85, 2.05, 2.55, 2.55);
  const rootGeo = new THREE.ConeGeometry(0.068, 0.24, 9);
  rootGeo.rotateX(Math.PI);
  const topBladeGeo = new THREE.ConeGeometry(0.032, 0.28, 5);
  for (let row = 0; row < 4; row++) {
    const isDaikon = row < 2;
    for (let col = 0; col < 5; col++) {
      const rx = -0.92 + col * 0.46 + (rng() - 0.5) * 0.05;
      const rz = -0.88 + row * 0.58 + (rng() - 0.5) * 0.05;
      const rootMesh = new THREE.Mesh(rootGeo, isDaikon ? daikonWhiteMat : carrotOrangeMat);
      rootMesh.position.set(rx, 0.26, rz);
      rootMesh.scale.setScalar(isDaikon ? 1.15 : 0.88);
      rootMesh.castShadow = true;
      bed3.add(rootMesh);

      // Feathery leafy rosette sprouting from root crown
      for (let b = 0; b < 5; b++) {
        const ba = (b / 5) * Math.PI * 2 + rng() * 0.4;
        const blade = new THREE.Mesh(topBladeGeo, isDaikon ? cropLeafFresh : cropLeafDark);
        blade.position.set(rx + Math.cos(ba) * 0.04, 0.40, rz + Math.sin(ba) * 0.04);
        blade.rotation.set(Math.sin(ba) * 0.55, ba, -Math.cos(ba) * 0.55);
        bed3.add(blade);
      }
    }
  }

  // =========================================================================
  // BED 4 (Back-Center): BAMBOO A-FRAME TOMATO & EGGPLANT TRELLIS (竹架番茄茄子)
  // =========================================================================
  const bed4 = buildRaisedBed(0.55, -1.85, 3.25, 2.55);
  // Lashed Bamboo A-Frame Poles
  const poleLen = 1.65;
  for (const px of [-1.25, -0.42, 0.42, 1.25]) {
    for (const sz of [-1, 1]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, poleLen, 6), bambooMat);
      pole.position.set(px, 0.24 + poleLen * 0.44, sz * 0.42);
      pole.rotation.x = -sz * 0.46;
      pole.castShadow = true;
      bed4.add(pole);
    }
  }
  // Horizontal bamboo tie bars
  const ridgePole = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 2.95, 6), bambooMat);
  ridgePole.rotation.z = Math.PI * 0.5;
  ridgePole.position.set(0, 1.56, 0);
  bed4.add(ridgePole);
  for (const [ry, rz] of [[0.78, 0.44], [1.18, 0.24], [0.78, -0.44], [1.18, -0.24]]) {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 2.85, 6), bambooMat);
    bar.rotation.z = Math.PI * 0.5;
    bar.position.set(0, ry, rz);
    bed4.add(bar);
  }

  // Organic climbing tomato & eggplant leafy vine sprigs + staggered hanging fruit clusters
  const vineLeafGeo = new THREE.SphereGeometry(0.11, 6, 5);
  vineLeafGeo.scale(1.18, 0.24, 1.55);
  const tomatoGeo = new THREE.SphereGeometry(0.048, 10, 8);
  const eggplantGeo = new THREE.CapsuleGeometry(0.038, 0.105, 6, 10);
  for (let i = 0; i < 18; i++) {
    const t = i / 17;
    const vx = -1.28 + t * 2.56 + (rng() - 0.5) * 0.14;
    const side = i % 2 === 0 ? 1 : -1;
    // Vertical climbing vine stem hugging the A-frame slope
    for (let seg = 0; seg < 4; seg++) {
      const h = 0.42 + seg * 0.27 + (rng() - 0.5) * 0.08;
      const vz = side * Math.max(0.08, 0.66 - (h - 0.28) * 0.44);
      // 3 overlapping jagged botanical leaves fanning organically around the bamboo pole
      for (let lf = 0; lf < 3; lf++) {
        const la = (lf / 3) * Math.PI * 2 + rng() * 0.9;
        const leaf = new THREE.Mesh(vineLeafGeo, (seg + lf) % 2 === 0 ? cropLeafDark : cropLeafFresh);
        leaf.position.set(vx + Math.cos(la) * 0.11, h + (rng() - 0.5) * 0.06, vz + Math.sin(la) * 0.08);
        leaf.rotation.set(0.35 + rng() * 0.5, la, (rng() - 0.5) * 0.55);
        leaf.scale.setScalar(0.75 + rng() * 0.45);
        leaf.castShadow = true;
        bed4.add(leaf);
      }

      // Hang staggered clusters of ripe red tomatoes (front) or glossy purple eggplants (back)
      if (seg === 1 || (seg === 2 && rng() > 0.35)) {
        if (side > 0) {
          const count = 2 + (rng() > 0.55 ? 1 : 0);
          for (let f = 0; f < count; f++) {
            const tom = new THREE.Mesh(tomatoGeo, tomatoRedMat);
            tom.position.set(
              vx + (rng() - 0.5) * 0.18,
              h - 0.07 - f * 0.055 + (rng() - 0.5) * 0.03,
              vz + 0.08 + rng() * 0.06
            );
            tom.scale.setScalar(0.85 + rng() * 0.30);
            tom.castShadow = true;
            bed4.add(tom);
          }
        } else {
          const egg = new THREE.Mesh(eggplantGeo, eggplantMat);
          egg.position.set(vx + (rng() - 0.5) * 0.14, h - 0.10, vz - 0.09);
          egg.rotation.set(0.18, rng() * Math.PI, (rng() - 0.5) * 0.35);
          egg.castShadow = true;
          bed4.add(egg);
        }
      }
    }
  }

  // =========================================================================
  // BED 5 (Back-Right): SUNLIT GOLDEN SUNFLOWERS & SWEET CORN (向日葵与玉米畦)
  // =========================================================================
  const bed5 = buildRaisedBed(3.85, -1.85, 2.55, 2.55);
  // Back row: 4 towering golden Sunflowers facing south-west toward the garden & camera!
  for (let i = 0; i < 4; i++) {
    const sf = createSunflowerMesh(cropLeafDark, cropLeafFresh, sunflowerPetalMat, sunflowerDiscMat, 1.25 + rng() * 0.42);
    sf.position.set(-0.90 + i * 0.60, 0.24, -0.68 + (rng() - 0.5) * 0.22);
    sf.rotation.y = -0.45 + (rng() - 0.5) * 0.35;
    bed5.add(sf);
  }
  // Front row: Slender sweet corn stalks with golden ears
  for (let i = 0; i < 6; i++) {
    const cx = -0.95 + (i % 3) * 0.92 + (rng() - 0.5) * 0.16;
    const cz = 0.22 + Math.floor(i / 3) * 0.62;
    const ch = 0.95 + rng() * 0.35;
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, ch, 6), cropLeafFresh);
    stalk.position.set(cx, 0.24 + ch * 0.5, cz);
    stalk.castShadow = true;
    bed5.add(stalk);

    const cob = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.12, 5, 8), cornGoldMat);
    cob.position.set(cx + 0.055, 0.24 + ch * 0.58, cz + 0.03);
    cob.rotation.z = -0.35;
    bed5.add(cob);

    for (let l = 0; l < 4; l++) {
      const a = l * 1.55 + rng() * 0.5;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.01, 0.38), cropLeafDark);
      blade.position.set(cx + Math.cos(a) * 0.16, 0.24 + ch * (0.35 + l * 0.15), cz + Math.sin(a) * 0.16);
      blade.rotation.set(0.32, -a + Math.PI * 0.5, 0);
      bed5.add(blade);
    }
  }

  // =========================================================================
  // BED 6 (Mid-Left Strip): STRAWBERRY & HERB PATCH (草莓畦)
  // =========================================================================
  const bed6 = buildRaisedBed(-3.65, -0.35, 2.25, 1.35);
  const berryGeo = new THREE.ConeGeometry(0.032, 0.055, 7);
  berryGeo.rotateX(Math.PI);
  for (let i = 0; i < 9; i++) {
    const bx = -0.82 + (i % 3) * 0.82 + (rng() - 0.5) * 0.12;
    const bz = -0.34 + Math.floor(i / 3) * 0.34;
    const mound = new THREE.Mesh(new THREE.DodecahedronGeometry(0.18, 1), cropLeafFresh);
    mound.scale.set(1.25, 0.65, 1.15);
    mound.position.set(bx, 0.30, bz);
    mound.castShadow = true;
    bed6.add(mound);

    for (let k = 0; k < 3; k++) {
      const a = k * 2.1 + rng();
      const berry = new THREE.Mesh(berryGeo, tomatoRedMat);
      berry.position.set(bx + Math.cos(a) * 0.16, 0.32, bz + Math.sin(a) * 0.14);
      bed6.add(berry);
    }
    const fl = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 6), blossomWhiteMat);
    fl.position.set(bx + 0.08, 0.42, bz - 0.05);
    bed6.add(fl);
  }

  // =========================================================================
  // 4. RUSTIC TIMBER POTTING SHELTER (农具棚), RAIN BARREL, WATERING CAN & HARVEST BASKET
  // =========================================================================
  const shed = new THREE.Group();
  shed.position.set(-3.95, 0.04, -2.75);
  shed.rotation.y = 0.24;

  // Four timber corner posts + slanted corrugated slate roof
  const shedW = 2.15;
  const shedD = 1.45;
  for (const [px, pz, h] of [
    [-shedW * 0.45, -shedD * 0.42, 1.85],
    [shedW * 0.45, -shedD * 0.42, 1.85],
    [-shedW * 0.45, shedD * 0.42, 2.22],
    [shedW * 0.45, shedD * 0.42, 2.22],
  ]) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.11, h, 0.11), darkTimberMat);
    col.position.set(px, h * 0.5, pz);
    col.castShadow = true;
    shed.add(col);
  }
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(shedW * 0.94, 1.82, 0.07), cedarMat);
  backWall.position.set(0, 0.91, -shedD * 0.42);
  backWall.castShadow = true;
  shed.add(backWall);

  const roofMesh = new THREE.Mesh(new THREE.BoxGeometry(shedW + 0.42, 0.10, shedD + 0.52), slateRoofMat);
  roofMesh.position.set(0, 2.08, 0.02);
  roofMesh.rotation.x = -0.25;
  roofMesh.castShadow = true;
  roofMesh.receiveShadow = true;
  shed.add(roofMesh);

  // Wooden Potting Workbench inside shelter
  const benchTop = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.075, 0.68), cedarMat);
  benchTop.position.set(0, 0.84, -0.15);
  benchTop.castShadow = true;
  shed.add(benchTop);
  for (const bx of [-0.76, 0.76]) {
    for (const bz of [-0.42, 0.12]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.84, 0.07), darkTimberMat);
      leg.position.set(bx, 0.42, bz);
      shed.add(leg);
    }
  }

  // Classic Galvanized / Verdigris Watering Can on bench (洒水壶)
  const canMat = new THREE.MeshStandardMaterial({ color: '#6b948c', roughness: 0.36, metalness: 0.45 });
  const canBody = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.24, 14), canMat);
  canBody.position.set(-0.42, 1.00, -0.10);
  canBody.castShadow = true;
  const canSpout = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.026, 0.26, 8), canMat);
  canSpout.position.set(-0.24, 1.04, -0.10);
  canSpout.rotation.z = -0.95;
  const canRose = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.05, 10), canMat);
  canRose.position.set(-0.13, 1.11, -0.10);
  canRose.rotation.z = -0.95;
  const canHandle = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.014, 6, 12, Math.PI * 1.2), canMat);
  canHandle.position.set(-0.52, 1.02, -0.10);
  canHandle.rotation.z = Math.PI * 0.5;
  shed.add(canBody, canSpout, canRose, canHandle);

  // Woven Bamboo Harvest Basket overflowing with picked pumpkin, tomatoes & daikon!
  const basketMat = new THREE.MeshStandardMaterial({ color: '#b8945c', roughness: 0.86 });
  const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.20, 0.24, 14), basketMat);
  basket.position.set(0.36, 1.00, -0.10);
  basket.castShadow = true;
  shed.add(basket);
  const pickedPump = new THREE.Mesh(createRibbedPumpkinGeo(0.13), pumpkinOrangeMat);
  pickedPump.position.set(0.28, 1.15, -0.08);
  const pickedTom1 = new THREE.Mesh(tomatoGeo, tomatoRedMat);
  pickedTom1.position.set(0.46, 1.14, -0.03);
  const pickedTom2 = new THREE.Mesh(tomatoGeo, tomatoRedMat);
  pickedTom2.position.set(0.42, 1.15, -0.17);
  shed.add(pickedPump, pickedTom1, pickedTom2);

  // Oak Rain-Water Barrel beside the shelter with iron hoops
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.31, 0.82, 16), darkTimberMat);
  barrel.position.set(1.42, 0.41, -0.22);
  barrel.castShadow = true;
  shed.add(barrel);
  const ironMat = new THREE.MeshStandardMaterial({ color: '#2b2c2e', roughness: 0.5, metalness: 0.65 });
  for (const hy of [0.18, 0.64]) {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.335, 0.014, 6, 18), ironMat);
    hoop.rotation.x = Math.PI * 0.5;
    hoop.position.set(1.42, hy, -0.22);
    shed.add(hoop);
  }
  const barrelWater = new THREE.Mesh(
    new THREE.CircleGeometry(0.30, 14),
    new THREE.MeshStandardMaterial({ color: '#3b5856', roughness: 0.14, metalness: 0.28 })
  );
  barrelWater.rotation.x = -Math.PI * 0.5;
  barrelWater.position.set(1.42, 0.78, -0.22);
  shed.add(barrelWater);

  farmGroup.add(shed);

  // 5. Animated Countryside Straw Scarecrow (稻草人) keeping watch over the beds!
  const scarecrow = createScarecrow(darkTimberMat, bambooMat, envUniforms);
  scarecrow.group.userData.noMerge = true;
  scarecrow.group.position.set(-1.35, 0.04, 0.15);
  scarecrow.group.rotation.y = -0.52;
  farmGroup.add(scarecrow.group);

  // 6. Natural Stepping-Stone Approach Path curving from the farm gate toward the garden meadow
  const stepMat = new THREE.MeshStandardMaterial({ color: '#abaea3', roughness: 0.88 });
  if (envUniforms) {
    applySnowCapShader(stepMat, envUniforms, { minY: 0.3, threshold: 0.6, strength: 0.8, keySuffix: 'farmSteps' });
  }
  const stepGeo = new THREE.CylinderGeometry(0.34, 0.38, 0.10, 9);
  for (let i = 0; i < 8; i++) {
    const t = i / 7;
    const wx = THREE.MathUtils.lerp(vg.x - 1.8, vg.x - 10.2, t);
    const wz = THREE.MathUtils.lerp(vg.z + 4.4, vg.z + 5.6, t) + Math.sin(t * Math.PI) * 1.1;
    const wy = getTerrainHeight(wx, wz);
    const stone = new THREE.Mesh(stepGeo, stepMat);
    stone.position.set(wx, wy + 0.03, wz);
    stone.scale.set(1.1 + rng() * 0.25, 1, 0.82 + rng() * 0.22);
    stone.rotation.y = rng() * Math.PI;
    stone.receiveShadow = true;
    root.add(stone);
  }

  // Collapse ~300 static fence, bed, shed, crop & stepping-stone meshes into ~18 merged draw calls!
  batchStaticMeshes(root);

  function update(elapsed, windStrength = 1.0, lanternIntensity = 0.0, lanternGlow = 0.12) {
    // Gentle breeze rustling the scarecrow's kimono sleeves & hat sway
    const sway = Math.sin(elapsed * 2.1) * 0.04 * (0.5 + windStrength * 0.5);
    scarecrow.group.rotation.z = sway * 0.35;
    scarecrow.sleeves[0].rotation.z = Math.sin(elapsed * 3.4) * 0.09 * windStrength;
    scarecrow.sleeves[1].rotation.z = Math.cos(elapsed * 3.1 + 0.7) * 0.09 * windStrength;

    // Warm farm gate lantern glow at Dusk & Night
    lanternGlowMat.emissiveIntensity = lanternGlow;
    const flicker = 1.0 + Math.sin(elapsed * 5.8) * 0.04;
    gateHalo.material.opacity = lanternIntensity > 0.05 ? Math.min(0.56, (lanternIntensity / 4.2) * 0.48 * flicker) : 0;
  }

  function setSeason(seasonId) {
    if (seasonId === 'autumn') {
      cropLeafFresh.color.set('#969d3b');
      cropLeafDark.color.set('#6d732b');
    } else if (seasonId === 'winter') {
      cropLeafFresh.color.set('#7a876c');
      cropLeafDark.color.set('#5a6452');
    } else if (seasonId === 'summer') {
      cropLeafFresh.color.set('#4c8f32');
      cropLeafDark.color.set('#2e5c24');
    } else {
      cropLeafFresh.color.set('#5c963b');
      cropLeafDark.color.set('#3b6d2e');
    }
  }

  return { group: root, update, setSeason };
}
