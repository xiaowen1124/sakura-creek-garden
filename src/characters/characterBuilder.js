import * as THREE from 'three';
import {
  createPlushTextureSet,
  createBlushTexture,
  createStrawberryTextureSet,
  createCeramicTexture
} from './plushTextures.js';
import { createPlushMaterial, createPlushFuzzShells } from './furShells.js';

/**
 * Exact analytic surface evaluator for 一二 & 布布's iconic chubby mochi/dumpling head:
 * - Total cheek width ~1.24, height ~0.91, depth ~0.96
 * - Wide puffy lower cheeks, smooth tall forehead above low-set dot eyes
 */
export function evaluateMochiHeadPoint(nx, ny, nz, target = new THREE.Vector3()) {
  // Mathematically fitted to reference drawing (W/H = 659/535 = 1.232):
  // Smooth rounded upper dome (y >= 0) flowing into nearly vertical chubby pillow sides
  // and wide, squishy, flat-bottomed super-ellipsoid lower cheeks (y < 0, max width at ny ≈ -0.52..-0.65)!
  const rx = 0.585;
  const ry = 0.475;
  const rz = 0.485;

  const clampedY = THREE.MathUtils.clamp(ny, -1.0, 1.0);
  let rProf;
  if (clampedY >= 0.0) {
    rProf = Math.pow(Math.max(0.0, 1.0 - Math.pow(clampedY, 1.98)), 1.0 / 2.20) * 0.988;
  } else {
    const ay = -clampedY;
    rProf = Math.pow(Math.max(0.0, 1.0 - Math.pow(ay, 5.4)), 1.0 / 4.20) * 0.988;
    // Cute subtle baby-fat fullness right at lower blush/cheek level (y = -0.58)
    rProf += 0.026 * Math.exp(-Math.pow((clampedY + 0.58) / 0.24, 2));
  }

  const horizLen = Math.hypot(nx, nz);
  const cosA = horizLen > 1e-6 ? nx / horizLen : 0.0;
  const sinA = horizLen > 1e-6 ? nz / horizLen : 0.0;

  // Keep front/back profile gently softer than cheek width so 3/4 & side views look plush and cuddly
  const rDepth = clampedY < 0.0
    ? Math.pow(Math.max(0.0, 1.0 - Math.pow(-clampedY, 3.8)), 1.0 / 3.1) * 0.99
    : rProf;

  const x = cosA * rProf * rx;
  const z = sinA * rDepth * rz;
  const y = clampedY * ry;

  return target.set(x, y, z);
}

/**
 * Computes outward surface normal on the mochi head via finite differences.
 */
function evaluateMochiHeadNormal(nx, ny, nz) {
  const eps = 0.004;
  const dir = new THREE.Vector3(nx, ny, nz).normalize();
  const up = Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const t1 = new THREE.Vector3().crossVectors(up, dir).normalize();
  const t2 = new THREE.Vector3().crossVectors(dir, t1).normalize();

  const p0 = evaluateMochiHeadPoint(dir.x, dir.y, dir.z, new THREE.Vector3());
  const d1 = dir.clone().addScaledVector(t1, eps).normalize();
  const d2 = dir.clone().addScaledVector(t2, eps).normalize();
  const p1 = evaluateMochiHeadPoint(d1.x, d1.y, d1.z, new THREE.Vector3());
  const p2 = evaluateMochiHeadPoint(d2.x, d2.y, d2.z, new THREE.Vector3());

  const v1 = p1.sub(p0);
  const v2 = p2.sub(p0);
  const n = new THREE.Vector3().crossVectors(v1, v2).normalize();
  if (n.dot(dir) < 0) n.negate();
  return n;
}

