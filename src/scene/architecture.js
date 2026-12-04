import * as THREE from 'three';
import { LANDMARKS, createRng, getTerrainHeight } from './layout.js';
import {
  createGraniteTextures,
  createRoofTileTextures,
  createShojiTexture,
  createSoftMistTexture,
  createWoodTextures,
} from '../textures/materialTextures.js';
import { applySnowCapShader } from './weather.js';

// Shared curve for the arched red bridge (溪桥)
export function getBridgeDeckY(x) {
  const halfSpan = 3.35;
  const u = Math.max(-1, Math.min(1, x / halfSpan));
  return 0.72 + (1 - u * u) * 0.88;
}

// Sculpt an authentic Japanese brass giboshi (拟宝珠) onion finial via LatheGeometry
function createGiboshiGeometry() {
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.072, 0.0),
    new THREE.Vector2(0.076, 0.024),
    new THREE.Vector2(0.056, 0.042),
    new THREE.Vector2(0.078, 0.088),
    new THREE.Vector2(0.074, 0.132),
    new THREE.Vector2(0.044, 0.172),
    new THREE.Vector2(0.016, 0.205),
    new THREE.Vector2(0.0, 0.222),
  ];
  return new THREE.LatheGeometry(pts, 16);
}

// Build a graceful sweeping curved Japanese gable roof with actual 3D ridge tiles, eave end-caps & exposed rafters
function buildCurvedGableRoof(opts) {
  const {
    length,      // span along X (ridge direction)
    halfDepth,   // horizontal run from ridge to eave on each side (Z)
    rise,        // vertical height from eave to ridge
    curveSag,    // Japanese concave eave sweep (反り)
    roofMat,
    tileDarkMat,
    woodMat,
    tileCols = 24,
  } = opts;

  const group = new THREE.Group();
  const segX = 12;
  const segZ = 12;

  const roofSlopeY = (t) => {
    // t = 0 at ridge, t = 1 at eave
    return rise * (1 - t) - Math.sin(t * Math.PI) * curveSag;
  };

  // Two symmetrical roof planes (front +Z and back -Z)
  for (const side of [-1, 1]) {
    const geo = new THREE.BufferGeometry();
    const verts = [];
    const uvs = [];
    const indices = [];

    for (let iz = 0; iz <= segZ; iz++) {
      const t = iz / segZ;
      const z = side * t * halfDepth;
      const y = roofSlopeY(t);
      for (let ix = 0; ix <= segX; ix++) {
        const u = ix / segX;
        const x = (u - 0.5) * length;
        verts.push(x, y, z);
        uvs.push(u * (length * 0.45), t * (halfDepth * 0.55));
      }
    }
    for (let iz = 0; iz < segZ; iz++) {
      for (let ix = 0; ix < segX; ix++) {
        const a = iz * (segX + 1) + ix;
        const b = a + 1;
        const c = a + (segX + 1);
        const d = c + 1;
        if (side > 0) indices.push(a, c, b, b, c, d);
        else indices.push(a, b, c, b, d, c);
      }
    }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const slopeMesh = new THREE.Mesh(geo, roofMat);
    slopeMesh.castShadow = true;
    slopeMesh.receiveShadow = true;
    group.add(slopeMesh);

    // Underside timber roof boarding (offset slightly downward so zero z-fighting)
    const underMesh = new THREE.Mesh(geo, woodMat);
    underMesh.position.y = -0.055;
    underMesh.material = woodMat.clone();
    underMesh.material.side = THREE.DoubleSide;
    group.add(underMesh);

    // Actual 3D cylindrical kawara ridge ribs (丸瓦) sweeping down the curve
    const ribPts = [];
    for (let s = 0; s <= 10; s++) {
      const t = s / 10;
      ribPts.push(new THREE.Vector3(0, roofSlopeY(t) + 0.025, side * t * (halfDepth + 0.03)));
    }
    const ribCurve = new THREE.CatmullRomCurve3(ribPts);
    const ribGeo = new THREE.TubeGeometry(ribCurve, 12, 0.034, 7, false);
    const ribInst = new THREE.InstancedMesh(ribGeo, tileDarkMat, tileCols);
    const capGeo = new THREE.CylinderGeometry(0.044, 0.044, 0.05, 10);
    capGeo.rotateX(Math.PI / 2);
    const capInst = new THREE.InstancedMesh(capGeo, tileDarkMat, tileCols);

    const dummy = new THREE.Object3D();
    for (let c = 0; c < tileCols; c++) {
      const frac = c / (tileCols - 1);
      const rx = (frac - 0.5) * (length - 0.14);
      dummy.position.set(rx, 0, 0);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      ribInst.setMatrixAt(c, dummy.matrix);

      // Circular nokimarugawara (軒丸瓦) eave end tile
      dummy.position.set(rx, roofSlopeY(1.0) + 0.015, side * (halfDepth + 0.035));
      dummy.rotation.set(side * 0.28, 0, 0);
      dummy.updateMatrix();
      capInst.setMatrixAt(c, dummy.matrix);
    }
    ribInst.instanceMatrix.needsUpdate = true;
    capInst.instanceMatrix.needsUpdate = true;
    ribInst.castShadow = true;
    ribInst.receiveShadow = true;
    group.add(ribInst, capInst);

    // Exposed wooden roof rafters (垂木) beneath the eaves
    const rafterCount = Math.max(8, Math.round(length * 2.6));
    const rafterLen = Math.hypot(halfDepth + 0.06, rise);
    const rafterGeo = new THREE.BoxGeometry(0.055, 0.068, rafterLen);
    const rafterInst = new THREE.InstancedMesh(rafterGeo, woodMat, rafterCount);
    const slopeAngle = Math.atan2(rise, halfDepth);
    for (let r = 0; r < rafterCount; r++) {
      const rx = ((r / (rafterCount - 1)) - 0.5) * (length - 0.22);
      // Tucked cleanly below the concave eave sweep so rafters never poke through outer roof tiles
      dummy.position.set(rx, rise * 0.5 - curveSag * 0.96 - 0.135, side * halfDepth * 0.5);
      dummy.rotation.set(side * slopeAngle, 0, 0);
      dummy.updateMatrix();
      rafterInst.setMatrixAt(r, dummy.matrix);
    }
    rafterInst.instanceMatrix.needsUpdate = true;
    group.add(rafterInst);

    // Sweeping wooden bargeboard (破风板) on both gable ends
    for (const endX of [-length * 0.5, length * 0.5]) {
      const bargePts = [];
      for (let s = 0; s <= 10; s++) {
        const t = s / 10;
        bargePts.push(new THREE.Vector3(endX, roofSlopeY(t) - 0.03, side * t * (halfDepth + 0.05)));
      }
      const bCurve = new THREE.CatmullRomCurve3(bargePts);
      const bGeo = new THREE.TubeGeometry(bCurve, 12, 0.052, 6, false);
      const barge = new THREE.Mesh(bGeo, woodMat);
      barge.castShadow = true;
      group.add(barge);
    }
  }

  // Heavy main horizontal ridge tile beam (大栋) & sculpted onigawara end caps (鬼瓦)
  const ridgeBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.088, 0.095, length + 0.16, 12),
    tileDarkMat
  );
  ridgeBeam.rotation.z = Math.PI / 2;
  ridgeBeam.position.y = rise + 0.06;
  ridgeBeam.castShadow = true;
  group.add(ridgeBeam);

  // Stacked ceramic ridge courses under the crown cylinder
  const ridgeBase = new THREE.Mesh(
    new THREE.BoxGeometry(length + 0.06, 0.10, 0.18),
    tileDarkMat
  );
  ridgeBase.position.y = rise + 0.01;
  group.add(ridgeBase);

  for (const endX of [-(length * 0.5 + 0.08), length * 0.5 + 0.08]) {
    const oni = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.24, 0.22), tileDarkMat);
    oni.position.set(endX, rise + 0.09, 0);
    oni.castShadow = true;
    group.add(oni);
  }

  return group;
}

