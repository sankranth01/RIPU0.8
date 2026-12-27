import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MaterialBank } from './textures';
import { ArmorTier, BlockType, ResourceType, SwordTier, TEAM_CONFIGS, TeamId } from './types';
import { ArenaProp, IslandColliderGroup, PropKind } from './world';

export function enableFrustumCulling(root: THREE.Object3D) {
  root.traverse((obj) => {
    obj.frustumCulled = true;
  });
}

export const BLOCK_SIMPLE_COLORS: Record<BlockType, number> = {
  grass: 0x56ae48,
  dirt: 0x7e583c,
  stone: 0x8490a0,
  cobble: 0x7e8896,
  deepslate: 0x384254,
  wood_log: 0x6a482c,
  planks: 0xb4864e,
  endstone: 0xdad6a8,
  obsidian: 0x2a1c42,
  wool_red: 0xe03a40,
  wool_blue: 0x307cf2,
  wool_yellow: 0xecbc24,
  wool_green: 0x2ac662,
  forge_plate: 0x525a6a,
  gold_block: 0xd9a423,
  diamond_block: 0x2ec4e8,
  emerald_block: 0x22b862,
  glass_trim: 0xe0f2fe,
  lantern: 0xffcb6b,
  bed_red: 0xe03a40,
  bed_blue: 0x307cf2,
  bed_yellow: 0xecbc24,
  bed_green: 0x2ac662,
};

function makeColoredWorldBoxGeometry(
  sx: number,
  sy: number,
  sz: number,
  cx: number,
  cy: number,
  cz: number,
  colorHex: number,
  shadeMult = 1.0,
): THREE.BufferGeometry {
  const raw = new THREE.BoxGeometry(sx, sy, sz);
  const geo = raw.index ? raw.toNonIndexed() : raw;
  if (raw !== geo) raw.dispose();

  const uv = geo.getAttribute('uv');
  // Non-indexed BoxGeometry: 6 faces * 6 vertices = 36 vertices
  // 0..5: +X, 6..11: -X, 12..17: +Y, 18..23: -Y, 24..29: +Z, 30..35: -Z
  for (let i = 0; i < 12; i++) {
    uv.setXY(i, uv.getX(i) * sz, uv.getY(i) * sy);
  }
  for (let i = 12; i < 24; i++) {
    uv.setXY(i, uv.getX(i) * sx, uv.getY(i) * sz);
  }
  for (let i = 24; i < 36; i++) {
    uv.setXY(i, uv.getX(i) * sx, uv.getY(i) * sy);
  }
  uv.needsUpdate = true;

  const pos = geo.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  _c.setHex(colorHex);
  for (let v = 0; v < pos.count; v++) {
    // Face-directional ambient shading (+Y bright, -Y dark, sides balanced)
    const faceMult = v >= 12 && v < 18 ? 1.05 : v >= 18 && v < 24 ? 0.68 : v < 12 ? 0.92 : 0.96;
    const m = shadeMult * faceMult;
    colors[v * 3] = Math.min(1, _c.r * m);
    colors[v * 3 + 1] = Math.min(1, _c.g * m);
    colors[v * 3 + 2] = Math.min(1, _c.b * m);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.translate(cx, cy, cz);
  return geo;
}

function makeTopSlabGeometry(sx: number, sy: number, sz: number, cx: number, cy: number, cz: number): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(sx, sy, sz);
  const uv = geo.getAttribute('uv');
  // Compensate side face UVs so texture with repeat(sx, sz) renders 1:1 block pixels on top AND sides
  for (let i = 0; i < 8; i++) {
    uv.setXY(i, uv.getX(i) * (sz / sx), uv.getY(i) * (sy / sz));
  }
  for (let i = 16; i < 24; i++) {
    uv.setXY(i, uv.getX(i), uv.getY(i) * (sy / sz));
  }
  uv.needsUpdate = true;
  geo.translate(cx, cy, cz);
  return geo;
}

function buildMinorPropTemplateParts(kind: PropKind, teamColorHex: number): THREE.BufferGeometry[] {
  if (kind === 'rock') {
    return [
      makeColoredWorldBoxGeometry(1.5, 0.85, 1.3, 0, 0.425, 0, 0x768292, 0.95),
      makeColoredWorldBoxGeometry(0.85, 1.15, 0.85, 0.35, 0.575, 0.18, 0x636f80, 0.95),
      makeColoredWorldBoxGeometry(0.95, 0.55, 0.85, -0.5, 0.275, -0.35, 0x8592a2, 0.96),
      makeColoredWorldBoxGeometry(1.1, 0.16, 0.9, -0.05, 0.92, 0.02, 0x4c9e3f, 1.02),
    ];
  }
  if (kind === 'chest') {
    return [
      makeColoredWorldBoxGeometry(1.12, 0.72, 0.82, 0, 0.36, 0, 0xa8763c, 1.0),
      makeColoredWorldBoxGeometry(1.16, 0.18, 0.86, 0, 0.68, 0, 0x384254, 0.95),
      makeColoredWorldBoxGeometry(1.06, 0.2, 0.76, 0, 0.82, 0, 0xb88446, 1.02),
      makeColoredWorldBoxGeometry(0.24, 0.26, 0.12, 0, 0.64, 0.43, 0xf2c15a, 1.05),
    ];
  }
  if (kind === 'banner') {
    return [
      makeColoredWorldBoxGeometry(0.18, 3.6, 0.18, 0, 1.8, 0, 0x9a754c, 1.0),
      makeColoredWorldBoxGeometry(1.15, 0.14, 0.16, 0, 3.42, 0.08, 0xf2c15a, 1.04),
      makeColoredWorldBoxGeometry(0.28, 0.28, 0.28, 0, 3.74, 0, 0xf7cf47, 1.06),
      makeColoredWorldBoxGeometry(0.92, 1.75, 0.12, 0, 2.48, 0.16, teamColorHex, 1.0),
    ];
  }
  // moss
  return [
    makeColoredWorldBoxGeometry(1.6, 0.06, 1.3, 0, 0.03, 0, 0x459438, 1.0),
    makeColoredWorldBoxGeometry(0.9, 0.08, 0.8, 0.22, 0.04, -0.14, 0x5eb84b, 1.03),
  ];
}

/**
 * Builds each island from just 2 draw calls (1 cached tiled top slab + 1 merged BufferGeometry of all stepped undersides,
 * temple pavilion, stairs, forge pits, bunkers, shop stalls, rim parapets & minor static props),
 * plus 1 global merged beacon/lantern Mesh across the whole arena.
 */