function createMochiHeadGeometry() {
  const geo = new THREE.SphereGeometry(1, 80, 64);
  const pos = geo.attributes.position;
  const tmp = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const len = Math.hypot(vx, vy, vz) || 1;
    evaluateMochiHeadPoint(vx / len, vy / len, vz / len, tmp);
    pos.setXYZ(i, tmp.x, tmp.y, tmp.z);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Exact analytic surface evaluator for a LONGER, LESS-ROUND, PLUMP-NECKED chubby bear torso!
 * - Less spherical/ball-like: cleanly upright soft cylinder-pillow walls (rx ~0.415-0.435, rz ~0.355-0.375)
 *   so sides flow smoothly straight-ish downward instead of puffing out into a sideways pumpkin ball!
 * - Stays FULL & PLUMP right up through the head-body boundary (~y = 0.67) with zero skinny neck pinch!
 * - Noticeably longer vertical span (y in [0.10, 0.86], visible torso ~0.58 below chin) for ideal balance!
 */
export function evaluateTorsoPoint(nx, ny, nz, target = new THREE.Vector3()) {
  const t = THREE.MathUtils.clamp((ny + 1.0) * 0.5, 0, 1);

  // Upright soft cylinder-pillow walls (high exponents keep sides plump & straight instead of ball-round!)
  const capShape = ny >= 0
    ? Math.pow(Math.max(0, 1.0 - Math.pow(ny, 5.5)), 0.26)
    : Math.pow(Math.max(0, 1.0 - Math.pow(-ny, 3.2)), 0.36);

  // Plump, chubby but NOT ball-like width & depth (~0.415 plump neck -> ~0.438 cuddly hips)
  const rx = (0.415 + 0.025 * (1.0 - t)) * capShape;
  const rz = (0.355 + 0.024 * (1.0 - t)) * capShape;

  // Taller vertical span: y in [0.10, 0.86] (visible body 0.10 -> ~0.68 under head chin!)
  const yCenter = 0.48;
  const yHalf = 0.38;
  let y = yCenter + ny * yHalf;
  let x = nx * rx;
  let z = nz * rz;

  // Gentle soft cuddly forward bear tummy (subtle, never bloated round ball)
  const bellyMask = Math.exp(-Math.pow((t - 0.40) / 0.38, 2)) * Math.max(0, nz);
  z += 0.032 * bellyMask;

  // Clean shallow arch right between the two short chunky legs
  if (ny < -0.66) {
    const underMask = (-ny - 0.66) / 0.34;
    const centerMask = Math.exp(-nx * nx * 4.0);
    y += 0.028 * underMask * centerMask;
  }

  return target.set(x, y, z);
}

function createPlushBodyGeometry() {
  const geo = new THREE.SphereGeometry(1, 64, 48);
  const pos = geo.attributes.position;
  const tmp = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const len = Math.hypot(vx, vy, vz) || 1;
    evaluateTorsoPoint(vx / len, vy / len, vz / len, tmp);
    pos.setXYZ(i, tmp.x, tmp.y, tmp.z);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Rounded chubby plush ear geometry.
 */
function createPlushEarGeometry(isBubu = false) {
  const geo = new THREE.SphereGeometry(1, 36, 28);
  const pos = geo.attributes.position;

  for (let i = 0; i < pos.count; i++) {
    const nx = pos.getX(i);
    const ny = pos.getY(i);
    const nz = pos.getZ(i);

    let x = nx * (isBubu ? 0.145 : 0.156);
    let y = ny * (isBubu ? 0.142 : 0.150);
    let z = nz * (isBubu ? 0.098 : 0.114);

    if (isBubu && nz > 0.12) {
      const r2 = nx * nx + ny * ny;
      const dish = Math.exp(-r2 * 3.4) * Math.max(0, nz);
      z -= 0.030 * dish;
    }

    pos.setXYZ(i, x, y, z);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Chubby, soft rounded arm proportioned cleanly to the longer straight-sided plush torso!
 */
function createPlushArmGeometry() {
  const geo = new THREE.CapsuleGeometry(0.102, 0.125, 16, 28);
  const pos = geo.attributes.position;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i); // ~[-0.165, +0.165]
    let z = pos.getZ(i);

    const normalized = THREE.MathUtils.clamp((y + 0.165) / 0.330, 0, 1);
    const plump = THREE.MathUtils.lerp(0.96, 1.08, normalized);
    x *= plump;
    z *= plump * 0.94;

    const pawCurve = Math.pow(1.0 - normalized, 2.0);
    z += 0.020 * pawCurve;

    pos.setXYZ(i, x, y - 0.120, z);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Chunky short stubby little bear leg!
 * Hip pivot sits at y = 0.165; rounded chubby sole reaches y = -0.165 locally -> touches ground y = 0.0!
 */
function createPlushLegGeometry() {
  const geo = new THREE.CapsuleGeometry(0.124, 0.048, 16, 28);
  const pos = geo.attributes.position;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i); // ~[-0.148, +0.148]
    let z = pos.getZ(i);

    const normalized = THREE.MathUtils.clamp((y + 0.148) / 0.296, 0, 1); // 0 = sole, 1 = hip
    const widthTaper = THREE.MathUtils.lerp(0.94, 1.10, normalized);
    x *= widthTaper;
    z *= THREE.MathUtils.lerp(1.00, 1.08, normalized);

    const toeMask = Math.pow(1.0 - normalized, 2.0);
    z += 0.016 * toeMask;

    pos.setXYZ(i, x, y - 0.018, z);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Conformal curved surface patch projected directly onto the sculpted mochi head!
 */
function createConformalFacePatch({
  centerAzimuth,
  centerElevation,
  widthAngle = 0.44,
  heightAngle = 0.36,
  offset = 0.004,
  segU = 22,
  segV = 18
}) {
  const geo = new THREE.PlaneGeometry(1, 1, segU, segV);
  const pos = geo.attributes.position;
  const p = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i);
    const v = pos.getY(i);

    const az = centerAzimuth + u * widthAngle;
    const el = centerElevation + v * heightAngle;

    const cosEl = Math.cos(el);
    const nx = Math.sin(az) * cosEl;
    const ny = Math.sin(el);
    const nz = Math.cos(az) * cosEl;

    evaluateMochiHeadPoint(nx, ny, nz, p);
    const n = evaluateMochiHeadNormal(nx, ny, nz);
    p.addScaledVector(n, offset);
    pos.setXYZ(i, p.x, p.y, p.z);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Smooth 3D embroidered tube hugging the curved mochi head surface.
 */
function createEmbroideredStroke(anglePoints, material, radius = 0.0085, offset = 0.006, tubularSegs = 28) {
  const pts = anglePoints.map(([az, el]) => {
    const cosEl = Math.cos(el);
    const nx = Math.sin(az) * cosEl;
    const ny = Math.sin(el);
    const nz = Math.cos(az) * cosEl;
    const p = evaluateMochiHeadPoint(nx, ny, nz, new THREE.Vector3());
    const n = evaluateMochiHeadNormal(nx, ny, nz);
    return p.addScaledVector(n, offset);
  });

  const curve = new THREE.CatmullRomCurve3(pts);
  const tubeGeo = new THREE.TubeGeometry(curve, tubularSegs, radius, 10, false);
  const capGeo = new THREE.SphereGeometry(radius * 1.03, 10, 10);

  const group = new THREE.Group();
  const tube = new THREE.Mesh(tubeGeo, material);
  const c1 = new THREE.Mesh(capGeo, material);
  c1.position.copy(pts[0]);
  const c2 = new THREE.Mesh(capGeo, material);
  c2.position.copy(pts[pts.length - 1]);

  group.add(tube, c1, c2);
  return group;
}

/**
 * Low-set glossy dark-espresso kawaii doll eye with crisp jewel catchlights & blinking lid.
 */
function createKawaiiEye({ side = -1, furMat, darkEyeMat, catchlightMat }) {
  const eyeRoot = new THREE.Group();
  eyeRoot.name = side < 0 ? 'LeftEye' : 'RightEye';

  const az = side * 0.285;
  const el = -0.205;
  const cosEl = Math.cos(el);
  const nx = Math.sin(az) * cosEl;
  const ny = Math.sin(el);
  const nz = Math.cos(az) * cosEl;

  const surfacePos = evaluateMochiHeadPoint(nx, ny, nz, new THREE.Vector3());
  const normal = evaluateMochiHeadNormal(nx, ny, nz);

  eyeRoot.position.copy(surfacePos).addScaledVector(normal, -0.011);
  eyeRoot.lookAt(surfacePos.clone().add(normal));

  const eyeballGroup = new THREE.Group();
  const eyeGeo = new THREE.SphereGeometry(0.051, 28, 22);
  const eyeMesh = new THREE.Mesh(eyeGeo, darkEyeMat);
  eyeMesh.scale.set(1.0, 1.04, 0.68);
  eyeballGroup.add(eyeMesh);

  const glintBig = new THREE.Mesh(new THREE.SphereGeometry(0.0102, 14, 12), catchlightMat);
  glintBig.scale.set(1.0, 1.08, 0.42);
  glintBig.position.set(-0.0155, 0.0165, 0.032);
  eyeballGroup.add(glintBig);

  const glintSmall = new THREE.Mesh(new THREE.SphereGeometry(0.0042, 10, 10), catchlightMat);
  glintSmall.scale.set(1.0, 1.0, 0.4);
  glintSmall.position.set(0.0155, -0.0155, 0.033);
  eyeballGroup.add(glintSmall);

  eyeRoot.add(eyeballGroup);

  const lidGeo = new THREE.SphereGeometry(0.056, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.56);
  const lidMesh = new THREE.Mesh(lidGeo, furMat);
  lidMesh.scale.set(1.03, 1.08, 0.74);
  const lidPivot = new THREE.Group();
  lidPivot.add(lidMesh);
  lidPivot.rotation.x = -1.65;
  eyeRoot.add(lidPivot);

  return { eyeRoot, eyeballGroup, lidPivot };
}

/**
 * Realistic 3D Pearl Milk Tea (珍珠奶茶) cup!
 */
export function createBobaTeaCup({ teaColor = '#d8a675', strawColor = '#f5efe6' } = {}) {
  const group = new THREE.Group();
  group.name = 'BobaTeaCup';

  const teaMat = new THREE.MeshPhysicalMaterial({
    color: teaColor,
    roughness: 0.28,
    metalness: 0.0,
    clearcoat: 0.45,
    clearcoatRoughness: 0.2
  });
  const teaMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.068, 0.165, 24), teaMat);
  teaMesh.position.y = 0.094;
  group.add(teaMesh);

  const bobaMat = new THREE.MeshPhysicalMaterial({
    color: '#28150d',
    roughness: 0.12,
    clearcoat: 0.95,
    clearcoatRoughness: 0.06
  });
  const bobaGeo = new THREE.SphereGeometry(0.0185, 12, 10);
  const pearlRing = 10;
  for (let i = 0; i < pearlRing; i++) {
    const a = (i / pearlRing) * Math.PI * 2 + 0.18;
    const rad = 0.056;
    const pearl = new THREE.Mesh(bobaGeo, bobaMat);
    pearl.position.set(Math.cos(a) * rad, 0.028 + (i % 2) * 0.016, Math.sin(a) * rad);
    group.add(pearl);
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.6;
    const pearl = new THREE.Mesh(bobaGeo, bobaMat);
    pearl.position.set(Math.cos(a) * 0.024, 0.025, Math.sin(a) * 0.024);
    group.add(pearl);
  }

  const cupGlassMat = new THREE.MeshPhysicalMaterial({
    color: '#fffbf4',
    roughness: 0.1,
    metalness: 0.0,
    transparent: true,
    opacity: 0.26,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    depthWrite: false
  });
  const outerCup = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.075, 0.22, 28, 1, false), cupGlassMat);
  outerCup.position.y = 0.112;
  outerCup.castShadow = true;
  group.add(outerCup);

  const lidMat = new THREE.MeshPhysicalMaterial({
    color: '#f5eee4',
    roughness: 0.28,
    clearcoat: 0.55
  });
  const lidRim = new THREE.Mesh(new THREE.TorusGeometry(0.10, 0.010, 10, 28), lidMat);
  lidRim.rotation.x = Math.PI * 0.5;
  lidRim.position.y = 0.222;
  group.add(lidRim);

  const lidTop = new THREE.Mesh(new THREE.CylinderGeometry(0.096, 0.10, 0.014, 28), lidMat);
  lidTop.position.y = 0.224;
  group.add(lidTop);

  const strawMat = new THREE.MeshPhysicalMaterial({
    color: strawColor,
    roughness: 0.32,
    clearcoat: 0.35
  });
  const straw = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.24, 14), strawMat);
  straw.position.set(0.006, 0.265, 0);
  straw.rotation.z = -0.10;
  straw.castShadow = true;
  group.add(straw);

  return group;
}