// 1. Arched Vermilion Bridge (朱漆拱桥 · 溪桥)
function buildBridge(materials) {
  const group = new THREE.Group();
  group.name = 'VermilionBridge';

  const halfSpan = 3.35;
  const halfW = 1.06;

  // Chiseled granite bridge abutments embedded cleanly into both creek banks
  for (const side of [-1, 1]) {
    const abut = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.35, 2.55), materials.granite);
    abut.position.set(side * (halfSpan + 0.18), 0.15, 0);
    abut.castShadow = true;
    abut.receiveShadow = true;
    group.add(abut);

    // Stone threshold coping slab at bridge entry
    const step = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.16, 2.38), materials.granite);
    step.position.set(side * (halfSpan + 0.22), 0.72, 0);
    step.receiveShadow = true;
    group.add(step);
  }

  // Twin curved arched vermilion main girders (桥桁) supporting the deck
  for (const sz of [-halfW + 0.08, halfW - 0.08]) {
    const pts = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const x = (t * 2 - 1) * (halfSpan + 0.12);
      pts.push(new THREE.Vector3(x, getBridgeDeckY(x) - 0.10, sz));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const girderGeo = new THREE.TubeGeometry(curve, 32, 0.115, 8, false);
    const girder = new THREE.Mesh(girderGeo, materials.vermilion);
    girder.scale.set(1, 1.25, 0.72);
    girder.castShadow = true;
    girder.receiveShadow = true;
    group.add(girder);
  }

  // Two inner cedar support stringers under planks
  for (const sz of [-0.42, 0.42]) {
    const pts = [];
    for (let i = 0; i <= 20; i++) {
      const t = i / 20;
      const x = (t * 2 - 1) * halfSpan;
      pts.push(new THREE.Vector3(x, getBridgeDeckY(x) - 0.14, sz));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const stringer = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.075, 6, false), materials.darkWood);
    stringer.castShadow = true;
    group.add(stringer);
  }

  // 29 individually modeled cedar deck planks with subtle tone variation & shadow seams
  const plankCount = 29;
  const plankGeo = new THREE.BoxGeometry(0.205, 0.068, halfW * 2.02);
  const plankInst = new THREE.InstancedMesh(plankGeo, materials.warmDeck, plankCount);
  const dummy = new THREE.Object3D();
  const rng = createRng(401);
  const pCol = new THREE.Color();

  for (let i = 0; i < plankCount; i++) {
    const t = (i + 0.5) / plankCount;
    const x = (t * 2 - 1) * halfSpan;
    const y = getBridgeDeckY(x);
    const dy = (getBridgeDeckY(x + 0.05) - getBridgeDeckY(x - 0.05)) / 0.10;
    const pitch = Math.atan(dy);

    dummy.position.set(x, y + 0.01, 0);
    dummy.rotation.set(0, 0, pitch);
    dummy.updateMatrix();
    plankInst.setMatrixAt(i, dummy.matrix);

    const tone = 0.88 + rng() * 0.22;
    pCol.setRGB(tone, tone * (0.96 + rng() * 0.04), tone * (0.91 + rng() * 0.06));
    plankInst.setColorAt(i, pCol);
  }
  plankInst.instanceMatrix.needsUpdate = true;
  plankInst.instanceColor.needsUpdate = true;
  plankInst.castShadow = true;
  plankInst.receiveShadow = true;
  group.add(plankInst);

  // Vermilion railings: top handrail (架木), mid rail (平桁), posts (束柱), bronze collars & brass giboshi
  const giboshiGeo = createGiboshiGeometry();
  const postXs = [-3.22, -1.94, -0.65, 0.65, 1.94, 3.22];

  for (const sz of [-halfW + 0.06, halfW - 0.06]) {
    // Sweeping top rail & middle rail
    for (const [railH, radius] of [[0.92, 0.062], [0.50, 0.044]]) {
      const pts = [];
      for (let i = 0; i <= 26; i++) {
        const t = i / 26;
        const x = (t * 2 - 1) * (halfSpan + 0.08);
        pts.push(new THREE.Vector3(x, getBridgeDeckY(x) + railH, sz));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const railGeo = new THREE.TubeGeometry(curve, 32, radius, 10, false);
      const rail = new THREE.Mesh(railGeo, materials.vermilion);
      rail.castShadow = true;
      rail.receiveShadow = true;
      group.add(rail);
    }

    // Railing posts + bronze base sleeves + sculpted brass giboshi finials
    for (const px of postXs) {
      const baseY = getBridgeDeckY(px);
      const postH = 1.06;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.135, postH, 0.135), materials.vermilion);
      post.position.set(px, baseY + postH * 0.5 - 0.06, sz);
      post.castShadow = true;
      post.receiveShadow = true;
      group.add(post);

      // Dark bronze decorative collar cap beneath finial
      const collar = new THREE.Mesh(new THREE.BoxGeometry(0.158, 0.055, 0.158), materials.bronze);
      collar.position.set(px, baseY + postH - 0.06, sz);
      group.add(collar);

      // Sculpted onion-shaped brass giboshi finial (拟宝珠)
      const giboshi = new THREE.Mesh(giboshiGeo, materials.brass);
      giboshi.position.set(px, baseY + postH - 0.035, sz);
      giboshi.castShadow = true;
      group.add(giboshi);
    }
  }

  return group;
}

