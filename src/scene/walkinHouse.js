import * as THREE from 'three';
import { LANDMARKS, createRng, getTerrainHeight } from './layout.js';
import {
  createGraniteTextures,
  createRoofTileTextures,
  createSoftMistTexture,
  createWoodTextures,
} from '../textures/materialTextures.js';
import { applySnowCapShader } from './weather.js';
import { batchStaticMeshes } from './perfUtils.js';

// Warm honey-oak hardwood plank flooring texture for the cozy interior
function createHardwoodFloorTexture() {
  const w = 512;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const rng = createRng(4411);

  ctx.fillStyle = '#c49662';
  ctx.fillRect(0, 0, w, h);

  const rows = 12;
  const rowH = h / rows;
  for (let r = 0; r < rows; r++) {
    const y0 = r * rowH;
    const tone = 0.88 + rng() * 0.22;
    ctx.fillStyle = `rgb(${Math.round(196 * tone)}, ${Math.round(148 * tone)}, ${Math.round(96 * tone)})`;
    ctx.fillRect(0, y0, w, rowH);

    // Subtle wood grain fibers
    for (let g = 0; g < 18; g++) {
      ctx.fillStyle = rng() > 0.5 ? 'rgba(110, 72, 36, 0.14)' : 'rgba(242, 214, 174, 0.12)';
      ctx.fillRect(0, y0 + rng() * rowH, w, 1.5);
    }

    // Plank seams
    ctx.fillStyle = 'rgba(68, 44, 22, 0.55)';
    ctx.fillRect(0, y0, w, 1.5);
    const jointX = ((r * 173 + 64) % (w - 80)) + 40;
    ctx.fillRect(jointX, y0, 1.5, rowH);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// Cozy woven cream & terracotta geometric living-room area rug
function createWovenRugTexture() {
  const w = 512;
  const h = 384;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#efe4d0';
  ctx.fillRect(0, 0, w, h);

  // Warm terracotta border frame
  ctx.strokeStyle = '#c46c50';
  ctx.lineWidth = 22;
  ctx.strokeRect(24, 24, w - 48, h - 48);

  ctx.strokeStyle = '#6c8a72';
  ctx.lineWidth = 6;
  ctx.strokeRect(48, 48, w - 96, h - 96);

  // Subtle handwoven diamond motif across center
  ctx.strokeStyle = 'rgba(182, 108, 76, 0.42)';
  ctx.lineWidth = 4;
  for (let x = 84; x < w - 84; x += 68) {
    for (let y = 78; y < h - 78; y += 64) {
      ctx.beginPath();
      ctx.moveTo(x, y - 22);
      ctx.lineTo(x + 24, y);
      ctx.lineTo(x, y + 22);
      ctx.lineTo(x - 24, y);
      ctx.closePath();
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Soft painterly framed sakura landscape artwork for TV / wall painting
function createWallPaintingTexture(isTv = false) {
  const w = 256;
  const h = 160;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, isTv ? '#5f94b8' : '#e6ebe0');
  sky.addColorStop(0.65, isTv ? '#b8d4d8' : '#f2e8dc');
  sky.addColorStop(1, '#789668');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Misty Mt Fuji / hills silhouette
  ctx.fillStyle = isTv ? '#4c6d78' : '#7b9188';
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(75, 62);
  ctx.lineTo(135, 84);
  ctx.lineTo(205, 50);
  ctx.lineTo(w, 95);
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();

  // Soft sakura blossom branch
  ctx.strokeStyle = '#4e3729';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(10, 42);
  ctx.quadraticCurveTo(95, 36, 175, 58);
  ctx.stroke();

  for (const [bx, by, br] of [[42, 34, 14], [78, 30, 17], [116, 40, 16], [154, 52, 13], [176, 58, 11]]) {
    ctx.fillStyle = 'rgba(248, 198, 214, 0.88)';
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildWalkinHouse(envUniforms) {
  const wh = LANDMARKS.walkinHouse;
  const root = new THREE.Group();
  root.name = 'EnterableWoodlandHouse';

  const house = new THREE.Group();
  house.position.set(wh.x, wh.padY, wh.z);
  house.rotation.y = wh.rotY;
  root.add(house);

  // Helper converting house-local coordinates (x, y, z) to exact world Vector3
  const cosY = Math.cos(wh.rotY);
  const sinY = Math.sin(wh.rotY);
  const toWorld = (lx, ly, lz) =>
    new THREE.Vector3(
      wh.x + lx * cosY + lz * sinY,
      wh.padY + ly,
      wh.z - lx * sinY + lz * cosY
    );

  const rng = createRng(5284);
  const woodTex = createWoodTextures('#9e744c', '#5c3f26', 701);
  const darkWoodTex = createWoodTextures('#573d28', '#332215', 702);
  const graniteTex = createGraniteTextures();
  const roofTex = createRoofTileTextures();
  const floorTex = createHardwoodFloorTexture();
  const rugTex = createWovenRugTexture();
  const haloTex = createSoftMistTexture();

  // Architectural & interior PBR materials
  const plasterExtMat = new THREE.MeshStandardMaterial({ color: '#f3ede0', roughness: 0.88 });
  const plasterIntMat = new THREE.MeshStandardMaterial({ color: '#f8f2e4', roughness: 0.86 });
  const cedarMat = new THREE.MeshStandardMaterial({
    map: woodTex.map,
    bumpMap: woodTex.bumpMap,
    bumpScale: 0.02,
    roughness: 0.78,
  });
  const darkTimberMat = new THREE.MeshStandardMaterial({
    map: darkWoodTex.map,
    bumpMap: darkWoodTex.bumpMap,
    bumpScale: 0.025,
    roughness: 0.82,
  });
  const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.56, metalness: 0.04 });
  const graniteMat = new THREE.MeshStandardMaterial({
    map: graniteTex.map,
    bumpMap: graniteTex.bumpMap,
    bumpScale: 0.04,
    color: '#9b9f95',
    roughness: 0.86,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    map: roofTex.map,
    bumpMap: roofTex.bumpMap,
    bumpScale: 0.04,
    color: '#525c59',
    roughness: 0.72,
    side: THREE.DoubleSide,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#e5f2f5',
    transparent: true,
    opacity: 0.16,
    roughness: 0.08,
    metalness: 0.1,
    clearcoat: 0.8,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const brickMat = new THREE.MeshStandardMaterial({ color: '#8f4d3b', roughness: 0.90 });
  const marbleMat = new THREE.MeshStandardMaterial({ color: '#f4f0e8', roughness: 0.22, metalness: 0.05 });
  const brassMat = new THREE.MeshStandardMaterial({ color: '#d8b058', roughness: 0.25, metalness: 0.85 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: '#dce2e6', roughness: 0.18, metalness: 0.88 });
  const sofaLinenMat = new THREE.MeshStandardMaterial({ color: '#ded4c2', roughness: 0.92 });
  const sageFabricMat = new THREE.MeshStandardMaterial({ color: '#78967c', roughness: 0.88 });
  const coralPillowMat = new THREE.MeshStandardMaterial({ color: '#d4745c', roughness: 0.86 });
  const mustardMat = new THREE.MeshStandardMaterial({ color: '#dfb04c', roughness: 0.84 });
  const creamApplianceMat = new THREE.MeshStandardMaterial({ color: '#f3ebd8', roughness: 0.28, metalness: 0.08 });
  const foliageGreenMat = new THREE.MeshStandardMaterial({ color: '#4c7c3e', roughness: 0.72 });
  const lampShadeMat = new THREE.MeshStandardMaterial({
    color: '#fff3d6',
    emissive: new THREE.Color('#ffbd62'),
    emissiveIntensity: 0.55,
    roughness: 0.6,
  });

  if (envUniforms) {
    applySnowCapShader(roofMat, envUniforms, { minY: 0.5, threshold: 0.40, strength: 0.96, keySuffix: 'whRoof' });
    applySnowCapShader(graniteMat, envUniforms, { minY: 0.3, threshold: 0.52, strength: 0.88, keySuffix: 'whStone' });
    applySnowCapShader(cedarMat, envUniforms, { minY: 0.4, threshold: 0.55, strength: 0.85, keySuffix: 'whCedar' });
  }

  // House Dimensions
  const W = 9.4;       // X: [-4.7, +4.7]
  const D = 7.4;       // Z: [-3.7, +3.7]
  const floorY = 0.44; // Raised above foundation plinth
  const wallH = 3.32;  // Generous cozy interior ceiling height
  const wallT = 0.20;

  // =========================================================================
  // 1. FOUNDATION PLINTH, HARDWOOD INTERIOR FLOOR & FRONT VERANDA PORCH
  // =========================================================================
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(W + 0.35, floorY + 0.45, D + 0.35), graniteMat);
  plinth.position.set(0, (floorY - 0.45) * 0.5, 0);
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  house.add(plinth);

  const interiorFloor = new THREE.Mesh(new THREE.BoxGeometry(W - 0.1, 0.08, D - 0.1), floorMat);
  interiorFloor.position.set(0, floorY, 0);
  interiorFloor.receiveShadow = true;
  house.add(interiorFloor);

  // Welcoming Front Timber Porch Veranda (z: +3.7 -> +5.35) + Entry Steps
  const porchD = 1.65;
  const porchDeck = new THREE.Mesh(new THREE.BoxGeometry(W + 0.3, 0.12, porchD), cedarMat);
  porchDeck.position.set(0, floorY - 0.04, D * 0.5 + porchD * 0.5);
  porchDeck.castShadow = true;
  porchDeck.receiveShadow = true;
  house.add(porchDeck);

  // Porch columns & railings flanking the wide open center steps (x ∈ [-1.35, +0.65])
  const porchFrontZ = D * 0.5 + porchD - 0.14;
  for (const px of [-4.55, -1.45, 0.75, 4.55]) {
    const underPost = new THREE.Mesh(new THREE.BoxGeometry(0.16, floorY, 0.16), darkTimberMat);
    underPost.position.set(px, floorY * 0.5, porchFrontZ);
    house.add(underPost);

    const col = new THREE.Mesh(new THREE.BoxGeometry(0.16, wallH + 0.06, 0.16), darkTimberMat);
    col.position.set(px, floorY + wallH * 0.5, porchFrontZ);
    col.castShadow = true;
    house.add(col);
  }
  const porchLintel = new THREE.Mesh(new THREE.BoxGeometry(W + 0.5, 0.16, 0.18), darkTimberMat);
  porchLintel.position.set(0, floorY + wallH, porchFrontZ);
  house.add(porchLintel);

  // Porch wooden balustrades on left & right bays
  for (const [x0, x1] of [[-4.45, -1.55], [0.85, 4.45]]) {
    const len = x1 - x0;
    const midX = (x0 + x1) * 0.5;
    const topRail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.08, 0.10), cedarMat);
    topRail.position.set(midX, floorY + 0.88, porchFrontZ);
    const botRail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.06, 0.08), cedarMat);
    botRail.position.set(midX, floorY + 0.16, porchFrontZ);
    house.add(topRail, botRail);
    const balusters = Math.round(len / 0.34);
    for (let b = 1; b < balusters; b++) {
      const bal = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.70, 0.05), cedarMat);
      bal.position.set(THREE.MathUtils.lerp(x0, x1, b / balusters), floorY + 0.52, porchFrontZ);
      house.add(bal);
    }
  }

  // Two granite entry steps in front of the doorway (x = -0.35)
  const step1 = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.22, 0.48), graniteMat);
  step1.position.set(-0.35, 0.24, D * 0.5 + porchD + 0.22);
  step1.receiveShadow = true;
  const step2 = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.18, 0.52), graniteMat);
  step2.position.set(-0.35, 0.06, D * 0.5 + porchD + 0.62);
  step2.receiveShadow = true;
  house.add(step1, step2);

  // Cozy Porch Rocking Chair (on left veranda) + Potted Hydrangea Planter
  const porchChair = new THREE.Group();
  porchChair.position.set(-3.15, floorY + 0.02, D * 0.5 + 0.82);
  porchChair.rotation.y = 0.42;
  const pSeat = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.06, 0.62), cedarMat);
  pSeat.position.y = 0.46;
  const pBack = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.72, 0.06), cedarMat);
  pBack.position.set(0, 0.82, -0.28);
  pBack.rotation.x = -0.16;
  const pCush = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.07, 0.54), sageFabricMat);
  pCush.position.y = 0.52;
  porchChair.add(pSeat, pBack, pCush);
  for (const sx of [-0.30, 0.30]) {
    const legF = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.46, 0.06), darkTimberMat);
    legF.position.set(sx, 0.23, 0.24);
    const legB = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.46, 0.06), darkTimberMat);
    legB.position.set(sx, 0.23, -0.24);
    const runner = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.88), darkTimberMat);
    runner.position.set(sx, 0.03, 0);
    porchChair.add(legF, legB, runner);
  }
  house.add(porchChair);

  // =========================================================================
  // 2. TRUE SOLID WALLS WITH REAL OPEN DOORWAY & MULTI-PANE WINDOWS
  // =========================================================================
  const addWallRect = (cx, cy, cz, w, h, d, mat = plasterExtMat) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(cx, floorY + cy, cz);
    m.castShadow = true;
    m.receiveShadow = true;
    house.add(m);
    return m;
  };

  // Helper: build a charming framed multi-pane clear window inside a wall cutout
  const addWindowAssembly = (cx, cy, cz, w, h, rotY = 0) => {
    const wg = new THREE.Group();
    wg.position.set(cx, floorY + cy, cz);
    wg.rotation.y = rotY;
    const fT = 0.08;
    const fD = wallT + 0.06;
    const topF = new THREE.Mesh(new THREE.BoxGeometry(w + fT, fT, fD), darkTimberMat);
    topF.position.y = h * 0.5;
    const botF = new THREE.Mesh(new THREE.BoxGeometry(w + fT * 2, fT + 0.02, fD + 0.06), darkTimberMat);
    botF.position.y = -h * 0.5;
    const leftF = new THREE.Mesh(new THREE.BoxGeometry(fT, h, fD), darkTimberMat);
    leftF.position.x = -w * 0.5;
    const rightF = new THREE.Mesh(new THREE.BoxGeometry(fT, h, fD), darkTimberMat);
    rightF.position.x = w * 0.5;
    // Delicate cross mullions
    const vMul = new THREE.Mesh(new THREE.BoxGeometry(0.035, h, 0.05), darkTimberMat);
    const hMul = new THREE.Mesh(new THREE.BoxGeometry(w, 0.035, 0.05), darkTimberMat);
    hMul.position.y = 0.12;
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.04, h - 0.04), glassMat);
    wg.add(topF, botF, leftF, rightF, vMul, hMul, pane);
    house.add(wg);
  };

  // --- FRONT WALL (z = +3.70) ---
  // Openings: Left Window [-3.95, -1.75] (y:0.85..2.55), Door [-1.07, +0.37] (y:0..2.32), Right Window [+1.15, +3.65] (y:0.85..2.55)
  const fZ = D * 0.5;
  addWallRect(-4.325, wallH * 0.5, fZ, 0.75, wallH, wallT); // far-left pier
  addWallRect(-2.85, 0.425, fZ, 2.20, 0.85, wallT);         // under left window
  addWallRect(-2.85, 2.935, fZ, 2.20, 0.77, wallT);         // above left window
  addWallRect(-1.41, wallH * 0.5, fZ, 0.68, wallH, wallT);  // pier left of door
  addWallRect(-0.35, 2.82, fZ, 1.44, 1.00, wallT);          // header lintel above front door
  addWallRect(0.76, wallH * 0.5, fZ, 0.78, wallH, wallT);   // pier right of door
  addWallRect(2.40, 0.425, fZ, 2.50, 0.85, wallT);          // under right window
  addWallRect(2.40, 2.935, fZ, 2.50, 0.77, wallT);          // above right window
  addWallRect(4.175, wallH * 0.5, fZ, 1.05, wallH, wallT);  // far-right pier
  addWindowAssembly(-2.85, 1.70, fZ, 2.20, 1.70, 0);
  addWindowAssembly(2.40, 1.70, fZ, 2.50, 1.70, 0);

  // Front Door Frame + Swinging Panelled Wooden Door (pivoted at x = -1.07 so it opens smoothly INWARD!)
  const doorFrameL = new THREE.Mesh(new THREE.BoxGeometry(0.09, 2.34, wallT + 0.06), darkTimberMat);
  doorFrameL.position.set(-1.07, floorY + 1.17, fZ);
  const doorFrameR = doorFrameL.clone();
  doorFrameR.position.x = 0.37;
  const doorFrameT = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.09, wallT + 0.06), darkTimberMat);
  doorFrameT.position.set(-0.35, floorY + 2.34, fZ);
  house.add(doorFrameL, doorFrameR, doorFrameT);

  const doorPivot = new THREE.Group();
  doorPivot.name = 'HouseFrontDoorPivot';
  doorPivot.userData.noMerge = true;
  doorPivot.position.set(-1.02, floorY, fZ - 0.02);
  const doorW = 1.34;
  const doorH = 2.28;
  const doorLeaf = new THREE.Mesh(new THREE.BoxGeometry(doorW, doorH, 0.075), cedarMat);
  doorLeaf.position.set(doorW * 0.5, doorH * 0.5, 0);
  doorLeaf.castShadow = true;
  doorLeaf.userData.houseDoor = true;
  doorPivot.add(doorLeaf);

  // Decorative recessed timber door trim & upper glass light
  const doorWindow = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.72, 0.082), glassMat);
  doorWindow.position.set(doorW * 0.5, 1.62, 0);
  doorWindow.userData.houseDoor = true;
  const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.78, 0.09), darkTimberMat);
  doorPanel.position.set(doorW * 0.5, 0.62, 0);
  doorPanel.userData.houseDoor = true;
  // Brass doorknobs on both sides
  for (const sz of [-0.065, 0.065]) {
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), brassMat);
    knob.position.set(doorW - 0.16, 1.06, sz);
    knob.userData.houseDoor = true;
    doorPivot.add(knob);
  }
  doorPivot.add(doorWindow, doorPanel);
  house.add(doorPivot);

  // --- BACK WALL (z = -3.70, framing the Seasonal Fruit Orchard behind the house!) ---
  const bZ = -D * 0.5;
  addWallRect(-3.675, wallH * 0.5, bZ, 2.05, wallH, wallT); // back-left kitchen wall
  addWallRect(-1.15, 0.575, bZ, 3.00, 1.15, wallT);         // under kitchen orchard window
  addWallRect(-1.15, 2.935, bZ, 3.00, 0.77, wallT);         // above kitchen orchard window
  addWallRect(0.95, wallH * 0.5, bZ, 1.20, wallH, wallT);   // divider pier
  addWallRect(2.65, 0.475, bZ, 2.20, 0.95, wallT);          // under bedroom orchard window
  addWallRect(2.65, 2.935, bZ, 2.20, 0.77, wallT);          // above bedroom orchard window
  addWallRect(4.225, wallH * 0.5, bZ, 0.95, wallH, wallT);  // back-right corner pier
  addWindowAssembly(-1.15, 1.85, bZ, 3.00, 1.40, 0);
  addWindowAssembly(2.65, 1.75, bZ, 2.20, 1.60, 0);

  // --- LEFT WALL (x = -4.70, with hearth chimney & cozy side window) ---
  const lX = -W * 0.5;
  addWallRect(lX, wallH * 0.5, -2.55, wallT, wallH, 2.30);  // back-left section
  addWallRect(lX, 0.475, -0.55, wallT, 0.95, 1.70);         // under side window
  addWallRect(lX, 2.935, -0.55, wallT, 0.77, 1.70);         // above side window
  addWallRect(lX, wallH * 0.5, 2.00, wallT, wallH, 3.40);   // front-left living wall (fireplace + TV)
  addWindowAssembly(lX, 1.75, -0.55, 1.70, 1.60, Math.PI * 0.5);

  // --- RIGHT WALL (x = +4.70, with wide side window toward Sakura Creek) ---
  const rX = W * 0.5;
  addWallRect(rX, wallH * 0.5, -2.35, wallT, wallH, 2.70);  // bedroom side wall
  addWallRect(rX, 0.475, 0.15, wallT, 0.95, 2.30);          // under right window
  addWallRect(rX, 2.935, 0.15, wallT, 0.77, 2.30);          // above right window
  addWallRect(rX, wallH * 0.5, 2.50, wallT, wallH, 2.40);   // study wall
  addWindowAssembly(rX, 1.75, 0.15, 2.30, 1.60, Math.PI * 0.5);

  // Structural Dark-Timber Corner Columns & Warm Interior Wainscoting Baseboard Trim
  for (const [cx, cz] of [[-4.72, -3.72], [4.72, -3.72], [-4.72, 3.72], [4.72, 3.72]]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, wallH + 0.12, 0.24), darkTimberMat);
    post.position.set(cx, floorY + wallH * 0.5, cz);
    post.castShadow = true;
    house.add(post);
  }

  // =========================================================================
  // 3. PITCHED TIMBER-BEAM GABLED ROOF, EXPOSED RAFTERS & BRICK CHIMNEY
  // =========================================================================
  const roofBaseY = floorY + wallH;
  const roofRise = 1.95;
  const roofHalfD = D * 0.5 + 1.85; // Extends smoothly forward over the front porch & rear eaves!
  const roofLen = W + 1.35;
  const slopeLen = Math.hypot(roofHalfD, roofRise);
  const slopeAng = Math.atan2(roofRise, roofHalfD);

  for (const side of [-1, 1]) {
    const slope = new THREE.Mesh(new THREE.BoxGeometry(roofLen, 0.14, slopeLen), roofMat);
    slope.position.set(0, roofBaseY + roofRise * 0.5, side * roofHalfD * 0.5 + 0.45);
    slope.rotation.x = side * slopeAng;
    slope.castShadow = true;
    slope.receiveShadow = true;
    house.add(slope);

    // Warm wooden interior ceiling lining visible when looking up inside the house!
    const ceilingMat = cedarMat.clone();
    ceilingMat.side = THREE.DoubleSide;
    const ceilingBoard = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.2, slopeLen - 0.1), ceilingMat);
    ceilingBoard.position.set(0, roofBaseY + roofRise * 0.5 - 0.08, side * roofHalfD * 0.5 + 0.45);
    ceilingBoard.rotation.x = Math.PI * 0.5 + side * slopeAng;
    house.add(ceilingBoard);
  }

  // Roof ridge beam + exposed dark-cedar interior tie beams!
  const ridgeBeam = new THREE.Mesh(new THREE.BoxGeometry(roofLen + 0.12, 0.20, 0.22), darkTimberMat);
  ridgeBeam.position.set(0, roofBaseY + roofRise + 0.02, 0.45);
  house.add(ridgeBeam);
  for (const rx of [-3.4, -1.1, 1.2, 3.4]) {
    const tie = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, D - 0.15), darkTimberMat);
    tie.position.set(rx, roofBaseY + 0.04, 0);
    house.add(tie);
  }

  // Gable triangle walls sealing the left & right attic peaks cleanly
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-roofHalfD * 0.72, 0);
  gableShape.lineTo(0, roofRise);
  gableShape.lineTo(roofHalfD * 0.72, 0);
  gableShape.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: 0.18, bevelEnabled: false });
  for (const sx of [-1, 1]) {
    const gw = new THREE.Mesh(gableGeo, plasterExtMat);
    gw.rotation.y = Math.PI * 0.5;
    gw.position.set(sx * (W * 0.5 - 0.09), roofBaseY - 0.02, 0.45);
    gw.castShadow = true;
    house.add(gw);
  }

  // Tall Brick Chimney Stack rising cleanly above the left living-room fireplace!
  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.76, 6.25, 0.92), brickMat);
  chimney.position.set(-4.95, 3.12, 1.35);
  chimney.castShadow = true;
  house.add(chimney);
  const chimneyCap = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.12, 1.08), graniteMat);
  chimneyCap.position.set(-4.95, 6.28, 1.35);
  house.add(chimneyCap);

  // =========================================================================
  // 4. FULLY FURNISHED INTERIOR (客厅 · 厨餐 · 卧室 · 书房与玄关)
  // =========================================================================
  const shellChildCount = house.children.length;
  const fy = floorY + 0.04; // Exact interior hardwood floor top Y

  // --- ZONE A: COZY LIVING ROOM (客厅: x ∈ [-4.5, -1.0], z ∈ [-0.2, +3.3]) ---
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(3.15, 2.35).rotateX(-Math.PI * 0.5), new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.95 }));
  rug.position.set(-2.65, fy + 0.012, 1.45);
  rug.receiveShadow = true;
  house.add(rug);

  // Brick Fireplace Hearth on Left Wall (x = -4.25, z = 1.35) with Glowing Animated Fire!
  const hearth = new THREE.Group();
  hearth.position.set(-4.32, fy, 1.35);
  const hMantel = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.12, 1.65), darkTimberMat);
  hMantel.position.y = 1.18;
  const hLeft = new THREE.Mesh(new THREE.BoxGeometry(0.58, 1.15, 0.34), brickMat);
  hLeft.position.set(0, 0.575, -0.56);
  const hRight = hLeft.clone();
  hRight.position.z = 0.56;
  const hBack = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.15, 0.85), new THREE.MeshStandardMaterial({ color: '#2b2420', roughness: 0.95 }));
  hBack.position.set(-0.20, 0.575, 0);
  const hSlab = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.10, 1.72), graniteMat);
  hSlab.position.set(0.08, 0.05, 0);
  const hTop = new THREE.Mesh(new THREE.BoxGeometry(0.56, 2.05, 1.18), brickMat);
  hTop.position.set(-0.04, 2.22, 0);
  hearth.add(hMantel, hLeft, hRight, hBack, hSlab, hTop);

  // Stacked firewood logs & animated flickering flame cones inside fireplace
  for (const [ly, lz, rz] of [[0.18, -0.14, 0.15], [0.18, 0.12, -0.12], [0.28, 0.0, 0.05]]) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.065, 0.56, 7), darkTimberMat);
    log.rotation.x = Math.PI * 0.5;
    log.rotation.z = rz;
    log.position.set(0.02, ly, lz);
    hearth.add(log);
  }
  const flameOuterMat = new THREE.MeshBasicMaterial({ color: '#ff6d24', transparent: true, opacity: 0.88 });
  const flameInnerMat = new THREE.MeshBasicMaterial({ color: '#ffe074', transparent: true, opacity: 0.94 });
  const flameOuter = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.44, 7), flameOuterMat);
  flameOuter.position.set(0.04, 0.42, 0);
  flameOuter.userData.noMerge = true;
  const flameInner = new THREE.Mesh(new THREE.ConeGeometry(0.10, 0.28, 6), flameInnerMat);
  flameInner.position.set(0.06, 0.36, 0.02);
  flameInner.userData.noMerge = true;
  hearth.add(flameOuter, flameInner);
  house.add(hearth);

  // Plush 3-Seat Linen Sofa facing the Fireplace & Left Wall (x = -1.65, z = 1.45)
  const sofa = new THREE.Group();
  sofa.position.set(-1.65, fy, 1.45);
  sofa.rotation.y = -Math.PI * 0.5;
  const sBase = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.26, 0.92), cedarMat);
  sBase.position.y = 0.22;
  const sBack = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.72, 0.22), sofaLinenMat);
  sBack.position.set(0, 0.64, -0.36);
  sBack.castShadow = true;
  sofa.add(sBase, sBack);
  for (const sx of [-1.02, 1.02]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.56, 0.92), sofaLinenMat);
    arm.position.set(sx, 0.48, 0);
    arm.castShadow = true;
    sofa.add(arm);
  }
  for (const cx of [-0.62, 0, 0.62]) {
    const cush = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.16, 0.72), sofaLinenMat);
    cush.position.set(cx, 0.42, 0.06);
    sofa.add(cush);
  }
  // Colorful throw pillows on sofa
  const pil1 = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.34, 0.14), coralPillowMat);
  pil1.position.set(-0.74, 0.66, -0.18);
  pil1.rotation.set(-0.22, 0.25, 0.12);
  const pil2 = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.14), sageFabricMat);
  pil2.position.set(0.72, 0.66, -0.18);
  pil2.rotation.set(-0.20, -0.28, -0.10);
  const pil3 = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.30, 0.13), mustardMat);
  pil3.position.set(0.05, 0.64, -0.20);
  pil3.rotation.set(-0.24, 0.08, 0);
  sofa.add(pil1, pil2, pil3);
  house.add(sofa);

  // Solid Oak Coffee Table + Ceramic Tea Set & Open Book
  const cTable = new THREE.Group();
  cTable.position.set(-2.85, fy, 1.45);
  const ctTop = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.065, 1.24), cedarMat);
  ctTop.position.y = 0.44;
  ctTop.castShadow = true;
  cTable.add(ctTop);
  for (const [lx, lz] of [[-0.30, -0.52], [0.30, -0.52], [-0.30, 0.52], [0.30, 0.52]]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.022, 0.44, 7), darkTimberMat);
    leg.position.set(lx, 0.22, lz);
    cTable.add(leg);
  }
  // Ceramic teapot & 2 teacups on coffee table
  const teapot = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), new THREE.MeshStandardMaterial({ color: '#4c726c', roughness: 0.25 }));
  teapot.scale.set(1, 0.82, 1);
  teapot.position.set(0.02, 0.54, -0.14);
  const cupMat = new THREE.MeshStandardMaterial({ color: '#f8f2e6', roughness: 0.3 });
  const cup1 = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.034, 0.072, 10), cupMat);
  cup1.position.set(-0.14, 0.51, 0.14);
  const cup2 = cup1.clone();
  cup2.position.set(0.14, 0.51, 0.18);
  const book = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.032, 0.30), coralPillowMat);
  book.position.set(-0.04, 0.49, 0.42);
  book.rotation.y = 0.22;
  cTable.add(teapot, cup1, cup2, book);
  house.add(cTable);

  // TV Console Cabinet + Sleek Flat-Screen TV on Front-Left Wall Corner (x = -3.75, z = 3.15)
  const tvStand = new THREE.Group();
  tvStand.position.set(-3.35, fy, 3.18);
  const tvCab = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.52, 0.44), darkTimberMat);
  tvCab.position.y = 0.26;
  tvCab.castShadow = true;
  const tvFrame = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.68, 0.055), new THREE.MeshStandardMaterial({ color: '#1b1d20', roughness: 0.35 }));
  tvFrame.position.set(0, 0.94, 0);
  const tvScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(1.10, 0.60),
    new THREE.MeshBasicMaterial({ map: createWallPaintingTexture(true) })
  );
  tvScreen.position.set(0, 0.94, -0.032);
  tvScreen.rotation.y = Math.PI;
  const tvNeck = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.12), chromeMat);
  tvNeck.position.set(0, 0.58, 0);
  tvStand.add(tvCab, tvFrame, tvScreen, tvNeck);
  house.add(tvStand);

  // Warm Standing Linen Floor Lamp beside Sofa (x = -1.65, z = 2.85)
  const floorLamp = new THREE.Group();
  floorLamp.position.set(-1.62, fy, 2.82);
  const flBase = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.20, 0.04, 14), brassMat);
  flBase.position.y = 0.02;
  const flPole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 1.62, 8), brassMat);
  flPole.position.y = 0.82;
  const flShade = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.26, 0.36, 16, 1, true), lampShadeMat);
  flShade.position.y = 1.66;
  floorLamp.add(flBase, flPole, flShade);
  house.add(floorLamp);

  // Potted Indoor Ficus Plant in Ceramic Planter (x = -4.05, z = 0.05)
  const addPottedPlant = (px, pz, scale = 1.0) => {
    const pg = new THREE.Group();
    pg.position.set(px, fy, pz);
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.14, 0.34, 12), creamApplianceMat);
    pot.position.y = 0.17;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.032, 0.68, 6), darkTimberMat);
    stem.position.y = 0.58;
    pg.add(pot, stem);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(0.20, 1), foliageGreenMat);
      crown.position.set(Math.cos(a) * 0.14, 0.88 + (i % 2) * 0.16, Math.sin(a) * 0.14);
      crown.scale.set(1.1, 0.82, 1.1);
      pg.add(crown);
    }
    pg.scale.setScalar(scale);
    house.add(pg);
  };
  addPottedPlant(-4.10, -0.15, 1.08);
  addPottedPlant(4.15, 3.05, 0.92);

  // --- ZONE B: FULLY EQUIPPED KITCHEN & DINING (厨餐区: x ∈ [-4.4, +0.5], z ∈ [-3.5, -0.7]) ---
  // Back-wall kitchen base cabinet + marble countertop (x: -3.55 -> +0.25, z: -3.22)
  const kBase = new THREE.Mesh(new THREE.BoxGeometry(3.85, 0.86, 0.72), cedarMat);
  kBase.position.set(-1.65, fy + 0.43, -3.22);
  kBase.castShadow = true;
  const kCounter = new THREE.Mesh(new THREE.BoxGeometry(3.92, 0.07, 0.78), marbleMat);
  kCounter.position.set(-1.65, fy + 0.89, -3.20);
  house.add(kBase, kCounter);

  // Left-wing L-counter extension (x: -4.18, z: -2.45)
  const kWing = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.86, 1.65), cedarMat);
  kWing.position.set(-4.18, fy + 0.43, -2.55);
  const kWingTop = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.07, 1.70), marbleMat);
  kWingTop.position.set(-4.18, fy + 0.89, -2.55);
  house.add(kWing, kWingTop);

  // Stainless Steel Sink Basin & Curved Chrome Faucet beneath the orchard view window!
  const sinkBasin = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.04, 0.46), chromeMat);
  sinkBasin.position.set(-1.25, fy + 0.92, -3.18);
  const faucetCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.25, fy + 0.92, -3.44),
    new THREE.Vector3(-1.25, fy + 1.24, -3.44),
    new THREE.Vector3(-1.25, fy + 1.26, -3.26),
    new THREE.Vector3(-1.25, fy + 1.18, -3.22),
  ]);
  const faucet = new THREE.Mesh(new THREE.TubeGeometry(faucetCurve, 12, 0.018, 6, false), chromeMat);
  house.add(sinkBasin, faucet);

  // Dual-Burner Cooktop Stove + Copper Kettle & Simmering Stew Pot
  const stovePlate = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.03, 0.56), new THREE.MeshStandardMaterial({ color: '#26282b', roughness: 0.3 }));
  stovePlate.position.set(-2.75, fy + 0.94, -3.18);
  const copperMat = new THREE.MeshStandardMaterial({ color: '#c47244', roughness: 0.25, metalness: 0.78 });
  const kettle = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), copperMat);
  kettle.scale.set(1, 0.82, 1);
  kettle.position.set(-2.92, fy + 1.04, -3.16);
  const stewPot = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.12, 0.16, 14), new THREE.MeshStandardMaterial({ color: '#c94c38', roughness: 0.32 }));
  stewPot.position.set(-2.55, fy + 1.04, -3.22);
  house.add(stovePlate, kettle, stewPot);

  // Upper Kitchen Wall Cabinet on far-left back wall
  const upperCab = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.72, 0.42), cedarMat);
  upperCab.position.set(-3.55, fy + 2.15, -3.36);
  house.add(upperCab);

  // Retro Cream Refrigerator (复古冰箱) with Chrome Handles (x = -4.12, z = -1.25)
  const fridge = new THREE.Group();
  fridge.position.set(-4.12, fy, -1.28);
  const frBody = new THREE.Mesh(new THREE.BoxGeometry(0.76, 1.88, 0.76), creamApplianceMat);
  frBody.position.y = 0.94;
  frBody.castShadow = true;
  const frSeam = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.025, 0.78), chromeMat);
  frSeam.position.y = 1.32;
  const frHandle1 = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.28, 0.04), chromeMat);
  frHandle1.position.set(0.40, 1.54, 0.22);
  const frHandle2 = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.36, 0.04), chromeMat);
  frHandle2.position.set(0.40, 1.04, 0.22);
  fridge.add(frBody, frSeam, frHandle1, frHandle2);
  house.add(fridge);

  // Solid Oak Dining Table + 4 Cushioned Chairs + Orchard Fruit Bowl + Hanging Woven Pendant Lamp
  const dTable = new THREE.Group();
  dTable.position.set(-1.35, fy, -1.45);
  const dtTop = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.08, 1.02), cedarMat);
  dtTop.position.y = 0.76;
  dtTop.castShadow = true;
  dTable.add(dtTop);
  for (const [lx, lz] of [[-0.76, -0.42], [0.76, -0.42], [-0.76, 0.42], [0.76, 0.42]]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.76, 0.075), darkTimberMat);
    leg.position.set(lx, 0.38, lz);
    dTable.add(leg);
  }
  // Wooden fruit bowl filled with orchard red apples & golden mandarins!
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.12, 0.10, 14), darkTimberMat);
  bowl.position.set(0, 0.85, 0);
  dTable.add(bowl);
  const appleMat = new THREE.MeshPhysicalMaterial({ color: '#d63228', roughness: 0.22, clearcoat: 0.65 });
  const orangeMat = new THREE.MeshPhysicalMaterial({ color: '#f08a22', roughness: 0.35, clearcoat: 0.35 });
  for (const [fx, fyOff, fz, isApp] of [[-0.06, 0.92, 0.04, true], [0.06, 0.92, -0.04, false], [0.01, 0.95, 0.02, true], [-0.05, 0.91, -0.06, false]]) {
    const fr = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), isApp ? appleMat : orangeMat);
    fr.position.set(fx, fyOff, fz);
    dTable.add(fr);
  }
  // Four dining chairs tucked neatly around the oak table
  for (const [cx, cz, rot] of [[-0.46, 0.64, Math.PI], [0.46, 0.64, Math.PI], [-0.46, -0.64, 0], [0.46, -0.64, 0]]) {
    const ch = new THREE.Group();
    ch.position.set(cx, 0, cz);
    ch.rotation.y = rot;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.05, 0.44), sageFabricMat);
    seat.position.y = 0.46;
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.05), cedarMat);
    back.position.set(0, 0.72, -0.20);
    ch.add(seat, back);
    for (const [lx, lz] of [[-0.19, -0.18], [0.19, -0.18], [-0.19, 0.18], [0.19, 0.18]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.46, 0.045), darkTimberMat);
      leg.position.set(lx, 0.23, lz);
      ch.add(leg);
    }
    dTable.add(ch);
  }
  house.add(dTable);

  // Hanging Woven Bamboo Pendant Lamp over Dining Table
  const pendCord = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 1.35, 6), darkTimberMat);
  pendCord.position.set(-1.35, fy + 2.85, -1.45);
  const pendShade = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), lampShadeMat);
  pendShade.position.set(-1.35, fy + 2.18, -1.45);
  house.add(pendCord, pendShade);

  // --- ZONE C: COZY BEDROOM (卧室: x ∈ [+1.1, +4.4], z ∈ [-3.5, +0.2]) ---
  // Slatted Cedar Room-Divider Screen separating Kitchen & Bedroom softly
  const divider = new THREE.Group();
  divider.position.set(0.85, fy, -1.95);
  for (let s = 0; s < 10; s++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.55, 0.07), cedarMat);
    slat.position.set(0, 1.275, -1.35 + s * 0.28);
    slat.castShadow = true;
    divider.add(slat);
  }
  const divTop = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, 2.75), darkTimberMat);
  divTop.position.set(0, 2.56, -0.08);
  divider.add(divTop);
  house.add(divider);

  // Wooden Double Bed with Plush Quilted Sage Blanket & Twin Pillows (headboard against back wall!)
  const bed = new THREE.Group();
  bed.position.set(2.65, fy, -2.35);
  const bedFrame = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.28, 2.18), cedarMat);
  bedFrame.position.y = 0.22;
  bedFrame.castShadow = true;
  const headboard = new THREE.Mesh(new THREE.BoxGeometry(2.12, 1.12, 0.12), darkTimberMat);
  headboard.position.set(0, 0.62, -1.06);
  const mattress = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.24, 2.04), new THREE.MeshStandardMaterial({ color: '#faf6ee', roughness: 0.9 }));
  mattress.position.set(0, 0.44, 0.02);
  const duvet = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.20, 1.48), sageFabricMat);
  duvet.position.set(0, 0.50, 0.30);
  const duvetFold = new THREE.Mesh(new THREE.BoxGeometry(1.99, 0.09, 0.26), new THREE.MeshStandardMaterial({ color: '#f3ebd8', roughness: 0.9 }));
  duvetFold.position.set(0, 0.58, -0.38);
  bed.add(bedFrame, headboard, mattress, duvet, duvetFold);
  for (const px of [-0.48, 0.48]) {
    const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.18, 0.42), new THREE.MeshStandardMaterial({ color: '#fdfaf4', roughness: 0.88 }));
    pillow.position.set(px, 0.64, -0.74);
    pillow.rotation.x = 0.16;
    bed.add(pillow);
  }
  house.add(bed);

  // Bedside Nightstand + Glowing Warm Table Lamp (x = +1.30, z = -3.10)
  const nightStand = new THREE.Group();
  nightStand.position.set(1.30, fy, -3.12);
  const nsBody = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.56, 0.46), cedarMat);
  nsBody.position.y = 0.28;
  const nsLampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.22, 10), creamApplianceMat);
  nsLampBase.position.y = 0.67;
  const nsShade = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 0.20, 12), lampShadeMat);
  nsShade.position.y = 0.84;
  nightStand.add(nsBody, nsLampBase, nsShade);
  house.add(nightStand);

  // Tall 2-Door Wooden Wardrobe / Closet against Right Wall (x = +4.22, z = -2.25)
  const wardrobe = new THREE.Group();
  wardrobe.position.set(4.22, fy, -2.25);
  const wCab = new THREE.Mesh(new THREE.BoxGeometry(0.68, 2.25, 1.48), darkTimberMat);
  wCab.position.y = 1.125;
  wCab.castShadow = true;
  const wSeam = new THREE.Mesh(new THREE.BoxGeometry(0.70, 2.15, 0.02), new THREE.MeshStandardMaterial({ color: '#241810', roughness: 0.9 }));
  wSeam.position.y = 1.125;
  for (const hz of [-0.09, 0.09]) {
    const pull = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.18, 6), brassMat);
    pull.position.set(-0.36, 1.18, hz);
    wardrobe.add(pull);
  }
  wardrobe.add(wCab, wSeam);
  house.add(wardrobe);

  // --- ZONE D: SUNLIT STUDY NOOK & ENTRYWAY (书房角与玄关: x ∈ [+1.2, +4.4], z ∈ [+0.5, +3.4]) ---
  // Oak Study Desk + Chair + Open Laptop + Brass Desk Lamp facing Front-Right Window!
  const studyDesk = new THREE.Group();
  studyDesk.position.set(2.45, fy, 2.98);
  const sdTop = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.07, 0.76), cedarMat);
  sdTop.position.y = 0.76;
  sdTop.castShadow = true;
  studyDesk.add(sdTop);
  for (const [lx, lz] of [[-0.74, -0.32], [0.74, -0.32], [-0.74, 0.32], [0.74, 0.32]]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.76, 0.065), darkTimberMat);
    leg.position.set(lx, 0.38, lz);
    studyDesk.add(leg);
  }
  // Open Laptop Computer on desk
  const lapBase = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.02, 0.26), chromeMat);
  lapBase.position.set(-0.08, 0.805, 0.04);
  const lapLid = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.25, 0.018), chromeMat);
  lapLid.position.set(-0.08, 0.92, 0.18);
  lapLid.rotation.x = -0.22;
  const lapScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.21), new THREE.MeshBasicMaterial({ color: '#d6ebf2' }));
  lapScreen.position.set(-0.08, 0.92, 0.168);
  lapScreen.rotation.y = Math.PI;
  lapScreen.rotation.x = 0.22;
  // Brass desk lamp & mug
  const dlBase = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.03, 10), brassMat);
  dlBase.position.set(0.55, 0.81, 0.10);
  const dlStem = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.42, 6), brassMat);
  dlStem.position.set(0.55, 1.02, 0.10);
  const dlCone = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.14, 10), lampShadeMat);
  dlCone.position.set(0.49, 1.18, 0.06);
  dlCone.rotation.z = 0.45;
  studyDesk.add(lapBase, lapLid, lapScreen, dlBase, dlStem, dlCone);

  // Study Chair
  const stChair = new THREE.Group();
  stChair.position.set(2.42, fy, 2.24);
  const scSeat = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.06, 0.48), coralPillowMat);
  scSeat.position.y = 0.46;
  const scBack = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.48, 0.06), cedarMat);
  scBack.position.set(0, 0.72, -0.21);
  stChair.add(scSeat, scBack);
  for (const [lx, lz] of [[-0.20, -0.19], [0.20, -0.19], [-0.20, 0.19], [0.20, 0.19]]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.46, 0.045), darkTimberMat);
    leg.position.set(lx, 0.23, lz);
    stChair.add(leg);
  }
  house.add(studyDesk, stChair);

  // Tall Floor-to-Ceiling Wooden Bookshelf packed with colorful books (x = +4.28, z = 1.95)
  const bookcase = new THREE.Group();
  bookcase.position.set(4.30, fy, 1.98);
  const bcFrame = new THREE.Mesh(new THREE.BoxGeometry(0.42, 2.24, 1.28), darkTimberMat);
  bcFrame.position.y = 1.12;
  bcFrame.castShadow = true;
  bookcase.add(bcFrame);
  const bookPalette = ['#c85442', '#4a7c78', '#d9a441', '#5a6e8c', '#8c5c46', '#728e54', '#e3d5bc'];
  const bookMats = bookPalette.map((hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.75 }));
  for (let row = 0; row < 5; row++) {
    const shelfY = 0.24 + row * 0.42;
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.04, 1.22), cedarMat);
    shelf.position.y = shelfY;
    bookcase.add(shelf);
    for (let b = 0; b < 7; b++) {
      const bh = 0.22 + rng() * 0.12;
      const bw = 0.08 + rng() * 0.06;
      const bk = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, bh, bw),
        bookMats[(row * 7 + b) % bookMats.length]
      );
      bk.position.set(-0.12, shelfY + 0.02 + bh * 0.5, -0.48 + b * 0.155);
      bookcase.add(bk);
    }
  }
  house.add(bookcase);

  // Entryway Wooden Coat Rack with Straw Hat & Framed Wall Art beside Door
  const coatRack = new THREE.Group();
  coatRack.position.set(0.75, fy, 3.15);
  const crPole = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.042, 1.72, 8), darkTimberMat);
  crPole.position.y = 0.86;
  const crBase = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.05, 10), darkTimberMat);
  crBase.position.y = 0.025;
  const sunHat = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.12, 12), mustardMat);
  sunHat.position.set(0.10, 1.68, 0.05);
  sunHat.rotation.z = -0.45;
  coatRack.add(crPole, crBase, sunHat);
  house.add(coatRack);

  // Framed Sakura Landscape Painting on Bedroom Divider / Front Pier
  const artFrame = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.68, 0.96), darkTimberMat);
  artFrame.position.set(4.56, fy + 1.85, -0.95);
  const artCanvas = new THREE.Mesh(
    new THREE.PlaneGeometry(0.86, 0.58),
    new THREE.MeshStandardMaterial({ map: createWallPaintingTexture(false), roughness: 0.7 })
  );
  artCanvas.position.set(4.52, fy + 1.85, -0.95);
  artCanvas.rotation.y = -Math.PI * 0.5;
  house.add(artFrame, artCanvas);

  // Move all furnished interior objects into a dedicated cullable + batched group (zero draw calls when viewing far away!)
  const interiorGroup = new THREE.Group();
  interiorGroup.name = 'HouseInteriorFurnishings';
  interiorGroup.userData.noMerge = true;
  const interiorItems = house.children.slice(shellChildCount);
  for (const item of interiorItems) {
    interiorGroup.add(item);
  }
  house.add(interiorGroup);

  // =========================================================================
  // 5. WARM INTERIOR LIGHTING & FRONT PORCH HANGING LANTERN
  //    (Unified into 1 central cozy PointLight + warm emissive shades/halos to keep global shader cost fast!)
  // =========================================================================
  const houseLight = new THREE.PointLight('#ffd08a', 2.45, 16.0, 1.25);
  houseLight.position.set(0.0, fy + 2.45, 0.25);
  house.add(houseLight);

  // Warm Hanging Front Porch Lantern
  const porchLantern = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.28, 0.22), lampShadeMat);
  porchLantern.position.set(-0.35, floorY + 2.85, D * 0.5 + 0.78);
  const porchHalo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: haloTex,
      color: '#ffc670',
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  porchHalo.position.set(-0.35, floorY + 2.82, D * 0.5 + 0.78);
  porchHalo.scale.set(1.75, 1.75, 1);
  house.add(porchLantern, porchHalo);

  // Batch static meshes (interior disables sun-shadow casting; exterior keeps full roof/wall shadows!)
  batchStaticMeshes(interiorGroup, { disableShadow: true });
  batchStaticMeshes(house);

  // Curved Stepping-Stone Path linking Playground to Front Porch Steps!
  const stepPathMat = new THREE.MeshStandardMaterial({ color: '#b4b7ab', roughness: 0.88 });
  if (envUniforms) {
    applySnowCapShader(stepPathMat, envUniforms, { minY: 0.3, threshold: 0.58, strength: 0.85, keySuffix: 'whSteps' });
  }
  const pathGeo = new THREE.CylinderGeometry(0.38, 0.42, 0.10, 9);
  const porchEntryW = toWorld(-0.35, 0, D * 0.5 + porchD + 1.15);
  const pgExitW = new THREE.Vector3(LANDMARKS.playground.x - 1.2, 0, LANDMARKS.playground.z - 5.9);
  for (let i = 0; i < 8; i++) {
    const t = i / 7;
    const wx = THREE.MathUtils.lerp(porchEntryW.x, pgExitW.x, t) + Math.sin(t * Math.PI) * 1.15;
    const wz = THREE.MathUtils.lerp(porchEntryW.z, pgExitW.z, t);
    const wy = getTerrainHeight(wx, wz);
    const st = new THREE.Mesh(pathGeo, stepPathMat);
    st.position.set(wx, wy + 0.03, wz);
    st.scale.set(1.15, 1, 0.85);
    st.rotation.y = rng() * Math.PI;
    st.receiveShadow = true;
    root.add(st);
  }

  // =========================================================================
  // 6. CURATED WORLD-SPACE INDOOR & EXTERIOR ROOM VIEWS + DOOR INTERACTION
  // =========================================================================
  const doorWorldPos = toWorld(-0.35, floorY + 1.15, fZ);
  let doorOpen = false;
  let doorAngle = 0;

  const roomViews = {
    exterior: {
      label: '小屋外观',
      pos: new THREE.Vector3(-20.8, 5.45, -2.4),
      target: new THREE.Vector3(-26.6, 3.85, -11.4),
    },
    living: {
      label: '客厅',
      pos: toWorld(-2.15, floorY + 1.68, -0.45),
      target: toWorld(-2.75, floorY + 0.88, 2.25),
    },
    kitchen: {
      label: '厨餐',
      pos: toWorld(0.25, floorY + 1.78, 0.85),
      target: toWorld(-2.45, floorY + 1.05, -2.55),
    },
    bedroom: {
      label: '卧室',
      pos: toWorld(1.45, floorY + 1.75, 0.55),
      target: toWorld(2.85, floorY + 0.92, -2.35),
    },
    study: {
      label: '书房',
      pos: toWorld(0.45, floorY + 1.72, 0.55),
      target: toWorld(3.05, floorY + 1.10, 2.55),
    },
  };

  function isPointInside(worldPos) {
    const dx = worldPos.x - wh.x;
    const dz = worldPos.z - wh.z;
    const lx = dx * Math.cos(-wh.rotY) - dz * Math.sin(-wh.rotY);
    const lz = dx * Math.sin(-wh.rotY) + dz * Math.cos(-wh.rotY);
    return Math.abs(lx) < W * 0.5 + 0.25 && Math.abs(lz) < D * 0.5 + 0.25 && worldPos.y > wh.padY && worldPos.y < wh.padY + 5.8;
  }

  function checkDoorHit(raycaster) {
    const hits = raycaster.intersectObject(doorPivot, true);
    return hits.length > 0;
  }

  function setDoorOpen(open) {
    doorOpen = Boolean(open);
  }

  const houseWorldCenter = new THREE.Vector3(wh.x, wh.padY + 2.0, wh.z);

  function update(dt, elapsed, cameraPos, lanternIntensity = 0.0, lanternGlow = 0.12) {
    // Auto-open front door smoothly whenever camera approaches closely or enters the house!
    const distToDoor = cameraPos ? cameraPos.distanceTo(doorWorldPos) : 99;
    const distToHouse = cameraPos ? cameraPos.distanceTo(houseWorldCenter) : 99;
    const inside = cameraPos ? isPointInside(cameraPos) : false;

    // Cull indoor furnishings cleanly when camera is far away (>34m, e.g. at creek bridge, tea pavilion, veg garden!)
    interiorGroup.visible = inside || distToHouse < 34.0;

    const shouldOpen = doorOpen || inside || distToDoor < 5.2;
    const targetAng = shouldOpen ? Math.PI * 0.58 : 0.0;
    doorAngle = THREE.MathUtils.lerp(doorAngle, targetAng, 1 - Math.exp(-dt * 6.5));
    doorPivot.rotation.y = doorAngle;

    // Gentle living fireplace flame flicker & warm interior lighting glow!
    const flicker = 1.0 + Math.sin(elapsed * 9.5) * 0.06 + Math.cos(elapsed * 15.2) * 0.04;
    if (interiorGroup.visible) {
      flameOuter.scale.set(1.0 + Math.sin(elapsed * 11) * 0.08, 0.92 + Math.sin(elapsed * 14) * 0.16, 1.0);
      flameInner.scale.set(1.0, 0.88 + Math.cos(elapsed * 17) * 0.18, 1.0);
    }

    const nightBoost = 1.0 + (lanternIntensity / 4.2) * 1.15;
    houseLight.intensity = 2.45 * nightBoost * flicker;
    lampShadeMat.emissiveIntensity = 0.48 + lanternGlow * 0.55;

    porchHalo.material.opacity = lanternIntensity > 0.05 ? Math.min(0.55, (lanternIntensity / 4.2) * 0.48) : 0;
  }

  return {
    group: root,
    interiorGroup,
    roomViews,
    doorWorldPos,
    isPointInside,
    checkDoorHit,
    setDoorOpen,
    update,
  };
}