/**
 * Detailed glossy strawberry for the meadow picnic cake & plate.
 */
export function createDetailedStrawberry(strawberryTextures) {
  const group = new THREE.Group();
  const berryGeo = new THREE.SphereGeometry(0.115, 28, 22);
  const pos = berryGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const t = THREE.MathUtils.clamp((y + 0.115) / 0.23, 0, 1);
    const taper = 0.42 + 0.74 * Math.sin(Math.pow(t, 0.65) * Math.PI * 0.85);
    x *= taper;
    z *= taper;
    y *= 1.18;
    pos.setXYZ(i, x, y, z);
  }
  berryGeo.computeVertexNormals();

  const berryMat = new THREE.MeshPhysicalMaterial({
    map: strawberryTextures.map,
    bumpMap: strawberryTextures.bumpMap,
    bumpScale: 0.012,
    roughness: 0.24,
    clearcoat: 0.85,
    clearcoatRoughness: 0.14
  });
  const berry = new THREE.Mesh(berryGeo, berryMat);
  berry.castShadow = true;
  group.add(berry);

  const leafMat = new THREE.MeshStandardMaterial({ color: '#4f8f3d', roughness: 0.55, side: THREE.DoubleSide });
  const calyxGroup = new THREE.Group();
  calyxGroup.position.y = 0.122;

  const leafShape = new THREE.Shape();
  leafShape.moveTo(0, 0);
  leafShape.quadraticCurveTo(0.026, 0.028, 0.0, 0.078);
  leafShape.quadraticCurveTo(-0.026, 0.028, 0, 0);
  const leafGeo = new THREE.ShapeGeometry(leafShape, 6);

  for (let i = 0; i < 6; i++) {
    const leaf = new THREE.Mesh(leafGeo, leafMat);
    leaf.rotation.order = 'YXZ';
    leaf.rotation.y = (i / 6) * Math.PI * 2;
    leaf.rotation.x = 1.28 + (i % 2) * 0.14;
    calyxGroup.add(leaf);
  }
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.011, 0.045, 8), leafMat);
  stem.position.y = 0.022;
  stem.rotation.z = 0.15;
  calyxGroup.add(stem);

  group.add(calyxGroup);
  return group;
}

/**
 * Pastel 4-petal rainbow pinwheel!
 */
export function createPastelPinwheel() {
  const group = new THREE.Group();
  group.name = 'PastelPinwheel';

  const stickMat = new THREE.MeshStandardMaterial({ color: '#e8c48e', roughness: 0.72 });
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.013, 0.42, 10), stickMat);
  stick.position.y = 0.21;
  stick.castShadow = true;
  group.add(stick);

  const rotor = new THREE.Group();
  rotor.name = 'PinwheelRotor';
  rotor.position.set(0, 0.41, 0.022);

  const bladeColors = ['#ff9db0', '#8dd7f7', '#ffe27d', '#9ee2a8'];
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(0, 0);
  bladeShape.quadraticCurveTo(0.068, 0.045, 0.045, 0.165);
  bladeShape.quadraticCurveTo(0.005, 0.175, -0.02, 0.10);
  bladeShape.closePath();

  const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
    depth: 0.006,
    bevelEnabled: true,
    bevelThickness: 0.003,
    bevelSize: 0.003,
    bevelSegments: 2
  });

  bladeColors.forEach((hex, idx) => {
    const mat = new THREE.MeshPhysicalMaterial({
      color: hex,
      roughness: 0.42,
      clearcoat: 0.25,
      side: THREE.DoubleSide
    });
    const bladePivot = new THREE.Group();
    bladePivot.rotation.z = (idx / 4) * Math.PI * 2;
    const mesh = new THREE.Mesh(bladeGeo, mat);
    mesh.rotation.y = 0.22;
    mesh.castShadow = true;
    bladePivot.add(mesh);
    rotor.add(bladePivot);
  });

  const pin = new THREE.Mesh(
    new THREE.SphereGeometry(0.024, 14, 12),
    new THREE.MeshPhysicalMaterial({ color: '#fff4d2', roughness: 0.3, clearcoat: 0.6 })
  );
  pin.position.z = 0.014;
  rotor.add(pin);

  group.add(rotor);
  group.userData.rotor = rotor;
  return group;
}

/**
 * Exact 3D Conformal Neck Scarf & Bow Tie for 一二!
 * Builds a fitted plush fabric collar band directly on the exact torso surface along the 360-degree
 * head-torso crease (tucked smoothly inside the chin seam on top and hugging the neck/chest flush
 * below with zero floating gap from any angle — front, 3/4, side, or back!).
 */
