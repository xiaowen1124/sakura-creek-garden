import * as THREE from 'three';

/**
 * Creates a physically-based tactile short-pile velboa plush material
 * using Three.js Charlie Sheen + micro-fiber bump + soft Fresnel velvet rim lift.
 */
export function createPlushMaterial({
  color = '#faf6f0',
  sheenColor = '#fff7ee',
  rimColor = '#fffaf2',
  rimStrength = 0.22,
  textures,
  bumpScale = 0.012,
  roughness = 0.92
} = {}) {
  const mat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(color),
    map: textures?.map || null,
    bumpMap: textures?.bumpMap || null,
    bumpScale,
    roughnessMap: textures?.roughnessMap || null,
    roughness,
    metalness: 0.0,
    sheen: 1.0,
    sheenRoughness: 0.68,
    sheenColor: new THREE.Color(sheenColor),
    envMapIntensity: 0.72
  });

  // Subtle backlit subsurface / peach-fuzz velvet wrap enhancement
  const rimCol = new THREE.Color(rimColor);
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRimColor = { value: rimCol };
    shader.uniforms.uRimStrength = { value: rimStrength };

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
      uniform vec3 uRimColor;
      uniform float uRimStrength;`
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      // Soft backlit peach-fuzz rim scatter characteristic of real velboa plush toys
      float vDotN = clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);
      float plushRim = pow(1.0 - vDotN, 2.75);
      float upBias = clamp(normalize(normal).y * 0.45 + 0.65, 0.25, 1.0);
      outgoingLight += uRimColor * plushRim * uRimStrength * upBias;
      #include <opaque_fragment>
      `
    );
  };

  mat.customProgramCacheKey = () => `velboa-plush-${rimStrength.toFixed(2)}`;
  return mat;
}

/**
 * Wraps a base plush geometry with ultra-fine, soft short-pile velboa micro-fuzz shells.
 * Uses subtle grazing-angle peach-fuzz shells so silhouettes feel softly fuzzy like a real
 * collectible plush toy — never spiky, never harsh, zero Z-fighting.
 */
export function createPlushFuzzShells(geometry, {
  baseColor = '#faf6f0',
  tipColor = '#ffffff',
  furDensityMap,
  shellCount = 5,
  furLength = 0.015,
  densityScale = 14.0,
  opacity = 0.42
} = {}) {
  const group = new THREE.Group();
  group.name = 'PlushFuzzShells';

  const baseCol = new THREE.Color(baseColor);
  const tipCol = new THREE.Color(tipColor);

  for (let i = 1; i <= shellCount; i++) {
    const h = i / shellCount; // 0.2 -> 1.0
    const layerOffset = h * furLength;
    const layerColor = baseCol.clone().lerp(tipCol, h * 0.65);

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
      uniforms: {
        uDensityMap: { value: furDensityMap },
        uColor: { value: layerColor },
        uTipColor: { value: tipCol },
        uHeight: { value: h },
        uOffset: { value: layerOffset },
        uScale: { value: densityScale },
        uOpacity: { value: opacity * (1.0 - h * 0.62) },
        uSunDir: { value: new THREE.Vector3(0.55, 0.72, 0.42).normalize() },
        uAmbientTint: { value: new THREE.Color('#fff5ea') },
        uSunColor: { value: new THREE.Color('#fff4df') },
        uFogColor: { value: new THREE.Color('#c9d7ce') },
        uFogDensity: { value: 0.0145 }
      },
      vertexShader: /* glsl */ `
        uniform float uOffset;
        uniform float uHeight;
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        varying vec3 vViewDir;
        varying vec3 vWorldPos;

        void main() {
          vUv = uv;
          // Slight natural downward gravity comb of short velboa fibers
          vec3 comb = vec3(0.0, -0.18 * uHeight * uOffset, 0.0);
          vec3 displaced = position + normal * uOffset + comb;
          vec4 worldPos = modelMatrix * vec4(displaced, 1.0);
          vWorldPos = worldPos.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          vViewDir = normalize(cameraPosition - worldPos.xyz);
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uDensityMap;
        uniform vec3 uColor;
        uniform vec3 uTipColor;
        uniform float uHeight;
        uniform float uScale;
        uniform float uOpacity;
        uniform vec3 uSunDir;
        uniform vec3 uAmbientTint;
        uniform vec3 uSunColor;
        uniform vec3 uFogColor;
        uniform float uFogDensity;

        varying vec2 vUv;
        varying vec3 vWorldNormal;
        varying vec3 vViewDir;
        varying vec3 vWorldPos;

        void main() {
          vec3 N = normalize(vWorldNormal);
          vec3 V = normalize(vViewDir);

          // Sample dense micro-fiber height map
          vec2 fuv = vUv * uScale;
          float fiberH = texture2D(uDensityMap, fuv).r;

          // Smooth tapering fiber tip threshold (avoids hard binary pixel stair-stepping)
          float threshold = uHeight * 0.86;
          float fiberMask = smoothstep(threshold - 0.14, threshold + 0.06, fiberH);
          if (fiberMask < 0.04) discard;

          // Concentrate soft fuzz mainly along grazing silhouette edges so face stays super clean
          float ndv = clamp(dot(N, V), 0.0, 1.0);
          float rimFocus = mix(0.28, 1.0, pow(1.0 - ndv, 1.45));

          // Soft wrap lighting + sunlit translucent peach-fuzz backlit rim
          float ndl = dot(N, uSunDir) * 0.5 + 0.5;
          float backLight = pow(clamp(dot(-uSunDir, V), 0.0, 1.0), 2.2) * (1.0 - ndv);

          vec3 col = uColor * mix(uAmbientTint * 0.72, uSunColor * 1.08, ndl);
          col += uTipColor * backLight * 0.45;
          // Gentle AO darkening near fiber root, brightening at tips
          col *= mix(0.86, 1.06, uHeight);

          float distCam = length(cameraPosition - vWorldPos);
          float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * distCam * distCam);
          col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

          float alpha = fiberMask * rimFocus * uOpacity;
          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `
    });

    const shell = new THREE.Mesh(geometry, mat);
    shell.renderOrder = 2 + i;
    shell.castShadow = false;
    shell.receiveShadow = false;
    shell.userData.isFurShell = true;
    group.add(shell);
  }

  return group;
}

const _furCacheMap = new WeakMap();

/**
 * Updates light direction/color uniforms on all cached fur shells inside an Object3D tree
 * whenever the lighting mood (day / sunset / night) transitions (zero per-frame tree traverse!).
 */
export function updateFurShellLighting(root, sunDir, sunColor, ambientTint, fogColor = null, fogDensity = 0.0145) {
  let cached = _furCacheMap.get(root);
  if (!cached) {
    cached = [];
    root.traverse((obj) => {
      if (obj.userData?.isFurShell && obj.material?.uniforms) {
        cached.push(obj.material.uniforms);
      }
    });
    _furCacheMap.set(root, cached);
  }
  for (let i = 0; i < cached.length; i++) {
    const u = cached[i];
    u.uSunDir.value.copy(sunDir).normalize();
    u.uSunColor.value.copy(sunColor);
    u.uAmbientTint.value.copy(ambientTint);
    if (fogColor && u.uFogColor) {
      u.uFogColor.value.copy(fogColor);
      u.uFogDensity.value = fogDensity;
    }
  }
}