export function buildArenaIslandMeshes(
  colliders: IslandColliderGroup[],
  minorProps: ArenaProp[],
  materials: MaterialBank,
): { groups: THREE.Group[]; beaconMesh: THREE.Mesh | null; disposables: THREE.BufferGeometry[] } {
  const groups: THREE.Group[] = [];
  const disposables: THREE.BufferGeometry[] = [];
  const globalBeaconParts: THREE.BufferGeometry[] = [];

  const propsByIsland: ArenaProp[][] = colliders.map(() => []);
  for (let i = 0; i < minorProps.length; i++) {
    const p = minorProps[i];
    if (p.islandIdx >= 0 && p.islandIdx < propsByIsland.length) {
      propsByIsland[p.islandIdx].push(p);
    }
  }

  for (let ii = 0; ii < colliders.length; ii++) {
    const isl = colliders[ii];
    const group = new THREE.Group();
    group.name = `island_${isl.id}`;

    const bodyParts: THREE.BufferGeometry[] = [];

    for (let si = 0; si < isl.slabs.length; si++) {
      const sl = isl.slabs[si];
      // Skip collision-only bounds (their 3D/Billboard visuals come from landmark LODs)
      if (sl.role === 'collider') continue;

      const sx = sl.maxX - sl.minX;
      const syRaw = sl.maxY - sl.minY;
      const sz = sl.maxZ - sl.minZ;
      if (sx <= 0 || syRaw <= 0 || sz <= 0) continue;

      if (sl.role === 'top' && isl.kind !== 'diamond') {
        const texKey = sl.type === 'grass' ? 'grass_top' : sl.type;
        const topMat = materials.makeTiledMaterial(texKey, sx, sz);
        const topGeo = makeTopSlabGeometry(
          sx,
          syRaw,
          sz,
          (sl.minX + sl.maxX) * 0.5,
          (sl.minY + sl.maxY) * 0.5,
          (sl.minZ + sl.maxZ) * 0.5,
        );
        disposables.push(topGeo);
        const topMesh = new THREE.Mesh(topGeo, topMat);
        topMesh.castShadow = false;
        topMesh.receiveShadow = false;
        topMesh.frustumCulled = true;
        group.add(topMesh);
        continue;
      }

      const cx = (sl.minX + sl.maxX) * 0.5;
      const cz = (sl.minZ + sl.maxZ) * 0.5;
      const colorHex = BLOCK_SIMPLE_COLORS[sl.type] ?? 0x8490a0;

      if (sl.role === 'beacon') {
        const cy = (sl.minY + sl.maxY) * 0.5;
        globalBeaconParts.push(makeColoredWorldBoxGeometry(sx, syRaw, sz, cx, cy, cz, colorHex, 1.05));
        continue;
      }

      // Offset inlaid floor pads visually (+0.025..0.045) so they never Z-fight with top slabs
      const isInlaidPad = sl.role === 'pad' && sl.minY === 0 && sl.maxY <= 1.05;
      const padLift = !isInlaidPad
        ? 0
        : sl.type === 'gold_block'
          ? 0.045
          : sl.type.startsWith('wool_') || sl.type === 'planks'
            ? 0.035
            : 0.025;
      const sy = syRaw + padLift;
      const cy = (sl.minY + sl.maxY) * 0.5 + padLift * 0.5;
      const shadeMult = sl.role === 'underside' ? 0.88 : 1.0;

      bodyParts.push(makeColoredWorldBoxGeometry(sx, sy, sz, cx, cy, cz, colorHex, shadeMult));
    }

    // Stamp minor static props (rocks, chests, banners, moss) directly into island geometry (zero extra draw calls)
    const islProps = propsByIsland[ii];
    for (let pi = 0; pi < islProps.length; pi++) {
      const p = islProps[pi];
      _p.set(p.x, p.y, p.z);
      _e.set(0, p.rotY, 0, 'XYZ');
      _q.setFromEuler(_e);
      _s.set(p.scale, p.scale, p.scale);
      _m.compose(_p, _q, _s);
      const parts = buildMinorPropTemplateParts(p.kind, p.colorHex ?? 0x3b82f6);
      for (let j = 0; j < parts.length; j++) {
        parts[j].applyMatrix4(_m);
        bodyParts.push(parts[j]);
      }
    }

    if (bodyParts.length > 0) {
      const merged = bodyParts.length === 1 ? bodyParts[0] : mergeGeometries(bodyParts, false);
      if (bodyParts.length > 1) {
        for (let p = 0; p < bodyParts.length; p++) bodyParts[p].dispose();
      }
      merged.computeVertexNormals();
      merged.computeBoundingSphere();
      disposables.push(merged);
      const bodyMesh = new THREE.Mesh(merged, materials.tiledVertexMat);
      bodyMesh.castShadow = false;
      bodyMesh.receiveShadow = false;
      bodyMesh.frustumCulled = true;
      group.add(bodyMesh);
    }

    enableFrustumCulling(group);
    groups.push(group);
  }

  let beaconMesh: THREE.Mesh | null = null;
  if (globalBeaconParts.length > 0) {
    const mergedBeacons =
      globalBeaconParts.length === 1 ? globalBeaconParts[0] : mergeGeometries(globalBeaconParts, false);
    if (globalBeaconParts.length > 1) {
      for (let i = 0; i < globalBeaconParts.length; i++) globalBeaconParts[i].dispose();
    }
    mergedBeacons.computeVertexNormals();
    mergedBeacons.computeBoundingSphere();
    disposables.push(mergedBeacons);
    beaconMesh = new THREE.Mesh(mergedBeacons, materials.emissiveVertexMat);
    beaconMesh.castShadow = false;
    beaconMesh.receiveShadow = false;
    beaconMesh.frustumCulled = true;
  }

  return { groups, beaconMesh, disposables };
}

export interface ArenaLandmarkAssets {
  pagoda3dGeo: THREE.BufferGeometry;
  shipMastWood3dGeo: THREE.BufferGeometry;
  shipMastSail3dGeo: THREE.BufferGeometry;
  pine3dGeo: THREE.BufferGeometry;
  crystal3dGeo: THREE.BufferGeometry;
  billboardGeo: THREE.PlaneGeometry;
  shadowDecalGeo: THREE.PlaneGeometry;
  crystalGeo: THREE.BufferGeometry;
  crystalMat: THREE.MeshBasicMaterial;
  dispose: () => void;
}

/**
 * Builds Near-3D merged landmark geometries + 1 shared 2-triangle PlaneGeometry billboard + shadow decal quad.
 */