function createYierSignatureCollar(collarMat, headY = 1.075) {
  const collarGroup = new THREE.Group();
  collarGroup.name = 'YierSignatureCollar';

  // Exact analytic inside-head test matching our super-ellipsoid evaluateMochiHeadPoint()
  const headCenterZ = 0.01;
  const rx = 0.585;
  const ry = 0.475;
  const rz = 0.485;

  const isInsideHead = (pt) => {
    const relY = pt.y - headY;
    const ny = relY / ry;
    if (ny <= -0.998 || ny >= 0.998) return false;

    let rProf;
    let rDepth;
    if (ny >= 0.0) {
      rProf = Math.pow(Math.max(0.0, 1.0 - Math.pow(ny, 1.98)), 1.0 / 2.20) * 0.988;
      rDepth = rProf;
    } else {
      const ay = -ny;
      rProf = Math.pow(Math.max(0.0, 1.0 - Math.pow(ay, 5.4)), 1.0 / 4.20) * 0.988;
      rProf += 0.026 * Math.exp(-Math.pow((ny + 0.58) / 0.24, 2));
      rDepth = Math.pow(Math.max(0.0, 1.0 - Math.pow(ay, 3.8)), 1.0 / 3.1) * 0.99;
    }

    const ax = Math.max(0.01, rProf * rx);
    const az = Math.max(0.01, rDepth * rz);
    const dx = pt.x / ax;
    const dz = (pt.z - headCenterZ) / az;
    return dx * dx + dz * dz < 1.0;
  };

  // Solve exact torso parameter nySeam(a) where the torso enters the head at each azimuth
  const segU = 72;
  const segV = 12;
  const seamNy = new Float32Array(segU + 1);
  const tmp = new THREE.Vector3();

  for (let iu = 0; iu <= segU; iu++) {
    const a = (iu / segU) * Math.PI * 2;
    let lo = -0.05;
    let hi = 0.90;
    for (let iter = 0; iter < 18; iter++) {
      const mid = (lo + hi) * 0.5;
      const rH = Math.sqrt(Math.max(0.01, 1 - mid * mid));
      evaluateTorsoPoint(Math.cos(a) * rH, mid, Math.sin(a) * rH, tmp);
      if (isInsideHead(tmp)) {
        hi = mid;
      } else {
        lo = mid;
      }
    }
    seamNy[iu] = (lo + hi) * 0.5;
  }

  // Construct a smooth closed conformal fabric collar hugging the neck/chest flush below
  // AND sheathing the entire upper torso neck dome inside the head so head tilts/nods/runs NEVER expose white neck!
  const positions = [];
  const uvs = [];
  const indices = [];
  const domeRings = 6;
  const bandRings = 12;
  const totalV = domeRings + bandRings;

  for (let iv = 0; iv <= totalV; iv++) {
    const isUpperDome = iv <= domeRings;
    let thickness;
    if (isUpperDome) {
      const uDome = iv / domeRings; // 0 = top pole of torso inside head, 1 = just inside chin crease
      thickness = iv === 0 ? 0.004 : THREE.MathUtils.lerp(0.014, 0.017, uDome);
    } else {
      const wBand = (iv - domeRings) / bandRings; // 0 = chin crease -> 1 = lower chest rim
      thickness =
        iv >= totalV
          ? -0.008
          : 0.017 * Math.pow(Math.sin((0.18 + wBand * 0.82) * Math.PI), 0.36);
    }

    for (let iu = 0; iu <= segU; iu++) {
      const a = (iu / segU) * Math.PI * 2;
      const sinA = Math.sin(a);
      const frontFocus = Math.pow(Math.max(0, sinA), 1.35);

      const nyCrease = Math.min(0.86, seamNy[iu] + 0.035);
      const nyBot = seamNy[iu] - (0.062 + 0.072 * frontFocus);
      let ny;
      if (isUpperDome) {
        const uDome = iv / domeRings;
        ny = THREE.MathUtils.lerp(0.992, nyCrease, uDome);
      } else {
        const wBand = (iv - domeRings) / bandRings;
        ny = THREE.MathUtils.lerp(nyCrease, nyBot, wBand);
      }

      const rH = Math.sqrt(Math.max(0.008, 1 - ny * ny));
      evaluateTorsoPoint(Math.cos(a) * rH, ny, sinA * rH, tmp);

      // Push strictly along outward horizontal normal of torso so scarf clings snugly & clears 13mm white plush fur
      const horizLen = Math.hypot(tmp.x, tmp.z) || 1;
      const ox = (tmp.x / horizLen) * thickness;
      const oz = (tmp.z / horizLen) * thickness;
      const oy = iv === 0 ? 0.010 : 0.0;

      positions.push(tmp.x + ox, tmp.y + oy, tmp.z + oz);
      uvs.push((iu / segU) * 4.0, iv / totalV);
    }
  }

  const stride = segU + 1;
  for (let iv = 0; iv < totalV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * stride + iu;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const bandGeo = new THREE.BufferGeometry();
  bandGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  bandGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  bandGeo.setIndex(indices);
  bandGeo.computeVertexNormals();

  const neckRibbon = new THREE.Mesh(bandGeo, collarMat);
  neckRibbon.castShadow = true;
  neckRibbon.receiveShadow = true;
  collarGroup.add(neckRibbon);

  // Locate exact front-center lower-scarf torso point (+Z, a = Math.PI * 0.5) for the snug bow-tie knot
  const frontIdx = Math.round(segU * 0.25);
  const frontBotNy = seamNy[frontIdx] - (0.062 + 0.072);
  const rKnot = Math.sqrt(Math.max(0.01, 1 - frontBotNy * frontBotNy));
  const frontAnchor = evaluateTorsoPoint(0, frontBotNy, rKnot, new THREE.Vector3());

  // Evaluate chest surface slightly lower where the twin bow-tie lobes rest flush against Yier's chest
  const lobeNy = frontBotNy - 0.088;
  const rLobe = Math.sqrt(Math.max(0.01, 1 - lobeNy * lobeNy));
  const chestAnchor = evaluateTorsoPoint(0, lobeNy, rLobe, new THREE.Vector3());

  const lobeGeo = new THREE.SphereGeometry(0.052, 18, 14);
  lobeGeo.scale(0.92, 1.12, 0.56);

  const leftLobe = new THREE.Mesh(lobeGeo, collarMat);
  leftLobe.position.set(-0.041, chestAnchor.y, chestAnchor.z + 0.012);
  leftLobe.rotation.set(0.16, 0.16, -0.34);
  leftLobe.castShadow = true;

  const rightLobe = new THREE.Mesh(lobeGeo, collarMat);
  rightLobe.position.set(0.041, chestAnchor.y, chestAnchor.z + 0.012);
  rightLobe.rotation.set(0.16, -0.16, 0.34);
  rightLobe.castShadow = true;

  const centerKnot = new THREE.Mesh(new THREE.SphereGeometry(0.027, 14, 12), collarMat);
  centerKnot.position.set(0, frontAnchor.y + 0.004, frontAnchor.z + 0.014);
  collarGroup.add(leftLobe, rightLobe, centerKnot);

  return collarGroup;
}

/**
 * Sculpted tiny 3D heart bag charm symbolizing 一二 & 布布's matching couple bags (情侣包)!
 */
function createMiniHeartCharm(colorHex) {
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.016);
  shape.bezierCurveTo(-0.022, -0.002, -0.022, 0.018, -0.009, 0.018);
  shape.bezierCurveTo(-0.002, 0.018, 0, 0.010, 0, 0.007);
  shape.bezierCurveTo(0, 0.010, 0.002, 0.018, 0.009, 0.018);
  shape.bezierCurveTo(0.022, 0.018, 0.022, -0.002, 0, -0.016);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.008,
    bevelEnabled: true,
    bevelThickness: 0.003,
    bevelSize: 0.0025,
    bevelSegments: 2,
  });
  geo.center();
  const mat = new THREE.MeshPhysicalMaterial({
    color: colorHex,
    roughness: 0.34,
    clearcoat: 0.55,
    clearcoatRoughness: 0.2,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  return mesh;
}

/**
 * Conformal flush-fitting matching couple crossbody mini satchel (情侣斜挎包):
 * - Yier (白熊): Pastel sakura-pink satchel on her left hip with a tiny sky-blue couple heart charm!
 * - Bubu (棕熊): Pastel sky-blue satchel on his right hip with a tiny sakura-pink couple heart charm!
 * Mirrored symmetrically so both bags sit cleanly on their outer hips when cuddling side-by-side!
 */
function createCoupleSatchel({ isYier }) {
  const satchelGroup = new THREE.Group();
  satchelGroup.name = isYier ? 'YierCoupleBag' : 'BubuCoupleBag';

  const primaryHex = isYier ? '#f7a6bc' : '#9ad8f0';
  const sheenHex = isYier ? '#ffe2ec' : '#dcf4ff';
  const charmHex = isYier ? '#9ad8f0' : '#f7a6bc';
  const sideSign = isYier ? -1 : 1; // Yier: right shoulder (+X) -> left hip (-X); Bubu: left shoulder (-X) -> right hip (+X)

  const strapMat = new THREE.MeshPhysicalMaterial({
    color: primaryHex,
    roughness: 0.74,
    sheen: 0.48,
    sheenColor: sheenHex,
  });

  const strapPts = [];
  const segs = 44;
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const cx = Math.cos(a);
    const cz = Math.sin(a);
    // Keep Yier's strap cleanly tucked under her collar scarf & bow-tie while hugging both torsos flush!
    const ny = isYier
      ? THREE.MathUtils.clamp(cx * 0.46 - 0.05, -0.78, 0.41)
      : THREE.MathUtils.clamp(-cx * 0.54 + 0.01, -0.78, 0.52);
    const rH = Math.sqrt(Math.max(0.01, 1 - ny * ny));
    const p = evaluateTorsoPoint(cx * rH, ny, cz * rH, new THREE.Vector3());
    p.x *= 1.032;
    p.z *= 1.036;
    strapPts.push(p);
  }
  const strapCurve = new THREE.CatmullRomCurve3(strapPts, true);
  const strapMesh = new THREE.Mesh(new THREE.TubeGeometry(strapCurve, 56, 0.0155, 8, true), strapMat);
  strapMesh.castShadow = true;
  satchelGroup.add(strapMesh);

  // Cute rounded couple mini satchel resting snugly on the outer hip
  const hipAnchor = evaluateTorsoPoint(sideSign * 0.84, -0.43, 0.34, new THREE.Vector3());
  const bagGroup = new THREE.Group();
  bagGroup.position.set(hipAnchor.x + sideSign * 0.042, hipAnchor.y, hipAnchor.z + 0.032);
  bagGroup.rotation.set(0.08, sideSign * 0.55, -sideSign * 0.14);

  const bagMat = new THREE.MeshPhysicalMaterial({
    color: primaryHex,
    roughness: 0.46,
    sheen: 0.52,
    sheenColor: sheenHex,
  });
  const trimMat = new THREE.MeshPhysicalMaterial({
    color: '#fff8ec',
    roughness: 0.52,
  });
  const claspMat = new THREE.MeshPhysicalMaterial({
    color: '#fae08a',
    roughness: 0.34,
    clearcoat: 0.48,
  });

  const pouchGeo = new THREE.SphereGeometry(0.084, 20, 16);
  pouchGeo.scale(1.12, 0.92, 0.62);
  const pouch = new THREE.Mesh(pouchGeo, bagMat);
  pouch.castShadow = true;
  bagGroup.add(pouch);

  const flap = new THREE.Mesh(new THREE.SphereGeometry(0.074, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), bagMat);
  flap.scale.set(1.16, 0.62, 0.68);
  flap.position.set(0, 0.025, 0.008);
  bagGroup.add(flap);

  // Delicate cream piping along satchel flap seam
  const flapTrim = new THREE.Mesh(new THREE.TorusGeometry(0.076, 0.006, 8, 24, Math.PI), trimMat);
  flapTrim.scale.set(1.06, 0.58, 0.66);
  flapTrim.rotation.set(Math.PI * 0.42, 0, Math.PI);
  flapTrim.position.set(0, 0.024, 0.012);
  bagGroup.add(flapTrim);

  // Warm cream-yellow button clasp centered on front flap
  const button = new THREE.Mesh(new THREE.SphereGeometry(0.019, 12, 10), claspMat);
  button.scale.set(1.2, 0.9, 0.55);
  button.position.set(0, 0.005, 0.054);
  bagGroup.add(button);

  // Partner-colored mini 3D heart charm hanging on outer corner (pink charm on blue bag, blue charm on pink bag!)
  const charm = createMiniHeartCharm(charmHex);
  charm.position.set(sideSign * 0.058, -0.012, 0.046);
  charm.rotation.set(0.05, sideSign * 0.25, -sideSign * 0.16);
  bagGroup.add(charm);

  satchelGroup.add(bagGroup);
  return satchelGroup;
}