// 2. Main Shoji Cottage (溪居) with Irimoya Roof, Engawa Veranda, Glowing Shoji & Copper Rain Chain
function buildCottage(materials) {
  const cot = LANDMARKS.cottage;
  const group = new THREE.Group();
  group.name = 'CreekCottage';
  group.position.set(cot.x, cot.padY, cot.z);
  group.rotation.y = cot.rotY;

  const mainW = 6.6;
  const mainD = 4.2;
  const wallH = 2.65;
  const floorY = 0.56;

  // Chiseled granite foundation plinth (基坛)
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(mainW + 0.15, floorY + 0.55, mainD + 0.15), materials.granite);
  plinth.position.set(0, (floorY - 0.55) * 0.5, -0.18);
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  group.add(plinth);

  // Engawa (缘侧) front wooden veranda cantilevered out along +Z
  const verandaD = 1.05;
  const verandaDeck = new THREE.Mesh(new THREE.BoxGeometry(mainW + 0.4, 0.11, verandaD), materials.warmDeck);
  verandaDeck.position.set(0, floorY, mainD * 0.5 + verandaD * 0.5 - 0.18);
  verandaDeck.castShadow = true;
  verandaDeck.receiveShadow = true;
  group.add(verandaDeck);

  // Veranda timber support posts on granite footing stones
  for (const px of [-3.1, -1.05, 1.05, 3.1]) {
    const zPost = mainD * 0.5 + verandaD - 0.30;
    const footing = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 0.22, 8), materials.granite);
    footing.position.set(px, 0.02, zPost);
    group.add(footing);

    const underPost = new THREE.Mesh(new THREE.BoxGeometry(0.13, floorY, 0.13), materials.darkWood);
    underPost.position.set(px, floorY * 0.5, zPost);
    underPost.castShadow = true;
    group.add(underPost);

    // Tall outer eaves column on outer corners & mid-bays
    if (Math.abs(px) > 2.5 || Math.abs(px) < 1.2) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.14, wallH + 0.08, 0.14), materials.darkWood);
      col.position.set(px, floorY + wallH * 0.5, zPost);
      col.castShadow = true;
      group.add(col);
    }
  }

  // Front eave lintel beam across veranda columns
  const eaveBeam = new THREE.Mesh(new THREE.BoxGeometry(mainW + 0.55, 0.15, 0.15), materials.darkWood);
  eaveBeam.position.set(0, floorY + wallH, mainD * 0.5 + verandaD - 0.30);
  eaveBeam.castShadow = true;
  group.add(eaveBeam);

  // Carved two-step granite entry stairs (沓脱石) in front of the center-left doorway
  const step1 = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.24, 0.55), materials.granite);
  step1.position.set(-0.35, 0.32, mainD * 0.5 + verandaD + 0.05);
  step1.castShadow = true;
  step1.receiveShadow = true;
  const step2 = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.22, 0.62), materials.granite);
  step2.position.set(-0.35, 0.08, mainD * 0.5 + verandaD + 0.45);
  step2.castShadow = true;
  step2.receiveShadow = true;
  group.add(step1, step2);

  // Main house shell: charred cedar lower wainscoting + crisp shikkui white plaster upper walls
  const coreWall = new THREE.Mesh(new THREE.BoxGeometry(mainW - 0.12, wallH, mainD - 0.12), materials.darkWood);
  coreWall.position.set(0, floorY + wallH * 0.5, -0.18);
  coreWall.castShadow = true;
  coreWall.receiveShadow = true;
  group.add(coreWall);

  // White plaster upper accent panels on side & back walls for authentic Japanese kominka contrast
  for (const sx of [-1, 1]) {
    const plasterSide = new THREE.Mesh(new THREE.BoxGeometry(0.06, wallH * 0.62, mainD - 0.42), materials.plaster);
    plasterSide.position.set(sx * (mainW * 0.5 - 0.04), floorY + wallH * 0.65, -0.18);
    plasterSide.receiveShadow = true;
    group.add(plasterSide);
  }
  const plasterBack = new THREE.Mesh(new THREE.BoxGeometry(mainW - 0.42, wallH * 0.62, 0.06), materials.plaster);
  plasterBack.position.set(0, floorY + wallH * 0.65, -mainD * 0.5 - 0.14);
  group.add(plasterBack);

  // Structural corner & bay timber framing posts around the house
  const frameXs = [-3.25, -1.1, 1.1, 3.25];
  for (const fx of frameXs) {
    for (const fz of [mainD * 0.5 - 0.22, -mainD * 0.5 - 0.14]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.15, wallH + 0.08, 0.15), materials.darkWood);
      post.position.set(fx, floorY + wallH * 0.5, fz);
      post.castShadow = true;
      group.add(post);
    }
  }

  // Translucent Shoji Sliding Doors & Windows (front bays + left creek-facing window + right window)
  const frontZ = mainD * 0.5 - 0.18;
  const frontShojiSpecs = [
    { x: -2.18, w: 1.92, h: 1.92, y: floorY + 1.12 }, // left window bay
    { x: 0.0, w: 1.96, h: 2.15, y: floorY + 1.10 },   // center sliding shoji entrance
    { x: 2.18, w: 1.92, h: 1.92, y: floorY + 1.12 },  // right window bay
  ];

  for (const sp of frontShojiSpecs) {
    // Recessed wooden frame surround
    const frame = new THREE.Mesh(new THREE.BoxGeometry(sp.w + 0.14, sp.h + 0.14, 0.12), materials.darkWood);
    frame.position.set(sp.x, sp.y, frontZ);
    group.add(frame);

    // Translucent luminous shoji screen
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(sp.w, sp.h), materials.shoji);
    pane.position.set(sp.x, sp.y, frontZ + 0.07);
    group.add(pane);

    // Dark recessed bronze pull handles (引手) on center sliding doors
    if (Math.abs(sp.x) < 0.5) {
      for (const hx of [-0.14, 0.14]) {
        const pull = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 0.02), materials.bronze);
        pull.position.set(sp.x + hx, floorY + 0.92, frontZ + 0.08);
        group.add(pull);
      }
    }
  }

  // Left & Right side Shoji windows (visible clearly in 溪居 & 月色 views!)
  for (const sx of [-1, 1]) {
    const winX = sx * (mainW * 0.5 - 0.02);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.38, 1.62), materials.darkWood);
    frame.position.set(winX, floorY + 1.48, -0.15);
    group.add(frame);

    const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.48, 1.24), materials.shojiSmall);
    pane.position.set(winX + sx * 0.075, floorY + 1.48, -0.15);
    pane.rotation.y = sx * Math.PI * 0.5;
    group.add(pane);
  }

  // Sculpted Irimoya (入母屋) Smoked-Slate Roof:
  // Upper gable roof + lower wrapping skirt eaves with real 3D molded ridge tiles & vertical wooden gable louvers
  const roofBaseY = floorY + wallH + 0.04;
  const roofGroup = new THREE.Group();
  roofGroup.position.set(0, roofBaseY, 0.25);

  const upperRoof = buildCurvedGableRoof({
    length: mainW + 1.65,
    halfDepth: mainD * 0.5 + 1.35,
    rise: 2.05,
    curveSag: 0.34,
    roofMat: materials.roofTile,
    tileDarkMat: materials.roofDark,
    woodMat: materials.darkWood,
    tileCols: 28,
  });
  roofGroup.add(upperRoof);

  // Vertical louvered timber gable triangles (破风木格栅) closing left & right gables cleanly
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-(mainD * 0.5 + 0.65), 0);
  gableShape.lineTo(0, 1.98);
  gableShape.lineTo(mainD * 0.5 + 0.65, 0);
  gableShape.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: 0.14, bevelEnabled: false });

  for (const sx of [-1, 1]) {
    const gableWall = new THREE.Mesh(gableGeo, materials.darkWood);
    gableWall.rotation.y = Math.PI * 0.5;
    gableWall.position.set(sx * (mainW * 0.5 + 0.05) - 0.07, 0.02, 0);
    gableWall.castShadow = true;
    roofGroup.add(gableWall);

    // Decorative vertical timber slats on gable face
    for (let s = -5; s <= 5; s++) {
      const gz = s * 0.38;
      const maxH = (1 - Math.abs(gz) / (mainD * 0.5 + 0.6)) * 1.85;
      if (maxH <= 0.18) continue;
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.05, maxH, 0.07), materials.cedar);
      slat.position.set(sx * (mainW * 0.5 + 0.14), maxH * 0.5 + 0.04, gz);
      roofGroup.add(slat);
    }
  }
  group.add(roofGroup);

  // Sculpted Oxidized-Copper Rain Chain (锁樋 / Kusari-doi) hanging from front-right eave corner
  const chainX = mainW * 0.5 + 0.42;
  const chainZ = mainD * 0.5 + verandaD + 0.32;
  const cupGeo = new THREE.CylinderGeometry(0.068, 0.032, 0.11, 10, 1, true);
  const cupCount = 15;
  for (let i = 0; i < cupCount; i++) {
    const cy = roofBaseY - 0.14 - i * 0.195;
    const cup = new THREE.Mesh(cupGeo, materials.copper);
    cup.position.set(chainX, cy, chainZ);
    cup.castShadow = true;
    group.add(cup);

    const link = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.006, 6, 10), materials.bronze);
    link.position.set(chainX, cy - 0.095, chainZ);
    link.rotation.y = (i % 2) * Math.PI * 0.5;
    group.add(link);
  }

  // Granite catch basin (水钵) beneath the rain chain filled with wet stones
  const basinOuter = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.28, 0.24, 14), materials.granite);
  basinOuter.position.set(chainX, 0.10, chainZ);
  basinOuter.receiveShadow = true;
  const basinWater = new THREE.Mesh(
    new THREE.CircleGeometry(0.26, 14),
    new THREE.MeshStandardMaterial({ color: '#2b3d3a', roughness: 0.12, metalness: 0.25 })
  );
  basinWater.rotation.x = -Math.PI * 0.5;
  basinWater.position.set(chainX, 0.225, chainZ);
  group.add(basinOuter, basinWater);

  // Warm interior PointLight + subtle additive warm glow aura along the shoji facade
  const interiorLight = new THREE.PointLight('#ffaa55', 0, 12.5, 1.65);
  interiorLight.position.set(0, floorY + 1.55, mainD * 0.5 + 0.65);
  group.add(interiorLight);

  const glowTex = createSoftMistTexture();
  const shojiHaloMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: '#ffb760',
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const shojiHalo = new THREE.Sprite(shojiHaloMat);
  shojiHalo.position.set(0, floorY + 1.45, mainD * 0.5 + 0.25);
  shojiHalo.scale.set(7.6, 3.4, 1);
  group.add(shojiHalo);

  return { group, interiorLight, shojiHalo };
}

