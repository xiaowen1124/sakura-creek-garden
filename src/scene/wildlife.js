import * as THREE from 'three';
import {
  LANDMARKS,
  STEPPING_STONES,
  WATER_Y,
  createRng,
  getCreekCenterX,
  getCreekHalfWidth,
  getTerrainHeight,
} from './layout.js';
import { getBridgeDeckY } from './architecture.js';
import {
  createBeeBodyTexture,
  createBirdPlumageTexture,
  createBirdWingFeatherTexture,
  createButterflyWingTexture,
  createDragonflyBodyTexture,
  createDragonflyWingTexture,
  createFrogSkinTexture,
  createLadybugTexture,
} from '../textures/wildlifeTextures.js';

function localToWorld(landmark, lx, ly, lz) {
  const c = Math.cos(landmark.rotY);
  const s = Math.sin(landmark.rotY);
  return new THREE.Vector3(
    landmark.x + lx * c + lz * s,
    landmark.padY + ly,
    landmark.z - lx * s + lz * c
  );
}

// Smooth shortest-angle angular interpolation
function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return a + diff * t;
}

// ============================================================================
// 1. REALISTIC JAPANESE DRAGONFLIES (赤蜻蛉 Akiakane / 蓝碧蜓 Ginyanma / 盐辛蜻蜓)
// ============================================================================
function createDragonflyAbdomenGeo() {
  const lenSegs = 20;
  const radSegs = 10;
  const verts = [];
  const uvs = [];
  const indices = [];

  for (let iz = 0; iz <= lenSegs; iz++) {
    const t = iz / lenSegs; // 0 = thorax join, 1 = tail tip
    const z = 0.005 - t * 0.168;
    // Authentic narrow waist at S3, subtle club fullness around S7-S8, crisp taper at S10
    const waist = 1.0 - 0.22 * Math.exp(-Math.pow((t - 0.24) / 0.14, 2));
    const club = 1.0 + 0.16 * Math.exp(-Math.pow((t - 0.76) / 0.15, 2));
    const endTaper = t > 0.88 ? 1.0 - ((t - 0.88) / 0.12) * 0.65 : 1.0;
    const rx = 0.0072 * waist * club * endTaper;
    const ry = 0.0080 * waist * club * endTaper;
    const droop = -Math.pow(t, 1.8) * 0.008;

    for (let ir = 0; ir <= radSegs; ir++) {
      const u = ir / radSegs;
      const a = u * Math.PI * 2;
      verts.push(Math.sin(a) * rx, Math.cos(a) * ry + droop, z);
      uvs.push(u, 1.0 - t);
    }
  }

  for (let iz = 0; iz < lenSegs; iz++) {
    for (let ir = 0; ir < radSegs; ir++) {
      const a = iz * (radSegs + 1) + ir;
      const b = a + 1;
      const c = a + (radSegs + 1);
      const d = c + 1;
      // z decreases with iz, x increases with ir at dorsal top => (a, b, c) produces outward normal!
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createDragonflyWingGeo(length, width) {
  const geo = new THREE.PlaneGeometry(length, width, 4, 2);
  // Subtle natural camber & shift root (u=0) to x=0
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + length * 0.5;
    const y = pos.getY(i);
    const u = x / length;
    const camber = Math.sin(u * Math.PI) * 0.003;
    pos.setXYZ(i, x, y, camber);
  }
  // Rotate +PI/2 around X so canvas top (leading costal edge + pterostigma) aligns with +Z forward
  geo.rotateX(Math.PI * 0.5);
  geo.computeVertexNormals();
  return geo;
}

function createDragonflyModel(species, shared) {
  const root = new THREE.Group();
  const bodyMat = shared.dragonflyBodyMats[species];
  const eyeColor = species === 'akiakane' ? '#8c2818' : species === 'ginyanma' ? '#1ea58e' : '#3d6f8c';
  const thoraxColor = species === 'akiakane' ? '#8e4522' : species === 'ginyanma' ? '#2c7e54' : '#587890';

  const thoraxMat = new THREE.MeshPhysicalMaterial({
    color: thoraxColor,
    roughness: 0.32,
    metalness: 0.28,
    clearcoat: 0.55,
  });
  const eyeMat = new THREE.MeshPhysicalMaterial({
    color: eyeColor,
    roughness: 0.14,
    metalness: 0.35,
    clearcoat: 0.85,
  });

  // Sculpted muscular synthorax tilted forward organically
  const thorax = new THREE.Mesh(shared.dfThoraxGeo, thoraxMat);
  thorax.position.set(0, 0.004, 0.025);
  thorax.rotation.x = 0.28;
  thorax.castShadow = true;
  root.add(thorax);

  // Sculpted head with twin wrap-around faceted compound eyes
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.009, 0.056);
  const headCore = new THREE.Mesh(shared.dfHeadCoreGeo, thoraxMat);
  const eyeL = new THREE.Mesh(shared.dfEyeGeo, eyeMat);
  eyeL.position.set(-0.0082, 0.002, 0.003);
  const eyeR = new THREE.Mesh(shared.dfEyeGeo, eyeMat);
  eyeR.position.set(0.0082, 0.002, 0.003);
  headGroup.add(headCore, eyeL, eyeR);
  root.add(headGroup);

  // 10-segment tapered articulated abdomen + twin cerci tail pincers
  const abdomen = new THREE.Mesh(shared.dfAbdomenGeo, bodyMat);
  abdomen.castShadow = true;
  root.add(abdomen);

  for (const sx of [-1, 1]) {
    const cercus = new THREE.Mesh(shared.dfCercusGeo, shared.darkChitinMat);
    cercus.position.set(sx * 0.0026, -0.008, -0.167);
    cercus.rotation.set(Math.PI * 0.5, 0, sx * 0.14);
    root.add(cercus);
  }

  // Six slender tucked legs beneath thorax
  for (const sx of [-1, 1]) {
    for (let li = 0; li < 3; li++) {
      const leg = new THREE.Mesh(shared.dfLegGeo, shared.darkChitinMat);
      leg.position.set(sx * 0.009, -0.011, 0.036 - li * 0.012);
      leg.rotation.set(0.35 + li * 0.22, 0, sx * -0.45);
      root.add(leg);
    }
  }

  // Four translucent veined wings (2 forewings + 2 slightly wider hindwings)
  const wingMat = shared.dragonflyWingMats[species];
  const makeWing = (geo, side, y, z) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.010, y, z);
    const mesh = new THREE.Mesh(geo, wingMat);
    if (side < 0) mesh.scale.x = -1;
    pivot.add(mesh);
    root.add(pivot);
    return pivot;
  };

  const foreL = makeWing(shared.dfForeWingGeo, -1, 0.016, 0.030);
  const foreR = makeWing(shared.dfForeWingGeo, 1, 0.016, 0.030);
  const hindL = makeWing(shared.dfHindWingGeo, -1, 0.014, 0.015);
  const hindR = makeWing(shared.dfHindWingGeo, 1, 0.014, 0.015);

  return { root, abdomen, foreL, foreR, hindL, hindR };
}

// ============================================================================
// 2. REALISTIC JAPANESE BUTTERFLIES (黄凤蝶 / 琉璃凤蝶 / 纹白蝶)
// ============================================================================
function createButterflyWingGeo(width, height) {
  const geo = new THREE.PlaneGeometry(width, height, 4, 4);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + width * 0.5; // 0 at body, +width at tip
    const y = pos.getY(i);
    const u = x / width;
    // Gentle organic cup & slight trailing edge ripple
    const camber = Math.sin(u * Math.PI) * 0.007 - u * u * 0.005;
    pos.setXYZ(i, x, y, camber);
  }
  // +PI/2 puts canvas top (forewing leading edge) toward +Z forward, swallowtail toward -Z!
  geo.rotateX(Math.PI * 0.5);
  geo.computeVertexNormals();
  return geo;
}

function createButterflyModel(species, shared) {
  const root = new THREE.Group();
  const isWhite = species === 'monshiro';
  const bodyColor = isWhite ? '#4d4a44' : '#1b1817';
  const bodyMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.78 });

  // Fuzzy thorax + slender segmented abdomen + head
  const thorax = new THREE.Mesh(shared.bfThoraxGeo, bodyMat);
  thorax.position.set(0, 0, 0.012);
  const abdomen = new THREE.Mesh(shared.bfAbdomenGeo, bodyMat);
  abdomen.rotation.x = Math.PI * 0.5;
  abdomen.position.set(0, -0.002, -0.022);
  const head = new THREE.Mesh(shared.bfHeadGeo, bodyMat);
  head.position.set(0, 0.002, 0.030);
  root.add(thorax, abdomen, head);

  // Twin graceful curved club-tipped antennae
  for (const sx of [-1, 1]) {
    const ant = new THREE.Mesh(shared.bfAntennaGeo, shared.darkChitinMat);
    ant.position.set(sx * 0.003, 0.005, 0.032);
    ant.scale.x = sx;
    root.add(ant);
  }

  // Articulated left & right wings
  const wingMat = shared.butterflyWingMats[species];
  const leftPivot = new THREE.Group();
  leftPivot.position.set(-0.004, 0.004, 0.006);
  const leftWing = new THREE.Mesh(shared.bfWingGeo, wingMat);
  leftWing.scale.x = -1;
  leftWing.castShadow = true;
  leftPivot.add(leftWing);

  const rightPivot = new THREE.Group();
  rightPivot.position.set(0.004, 0.004, 0.006);
  const rightWing = new THREE.Mesh(shared.bfWingGeo, wingMat);
  rightWing.castShadow = true;
  rightPivot.add(rightWing);

  root.add(leftPivot, rightPivot);
  return { root, leftPivot, rightPivot };
}

// ============================================================================
// 3. FUZZY HONEYBEES / BUMBLEBEES (蜜蜂 / 熊蜂)
// ============================================================================
function createBeeModel(shared) {
  const root = new THREE.Group();

  // Plump striped velvet abdomen
  const abdomen = new THREE.Mesh(shared.beeAbdomenGeo, shared.beeAbdomenMat);
  abdomen.rotation.x = Math.PI * 0.5 - 0.16;
  abdomen.position.set(0, -0.004, -0.020);
  abdomen.castShadow = true;

  // Fuzzy warm golden-ochre thorax
  const thorax = new THREE.Mesh(shared.beeThoraxGeo, shared.beeThoraxMat);
  thorax.position.set(0, 0.002, 0.011);

  // Dark head + bent antennae
  const head = new THREE.Mesh(shared.beeHeadGeo, shared.darkChitinMat);
  head.position.set(0, -0.001, 0.029);
  root.add(abdomen, thorax, head);

  for (const sx of [-1, 1]) {
    const ant = new THREE.Mesh(shared.beeAntennaGeo, shared.darkChitinMat);
    ant.position.set(sx * 0.004, 0.003, 0.034);
    ant.rotation.set(0.55, sx * 0.35, 0);
    root.add(ant);

    // Tucked fuzzy hind legs with tiny golden pollen basket
    const leg = new THREE.Mesh(shared.beeLegGeo, shared.darkChitinMat);
    leg.position.set(sx * 0.010, -0.014, 0.002);
    leg.rotation.set(0.45, 0, sx * -0.22);
    root.add(leg);
  }

  const wingL = new THREE.Group();
  wingL.position.set(-0.008, 0.011, 0.012);
  const wMeshL = new THREE.Mesh(shared.beeWingGeo, shared.beeWingMat);
  wMeshL.scale.x = -1;
  wingL.add(wMeshL);

  const wingR = new THREE.Group();
  wingR.position.set(0.008, 0.011, 0.012);
  const wMeshR = new THREE.Mesh(shared.beeWingGeo, shared.beeWingMat);
  wingR.add(wMeshR);

  root.add(wingL, wingR);
  return { root, wingL, wingR };
}

// ============================================================================
// 4. GLOSSY SEVEN-SPOT LADYBUGS (七星瓢虫)
// ============================================================================
function createLadybugShellGeo() {
  const geo = new THREE.SphereGeometry(0.026, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.54);
  geo.scale(0.92, 0.72, 1.15);
  const pos = geo.attributes.position;
  const uvs = geo.attributes.uv;
  // Clean top-down planar UV projection so all 7 spots & suture seam sit symmetrically
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const u = THREE.MathUtils.clamp(0.5 + x / 0.048, 0.02, 0.98);
    const v = THREE.MathUtils.clamp(0.5 + z / 0.060, 0.02, 0.98);
    uvs.setXY(i, u, v);
  }
  geo.computeVertexNormals();
  return geo;
}