/**
 * Optional Reference-Matched Accessories (toggled by "配饰"):
 * - Both 一二 & 布布 wear mirrored matching pastel couple crossbody satchels (情侣包)!
 * - Yier also sports her cute tiny pastel-green lucky sprout on her crown!
 */
function createReferenceAccessories({ isYier }) {
  const accGroup = new THREE.Group();
  accGroup.name = 'AccessoriesGroup';

  // Matching couple crossbody bag on BOTH Yier & Bubu
  accGroup.add(createCoupleSatchel({ isYier }));

  if (isYier) {
    const sproutGroup = new THREE.Group();
    sproutGroup.name = 'HeadSprout';
    sproutGroup.position.set(0.02, 0.44, 0.04);

    const sproutMat = new THREE.MeshPhysicalMaterial({
      color: '#76c959',
      roughness: 0.45,
      sheen: 0.4,
      sheenColor: '#d0f5a6'
    });
    const stemCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.02, 0),
      new THREE.Vector3(0.01, 0.052, 0.005),
      new THREE.Vector3(0.02, 0.105, 0.01)
    ]);
    const stem = new THREE.Mesh(new THREE.TubeGeometry(stemCurve, 12, 0.011, 8, false), sproutMat);
    stem.castShadow = true;
    sproutGroup.add(stem);

    const leafGeo = new THREE.SphereGeometry(0.048, 16, 12);
    leafGeo.scale(1.38, 0.28, 0.72);

    const leaf1 = new THREE.Mesh(leafGeo, sproutMat);
    leaf1.position.set(-0.03, 0.115, 0.01);
    leaf1.rotation.set(0.15, 0.2, 0.42);
    leaf1.castShadow = true;

    const leaf2 = new THREE.Mesh(leafGeo, sproutMat);
    leaf2.position.set(0.064, 0.122, 0.015);
    leaf2.rotation.set(-0.1, -0.2, -0.36);
    leaf2.scale.multiplyScalar(0.86);
    leaf2.castShadow = true;

    sproutGroup.add(leaf1, leaf2);
    accGroup.userData.headAttachment = sproutGroup;
  }

  return accGroup;
}

