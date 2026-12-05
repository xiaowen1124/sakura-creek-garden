import * as THREE from 'three';
import { createRng } from './layout.js';

// Generate a painterly high-resolution Ghibli-style volumetric cumulus puff texture (512x512)
// R = soft cloud body alpha/density, G = vertical top-lit height mask (0 bottom -> 1 sunlit billowy crown)
function createCloudPuffTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = createRng(4109);

  // Build layered billowy cotton lobes arranged in an authentic cumulus silhouette
  const lobes = [
    { x: 0.50, y: 0.44, rx: 0.28, ry: 0.24, bright: 1.0 },
    { x: 0.34, y: 0.52, rx: 0.24, ry: 0.20, bright: 0.92 },
    { x: 0.66, y: 0.52, rx: 0.25, ry: 0.20, bright: 0.94 },
    { x: 0.22, y: 0.60, rx: 0.19, ry: 0.14, bright: 0.80 },
    { x: 0.78, y: 0.59, rx: 0.19, ry: 0.14, bright: 0.82 },
    { x: 0.44, y: 0.35, rx: 0.20, ry: 0.18, bright: 1.0 },
    { x: 0.58, y: 0.38, rx: 0.19, ry: 0.16, bright: 0.98 },
    { x: 0.50, y: 0.58, rx: 0.34, ry: 0.15, bright: 0.76 },
  ];

  // Add subtle organic fringe puffs
  for (let i = 0; i < 12; i++) {
    const a = rng() * Math.PI * 2;
    const dist = 0.08 + rng() * 0.22;
    lobes.push({
      x: 0.5 + Math.cos(a) * dist * 1.25,
      y: 0.5 + Math.sin(a) * dist * 0.72,
      rx: 0.12 + rng() * 0.11,
      ry: 0.10 + rng() * 0.09,
      bright: 0.78 + (0.5 - Math.sin(a) * 0.35) * 0.24,
    });
  }

  for (const lb of lobes) {
    const px = lb.x * size;
    const py = lb.y * size;
    const r = lb.rx * size;
    ctx.save();
    ctx.translate(px, py);
    ctx.scale(1.0, lb.ry / lb.rx);
    const g = ctx.createRadialGradient(-r * 0.12, -r * 0.24, r * 0.06, 0, 0, r);
    const vTop = Math.round(Math.min(255, 236 + lb.bright * 19));
    const vMid = Math.round(Math.min(255, 204 + lb.bright * 40));
    g.addColorStop(0.0, `rgba(${vTop}, ${vTop}, ${vTop}, 0.78)`);
    g.addColorStop(0.46, `rgba(${vMid}, ${vMid}, ${vMid}, 0.56)`);
    g.addColorStop(0.76, `rgba(176, 186, 200, 0.22)`);
    g.addColorStop(1.0, `rgba(160, 172, 190, 0.0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const cloudVertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uWindSpeed;
  attribute vec3 aOffset;
  attribute vec2 aScale;
  attribute float aSeed;
  attribute float aThreshold;

  varying vec2 vUv;
  varying float vHeightShade;
  varying float vThreshold;
  varying vec3 vWorldPos;

  void main() {
    vUv = uv;
    vThreshold = aThreshold;

    // Smooth horizontal drift wrapping seamlessly across the expanded sky valley (-96..+96)
    float span = 192.0;
    float drift = aOffset.x + uTime * uWindSpeed * (0.45 + fract(aSeed * 3.17) * 0.45);
    float wrappedX = mod(drift + span * 0.5, span) - span * 0.5;
    float bobY = sin(uTime * 0.22 + aSeed * 6.28) * 0.28;

    vec3 centerWorld = vec3(wrappedX, aOffset.y + bobY, aOffset.z);

    // Camera-aligned billboard vectors (keeps full volumetric thickness from any orbit angle!)
    vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);

    // Slightly damp vertical tilt so clouds keep natural horizontal flat bases
    vec3 flatUp = normalize(mix(vec3(0.0, 1.0, 0.0), camUp, 0.35));

    vec3 worldPos = centerWorld
      + camRight * (position.x * aScale.x)
      + flatUp * (position.y * aScale.y);

    vWorldPos = worldPos;
    vHeightShade = clamp(uv.y, 0.0, 1.0);

    gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
  }
`;

const cloudFragmentShader = /* glsl */ `
  precision highp float;

  uniform sampler2D uMap;
  uniform vec3 uTopColor;
  uniform vec3 uBottomColor;
  uniform vec3 uRimColor;
  uniform vec3 uSunDir;
  uniform vec3 uFogColor;
  uniform float uOpacity;
  uniform float uCoverage;

  varying vec2 vUv;
  varying float vHeightShade;
  varying float vThreshold;
  varying vec3 vWorldPos;

  void main() {
    // Smooth per-cloud coverage reveal (clear sky shows light fair-weather clouds; cloudy/rain swells full deck)
    float covMask = smoothstep(vThreshold - 0.18, vThreshold + 0.14, uCoverage);
    if (covMask < 0.005) discard;

    vec4 tex = texture2D(uMap, vUv);
    if (tex.a < 0.02) discard;

    // Directional top-to-bottom painterly shading + sunlit silver-lining rim
    float topGrad = smoothstep(0.18, 0.86, vHeightShade * 0.72 + tex.r * 0.38);
    vec3 col = mix(uBottomColor, uTopColor, topGrad);

    vec3 viewDir = normalize(vWorldPos - cameraPosition);
    float sunAlign = pow(max(dot(viewDir, normalize(uSunDir)), 0.0), 4.0);
    float edgeMask = smoothstep(0.12, 0.48, tex.a) * (1.0 - smoothstep(0.48, 0.92, tex.a));
    col += uRimColor * (sunAlign * 0.42 + edgeMask * 0.24 * topGrad);

    // Gentle horizon atmospheric blend while keeping billowy cloud silhouettes crisp across expanded valley
    float horizFade = smoothstep(5.5, 14.5, vWorldPos.y);
    float distFade = 1.0 - smoothstep(98.0, 158.0, length(vWorldPos.xz));
    col = mix(uFogColor, col, clamp(0.72 + 0.28 * horizFade, 0.0, 1.0));

    float alpha = clamp(tex.a * 1.18, 0.0, 0.96) * uOpacity * covMask * distFade * (0.76 + 0.24 * horizFade);
    if (alpha < 0.008) discard;

    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function buildVolumetricClouds() {
  const rng = createRng(6208);
  const puffTex = createCloudPuffTexture();

  // Define 22 sculpted cloud formations positioned across the sky dome & valley backdrop
  // Thresholds < 0.52 appear in fair-weather Clear skies; 0.52..0.98 swell in Cloudy/Rain/Snow!
  const formations = [
    // Low-to-mid valley sky clouds clearly visible right inside the default 溪桥 & 全庭 sky window!
    { x: -12, y: 12.2, z: -50, scale: 0.95, puffs: 7, thresh: 0.08 },
    { x: 11, y: 13.8, z: -54, scale: 1.02, puffs: 7, thresh: 0.12 },
    { x: -1, y: 15.8, z: -58, scale: 1.15, puffs: 8, thresh: 0.16 },
    { x: -28, y: 13.2, z: -46, scale: 1.0, puffs: 6, thresh: 0.22 },
    { x: 28, y: 14.2, z: -48, scale: 1.05, puffs: 6, thresh: 0.26 },
    { x: -6, y: 19.5, z: -44, scale: 1.12, puffs: 7, thresh: 0.32 },
    { x: 18, y: 20.5, z: -38, scale: 0.96, puffs: 6, thresh: 0.36 },
    { x: -22, y: 22.0, z: -32, scale: 0.94, puffs: 6, thresh: 0.40 },
    { x: 44, y: 16.5, z: -52, scale: 1.15, puffs: 6, thresh: 0.45 },
    // Additional fuller billowy cloud decks that swell smoothly in Cloudy / Rain / Snow modes
    { x: -42, y: 16.5, z: -54, scale: 1.25, puffs: 7, thresh: 0.54 },
    { x: -7, y: 14.2, z: -40, scale: 1.15, puffs: 8, thresh: 0.58 },
    { x: 12, y: 15.2, z: -36, scale: 1.12, puffs: 7, thresh: 0.62 },
    { x: -24, y: 16.0, z: -36, scale: 1.18, puffs: 7, thresh: 0.66 },
    { x: 26, y: 17.5, z: -38, scale: 1.22, puffs: 7, thresh: 0.70 },
    { x: 0, y: 21.0, z: -22, scale: 1.28, puffs: 8, thresh: 0.74 },
    { x: -16, y: 22.0, z: -14, scale: 1.20, puffs: 7, thresh: 0.78 },
    { x: 18, y: 22.5, z: -12, scale: 1.20, puffs: 7, thresh: 0.82 },
    { x: -6, y: 26.0, z: 8, scale: 1.30, puffs: 7, thresh: 0.86 },
    { x: 18, y: 25.0, z: 16, scale: 1.26, puffs: 6, thresh: 0.89 },
    { x: -26, y: 24.5, z: 14, scale: 1.24, puffs: 6, thresh: 0.91 },
    { x: 52, y: 17.5, z: -26, scale: 1.22, puffs: 6, thresh: 0.60 },
    { x: -52, y: 17.5, z: -28, scale: 1.22, puffs: 6, thresh: 0.64 },
    // Expanded outer-meadow cloud cover over distant vegetable garden, playground, house & orchard
    { x: -46, y: 20.5, z: -6, scale: 1.28, puffs: 6, thresh: 0.56 },
    { x: 46, y: 20.0, z: -4, scale: 1.26, puffs: 6, thresh: 0.58 },
    { x: -44, y: 22.5, z: 18, scale: 1.25, puffs: 6, thresh: 0.72 },
    { x: 44, y: 22.0, z: 18, scale: 1.25, puffs: 6, thresh: 0.74 },
    { x: -16, y: 23.0, z: -38, scale: 1.32, puffs: 7, thresh: 0.68 },
    { x: 18, y: 23.5, z: -42, scale: 1.32, puffs: 7, thresh: 0.70 },
  ];

  // Expand formations into layered overlapping volumetric cloud puffs
  const puffList = [];
  for (const f of formations) {
    const seed = rng();
    for (let p = 0; p < f.puffs; p++) {
      const frac = f.puffs > 1 ? (p / (f.puffs - 1)) * 2 - 1 : 0; // -1..1 horizontally
      const arch = 1 - frac * frac * 0.65;
      const ox = f.x + frac * 6.8 * f.scale + (rng() - 0.5) * 2.2 * f.scale;
      const oy = f.y + (arch * 1.85 + (rng() - 0.5) * 1.1) * f.scale;
      const oz = f.z + (rng() - 0.5) * 3.8 * f.scale;
      const w = (9.5 + arch * 5.2 + rng() * 3.5) * f.scale;
      const h = (4.6 + arch * 2.8 + rng() * 1.6) * f.scale;
      puffList.push({ ox, oy, oz, w, h, seed, thresh: f.thresh });
    }
  }

  // Sort back-to-front roughly by Z for clean blended painterly depth
  puffList.sort((a, b) => a.oz - b.oz);

  const baseQuad = new THREE.PlaneGeometry(1, 1);
  const instGeo = new THREE.InstancedBufferGeometry();
  instGeo.index = baseQuad.index;
  instGeo.attributes.position = baseQuad.attributes.position;
  instGeo.attributes.uv = baseQuad.attributes.uv;

  const count = puffList.length;
  const offsets = new Float32Array(count * 3);
  const scales = new Float32Array(count * 2);
  const seeds = new Float32Array(count);
  const thresholds = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const pf = puffList[i];
    offsets[i * 3] = pf.ox;
    offsets[i * 3 + 1] = pf.oy;
    offsets[i * 3 + 2] = pf.oz;
    scales[i * 2] = pf.w;
    scales[i * 2 + 1] = pf.h;
    seeds[i] = pf.seed;
    thresholds[i] = pf.thresh;
  }

  instGeo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(offsets, 3));
  instGeo.setAttribute('aScale', new THREE.InstancedBufferAttribute(scales, 2));
  instGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));
  instGeo.setAttribute('aThreshold', new THREE.InstancedBufferAttribute(thresholds, 1));
  instGeo.instanceCount = count;

  const uniforms = {
    uMap: { value: puffTex },
    uTime: { value: 0 },
    uWindSpeed: { value: 0.55 },
    uTopColor: { value: new THREE.Color('#fbf7ee') },
    uBottomColor: { value: new THREE.Color('#b7c2c4') },
    uRimColor: { value: new THREE.Color('#fff4db') },
    uSunDir: { value: new THREE.Vector3(0.55, 0.7, 0.42).normalize() },
    uFogColor: { value: new THREE.Color('#cfd8cb') },
    uOpacity: { value: 0.65 },
    uCoverage: { value: 0.55 },
  };

  const mat = new THREE.ShaderMaterial({
    vertexShader: cloudVertexShader,
    fragmentShader: cloudFragmentShader,
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.Mesh(instGeo, mat);
  mesh.name = 'VolumetricClouds';
  mesh.frustumCulled = false;
  mesh.renderOrder = 0;

  return { mesh, uniforms };
}