function createLadybugModel(shared) {
  const root = new THREE.Group();

  // Glossy red 7-spot domed elytra
  const shell = new THREE.Mesh(shared.ladybugShellGeo, shared.ladybugMat);
  shell.position.y = 0.004;
  shell.castShadow = true;
  root.add(shell);

  // Flat dark underside
  const belly = new THREE.Mesh(shared.ladybugBellyGeo, shared.darkChitinMat);
  belly.rotation.x = -Math.PI * 0.5;
  belly.position.y = 0.004;
  root.add(belly);

  // Glossy black pronotum + twin tiny white cheek spots + head
  const pronotum = new THREE.Mesh(shared.ladybugPronotumGeo, shared.darkGlossMat);
  pronotum.position.set(0, 0.009, 0.027);
  root.add(pronotum);

  for (const sx of [-1, 1]) {
    const dot = new THREE.Mesh(shared.ladybugDotGeo, shared.whiteMat);
    dot.position.set(sx * 0.009, 0.014, 0.030);
    root.add(dot);
  }

  // Six delicate crawling legs
  for (const sx of [-1, 1]) {
    for (let li = 0; li < 3; li++) {
      const leg = new THREE.Mesh(shared.ladybugLegGeo, shared.darkChitinMat);
      leg.position.set(sx * 0.022, 0.003, 0.014 - li * 0.015);
      leg.rotation.set(0, sx * (0.25 - li * 0.28), sx * 1.15);
      root.add(leg);
    }
  }

  return { root };
}

// ============================================================================
// 5. CREEK WATER STRIDERS (水黾)
// ============================================================================
function createWaterStriderModel(shared) {
  const root = new THREE.Group();

  const body = new THREE.Mesh(shared.striderBodyGeo, shared.darkChitinMat);
  body.rotation.x = Math.PI * 0.5;
  body.position.y = 0.012;
  root.add(body);

  // Four long splayed skating legs + faint surface-tension dimple rings where feet touch water
  const legSpecs = [
    { sx: -1, z0: 0.006, z1: 0.048, x1: -0.072 },
    { sx: 1, z0: 0.006, z1: 0.048, x1: 0.072 },
    { sx: -1, z0: -0.012, z1: -0.078, x1: -0.056 },
    { sx: 1, z0: -0.012, z1: -0.078, x1: 0.056 },
  ];
  for (const ls of legSpecs) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(ls.sx * 0.005, 0.012, ls.z0),
      new THREE.Vector3(ls.x1 * 0.52, 0.022, (ls.z0 + ls.z1) * 0.45),
      new THREE.Vector3(ls.x1, 0.001, ls.z1),
    ]);
    const leg = new THREE.Mesh(new THREE.TubeGeometry(curve, 6, 0.0015, 4, false), shared.darkChitinMat);
    root.add(leg);

    const dimple = new THREE.Mesh(shared.striderDimpleGeo, shared.striderDimpleMat);
    dimple.rotation.x = -Math.PI * 0.5;
    dimple.position.set(ls.x1, 0.002, ls.z1);
    root.add(dimple);
  }

  return { root };
}

// ============================================================================
// 6. REALISTIC JAPANESE SONGBIRDS (翠鸟 Kingfisher / 绣眼鸟 Mejiro / 麻雀 Sparrow)
// ============================================================================
function createBirdBodyGeometry() {
  const lenSegs = 20;
  const radSegs = 16;
  const verts = [];
  const uvs = [];
  const indices = [];

  for (let iz = 0; iz <= lenSegs; iz++) {
    const v = iz / lenSegs; // 0 = neck/breast front (+Z), 1 = tail base (-Z)
    const z = 0.095 - v * 0.215;

    // Streamlined avian teardrop profile: plump chest at v ≈ 0.30, smooth taper toward tail base
    const profile = Math.pow(Math.sin(Math.min(1, v) * Math.PI), 0.72);
    const chestFull = 1.0 + 0.16 * Math.exp(-Math.pow((v - 0.30) / 0.22, 2));
    const rx = Math.max(0.006, 0.048 * profile * chestFull);
    const ry = Math.max(0.006, 0.052 * profile * chestFull);

    // Subtle avian posture lift: breast slightly higher forward, back gently sloping toward tail
    const centerY = 0.012 * Math.cos(v * Math.PI) - 0.008 * v;

    for (let ir = 0; ir <= radSegs; ir++) {
      const u = ir / radSegs;
      const a = u * Math.PI * 2;
      const x = Math.sin(a) * rx;
      // Slightly fuller ventral breast curve, smoother dorsal back
      const cy = Math.cos(a);
      const y = (cy >= 0 ? cy * ry * 0.90 : cy * ry * 1.08) + centerY;
      verts.push(x, y, z);
      // uv.y = 1.0 - v so throat/breast (v=0) maps cleanly to canvas top (y=0)
      uvs.push(u, 1.0 - v);
    }
  }

  for (let iz = 0; iz < lenSegs; iz++) {
    for (let ir = 0; ir < radSegs; ir++) {
      const a = iz * (radSegs + 1) + ir;
      const b = a + 1;
      const c = a + (radSegs + 1);
      const d = c + 1;
      // z decreases with iz, x increases with ir at dorsal top => (a, b, c) produces outward normal!
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createBirdFoldedWingGeometry() {
  // Sleek curved almond-shaped folded wing cloak hugging a perched songbird's flank
  const geo = new THREE.SphereGeometry(1, 14, 10, 0, Math.PI, 0, Math.PI);
  const pos = geo.attributes.position;
  const uvs = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i); // [-1, 1]
    const y = pos.getY(i); // [-1, 1]
    const z = pos.getZ(i); // [0, 1] outward dome
    // Taper smoothly toward rear primary wingtips (x -> -1)
    const backT = THREE.MathUtils.clamp((1 - x) * 0.5, 0, 1);
    const taperY = 1.0 - backT * 0.42;
    const pz = x * 0.088; // forward (+Z) to rear primary tips (-Z)
    const py = y * 0.036 * taperY - backT * 0.012;
    const px = z * 0.018 * (1.0 - backT * 0.35); // gentle outward cloak curvature
    pos.setXYZ(i, px, py, pz);
    // Map feather texture cleanly from shoulder (u=0) to primary wingtips (u=1)
    uvs.setXY(i, backT, 0.5 + y * 0.45);
  }
  geo.computeVertexNormals();
  return geo;
}

function createBirdWingGeometry() {
  const w = 0.195;
  const h = 0.095;
  const geo = new THREE.PlaneGeometry(w, h, 5, 3);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + w * 0.5; // 0 at shoulder, +w at primary tip
    const y = pos.getY(i);
    const u = x / w;
    // Authentic airfoil camber (arched top, subtly cupped underside)
    const arch = Math.sin(u * Math.PI) * 0.014 - u * u * 0.008;
    pos.setXYZ(i, x, y, arch);
  }
  // +PI/2 aligns canvas top (leading wing covert shoulder) to +Z forward, flight feathers trailing -Z!
  geo.rotateX(Math.PI * 0.5);
  geo.computeVertexNormals();
  return geo;
}

function createSongbirdModel(species, shared) {
  const root = new THREE.Group();

  // Body pivot lifted cleanly above slender legs so toes rest flush at local y = 0.0!
  const bodyPivot = new THREE.Group();
  bodyPivot.position.set(0, 0.095, 0);
  root.add(bodyPivot);

  const torso = new THREE.Mesh(shared.birdBodyGeo, shared.birdBodyMats[species]);
  torso.castShadow = true;
  torso.receiveShadow = true;
  bodyPivot.add(torso);

  // Articulated Head Pivot (cocks inquisitively, looks around, pecks)
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.044, 0.078);
  bodyPivot.add(headPivot);

  const crownHex = species === 'kingfisher' ? '#137e9e' : species === 'sparrow' ? '#7b4628' : '#73943a';
  const cheekHex = species === 'kingfisher' ? '#d46728' : species === 'sparrow' ? '#efe9dd' : '#e8dd58';
  const crownMat = new THREE.MeshStandardMaterial({ color: crownHex, roughness: 0.65 });
  const cheekMat = new THREE.MeshStandardMaterial({ color: cheekHex, roughness: 0.72 });

  const skull = new THREE.Mesh(shared.birdHeadGeo, crownMat);
  skull.castShadow = true;
  headPivot.add(skull);

  // Distinct species cheek patches
  for (const sx of [-1, 1]) {
    const cheek = new THREE.Mesh(shared.birdCheekGeo, cheekMat);
    cheek.position.set(sx * 0.022, -0.007, 0.006);
    headPivot.add(cheek);

    // Signature black cheek spot on Japanese Tree Sparrow
    if (species === 'sparrow') {
      const spot = new THREE.Mesh(shared.birdEyeGeo, shared.darkGlossMat);
      spot.scale.set(0.6, 0.85, 0.9);
      spot.position.set(sx * 0.032, -0.009, 0.003);
      headPivot.add(spot);
    }

    // Glossy obsidian eye + tiny bright catchlight
    const eye = new THREE.Mesh(shared.birdEyeGeo, shared.darkGlossMat);
    eye.position.set(sx * 0.026, 0.007, 0.021);
    headPivot.add(eye);

    const glint = new THREE.Mesh(shared.birdGlintGeo, shared.whiteMat);
    glint.position.set(sx * 0.0285, 0.009, 0.0245);
    headPivot.add(glint);

    // Iconic bright white eye-ring on Japanese White-eye (绣眼鸟 Mejiro!)
    if (species === 'mejiro') {
      const ring = new THREE.Mesh(shared.mejiroRingGeo, shared.whiteMat);
      ring.position.set(sx * 0.027, 0.007, 0.021);
      ring.rotation.y = sx * 1.15;
      headPivot.add(ring);
    }
  }

  // Species-authentic sculpted Beak
  const beakLen = species === 'kingfisher' ? 0.092 : species === 'mejiro' ? 0.042 : 0.034;
  const beakRad = species === 'sparrow' ? 0.011 : species === 'kingfisher' ? 0.010 : 0.0075;
  const beakGeo = new THREE.ConeGeometry(beakRad, beakLen, 8);
  beakGeo.rotateX(Math.PI * 0.5);
  const beakMat = new THREE.MeshStandardMaterial({
    color: species === 'kingfisher' ? '#2c2524' : species === 'sparrow' ? '#3a3430' : '#35322e',
    roughness: 0.35,
  });
  const beak = new THREE.Mesh(beakGeo, beakMat);
  beak.position.set(0, -0.002, 0.033 + beakLen * 0.44);
  headPivot.add(beak);

  if (species === 'kingfisher') {
    // Burnt-orange lower mandible accent typical of Japanese Kingfisher
    const lowerBeak = new THREE.Mesh(
      new THREE.ConeGeometry(0.0075, beakLen * 0.72, 6).rotateX(Math.PI * 0.5),
      new THREE.MeshStandardMaterial({ color: '#d45824', roughness: 0.35 })
    );
    lowerBeak.position.set(0, -0.006, 0.032 + beakLen * 0.32);
    headPivot.add(lowerBeak);
  }

  // Articulated Left & Right Spreading Flight Wings (shown when flying!)
  const wingMat = shared.birdWingMats[species];
  const flightWingsGroup = new THREE.Group();
  const leftWingPivot = new THREE.Group();
  leftWingPivot.position.set(-0.042, 0.018, 0.026);
  const leftWingMesh = new THREE.Mesh(shared.birdWingGeo, wingMat);
  leftWingMesh.scale.x = -1;
  leftWingMesh.castShadow = true;
  leftWingPivot.add(leftWingMesh);

  const rightWingPivot = new THREE.Group();
  rightWingPivot.position.set(0.042, 0.018, 0.026);
  const rightWingMesh = new THREE.Mesh(shared.birdWingGeo, wingMat);
  rightWingMesh.castShadow = true;
  rightWingPivot.add(rightWingMesh);
  flightWingsGroup.add(leftWingPivot, rightWingPivot);
  bodyPivot.add(flightWingsGroup);

  // Sleek Anatomical Folded Wing Cloaks hugging left & right flanks when perched!
  const foldedWingsGroup = new THREE.Group();
  const foldedMat = shared.birdFoldedWingMats[species];
  for (const sx of [-1, 1]) {
    const fw = new THREE.Mesh(shared.birdFoldedWingGeo, foldedMat);
    fw.scale.x = sx;
    fw.position.set(sx * 0.037, 0.004, -0.022);
    fw.rotation.set(-0.14, sx * -0.10, sx * 0.14);
    fw.castShadow = true;
    foldedWingsGroup.add(fw);
  }
  bodyPivot.add(foldedWingsGroup);

  // Articulated Fanned Tail Feathers (5 overlapping rectrices)
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, -0.002, -0.102);
  const tailLen = species === 'kingfisher' ? 0.068 : 0.115;
  const tailColor = species === 'kingfisher' ? '#0e6d94' : species === 'sparrow' ? '#5c3c28' : '#4d642b';
  const tailMat = new THREE.MeshStandardMaterial({ color: tailColor, roughness: 0.68, side: THREE.DoubleSide });
  const featherGeo = new THREE.PlaneGeometry(0.022, tailLen);
  featherGeo.translate(0, -tailLen * 0.5, 0);
  featherGeo.rotateX(Math.PI * 0.5);

  for (let i = -2; i <= 2; i++) {
    const f = new THREE.Mesh(featherGeo, tailMat);
    f.rotation.y = i * 0.10;
    f.position.y = Math.abs(i) * -0.0012;
    tailPivot.add(f);
  }
  bodyPivot.add(tailPivot);

  // Delicate Tarsus Legs & Grasping Claws (touching exact local y = 0.0!)
  const legMat = new THREE.MeshStandardMaterial({
    color: species === 'kingfisher' ? '#d95428' : '#584436',
    roughness: 0.6,
  });
  const legsGroup = new THREE.Group();
  for (const sx of [-1, 1]) {
    const leg = new THREE.Mesh(shared.birdLegGeo, legMat);
    leg.position.set(sx * 0.022, 0.036, 0.002);
    leg.rotation.x = -0.14;
    legsGroup.add(leg);

    // 3 forward grasping toes + 1 rear hallux resting flat at y = 0.002
    for (const ang of [-0.36, 0, 0.36]) {
      const toe = new THREE.Mesh(shared.birdToeGeo, legMat);
      toe.position.set(sx * 0.022 + Math.sin(ang) * 0.012, 0.002, 0.012 + Math.cos(ang) * 0.012);
      toe.rotation.set(Math.PI * 0.5, 0, -ang);
      legsGroup.add(toe);
    }
    const backToe = new THREE.Mesh(shared.birdToeGeo, legMat);
    backToe.position.set(sx * 0.022, 0.002, -0.014);
    backToe.rotation.x = Math.PI * 0.5;
    legsGroup.add(backToe);
  }
  root.add(legsGroup);

  return {
    root,
    bodyPivot,
    headPivot,
    flightWingsGroup,
    foldedWingsGroup,
    leftWingPivot,
    rightWingPivot,
    tailPivot,
    legsGroup,
  };
}