export function buildArenaLandmarkAssets(): ArenaLandmarkAssets {
  // 1. Multi-Tiered Center Pagoda Keep (mounted atop y=2..6.5 ground pillars; landmark pivot y=1 -> y_local = y_world - 1)
  const pagodaParts: THREE.BufferGeometry[] = [
    // Tier 1 overhanging dark-wood roof & upturned corner eaves (y_local = 5.5..6.6 -> y_world = 6.5..7.6)
    makeColoredWorldBoxGeometry(19.0, 0.7, 19.0, 0, 5.85, 0, 0x4a2e1b, 0.96),
    makeColoredWorldBoxGeometry(16.2, 0.45, 16.2, 0, 6.4, 0, 0x6b4328, 1.0),
    makeColoredWorldBoxGeometry(19.4, 0.24, 19.4, 0, 5.48, 0, 0xd9a423, 1.04),
    // Tier 1 upturned golden corner eaves
    ...([-9.6, 9.6] as const).flatMap((ex) =>
      ([-9.6, 9.6] as const).map((ez) =>
        makeColoredWorldBoxGeometry(2.0, 0.65, 2.0, ex, 6.35, ez, 0xeab308, 1.06),
      ),
    ),

    // Tier 2 balcony deck (y_local = 6.6..7.2) + balcony railings (y_local = 7.2..8.3)
    makeColoredWorldBoxGeometry(14.4, 0.6, 14.4, 0, 6.9, 0, 0xb4864e, 0.98),
    makeColoredWorldBoxGeometry(14.4, 1.05, 0.65, 0, 7.725, -6.85, 0x5c3a22, 0.98),
    makeColoredWorldBoxGeometry(14.4, 1.05, 0.65, 0, 7.725, 6.85, 0x5c3a22, 0.98),
    makeColoredWorldBoxGeometry(0.65, 1.05, 13.1, -6.85, 7.725, 0, 0x5c3a22, 0.98),
    makeColoredWorldBoxGeometry(0.65, 1.05, 13.1, 6.85, 7.725, 0, 0x5c3a22, 0.98),
    makeColoredWorldBoxGeometry(14.6, 0.2, 0.75, 0, 8.32, -6.85, 0xd9a423, 1.05),
    makeColoredWorldBoxGeometry(14.6, 0.2, 0.75, 0, 8.32, 6.85, 0xd9a423, 1.05),
    makeColoredWorldBoxGeometry(0.75, 0.2, 13.1, -6.85, 8.32, 0, 0xd9a423, 1.05),
    makeColoredWorldBoxGeometry(0.75, 0.2, 13.1, 6.85, 8.32, 0, 0xd9a423, 1.05),

    // Tier 2 crimson/dark-wood keep walls & corner posts (y_local = 7.2..10.4)
    makeColoredWorldBoxGeometry(9.4, 3.2, 9.4, 0, 8.8, 0, 0x6b2b29, 0.98),
    makeColoredWorldBoxGeometry(1.4, 1.3, 9.6, 0, 8.9, 0, 0xffcb6b, 1.06), // glowing pagoda windows
    makeColoredWorldBoxGeometry(9.6, 1.3, 1.4, 0, 8.9, 0, 0xffcb6b, 1.06),

    // Tier 2 overhanging upturned roof (y_local = 10.4..11.6)
    makeColoredWorldBoxGeometry(13.6, 0.7, 13.6, 0, 10.75, 0, 0x4a2e1b, 0.98),
    makeColoredWorldBoxGeometry(11.0, 0.55, 11.0, 0, 11.35, 0, 0x6b4328, 1.0),
    makeColoredWorldBoxGeometry(14.0, 0.22, 14.0, 0, 10.35, 0, 0xd9a423, 1.05),
    ...([-6.9, 6.9] as const).flatMap((ex) =>
      ([-6.9, 6.9] as const).map((ez) =>
        makeColoredWorldBoxGeometry(1.6, 0.55, 1.6, ex, 11.2, ez, 0xeab308, 1.06),
      ),
    ),

    // Tier 3 upper sanctum (y_local = 11.6..13.8) + pyramidal roof (y_local = 13.8..15.4) + golden spire (y_local = 15.4..19.2)
    makeColoredWorldBoxGeometry(5.6, 2.2, 5.6, 0, 12.7, 0, 0x5c2b29, 1.0),
    makeColoredWorldBoxGeometry(8.6, 0.65, 8.6, 0, 14.1, 0, 0x4a2e1b, 0.98),
    makeColoredWorldBoxGeometry(5.8, 0.6, 5.8, 0, 14.7, 0, 0x6b4328, 1.02),
    makeColoredWorldBoxGeometry(3.2, 0.55, 3.2, 0, 15.25, 0, 0xd9a423, 1.05),
    ...([-4.4, 4.4] as const).flatMap((ex) =>
      ([-4.4, 4.4] as const).map((ez) =>
        makeColoredWorldBoxGeometry(1.2, 0.5, 1.2, ex, 14.55, ez, 0xfacc15, 1.07),
      ),
    ),
    makeColoredWorldBoxGeometry(1.3, 1.2, 1.3, 0, 16.1, 0, 0xfacc15, 1.08),
    makeColoredWorldBoxGeometry(0.65, 2.6, 0.65, 0, 17.9, 0, 0xfef08a, 1.1),

    // Tall vertical striped yellow/white/gold banner/sail hanging from South-East yardarm
    makeColoredWorldBoxGeometry(0.35, 0.35, 2.8, 6.2, 11.2, 7.9, 0x6b4328, 1.0),
    makeColoredWorldBoxGeometry(2.6, 0.25, 0.25, 6.2, 11.2, 9.2, 0xd9a423, 1.05),
    makeColoredWorldBoxGeometry(0.75, 7.4, 0.18, 5.35, 7.4, 9.2, 0xfacc15, 1.04),
    makeColoredWorldBoxGeometry(0.75, 7.4, 0.18, 6.2, 7.4, 9.2, 0xf8fafc, 1.05),
    makeColoredWorldBoxGeometry(0.75, 7.4, 0.18, 7.05, 7.4, 9.2, 0xd97706, 1.03),
    makeColoredWorldBoxGeometry(2.5, 0.35, 0.24, 6.2, 5.4, 9.2, 0xd97706, 1.04),
  ];
  const pagoda3dGeo = mergeGeometries(pagodaParts, false);
  for (const g of pagodaParts) g.dispose();
  pagoda3dGeo.computeBoundingSphere();

  // 2a. Sky-Ship Central Mast Wood & Crossbeam (warm oak + gold trim, pivot y=0 at deck)
  const mastWoodParts = [
    makeColoredWorldBoxGeometry(0.95, 9.6, 0.95, 0, 4.8, 0, 0x6e4726, 0.98), // main mast pole
    makeColoredWorldBoxGeometry(1.85, 0.55, 1.85, 0, 7.3, 0, 0x8a5a32, 1.0), // crow's nest
    makeColoredWorldBoxGeometry(8.2, 0.45, 0.45, 0, 7.85, 0.35, 0x5c3a21, 0.98), // upper crossbeam
    makeColoredWorldBoxGeometry(6.8, 0.35, 0.35, 0, 3.35, 0.35, 0x5c3a21, 0.98), // lower boom
    makeColoredWorldBoxGeometry(0.55, 1.3, 0.55, 0, 10.2, 0, 0xd9a423, 1.06), // gold finial
  ];
  const shipMastWood3dGeo = mergeGeometries(mastWoodParts, false);
  for (const g of mastWoodParts) g.dispose();
  shipMastWood3dGeo.computeBoundingSphere();

  // 2b. Sky-Ship Blocky Team-Colored Sail & Pennant (white/bright vertex color tinted per-instance by team hex!)
  const sailParts = [
    makeColoredWorldBoxGeometry(7.2, 4.2, 0.32, 0, 5.65, 0.65, 0xffffff, 1.0), // billowing sail sheet
    makeColoredWorldBoxGeometry(5.6, 3.4, 0.25, 0, 5.65, 0.88, 0xf1f5f9, 1.02), // wind curve bulge
    makeColoredWorldBoxGeometry(2.1, 0.75, 0.16, 1.15, 9.95, 0, 0xffffff, 1.04), // masthead team pennant
  ];
  const shipMastSail3dGeo = mergeGeometries(sailParts, false);
  for (const g of sailParts) g.dispose();
  shipMastSail3dGeo.computeBoundingSphere();

  // 3. Tall Layered Blocky Pine Tree (bark trunk + 4 conical evergreen tiers)
  const pineParts = [
    makeColoredWorldBoxGeometry(0.68, 3.2, 0.68, 0, 1.6, 0, 0x5c3a20, 0.96),
    makeColoredWorldBoxGeometry(2.8, 0.95, 2.8, 0, 2.15, 0, 0x1f592a, 1.0),
    makeColoredWorldBoxGeometry(2.25, 0.95, 2.25, 0, 3.1, 0, 0x2d7539, 1.02),
    makeColoredWorldBoxGeometry(1.65, 0.95, 1.65, 0, 4.05, 0, 0x3b8f48, 1.03),
    makeColoredWorldBoxGeometry(1.0, 0.85, 1.0, 0, 4.9, 0, 0x52ad5b, 1.05),
    makeColoredWorldBoxGeometry(0.45, 0.45, 0.45, 0, 5.5, 0, 0x6ec974, 1.06),
  ];
  const pine3dGeo = mergeGeometries(pineParts, false);
  for (const g of pineParts) g.dispose();
  pine3dGeo.computeBoundingSphere();

  // 4. Small Decorative Sky Crystal Cluster (slate base + angled crystal shards)
  const crystalClusterParts = [
    makeColoredWorldBoxGeometry(1.5, 0.5, 1.5, 0, 0.25, 0, 0x384254, 0.95),
    makeColoredWorldBoxGeometry(0.55, 2.1, 0.55, 0, 1.4, 0, 0x22d3ee, 1.05),
    makeColoredWorldBoxGeometry(0.42, 1.4, 0.42, -0.45, 0.95, 0.3, 0x67e8f9, 1.04),
    makeColoredWorldBoxGeometry(0.4, 1.2, 0.4, 0.45, 0.85, -0.28, 0x34d399, 1.04),
  ];
  const crystal3dGeo = mergeGeometries(crystalClusterParts, false);
  for (const g of crystalClusterParts) g.dispose();
  crystal3dGeo.computeBoundingSphere();

  // 5. Single shared 2-triangle PlaneGeometry billboard (bottom-center pivot at y=0)
  const billboardGeo = new THREE.PlaneGeometry(1, 1);
  billboardGeo.translate(0, 0.5, 0);

  // 6. Single shared 2-triangle horizontal ground shadow decal plane
  const shadowDecalGeo = new THREE.PlaneGeometry(1, 1);
  shadowDecalGeo.rotateX(-Math.PI / 2);

  // 7. Floating Generator Crystal + Halo Ring (white vertex-colored for per-instance emerald/cyan/gold tint)
  const gemGeo = new THREE.OctahedronGeometry(0.72, 0);
  const ringGeo = new THREE.TorusGeometry(1.15, 0.075, 5, 12);
  const crystalGeo = mergeColoredParts([
    { geo: gemGeo, color: 0xffffff, sy: 1.45 },
    { geo: ringGeo, color: 0xe2f8ff, rx: Math.PI * 0.42 },
  ]);
  gemGeo.dispose();
  ringGeo.dispose();

  const crystalMat = new THREE.MeshBasicMaterial({ vertexColors: true });

  return {
    pagoda3dGeo,
    shipMastWood3dGeo,
    shipMastSail3dGeo,
    pine3dGeo,
    crystal3dGeo,
    billboardGeo,
    shadowDecalGeo,
    crystalGeo,
    crystalMat,
    dispose: () => {
      pagoda3dGeo.dispose();
      shipMastWood3dGeo.dispose();
      shipMastSail3dGeo.dispose();
      pine3dGeo.dispose();
      crystal3dGeo.dispose();
      billboardGeo.dispose();
      shadowDecalGeo.dispose();
      crystalGeo.dispose();
      crystalMat.dispose();
    },
  };
}