// 3. Open Timber Tea Pavilion (茶亭) with Mortise-and-Tenon Joinery, Carved Bench & Tea Ceremony Props
function buildTeaPavilion(materials) {
  const pav = LANDMARKS.pavilion;
  const group = new THREE.Group();
  group.name = 'TeaPavilion';
  group.position.set(pav.x, pav.padY, pav.z);
  group.rotation.y = pav.rotY;

  const deckW = 3.55;
  const deckD = 2.95;
  const deckY = 0.26;
  const postH = 2.38;

  // Stone foundation curb
  const baseCurb = new THREE.Mesh(new THREE.BoxGeometry(deckW + 0.18, 0.34, deckD + 0.18), materials.granite);
  baseCurb.position.y = 0.02;
  baseCurb.receiveShadow = true;
  group.add(baseCurb);

  // Beveled cedar plank platform deck
  const deckPlanks = 14;
  const pDepth = deckD / deckPlanks;
  for (let i = 0; i < deckPlanks; i++) {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(deckW, 0.085, pDepth - 0.014), materials.warmDeck);
    plank.position.set(0, deckY, -deckD * 0.5 + (i + 0.5) * pDepth);
    plank.castShadow = true;
    plank.receiveShadow = true;
    group.add(plank);
  }

  // Four chamfered cedar columns on chiseled granite foundation blocks (础石)
  const pxOff = deckW * 0.5 - 0.24;
  const pzOff = deckD * 0.5 - 0.24;
  const corners = [
    [-pxOff, -pzOff],
    [pxOff, -pzOff],
    [-pxOff, pzOff],
    [pxOff, pzOff],
  ];

  for (const [cx, cz] of corners) {
    const stone = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.32), materials.granite);
    stone.position.set(cx, deckY + 0.08, cz);
    stone.castShadow = true;
    stone.receiveShadow = true;
    group.add(stone);

    const col = new THREE.Mesh(new THREE.BoxGeometry(0.18, postH, 0.18), materials.cedar);
    col.position.set(cx, deckY + 0.14 + postH * 0.5, cz);
    col.castShadow = true;
    col.receiveShadow = true;
    group.add(col);

    // Diagonal knee braces (方杖) along X and Z directions
    const braceX = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.095, 0.095), materials.cedar);
    braceX.position.set(cx - Math.sign(cx) * 0.22, deckY + postH - 0.18, cz);
    braceX.rotation.z = Math.sign(cx) * 0.78;
    braceX.castShadow = true;
    group.add(braceX);

    const braceZ = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.095, 0.50), materials.cedar);
    braceZ.position.set(cx, deckY + postH - 0.18, cz - Math.sign(cz) * 0.20);
    braceZ.rotation.x = -Math.sign(cz) * 0.78;
    braceZ.castShadow = true;
    group.add(braceZ);
  }

  // Authentic mortise-and-tenon horizontal tie beams (梁/桁) projecting slightly past posts
  const beamY = deckY + 0.14 + postH;
  for (const sz of [-pzOff, pzOff]) {
    const beamX = new THREE.Mesh(new THREE.BoxGeometry(deckW + 0.32, 0.19, 0.17), materials.cedar);
    beamX.position.set(0, beamY, sz);
    beamX.castShadow = true;
    group.add(beamX);
  }
  for (const sx of [-pxOff, pxOff]) {
    const beamZ = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.21, deckD + 0.26), materials.cedar);
    beamZ.position.set(sx, beamY + 0.04, 0);
    beamZ.castShadow = true;
    group.add(beamZ);

    // Open king-post gable truss (小屋组)
    const kingPost = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.92, 0.15), materials.cedar);
    kingPost.position.set(sx, beamY + 0.56, 0);
    kingPost.castShadow = true;
    group.add(kingPost);

    // Angled principal rafters forming the gable truss
    for (const side of [-1, 1]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.12, 1.48), materials.cedar);
      strut.position.set(sx, beamY + 0.56, side * 0.62);
      strut.rotation.x = side * 0.56;
      strut.castShadow = true;
      group.add(strut);
    }
  }

  // Sculpted curved Japanese tile roof over the tea pavilion
  const pavRoof = buildCurvedGableRoof({
    length: deckW + 0.95,
    halfDepth: deckD * 0.5 + 0.68,
    rise: 1.24,
    curveSag: 0.22,
    roofMat: materials.roofTile,
    tileDarkMat: materials.roofDark,
    woodMat: materials.cedar,
    tileCols: 20,
  });
  pavRoof.position.y = beamY + 0.06;
  group.add(pavRoof);

  // Built-in cedar garden bench along the back edge (-Z)
  const benchZ = -0.82;
  const seat = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.075, 0.54), materials.warmDeck);
  seat.position.set(0, deckY + 0.52, benchZ);
  seat.castShadow = true;
  seat.receiveShadow = true;
  group.add(seat);

  for (const lx of [-1.05, 1.05]) {
    const legF = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.50, 0.09), materials.cedar);
    legF.position.set(lx, deckY + 0.26, benchZ + 0.18);
    const legB = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.06, 0.09), materials.cedar);
    legB.position.set(lx, deckY + 0.54, benchZ - 0.20);
    legF.castShadow = legB.castShadow = true;
    group.add(legF, legB);
  }
  // Three contoured backrest slats
  for (let r = 0; r < 3; r++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(2.68, 0.068, 0.042), materials.cedar);
    slat.position.set(0, deckY + 0.72 + r * 0.155, benchZ - 0.24);
    slat.castShadow = true;
    group.add(slat);
  }

  // Curated Tea Ceremony Details: low table, cushions, iron tetsubin teapot, teacups & sakura vase
  const tableY = deckY + 0.44;
  const tableTop = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.055, 0.68), materials.darkWood);
  tableTop.position.set(0.05, tableY, 0.22);
  tableTop.castShadow = true;
  tableTop.receiveShadow = true;
  group.add(tableTop);
  for (const [tx, tz] of [[-0.48, -0.24], [0.48, -0.24], [-0.48, 0.24], [0.48, 0.24]]) {
    const tLeg = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.40, 0.055), materials.darkWood);
    tLeg.position.set(0.05 + tx, deckY + 0.22, 0.22 + tz);
    tLeg.castShadow = true;
    group.add(tLeg);
  }

  // Woven indigo-slate & linen zabuton seat cushions on the bench
  const cushionMat = new THREE.MeshStandardMaterial({ color: '#455464', roughness: 0.9 });
  for (const cx of [-0.52, 0.52]) {
    const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.065, 0.44), cushionMat);
    cushion.position.set(cx, deckY + 0.585, benchZ + 0.02);
    cushion.castShadow = true;
    group.add(cushion);
  }

  // Cast-iron Tetsubin teapot (铁壶) + arched handle + two stoneware matcha teacups
  const ironMat = new THREE.MeshStandardMaterial({ color: '#272625', roughness: 0.55, metalness: 0.72 });
  const potBody = new THREE.Mesh(new THREE.SphereGeometry(0.115, 14, 12), ironMat);
  potBody.scale.set(1.05, 0.72, 1.05);
  potBody.position.set(-0.12, tableY + 0.10, 0.20);
  potBody.castShadow = true;
  const potHandle = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.011, 6, 16, Math.PI), ironMat);
  potHandle.position.set(-0.12, tableY + 0.14, 0.20);
  const potSpout = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.025, 0.11, 8), ironMat);
  potSpout.position.set(-0.23, tableY + 0.12, 0.20);
  potSpout.rotation.z = 0.88;
  group.add(potBody, potHandle, potSpout);

  const ceramicMat = new THREE.MeshStandardMaterial({ color: '#d8d2c3', roughness: 0.36 });
  const matchaMat = new THREE.MeshStandardMaterial({ color: '#5c7c42', roughness: 0.22 });
  for (const [cx, cz] of [[0.14, 0.10], [0.24, 0.33]]) {
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.032, 0.068, 12), ceramicMat);
    cup.position.set(cx, tableY + 0.062, cz);
    cup.castShadow = true;
    const tea = new THREE.Mesh(new THREE.CircleGeometry(0.038, 12), matchaMat);
    tea.rotation.x = -Math.PI * 0.5;
    tea.position.set(cx, tableY + 0.088, cz);
    group.add(cup, tea);
  }

  // Delicate rising steam wisps above the cast-iron teapot
  const steamTex = createSoftMistTexture();
  const steamMat = new THREE.SpriteMaterial({
    map: steamTex,
    color: '#fffbf2',
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
  });
  const steamSprites = [];
  for (let s = 0; s < 4; s++) {
    const sp = new THREE.Sprite(steamMat.clone());
    sp.position.set(-0.12, tableY + 0.22 + s * 0.14, 0.20);
    sp.scale.set(0.18, 0.22, 1);
    group.add(sp);
    steamSprites.push({ sprite: sp, phase: s * 0.25 });
  }

  // Soft warm hanging pavilion lantern light for Dusk & Night ambiance
  const pavLight = new THREE.PointLight('#ffaa58', 0, 7.5, 1.8);
  pavLight.position.set(0, beamY - 0.18, 0.05);
  group.add(pavLight);

  return {
    group,
    pavLight,
    updateSteam(elapsed) {
      for (const st of steamSprites) {
        const life = (elapsed * 0.26 + st.phase) % 1.0;
        st.sprite.position.y = tableY + 0.18 + life * 0.55;
        st.sprite.position.x = -0.12 + Math.sin(elapsed * 1.4 + st.phase * 6.28) * 0.045 * life;
        const sc = 0.12 + life * 0.28;
        st.sprite.scale.set(sc, sc * 1.15, 1);
        st.sprite.material.opacity = Math.sin(life * Math.PI) * 0.24;
      }
    },
  };
}

