import * as THREE from 'three';

// Shared uniforms updated every frame so every foliage, petal, and grass shader
// moves synchronously with the spring breeze and glows with sun/moon backlighting.
export function createFoliageUniforms() {
  return {
    uTime: { value: 0 },
    uWindStrength: { value: 1.0 },
    uSunDir: { value: new THREE.Vector3(0.55, 0.7, 0.42).normalize() },
    uSssColor: { value: new THREE.Color('#ffe8ee') },
    uSssStrength: { value: 0.55 },
  };
}

/**
 * Enhances a Three.js MeshStandardMaterial with:
 * - Organic multi-frequency world-space GPU wind sway & flutter
 * - View-dependent backlit subsurface scattering (SSS) for luminous petals & spring leaves
 * - Soft wrap lighting so dense blossom crowns & needle pads never suffer harsh flat card creases
 */
export function applyBotanicalShader(material, sharedUniforms, options = {}) {
  const {
    swayAmp = 0.08,
    flutterAmp = 0.032,
    swayFreq = 1.15,
    sssMult = 1.0,
    isGrass = false,
    alphaBoost = 0.12,
    keySuffix = 'foliage',
  } = options;

  material.customProgramCacheKey = () =>
    `botanical_${keySuffix}_${swayAmp}_${flutterAmp}_${isGrass ? 1 : 0}_${sssMult}`;

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sharedUniforms.uTime;
    shader.uniforms.uWindStrength = sharedUniforms.uWindStrength;
    shader.uniforms.uSunDir = sharedUniforms.uSunDir;
    shader.uniforms.uSssColor = sharedUniforms.uSssColor;
    shader.uniforms.uSssStrength = sharedUniforms.uSssStrength;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uWindStrength;
        varying vec3 vBotanicalWorldPos;
        varying float vBotanicalTip;
        `
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 botWorld = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          botWorld = instanceMatrix * botWorld;
        #endif
        botWorld = modelMatrix * botWorld;

        float tipMask = ${isGrass ? 'clamp(uv.y * uv.y, 0.0, 1.0)' : 'clamp(length(position.xy) * 0.85 + 0.25, 0.2, 1.2)'};
        vBotanicalTip = tipMask;

        float wind = uWindStrength;
        float gust = 0.65 + 0.35 * sin(uTime * 0.42 + botWorld.x * 0.18 + botWorld.z * 0.14);
        float wave1 = sin(uTime * ${swayFreq.toFixed(2)} + botWorld.x * 0.48 + botWorld.z * 0.36 + botWorld.y * 0.22);
        float wave2 = cos(uTime * ${(swayFreq * 2.15).toFixed(2)} + botWorld.x * 1.15 - botWorld.z * 0.92);
        float flutter = sin(uTime * ${(swayFreq * 3.8).toFixed(2)} + botWorld.x * 3.4 + botWorld.y * 2.9 + botWorld.z * 3.1);

        float dispX = (wave1 * ${swayAmp.toFixed(4)} + wave2 * ${(swayAmp * 0.35).toFixed(4)} + flutter * ${flutterAmp.toFixed(4)}) * wind * gust * tipMask;
        float dispZ = (wave2 * ${(swayAmp * 0.6).toFixed(4)} - flutter * ${(flutterAmp * 0.7).toFixed(4)}) * wind * gust * tipMask;
        float dispY = (wave1 * ${(swayAmp * 0.22).toFixed(4)} + flutter * ${(flutterAmp * 0.45).toFixed(4)}) * wind * tipMask;

        transformed.x += dispX;
        transformed.y += dispY;
        transformed.z += dispZ;
        vBotanicalWorldPos = botWorld.xyz + vec3(dispX, dispY, dispZ);
        `
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSunDir;
        uniform vec3 uSssColor;
        uniform float uSssStrength;
        varying vec3 vBotanicalWorldPos;
        varying float vBotanicalTip;
        `
      )
      .replace(
        '#include <alphatest_fragment>',
        `#ifdef USE_ALPHATEST
          // Preserve crisp foliage silhouette slightly against mipmap thinning
          diffuseColor.a = clamp(diffuseColor.a * ${(1.0 + alphaBoost).toFixed(2)}, 0.0, 1.0);
          if ( diffuseColor.a < alphaTest ) discard;
        #endif`
      )
      .replace(
        '#include <opaque_fragment>',
        `
        // Backlit Subsurface Scattering & Soft Canopy Wrap Glow (in linear HDR space before fog & tone mapping)
        vec3 viewDirW = normalize(cameraPosition - vBotanicalWorldPos);
        vec3 sDir = normalize(uSunDir);
        float backLight = pow(clamp(dot(viewDirW, -sDir), 0.0, 1.0), 2.4);
        float rimGlow = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 1.7) * 0.34;
        float sssFactor = (backLight * 0.78 + 0.14 + rimGlow) * uSssStrength * ${sssMult.toFixed(2)};
        outgoingLight += diffuseColor.rgb * uSssColor * sssFactor * 0.62;
        #include <opaque_fragment>
        `
      );
  };

  return material;
}
