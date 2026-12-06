import * as THREE from 'three';

/**
 * Safely merges an array of BufferGeometries that share identical attribute presence
 * (position, normal, optional uv, optional color) into a single indexed BufferGeometry.
 */
function mergeCompatibleGeos(geos) {
  let hasNormal = true;
  let hasUv = true;
  let hasColor = true;
  for (const g of geos) {
    if (!g.attributes.normal) hasNormal = false;
    if (!g.attributes.uv) hasUv = false;
    if (!g.attributes.color) hasColor = false;
  }

  let totalVerts = 0;
  let totalIndices = 0;
  for (const g of geos) {
    const vc = g.attributes.position.count;
    totalVerts += vc;
    totalIndices += g.index ? g.index.count : vc;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = hasNormal ? new Float32Array(totalVerts * 3) : null;
  const uvs = hasUv ? new Float32Array(totalVerts * 2) : null;
  const colors = hasColor ? new Float32Array(totalVerts * 3) : null;
  const indices = totalVerts > 65535 ? new Uint32Array(totalIndices) : new Uint16Array(totalIndices);

  let vOffset = 0;
  let iOffset = 0;
  for (const g of geos) {
    const pos = g.attributes.position;
    positions.set(pos.array, vOffset * 3);
    if (hasNormal) normals.set(g.attributes.normal.array, vOffset * 3);
    if (hasUv) uvs.set(g.attributes.uv.array, vOffset * 2);
    if (hasColor) colors.set(g.attributes.color.array, vOffset * 3);

    if (g.index) {
      const idx = g.index.array;
      for (let k = 0; k < idx.length; k++) indices[iOffset + k] = idx[k] + vOffset;
      iOffset += idx.length;
    } else {
      for (let k = 0; k < pos.count; k++) indices[iOffset + k] = k + vOffset;
      iOffset += pos.count;
    }
    vOffset += pos.count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  if (hasNormal) merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  if (hasUv) merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  if (hasColor) merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  return merged;
}

/**
 * Losslessly batches static THREE.Mesh children under `container` that share the exact same
 * Material instance & shadow flags into single merged BufferGeometries (drastically cutting Draw Calls).
 *
 * Rules:
 * - Skips any subtree with `userData.noMerge === true` (animated doors, swings, carousels, hit targets).
 * - Skips InstancedMesh, SkinnedMesh, Line, Points, Sprite, and multi-material meshes.
 * - Preserves exact local transforms, UVs, normals, vertex colors, materials, and shadow flags.
 */
export function batchStaticMeshes(container, { disableShadow = false } = {}) {
  container.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(container.matrixWorld).invert();
  const relMatrix = new THREE.Matrix4();

  const buckets = new Map();
  const toRemove = [];

  const walk = (node) => {
    if (node.userData?.noMerge) return;

    // Copy children list since we won't mutate during traversal
    for (let i = 0; i < node.children.length; i++) {
      const child = node.children[i];
      if (child.userData?.noMerge) continue;

      if (
        child.isMesh &&
        !child.isInstancedMesh &&
        !child.isSkinnedMesh &&
        child.geometry &&
        child.material &&
        !Array.isArray(child.material) &&
        child.children.length === 0
      ) {
        const geo = child.geometry;
        if (!geo.attributes?.position) continue;
        // Skip geometries with negative determinant scale (flipped winding) to stay 100% artifact-free
        relMatrix.multiplyMatrices(invRoot, child.matrixWorld);
        if (relMatrix.determinant() <= 0) continue;

        const cast = disableShadow ? false : Boolean(child.castShadow);
        const recv = Boolean(child.receiveShadow);
        const hasUv = geo.attributes.uv ? 1 : 0;
        const hasNorm = geo.attributes.normal ? 1 : 0;
        const hasCol = geo.attributes.color ? 1 : 0;
        const matKey = child.material.uuid;
        const bucketKey = `${matKey}_${cast ? 1 : 0}_${recv ? 1 : 0}_${hasUv}${hasNorm}${hasCol}`;

        let bucket = buckets.get(bucketKey);
        if (!bucket) {
          bucket = {
            material: child.material,
            castShadow: cast,
            receiveShadow: recv,
            meshes: [],
          };
          buckets.set(bucketKey, bucket);
        }
        bucket.meshes.push({ mesh: child, matrix: relMatrix.clone() });
      } else {
        walk(child);
      }
    }
  };

  walk(container);

  for (const bucket of buckets.values()) {
    // Only merge buckets with 2+ meshes to avoid pointless cloning of singletons
    if (bucket.meshes.length < 2) {
      if (disableShadow && bucket.meshes.length === 1) {
        bucket.meshes[0].mesh.castShadow = false;
      }
      continue;
    }

    const bakedGeos = [];
    for (const entry of bucket.meshes) {
      const cloned = entry.mesh.geometry.clone();
      cloned.applyMatrix4(entry.matrix);
      bakedGeos.push(cloned);
      toRemove.push(entry.mesh);
    }

    const mergedGeo = mergeCompatibleGeos(bakedGeos);
    const mergedMesh = new THREE.Mesh(mergedGeo, bucket.material);
    mergedMesh.castShadow = bucket.castShadow;
    mergedMesh.receiveShadow = bucket.receiveShadow;
    mergedMesh.name = `Batched_${bucket.material.type}`;
    container.add(mergedMesh);
  }

  for (const m of toRemove) {
    if (m.parent) m.parent.remove(m);
  }
}