interface ColoredPart {
  geo: THREE.BufferGeometry;
  color: number;
  px?: number;
  py?: number;
  pz?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  sx?: number;
  sy?: number;
  sz?: number;
}

const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _c = new THREE.Color();

function mergeColoredParts(parts: ColoredPart[]): THREE.BufferGeometry {
  const baked: THREE.BufferGeometry[] = [];
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    const g = part.geo.index ? part.geo.toNonIndexed() : part.geo.clone();
    if (g.hasAttribute('uv')) g.deleteAttribute('uv');

    _p.set(part.px ?? 0, part.py ?? 0, part.pz ?? 0);
    _e.set(part.rx ?? 0, part.ry ?? 0, part.rz ?? 0, 'XYZ');
    _q.setFromEuler(_e);
    _s.set(part.sx ?? 1, part.sy ?? 1, part.sz ?? 1);
    _m.compose(_p, _q, _s);
    g.applyMatrix4(_m);

    const pos = g.getAttribute('position');
    const colors = new Float32Array(pos.count * 3);
    _c.setHex(part.color);
    for (let v = 0; v < pos.count; v++) {
      colors[v * 3] = _c.r;
      colors[v * 3 + 1] = _c.g;
      colors[v * 3 + 2] = _c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    baked.push(g);
  }
  const merged = mergeGeometries(baked, false);
  for (let i = 0; i < baked.length; i++) baked[i].dispose();
  merged.computeBoundingSphere();
  return merged;
}

export function buildSkyDome(): THREE.Mesh {
  const geo = new THREE.SphereGeometry(250, 16, 12);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x1656b8) },
      midColor: { value: new THREE.Color(0x3f8fda) },
      horizonColor: { value: new THREE.Color(0xa6cff2) },
      bottomColor: { value: new THREE.Color(0x7fb4e5) },
      sunDir: { value: new THREE.Vector3(0.45, 0.72, 0.52).normalize() },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 bottomColor;
      uniform vec3 sunDir;
      varying vec3 vWorldDir;
      void main() {
        float h = vWorldDir.y;
        vec3 col;
        if (h >= 0.0) {
          float t1 = smoothstep(0.0, 0.25, h);
          float t2 = smoothstep(0.2, 0.9, h);
          col = mix(horizonColor, midColor, t1);
          col = mix(col, topColor, t2);
        } else {
          float tb = smoothstep(0.0, -0.65, h);
          col = mix(horizonColor, bottomColor, tb);
        }
        float sunDot = max(dot(normalize(vWorldDir), sunDir), 0.0);
        col += vec3(1.0, 0.94, 0.78) * pow(sunDot, 22.0) * 0.45;
        col += vec3(1.0, 0.98, 0.92) * smoothstep(0.996, 0.9985, sunDot) * 0.9;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const dome = new THREE.Mesh(geo, mat);
  dome.frustumCulled = false;
  return dome;
}

const sharedBedMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });

/**
 * Composite low-poly mech Respawn Bed / Pod merged into 1 draw call grounded at y = 0.
 */