export function buildArchitecture(envUniforms) {
  const root = new THREE.Group();
  root.name = 'GardenArchitecture';

  const cedarTex = createWoodTextures('cedar');
  const warmDeckTex = createWoodTextures('warmDeck');
  const darkWoodTex = createWoodTextures('dark');
  const vermilionTex = createWoodTextures('vermilion');
  const roofTex = createRoofTileTextures();
  const graniteTex = createGraniteTextures();
  const shojiMainTex = createShojiTexture(4, 6);
  const shojiSmallTex = createShojiTexture(3, 4);

  const shojiMat = new THREE.MeshStandardMaterial({
    map: shojiMainTex,
    emissive: new THREE.Color('#ffaf52'),
    emissiveMap: shojiMainTex,
    emissiveIntensity: 0.08,
    roughness: 0.82,
  });

  const shojiSmallMat = new THREE.MeshStandardMaterial({
    map: shojiSmallTex,
    emissive: new THREE.Color('#ffaf52'),
    emissiveMap: shojiSmallTex,
    emissiveIntensity: 0.08,
    roughness: 0.82,
  });

  const materials = {
    cedar: new THREE.MeshStandardMaterial({
      map: cedarTex.map,
      bumpMap: cedarTex.bumpMap,
      bumpScale: 0.022,
      roughness: 0.78,
    }),
    warmDeck: new THREE.MeshStandardMaterial({
      map: warmDeckTex.map,
      bumpMap: warmDeckTex.bumpMap,
      bumpScale: 0.025,
      roughness: 0.72,
    }),
    darkWood: new THREE.MeshStandardMaterial({
      map: darkWoodTex.map,
      bumpMap: darkWoodTex.bumpMap,
      bumpScale: 0.028,
      roughness: 0.82,
    }),
    vermilion: new THREE.MeshStandardMaterial({
      map: vermilionTex.map,
      bumpMap: vermilionTex.bumpMap,
      bumpScale: 0.016,
      roughness: 0.56,
      metalness: 0.05,
    }),
    roofTile: new THREE.MeshStandardMaterial({
      map: roofTex.map,
      bumpMap: roofTex.bumpMap,
      bumpScale: 0.036,
      roughness: 0.64,
      metalness: 0.14,
    }),
    roofDark: new THREE.MeshStandardMaterial({
      color: '#3f4b4a',
      roughness: 0.58,
      metalness: 0.18,
    }),
    granite: new THREE.MeshStandardMaterial({
      map: graniteTex.map,
      bumpMap: graniteTex.bumpMap,
      bumpScale: 0.04,
      roughness: 0.88,
    }),
    plaster: new THREE.MeshStandardMaterial({
      color: '#e6dfd0',
      roughness: 0.92,
    }),
    bronze: new THREE.MeshStandardMaterial({
      color: '#342b23',
      roughness: 0.42,
      metalness: 0.78,
    }),
    brass: new THREE.MeshStandardMaterial({
      color: '#d8b46b',
      roughness: 0.32,
      metalness: 0.82,
    }),
    copper: new THREE.MeshStandardMaterial({
      color: '#7e5a46',
      roughness: 0.42,
      metalness: 0.68,
      side: THREE.DoubleSide,
    }),
    shoji: shojiMat,
    shojiSmall: shojiSmallMat,
  };

  // Smooth winter snow accumulation on curved tile roofs, bridge rails, planks & granite plinths
  if (envUniforms) {
    applySnowCapShader(materials.roofTile, envUniforms, { minY: 0.5, threshold: 0.46, strength: 0.94, keySuffix: 'roofTile' });
    applySnowCapShader(materials.roofDark, envUniforms, { minY: 0.5, threshold: 0.48, strength: 0.90, keySuffix: 'roofDark' });
    applySnowCapShader(materials.vermilion, envUniforms, { minY: 0.5, threshold: 0.62, strength: 0.85, keySuffix: 'vermilion' });
    applySnowCapShader(materials.warmDeck, envUniforms, { minY: 0.5, threshold: 0.72, strength: 0.58, keySuffix: 'warmDeck' });
    applySnowCapShader(materials.granite, envUniforms, { minY: 0.25, threshold: 0.55, strength: 0.82, keySuffix: 'archGranite' });
  }

  const bridge = buildBridge(materials);
  const cottage = buildCottage(materials);
  const pavilion = buildTeaPavilion(materials);

  root.add(bridge, cottage.group, pavilion.group);

  return {
    group: root,
    shojiMaterials: [shojiMat, shojiSmallMat],
    interiorLight: cottage.interiorLight,
    shojiHalo: cottage.shojiHalo,
    pavilionLight: pavilion.pavLight,
    update(elapsed) {
      pavilion.updateSteam(elapsed);
    },
  };
}