function createSharedBearResources(furDensityMap) {
  const headGeo = createMochiHeadGeometry();
  const bodyGeo = createPlushBodyGeometry();
  const yierEarGeo = createPlushEarGeometry(false);
  const bubuEarGeo = createPlushEarGeometry(true);
  const armGeo = createPlushArmGeometry();
  const legGeo = createPlushLegGeometry();
  const tailGeo = new THREE.SphereGeometry(0.098, 22, 18);

  const darkEyeMat = new THREE.MeshPhysicalMaterial({
    color: '#2d1a13',
    roughness: 0.04,
    metalness: 0.01,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    envMapIntensity: 1.55
  });

  const catchlightMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const strawberryTex = createStrawberryTextureSet();
  const ceramicTex = createCeramicTexture('#f7f0e4', '#a88c72');

  return {
    headGeo,
    bodyGeo,
    yierEarGeo,
    bubuEarGeo,
    armGeo,
    legGeo,
    tailGeo,
    darkEyeMat,
    catchlightMat,
    strawberryTex,
    ceramicTex,
    furDensityMap
  };
}

/**
 * Builds one complete articulated, sleek-proportioned plush bear rig!
 */
function buildBearCharacter({
  id,
  name,
  isYier,
  scale = 1.0,
  furBaseHex,
  furShadowHex,
  furHighlightHex,
  sheenHex,
  rimHex,
  rimStrength,
  earBaseHex,
  earShadowHex,
  earSheenHex,
  innerEarHex = null,
  darkFootTip = false,
  mouthHex,
  blushInnerRgb,
  blushOuterRgb,
  seed = 101,
  shared
}) {
  const root = new THREE.Group();
  root.name = `Character_${id}`;
  root.scale.setScalar(scale);

  const bouncePivot = new THREE.Group();
  bouncePivot.name = `${id}_BouncePivot`;
  root.add(bouncePivot);

  // 1. Tactile Short-Pile Velboa Plush Materials
  const bodyTextures = createPlushTextureSet({
    baseHex: furBaseHex,
    shadowHex: furShadowHex,
    highlightHex: furHighlightHex,
    seed,
    fiberCount: 28000,
    repeat: 2
  });

  const furMat = createPlushMaterial({
    color: '#ffffff',
    sheenColor: sheenHex,
    rimColor: rimHex,
    rimStrength,
    textures: bodyTextures,
    bumpScale: 0.010,
    roughness: 0.92
  });

  const darkEspressoTex = createPlushTextureSet({
    baseHex: earBaseHex || '#38221b',
    shadowHex: earShadowHex || '#24140f',
    highlightHex: '#52342a',
    seed: seed + 37,
    fiberCount: 16000,
    repeat: 1.5
  });
  const darkEspressoMat = createPlushMaterial({
    color: '#ffffff',
    sheenColor: earSheenHex || '#7a584b',
    rimColor: '#9c7868',
    rimStrength: 0.24,
    textures: darkEspressoTex,
    bumpScale: 0.009,
    roughness: 0.90
  });

  const earMat = isYier ? darkEspressoMat : furMat;
  const mouthMat = new THREE.MeshStandardMaterial({ color: mouthHex, roughness: 0.58 });

  // 2. Sleek Compact Straight-Sided Marshmallow Torso (y in [0.16, 0.72], width ~0.66 = 54% of head!)
  const bodyGroup = new THREE.Group();
  bodyGroup.name = `${id}_BodyGroup`;
  bouncePivot.add(bodyGroup);

  const bodyMesh = new THREE.Mesh(shared.bodyGeo, furMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  bodyMesh.userData.hitTarget = id;
  bodyMesh.userData.hitPart = 'body';
  bodyGroup.add(bodyMesh);

  bodyGroup.add(
    createPlushFuzzShells(shared.bodyGeo, {
      baseColor: furBaseHex,
      tipColor: furHighlightHex,
      furDensityMap: shared.furDensityMap,
      shellCount: 3,
      furLength: 0.013,
      densityScale: 13.0,
      opacity: isYier ? 0.30 : 0.46
    })
  );

  // Exact-seam Iconic Dark-Espresso Collar Scarf & Bow Tie dividing head & longer body on 一二!
  if (isYier) {
    bodyGroup.add(createYierSignatureCollar(darkEspressoMat, 1.075));
  }

  // Cute Plump Round Pom-Pom Tail tucked cleanly at lower back of longer torso
  const tailMesh = new THREE.Mesh(shared.tailGeo, furMat);
  tailMesh.position.set(0, 0.24, -0.395);
  tailMesh.castShadow = true;
  tailMesh.receiveShadow = true;
  bodyGroup.add(tailMesh);

  tailMesh.add(
    createPlushFuzzShells(shared.tailGeo, {
      baseColor: furBaseHex,
      tipColor: furHighlightHex,
      furDensityMap: shared.furDensityMap,
      shellCount: 2,
      furLength: 0.013,
      densityScale: 9.0,
      opacity: 0.44
    })
  );

  // 3. Cute Plump High-Set Stubby Arms emerging cleanly right beneath the head-body boundary!
  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.385, 0.59, 0.05);
  const leftArmMesh = new THREE.Mesh(shared.armGeo, furMat);
  leftArmMesh.castShadow = true;
  leftArmMesh.receiveShadow = true;
  leftArmMesh.userData.hitTarget = id;
  leftArmMesh.userData.hitPart = 'arm';
  leftArmPivot.add(leftArmMesh);
  leftArmPivot.add(
    createPlushFuzzShells(shared.armGeo, {
      baseColor: furBaseHex,
      tipColor: furHighlightHex,
      furDensityMap: shared.furDensityMap,
      shellCount: 2,
      furLength: 0.011,
      densityScale: 10.0,
      opacity: 0.34
    })
  );
  bodyGroup.add(leftArmPivot);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.385, 0.59, 0.05);
  const rightArmMesh = new THREE.Mesh(shared.armGeo, furMat);
  rightArmMesh.castShadow = true;
  rightArmMesh.receiveShadow = true;
  rightArmMesh.userData.hitTarget = id;
  rightArmMesh.userData.hitPart = 'arm';
  rightArmPivot.add(rightArmMesh);
  rightArmPivot.add(
    createPlushFuzzShells(shared.armGeo, {
      baseColor: furBaseHex,
      tipColor: furHighlightHex,
      furDensityMap: shared.furDensityMap,
      shellCount: 2,
      furLength: 0.011,
      densityScale: 10.0,
      opacity: 0.34
    })
  );
  bodyGroup.add(rightArmPivot);

  // Held Pearl Milk Tea Cup (珍珠奶茶!) oriented upright in Snack Time
  const heldProp = createBobaTeaCup({
    teaColor: isYier ? '#d8a675' : '#cf9a68',
    strawColor: '#f5efe6'
  });
  if (isYier) {
    heldProp.position.set(-0.06, -0.26, 0.16);
    heldProp.rotation.set(1.12, 0.18, 0.14);
    heldProp.scale.setScalar(0.001);
    heldProp.visible = false;
    rightArmPivot.add(heldProp);
  } else {
    heldProp.position.set(0.06, -0.26, 0.16);
    heldProp.rotation.set(1.12, -0.18, -0.14);
    heldProp.scale.setScalar(0.001);
    heldProp.visible = false;
    leftArmPivot.add(heldProp);
  }

  // Held Spinning Rainbow Pinwheel clutched snugly inside Yier's left paw, angled slightly outward so all 4 petals shine!
  let heldPinwheel = null;
  if (isYier) {
    heldPinwheel = createPastelPinwheel();
    heldPinwheel.position.set(-0.02, -0.24, 0.12);
    heldPinwheel.rotation.set(0.32, 0.18, 2.02);
    heldPinwheel.scale.setScalar(0.001);
    heldPinwheel.visible = false;
    leftArmPivot.add(heldPinwheel);
  }

  // 4. Chunky Short Stubby Bear Legs (Yier's entire paw is ONE solid uniform chocolate-brown matching her ears!)
  const buildLeg = (side) => {
    const legPivot = new THREE.Group();
    legPivot.position.set(side * 0.212, 0.165, 0.025);

    const legMat = darkFootTip ? earMat : furMat;
    const legMesh = new THREE.Mesh(shared.legGeo, legMat);
    legMesh.castShadow = true;
    legMesh.receiveShadow = true;
    legMesh.userData.hitTarget = id;
    legMesh.userData.hitPart = 'leg';
    legPivot.add(legMesh);

    legPivot.add(
      createPlushFuzzShells(shared.legGeo, {
        baseColor: darkFootTip ? '#38221b' : furBaseHex,
        tipColor: darkFootTip ? '#5a3c31' : furHighlightHex,
        furDensityMap: shared.furDensityMap,
        shellCount: 2,
        furLength: 0.010,
        densityScale: 9.0,
        opacity: darkFootTip ? 0.36 : 0.34
      })
    );

    bodyGroup.add(legPivot);
    return legPivot;
  };

  const leftLegPivot = buildLeg(-1);
  const rightLegPivot = buildLeg(1);

  // 5. Anatomical Neck Joint + Iconic Chubby Mochi Head (head pivots right at the collar crease so scarf NEVER gaps!)
  const neckPivot = new THREE.Group();
  neckPivot.name = `${id}_NeckPivot`;
  neckPivot.position.set(0, 0.665, 0.01);
  neckPivot.rotation.order = 'YXZ';
  bouncePivot.add(neckPivot);

  const headPivot = new THREE.Group();
  headPivot.name = `${id}_HeadPivot`;
  headPivot.position.set(0, 0.410, 0.0); // 0.665 + 0.410 = 1.075 exact neutral head center!
  neckPivot.add(headPivot);

  const headMesh = new THREE.Mesh(shared.headGeo, furMat);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headMesh.userData.hitTarget = id;
  headMesh.userData.hitPart = 'head';
  headPivot.add(headMesh);

  headPivot.add(
    createPlushFuzzShells(shared.headGeo, {
      baseColor: furBaseHex,
      tipColor: furHighlightHex,
      furDensityMap: shared.furDensityMap,
      shellCount: 3,
      furLength: 0.014,
      densityScale: 15.0,
      opacity: isYier ? 0.30 : 0.48
    })
  );

  // Plump Round Ears seated snugly on the upper forehead corners
  const buildEar = (side) => {
    const earPivot = new THREE.Group();
    earPivot.position.set(side * 0.39, 0.365, -0.02);
    earPivot.rotation.set(0.08, side * 0.14, side * -0.46);

    const earGeo = isYier ? shared.yierEarGeo : shared.bubuEarGeo;
    const earMesh = new THREE.Mesh(earGeo, earMat);
    earMesh.castShadow = true;
    earMesh.receiveShadow = true;
    earMesh.userData.hitTarget = id;
    earMesh.userData.hitPart = 'ear';
    earPivot.add(earMesh);

    earPivot.add(
      createPlushFuzzShells(earGeo, {
        baseColor: isYier ? '#38221b' : furBaseHex,
        tipColor: isYier ? '#5a3c31' : furHighlightHex,
        furDensityMap: shared.furDensityMap,
        shellCount: 2,
        furLength: 0.012,
        densityScale: 9.0,
        opacity: isYier ? 0.38 : 0.46
      })
    );

    if (innerEarHex) {
      const innerGeo = new THREE.SphereGeometry(0.096, 22, 18);
      innerGeo.scale(0.98, 0.94, 0.36);
      const innerMesh = new THREE.Mesh(
        innerGeo,
        new THREE.MeshPhysicalMaterial({
          color: innerEarHex,
          roughness: 0.88,
          sheen: 0.85,
          sheenColor: '#7a5442'
        })
      );
      innerMesh.position.set(0, -0.008, 0.058);
      earPivot.add(innerMesh);
    }

    headPivot.add(earPivot);
    return earPivot;
  };

  const leftEarPivot = buildEar(-1);
  const rightEarPivot = buildEar(1);

  // 6. Low-Set Kawaii Eyes + Happy `^ ^` + Sleepy `u u`
  const leftEye = createKawaiiEye({
    side: -1,
    furMat,
    darkEyeMat: shared.darkEyeMat,
    catchlightMat: shared.catchlightMat
  });
  const rightEye = createKawaiiEye({
    side: 1,
    furMat,
    darkEyeMat: shared.darkEyeMat,
    catchlightMat: shared.catchlightMat
  });
  headPivot.add(leftEye.eyeRoot, rightEye.eyeRoot);

  const happyEyesGroup = new THREE.Group();
  happyEyesGroup.visible = false;
  [-1, 1].forEach((side) => {
    const cx = side * 0.285;
    const stroke = createEmbroideredStroke(
      [
        [cx - 0.092, -0.225],
        [cx - 0.044, -0.175],
        [cx, -0.158],
        [cx + 0.044, -0.175],
        [cx + 0.092, -0.225]
      ],
      mouthMat,
      0.0102,
      0.0075
    );
    happyEyesGroup.add(stroke);
  });
  headPivot.add(happyEyesGroup);

  const sleepyEyesGroup = new THREE.Group();
  sleepyEyesGroup.visible = false;
  [-1, 1].forEach((side) => {
    const cx = side * 0.285;
    const stroke = createEmbroideredStroke(
      [
        [cx - 0.088, -0.185],
        [cx - 0.04, -0.228],
        [cx, -0.24],
        [cx + 0.04, -0.228],
        [cx + 0.088, -0.185]
      ],
      mouthMat,
      0.009,
      0.007
    );
    sleepyEyesGroup.add(stroke);
  });
  headPivot.add(sleepyEyesGroup);

  // 7. Signature Mouths (NO separate bear nose!)
  const mouths = {};

  const smileGroup = new THREE.Group();
  const wSmileLeft = createEmbroideredStroke(
    [
      [-0.086, -0.195],
      [-0.054, -0.232],
      [-0.021, -0.226],
      [0.0, -0.196]
    ],
    mouthMat,
    0.0086,
    0.007
  );
  const wSmileRight = createEmbroideredStroke(
    [
      [0.0, -0.196],
      [0.021, -0.226],
      [0.054, -0.232],
      [0.086, -0.195]
    ],
    mouthMat,
    0.0086,
    0.007
  );
  smileGroup.add(wSmileLeft, wSmileRight);
  headPivot.add(smileGroup);
  mouths.smile = smileGroup;

  // Signature Open `:3` Coral-Pink Tongue Smile!
  const laughGroup = new THREE.Group();
  laughGroup.visible = false;

  const openLipL = createEmbroideredStroke(
    [
      [-0.09, -0.184],
      [-0.054, -0.22],
      [-0.02, -0.215],
      [0.0, -0.19]
    ],
    mouthMat,
    0.0088,
    0.0082
  );
  const openLipR = createEmbroideredStroke(
    [
      [0.0, -0.19],
      [0.02, -0.215],
      [0.054, -0.22],
      [0.09, -0.184]
    ],
    mouthMat,
    0.0088,
    0.0082
  );

  const mouthDropCenter = evaluateMochiHeadPoint(0, Math.sin(-0.268), Math.cos(-0.268), new THREE.Vector3());
  const mouthDropNormal = evaluateMochiHeadNormal(0, Math.sin(-0.268), Math.cos(-0.268));

  const tongueOutline = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.024, 12, 16), mouthMat);
  tongueOutline.scale.set(1.0, 1.0, 0.34);
  tongueOutline.position.copy(mouthDropCenter).addScaledVector(mouthDropNormal, 0.0045);
  tongueOutline.lookAt(mouthDropCenter.clone().add(mouthDropNormal));

  const tonguePink = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.0275, 0.020, 12, 16),
    new THREE.MeshPhysicalMaterial({ color: '#f57684', roughness: 0.42, clearcoat: 0.25 })
  );
  tonguePink.scale.set(1.0, 1.0, 0.38);
  tonguePink.position.copy(mouthDropCenter).addScaledVector(mouthDropNormal, 0.0105);
  tonguePink.lookAt(mouthDropCenter.clone().add(mouthDropNormal));

  laughGroup.add(openLipL, openLipR, tongueOutline, tonguePink);
  headPivot.add(laughGroup);
  mouths.laugh = laughGroup;

  // Cute Sipping Mouth for Boba Tea
  const munchGroup = new THREE.Group();
  munchGroup.visible = false;
  const sipCenter = evaluateMochiHeadPoint(0, Math.sin(-0.225), Math.cos(-0.225), new THREE.Vector3());
  const sipNormal = evaluateMochiHeadNormal(0, Math.sin(-0.225), Math.cos(-0.225));
  const sipO = new THREE.Mesh(
    new THREE.SphereGeometry(0.026, 16, 14),
    new THREE.MeshStandardMaterial({ color: '#d96878', roughness: 0.55 })
  );
  sipO.scale.set(1.0, 0.95, 0.36);
  sipO.position.copy(sipCenter).addScaledVector(sipNormal, 0.0055);
  sipO.lookAt(sipCenter.clone().add(sipNormal));
  const sipRing = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.0065, 8, 20), mouthMat);
  sipRing.position.copy(sipCenter).addScaledVector(sipNormal, 0.0075);
  sipRing.lookAt(sipCenter.clone().add(sipNormal));
  munchGroup.add(sipO, sipRing);
  headPivot.add(munchGroup);
  mouths.munch = munchGroup;

  // 8. Large Soft Round Airbrushed Cheek Blushes
  const blushTex = createBlushTexture(blushInnerRgb, blushOuterRgb);
  const blushMat = new THREE.MeshBasicMaterial({
    map: blushTex,
    transparent: true,
    opacity: isYier ? 0.86 : 0.84,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1
  });

  const leftBlush = new THREE.Mesh(
    createConformalFacePatch({
      centerAzimuth: -0.62,
      centerElevation: -0.46,
      widthAngle: 0.48,
      heightAngle: 0.40,
      offset: 0.0045
    }),
    blushMat
  );
  const rightBlush = new THREE.Mesh(
    createConformalFacePatch({
      centerAzimuth: 0.62,
      centerElevation: -0.46,
      widthAngle: 0.48,
      heightAngle: 0.40,
      offset: 0.0045
    }),
    blushMat
  );
  leftBlush.renderOrder = 3;
  rightBlush.renderOrder = 3;
  headPivot.add(leftBlush, rightBlush);

  // 9. Optional Conformal Reference-Matched Accessories
  const accessoriesGroup = createReferenceAccessories({ isYier });
  bodyGroup.add(accessoriesGroup);
  let headAccessory = null;
  if (accessoriesGroup.userData.headAttachment) {
    headAccessory = accessoriesGroup.userData.headAttachment;
    headPivot.add(headAccessory);
  }

  return {
    id,
    name,
    isYier,
    root,
    bouncePivot,
    bodyGroup,
    neckPivot,
    headPivot,
    leftEarPivot,
    rightEarPivot,
    leftArmPivot,
    rightArmPivot,
    leftLegPivot,
    rightLegPivot,
    tailMesh,
    leftEye,
    rightEye,
    happyEyesGroup,
    sleepyEyesGroup,
    mouths,
    blushMat,
    baseBlushOpacity: isYier ? 0.86 : 0.84,
    heldProp,
    heldPinwheel,
    accessoriesGroup,
    headAccessory,
    baseScale: scale
  };
}