export function buildBedModel(team: TeamId): THREE.Mesh {
  const cfg = TEAM_CONFIGS[team];
  const baseGeo = new THREE.BoxGeometry(0.98, 0.22, 1.96);
  const legGeo = new THREE.CylinderGeometry(0.08, 0.12, 0.2, 6);
  const pipGeo = new THREE.BoxGeometry(0.12, 0.14, 0.12);
  const headGeo = new THREE.BoxGeometry(1.0, 0.34, 0.14);
  const accentGeo = new THREE.BoxGeometry(0.68, 0.08, 0.17);
  const sheetGeo = new THREE.BoxGeometry(0.88, 0.22, 1.72);
  const blanketGeo = new THREE.BoxGeometry(0.94, 0.28, 1.32);
  const seamGeo = new THREE.BoxGeometry(0.08, 0.04, 1.24);
  const pillowGeo = new THREE.BoxGeometry(0.76, 0.18, 0.36);

  const parts: ColoredPart[] = [
    { geo: baseGeo, color: 0x334155, px: 0, py: 0.22, pz: 0.5 },
    { geo: headGeo, color: 0x334155, px: 0, py: 0.36, pz: 1.42 },
    { geo: accentGeo, color: cfg.hexInt, px: 0, py: 0.47, pz: 1.42 },
    { geo: sheetGeo, color: 0xd8e2ee, px: 0, py: 0.41, pz: 0.46 },
    { geo: blanketGeo, color: cfg.hexInt, px: 0, py: 0.46, pz: 0.16 },
    { geo: seamGeo, color: 0xffffff, px: 0, py: 0.61, pz: 0.16 },
    { geo: pillowGeo, color: 0xe2e8f0, px: 0, py: 0.58, pz: 1.12 },
  ];

  for (const lx of [-0.42, 0.42]) {
    for (const lz of [-0.4, 1.4]) {
      parts.push({ geo: legGeo, color: 0x64748b, px: lx, py: 0.1, pz: lz });
      parts.push({ geo: pipGeo, color: cfg.hexInt, px: lx, py: 0.38, pz: lz });
    }
  }

  const mergedGeo = mergeColoredParts(parts);
  baseGeo.dispose();
  legGeo.dispose();
  pipGeo.dispose();
  headGeo.dispose();
  accentGeo.dispose();
  sheetGeo.dispose();
  blanketGeo.dispose();
  seamGeo.dispose();
  pillowGeo.dispose();

  const bedMesh = new THREE.Mesh(mergedGeo, sharedBedMat);
  bedMesh.frustumCulled = true;
  bedMesh.castShadow = false;
  bedMesh.receiveShadow = false;
  return bedMesh;
}

function makeSpriteLabel(text: string, subText: string, accentHex: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 72;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.fillRect(10, 8, 236, 56);
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 4;
  ctx.strokeRect(12, 10, 232, 52);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 28);

  ctx.fillStyle = accentHex;
  ctx.font = 'bold 16px "JetBrains Mono", monospace';
  ctx.fillText(subText, 128, 50);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.15, 0.6, 1);
  return sprite;
}

const sharedNpcMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });

/**
 * Low-poly Mech Quartermaster / Forge Automaton NPC merged into 1 static body mesh + label.
 * (Contact shadows are rendered globally in 1 batched InstancedMesh.)
 */
export function buildNpcModel(kind: 'shop' | 'upgrade', team: TeamId): THREE.Group {
  const cfg = TEAM_CONFIGS[team];
  const group = new THREE.Group();

  const accentColor = kind === 'shop' ? 0xf59e0b : 0x06b6d4;
  const visorColor = kind === 'shop' ? 0xfef08a : 0x67e8f9;

  const legGeo = new THREE.BoxGeometry(0.24, 0.62, 0.3);
  const torsoGeo = new THREE.BoxGeometry(0.66, 0.72, 0.42);
  const coreGeo = new THREE.OctahedronGeometry(0.14, 0);
  const pldGeo = new THREE.BoxGeometry(0.24, 0.3, 0.44);
  const headGeo = new THREE.BoxGeometry(0.5, 0.44, 0.48);
  const crestGeo = new THREE.BoxGeometry(0.14, 0.18, 0.56);
  const visorGeo = new THREE.BoxGeometry(0.42, 0.12, 0.06);

  const parts: ColoredPart[] = [
    { geo: legGeo, color: 0x334155, px: -0.17, py: 0.31, pz: 0 },
    { geo: legGeo, color: 0x334155, px: 0.17, py: 0.31, pz: 0 },
    { geo: torsoGeo, color: accentColor, px: 0, py: 0.96, pz: 0 },
    { geo: coreGeo, color: visorColor, px: 0, py: 1.0, pz: 0.23 },
    { geo: pldGeo, color: cfg.hexInt, px: -0.46, py: 1.24, pz: 0, rz: 0.18 },
    { geo: pldGeo, color: cfg.hexInt, px: 0.46, py: 1.24, pz: 0, rz: -0.18 },
    { geo: headGeo, color: 0x334155, px: 0, py: 1.54, pz: 0 },
    { geo: crestGeo, color: cfg.hexInt, px: 0, py: 1.78, pz: 0 },
    { geo: visorGeo, color: visorColor, px: 0, py: 1.55, pz: 0.24 },
  ];

  const disposableGeos: THREE.BufferGeometry[] = [legGeo, torsoGeo, coreGeo, pldGeo, headGeo, crestGeo, visorGeo];

  if (kind === 'shop') {
    const deskGeo = new THREE.BoxGeometry(1.28, 0.68, 0.48);
    const stripGeo = new THREE.BoxGeometry(1.18, 0.07, 0.5);
    parts.push({ geo: deskGeo, color: 0x334155, px: 0, py: 0.34, pz: 0.66 });
    parts.push({ geo: stripGeo, color: visorColor, px: 0, py: 0.68, pz: 0.66 });
    disposableGeos.push(deskGeo, stripGeo);
  } else {
    const aBase = new THREE.BoxGeometry(0.76, 0.26, 0.44);
    const aNeck = new THREE.BoxGeometry(0.42, 0.2, 0.32);
    const aTop = new THREE.BoxGeometry(1.0, 0.24, 0.5);
    const pBar = new THREE.BoxGeometry(0.82, 0.06, 0.16);
    parts.push({ geo: aBase, color: 0x64748b, px: 0, py: 0.13, pz: 0.66 });
    parts.push({ geo: aNeck, color: 0x334155, px: 0, py: 0.34, pz: 0.66 });
    parts.push({ geo: aTop, color: 0x64748b, px: 0, py: 0.54, pz: 0.66 });
    parts.push({ geo: pBar, color: visorColor, px: 0, py: 0.67, pz: 0.66 });
    disposableGeos.push(aBase, aNeck, aTop, pBar);
  }

  const bodyMesh = new THREE.Mesh(mergeColoredParts(parts), sharedNpcMat);
  for (let i = 0; i < disposableGeos.length; i++) disposableGeos[i].dispose();
  group.add(bodyMesh);

  const label = makeSpriteLabel(
    kind === 'shop' ? 'ITEM SHOP' : 'UPGRADES',
    kind === 'shop' ? '[E] / [B] BUY' : '[F] DIAMONDS',
    kind === 'shop' ? '#fcd34d' : '#67e8f9',
  );
  label.position.set(0, 2.48, 0);
  label.name = 'npcLabel';
  group.add(label);

  enableFrustumCulling(group);
  return group;
}

export interface BotRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  lodMesh: THREE.Mesh;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  armorOverlay: THREE.Mesh;
  heldSword: THREE.Mesh;
  hpBarGroup: THREE.Group;
  hpBarFill: THREE.Mesh;
  nameSprite: THREE.Sprite;
  hitFlashMats: THREE.MeshLambertMaterial[];
}

