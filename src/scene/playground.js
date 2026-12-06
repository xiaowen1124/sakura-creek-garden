import * as THREE from 'three';
import { LANDMARKS, createRng, getTerrainHeight } from './layout.js';
import { createSoftMistTexture, createWoodTextures } from '../textures/materialTextures.js';
import { applySnowCapShader } from './weather.js';
import { batchStaticMeshes } from './perfUtils.js';

// Soft golden fine play-sand texture for the playground court
function createPlaySandTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = createRng(6241);

  ctx.fillStyle = '#d9c8a2';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 450; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 10 + rng() * 34;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rng() > 0.5 ? 'rgba(232, 218, 184, 0.28)' : 'rgba(182, 158, 118, 0.24)');
    g.addColorStop(1, 'rgba(210, 194, 156, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  for (let i = 0; i < 8000; i++) {
    const x = rng() * size;
    const y = rng() * size;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(248, 240, 220, 0.25)' : 'rgba(138, 116, 84, 0.22)';
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// Striped cream & warm coral-vermilion canvas texture for the mini carousel tent roof
function createCarouselCanopyTexture() {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  const stripes = 12;
  const sw = w / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#f6ecda' : '#cf5b44';
    ctx.fillRect(i * sw, 0, sw + 1, h);
  }
  // Delicate warm gold trim band near eaves
  ctx.fillStyle = '#dfa944';
  ctx.fillRect(0, h - 22, w, 14);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// Sculpt a charming stylized wooden carousel horse / spring-rider pony
function createWoodenPony(bodyMat, saddleMat, maneMat) {
  const pony = new THREE.Group();

  // Plump sculpted wooden horse body
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.34, 8, 14), bodyMat);
  torso.rotation.x = Math.PI * 0.5;
  torso.position.set(0, 0.42, 0);
  torso.castShadow = true;
  pony.add(torso);

  // Carved leather/painted saddle pad
  const saddle = new THREE.Mesh(new THREE.CylinderGeometry(0.152, 0.152, 0.22, 12, 1, false, -1.1, 2.2), saddleMat);
  saddle.rotation.x = Math.PI * 0.5;
  saddle.position.set(0, 0.43, -0.02);
  pony.add(saddle);

  // Graceful arched neck & sculpted horse head + snout
  const neck = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.22, 6, 10), bodyMat);
  neck.position.set(0, 0.62, 0.22);
  neck.rotation.x = 0.46;
  neck.castShadow = true;
  pony.add(neck);

  const head = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.14, 6, 10), bodyMat);
  head.position.set(0, 0.74, 0.34);
  head.rotation.x = 1.25;
  head.castShadow = true;
  pony.add(head);

  // Cute upright wooden ears & carved mane crest
  for (const sx of [-0.042, 0.042]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.085, 6), bodyMat);
    ear.position.set(sx, 0.84, 0.28);
    ear.rotation.z = sx * -2.2;
    pony.add(ear);
  }
  const mane = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.26, 0.08), maneMat);
  mane.position.set(0, 0.67, 0.16);
  mane.rotation.x = 0.46;
  pony.add(mane);

  // Flowing carved tail
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.26, 7), maneMat);
  tail.position.set(0, 0.36, -0.32);
  tail.rotation.x = -0.58;
  pony.add(tail);

  // Four prancing wooden legs
  const legGeo = new THREE.CylinderGeometry(0.032, 0.024, 0.32, 7);
  for (const [lx, lz, rotX] of [
    [-0.08, 0.17, -0.38],
    [0.08, 0.17, -0.18],
    [-0.08, -0.17, 0.32],
    [0.08, -0.17, 0.16],
  ]) {
    const leg = new THREE.Mesh(legGeo, bodyMat);
    leg.position.set(lx, 0.22, lz);
    leg.rotation.x = rotX;
    leg.castShadow = true;
    pony.add(leg);
  }

  return pony;
}

