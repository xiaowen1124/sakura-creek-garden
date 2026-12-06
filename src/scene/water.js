import * as THREE from 'three';
import { WATER_Y, getCreekCenterX, getCreekHalfWidth } from './layout.js';

const MAX_RIPPLES = 8;

const waterVertexShader = /* glsl */ `
  uniform mat4 uTextureMatrix;
  varying vec4 vReflCoord;
  varying vec3 vWorldPos;
  varying vec2 vUv;
  varying float vBankEdge;

  attribute float aBankEdge;

  void main() {
    vUv = uv;
    vBankEdge = aBankEdge;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vReflCoord = uTextureMatrix * worldPos;
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const waterFragmentShader = /* glsl */ `
  precision highp float;

  uniform sampler2D uReflectionMap;
  uniform float uTime;
  uniform float uWindStrength;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uDeepColor;
  uniform vec3 uShallowColor;
  uniform vec3 uSpecColor;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uReflectStrength;
  uniform float uRainStrength;
  uniform vec4 uRipples[${MAX_RIPPLES}]; // xy = world pos, z = startTime, w = amplitude

  varying vec4 vReflCoord;
  varying vec3 vWorldPos;
  varying vec2 vUv;
  varying float vBankEdge;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 3; i++) {
      v += a * vnoise(p);
      p = rot * p * 2.05;
      a *= 0.5;
    }
    return v;
  }

  // Procedural tiled multi-ring raindrop ripples dimpling the creek surface in rainy weather
  float rainRippleLayer(vec2 xz, float scale, float speed) {
    vec2 g = xz * scale;
    vec2 cell = floor(g);
    vec2 f = fract(g);
    float h = hash(cell);
    float t = fract(uTime * speed + h * 7.13);
    vec2 center = vec2(0.22 + 0.56 * hash(cell + 19.3), 0.22 + 0.56 * hash(cell + 47.1));
    float d = length(f - center);
    float radius = t * 0.44;
    float ring = exp(-abs(d - radius) * 26.0) * (1.0 - t) * smoothstep(0.0, 0.08, t);
    return sin((d - radius) * 38.0) * ring;
  }

  // Compute flowing stream wave height + interactive click ripples + raindrop dimples
  float waterHeight(vec2 xz) {
    float flowSpeed = 0.42 + uWindStrength * 0.14;
    // Flow moves from -z toward +z (downstream toward viewer)
    vec2 p1 = xz * vec2(1.35, 0.92) + vec2(0.0, -uTime * flowSpeed);
    vec2 p2 = xz * vec2(2.35, 1.85) + vec2(uTime * 0.18, -uTime * flowSpeed * 1.45);
    float w = (fbm(p1) - 0.5) * 0.055 + (fbm(p2) - 0.5) * 0.026;
    w += sin(xz.x * 2.9 - xz.y * 1.6 + uTime * 1.6) * 0.008;

    // Dense overlapping raindrop ripples across the stream when raining (2 tuned layers for crisp look + fast GPU!)
    if (uRainStrength > 0.01) {
      float r1 = rainRippleLayer(xz, 0.98, 0.94);
      float r2 = rainRippleLayer(xz + vec2(3.7, 5.1), 1.56, 1.24);
      w += (r1 + r2 * 0.82) * uRainStrength * 0.036;
    }

    // Expanding concentric interactive ripples
    for (int i = 0; i < ${MAX_RIPPLES}; i++) {
      vec4 rp = uRipples[i];
      if (rp.w > 0.001) {
        float age = uTime - rp.z;
        if (age > 0.0 && age < 4.5) {
          float dist = length(xz - rp.xy);
          float front = age * 1.65;
          float env = exp(-abs(dist - front) * 2.8) * exp(-age * 0.72) * rp.w;
          w += sin((dist - front) * 14.0) * env * 0.085;
        }
      }
    }
    return w;
  }

  void main() {
    vec2 xz = vWorldPos.xz;
    float eps = 0.045;
    float hC = waterHeight(xz);
    float hX = waterHeight(xz + vec2(eps, 0.0));
    float hZ = waterHeight(xz + vec2(0.0, eps));

    vec3 N = normalize(vec3(hC - hX, eps * 0.85, hC - hZ));
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uSunDir);

    // Physically inspired Fresnel (clear looking down at koi/pebbles, mirror-like at grazing angles)
    float NdotV = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = 0.06 + 0.88 * pow(1.0 - NdotV, 3.3);

    // Sample real-time planar reflection map with wave-distorted UVs
    vec2 reflUv = vReflCoord.xy / max(0.0001, vReflCoord.w);
    vec2 distort = N.xz * (0.042 + 0.022 * uWindStrength);
    vec2 sampleUv = clamp(reflUv + distort, vec2(0.004), vec2(0.996));
    vec3 reflCol = texture2D(uReflectionMap, sampleUv).rgb;

    // Water volume absorption color: shallow jade edges, deeper serene channel
    float centerFactor = smoothstep(0.0, 0.55, vBankEdge);
    vec3 waterBody = mix(uShallowColor, uDeepColor, centerFactor);

    // Blend reflection & water body via Fresnel
    vec3 col = mix(waterBody, reflCol * 0.96, clamp(fresnel * uReflectStrength, 0.08, 0.92));

    // Crisp sun/moon sparkle specular glints
    vec3 H = normalize(L + V);
    float specWide = pow(max(dot(N, H), 0.0), 48.0) * 0.28;
    float specSharp = pow(max(dot(N, H), 0.0), 320.0) * 1.45;
    col += uSpecColor * (specWide + specSharp);

    // Subtle organic foam/meniscus wisps along creek banks
    float foamNoise = fbm(xz * 4.5 + vec2(0.0, -uTime * 0.42));
    float bankFoam = (1.0 - smoothstep(0.03, 0.11, vBankEdge)) * smoothstep(0.62, 0.86, foamNoise);
    float currentFoam = smoothstep(0.75, 0.92, fbm(xz * vec2(2.8, 0.85) + vec2(0.0, -uTime * 0.62))) * 0.07;
    col = mix(col, mix(uSpecColor, vec3(0.95, 0.96, 0.93), 0.55), clamp(bankFoam * 0.18 + currentFoam, 0.0, 0.24));

    // Soft upstream distance fade so water dissolves seamlessly into valley mist
    float upstreamFade = smoothstep(-34.0, -21.0, vWorldPos.z);

    // Exponential squared fog matching Three.js FogExp2
    float distCam = length(cameraPosition - vWorldPos);
    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * distCam * distCam);
    col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

    // Transparent enough to admire swimming koi & river pebbles when looking down
    float edgeFeather = smoothstep(0.0, 0.22, vBankEdge);
    float alpha = mix(0.42, 0.88, fresnel) * mix(0.62, 1.0, centerFactor) * edgeFeather * upstreamFade;

    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createCreekWater(renderer) {
  // Build custom curved ribbon geometry following the creek centerline cleanly
  const lenSegs = 128;
  const widSegs = 18;
  const zMin = -35;
  const zMax = 25;

  const geo = new THREE.BufferGeometry();
  const verts = [];
  const uvs = [];
  const bankEdges = [];
  const indices = [];

  for (let iz = 0; iz <= lenSegs; iz++) {
    const v = iz / lenSegs;
    const z = zMin + v * (zMax - zMin);
    const cx = getCreekCenterX(z);
    // Extend slightly beyond analytical bank edge so water tucks invisibly beneath mossy banks
    const hw = getCreekHalfWidth(z) + 0.55;
    for (let ix = 0; ix <= widSegs; ix++) {
      const u = ix / widSegs;
      const x = cx + (u * 2 - 1) * hw;
      verts.push(x, WATER_Y, z);
      uvs.push(u, v * 8.0);
      // 0 at outer ribbon rim, 1 at channel center
      const edge = 1.0 - Math.abs(u * 2 - 1);
      bankEdges.push(edge);
    }
  }

  for (let iz = 0; iz < lenSegs; iz++) {
    for (let ix = 0; ix < widSegs; ix++) {
      const a = iz * (widSegs + 1) + ix;
      const b = a + 1;
      const c = a + (widSegs + 1);
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('aBankEdge', new THREE.Float32BufferAttribute(bankEdges, 1));
  geo.setIndex(indices);

  // Real-time planar reflection render target (512x512 wavy-distorted reflection cuts GPU fill-rate by 56%!)
  const reflSize = 512;
  const renderTarget = new THREE.WebGLRenderTarget(reflSize, reflSize, {
    type: THREE.UnsignedByteType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
    stencilBuffer: false,
  });

  const ripples = Array.from({ length: MAX_RIPPLES }, () => new THREE.Vector4(0, 0, -100, 0));
  let rippleCursor = 0;

  const textureMatrix = new THREE.Matrix4();
  const uniforms = {
    uReflectionMap: { value: renderTarget.texture },
    uTextureMatrix: { value: textureMatrix },
    uTime: { value: 0 },
    uWindStrength: { value: 1.0 },
    uSunDir: { value: new THREE.Vector3(0.55, 0.7, 0.42).normalize() },
    uSunColor: { value: new THREE.Color('#fff3d6') },
    uDeepColor: { value: new THREE.Color('#284546') },
    uShallowColor: { value: new THREE.Color('#6c8d7e') },
    uSpecColor: { value: new THREE.Color('#fff6e0') },
    uFogColor: { value: new THREE.Color('#cfd8cb') },
    uFogDensity: { value: 0.0155 },
    uReflectStrength: { value: 1.08 },
    uRainStrength: { value: 0.0 },
    uRipples: { value: ripples },
  };

  const mat = new THREE.ShaderMaterial({
    vertexShader: waterVertexShader,
    fragmentShader: waterFragmentShader,
    uniforms,
    transparent: true,
    depthWrite: false,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'CreekWater';
  mesh.renderOrder = 2;

  // Virtual camera & oblique clip-plane helpers for crisp planar reflections (mirrors Three.js Reflector)
  const virtualCamera = new THREE.PerspectiveCamera();
  const reflectorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -WATER_Y);
  const normal = new THREE.Vector3(0, 1, 0);
  const reflectorWorldPos = new THREE.Vector3(0, WATER_Y, 0);
  const cameraWorldPos = new THREE.Vector3();
  const rotationMatrix = new THREE.Matrix4();
  const lookAtPosition = new THREE.Vector3(0, 0, -1);
  const clipPlane = new THREE.Vector4();
  const view = new THREE.Vector3();
  const target = new THREE.Vector3();
  const q = new THREE.Vector4();
  const frustum = new THREE.Frustum();
  const projScreenMat = new THREE.Matrix4();
  const waterBounds = new THREE.Box3(
    new THREE.Vector3(-11.0, WATER_Y - 0.5, -36.0),
    new THREE.Vector3(7.0, WATER_Y + 0.5, 26.0)
  );
  let reflFrame = 0;

  function updateReflection(scene, camera, hideObjects = null, forceUpdate = false) {
    cameraWorldPos.setFromMatrixPosition(camera.matrixWorld);
    if (cameraWorldPos.y <= WATER_Y + 0.05) return false;

    // Skip reflection pass completely when the creek is outside the camera frustum (e.g. house, playground, veg garden!)
    projScreenMat.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(projScreenMat);
    if (!frustum.intersectsBox(waterBounds)) return false;

    // Update wavy water reflection at half-rate (30Hz) unless forced on initial frame / fast camera fly
    reflFrame++;
    if (!forceUpdate && (reflFrame & 1) === 1) return false;

    view.subVectors(reflectorWorldPos, cameraWorldPos);
    view.reflect(normal).negate();
    view.add(reflectorWorldPos);

    rotationMatrix.extractRotation(camera.matrixWorld);
    lookAtPosition.set(0, 0, -1);
    lookAtPosition.applyMatrix4(rotationMatrix);
    lookAtPosition.add(cameraWorldPos);

    target.subVectors(reflectorWorldPos, lookAtPosition);
    target.reflect(normal).negate();
    target.add(reflectorWorldPos);

    virtualCamera.position.copy(view);
    virtualCamera.up.set(0, 1, 0);
    virtualCamera.up.applyMatrix4(rotationMatrix);
    virtualCamera.up.reflect(normal);
    virtualCamera.lookAt(target);
    virtualCamera.fov = camera.fov;
    virtualCamera.aspect = camera.aspect;
    virtualCamera.near = camera.near;
    virtualCamera.far = camera.far;
    virtualCamera.updateMatrixWorld();
    virtualCamera.projectionMatrix.copy(camera.projectionMatrix);

    // Update projective texture matrix
    textureMatrix.set(
      0.5, 0.0, 0.0, 0.5,
      0.0, 0.5, 0.0, 0.5,
      0.0, 0.0, 0.5, 0.5,
      0.0, 0.0, 0.0, 1.0
    );
    textureMatrix.multiply(virtualCamera.projectionMatrix);
    textureMatrix.multiply(virtualCamera.matrixWorldInverse);

    // Oblique near-plane clipping so underwater pebbles never poke into the reflection
    reflectorPlane.set(normal, -WATER_Y);
    reflectorPlane.applyMatrix4(virtualCamera.matrixWorldInverse);
    clipPlane.set(
      reflectorPlane.normal.x,
      reflectorPlane.normal.y,
      reflectorPlane.normal.z,
      reflectorPlane.constant - 0.02
    );

    const proj = virtualCamera.projectionMatrix;
    q.x = (Math.sign(clipPlane.x) + proj.elements[8]) / proj.elements[0];
    q.y = (Math.sign(clipPlane.y) + proj.elements[9]) / proj.elements[5];
    q.z = -1.0;
    q.w = (1.0 + proj.elements[10]) / proj.elements[14];
    clipPlane.multiplyScalar(2.0 / clipPlane.dot(q));
    proj.elements[2] = clipPlane.x;
    proj.elements[6] = clipPlane.y;
    proj.elements[10] = clipPlane.z + 1.0;
    proj.elements[14] = clipPlane.w;

    const prevTarget = renderer.getRenderTarget();
    const prevShadowAuto = renderer.shadowMap.autoUpdate;
    const prevShadowNeeds = renderer.shadowMap.needsUpdate;
    const prevToneMapping = renderer.toneMapping;

    // Temporarily hide distant/micro/transparent objects invisible in wavy creek reflections
    const savedVis = [];
    if (hideObjects && hideObjects.length > 0) {
      for (let i = 0; i < hideObjects.length; i++) {
        const obj = hideObjects[i];
        if (obj) {
          savedVis.push(obj.visible);
          obj.visible = false;
        } else {
          savedVis.push(false);
        }
      }
    }

    mesh.visible = false;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = false;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setRenderTarget(renderTarget);
    renderer.clear();
    renderer.render(scene, virtualCamera);

    mesh.visible = true;
    if (hideObjects && hideObjects.length > 0) {
      for (let i = 0; i < hideObjects.length; i++) {
        if (hideObjects[i]) hideObjects[i].visible = savedVis[i];
      }
    }
    renderer.shadowMap.autoUpdate = prevShadowAuto;
    renderer.shadowMap.needsUpdate = prevShadowNeeds;
    renderer.toneMapping = prevToneMapping;
    renderer.setRenderTarget(prevTarget);
    return true;
  }

  function addRipple(x, z, amplitude = 1.0) {
    ripples[rippleCursor].set(x, z, uniforms.uTime.value, amplitude);
    rippleCursor = (rippleCursor + 1) % MAX_RIPPLES;
  }

  return {
    mesh,
    uniforms,
    updateReflection,
    addRipple,
    dispose() {
      geo.dispose();
      mat.dispose();
      renderTarget.dispose();
    },
  };
}