interface TeamBotGeos {
  bodyGeo: THREE.BufferGeometry;
  lodGeo: THREE.BufferGeometry;
  legGeo: THREE.BufferGeometry;
  leftArmGeo: THREE.BufferGeometry;
  rightArmGeo: THREE.BufferGeometry;
}

const teamBotGeoCache: Partial<Record<TeamId, TeamBotGeos>> = {};
let sharedArmorGeo: THREE.BufferGeometry | null = null;
let sharedBotSwordGeo: THREE.BoxGeometry | null = null;
let sharedHpBgGeo: THREE.PlaneGeometry | null = null;
let sharedHpFillGeo: THREE.PlaneGeometry | null = null;
let sharedHpBgMat: THREE.MeshBasicMaterial | null = null;

function getTeamBotGeos(team: TeamId): TeamBotGeos {
  const existing = teamBotGeoCache[team];
  if (existing) return existing;

  const cfg = TEAM_CONFIGS[team];
  const teamCol = cfg.hexInt;
  const glowCol = cfg.hexInt;

  const legBox = new THREE.BoxGeometry(0.24, 0.56, 0.26);
  const bootBox = new THREE.BoxGeometry(0.28, 0.16, 0.34);
  const legGeo = mergeColoredParts([
    { geo: legBox, color: 0x334155, px: 0, py: -0.28, pz: 0 },
    { geo: bootBox, color: teamCol, px: 0, py: -0.6, pz: -0.02 },
  ]);

  const armBox = new THREE.BoxGeometry(0.2, 0.58, 0.22);
  const pldBox = new THREE.BoxGeometry(0.28, 0.24, 0.34);
  const leftArmGeo = mergeColoredParts([
    { geo: pldBox, color: teamCol, px: -0.04, py: 0.06, pz: 0, rz: 0.22 },
    { geo: armBox, color: 0x334155, px: 0, py: -0.28, pz: 0 },
  ]);
  const rightArmGeo = mergeColoredParts([
    { geo: pldBox, color: teamCol, px: 0.04, py: 0.06, pz: 0, rz: -0.22 },
    { geo: armBox, color: 0x334155, px: 0, py: -0.28, pz: 0 },
  ]);

  const torsoBox = new THREE.BoxGeometry(0.6, 0.68, 0.36);
  const coreOct = new THREE.OctahedronGeometry(0.12, 0);
  const packBox = new THREE.BoxGeometry(0.46, 0.44, 0.2);
  const ventCyl = new THREE.CylinderGeometry(0.06, 0.08, 0.12, 6);
  const headBox = new THREE.BoxGeometry(0.44, 0.4, 0.44);
  const crestBox = new THREE.BoxGeometry(0.1, 0.18, 0.48);
  const visorBox = new THREE.BoxGeometry(0.38, 0.11, 0.05);

  const bodyParts: ColoredPart[] = [
    { geo: torsoBox, color: teamCol, px: 0, py: 1.02, pz: 0 },
    { geo: coreOct, color: glowCol, px: 0, py: 1.08, pz: -0.2 },
    { geo: packBox, color: 0x1e293b, px: 0, py: 1.05, pz: 0.25 },
    { geo: ventCyl, color: glowCol, px: -0.14, py: 0.82, pz: 0.26 },
    { geo: ventCyl, color: glowCol, px: 0.14, py: 0.82, pz: 0.26 },
    { geo: headBox, color: 0x334155, px: 0, py: 1.56, pz: 0 },
    { geo: crestBox, color: teamCol, px: 0, py: 1.82, pz: 0 },
    { geo: visorBox, color: 0xf8fafc, px: 0, py: 1.57, pz: -0.22 },
  ];
  const bodyGeo = mergeColoredParts(bodyParts);

  // Complete 1-draw-call full-body trooper LOD geometry (torso + head + static legs + arms) for >=15m distance
  const lodGeo = mergeColoredParts([
    ...bodyParts,
    { geo: legBox, color: 0x334155, px: -0.16, py: 0.4, pz: 0 },
    { geo: legBox, color: 0x334155, px: 0.16, py: 0.4, pz: 0 },
    { geo: bootBox, color: teamCol, px: -0.16, py: 0.08, pz: -0.02 },
    { geo: bootBox, color: teamCol, px: 0.16, py: 0.08, pz: -0.02 },
    { geo: pldBox, color: teamCol, px: -0.46, py: 1.34, pz: 0, rz: 0.22 },
    { geo: pldBox, color: teamCol, px: 0.46, py: 1.34, pz: 0, rz: -0.22 },
    { geo: armBox, color: 0x334155, px: -0.42, py: 1.0, pz: 0 },
    { geo: armBox, color: 0x334155, px: 0.42, py: 1.0, pz: 0 },
  ]);

  legBox.dispose();
  bootBox.dispose();
  armBox.dispose();
  pldBox.dispose();
  torsoBox.dispose();
  coreOct.dispose();
  packBox.dispose();
  ventCyl.dispose();
  headBox.dispose();
  crestBox.dispose();
  visorBox.dispose();

  const geos = { bodyGeo, lodGeo, legGeo, leftArmGeo, rightArmGeo };
  teamBotGeoCache[team] = geos;
  return geos;
}

function getSharedArmorGeo(): THREE.BufferGeometry {
  if (!sharedArmorGeo) {
    const chest = new THREE.BoxGeometry(0.66, 0.52, 0.42);
    const helm = new THREE.BoxGeometry(0.5, 0.22, 0.5);
    sharedArmorGeo = mergeColoredParts([
      { geo: chest, color: 0xffffff, px: 0, py: 1.06, pz: 0 },
      { geo: helm, color: 0xffffff, px: 0, py: 1.72, pz: 0 },
    ]);
    chest.dispose();
    helm.dispose();
  }
  return sharedArmorGeo;
}

/**
 * Low-poly armored Mech Trooper bot rig with merged per-limb geometries, shared buffers, and MeshLambertMaterial.
 * (Contact shadows are rendered in 1 shared InstancedMesh across all entities.)
 */