// ============================================================================
// 7. REALISTIC JAPANESE FROGS (日本雨蛙 Amagaeru & 黑斑池蛙 Tonosamagaeru)
// ============================================================================
function createFrogBodyGeometry() {
  const lenSegs = 20;
  const radSegs = 16;
  const verts = [];
  const uvs = [];
  const indices = [];

  for (let iz = 0; iz <= lenSegs; iz++) {
    const v = iz / lenSegs; // 0 = rounded snout (+Z), 1 = rump (-Z)
    const z = 0.072 - v * 0.142;

    // Wide pointed-oval frog silhouette with gentle waist & plump flanks
    const snoutW = v < 0.25 ? Math.pow(Math.sin((v / 0.25) * Math.PI * 0.5), 0.72) * 0.76 : 1.0;
    const rumpW = v > 0.65 ? Math.pow(Math.cos(((v - 0.65) / 0.35) * Math.PI * 0.5), 0.68) : 1.0;
    const bellySwell = 1.0 + 0.16 * Math.sin(Math.min(1, v) * Math.PI);
    const rx = Math.max(0.004, 0.044 * snoutW * rumpW * bellySwell);

    // Classic dorsal sacral arch (slight bump around v = 0.62) & flatter underside
    const archH = Math.pow(Math.sin(Math.min(1, v) * Math.PI), 0.66);
    const sacralBump = 0.006 * Math.exp(-Math.pow((v - 0.62) / 0.16, 2));
    const ry = Math.max(0.004, 0.029 * archH);

    // Slight natural forward snout elevation
    const yLift = (1.0 - v) * 0.016;

    for (let ir = 0; ir <= radSegs; ir++) {
      const u = ir / radSegs;
      const a = u * Math.PI * 2;
      const sinA = Math.sin(a);
      const cosA = Math.cos(a);
      const x = sinA * rx;
      // Subtle twin dorsolateral ridges along back
      const ridge = cosA > 0.35 ? Math.exp(-Math.pow((Math.abs(sinA) - 0.52) / 0.18, 2)) * 0.0025 : 0;
      const y = (cosA >= 0 ? cosA * ry + sacralBump + ridge : cosA * ry * 0.62) + yLift;
      verts.push(x, y, z);
      uvs.push(u, 1.0 - v);
    }
  }

  for (let iz = 0; iz < lenSegs; iz++) {
    for (let ir = 0; ir < radSegs; ir++) {
      const a = iz * (radSegs + 1) + ir;
      const b = a + 1;
      const c = a + (radSegs + 1);
      const d = c + 1;
      // z decreases with iz, x increases with ir at dorsal top => (a, b, c) produces outward normal!
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createFrogModel(species, shared) {
  const root = new THREE.Group();

  // Body pivot pitches slightly upward when crouched, flattens when leaping
  const bodyPivot = new THREE.Group();
  bodyPivot.position.set(0, 0.032, 0);
  bodyPivot.rotation.x = -0.32;
  root.add(bodyPivot);

  const skinMat = shared.frogSkinMats[species];
  const limbMat = shared.frogLimbMats[species];

  const torso = new THREE.Mesh(shared.frogBodyGeo, skinMat);
  torso.castShadow = true;
  torso.receiveShadow = true;
  bodyPivot.add(torso);

  // Inflatable creamy-ivory vocal sac under lower jaw (visibly puffs while breathing & croaking!)
  const vocalSac = new THREE.Mesh(shared.frogSacGeo, shared.frogBellyMat);
  vocalSac.position.set(0, -0.002, 0.034);
  bodyPivot.add(vocalSac);

  // Prominent bulging amber-gold frog eyes with horizontal dark slit pupils & brow domes
  for (const sx of [-1, 1]) {
    const brow = new THREE.Mesh(shared.frogBrowGeo, limbMat);
    brow.position.set(sx * 0.024, 0.025, 0.036);
    bodyPivot.add(brow);

    const iris = new THREE.Mesh(shared.frogIrisGeo, shared.frogIrisMat);
    iris.position.set(sx * 0.027, 0.026, 0.041);
    bodyPivot.add(iris);

    const pupil = new THREE.Mesh(shared.frogPupilGeo, shared.darkGlossMat);
    pupil.position.set(sx * 0.030, 0.0265, 0.044);
    pupil.rotation.y = sx * 0.55;
    bodyPivot.add(pupil);
  }

  // Articulated 3-segment Z-folded Muscular Hind Legs (extend smoothly backward mid-hop!)
  const makeHindLeg = (side) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.024, 0.018, -0.044);

    // Plump muscular thigh tucked cleanly beside the frog's flank
    const thigh = new THREE.Mesh(shared.frogThighGeo, limbMat);
    thigh.rotation.x = Math.PI * 0.5;
    thigh.position.set(side * 0.011, 0.002, 0.024);
    thigh.rotation.z = side * -0.34;
    thigh.castShadow = true;
    hip.add(thigh);

    // Folded calf + long webbed foot extending forward
    const knee = new THREE.Group();
    knee.position.set(side * 0.024, -0.003, 0.048);
    const calf = new THREE.Mesh(shared.frogCalfGeo, limbMat);
    calf.rotation.x = Math.PI * 0.5;
    calf.position.set(side * 0.003, -0.004, -0.026);
    knee.add(calf);

    const foot = new THREE.Group();
    foot.position.set(side * 0.006, -0.012, -0.048);
    // Three splayed long toes + subtle translucent webbing
    for (const ang of [-0.36, 0.0, 0.36]) {
      const toe = new THREE.Mesh(shared.frogHindToeGeo, limbMat);
      toe.position.set(Math.sin(ang + side * 0.25) * 0.018, 0, Math.cos(ang + side * 0.25) * 0.022);
      toe.rotation.set(Math.PI * 0.5, 0, -(ang + side * 0.25));
      foot.add(toe);
    }
    const web = new THREE.Mesh(shared.frogWebGeo, shared.frogWebMat);
    web.rotation.x = -Math.PI * 0.5;
    web.position.set(side * 0.006, 0.001, 0.018);
    foot.add(web);

    knee.add(foot);
    hip.add(knee);
    root.add(hip);
    return { hip, knee, foot };
  };

  const hindL = makeHindLeg(-1);
  const hindR = makeHindLeg(1);

  // Bracing Forelegs with 4 delicate splayed toes resting flush at y = 0.0
  const makeForeLeg = (side) => {
    const sh = new THREE.Group();
    sh.position.set(side * 0.032, 0.036, 0.026);
    const arm = new THREE.Mesh(shared.frogForearmGeo, limbMat);
    arm.position.set(side * 0.006, -0.018, 0.008);
    arm.rotation.set(0.32, 0, side * -0.22);
    arm.castShadow = true;
    sh.add(arm);

    for (const ang of [-0.45, -0.1, 0.28]) {
      const toe = new THREE.Mesh(shared.frogForeToeGeo, limbMat);
      toe.position.set(side * 0.010 + Math.sin(ang) * 0.009, -0.034, 0.016 + Math.cos(ang) * 0.009);
      toe.rotation.set(Math.PI * 0.5, 0, -ang);
      sh.add(toe);
    }
    root.add(sh);
    return sh;
  };

  const foreL = makeForeLeg(-1);
  const foreR = makeForeLeg(1);

  return { root, bodyPivot, vocalSac, hindL, hindR, foreL, foreR };
}

// ============================================================================
// MAIN WILDLIFE ORCHESTRATOR
// ============================================================================
export function buildGardenWildlife({
  lilyPadAnchors = [],
  boulderPerches = [],
  lanternPerches = [],
  branchPerches = [],
  bloomShrubs = [],
} = {}) {
  const root = new THREE.Group();
  root.name = 'GardenWildlifeEcosystem';
  const rng = createRng(9042);

  // Shared geometries & realistic PBR materials (minimizes GPU memory & draw overhead)
  const shared = {
    darkChitinMat: new THREE.MeshStandardMaterial({ color: '#1c1816', roughness: 0.42, metalness: 0.15 }),
    darkGlossMat: new THREE.MeshPhysicalMaterial({ color: '#121010', roughness: 0.08, clearcoat: 0.9 }),
    whiteMat: new THREE.MeshStandardMaterial({ color: '#f8f6f0', roughness: 0.45 }),

    // Dragonfly assets
    dfAbdomenGeo: createDragonflyAbdomenGeo(),
    dfThoraxGeo: new THREE.SphereGeometry(0.014, 12, 10).scale(0.85, 1.08, 1.45),
    dfHeadCoreGeo: new THREE.SphereGeometry(0.009, 10, 8),
    dfEyeGeo: new THREE.SphereGeometry(0.0095, 12, 10).scale(0.86, 1.05, 1.05),
    dfCercusGeo: new THREE.ConeGeometry(0.0014, 0.014, 5),
    dfLegGeo: new THREE.CylinderGeometry(0.0011, 0.0007, 0.024, 4),
    dfForeWingGeo: createDragonflyWingGeo(0.128, 0.036),
    dfHindWingGeo: createDragonflyWingGeo(0.122, 0.044),
    dragonflyBodyMats: {
      akiakane: new THREE.MeshPhysicalMaterial({
        map: createDragonflyBodyTexture('akiakane'),
        roughness: 0.28,
        metalness: 0.25,
        clearcoat: 0.55,
      }),
      ginyanma: new THREE.MeshPhysicalMaterial({
        map: createDragonflyBodyTexture('ginyanma'),
        roughness: 0.22,
        metalness: 0.42,
        clearcoat: 0.72,
      }),
      shiokara: new THREE.MeshPhysicalMaterial({
        map: createDragonflyBodyTexture('shiokara'),
        roughness: 0.34,
        metalness: 0.22,
        clearcoat: 0.45,
      }),
    },
    dragonflyWingMats: {
      akiakane: new THREE.MeshPhysicalMaterial({
        map: createDragonflyWingTexture('rgba(236, 178, 96, 0.46)', '#4c1e12'),
        transparent: true,
        opacity: 0.92,
        alphaTest: 0.04,
        roughness: 0.14,
        metalness: 0.12,
        clearcoat: 0.8,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
      ginyanma: new THREE.MeshPhysicalMaterial({
        map: createDragonflyWingTexture('rgba(165, 224, 232, 0.34)', '#1c2b36'),
        transparent: true,
        opacity: 0.90,
        alphaTest: 0.04,
        roughness: 0.12,
        metalness: 0.18,
        clearcoat: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
      shiokara: new THREE.MeshPhysicalMaterial({
        map: createDragonflyWingTexture('rgba(195, 218, 238, 0.34)', '#2a2a30'),
        transparent: true,
        opacity: 0.90,
        alphaTest: 0.04,
        roughness: 0.14,
        metalness: 0.14,
        clearcoat: 0.75,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    },

    // Butterfly assets
    bfThoraxGeo: new THREE.SphereGeometry(0.008, 10, 8).scale(0.85, 0.92, 1.55),
    bfAbdomenGeo: new THREE.CapsuleGeometry(0.0052, 0.036, 5, 8),
    bfHeadGeo: new THREE.SphereGeometry(0.0065, 8, 8),
    bfAntennaGeo: new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0.008, 0.012, 0.016),
        new THREE.Vector3(0.018, 0.018, 0.032),
      ]),
      6,
      0.0009,
      4,
      false
    ),
    bfWingGeo: createButterflyWingGeo(0.108, 0.128),
    butterflyWingMats: {
      ageha: new THREE.MeshStandardMaterial({
        map: createButterflyWingTexture('ageha'),
        transparent: true,
        alphaTest: 0.25,
        roughness: 0.62,
        side: THREE.DoubleSide,
      }),
      kuroageha: new THREE.MeshPhysicalMaterial({
        map: createButterflyWingTexture('kuroageha'),
        transparent: true,
        alphaTest: 0.25,
        roughness: 0.38,
        metalness: 0.22,
        clearcoat: 0.35,
        side: THREE.DoubleSide,
      }),
      monshiro: new THREE.MeshStandardMaterial({
        map: createButterflyWingTexture('monshiro'),
        transparent: true,
        alphaTest: 0.25,
        roughness: 0.68,
        side: THREE.DoubleSide,
      }),
    },

    // Bee assets
    beeAbdomenGeo: new THREE.SphereGeometry(0.015, 12, 10).scale(0.92, 1.38, 0.92),
    beeThoraxGeo: new THREE.SphereGeometry(0.013, 10, 8),
    beeHeadGeo: new THREE.SphereGeometry(0.0085, 8, 8),
    beeAntennaGeo: new THREE.CylinderGeometry(0.0008, 0.0008, 0.014, 4),
    beeLegGeo: new THREE.CylinderGeometry(0.0014, 0.001, 0.018, 4),
    beeWingGeo: createDragonflyWingGeo(0.036, 0.018),
    beeAbdomenMat: new THREE.MeshStandardMaterial({ map: createBeeBodyTexture(), roughness: 0.84 }),
    beeThoraxMat: new THREE.MeshStandardMaterial({ color: '#c48628', roughness: 0.92 }),
    beeWingMat: new THREE.MeshPhysicalMaterial({
      map: createDragonflyWingTexture('rgba(245, 240, 224, 0.25)', '#5c4b34'),
      transparent: true,
      opacity: 0.72,
      alphaTest: 0.04,
      roughness: 0.15,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),

    // Ladybug assets
    ladybugShellGeo: createLadybugShellGeo(),
    ladybugBellyGeo: new THREE.CircleGeometry(0.024, 12),
    ladybugPronotumGeo: new THREE.SphereGeometry(0.013, 10, 8).scale(1.1, 0.65, 0.85),
    ladybugDotGeo: new THREE.SphereGeometry(0.0028, 6, 6),
    ladybugLegGeo: new THREE.CylinderGeometry(0.0012, 0.0009, 0.014, 4),
    ladybugMat: new THREE.MeshPhysicalMaterial({
      map: createLadybugTexture(),
      roughness: 0.14,
      clearcoat: 0.95,
      clearcoatRoughness: 0.08,
    }),

    // Water strider assets
    striderBodyGeo: new THREE.CapsuleGeometry(0.0042, 0.044, 5, 8),
    striderDimpleGeo: new THREE.RingGeometry(0.004, 0.011, 10),
    striderDimpleMat: new THREE.MeshBasicMaterial({
      color: '#e5f4f6',
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    }),

    // Songbird assets
    birdBodyGeo: createBirdBodyGeometry(),
    birdWingGeo: createBirdWingGeometry(),
    birdFoldedWingGeo: createBirdFoldedWingGeometry(),
    birdHeadGeo: new THREE.SphereGeometry(0.036, 14, 12).scale(0.95, 0.94, 1.08),
    birdCheekGeo: new THREE.SphereGeometry(0.019, 10, 8).scale(0.72, 0.82, 1.0),
    birdEyeGeo: new THREE.SphereGeometry(0.0068, 10, 8),
    birdGlintGeo: new THREE.SphereGeometry(0.0020, 6, 6),
    mejiroRingGeo: new THREE.TorusGeometry(0.0085, 0.0021, 6, 14),
    birdLegGeo: new THREE.CylinderGeometry(0.0032, 0.0026, 0.068, 6),
    birdToeGeo: new THREE.CylinderGeometry(0.0018, 0.0012, 0.024, 5),
    birdBodyMats: {
      kingfisher: new THREE.MeshPhysicalMaterial({
        map: createBirdPlumageTexture('kingfisher'),
        roughness: 0.44,
        metalness: 0.14,
        clearcoat: 0.25,
      }),
      mejiro: new THREE.MeshStandardMaterial({ map: createBirdPlumageTexture('mejiro'), roughness: 0.68 }),
      sparrow: new THREE.MeshStandardMaterial({ map: createBirdPlumageTexture('sparrow'), roughness: 0.74 }),
    },
    birdWingMats: {
      kingfisher: new THREE.MeshPhysicalMaterial({
        map: createBirdWingFeatherTexture('kingfisher'),
        transparent: true,
        alphaTest: 0.28,
        roughness: 0.42,
        metalness: 0.15,
        side: THREE.DoubleSide,
      }),
      mejiro: new THREE.MeshStandardMaterial({
        map: createBirdWingFeatherTexture('mejiro'),
        transparent: true,
        alphaTest: 0.28,
        roughness: 0.66,
        side: THREE.DoubleSide,
      }),
      sparrow: new THREE.MeshStandardMaterial({
        map: createBirdWingFeatherTexture('sparrow'),
        transparent: true,
        alphaTest: 0.28,
        roughness: 0.72,
        side: THREE.DoubleSide,
      }),
    },
    birdFoldedWingMats: {
      kingfisher: new THREE.MeshPhysicalMaterial({
        color: '#115d80',
        roughness: 0.42,
        metalness: 0.18,
        clearcoat: 0.28,
        side: THREE.DoubleSide,
      }),
      mejiro: new THREE.MeshStandardMaterial({ color: '#5c7c2e', roughness: 0.68, side: THREE.DoubleSide }),
      sparrow: new THREE.MeshStandardMaterial({ color: '#6b432a', roughness: 0.74, side: THREE.DoubleSide }),
    },

    // Frog assets
    frogBodyGeo: createFrogBodyGeometry(),
    frogSacGeo: new THREE.SphereGeometry(0.022, 12, 10).scale(1.05, 0.78, 1.05),
    frogBrowGeo: new THREE.SphereGeometry(0.012, 10, 8).scale(0.95, 0.9, 1.15),
    frogIrisGeo: new THREE.SphereGeometry(0.0095, 12, 10),
    frogPupilGeo: new THREE.SphereGeometry(0.0056, 8, 6).scale(0.45, 0.55, 1.15),
    frogThighGeo: new THREE.CapsuleGeometry(0.015, 0.036, 6, 10),
    frogCalfGeo: new THREE.CapsuleGeometry(0.010, 0.040, 6, 10),
    frogHindToeGeo: new THREE.CylinderGeometry(0.0022, 0.0014, 0.034, 5),
    frogWebGeo: new THREE.CircleGeometry(0.018, 6, -Math.PI * 0.35, Math.PI * 0.7),
    frogForearmGeo: new THREE.CapsuleGeometry(0.0068, 0.024, 5, 8),
    frogForeToeGeo: new THREE.CylinderGeometry(0.0018, 0.0016, 0.016, 5),
    frogSkinMats: {
      amagaeru: new THREE.MeshPhysicalMaterial({
        map: createFrogSkinTexture('amagaeru'),
        roughness: 0.24,
        clearcoat: 0.75,
        clearcoatRoughness: 0.14,
      }),
      tonosama: new THREE.MeshPhysicalMaterial({
        map: createFrogSkinTexture('tonosama'),
        roughness: 0.26,
        clearcoat: 0.70,
        clearcoatRoughness: 0.16,
      }),
    },
    frogLimbMats: {
      amagaeru: new THREE.MeshPhysicalMaterial({
        color: '#5ab83c',
        roughness: 0.25,
        clearcoat: 0.72,
        clearcoatRoughness: 0.16,
      }),
      tonosama: new THREE.MeshPhysicalMaterial({
        color: '#5a8838',
        roughness: 0.28,
        clearcoat: 0.68,
        clearcoatRoughness: 0.18,
      }),
    },
    frogBellyMat: new THREE.MeshPhysicalMaterial({
      color: '#e8ecd5',
      roughness: 0.30,
      clearcoat: 0.55,
    }),
    frogIrisMat: new THREE.MeshPhysicalMaterial({
      color: '#dfa222',
      roughness: 0.12,
      metalness: 0.35,
      clearcoat: 0.9,
    }),
    frogWebMat: new THREE.MeshStandardMaterial({
      color: '#7da852',
      transparent: true,
      opacity: 0.65,
      roughness: 0.35,
      side: THREE.DoubleSide,
    }),
  };

  // Helper to find closest curated boulder perch near a given (x, z)
  const findBoulderNear = (tx, tz) => {
    let best = null;
    let bestD = Infinity;
    for (const bp of boulderPerches) {
      const d = Math.hypot(bp.x - tx, bp.z - tz);
      if (d < bestD) {
        bestD = d;
        best = bp;
      }
    }
    return best ? new THREE.Vector3(best.x, best.y, best.z) : new THREE.Vector3(tx, getTerrainHeight(tx, tz) + 0.35, tz);
  };

  // Sub-groups for clean seasonal & weather reactivity
  const dragonflyGroup = new THREE.Group();
  const butterflyGroup = new THREE.Group();
  const beeGroup = new THREE.Group();
  const ladybugGroup = new THREE.Group();
  const striderGroup = new THREE.Group();
  const birdGroup = new THREE.Group();
  const frogGroup = new THREE.Group();
  root.add(dragonflyGroup, butterflyGroup, beeGroup, ladybugGroup, striderGroup, birdGroup, frogGroup);

  // ==========================================================================
  // A. SPAWN 6 REALISTIC DRAGONFLIES OVER CREEK, BRIDGE RAIL & LILY PADS
  // ==========================================================================
  const bridgeRailPerchA = new THREE.Vector3(0.65, getBridgeDeckY(0.65) + 0.985, 1.00);
  const bridgeRailPerchB = new THREE.Vector3(-0.65, getBridgeDeckY(-0.65) + 0.985, -1.00);
  const boulderRightMid = findBoulderNear(2.15, -3.65);
  const boulderLeftMid = findBoulderNear(-3.15, -2.95);
  const boulderForeRight = findBoulderNear(2.85, 3.65);
  const boulderForeLeft = findBoulderNear(-3.25, 4.2);

  const dragonflySpecs = [
    {
      species: 'akiakane',
      scale: 1.15,
      zoneZ: [-1.2, 4.4],
      alt: [0.24, 0.72],
      perch: boulderForeRight.clone().add(new THREE.Vector3(-0.12, 0.018, -0.08)),
    },
    {
      species: 'ginyanma',
      scale: 1.24,
      zoneZ: [-5.8, 1.6],
      alt: [0.30, 0.95],
      perch: bridgeRailPerchA,
    },
    {
      species: 'akiakane',
      scale: 1.12,
      zoneZ: [-6.2, -1.6],
      alt: [0.22, 0.66],
      perch: boulderRightMid.clone().add(new THREE.Vector3(-0.15, 0.018, 0.08)),
    },
    {
      species: 'shiokara',
      scale: 1.08,
      zoneZ: [1.4, 6.2],
      alt: [0.18, 0.56],
      perch: boulderForeLeft.clone().add(new THREE.Vector3(0.10, 0.018, -0.05)),
    },
    {
      species: 'ginyanma',
      scale: 1.20,
      zoneZ: [-10.8, -4.5],
      alt: [0.28, 0.85],
      perch: bridgeRailPerchB,
    },
    {
      species: 'akiakane',
      scale: 1.10,
      zoneZ: [2.5, 6.0],
      alt: [0.95, 1.55],
      overLawn: true,
      perch: new THREE.Vector3(LANDMARKS.bearLawn.x - 1.35, getTerrainHeight(LANDMARKS.bearLawn.x - 1.35, LANDMARKS.bearLawn.z - 0.8) + 0.42, LANDMARKS.bearLawn.z - 0.8),
    },
  ];

  const dragonflies = dragonflySpecs.map((spec, idx) => {
    const model = createDragonflyModel(spec.species, shared);
    model.root.scale.setScalar(spec.scale);
    const startZ = (spec.zoneZ[0] + spec.zoneZ[1]) * 0.5;
    const startX = spec.overLawn ? LANDMARKS.bearLawn.x + (rng() - 0.5) * 2.2 : getCreekCenterX(startZ) + (rng() - 0.5) * 1.4;
    const startY = (spec.alt[0] + spec.alt[1]) * 0.5;
    model.root.position.set(startX, startY, startZ);
    dragonflyGroup.add(model.root);

    return {
      spec,
      model,
      pos: model.root.position.clone(),
      target: new THREE.Vector3(startX, startY, startZ),
      vel: new THREE.Vector3(),
      yaw: rng() * Math.PI * 2,
      state: idx % 3 === 0 ? 'perch' : 'hover', // 'dart' | 'hover' | 'perch' | 'dip'
      timer: 1.2 + rng() * 2.2,
      wingPhase: rng() * Math.PI * 2,
      dipDone: false,
    };
  });

  // ==========================================================================
  // B. SPAWN 5 REALISTIC BUTTERFLIES OVER AZALEAS, SAKURA & SUNNY LAWN
  // ==========================================================================
  const butterflySpecs = [
    { species: 'ageha', scale: 1.24, center: new THREE.Vector3(-3.8, 1.55, 2.2), rx: 2.0, rz: 1.8, ry: 0.48 },
    { species: 'kuroageha', scale: 1.28, center: new THREE.Vector3(4.8, 1.48, -1.6), rx: 1.9, rz: 2.1, ry: 0.45 },
    { species: 'ageha', scale: 1.18, center: new THREE.Vector3(6.2, 1.58, 4.6), rx: 2.3, rz: 1.9, ry: 0.44 },
    { species: 'monshiro', scale: 0.94, center: new THREE.Vector3(-1.4, 0.92, 4.2), rx: 2.4, rz: 2.0, ry: 0.36 },
    { species: 'monshiro', scale: 0.92, center: new THREE.Vector3(2.2, 1.72, -6.2), rx: 2.2, rz: 2.0, ry: 0.48 },
  ];

  const butterflies = butterflySpecs.map((spec) => {
    const model = createButterflyModel(spec.species, shared);
    model.root.scale.setScalar(spec.scale);
    model.root.position.copy(spec.center);
    butterflyGroup.add(model.root);

    return {
      spec,
      model,
      pos: spec.center.clone(),
      target: spec.center.clone(),
      yaw: rng() * Math.PI * 2,
      pitch: 0,
      phase: rng() * Math.PI * 2,
      state: 'fly', // 'fly' | 'rest'
      timer: 2.5 + rng() * 4.5,
      restPos: spec.center.clone(),
    };
  });

  // ==========================================================================
  // C. SPAWN 5 FUZZY HONEYBEES AROUND WATER LILIES & FLOWERING AZALEAS
  // ==========================================================================
  const flowerTargets = [];
  for (const a of lilyPadAnchors) {
    if (a.flower) {
      flowerTargets.push(new THREE.Vector3(a.x, WATER_Y + 0.14, a.z));
    }
  }
  for (const sh of bloomShrubs) {
    flowerTargets.push(new THREE.Vector3(sh.x, sh.y + 0.18, sh.z));
  }
  if (flowerTargets.length === 0) {
    flowerTargets.push(new THREE.Vector3(-4.2, 1.4, 2.5), new THREE.Vector3(4.8, 1.3, -2.5));
  }

  const bees = [];
  for (let i = 0; i < 5; i++) {
    const model = createBeeModel(shared);
    model.root.scale.setScalar(1.22 + rng() * 0.18);
    const home = flowerTargets[(i * 3) % flowerTargets.length].clone();
    model.root.position.copy(home);
    beeGroup.add(model.root);

    bees.push({
      model,
      home,
      pos: home.clone(),
      target: home.clone(),
      yaw: rng() * Math.PI * 2,
      phase: rng() * Math.PI * 2,
      timer: 1.0 + rng() * 2.5,
      sipping: false,
    });
  }

  // ==========================================================================
  // D. SPAWN 5 GLOSSY SEVEN-SPOT LADYBUGS ON BRIDGE RAIL, STONES & PAVILION
  // ==========================================================================
  const pavRailPt = localToWorld(LANDMARKS.pavilion, -1.35, 0.305, 1.35);
  const ladybugSpecs = [
    {
      mode: 'bridgeRail',
      zSide: 1.00,
      xMin: -1.45,
      xMax: -0.75,
      x: -1.15,
      dir: 1,
      speed: 0.045,
    },
    {
      mode: 'stone',
      center: new THREE.Vector3(STEPPING_STONES[1].x, getTerrainHeight(STEPPING_STONES[1].x, STEPPING_STONES[1].z) + 0.118, STEPPING_STONES[1].z),
      radius: 0.22,
      angle: 0.4,
      speed: 0.18,
    },
    {
      mode: 'stone',
      center: new THREE.Vector3(STEPPING_STONES[5].x, getTerrainHeight(STEPPING_STONES[5].x, STEPPING_STONES[5].z) + 0.118, STEPPING_STONES[5].z),
      radius: 0.20,
      angle: 2.1,
      speed: 0.15,
    },
    {
      mode: 'stone',
      center: boulderForeRight.clone().add(new THREE.Vector3(0.06, 0.002, 0.05)),
      radius: 0.14,
      angle: 1.1,
      speed: 0.14,
    },
    {
      mode: 'stone',
      center: pavRailPt,
      radius: 0.16,
      angle: 3.4,
      speed: 0.16,
    },
  ];

  const ladybugs = ladybugSpecs.map((spec) => {
    const model = createLadybugModel(shared);
    model.root.scale.setScalar(1.12);
    ladybugGroup.add(model.root);
    return { spec, model, pauseTimer: rng() * 3.0, paused: false };
  });

  // ==========================================================================
  // E. SPAWN 4 CREEK WATER STRIDERS SKATING NEAR LILY PAD EDDIES
  // ==========================================================================
  const striderZones = [
    { z: -2.6, side: -0.25 },
    { z: 3.3, side: 0.28 },
    { z: -5.4, side: 0.22 },
    { z: 5.5, side: -0.22 },
  ];

  const striders = striderZones.map((zone) => {
    const model = createWaterStriderModel(shared);
    model.root.scale.setScalar(1.42);
    const sx = getCreekCenterX(zone.z) + zone.side * getCreekHalfWidth(zone.z) * 0.55;
    model.root.position.set(sx, WATER_Y + 0.006, zone.z);
    striderGroup.add(model.root);
    return {
      zone,
      model,
      pos: new THREE.Vector2(sx, zone.z),
      vel: new THREE.Vector2(0, 0),
      yaw: rng() * Math.PI * 2,
      timer: 0.8 + rng() * 1.8,
    };
  });

  // ==========================================================================
  // F. SPAWN 6 REALISTIC JAPANESE GARDEN SONGBIRDS
  //    (Kingfisher + 2 Japanese White-eyes + 2 Tree Sparrows + 1 Soaring Bird)
  // ==========================================================================
  // Pick true branch perches from hero foreground-left sakura & far-right pavilion sakura
  const leftSakuraPerches = branchPerches
    .filter((b) => b.treeX > -7.5 && b.treeX < -4.0 && b.pos.y > 2.4 && b.pos.y < 5.0)
    .sort((a, b) => a.pos.y - b.pos.y);
  const rightSakuraPerches = branchPerches
    .filter((b) => b.treeX > 10.0 && b.treeX < 16.0 && b.pos.y > 2.4 && b.pos.y < 5.6)
    .sort((a, b) => a.pos.y - b.pos.y);

  const fallbackLeftBranchA = new THREE.Vector3(-3.7, 3.6, 1.35);
  const fallbackLeftBranchB = new THREE.Vector3(-4.4, 4.1, 0.45);
  const bridgeRightPostPerch = new THREE.Vector3(1.94, getBridgeDeckY(1.94) + 1.245, -1.00);
  const fallbackRightBranch = new THREE.Vector3(12.2, 4.1, 2.2);

  const leftLanternPerch = lanternPerches[0] || new THREE.Vector3(LANDMARKS.lanternLeft.x, 1.95, LANDMARKS.lanternLeft.z);
  const rightLanternPerch = lanternPerches[1] || new THREE.Vector3(LANDMARKS.lanternRight.x, 1.92, LANDMARKS.lanternRight.z);

  const bridgeSparrowPerchA = new THREE.Vector3(-1.35, getBridgeDeckY(-1.35) + 0.985, 1.00);
  const bridgeSparrowPerchB = new THREE.Vector3(-1.94, getBridgeDeckY(-1.94) + 1.245, 1.00);
  const lawnGroundPerchA = new THREE.Vector3(4.85, getTerrainHeight(4.85, 2.25) + 0.01, 2.25);
  const lawnGroundPerchB = new THREE.Vector3(STEPPING_STONES[2].x, getTerrainHeight(STEPPING_STONES[2].x, STEPPING_STONES[2].z) + 0.118, STEPPING_STONES[2].z);

  const birdSpecs = [
    // 1. Jewel-like Japanese Kingfisher (翠鸟) scanning koi from mossy riverside boulders
    {
      species: 'kingfisher',
      scale: 1.18,
      role: 'perchHopper',
      perches: [
        { pos: boulderRightMid.clone().add(new THREE.Vector3(0, 0.004, 0)), lookYaw: -1.65 },
        { pos: boulderLeftMid.clone().add(new THREE.Vector3(0, 0.004, 0)), lookYaw: 1.35 },
      ],
      restMin: 10,
      restMax: 17,
      flightArc: 0.75,
    },
    // 2. Plump Japanese Tree Sparrow (麻雀) perched on vermilion bridge rail & left stone lantern
    {
      species: 'sparrow',
      scale: 1.08,
      role: 'perchHopper',
      perches: [
        { pos: bridgeSparrowPerchA, lookYaw: 0.35 },
        { pos: bridgeSparrowPerchB, lookYaw: 0.85 },
        { pos: leftLanternPerch, lookYaw: 1.05 },
      ],
      restMin: 7,
      restMax: 13,
      flightArc: 0.65,
    },
    // 3. Playful Japanese Tree Sparrow (麻雀) pecking & hopping near tea pavilion stepping stones
    {
      species: 'sparrow',
      scale: 1.05,
      role: 'groundPecker',
      perches: [
        { pos: lawnGroundPerchA, lookYaw: -0.9 },
        { pos: lawnGroundPerchB, lookYaw: 0.4 },
      ],
      restMin: 8,
      restMax: 14,
      flightArc: 0.55,
    },
    // 4. Japanese White-eye (绣眼鸟) perched among overhanging hero Sakura boughs
    {
      species: 'mejiro',
      scale: 1.04,
      role: 'perchHopper',
      perches: [
        { pos: leftSakuraPerches[0]?.pos.clone() || fallbackLeftBranchA, lookYaw: 0.9 },
        { pos: leftSakuraPerches[1]?.pos.clone() || fallbackLeftBranchB, lookYaw: 1.4 },
      ],
      restMin: 6,
      restMax: 12,
      flightArc: 0.55,
    },
    // 5. Japanese White-eye (绣眼鸟) moving between right stone lantern, bridge post & pavilion-side Sakura
    {
      species: 'mejiro',
      scale: 1.02,
      role: 'perchHopper',
      perches: [
        { pos: rightLanternPerch, lookYaw: -0.95 },
        { pos: bridgeRightPostPerch, lookYaw: -1.1 },
        { pos: rightSakuraPerches[0]?.pos.clone() || fallbackRightBranch, lookYaw: -1.6 },
      ],
      restMin: 7,
      restMax: 13,
      flightArc: 0.85,
    },
    // 6. High-gliding Garden Songbird sweeping gracefully over the blossoms & creek valley
    {
      species: 'mejiro',
      scale: 1.15,
      role: 'soarer',
      orbitCenter: new THREE.Vector3(-0.5, 5.2, -2.5),
      orbitRx: 7.4,
      orbitRz: 6.2,
      speed: 0.36,
    },
  ];

  const birds = birdSpecs.map((spec) => {
    const model = createSongbirdModel(spec.species, shared);
    model.root.scale.setScalar(spec.scale);
    const startPos = spec.role === 'soarer' ? spec.orbitCenter.clone() : spec.perches[0].pos.clone();
    model.root.position.copy(startPos);
    birdGroup.add(model.root);

    return {
      spec,
      model,
      pos: startPos.clone(),
      perchIdx: 0,
      nextPerchIdx: 0,
      state: spec.role === 'soarer' ? 'soar' : 'perch',
      timer: 4 + rng() * 6,
      flightT: 0,
      flightDur: 1.6,
      flightStart: startPos.clone(),
      flightEnd: startPos.clone(),
      yaw: spec.perches ? spec.perches[0].lookYaw : 0,
      headYaw: 0,
      headTargetYaw: 0,
      headPitch: 0,
      headTimer: 0.8 + rng() * 1.5,
      hopTimer: 2.0 + rng() * 3.0,
      hopProgress: 0,
      isHopping: false,
      pecking: false,
      peckPhase: 0,
      wingPhase: rng() * Math.PI * 2,
      soarPhase: rng() * Math.PI * 2,
    };
  });

  // ==========================================================================
  // G. SPAWN 5 REALISTIC JAPANESE FROGS ON REAL LILY PADS & MOSSY ROCKS
  // ==========================================================================
  // Group lily pads by clusterIdx and pick clean pads without a flower directly at center
  const pickPadPair = (clusterIdx) => {
    const cands = lilyPadAnchors.filter((a) => a.clusterIdx === clusterIdx);
    const openPads = cands.filter((a) => !a.flower);
    const pool = openPads.length >= 2 ? openPads : cands;
    if (pool.length === 0) return null;
    // Pick largest pad as primary seat and nearest neighbor as hop destination
    const sorted = [...pool].sort((a, b) => b.radius - a.radius);
    const p0 = sorted[0];
    let p1 = null;
    let bestD = Infinity;
    for (let i = 1; i < sorted.length; i++) {
      const d = Math.hypot(sorted[i].x - p0.x, sorted[i].z - p0.z);
      if (d > 0.38 && d < 1.85 && d < bestD) {
        bestD = d;
        p1 = sorted[i];
      }
    }
    return { pads: p1 ? [p0, p1] : [p0] };
  };

  const frogConfigs = [];
  const pairFore = pickPadPair(4); // z ≈ 3.1 right foreground (visible in 观鱼, 溪桥, 溪边!)
  if (pairFore) {
    frogConfigs.push({ species: 'amagaeru', scale: 1.18, type: 'lilyPad', pads: pairFore.pads, yaw: -1.2 });
  }
  const pairMidL = pickPadPair(0); // z ≈ -2.4 left koi pool (hero 观鱼 & 溪桥!)
  if (pairMidL) {
    frogConfigs.push({ species: 'tonosama', scale: 1.32, type: 'lilyPad', pads: pairMidL.pads, yaw: 0.7 });
  }
  const pairMidR = pickPadPair(1); // z ≈ -4.2 right near Shishi-odoshi!
  if (pairMidR) {
    frogConfigs.push({ species: 'amagaeru', scale: 1.14, type: 'lilyPad', pads: pairMidR.pads, yaw: -1.9 });
  }
  // Two damp mossy riverside boulder frogs (exact displaced boulder apexes!)
  frogConfigs.push({
    species: 'tonosama',
    scale: 1.26,
    type: 'rock',
    rockPos: boulderForeRight.clone().add(new THREE.Vector3(-0.08, 0.003, -0.06)),
    yaw: -2.15,
  });
  frogConfigs.push({
    species: 'amagaeru',
    scale: 1.16,
    type: 'rock',
    rockPos: boulderRightMid.clone().add(new THREE.Vector3(0.14, 0.003, -0.10)),
    yaw: -1.4,
  });

  const frogs = frogConfigs.map((cfg) => {
    const model = createFrogModel(cfg.species, shared);
    model.root.scale.setScalar(cfg.scale);
    const startPos = cfg.type === 'lilyPad'
      ? new THREE.Vector3(cfg.pads[0].x, WATER_Y + 0.018, cfg.pads[0].z)
      : cfg.rockPos.clone();
    model.root.position.copy(startPos);
    model.root.rotation.y = cfg.yaw;
    frogGroup.add(model.root);

    return {
      cfg,
      model,
      padIdx: 0,
      nextPadIdx: 0,
      yaw: cfg.yaw,
      state: 'sit', // 'sit' | 'hop'
      hopTimer: 5.5 + rng() * 9.0,
      hopT: 0,
      hopDur: 0.62,
      hopStart: startPos.clone(),
      hopEnd: startPos.clone(),
      croakTimer: 3.0 + rng() * 6.0,
      croakAmp: 0,
      breathPhase: rng() * Math.PI * 2,
    };
  });

  // Trigger a nearby frog to playfully hop when user clicks nearby water!
  function startleNear(worldX, worldZ, onRipple) {
    for (const f of frogs) {
      if (f.state !== 'sit' || f.cfg.type !== 'lilyPad' || f.cfg.pads.length < 2) continue;
      const cur = f.cfg.pads[f.padIdx];
      if (Math.hypot(cur.x - worldX, cur.z - worldZ) < 2.2) {
        f.nextPadIdx = (f.padIdx + 1) % f.cfg.pads.length;
        const dst = f.cfg.pads[f.nextPadIdx];
        f.hopStart.set(cur.x, cur.pad.position.y + 0.004, cur.z);
        f.hopEnd.set(dst.x, dst.pad.position.y + 0.004, dst.z);
        f.yaw = Math.atan2(dst.x - cur.x, dst.z - cur.z);
        f.state = 'hop';
        f.hopT = 0;
        if (onRipple) onRipple(cur.x, cur.z, 0.52);
      }
    }
  }

  // Reusable temporary vectors
  const tmpV = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();

  // ==========================================================================
  // LIVE ANIMATION UPDATE (Responds organically to Season, Weather & Time)
  // ==========================================================================
  function update(dt, elapsed, env = {}) {
    const {
      seasonId = 'spring',
      lightId = 'morning',
      rainStrength = 0.0,
      snowAmount = 0.0,
      windStrength = 1.0,
      onRipple = null,
      onFrogCroak = null,
      onBirdChirp = null,
    } = env;

    const isWinter = seasonId === 'winter' || snowAmount > 0.45;
    const isNight = lightId === 'night';
    const heavyRain = rainStrength > 0.35;

    // Ecological visibility:
    // - Butterflies & bees love sunny/mild daytime in Spring/Summer/Autumn; tuck away in rain, night & winter
    const showDiurnalInsects = !isWinter && !isNight && !heavyRain;
    // - Dragonflies love warm Spring/Summer/Autumn daytime & gentle dusk; hide in heavy rain, night & winter
    const showDragonflies = !isWinter && !isNight && rainStrength < 0.45;
    // - Frogs thrive in Spring/Summer/Autumn — especially lively in RAIN & MOONLIGHT; hibernate in winter!
    const showFrogs = !isWinter;
    // - Water striders skim on calm unfrozen water in non-winter
    const showStriders = !isWinter && rainStrength < 0.55;
    // - Ladybugs active in non-winter mild daytime
    const showLadybugs = !isWinter && !heavyRain;
    // - Birds stay YEAR-ROUND (fluffed charmingly in winter snow too!), quiet down at night
    const showBirds = true;

    butterflyGroup.visible = showDiurnalInsects;
    beeGroup.visible = showDiurnalInsects;
    dragonflyGroup.visible = showDragonflies;
    frogGroup.visible = showFrogs;
    striderGroup.visible = showStriders;
    ladybugGroup.visible = showLadybugs;
    birdGroup.visible = showBirds;

    // ------------------------------------------------------------------------
    // 1. UPDATE DRAGONFLIES (Hover -> Dart -> Tail-Dip Ripple -> Perch)
    // ------------------------------------------------------------------------
    if (showDragonflies) {
      for (const df of dragonflies) {
        const { spec, model } = df;
        df.timer -= dt;

        if (df.state === 'perch') {
          df.pos.lerp(spec.perch, Math.min(1, dt * 6));
          model.root.position.copy(df.pos);
          // Wings held slightly forward & relaxed downward while basking
          const breathe = Math.sin(elapsed * 2.5 + df.wingPhase) * 0.025;
          model.foreL.rotation.set(0, 0.14, 0.18 + breathe);
          model.foreR.rotation.set(0, -0.14, -0.18 - breathe);
          model.hindL.rotation.set(0, -0.06, 0.12 + breathe);
          model.hindR.rotation.set(0, 0.06, -0.12 - breathe);
          model.root.rotation.set(-0.08, df.yaw, 0);

          if (df.timer <= 0) {
            df.state = 'dart';
            df.timer = 1.1 + rng() * 1.3;
            const tz = spec.zoneZ[0] + rng() * (spec.zoneZ[1] - spec.zoneZ[0]);
            const tx = spec.overLawn
              ? LANDMARKS.bearLawn.x + (rng() - 0.5) * 3.0
              : getCreekCenterX(tz) + (rng() - 0.5) * getCreekHalfWidth(tz) * 1.15;
            const ty = spec.alt[0] + rng() * (spec.alt[1] - spec.alt[0]);
            df.target.set(tx, ty, tz);
          }
        } else {
          // Crisp high-frequency 4-wing out-of-phase shimmer in flight
          df.wingPhase += dt * 165.0;
          const flapF = Math.sin(df.wingPhase) * 0.58;
          const flapH = Math.sin(df.wingPhase - 1.15) * 0.54;
          model.foreL.rotation.set(0, 0.06, -flapF);
          model.foreR.rotation.set(0, -0.06, flapF);
          model.hindL.rotation.set(0, -0.04, -flapH);
          model.hindR.rotation.set(0, 0.04, flapH);

          if (df.state === 'hover') {
            // Almost dead-still midair hover with tiny crisp micro-stabilization
            model.root.position.set(
              df.pos.x + Math.sin(elapsed * 3.4 + df.wingPhase * 0.01) * 0.018,
              df.pos.y + Math.sin(elapsed * 4.8) * 0.014,
              df.pos.z + Math.cos(elapsed * 3.1) * 0.018
            );
            model.root.rotation.set(0.04, df.yaw, Math.sin(elapsed * 2.2) * 0.03);

            if (df.timer <= 0) {
              const r = rng();
              if (r < 0.24) {
                df.state = 'perch';
                df.timer = 4.2 + rng() * 4.5;
                df.target.copy(spec.perch);
              } else if (!spec.overLawn && r < 0.44) {
                // Authentic ovipositing / water-skimming tail dip that creates a real creek ripple!
                df.state = 'dip';
                df.timer = 0.85;
                df.dipDone = false;
                df.target.set(df.pos.x, WATER_Y + 0.045, df.pos.z);
              } else {
                df.state = 'dart';
                df.timer = 0.9 + rng() * 1.2;
                const tz = spec.zoneZ[0] + rng() * (spec.zoneZ[1] - spec.zoneZ[0]);
                const tx = spec.overLawn
                  ? LANDMARKS.bearLawn.x + (rng() - 0.5) * 3.2
                  : getCreekCenterX(tz) + (rng() - 0.5) * getCreekHalfWidth(tz) * 1.15;
                const ty = spec.alt[0] + rng() * (spec.alt[1] - spec.alt[0]);
                df.target.set(tx, ty, tz);
              }
            }
          } else if (df.state === 'dip') {
            df.pos.lerp(df.target, Math.min(1, dt * 6.5));
            model.root.position.copy(df.pos);
            model.root.rotation.set(-0.28, df.yaw, 0);
            if (!df.dipDone && df.pos.y < WATER_Y + 0.09) {
              df.dipDone = true;
              if (onRipple) onRipple(df.pos.x, df.pos.z, 0.34);
            }
            if (df.timer <= 0) {
              df.state = 'dart';
              df.timer = 0.95;
              df.target.set(df.pos.x + (rng() - 0.5) * 1.2, spec.alt[0] + 0.28, df.pos.z + (rng() - 0.5) * 1.2);
            }
          } else {
            // Crisp swift dragonfly dart toward target waypoint
            tmpDir.subVectors(df.target, df.pos);
            const dist = tmpDir.length();
            if (dist > 0.04) {
              const speed = Math.min(3.4, Math.max(0.85, dist * 2.8));
              tmpDir.normalize();
              df.pos.addScaledVector(tmpDir, speed * dt);
              const desiredYaw = Math.atan2(tmpDir.x, tmpDir.z);
              df.yaw = lerpAngle(df.yaw, desiredYaw, Math.min(1, dt * 11));
              model.root.rotation.set(0.16, df.yaw, 0);
            }
            model.root.position.copy(df.pos);
            if (dist < 0.14 || df.timer <= 0) {
              df.state = 'hover';
              df.timer = 1.4 + rng() * 2.2;
            }
          }
        }
      }
    }

    // ------------------------------------------------------------------------
    // 2. UPDATE BUTTERFLIES (Organic Asymmetric Flutter + Glide + Blossom Rest)
    // ------------------------------------------------------------------------
    if (showDiurnalInsects) {
      for (const bf of butterflies) {
        const { spec, model } = bf;
        bf.timer -= dt;

        if (bf.state === 'rest') {
          model.root.position.copy(bf.restPos);
          // Slowly open & close wings while sipping nectar
          const slowOpen = 0.35 + (Math.sin(elapsed * 1.6 + bf.phase) * 0.5 + 0.5) * 0.92;
          model.leftPivot.rotation.z = -slowOpen;
          model.rightPivot.rotation.z = slowOpen;
          model.root.rotation.set(0.18, bf.yaw, 0);
          if (bf.timer <= 0) {
            bf.state = 'fly';
            bf.timer = 4.0 + rng() * 5.0;
          }
        } else {
          // Natural flutter-glide cycle (fast flaps punctuated by graceful short glides)
          const cycle = (elapsed * 0.45 + bf.phase) % 1.0;
          const isGliding = cycle > 0.78;
          bf.phase += dt * (isGliding ? 2.5 : 15.5);
          const flap = isGliding ? 0.18 : Math.sin(bf.phase) * 0.98 + 0.18;

          model.leftPivot.rotation.z = -flap;
          model.rightPivot.rotation.z = flap;

          // Smooth meandering spline around flowers + subtle upward bob on downstrokes
          const t = elapsed * 0.42 + bf.spec.rx * 2.1;
          const nx = spec.center.x + Math.sin(t) * spec.rx + Math.cos(t * 1.7) * 0.35 + Math.sin(elapsed * 0.7) * windStrength * 0.12;
          const nz = spec.center.z + Math.cos(t * 0.82) * spec.rz + Math.sin(t * 1.4) * 0.32;
          const groundY = Math.max(WATER_Y + 0.25, getTerrainHeight(nx, nz) + 0.35);
          const ny = Math.max(groundY, spec.center.y + Math.sin(t * 1.9) * spec.ry - flap * 0.045);

          tmpDir.set(nx - bf.pos.x, ny - bf.pos.y, nz - bf.pos.z);
          if (tmpDir.lengthSq() > 0.00001) {
            bf.yaw = lerpAngle(bf.yaw, Math.atan2(tmpDir.x, tmpDir.z), Math.min(1, dt * 6));
            bf.pitch = THREE.MathUtils.lerp(bf.pitch, THREE.MathUtils.clamp(-tmpDir.y * 2.4, -0.45, 0.45), Math.min(1, dt * 5));
          }
          bf.pos.lerp(tmpV.set(nx, ny, nz), Math.min(1, dt * 2.6));
          model.root.position.copy(bf.pos);
          model.root.rotation.set(bf.pitch, bf.yaw, Math.sin(bf.phase * 0.5) * 0.12);

          if (bf.timer <= 0 && bloomShrubs.length > 0 && rng() < 0.45) {
            // Find nearest flowering shrub to briefly alight on
            let nearest = bloomShrubs[0];
            let bestD = Infinity;
            for (const sh of bloomShrubs) {
              const d = Math.hypot(sh.x - bf.pos.x, sh.z - bf.pos.z);
              if (d < bestD) {
                bestD = d;
                nearest = sh;
              }
            }
            if (bestD < 4.5) {
              bf.state = 'rest';
              bf.timer = 2.4 + rng() * 3.0;
              bf.restPos.set(nearest.x + (rng() - 0.5) * 0.35, nearest.y + 0.14, nearest.z + (rng() - 0.5) * 0.35);
            } else {
              bf.timer = 3.5 + rng() * 3.0;
            }
          }
        }
      }

      // ----------------------------------------------------------------------
      // 3. UPDATE HONEYBEES (Rapid Buzzing Around Water Lilies & Azaleas)
      // ----------------------------------------------------------------------
      for (const bee of bees) {
        bee.timer -= dt;
        bee.phase += dt * 210.0;
        const buzz = Math.sin(bee.phase) * 0.72;
        bee.model.wingL.rotation.z = -buzz;
        bee.model.wingR.rotation.z = buzz;

        if (bee.timer <= 0) {
          if (bee.sipping) {
            bee.sipping = false;
            bee.timer = 1.6 + rng() * 2.2;
            const nextFlower = flowerTargets[Math.floor(rng() * flowerTargets.length)];
            bee.target.set(
              nextFlower.x + (rng() - 0.5) * 0.25,
              nextFlower.y + 0.08 + rng() * 0.22,
              nextFlower.z + (rng() - 0.5) * 0.25
            );
          } else {
            bee.sipping = true;
            bee.timer = 1.4 + rng() * 1.8;
          }
        }

        if (bee.sipping) {
          bee.model.root.position.set(
            bee.pos.x + Math.sin(elapsed * 8.5 + bee.phase * 0.02) * 0.015,
            bee.pos.y + Math.sin(elapsed * 11.2) * 0.012,
            bee.pos.z + Math.cos(elapsed * 7.8) * 0.015
          );
        } else {
          tmpDir.subVectors(bee.target, bee.pos);
          const dist = tmpDir.length();
          if (dist > 0.03) {
            tmpDir.normalize();
            bee.pos.addScaledVector(tmpDir, Math.min(1.65, dist * 2.4) * dt);
            bee.yaw = lerpAngle(bee.yaw, Math.atan2(tmpDir.x, tmpDir.z), Math.min(1, dt * 9));
          }
          bee.model.root.position.set(
            bee.pos.x,
            bee.pos.y + Math.sin(elapsed * 6.5) * 0.025,
            bee.pos.z
          );
          bee.model.root.rotation.set(0.14, bee.yaw, 0);
        }
      }
    }

    // ------------------------------------------------------------------------
    // 4. UPDATE SEVEN-SPOT LADYBUGS (Purposeful Crawling & Pausing on Sunlit Surfaces)
    // ------------------------------------------------------------------------
    if (showLadybugs) {
      for (const lb of ladybugs) {
        const { spec, model } = lb;
        lb.pauseTimer -= dt;
        if (lb.pauseTimer <= 0) {
          lb.paused = !lb.paused;
          lb.pauseTimer = lb.paused ? 1.5 + rng() * 2.5 : 3.2 + rng() * 4.0;
        }

        if (spec.mode === 'bridgeRail') {
          if (!lb.paused) {
            spec.x += spec.dir * spec.speed * dt;
            if (spec.x > spec.xMax) { spec.x = spec.xMax; spec.dir = -1; }
            if (spec.x < spec.xMin) { spec.x = spec.xMin; spec.dir = 1; }
          }
          const y = getBridgeDeckY(spec.x) + 0.982;
          const dy = (getBridgeDeckY(spec.x + 0.04) - getBridgeDeckY(spec.x - 0.04)) / 0.08;
          model.root.position.set(spec.x, y, spec.zSide);
          model.root.rotation.set(-Math.atan(dy) * spec.dir, spec.dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5, 0);
        } else {
          if (!lb.paused) spec.angle += spec.speed * dt;
          const x = spec.center.x + Math.cos(spec.angle) * spec.radius;
          const z = spec.center.z + Math.sin(spec.angle) * spec.radius;
          model.root.position.set(x, spec.center.y, z);
          model.root.rotation.set(0, -spec.angle, 0);
        }
      }
    }

    // ------------------------------------------------------------------------
    // 5. UPDATE CREEK WATER STRIDERS (Quick Burst Skate -> Smooth Frictionless Glide)
    // ------------------------------------------------------------------------
    if (showStriders) {
      for (const st of striders) {
        st.timer -= dt;
        if (st.timer <= 0) {
          st.timer = 1.4 + rng() * 2.2;
          const homeX = getCreekCenterX(st.zone.z) + st.zone.side * getCreekHalfWidth(st.zone.z) * 0.52;
          const tx = homeX + (rng() - 0.5) * 1.1;
          const tz = st.zone.z + (rng() - 0.5) * 1.3;
          const dx = tx - st.pos.x;
          const dz = tz - st.pos.y;
          const len = Math.hypot(dx, dz) || 1;
          const burst = 0.85 + rng() * 0.55;
          st.vel.set((dx / len) * burst, (dz / len) * burst);
          st.yaw = Math.atan2(dx, dz);
          if (onRipple && rng() < 0.45) onRipple(st.pos.x, st.pos.y, 0.18);
        }
        st.pos.x += st.vel.x * dt;
        st.pos.y += st.vel.y * dt;
        st.vel.multiplyScalar(Math.exp(-2.8 * dt));
        st.model.root.position.set(st.pos.x, WATER_Y + 0.006, st.pos.y);
        st.model.root.rotation.y = lerpAngle(st.model.root.rotation.y, st.yaw, Math.min(1, dt * 10));
      }
    }

    // ------------------------------------------------------------------------
    // 6. UPDATE JAPANESE SONGBIRDS (Perch -> Head Cock / Tail Wag / Peck -> Fly)
    // ------------------------------------------------------------------------
    for (const b of birds) {
      const { spec, model } = b;

      if (spec.role === 'soarer') {
        // Hide high soaring bird at deep night or heavy storm
        model.root.visible = !isNight && rainStrength < 0.55;
        if (!model.root.visible) continue;

        b.soarPhase += dt * spec.speed;
        const t = b.soarPhase;
        // Graceful sweeping figure-8 loop across the sakura creek valley
        const nx = spec.orbitCenter.x + Math.sin(t) * spec.orbitRx;
        const nz = spec.orbitCenter.z + Math.sin(t * 2.0) * spec.orbitRz * 0.55;
        const ny = spec.orbitCenter.y + Math.sin(t * 1.3 + 0.6) * 0.85;

        tmpDir.set(nx - b.pos.x, ny - b.pos.y, nz - b.pos.z);
        const speedLen = tmpDir.length();
        const prevYaw = b.yaw;
        if (speedLen > 0.0001) {
          b.yaw = Math.atan2(tmpDir.x, tmpDir.z);
        }
        const turnRate = ((b.yaw - prevYaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        const bankRoll = THREE.MathUtils.clamp(-turnRate * 9.0, -0.52, 0.52);

        b.pos.set(nx, ny, nz);
        model.root.position.copy(b.pos);
        model.root.rotation.set(THREE.MathUtils.clamp(-tmpDir.y * 4.5, -0.35, 0.35), b.yaw, bankRoll);
        model.bodyPivot.rotation.set(0, 0, 0);
        model.legsGroup.visible = false;
        model.flightWingsGroup.visible = true;
        model.foldedWingsGroup.visible = false;

        // Authentic bounding flap-then-glide songbird flight
        const glideCycle = (elapsed * 0.38 + b.soarPhase) % 1.0;
        const flapping = glideCycle < 0.52;
        if (flapping) {
          b.wingPhase += dt * 36.0;
          const fl = Math.sin(b.wingPhase) * 0.85;
          model.leftWingPivot.rotation.set(0.08, -0.18, -fl);
          model.rightWingPivot.rotation.set(0.08, 0.18, fl);
        } else {
          model.leftWingPivot.rotation.set(0.05, -0.22, -0.14);
          model.rightWingPivot.rotation.set(0.05, 0.22, 0.14);
        }
        model.tailPivot.rotation.x = 0.06;
        continue;
      }

      // Perched / Hopping / Flitting Songbirds (Kingfisher, Sparrows, White-eyes)
      model.root.visible = true;
      if (b.state === 'perch') {
        model.legsGroup.visible = true;
        b.timer -= dt;
        b.headTimer -= dt;
        b.hopTimer -= dt;

        // Cute inquisitive bird head-cocking & scanning
        if (b.headTimer <= 0) {
          b.headTimer = isNight ? 4.5 + rng() * 4.0 : 1.1 + rng() * 2.2;
          b.headTargetYaw = isNight ? 0.35 : (rng() - 0.5) * 1.15;
          b.headPitch = isNight ? 0.22 : (rng() - 0.45) * 0.35;
          // Occasional soft melodic chirp during morning/dusk!
          if (!isNight && !heavyRain && onBirdChirp && rng() < 0.10) {
            onBirdChirp(spec.species);
          }
        }
        b.headYaw = THREE.MathUtils.lerp(b.headYaw, b.headTargetYaw, Math.min(1, dt * 8));
        model.headPivot.rotation.y = b.headYaw;
        model.headPivot.rotation.z = b.headYaw * 0.25;

        // Ground sparrow seed-pecking & crisp little double-footed hops!
        let hopY = 0;
        let peckTilt = 0;
        if (!isNight && spec.role === 'groundPecker' && b.hopTimer <= 0) {
          if (!b.isHopping && !b.pecking) {
            if (rng() < 0.55) {
              b.pecking = true;
              b.peckPhase = 0;
            } else {
              b.isHopping = true;
              b.hopProgress = 0;
            }
          }
        }
        if (b.pecking) {
          b.peckPhase += dt * 7.2;
          peckTilt = Math.sin(b.peckPhase) * 0.62;
          if (b.peckPhase >= Math.PI * 2) {
            b.pecking = false;
            b.hopTimer = 1.6 + rng() * 2.6;
          }
        }
        if (b.isHopping) {
          b.hopProgress += dt * 4.4;
          hopY = Math.sin(Math.min(1, b.hopProgress) * Math.PI) * 0.085;
          if (b.hopProgress >= 1.0) {
            b.isHopping = false;
            b.hopTimer = 2.0 + rng() * 3.0;
          }
        }

        model.headPivot.rotation.x = b.headPitch + peckTilt * 0.45;
        // Subtle proud posture + winter fluffiness!
        const fluff = isWinter ? 1.10 : 1.0;
        model.bodyPivot.scale.set(fluff, fluff, 1.0);
        model.bodyPivot.rotation.set(0.18 + peckTilt, 0, 0);
        model.root.position.set(b.pos.x, b.pos.y + hopY, b.pos.z);
        model.root.rotation.set(0, b.yaw, 0);

        // Sleek folded wing cloaks hugging flanks with subtle periodic wing-flick
        model.flightWingsGroup.visible = false;
        model.foldedWingsGroup.visible = true;
        const flick = Math.sin(elapsed * 2.2 + b.soarPhase) > 0.96 ? 0.08 : 0;
        model.foldedWingsGroup.position.y = flick * 0.06;

        // Authentic rhythmic tail bob (kingfishers & sparrows wag tails gently)
        model.tailPivot.rotation.x = -0.18 + Math.sin(elapsed * 3.6 + b.soarPhase) * 0.09;

        // Periodically launch and fly to alternate perch (less frequent at night/heavy rain)
        if (!isNight && !heavyRain && b.timer <= 0 && spec.perches.length > 1) {
          b.nextPerchIdx = (b.perchIdx + 1) % spec.perches.length;
          b.flightStart.copy(b.pos);
          b.flightEnd.copy(spec.perches[b.nextPerchIdx].pos);
          const dist = b.flightStart.distanceTo(b.flightEnd);
          b.flightDur = Math.max(0.85, Math.min(2.4, dist / 2.9));
          b.flightT = 0;
          b.state = 'fly';
        }
      } else {
        // Active parabolic flight between perches with crisp flapping wingbeats
        model.legsGroup.visible = false;
        model.flightWingsGroup.visible = true;
        model.foldedWingsGroup.visible = false;
        b.flightT += dt / b.flightDur;
        const u = Math.min(1, b.flightT);
        const ease = u * u * (3 - 2 * u);

        b.pos.lerpVectors(b.flightStart, b.flightEnd, ease);
        const arcY = Math.sin(u * Math.PI) * spec.flightArc;
        b.pos.y += arcY;

        tmpDir.subVectors(b.flightEnd, b.flightStart);
        const targetYaw = Math.atan2(tmpDir.x, tmpDir.z);
        b.yaw = lerpAngle(b.yaw, targetYaw, Math.min(1, dt * 12));

        const climbSlope = Math.cos(u * Math.PI) * 0.42;
        model.root.position.copy(b.pos);
        model.root.rotation.set(-climbSlope, b.yaw, 0);
        model.bodyPivot.rotation.set(0, 0, 0);
        model.headPivot.rotation.set(0, 0, 0);

        b.wingPhase += dt * 44.0;
        const fl = Math.sin(b.wingPhase) * 0.92;
        model.leftWingPivot.rotation.set(0.08, -0.18, -fl);
        model.rightWingPivot.rotation.set(0.08, 0.18, fl);
        model.tailPivot.rotation.x = 0.08;

        if (u >= 1) {
          b.perchIdx = b.nextPerchIdx;
          b.pos.copy(spec.perches[b.perchIdx].pos);
          b.yaw = spec.perches[b.perchIdx].lookYaw;
          b.state = 'perch';
          b.timer = spec.restMin + rng() * (spec.restMax - spec.restMin);
        }
      }
    }

    // ------------------------------------------------------------------------
    // 7. UPDATE REALISTIC JAPANESE FROGS (Bob on Pads + Croak + Leap w/ Ripples!)
    // ------------------------------------------------------------------------
    if (showFrogs) {
      const croakBonus = rainStrength > 0.2 || isNight ? 1.8 : 1.0;

      for (const f of frogs) {
        const { cfg, model } = f;

        if (f.state === 'sit') {
          f.breathPhase += dt * 3.8;
          f.croakTimer -= dt * croakBonus;
          f.hopTimer -= dt * (rainStrength > 0.25 ? 1.45 : 1.0);

          // Periodic throat vocal-sac croak inflation!
          if (f.croakTimer <= 0) {
            f.croakTimer = 4.2 + rng() * 6.5;
            f.croakAmp = 1.0;
            if (onFrogCroak && rng() < 0.42) onFrogCroak();
          }
          f.croakAmp = Math.max(0, f.croakAmp - dt * 1.4);
          const sacPulse = 1.0 + Math.sin(f.breathPhase) * 0.08 + Math.sin(f.croakAmp * Math.PI) * 0.72;
          model.vocalSac.scale.set(1.0 + f.croakAmp * 0.35, sacPulse, 1.0 + f.croakAmp * 0.42);
          model.vocalSac.position.y = -0.002 - f.croakAmp * 0.006;

          // Seated folded hind legs
          model.bodyPivot.rotation.x = -0.32 - f.croakAmp * 0.06;
          model.hindL.hip.rotation.set(0, 0, 0);
          model.hindR.hip.rotation.set(0, 0, 0);
          model.hindL.knee.rotation.set(0, 0, 0);
          model.hindR.knee.rotation.set(0, 0, 0);
          model.foreL.rotation.set(0, 0, 0);
          model.foreR.rotation.set(0, 0, 0);

          // Stay millimeter-flush with floating lily pad bob & gentle water tilt!
          if (cfg.type === 'lilyPad') {
            const curPad = cfg.pads[f.padIdx];
            model.root.visible = curPad.pad.visible;
            model.root.position.set(curPad.x, curPad.pad.position.y + 0.003, curPad.z);
            model.root.rotation.set(curPad.pad.rotation.x, f.yaw, curPad.pad.rotation.z);

            // Periodically leap gracefully to adjacent lily pad in the cluster!
            if (curPad.pad.visible && cfg.pads.length > 1 && f.hopTimer <= 0) {
              f.nextPadIdx = (f.padIdx + 1) % cfg.pads.length;
              const dst = cfg.pads[f.nextPadIdx];
              f.hopStart.set(curPad.x, curPad.pad.position.y + 0.003, curPad.z);
              f.hopEnd.set(dst.x, dst.pad.position.y + 0.003, dst.z);
              f.yaw = Math.atan2(dst.x - curPad.x, dst.z - curPad.z);
              f.state = 'hop';
              f.hopT = 0;
              if (onRipple) onRipple(curPad.x, curPad.z, 0.42);
            }
          } else {
            model.root.visible = true;
            model.root.position.copy(cfg.rockPos);
            model.root.rotation.set(0, f.yaw, 0);
          }
        } else {
          // Authentic Amphibian Parabolic Leap with Extending Hind Legs!
          f.hopT += dt / f.hopDur;
          const u = Math.min(1, f.hopT);
          const arcY = Math.sin(u * Math.PI) * 0.34;
          model.root.position.lerpVectors(f.hopStart, f.hopEnd, u);
          model.root.position.y += arcY;

          // Pitch nose up on takeoff, level at apex, nose slightly down on landing
          const pitch = -Math.cos(u * Math.PI) * 0.55;
          model.root.rotation.set(pitch, f.yaw, 0);
          model.bodyPivot.rotation.x = -0.10;

          // Sweep muscular hind legs smoothly outward & straight backward mid-leap!
          const ext = Math.sin(u * Math.PI);
          model.hindL.hip.rotation.set(0.18 * ext, -ext * 2.15, 0);
          model.hindR.hip.rotation.set(0.18 * ext, ext * 2.15, 0);
          model.hindL.knee.rotation.set(0, ext * 2.25, 0);
          model.hindR.knee.rotation.set(0, -ext * 2.25, 0);
          model.foreL.rotation.set(ext * 0.45, 0, 0);
          model.foreR.rotation.set(ext * 0.45, 0, 0);
          model.vocalSac.scale.setScalar(1.0);

          if (u >= 1) {
            f.padIdx = f.nextPadIdx;
            f.state = 'sit';
            f.hopTimer = 7.5 + rng() * 11.0;
            const landPad = cfg.pads[f.padIdx];
            if (onRipple) onRipple(landPad.x, landPad.z, 0.58);
          }
        }
      }
    }
  }

  return { group: root, update, startleNear };
}