/**
 * Builds 一二 & 布布 with sleek, compact straight-sided marshmallow bodies & integrated legs!
 */
export function createYierAndBubu(furDensityMap) {
  const shared = createSharedBearResources(furDensityMap);

  const yier = buildBearCharacter({
    id: 'yier',
    name: '一二',
    isYier: true,
    scale: 0.99,
    furBaseHex: '#f6f2eb',
    furShadowHex: '#e6ddd1',
    furHighlightHex: '#fdfbf7',
    sheenHex: '#fff7ed',
    rimHex: '#fff6eb',
    rimStrength: 0.10,
    earBaseHex: '#38221b',
    earShadowHex: '#24140f',
    earSheenHex: '#7d5a4c',
    innerEarHex: null,
    darkFootTip: true,
    mouthHex: '#38221b',
    blushInnerRgb: [255, 162, 178],
    blushOuterRgb: [255, 198, 208],
    seed: 1024,
    shared
  });

  const bubu = buildBearCharacter({
    id: 'bubu',
    name: '布布',
    isYier: false,
    scale: 1.02,
    furBaseHex: '#c49578',
    furShadowHex: '#a6765a',
    furHighlightHex: '#dcb49a',
    sheenHex: '#f2d0b4',
    rimHex: '#f5d6bc',
    rimStrength: 0.18,
    earBaseHex: null,
    innerEarHex: '#472a1f',
    darkFootTip: false,
    mouthHex: '#38221b',
    blushInnerRgb: [252, 198, 114],
    blushOuterRgb: [254, 216, 146],
    seed: 2048,
    shared
  });

  yier.root.position.set(-0.56, 0, 0.06);
  yier.root.rotation.y = 0.22;

  bubu.root.position.set(0.56, 0, 0.02);
  bubu.root.rotation.y = -0.22;

  return { yier, bubu, shared };
}