export function buildBotModel(team: TeamId, name: string): BotRig {
  const cfg = TEAM_CONFIGS[team];
  const geos = getTeamBotGeos(team);
  const root = new THREE.Group();

  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const bodyMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const armorMat = new THREE.MeshLambertMaterial({ color: 0x94a3b8, flatShading: true });
  const swordMat = new THREE.MeshLambertMaterial({
    color: 0xcbd5e1,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.45,
    flatShading: true,
  });
  const hitFlashMats = [bodyMat, armorMat];

  // Legs (1 draw call each, shared geometry)
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.16, 0.68, 0);
  leftLeg.add(new THREE.Mesh(geos.legGeo, bodyMat));

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.16, 0.68, 0);
  rightLeg.add(new THREE.Mesh(geos.legGeo, bodyMat));
  bodyGroup.add(leftLeg, rightLeg);

  // Merged torso + pack + head + crest + visor (1 draw call instead of 8)
  const bodyMesh = new THREE.Mesh(geos.bodyGeo, bodyMat);
  bodyGroup.add(bodyMesh);

  // Full-body 1-draw-call LOD mesh for >=15m distance
  const lodMesh = new THREE.Mesh(geos.lodGeo, bodyMat);
  lodMesh.visible = false;
  root.add(lodMesh);

  // Merged upgrade armor chestplate + helmet overlay (1 draw call instead of 2)
  const armorOverlay = new THREE.Mesh(getSharedArmorGeo(), armorMat);
  armorOverlay.visible = false;
  bodyGroup.add(armorOverlay);

  // Articulated Mech Arms (1 draw call each)
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.42, 1.28, 0);
  leftArm.add(new THREE.Mesh(geos.leftArmGeo, bodyMat));

  const rightArm = new THREE.Group();
  rightArm.position.set(0.42, 1.28, 0);
  rightArm.add(new THREE.Mesh(geos.rightArmGeo, bodyMat));

  if (!sharedBotSwordGeo) sharedBotSwordGeo = new THREE.BoxGeometry(0.075, 0.82, 0.14);
  const heldSword = new THREE.Mesh(sharedBotSwordGeo, swordMat);
  heldSword.position.set(0, -0.52, -0.28);
  heldSword.rotation.x = Math.PI * 0.36;
  rightArm.add(heldSword);

  bodyGroup.add(leftArm, rightArm);

  // Floating health bar group
  if (!sharedHpBgGeo) sharedHpBgGeo = new THREE.PlaneGeometry(0.95, 0.12);
  if (!sharedHpFillGeo) sharedHpFillGeo = new THREE.PlaneGeometry(0.9, 0.08);
  if (!sharedHpBgMat) sharedHpBgMat = new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.DoubleSide });

  const hpBarGroup = new THREE.Group();
  hpBarGroup.position.set(0, 2.22, 0);
  const hpBg = new THREE.Mesh(sharedHpBgGeo, sharedHpBgMat);
  const hpBarFill = new THREE.Mesh(
    sharedHpFillGeo,
    new THREE.MeshBasicMaterial({ color: cfg.hexInt, side: THREE.DoubleSide }),
  );
  hpBarFill.position.set(0, 0, 0.015);
  hpBarGroup.add(hpBg, hpBarFill);
  root.add(hpBarGroup);

  const nameCanvas = document.createElement('canvas');
  nameCanvas.width = 256;
  nameCanvas.height = 48;
  const nctx = nameCanvas.getContext('2d')!;
  nctx.font = 'bold 26px "Plus Jakarta Sans", sans-serif';
  nctx.textAlign = 'center';
  nctx.textBaseline = 'middle';
  nctx.lineWidth = 6;
  nctx.strokeStyle = 'rgba(15, 23, 42, 0.9)';
  nctx.strokeText(name, 128, 24);
  nctx.fillStyle = cfg.accentHex;
  nctx.fillText(name, 128, 24);
  const nameTex = new THREE.CanvasTexture(nameCanvas);
  nameTex.colorSpace = THREE.SRGBColorSpace;
  const nameSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: nameTex, transparent: true }));
  nameSprite.scale.set(1.75, 0.32, 1);
  nameSprite.position.set(0, 2.45, 0);
  root.add(nameSprite);

  enableFrustumCulling(root);

  return {
    root,
    bodyGroup,
    lodMesh,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    armorOverlay,
    heldSword,
    hpBarGroup,
    hpBarFill,
    nameSprite,
    hitFlashMats,
  };
}

export function applyArmorColorToBot(rig: BotRig, armor: ArmorTier, sword: SwordTier) {
  if (armor === 'leather') {
    rig.armorOverlay.visible = false;
  } else {
    rig.armorOverlay.visible = true;
    const mat = rig.armorOverlay.material as THREE.MeshLambertMaterial;
    if (armor === 'chain') mat.color.setHex(0x94a3b8);
    else if (armor === 'iron') mat.color.setHex(0xf1f5f9);
    else mat.color.setHex(0x38bdf8);
  }
  const sMat = rig.heldSword.material as THREE.MeshLambertMaterial;
  if (sword === 'wood') {
    sMat.color.setHex(0xc28a52);
    sMat.emissive.setHex(0x92400e);
    sMat.emissiveIntensity = 0.25;
  } else if (sword === 'stone') {
    sMat.color.setHex(0x94a3b8);
    sMat.emissive.setHex(0x475569);
    sMat.emissiveIntensity = 0.35;
  } else if (sword === 'iron') {
    sMat.color.setHex(0xf8fafc);
    sMat.emissive.setHex(0x93c5fd);
    sMat.emissiveIntensity = 0.55;
  } else {
    sMat.color.setHex(0x67e8f9);
    sMat.emissive.setHex(0x06b6d4);
    sMat.emissiveIntensity = 0.95;
  }
}

interface PickupInstancedAsset {
  geometry: THREE.BufferGeometry;
  material: THREE.MeshLambertMaterial;
}

let sharedPickupInstancedAssets: Record<ResourceType, PickupInstancedAsset> | null = null;

export function getPickupInstancedAssets(): Record<ResourceType, PickupInstancedAsset> {
  if (!sharedPickupInstancedAssets) {
    const ingotGeo = new THREE.BoxGeometry(0.42, 0.18, 0.24);
    const ingotBevelGeo = new THREE.BoxGeometry(0.32, 0.08, 0.16);
    const gemGeo = new THREE.OctahedronGeometry(0.28, 0);
    const haloGeo = new THREE.TorusGeometry(0.36, 0.03, 5, 10);

    const ironGeo = mergeColoredParts([
      { geo: ingotGeo, color: 0xe2e8f0 },
      { geo: ingotBevelGeo, color: 0xf8fafc, py: 0.11 },
    ]);
    const goldGeo = mergeColoredParts([
      { geo: ingotGeo, color: 0xfacc15 },
      { geo: ingotBevelGeo, color: 0xfef08a, py: 0.11 },
    ]);
    const diamondGeo = mergeColoredParts([
      { geo: gemGeo, color: 0x38bdf8, sy: 1.4 },
      { geo: haloGeo, color: 0x7dd3fc, rx: Math.PI / 2 },
    ]);
    const emeraldGeo = mergeColoredParts([
      { geo: gemGeo, color: 0x10b981, sy: 1.4 },
      { geo: haloGeo, color: 0x6ee7b7, rx: Math.PI / 2 },
    ]);

    ingotGeo.dispose();
    ingotBevelGeo.dispose();
    gemGeo.dispose();
    haloGeo.dispose();

    sharedPickupInstancedAssets = {
      iron: {
        geometry: ironGeo,
        material: new THREE.MeshLambertMaterial({
          vertexColors: true,
          emissive: 0x64748b,
          emissiveIntensity: 0.35,
          flatShading: true,
        }),
      },
      gold: {
        geometry: goldGeo,
        material: new THREE.MeshLambertMaterial({
          vertexColors: true,
          emissive: 0xd97706,
          emissiveIntensity: 0.45,
          flatShading: true,
        }),
      },
      diamond: {
        geometry: diamondGeo,
        material: new THREE.MeshLambertMaterial({
          vertexColors: true,
          emissive: 0x0ea5e9,
          emissiveIntensity: 0.75,
          flatShading: true,
        }),
      },
      emerald: {
        geometry: emeraldGeo,
        material: new THREE.MeshLambertMaterial({
          vertexColors: true,
          emissive: 0x10b981,
          emissiveIntensity: 0.75,
          flatShading: true,
        }),
      },
    };
  }
  return sharedPickupInstancedAssets;
}