// Sculpt a curved smooth slide chute + side safety rims descending from the treehouse deck
function createSlideChute(chuteMat, railMat) {
  const group = new THREE.Group();
  const chutePts = [
    new THREE.Vector3(0, 1.94, 0.0),
    new THREE.Vector3(0, 1.72, 0.65),
    new THREE.Vector3(0, 0.96, 1.75),
    new THREE.Vector3(0, 0.26, 2.75),
    new THREE.Vector3(0, 0.18, 3.25),
  ];
  const curve = new THREE.CatmullRomCurve3(chutePts);
  const segs = 24;
  const halfW = 0.34;
  const verts = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const p = curve.getPointAt(t);
    for (let j = 0; j <= 4; j++) {
      const u = j / 4; // 0 left rim -> 0.5 center bed -> 1 right rim
      const lx = (u * 2 - 1) * halfW;
      // Gently curved U-trough cross section
      const rimLift = (u === 0 || u === 4) ? 0.14 : (u === 1 || u === 3) ? 0.015 : 0.0;
      verts.push(p.x + lx, p.y + rimLift, p.z);
      uvs.push(u, t * 3.0);
    }
  }
  const stride = 5;
  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < 4; j++) {
      const a = i * stride + j;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const slideBed = new THREE.Mesh(geo, chuteMat);
  slideBed.castShadow = true;
  slideBed.receiveShadow = true;
  group.add(slideBed);

  // Smooth rounded safety tube lips along left & right edges of the chute
  for (const sx of [-halfW, halfW]) {
    const railPts = chutePts.map((pt) => new THREE.Vector3(pt.x + sx, pt.y + 0.15, pt.z));
    const rCurve = new THREE.CatmullRomCurve3(railPts);
    const rMesh = new THREE.Mesh(new THREE.TubeGeometry(rCurve, 24, 0.036, 8, false), railMat);
    rMesh.castShadow = true;
    group.add(rMesh);
  }

  return group;
}