export interface ViewModelRig {
  root: THREE.Group;
  swordGroup: THREE.Group;
  swordBlade: THREE.Mesh;
  pickGroup: THREE.Group;
  pickHead: THREE.Mesh;
  blockGroup: THREE.Group;
  blockMesh: THREE.Mesh;
  appleGroup: THREE.Group;
  fireballGroup: THREE.Group;
  pearlGroup: THREE.Group;
  bowGroup: THREE.Group;
  stickGroup: THREE.Group;
}

export function buildFirstPersonViewModel(team: TeamId): ViewModelRig {
  const root = new THREE.Group();
  root.position.set(0.46, -0.38, -0.68);

  const gripMat = new THREE.MeshLambertMaterial({ color: 0x334155, flatShading: true });
  const teamGlow = TEAM_CONFIGS[team].hexInt;

  // Low-poly Mech Energy Blade merged into 2 meshes (hilt/guard + blade)
  const swordGroup = new THREE.Group();
  const hiltBox = new THREE.BoxGeometry(0.05, 0.21, 0.05);
  const pommelOct = new THREE.OctahedronGeometry(0.042, 0);
  const guardBox = new THREE.BoxGeometry(0.24, 0.048, 0.075);
  const wingBox = new THREE.BoxGeometry(0.075, 0.032, 0.068);
  const guardCoreBox = new THREE.BoxGeometry(0.072, 0.052, 0.09);
  const fullerBox = new THREE.BoxGeometry(0.018, 0.34, 0.044);

  const hiltMerged = new THREE.Mesh(
    mergeColoredParts([
      { geo: hiltBox, color: 0x334155 },
      { geo: pommelOct, color: teamGlow, py: -0.115 },
      { geo: guardBox, color: 0x475569, py: 0.098 },
      { geo: wingBox, color: 0x475569, px: -0.135, py: 0.125, rz: 0.45 },
      { geo: wingBox, color: 0x475569, px: 0.135, py: 0.125, rz: -0.45 },
      { geo: guardCoreBox, color: teamGlow, py: 0.098 },
      { geo: fullerBox, color: teamGlow, py: 0.31 },
    ]),
    new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
  );
  hiltBox.dispose();
  pommelOct.dispose();
  guardBox.dispose();
  wingBox.dispose();
  guardCoreBox.dispose();
  fullerBox.dispose();

  const bladeMat = new THREE.MeshLambertMaterial({
    color: 0xc28a52,
    emissive: 0x92400e,
    emissiveIntensity: 0.3,
    flatShading: true,
  });
  const bladeBody = new THREE.BoxGeometry(0.092, 0.46, 0.036);
  const bladeTip = new THREE.ConeGeometry(0.054, 0.13, 4);
  const swordBlade = new THREE.Mesh(
    mergeColoredParts([
      { geo: bladeBody, color: 0xffffff, py: 0.345 },
      { geo: bladeTip, color: 0xffffff, py: 0.64, ry: Math.PI / 4, sx: 1.2, sy: 1, sz: 0.46 },
    ]),
    bladeMat,
  );
  bladeBody.dispose();
  bladeTip.dispose();

  swordGroup.add(hiltMerged, swordBlade);
  swordGroup.position.set(0.06, -0.06, -0.05);
  swordGroup.rotation.set(0.28, -0.52, 0.26);
  root.add(swordGroup);

  // Mech Plasma Pickaxe
  const pickGroup = new THREE.Group();
  const pShaft = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.56, 0.055), gripMat);
  const pickHead = new THREE.Mesh(
    new THREE.BoxGeometry(0.48, 0.095, 0.075),
    new THREE.MeshLambertMaterial({
      color: 0x94a3b8,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.3,
      flatShading: true,
    }),
  );
  pickHead.position.y = 0.26;
  pickGroup.add(pShaft, pickHead);
  pickGroup.rotation.set(0.12, -0.36, 0.1);
  pickGroup.visible = false;
  root.add(pickGroup);

  // Faceted mech building block
  const blockGroup = new THREE.Group();
  const blockMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.32, 0.32),
    new THREE.MeshLambertMaterial({ color: teamGlow, flatShading: true }),
  );
  blockGroup.rotation.set(0.22, 0.62, 0);
  blockGroup.position.set(0.02, 0.04, 0.05);
  blockGroup.add(blockMesh);
  blockGroup.visible = false;
  root.add(blockGroup);

  // Golden Reactor Cell (Golden Apple)
  const appleGroup = new THREE.Group();
  const apple = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.14, 0),
    new THREE.MeshLambertMaterial({
      color: 0xfacc15,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.75,
      flatShading: true,
    }),
  );
  const stem = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.09, 0.04), gripMat);
  stem.position.y = 0.16;
  appleGroup.add(apple, stem);
  appleGroup.visible = false;
  root.add(appleGroup);

  // Plasma Fireball
  const fireballGroup = new THREE.Group();
  const fbCore = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.14, 0),
    new THREE.MeshLambertMaterial({
      color: 0xfb923c,
      emissive: 0xf97316,
      emissiveIntensity: 1.1,
      flatShading: true,
    }),
  );
  fireballGroup.add(fbCore);
  fireballGroup.visible = false;
  root.add(fireballGroup);

  // Warp Core (Ender Pearl)
  const pearlGroup = new THREE.Group();
  const pearl = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.14, 0),
    new THREE.MeshLambertMaterial({
      color: 0x2dd4bf,
      emissive: 0x14b8a6,
      emissiveIntensity: 0.95,
      flatShading: true,
    }),
  );
  pearlGroup.add(pearl);
  pearlGroup.visible = false;
  root.add(pearlGroup);

  // Compound Mech Bow
  const bowGroup = new THREE.Group();
  const bowArc = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.032, 5, 10, Math.PI), gripMat);
  bowArc.rotation.z = -Math.PI / 2;
  const bowString = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.52, 0.015), new THREE.MeshBasicMaterial({ color: 0x7dd3fc }));
  bowString.position.x = -0.02;
  bowGroup.add(bowArc, bowString);
  bowGroup.rotation.set(0.1, -0.45, 0.1);
  bowGroup.visible = false;
  root.add(bowGroup);

  // Shock Baton (KB Stick)
  const stickGroup = new THREE.Group();
  const stick = new THREE.Mesh(
    new THREE.BoxGeometry(0.055, 0.66, 0.055),
    new THREE.MeshLambertMaterial({
      color: 0xc084fc,
      emissive: 0x9333ea,
      emissiveIntensity: 0.95,
      flatShading: true,
    }),
  );
  stickGroup.add(stick);
  stickGroup.rotation.set(0.18, -0.35, 0.1);
  stickGroup.visible = false;
  root.add(stickGroup);

  enableFrustumCulling(root);

  return {
    root,
    swordGroup,
    swordBlade,
    pickGroup,
    pickHead,
    blockGroup,
    blockMesh,
    appleGroup,
    fireballGroup,
    pearlGroup,
    bowGroup,
    stickGroup,
  };
}