export function buildWoodlandPlayground(envUniforms) {
  const pg = LANDMARKS.playground;
  const root = new THREE.Group();
  root.name = 'WoodlandPlayground';

  const court = new THREE.Group();
  court.position.set(pg.x, pg.padY, pg.z);
  court.rotation.y = pg.rotY;
  root.add(court);

  const rng = createRng(9915);
  const woodTex = createWoodTextures('#a87e52', '#64462a', 611);
  const darkWoodTex = createWoodTextures('#63452c', '#3b2718', 612);
  const sandTex = createPlaySandTexture();
  const canopyTex = createCarouselCanopyTexture();
  const haloTex = createSoftMistTexture();

  const cedarMat = new THREE.MeshStandardMaterial({
    map: woodTex.map,
    bumpMap: woodTex.bumpMap,
    bumpScale: 0.024,
    roughness: 0.80,
  });
  const darkWoodMat = new THREE.MeshStandardMaterial({
    map: darkWoodTex.map,
    bumpMap: darkWoodTex.bumpMap,
    bumpScale: 0.026,
    roughness: 0.84,
  });
  const sandMat = new THREE.MeshStandardMaterial({ map: sandTex, roughness: 0.94 });
  const ironMat = new THREE.MeshStandardMaterial({ color: '#2b2d30', roughness: 0.42, metalness: 0.72 });
  const brassMat = new THREE.MeshStandardMaterial({ color: '#d4ab52', roughness: 0.28, metalness: 0.82 });
  const coralMat = new THREE.MeshPhysicalMaterial({ color: '#d45c44', roughness: 0.34, clearcoat: 0.35, side: THREE.DoubleSide });
  const honeyMat = new THREE.MeshPhysicalMaterial({ color: '#e6b24c', roughness: 0.38, clearcoat: 0.28, side: THREE.DoubleSide });
  const tealMat = new THREE.MeshPhysicalMaterial({ color: '#4d8c8a', roughness: 0.38, clearcoat: 0.28, side: THREE.DoubleSide });
  const creamMat = new THREE.MeshStandardMaterial({ color: '#f5ebd8', roughness: 0.56, side: THREE.DoubleSide });
  const roofShingleMat = new THREE.MeshStandardMaterial({ color: '#4e5b54', roughness: 0.76 });
  const canopyMat = new THREE.MeshStandardMaterial({ map: canopyTex, roughness: 0.62, side: THREE.DoubleSide });

  if (envUniforms) {
    applySnowCapShader(sandMat, envUniforms, { minY: 0.4, threshold: 0.36, strength: 0.94, keySuffix: 'pgSand' });
    applySnowCapShader(cedarMat, envUniforms, { minY: 0.4, threshold: 0.48, strength: 0.90, keySuffix: 'pgCedar' });
    applySnowCapShader(darkWoodMat, envUniforms, { minY: 0.4, threshold: 0.48, strength: 0.90, keySuffix: 'pgDarkWood' });
    applySnowCapShader(roofShingleMat, envUniforms, { minY: 0.4, threshold: 0.40, strength: 0.96, keySuffix: 'pgRoof' });
    applySnowCapShader(canopyMat, envUniforms, { minY: 0.4, threshold: 0.42, strength: 0.94, keySuffix: 'pgCanopy' });
  }

  // =========================================================================
  // 1. SOFT PLAY-SAND COURT + ROUNDED TIMBER LANDSCAPE BORDER
  // =========================================================================
  const courtW = 13.6;
  const courtD = 10.6;
  const sandPad = new THREE.Mesh(new THREE.BoxGeometry(courtW, 0.10, courtD), sandMat);
  sandPad.position.set(0, 0.01, 0);
  sandPad.receiveShadow = true;
  court.add(sandPad);

  // Rounded cedar curb logs framing the play court
  const logH = 0.20;
  for (const sz of [-courtD * 0.5, courtD * 0.5]) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, courtW + 0.12, 10), darkWoodMat);
    log.rotation.z = Math.PI * 0.5;
    log.position.set(0, logH * 0.5, sz);
    log.castShadow = true;
    log.receiveShadow = true;
    court.add(log);
  }
  for (const sx of [-courtW * 0.5, courtW * 0.5]) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, courtD + 0.12, 10), darkWoodMat);
    log.rotation.x = Math.PI * 0.5;
    log.position.set(sx, logH * 0.5, 0);
    log.castShadow = true;
    log.receiveShadow = true;
    court.add(log);
  }

  // =========================================================================
  // 2. ANIMATED MINI WOODEN CAROUSEL / MERRY-GO-ROUND (旋转木马转盘)
  // =========================================================================
  const carouselGroup = new THREE.Group();
  carouselGroup.position.set(-3.35, 0.06, -1.65);
  court.add(carouselGroup);

  // Stationary stepped wooden plinth ring
  const carBase = new THREE.Mesh(new THREE.CylinderGeometry(2.22, 2.34, 0.16, 28), darkWoodMat);
  carBase.position.y = 0.08;
  carBase.receiveShadow = true;
  carouselGroup.add(carBase);

  // Rotating turntable platform + brass center column + striped canopy + 4 bobbing ponies!
  const carRotor = new THREE.Group();
  carRotor.userData.noMerge = true;
  carRotor.position.y = 0.16;
  carouselGroup.add(carRotor);

  const carDeck = new THREE.Mesh(new THREE.CylinderGeometry(2.08, 2.08, 0.10, 28), cedarMat);
  carDeck.position.y = 0.05;
  carDeck.castShadow = true;
  carDeck.receiveShadow = true;
  carRotor.add(carDeck);

  const centerMast = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 2.95, 16), creamMat);
  centerMast.position.y = 1.52;
  centerMast.castShadow = true;
  carRotor.add(centerMast);

  const mastBand = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.18, 16), brassMat);
  mastBand.position.y = 1.62;
  carRotor.add(mastBand);

  // Striped scalloped conical circus/park canopy tent roof
  const canopyCone = new THREE.Mesh(new THREE.ConeGeometry(2.38, 1.05, 24, 1, true), canopyMat);
  canopyCone.position.y = 3.28;
  canopyCone.castShadow = true;
  carRotor.add(canopyCone);

  const canopyValance = new THREE.Mesh(new THREE.CylinderGeometry(2.36, 2.36, 0.22, 24, 1, true), canopyMat);
  canopyValance.position.y = 2.68;
  carRotor.add(canopyValance);

  const canopyFinial = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), brassMat);
  canopyFinial.position.y = 3.86;
  carRotor.add(canopyFinial);

  const carouselPonies = [];
  const ponyPalettes = [
    [creamMat, coralMat, honeyMat],
    [honeyMat, tealMat, darkWoodMat],
    [creamMat, tealMat, coralMat],
    [coralMat, honeyMat, creamMat],
  ];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const r = 1.38;
    const px = Math.cos(a) * r;
    const pz = Math.sin(a) * r;

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 2.68, 8), brassMat);
    pole.position.set(px, 1.40, pz);
    pole.castShadow = true;
    carRotor.add(pole);

    const [bMat, sMat, mMat] = ponyPalettes[i];
    const pony = createWoodenPony(bMat, sMat, mMat);
    pony.position.set(px, 0.56, pz);
    // Tangent orientation facing forward along counter-clockwise rotation
    pony.rotation.y = -a;
    carRotor.add(pony);
    carouselPonies.push({ mesh: pony, phase: i * Math.PI * 0.5 });
  }

  // =========================================================================
  // 3. TIMBER TREEHOUSE SLIDE TOWER (木屋滑梯塔)
  // =========================================================================
  const tower = new THREE.Group();
  tower.position.set(3.25, 0.06, -2.15);
  tower.rotation.y = -0.32;
  court.add(tower);

  const tw = 1.85;
  const td = 1.85;
  const deckY = 1.92;
  const postH = 3.55;

  for (const [px, pz] of [[-tw * 0.5, -td * 0.5], [tw * 0.5, -td * 0.5], [-tw * 0.5, td * 0.5], [tw * 0.5, td * 0.5]]) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.14, postH, 0.14), darkWoodMat);
    col.position.set(px, postH * 0.5, pz);
    col.castShadow = true;
    tower.add(col);
  }

  // Elevated cedar platform deck
  const deck = new THREE.Mesh(new THREE.BoxGeometry(tw + 0.18, 0.12, td + 0.18), cedarMat);
  deck.position.y = deckY;
  deck.castShadow = true;
  deck.receiveShadow = true;
  tower.add(deck);

  // Protective wooden safety balustrade on back & right sides (leaving front for slide & left for ladder)
  const addRailWall = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const yaw = Math.atan2(x1 - x0, z1 - z0);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.08, len), cedarMat);
    rail.position.set((x0 + x1) * 0.5, deckY + 0.78, (z0 + z1) * 0.5);
    rail.rotation.y = yaw;
    tower.add(rail);
    const slats = 6;
    for (let s = 1; s < slats; s++) {
      const t = s / slats;
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.72, 0.055), cedarMat);
      slat.position.set(THREE.MathUtils.lerp(x0, x1, t), deckY + 0.40, THREE.MathUtils.lerp(z0, z1, t));
      slat.castShadow = true;
      tower.add(slat);
    }
  };
  addRailWall(-tw * 0.5, -td * 0.5, tw * 0.5, -td * 0.5); // back
  addRailWall(tw * 0.5, -td * 0.5, tw * 0.5, td * 0.5);   // right
  addRailWall(-tw * 0.5, td * 0.5, -0.38, td * 0.5);      // front-left flanking slide
  addRailWall(0.38, td * 0.5, tw * 0.5, td * 0.5);        // front-right flanking slide

  // Adorable pitched gable shingle roof over tower
  for (const side of [-1, 1]) {
    const slope = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.09, td + 0.65), roofShingleMat);
    slope.position.set(side * 0.62, postH + 0.34, 0);
    slope.rotation.z = -side * 0.56;
    slope.castShadow = true;
    slope.receiveShadow = true;
    tower.add(slope);
  }
  const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, td + 0.70, 8), darkWoodMat);
  ridge.rotation.x = Math.PI * 0.5;
  ridge.position.y = postH + 0.72;
  tower.add(ridge);

  // Angled wooden climbing ladder on the left (-X) side
  const ladderGroup = new THREE.Group();
  ladderGroup.position.set(-tw * 0.5 - 0.52, 0, 0);
  ladderGroup.rotation.z = -0.34;
  for (const lz of [-0.28, 0.28]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 2.25, 0.08), darkWoodMat);
    rail.position.set(0, 1.05, lz);
    rail.castShadow = true;
    ladderGroup.add(rail);
  }
  for (let r = 0; r < 6; r++) {
    const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.56, 8), honeyMat);
    rung.rotation.x = Math.PI * 0.5;
    rung.position.set(0, 0.28 + r * 0.32, 0);
    ladderGroup.add(rung);
  }
  tower.add(ladderGroup);

  // Smooth Curved Slide Chute sweeping down front (+Z) onto sand court!
  const slideChute = createSlideChute(coralMat, honeyMat);
  slideChute.position.set(0, 0, td * 0.5 - 0.05);
  tower.add(slideChute);

  // =========================================================================
  // 4. ANIMATED TWIN-SEAT TIMBER A-FRAME SWING SET (双人木秋千)
  // =========================================================================
  const swingSet = new THREE.Group();
  swingSet.position.set(-3.45, 0.06, 2.85);
  swingSet.rotation.y = 0.22;
  court.add(swingSet);

  const swingSpan = 4.18;
  const swingH = 2.92;
  // Left & Right heavy A-Frame timber legs
  for (const sx of [-swingSpan * 0.5, swingSpan * 0.5]) {
    for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.082, 3.22, 9), cedarMat);
      leg.position.set(sx, swingH * 0.49, sz * 0.62);
      leg.rotation.x = -sz * 0.39;
      leg.castShadow = true;
      swingSet.add(leg);
    }
    const brace = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.55, 8), darkWoodMat);
    brace.rotation.x = Math.PI * 0.5;
    brace.position.set(sx, 1.48, 0);
    swingSet.add(brace);

    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.20, 0.22), ironMat);
    bracket.position.set(sx, swingH, 0);
    swingSet.add(bracket);
  }
  const topCrossbar = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, swingSpan + 0.65, 10), darkWoodMat);
  topCrossbar.rotation.z = Math.PI * 0.5;
  topCrossbar.position.y = swingH;
  topCrossbar.castShadow = true;
  swingSet.add(topCrossbar);

  // Two pivoting wooden seats hung on twin steel chains (wide enough for Yier & Bubu's plush cheeks with zero clipping!)
  const swingPivots = [];
  const swingSeatAnchors = [];
  for (const seatX of [-0.90, 0.90]) {
    const pivot = new THREE.Group();
    pivot.position.set(seatX, swingH - 0.04, 0);
    const chainLen = 2.18;
    for (const cx of [-0.33, 0.33]) {
      const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, chainLen, 6), ironMat);
      chain.position.set(cx, -chainLen * 0.5, 0);
      pivot.add(chain);
    }
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.055, 0.32), seatX < 0 ? tealMat : honeyMat);
    seat.position.set(0, -chainLen, 0);
    seat.castShadow = true;
    pivot.add(seat);

    // Exact rider seat-top anchor for Yier & Bubu when swinging together!
    const anchor = new THREE.Object3D();
    anchor.position.set(0, -chainLen + 0.032, 0.01);
    pivot.add(anchor);
    swingSeatAnchors.push(anchor);

    swingSet.add(pivot);
    swingPivots.push(pivot);
  }

  // =========================================================================
  // 5. ANIMATED WOODEN SEESAW / TEETER-TOTTER (跷跷板)
  // =========================================================================
  const seesawGroup = new THREE.Group();
  seesawGroup.position.set(0.65, 0.06, 2.75);
  seesawGroup.rotation.y = -0.18;
  court.add(seesawGroup);

  // Central fulcrum timber trestle
  for (const sz of [-0.18, 0.18]) {
    const stand = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.62, 4), darkWoodMat);
    stand.rotation.y = Math.PI * 0.25;
    stand.position.set(0, 0.30, sz);
    stand.castShadow = true;
    seesawGroup.add(stand);
  }
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.52, 8), ironMat);
  axle.rotation.x = Math.PI * 0.5;
  axle.position.y = 0.56;
  seesawGroup.add(axle);

  const seesawPivot = new THREE.Group();
  seesawPivot.userData.noMerge = true;
  seesawPivot.position.y = 0.58;
  const plank = new THREE.Mesh(new THREE.BoxGeometry(3.35, 0.085, 0.30), honeyMat);
  plank.castShadow = true;
  seesawPivot.add(plank);
  const seesawSeatAnchors = [];
  for (const sx of [-1.42, 1.42]) {
    const seatPad = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.045, 0.36), coralMat);
    seatPad.position.set(sx, 0.06, 0);
    seesawPivot.add(seatPad);

    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.018, 6, 12, Math.PI), ironMat);
    handle.position.set(sx * 0.72, 0.10, 0);
    seesawPivot.add(handle);

    // Exact rider seat-top anchor facing inward toward partner!
    const sAnchor = new THREE.Object3D();
    sAnchor.position.set(sx, 0.088, 0);
    sAnchor.rotation.y = sx < 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    seesawPivot.add(sAnchor);
    seesawSeatAnchors.push(sAnchor);
  }
  seesawGroup.add(seesawPivot);

  // =========================================================================
  // 6. SPRING RIDER PONY (弹簧木马) & SANDBOX WITH BUCKET + SHOVEL (沙坑)
  // =========================================================================
  const springGroup = new THREE.Group();
  springGroup.position.set(0.15, 0.06, -0.35);
  springGroup.rotation.y = 0.55;
  court.add(springGroup);

  // Coiled heavy spring base
  const coilPts = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    const a = t * Math.PI * 6;
    coilPts.push(new THREE.Vector3(Math.cos(a) * 0.11, t * 0.34, Math.sin(a) * 0.11));
  }
  const coil = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coilPts), 28, 0.022, 7, false), ironMat);
  coil.castShadow = true;
  springGroup.add(coil);

  const springRiderPivot = new THREE.Group();
  springRiderPivot.userData.noMerge = true;
  springRiderPivot.position.y = 0.32;
  const springPony = createWoodenPony(tealMat, honeyMat, creamMat);
  springPony.scale.setScalar(0.95);
  springPony.position.y = -0.14;
  springRiderPivot.add(springPony);
  springGroup.add(springRiderPivot);

  // Wooden Sandbox with sculpted sandcastle, coral bucket & little shovel
  const sandbox = new THREE.Group();
  sandbox.position.set(4.55, 0.06, 2.55);
  sandbox.rotation.y = 0.12;
  court.add(sandbox);

  const sbW = 2.35;
  const sbD = 2.15;
  for (const sz of [-sbD * 0.5, sbD * 0.5]) {
    const rim = new THREE.Mesh(new THREE.BoxGeometry(sbW + 0.18, 0.24, 0.22), cedarMat);
    rim.position.set(0, 0.12, sz);
    rim.castShadow = true;
    rim.receiveShadow = true;
    sandbox.add(rim);
  }
  for (const sx of [-sbW * 0.5, sbW * 0.5]) {
    const rim = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.24, sbD - 0.12), cedarMat);
    rim.position.set(sx, 0.12, 0);
    rim.castShadow = true;
    rim.receiveShadow = true;
    sandbox.add(rim);
  }
  const innerSand = new THREE.Mesh(new THREE.BoxGeometry(sbW - 0.15, 0.14, sbD - 0.15), sandMat);
  innerSand.position.y = 0.08;
  innerSand.receiveShadow = true;
  sandbox.add(innerSand);

  // Cute mini sandcastle turrets + toy bucket & shovel inside sandbox
  const sandMound = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 0.24, 10), sandMat);
  sandMound.position.set(-0.25, 0.24, -0.12);
  const turret = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.22, 8), sandMat);
  turret.position.set(-0.25, 0.44, -0.12);
  const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.085, 0.18, 12), coralMat);
  bucket.position.set(0.38, 0.23, 0.25);
  bucket.castShadow = true;
  const shovelHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.34, 6), tealMat);
  shovelHandle.position.set(0.18, 0.18, 0.38);
  shovelHandle.rotation.set(1.2, 0.3, 0.4);
  sandbox.add(sandMound, turret, bucket, shovelHandle);

  // =========================================================================
  // 7. SLATTED CEDAR PARK BENCHES, FESTIVE BUNTING FLAGS & WARM PARK LAMPS
  // =========================================================================
  const buildParkBench = (bx, bz, rotY) => {
    const b = new THREE.Group();
    b.position.set(bx, 0.06, bz);
    b.rotation.y = rotY;
    for (const sx of [-0.68, 0.68]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.44, 0.46), ironMat);
      leg.position.set(sx, 0.22, 0);
      leg.castShadow = true;
      b.add(leg);
      const backArm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.52, 0.06), ironMat);
      backArm.position.set(sx, 0.64, -0.22);
      backArm.rotation.x = -0.18;
      b.add(backArm);
    }
    for (const sz of [-0.14, 0.0, 0.14]) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.045, 0.11), cedarMat);
      slat.position.set(0, 0.45, sz);
      slat.castShadow = true;
      b.add(slat);
    }
    for (const sy of [0.64, 0.80]) {
      const bSlat = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.10, 0.04), cedarMat);
      bSlat.position.set(0, sy, -0.23 - (sy - 0.64) * 0.18);
      bSlat.rotation.x = -0.18;
      bSlat.castShadow = true;
      b.add(bSlat);
    }
    court.add(b);
  };
  buildParkBench(5.85, -1.2, -Math.PI * 0.5);
  buildParkBench(-0.5, 4.75, Math.PI);

  // Two Vintage Frosted-Glass Park Lamp Posts (illuminate warm amber at Dusk & Night!)
  const lampGlowMat = new THREE.MeshStandardMaterial({
    color: '#fff4da',
    emissive: new THREE.Color('#ffae48'),
    emissiveIntensity: 0.14,
    roughness: 0.35,
  });
  const parkHalos = [];
  const lampAnchorTops = [];

  for (const [lx, lz] of [[5.95, 4.45], [-6.05, -4.25]]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.075, 3.25, 10), ironMat);
    post.position.set(lx, 1.66, lz);
    post.castShadow = true;
    court.add(post);

    const globe = new THREE.Mesh(new THREE.SphereGeometry(0.19, 14, 12), lampGlowMat);
    globe.position.set(lx, 3.38, lz);
    court.add(globe);

    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.12, 10), ironMat);
    cap.position.set(lx, 3.58, lz);
    court.add(cap);

    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: haloTex,
        color: '#ffbe68',
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    halo.position.set(lx, 3.38, lz);
    halo.scale.set(2.1, 2.1, 1);
    court.add(halo);
    parkHalos.push(halo);
    lampAnchorTops.push(new THREE.Vector3(lx, 3.15, lz));
  }

  // Festive Pastel Pennant Bunting strung overhead across the playground!
  const buntingFlags = [];
  const pennantShape = new THREE.Shape();
  pennantShape.moveTo(-0.11, 0);
  pennantShape.lineTo(0.11, 0);
  pennantShape.lineTo(0, -0.24);
  pennantShape.closePath();
  const pennantGeo = new THREE.ShapeGeometry(pennantShape);
  const flagMats = [coralMat, honeyMat, tealMat, creamMat];

  const stringSpans = [
    [new THREE.Vector3(-3.35, 3.45, -1.65), new THREE.Vector3(3.25, 3.85, -2.15)],
    [new THREE.Vector3(-3.45, 2.95, 2.85), lampAnchorTops[0]],
    [new THREE.Vector3(-3.45, 2.95, 2.85), lampAnchorTops[1]],
  ];

  for (const [pA, pB] of stringSpans) {
    const mid = pA.clone().add(pB).multiplyScalar(0.5);
    mid.y -= 0.62;
    const curve = new THREE.CatmullRomCurve3([pA, mid, pB]);
    const rope = new THREE.Mesh(new THREE.TubeGeometry(curve, 18, 0.012, 5, false), ironMat);
    court.add(rope);

    const flagCount = 11;
    const tangent = new THREE.Vector3();
    for (let f = 1; f < flagCount; f++) {
      const t = f / flagCount;
      const fp = curve.getPointAt(t);
      curve.getTangentAt(t, tangent);
      const flag = new THREE.Mesh(pennantGeo, flagMats[f % flagMats.length]);
      flag.position.copy(fp);
      flag.rotation.y = Math.atan2(tangent.x, tangent.z) + Math.PI * 0.5;
      court.add(flag);
      buntingFlags.push({ mesh: flag, baseY: flag.rotation.y, phase: f * 0.7 + rng() * 2.0 });
    }
  }

  // 8. Stepping-Stone Path curving east from the Playground back toward the Sakura Garden!
  const stepMat = new THREE.MeshStandardMaterial({ color: '#b0b4a8', roughness: 0.88 });
  if (envUniforms) {
    applySnowCapShader(stepMat, envUniforms, { minY: 0.3, threshold: 0.6, strength: 0.8, keySuffix: 'pgSteps' });
  }
  const stepGeo = new THREE.CylinderGeometry(0.36, 0.40, 0.10, 9);
  for (let i = 0; i < 9; i++) {
    const t = i / 8;
    const wx = THREE.MathUtils.lerp(pg.x + 7.2, pg.x + 15.8, t);
    const wz = THREE.MathUtils.lerp(pg.z + 1.8, pg.z + 0.4, t) - Math.sin(t * Math.PI) * 1.2;
    const wy = getTerrainHeight(wx, wz);
    const stone = new THREE.Mesh(stepGeo, stepMat);
    stone.position.set(wx, wy + 0.03, wz);
    stone.scale.set(1.12 + rng() * 0.25, 1, 0.85 + rng() * 0.22);
    stone.rotation.y = rng() * Math.PI;
    stone.receiveShadow = true;
    root.add(stone);
  }

  // Protect live animated swing pivots & bunting flags from static batching, then merge all static park geometry!
  for (const sp of swingPivots) sp.userData.noMerge = true;
  for (const fl of buntingFlags) fl.mesh.userData.noMerge = true;
  batchStaticMeshes(root);

  let bearsOnSwings = false;
  let bearsOnSeesaw = false;
  const swingAngles = [0, 0];
  let seesawAngle = 0;

  // Ensure world matrices are ready for initial anchor queries
  root.updateMatrixWorld(true);

  function update(elapsed, windStrength = 1.0, lanternIntensity = 0.0, lanternGlow = 0.14) {
    // Peaceful revolving carousel + undulating wooden ponies
    carRotor.rotation.y = elapsed * 0.42;
    for (const p of carouselPonies) {
      p.mesh.position.y = 0.56 + Math.sin(elapsed * 2.1 + p.phase) * 0.16;
    }

    // Energetic joyful swing pumping when Yier & Bubu are riding, gentle breeze sway when empty!
    const breeze = 0.55 + Math.min(1.5, windStrength) * 0.45;
    if (bearsOnSwings) {
      swingAngles[0] = Math.sin(elapsed * 2.35) * 0.54;
      swingAngles[1] = Math.sin(elapsed * 2.35 + 0.85) * 0.52;
    } else {
      swingAngles[0] = Math.sin(elapsed * 1.55) * 0.20 * breeze;
      swingAngles[1] = Math.sin(elapsed * 1.48 + 1.8) * 0.16 * breeze;
    }
    swingPivots[0].rotation.x = swingAngles[0];
    swingPivots[1].rotation.x = swingAngles[1];

    // Playful deeper seesaw teetering when Yier & Bubu ride together!
    seesawAngle = bearsOnSeesaw ? Math.sin(elapsed * 1.95) * 0.25 : Math.sin(elapsed * 1.05) * 0.15;
    seesawPivot.rotation.z = seesawAngle;
    springRiderPivot.rotation.x = Math.sin(elapsed * 2.8) * 0.12 * breeze;

    // Pennant bunting fluttering softly in breeze
    for (const fl of buntingFlags) {
      fl.mesh.rotation.x = Math.sin(elapsed * 3.8 + fl.phase) * 0.22 * breeze;
    }

    // Warm playground park lamp posts at Dusk & Night
    lampGlowMat.emissiveIntensity = lanternGlow;
    for (let i = 0; i < parkHalos.length; i++) {
      const flick = 1.0 + Math.sin(elapsed * 4.9 + i * 2.3) * 0.03;
      parkHalos[i].material.opacity = lanternIntensity > 0.05 ? Math.min(0.58, (lanternIntensity / 4.2) * 0.50 * flick) : 0;
    }
  }

  return {
    group: root,
    swingSeatAnchors,
    seesawSeatAnchors,
    get swingAngles() { return swingAngles; },
    get seesawAngle() { return seesawAngle; },
    setBearsSwinging(on) { bearsOnSwings = Boolean(on); },
    setBearsSeesawing(on) { bearsOnSeesaw = Boolean(on); },
    update,
  };
}
