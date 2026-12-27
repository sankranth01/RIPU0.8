import {
  BASE_HALF,
  BlockType,
  CENTER_DAIS_HALF,
  CENTER_HALF,
  DIAMOND_HALF,
  DIAMOND_ISLANDS,
  TEAM_CONFIGS,
  TEAM_ORDER,
  TeamId,
} from './types';

export interface VoxelEntry {
  x: number;
  y: number;
  z: number;
  type: BlockType;
  protected: boolean; // true = terrain / island structure (unbreakable)
  ownerTeam?: TeamId;
}

export interface VoxelHit {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  dist: number;
  entry: VoxelEntry;
}

export type SlabRole = 'top' | 'underside' | 'dais' | 'pad' | 'pillar' | 'trim' | 'beacon' | 'collider';

export interface TerrainSlab {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
  type: BlockType;
  role: SlabRole;
}

export interface IslandColliderGroup {
  id: string;
  kind: 'center' | 'base' | 'diamond';
  team?: TeamId;
  cx: number;
  cz: number;
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
  slabs: TerrainSlab[];
}

export type PropKind = 'rock' | 'chest' | 'banner' | 'moss';

export interface ArenaProp {
  islandIdx: number;
  kind: PropKind;
  x: number;
  y: number;
  z: number;
  rotY: number;
  scale: number;
  colorHex?: number;
}

export type LandmarkKind = 'watchtower' | 'tree' | 'archway' | 'shrine' | 'base';

export interface ArenaLandmark {
  kind: LandmarkKind;
  x: number;
  y: number;
  z: number;
  rotY: number;
  scale: number;
  bbW: number;
  bbH: number;
  colorHex?: number;
  crystalHex?: number;
}

export interface StaticShadowDecal {
  x: number;
  y: number;
  z: number;
  sx: number;
  sz: number;
}

export function voxelKey(x: number, y: number, z: number): number {
  return ((x + 512) << 18) | ((z + 512) << 8) | ((y + 128) & 0xff);
}

function columnKey(x: number, z: number): number {
  return ((x + 512) << 10) | ((z + 512) & 0x3ff);
}

/**
 * Slab-method ray vs axis-aligned bounding box test for pinpoint crosshair targeting.
 * Returns hit distance along ray direction, or null if missed / behind origin.
 */
export function rayIntersectsAABB(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
  maxDist = 6.0,
): number | null {
  const res = rayIntersectsAABBWithNormal(ox, oy, oz, dx, dy, dz, minX, minY, minZ, maxX, maxY, maxZ, maxDist);
  return res ? res.dist : null;
}

function rayIntersectsAABBWithNormal(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
  maxDist: number,
): { dist: number; nx: number; ny: number; nz: number } | null {
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-6) return null;
  const ndx = dx / len;
  const ndy = dy / len;
  const ndz = dz / len;

  const invX = Math.abs(ndx) > 1e-8 ? 1 / ndx : Infinity;
  const invY = Math.abs(ndy) > 1e-8 ? 1 / ndy : Infinity;
  const invZ = Math.abs(ndz) > 1e-8 ? 1 / ndz : Infinity;

  const tx1 = (minX - ox) * invX;
  const tx2 = (maxX - ox) * invX;
  let tmin = Math.min(tx1, tx2);
  let tmax = Math.max(tx1, tx2);
  let nx = tx1 < tx2 ? -1 : 1;
  let ny = 0;
  let nz = 0;

  const ty1 = (minY - oy) * invY;
  const ty2 = (maxY - oy) * invY;
  const tymin = Math.min(ty1, ty2);
  const tymax = Math.max(ty1, ty2);
  if (tymin > tmin) {
    tmin = tymin;
    nx = 0;
    ny = ty1 < ty2 ? -1 : 1;
    nz = 0;
  }
  tmax = Math.min(tmax, tymax);

  const tz1 = (minZ - oz) * invZ;
  const tz2 = (maxZ - oz) * invZ;
  const tzmin = Math.min(tz1, tz2);
  const tzmax = Math.max(tz1, tz2);
  if (tzmin > tmin) {
    tmin = tzmin;
    nx = 0;
    ny = 0;
    nz = tz1 < tz2 ? -1 : 1;
  }
  tmax = Math.min(tmax, tzmax);

  if (tmax < 0 || tmin > tmax) return null;
  const hitT = tmin >= 0 ? tmin : tmax;
  if (hitT > maxDist) return null;
  return { dist: hitT, nx, ny, nz };
}

export function isBedBlock(type: BlockType): TeamId | null {
  if (type === 'bed_red') return 'red';
  if (type === 'bed_blue') return 'blue';
  if (type === 'bed_yellow') return 'yellow';
  if (type === 'bed_green') return 'green';
  return null;
}

export function isSolidForCollision(type: BlockType): boolean {
  if (isBedBlock(type)) return true;
  return true;
}

export class VoxelWorld {
  blocks: Map<number, VoxelEntry> = new Map();
  islandColliders: IslandColliderGroup[] = [];
  arenaProps: ArenaProp[] = [];
  arenaLandmarks: ArenaLandmark[] = [];
  staticShadows: StaticShadowDecal[] = [];
  private columnTopY: Map<number, number> = new Map();
  dirty = true;
  version = 0;

  clear() {
    this.blocks.clear();
    this.islandColliders = [];
    this.arenaProps = [];
    this.arenaLandmarks = [];
    this.staticShadows = [];
    this.columnTopY.clear();
    this.dirty = true;
    this.version++;
  }

  addIslandCollider(island: IslandColliderGroup): number {
    this.islandColliders.push(island);
    this.dirty = true;
    this.version++;
    return this.islandColliders.length - 1;
  }

  addProp(prop: ArenaProp) {
    this.arenaProps.push(prop);
  }

  addLandmark(lm: ArenaLandmark) {
    this.arenaLandmarks.push(lm);
  }

  addShadowDecal(sh: StaticShadowDecal) {
    this.staticShadows.push(sh);
  }

  private getSlabAt(ix: number, iy: number, iz: number): TerrainSlab | undefined {
    for (let i = 0; i < this.islandColliders.length; i++) {
      const isl = this.islandColliders[i];
      if (
        ix < isl.minX ||
        ix >= isl.maxX ||
        iy < isl.minY ||
        iy >= isl.maxY ||
        iz < isl.minZ ||
        iz >= isl.maxZ
      ) {
        continue;
      }
      // Search in reverse so inlaid pads / dais override base slabs
      for (let s = isl.slabs.length - 1; s >= 0; s--) {
        const sl = isl.slabs[s];
        if (ix >= sl.minX && ix < sl.maxX && iy >= sl.minY && iy < sl.maxY && iz >= sl.minZ && iz < sl.maxZ) {
          return sl;
        }
      }
    }
    return undefined;
  }

  private refreshColumnTop(ix: number, iz: number) {
    const ck = columnKey(ix, iz);
    for (let y = 32; y >= -18; y--) {
      if (this.blocks.has(voxelKey(ix, y, iz))) {
        this.columnTopY.set(ck, y);
        return;
      }
    }
    this.columnTopY.delete(ck);
  }

  set(x: number, y: number, z: number, type: BlockType, isProtected = false, ownerTeam?: TeamId) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iz = Math.floor(z);
    this.blocks.set(voxelKey(ix, iy, iz), {
      x: ix,
      y: iy,
      z: iz,
      type,
      protected: isProtected,
      ownerTeam,
    });
    const ck = columnKey(ix, iz);
    const prevTop = this.columnTopY.get(ck);
    if (prevTop === undefined || iy > prevTop) {
      this.columnTopY.set(ck, iy);
    }
    this.dirty = true;
    this.version++;
  }

  get(x: number, y: number, z: number): VoxelEntry | undefined {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iz = Math.floor(z);
    const direct = this.blocks.get(voxelKey(ix, iy, iz));
    if (direct) return direct;
    const slab = this.getSlabAt(ix, iy, iz);
    if (slab) {
      return { x: ix, y: iy, z: iz, type: slab.type, protected: true };
    }
    return undefined;
  }

  has(x: number, y: number, z: number): boolean {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iz = Math.floor(z);
    if (this.blocks.has(voxelKey(ix, iy, iz))) return true;
    return this.getSlabAt(ix, iy, iz) !== undefined;
  }

  remove(x: number, y: number, z: number): VoxelEntry | undefined {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iz = Math.floor(z);
    const key = voxelKey(ix, iy, iz);
    const entry = this.blocks.get(key);
    if (!entry) return undefined;
    this.blocks.delete(key);
    const ck = columnKey(ix, iz);
    if (this.columnTopY.get(ck) === iy) {
      this.refreshColumnTop(ix, iz);
    }
    this.dirty = true;
    this.version++;
    return entry;
  }

  canPlaceAt(x: number, y: number, z: number): boolean {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iz = Math.floor(z);
    if (iy < -8 || iy > 32) return false;
    if (Math.abs(ix) > 165 || Math.abs(iz) > 165) return false;
    if (this.has(ix, iy, iz)) return false;

    // Prevent blocking spawn pads or forge pads directly
    for (const tid of TEAM_ORDER) {
      const cfg = TEAM_CONFIGS[tid];
      if (
        Math.abs(ix - Math.floor(cfg.spawnPos.x)) <= 1 &&
        Math.abs(iz - Math.floor(cfg.spawnPos.z)) <= 1 &&
        iy >= 1 &&
        iy <= 3
      ) {
        return false;
      }
      if (
        Math.abs(ix - Math.floor(cfg.forgePos.x)) <= 1 &&
        Math.abs(iz - Math.floor(cfg.forgePos.z)) <= 1 &&
        iy >= 1 &&
        iy <= 2
      ) {
        return false;
      }
    }
    return true;
  }

  isBoxColliding(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number): boolean {
    const startX = Math.floor(minX);
    const endX = Math.floor(maxX);
    const startY = Math.floor(minY);
    const endY = Math.floor(maxY);
    const startZ = Math.floor(minZ);
    const endZ = Math.floor(maxZ);

    if (endY < -18 || startY > 34 || endX < -170 || startX > 170 || endZ < -170 || startZ > 170) {
      return false;
    }

    // 1. Check analytical terrain slabs grouped by island
    for (let i = 0; i < this.islandColliders.length; i++) {
      const isl = this.islandColliders[i];
      if (
        maxX <= isl.minX ||
        minX >= isl.maxX ||
        maxY <= isl.minY ||
        minY >= isl.maxY ||
        maxZ <= isl.minZ ||
        minZ >= isl.maxZ
      ) {
        continue;
      }
      for (let s = 0; s < isl.slabs.length; s++) {
        const sl = isl.slabs[s];
        if (
          minX < sl.maxX &&
          maxX > sl.minX &&
          minY < sl.maxY &&
          maxY > sl.minY &&
          minZ < sl.maxZ &&
          maxZ > sl.minZ
        ) {
          return true;
        }
      }
    }

    // 2. Check placed blocks & beds
    for (let x = startX; x <= endX; x++) {
      for (let z = startZ; z <= endZ; z++) {
        const colTop = this.columnTopY.get(columnKey(x, z));
        if (colTop === undefined || startY > colTop) continue;
        const maxCheckY = endY < colTop ? endY : colTop;
        for (let y = startY; y <= maxCheckY; y++) {
          const b = this.blocks.get(voxelKey(x, y, z));
          if (b && isSolidForCollision(b.type)) {
            const top = isBedBlock(b.type) ? y + 0.56 : y + 1;
            if (minY < top && maxY > y && minX < x + 1 && maxX > x && minZ < z + 1 && maxZ > z) {
              return true;
            }
          }
        }
      }
    }
    return false;
  }

  /**
   * Checks if any block or island terrain slab lies between (ox,oy,oz) and maxDist.
   */
  raycast(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxDist = 6.5,
  ): VoxelHit | null {
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-6) return null;
    const ndx = dx / len;
    const ndy = dy / len;
    const ndz = dz / len;

    // 1. Closest hit against placed blocks & beds via DDA
    let bestHit: VoxelHit | null = null;
    {
      let x = Math.floor(ox);
      let y = Math.floor(oy);
      let z = Math.floor(oz);

      const stepX = ndx > 0 ? 1 : ndx < 0 ? -1 : 0;
      const stepY = ndy > 0 ? 1 : ndy < 0 ? -1 : 0;
      const stepZ = ndz > 0 ? 1 : ndz < 0 ? -1 : 0;

      const tDeltaX = stepX !== 0 ? Math.abs(1 / ndx) : Infinity;
      const tDeltaY = stepY !== 0 ? Math.abs(1 / ndy) : Infinity;
      const tDeltaZ = stepZ !== 0 ? Math.abs(1 / ndz) : Infinity;

      let tMaxX = stepX > 0 ? (x + 1 - ox) * tDeltaX : stepX < 0 ? (ox - x) * tDeltaX : Infinity;
      let tMaxY = stepY > 0 ? (y + 1 - oy) * tDeltaY : stepY < 0 ? (oy - y) * tDeltaY : Infinity;
      let tMaxZ = stepZ > 0 ? (z + 1 - oz) * tDeltaZ : stepZ < 0 ? (oz - z) * tDeltaZ : Infinity;

      let nx = 0;
      let ny = 0;
      let nz = 0;
      let dist = 0;

      for (let i = 0; i < 64; i++) {
        const entry = this.blocks.get(voxelKey(x, y, z));
        if (entry && i > 0) {
          bestHit = { x, y, z, nx, ny, nz, dist, entry };
          break;
        }

        if (tMaxX < tMaxY) {
          if (tMaxX < tMaxZ) {
            dist = tMaxX;
            if (dist > maxDist) break;
            x += stepX;
            tMaxX += tDeltaX;
            nx = -stepX;
            ny = 0;
            nz = 0;
          } else {
            dist = tMaxZ;
            if (dist > maxDist) break;
            z += stepZ;
            tMaxZ += tDeltaZ;
            nx = 0;
            ny = 0;
            nz = -stepZ;
          }
        } else {
          if (tMaxY < tMaxZ) {
            dist = tMaxY;
            if (dist > maxDist) break;
            y += stepY;
            tMaxY += tDeltaY;
            nx = 0;
            ny = -stepY;
            nz = 0;
          } else {
            dist = tMaxZ;
            if (dist > maxDist) break;
            z += stepZ;
            tMaxZ += tDeltaZ;
            nx = 0;
            ny = 0;
            nz = -stepZ;
          }
        }
      }
    }

    // 2. Check against island terrain slabs (keeps placement on slabs pixel-accurate!)
    const limitDist = bestHit ? bestHit.dist : maxDist;
    for (let i = 0; i < this.islandColliders.length; i++) {
      const isl = this.islandColliders[i];
      if (!rayIntersectsAABB(ox, oy, oz, ndx, ndy, ndz, isl.minX, isl.minY, isl.minZ, isl.maxX, isl.maxY, isl.maxZ, limitDist)) {
        continue;
      }
      for (let s = isl.slabs.length - 1; s >= 0; s--) {
        const sl = isl.slabs[s];
        const hit = rayIntersectsAABBWithNormal(
          ox,
          oy,
          oz,
          ndx,
          ndy,
          ndz,
          sl.minX,
          sl.minY,
          sl.minZ,
          sl.maxX,
          sl.maxY,
          sl.maxZ,
          bestHit ? bestHit.dist : maxDist,
        );
        if (hit && hit.dist > 0.01 && (!bestHit || hit.dist < bestHit.dist)) {
          const hx = ox + ndx * hit.dist - hit.nx * 0.01;
          const hy = oy + ndy * hit.dist - hit.ny * 0.01;
          const hz = oz + ndz * hit.dist - hit.nz * 0.01;
          const vx = Math.floor(hx);
          const vy = Math.floor(hy);
          const vz = Math.floor(hz);
          bestHit = {
            x: vx,
            y: vy,
            z: vz,
            nx: hit.nx,
            ny: hit.ny,
            nz: hit.nz,
            dist: hit.dist,
            entry: { x: vx, y: vy, z: vz, type: sl.type, protected: true },
          };
        }
      }
    }

    return bestHit;
  }

  /**
   * Returns highest solid block/slab Y top at integer (x, z) near or below startY, or null if void.
   */
  groundTopAt(x: number, z: number, startY = 12): number | null {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    let bestTop: number | null = null;

    const colTop = this.columnTopY.get(columnKey(ix, iz));
    if (colTop !== undefined) {
      const fromY = Math.min(Math.floor(startY), colTop);
      for (let y = fromY; y >= -12; y--) {
        const b = this.blocks.get(voxelKey(ix, y, iz));
        if (b) {
          bestTop = isBedBlock(b.type) ? y + 0.56 : y + 1;
          break;
        }
      }
    }

    for (let i = 0; i < this.islandColliders.length; i++) {
      const isl = this.islandColliders[i];
      if (ix < isl.minX || ix >= isl.maxX || iz < isl.minZ || iz >= isl.maxZ) continue;
      for (let s = 0; s < isl.slabs.length; s++) {
        const sl = isl.slabs[s];
        if (ix >= sl.minX && ix < sl.maxX && iz >= sl.minZ && iz < sl.maxZ && sl.minY <= startY) {
          if (bestTop === null || sl.maxY > bestTop) {
            bestTop = sl.maxY;
          }
        }
      }
    }

    return bestTop;
  }

  /**
   * Returns true if there is a solid block or slab directly beneath (x, z) within maxDrop of footY.
   * Used for crouch edge protection so players cannot walk off ledges even over lower platforms.
   */
  hasImmediateSupport(x: number, footY: number, z: number, maxDrop = 0.55): boolean {
    const ix = Math.floor(x);
    const iz = Math.floor(z);

    // Check terrain slabs
    for (let i = 0; i < this.islandColliders.length; i++) {
      const isl = this.islandColliders[i];
      if (ix < isl.minX || ix >= isl.maxX || iz < isl.minZ || iz >= isl.maxZ) continue;
      for (let s = 0; s < isl.slabs.length; s++) {
        const sl = isl.slabs[s];
        if (ix >= sl.minX && ix < sl.maxX && iz >= sl.minZ && iz < sl.maxZ) {
          if (sl.maxY <= footY + 0.08 && footY - sl.maxY <= maxDrop) {
            return true;
          }
        }
      }
    }

    // Check placed blocks & beds
    const colTop = this.columnTopY.get(columnKey(ix, iz));
    if (colTop === undefined) return false;
    const minY = Math.floor(footY - maxDrop - 1);
    if (colTop < minY) return false;
    const maxY = Math.min(Math.floor(footY + 0.05), colTop);
    for (let y = maxY; y >= minY; y--) {
      const b = this.blocks.get(voxelKey(ix, y, iz));
      if (b && isSolidForCollision(b.type)) {
        const top = isBedBlock(b.type) ? y + 0.56 : y + 1;
        if (top <= footY + 0.08 && footY - top <= maxDrop) {
          return true;
        }
      }
    }
    return false;
  }

  /**
   * Removes all bed voxels belonging to the specified team.
   */
  destroyTeamBed(team: TeamId): number {
    let removed = 0;
    const target: BlockType = `bed_${team}` as BlockType;
    for (const [k, v] of this.blocks.entries()) {
      if (v.type === target) {
        this.blocks.delete(k);
        this.refreshColumnTop(v.x, v.z);
        removed++;
      }
    }
    if (removed > 0) {
      this.dirty = true;
      this.version++;
    }
    return removed;
  }

  /**
   * Returns all placed non-bed blocks for single-InstancedMesh rendering.
   */
  getPlacedBlocks(): VoxelEntry[] {
    const out: VoxelEntry[] = [];
    for (const entry of this.blocks.values()) {
      if (isBedBlock(entry.type)) continue;
      if (entry.protected) continue;
      out.push(entry);
    }
    return out;
  }
}

function finalizeIslandBounds(
  id: string,
  kind: 'center' | 'base' | 'diamond',
  cx: number,
  cz: number,
  slabs: TerrainSlab[],
  team?: TeamId,
): IslandColliderGroup {
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < slabs.length; i++) {
    const s = slabs[i];
    if (s.minX < minX) minX = s.minX;
    if (s.minY < minY) minY = s.minY;
    if (s.minZ < minZ) minZ = s.minZ;
    if (s.maxX > maxX) maxX = s.maxX;
    if (s.maxY > maxY) maxY = s.maxY;
    if (s.maxZ > maxZ) maxZ = s.maxZ;
  }
  return { id, kind, team, cx, cz, minX, minY, minZ, maxX, maxY, maxZ, slabs };
}

export function generateBedWarsWorld(world: VoxelWorld) {
  world.clear();

  // 1. 44x44 Center Island ([-22..22)) with 16x16 Stepped Temple Pavilion, Generator Shrines, Ruined Arches & Rim Parapets
  {
    const slabs: TerrainSlab[] = [
      // Top grass platform (44x44: [-22..22))
      { minX: -CENTER_HALF, minY: 0, minZ: -CENTER_HALF, maxX: CENTER_HALF, maxY: 1, maxZ: CENTER_HALF, type: 'grass', role: 'top' },
      // Stepped underside layers
      { minX: -20, minY: -2, minZ: -20, maxX: 20, maxY: 0, maxZ: 20, type: 'dirt', role: 'underside' },
      { minX: -16, minY: -5, minZ: -16, maxX: 16, maxY: -2, maxZ: 16, type: 'stone', role: 'underside' },
      { minX: -11, minY: -8, minZ: -11, maxX: 11, maxY: -5, maxZ: 11, type: 'deepslate', role: 'underside' },
      { minX: -5, minY: -11, minZ: -5, maxX: 5, maxY: -8, maxZ: 5, type: 'deepslate', role: 'underside' },

      // Raised 16x16 central stone dais (y = 1..2)
      { minX: -CENTER_DAIS_HALF, minY: 1, minZ: -CENTER_DAIS_HALF, maxX: CENTER_DAIS_HALF, maxY: 2, maxZ: CENTER_DAIS_HALF, type: 'stone', role: 'dais' },
      // Short stairs on all 4 sides leading up onto the 16x16 dais (y = 1..1.5)
      { minX: -3, minY: 1, minZ: 8, maxX: 3, maxY: 1.5, maxZ: 10, type: 'cobble', role: 'dais' },
      { minX: -3, minY: 1, minZ: -10, maxX: 3, maxY: 1.5, maxZ: -8, type: 'cobble', role: 'dais' },
      { minX: 8, minY: 1, minZ: -3, maxX: 10, maxY: 1.5, maxZ: 3, type: 'cobble', role: 'dais' },
      { minX: -10, minY: 1, minZ: -3, maxX: -8, maxY: 1.5, maxZ: 3, type: 'cobble', role: 'dais' },
      // Low step curbs flanking stairs
      { minX: -8, minY: 1, minZ: 8, maxX: -3, maxY: 2.1, maxZ: 9, type: 'deepslate', role: 'trim' },
      { minX: 3, minY: 1, minZ: 8, maxX: 8, maxY: 2.1, maxZ: 9, type: 'deepslate', role: 'trim' },
      { minX: -8, minY: 1, minZ: -9, maxX: -3, maxY: 2.1, maxZ: -8, type: 'deepslate', role: 'trim' },
      { minX: 3, minY: 1, minZ: -9, maxX: 8, maxY: 2.1, maxZ: -8, type: 'deepslate', role: 'trim' },

      // Central emerald spire plinth + beacon (keeps (0,0,0) and (0,5,0) emerald_block)
      { minX: -1.5, minY: 2, minZ: -1.5, maxX: 2.5, maxY: 2.4, maxZ: 2.5, type: 'gold_block', role: 'dais' },
      { minX: -0.5, minY: 2.4, minZ: -0.5, maxX: 1.5, maxY: 3.8, maxZ: 1.5, type: 'deepslate', role: 'pillar' },
      { minX: 0, minY: 0, minZ: 0, maxX: 1, maxY: 8.2, maxZ: 1, type: 'emerald_block', role: 'beacon' },
    ];
    world.addShadowDecal({ x: 0.5, y: 2.02, z: 0.5, sx: 4.5, sz: 4.5 });

    // Temple Pavilion: 4 Corner Pillars with Gold Caps + Overhead Roof Frame Beams
    for (const [px, pz] of [
      [-6.5, -6.5],
      [6.5, -6.5],
      [-6.5, 6.5],
      [6.5, 6.5],
    ]) {
      slabs.push({ minX: px - 0.85, minY: 2, minZ: pz - 0.85, maxX: px + 0.85, maxY: 2.8, maxZ: pz + 0.85, type: 'deepslate', role: 'pillar' });
      slabs.push({ minX: px - 0.65, minY: 2.8, minZ: pz - 0.65, maxX: px + 0.65, maxY: 6.4, maxZ: pz + 0.65, type: 'stone', role: 'pillar' });
      slabs.push({ minX: px - 0.9, minY: 6.4, minZ: pz - 0.9, maxX: px + 0.9, maxY: 7.2, maxZ: pz + 0.9, type: 'gold_block', role: 'trim' });
      slabs.push({ minX: px - 0.4, minY: 8.0, minZ: pz - 0.4, maxX: px + 0.4, maxY: 8.7, maxZ: pz + 0.4, type: 'lantern', role: 'beacon' });
      world.addShadowDecal({ x: px, y: 2.02, z: pz, sx: 2.6, sz: 2.6 });
    }
    // Pavilion perimeter roof frame beams (y = 7.2..8.0) & skylight crown
    slabs.push({ minX: -7.4, minY: 7.2, minZ: -7.4, maxX: 7.4, maxY: 8.0, maxZ: -5.6, type: 'deepslate', role: 'trim' });
    slabs.push({ minX: -7.4, minY: 7.2, minZ: 5.6, maxX: 7.4, maxY: 8.0, maxZ: 7.4, type: 'deepslate', role: 'trim' });
    slabs.push({ minX: -7.4, minY: 7.2, minZ: -5.6, maxX: -5.6, maxY: 8.0, maxZ: 5.6, type: 'deepslate', role: 'trim' });
    slabs.push({ minX: 5.6, minY: 7.2, minZ: -5.6, maxX: 7.4, maxY: 8.0, maxZ: 5.6, type: 'deepslate', role: 'trim' });
    slabs.push({ minX: -5.6, minY: 7.4, minZ: -0.5, maxX: -1.8, maxY: 8.0, maxZ: 0.5, type: 'stone', role: 'trim' });
    slabs.push({ minX: 1.8, minY: 7.4, minZ: -0.5, maxX: 5.6, maxY: 8.0, maxZ: 0.5, type: 'stone', role: 'trim' });
    slabs.push({ minX: -0.5, minY: 7.4, minZ: -5.6, maxX: 0.5, maxY: 8.0, maxZ: -1.8, type: 'stone', role: 'trim' });
    slabs.push({ minX: -0.5, minY: 7.4, minZ: 1.8, maxX: 0.5, maxY: 8.0, maxZ: 5.6, type: 'stone', role: 'trim' });
    slabs.push({ minX: -2.0, minY: 7.4, minZ: -2.0, maxX: 2.0, maxY: 8.1, maxZ: -1.3, type: 'gold_block', role: 'trim' });
    slabs.push({ minX: -2.0, minY: 7.4, minZ: 1.3, maxX: 2.0, maxY: 8.1, maxZ: 2.0, type: 'gold_block', role: 'trim' });
    slabs.push({ minX: -2.0, minY: 7.4, minZ: -1.3, maxX: -1.3, maxY: 8.1, maxZ: 1.3, type: 'gold_block', role: 'trim' });
    slabs.push({ minX: 1.3, minY: 7.4, minZ: -1.3, maxX: 2.0, maxY: 8.1, maxZ: 1.3, type: 'gold_block', role: 'trim' });

    // 4 Emerald/Diamond Generator Shrines around the 16x16 dais (inlaid pad + stone curbs + LOD shrine pedestal)
    const pylonCoords: Array<{ px: number; pz: number; gemType: BlockType; crystalHex: number }> = [
      { px: 11, pz: 0, gemType: 'emerald_block', crystalHex: 0x34d399 },
      { px: -11, pz: 0, gemType: 'emerald_block', crystalHex: 0x34d399 },
      { px: 0, pz: 11, gemType: 'diamond_block', crystalHex: 0x38bdf8 },
      { px: 0, pz: -11, gemType: 'diamond_block', crystalHex: 0x38bdf8 },
    ];
    for (const { px, pz, gemType, crystalHex } of pylonCoords) {
      slabs.push({ minX: px - 1, minY: 0, minZ: pz - 1, maxX: px + 2, maxY: 1, maxZ: pz + 2, type: gemType, role: 'pad' });
      if (px !== 0) {
        slabs.push({ minX: px - 1, minY: 1, minZ: pz - 2, maxX: px + 2, maxY: 1.45, maxZ: pz - 1, type: 'stone', role: 'trim' });
        slabs.push({ minX: px - 1, minY: 1, minZ: pz + 2, maxX: px + 2, maxY: 1.45, maxZ: pz + 3, type: 'stone', role: 'trim' });
      } else {
        slabs.push({ minX: px - 2, minY: 1, minZ: pz - 1, maxX: px - 1, maxY: 1.45, maxZ: pz + 2, type: 'stone', role: 'trim' });
        slabs.push({ minX: px + 2, minY: 1, minZ: pz - 1, maxX: px + 3, maxY: 1.45, maxZ: pz + 2, type: 'stone', role: 'trim' });
      }
      const sx = px === 0 ? Math.sign(pz) * 3 : px;
      const sz = pz === 0 ? -Math.sign(px) * 3 : pz;
      slabs.push({ minX: sx - 0.8, minY: 1, minZ: sz - 0.8, maxX: sx + 1.8, maxY: 4.5, maxZ: sz + 1.8, type: 'stone', role: 'collider' });
      world.addLandmark({
        kind: 'shrine',
        x: sx + 0.5,
        y: 1,
        z: sz + 0.5,
        rotY: 0,
        scale: 1.0,
        bbW: 3.0,
        bbH: 4.8,
        crystalHex,
      });
      world.addShadowDecal({ x: sx + 0.5, y: 1.02, z: sz + 0.5, sx: 2.8, sz: 2.8 });
    }

    // 4 Ruined Archways / Stone Gate Monuments facing the 4 base directions (±17.5)
    // Leaves center [-3.2..3.2] open so (0, 1, 20) & z=20..24.5 stay unobstructed
    for (const [gx, gz, rotY] of [
      [17.5, 0, Math.PI / 2],
      [-17.5, 0, Math.PI / 2],
      [0, 17.5, 0],
      [0, -17.5, 0],
    ] as Array<[number, number, number]>) {
      if (gx !== 0) {
        slabs.push({ minX: gx - 0.9, minY: 1, minZ: -4.2, maxX: gx + 0.9, maxY: 5.2, maxZ: -2.6, type: 'stone', role: 'collider' });
        slabs.push({ minX: gx - 0.9, minY: 1, minZ: 2.6, maxX: gx + 0.9, maxY: 5.2, maxZ: 4.2, type: 'stone', role: 'collider' });
        world.addShadowDecal({ x: gx, y: 1.02, z: -3.4, sx: 2.4, sz: 2.4 });
        world.addShadowDecal({ x: gx, y: 1.02, z: 3.4, sx: 2.4, sz: 2.4 });
      } else {
        slabs.push({ minX: -4.2, minY: 1, minZ: gz - 0.9, maxX: -2.6, maxY: 5.2, maxZ: gz + 0.9, type: 'stone', role: 'collider' });
        slabs.push({ minX: 2.6, minY: 1, minZ: gz - 0.9, maxX: 4.2, maxY: 5.2, maxZ: gz + 0.9, type: 'stone', role: 'collider' });
        world.addShadowDecal({ x: -3.4, y: 1.02, z: gz, sx: 2.4, sz: 2.4 });
        world.addShadowDecal({ x: 3.4, y: 1.02, z: gz, sx: 2.4, sz: 2.4 });
      }
      world.addLandmark({ kind: 'archway', x: gx, y: 1, z: gz, rotY, scale: 1.0, bbW: 7.4, bbH: 5.6 });
    }

    // Outer Raised Stone Rim / Parapet along 44x44 edge (leaving 9-block wide cardinal bridge openings)
    for (const edge of [-22, 21]) {
      slabs.push({ minX: -19, minY: 1, minZ: edge, maxX: -4.5, maxY: 1.7, maxZ: edge + 1, type: 'stone', role: 'trim' });
      slabs.push({ minX: 4.5, minY: 1, minZ: edge, maxX: 19, maxY: 1.7, maxZ: edge + 1, type: 'stone', role: 'trim' });
      slabs.push({ minX: edge, minY: 1, minZ: -19, maxX: edge + 1, maxY: 1.7, maxZ: -4.5, type: 'stone', role: 'trim' });
      slabs.push({ minX: edge, minY: 1, minZ: 4.5, maxX: edge + 1, maxY: 1.7, maxZ: 19, type: 'stone', role: 'trim' });
    }

    // 4 Corner Bastion Watchtowers on the 44x44 Center Island (Near 3D <-> 2-triangle Billboard LOD)
    for (const [wx, wz] of [
      [-19, -19],
      [19, -19],
      [-19, 19],
      [19, 19],
    ]) {
      slabs.push({ minX: wx - 1.4, minY: 1, minZ: wz - 1.4, maxX: wx + 1.4, maxY: 6.2, maxZ: wz + 1.4, type: 'deepslate', role: 'collider' });
      world.addLandmark({ kind: 'watchtower', x: wx, y: 1, z: wz, rotY: 0, scale: 1.0, bbW: 3.4, bbH: 6.6, colorHex: 0xfacc15 });
      world.addShadowDecal({ x: wx, y: 1.02, z: wz, sx: 3.8, sz: 3.8 });
    }

    // Scattered Low Stone Cover Walls in outer Center quadrants
    for (const [cx, cz, horiz] of [
      [13, 10, true],
      [-13, -10, true],
      [13, -10, false],
      [-13, 10, false],
    ] as Array<[number, number, boolean]>) {
      if (horiz) {
        slabs.push({ minX: cx - 1.6, minY: 1, minZ: cz - 0.5, maxX: cx + 1.6, maxY: 2.0, maxZ: cz + 0.5, type: 'cobble', role: 'trim' });
      } else {
        slabs.push({ minX: cx - 0.5, minY: 1, minZ: cz - 1.6, maxX: cx + 0.5, maxY: 2.0, maxZ: cz + 1.6, type: 'cobble', role: 'trim' });
      }
    }

    const centerIdx = world.addIslandCollider(finalizeIslandBounds('center', 'center', 0, 0, slabs));

    // Stylized Trees around outer rim (Near 3D <-> 2-triangle Billboard LOD + fake baked shadow decal)
    const centerTrees: Array<[number, number, number]> = [
      [-18, -9, 1.0],
      [-18, 9, 0.95],
      [18, -9, 0.98],
      [18, 9, 1.04],
      [-9, -18, 0.96],
      [9, -18, 1.02],
      [-9, 18, 1.0],
      [9, 18, 0.94],
    ];
    for (let i = 0; i < centerTrees.length; i++) {
      const [tx, tz, sc] = centerTrees[i];
      world.addLandmark({ kind: 'tree', x: tx, y: 1, z: tz, rotY: i * 0.9, scale: sc, bbW: 3.1 * sc, bbH: 4.8 * sc });
      world.addShadowDecal({ x: tx, y: 1.02, z: tz, sx: 2.8 * sc, sz: 2.8 * sc });
    }

    // Minor static boulders & moss merged into Center static geometry
    for (const [rx, rz, sc] of [
      [-14.5, -14.5, 1.0],
      [14.5, -14.5, 0.95],
      [-14.5, 14.5, 0.98],
      [14.5, 14.5, 1.05],
    ]) {
      world.addProp({ islandIdx: centerIdx, kind: 'rock', x: rx, y: 1, z: rz, rotY: rx + rz, scale: sc });
    }
    for (const [mx, mz] of [
      [-12, -6],
      [12, 6],
      [-6, 12],
      [6, -12],
      [-17, -14],
      [17, 14],
    ]) {
      world.addProp({ islandIdx: centerIdx, kind: 'moss', x: mx, y: 1.01, z: mz, rotY: (mx + mz) * 0.4, scale: 0.9 });
    }
  }

  // 2. Four 10x10 Diamond Islands at (±42, ±42)
  for (let i = 0; i < DIAMOND_ISLANDS.length; i++) {
    const dia = DIAMOND_ISLANDS[i];
    const slabs: TerrainSlab[] = [
      { minX: dia.x - DIAMOND_HALF, minY: 0, minZ: dia.z - DIAMOND_HALF, maxX: dia.x + DIAMOND_HALF, maxY: 1, maxZ: dia.z + DIAMOND_HALF, type: 'stone', role: 'top' },
      { minX: dia.x - 4, minY: -2, minZ: dia.z - 4, maxX: dia.x + 4, maxY: 0, maxZ: dia.z + 4, type: 'dirt', role: 'underside' },
      { minX: dia.x - 2, minY: -5, minZ: dia.z - 2, maxX: dia.x + 2, maxY: -2, maxZ: dia.z + 2, type: 'deepslate', role: 'underside' },
      { minX: dia.x - 1, minY: 0, minZ: dia.z - 1, maxX: dia.x + 2, maxY: 1, maxZ: dia.z + 2, type: 'diamond_block', role: 'pad' },
      { minX: dia.x, minY: 1, minZ: dia.z, maxX: dia.x + 1, maxY: 3.6, maxZ: dia.z + 1, type: 'diamond_block', role: 'beacon' },
    ];
    for (const [ox, oz] of [
      [-3.5, -3.5],
      [3.5, -3.5],
      [-3.5, 3.5],
      [3.5, 3.5],
    ]) {
      slabs.push({ minX: dia.x + ox - 0.4, minY: 1, minZ: dia.z + oz - 0.4, maxX: dia.x + ox + 0.4, maxY: 2.6, maxZ: dia.z + oz + 0.4, type: 'deepslate', role: 'pillar' });
      slabs.push({ minX: dia.x + ox - 0.45, minY: 2.6, minZ: dia.z + oz - 0.45, maxX: dia.x + ox + 0.45, maxY: 2.95, maxZ: dia.z + oz + 0.45, type: 'gold_block', role: 'trim' });
      slabs.push({ minX: dia.x + ox - 0.3, minY: 2.95, minZ: dia.z + oz - 0.3, maxX: dia.x + ox + 0.3, maxY: 3.5, maxZ: dia.z + oz + 0.3, type: 'lantern', role: 'beacon' });
    }
    world.addShadowDecal({ x: dia.x + 0.5, y: 1.02, z: dia.z + 0.5, sx: 2.6, sz: 2.6 });
    world.addLandmark({
      kind: 'shrine',
      x: dia.x + 0.5,
      y: 1,
      z: dia.z + 0.5,
      rotY: 0,
      scale: 0.9,
      bbW: 2.8,
      bbH: 4.5,
      crystalHex: 0x38bdf8,
    });
    world.addIslandCollider(finalizeIslandBounds(`diamond_${i}`, 'diamond', dia.x, dia.z, slabs));
  }

  // 3. Four 26x26 Base Islands at 68 blocks distance (W/E/N/S) with compact Bedwars structures
  for (const tid of TEAM_ORDER) {
    const cfg = TEAM_CONFIGS[tid];
    const cx = cfg.islandCenter.x;
    const cz = cfg.islandCenter.z;
    const fxDir = cfg.bridgeDir.x;
    const fzDir = cfg.bridgeDir.z;
    const sxDir = -fzDir;
    const szDir = fxDir;

    const slabs: TerrainSlab[] = [
      // 26x26 grass top slab
      { minX: cx - BASE_HALF, minY: 0, minZ: cz - BASE_HALF, maxX: cx + BASE_HALF, maxY: 1, maxZ: cz + BASE_HALF, type: 'grass', role: 'top' },
      // Stepped underside layers
      { minX: cx - 12, minY: -2, minZ: cz - 12, maxX: cx + 12, maxY: 0, maxZ: cz + 12, type: 'dirt', role: 'underside' },
      { minX: cx - 9, minY: -5, minZ: cz - 9, maxX: cx + 9, maxY: -2, maxZ: cz + 9, type: 'stone', role: 'underside' },
      { minX: cx - 5, minY: -8, minZ: cz - 5, maxX: cx + 5, maxY: -5, maxZ: cz + 5, type: 'deepslate', role: 'underside' },
    ];

    const toWorldXZ = (along: number, side: number): [number, number] => [
      cx + fxDir * along + sxDir * side,
      cz + fzDir * along + szDir * side,
    ];

    const pushLocalSlab = (
      alongMin: number,
      alongMax: number,
      sideMin: number,
      sideMax: number,
      minY: number,
      maxY: number,
      type: BlockType,
      role: SlabRole,
    ) => {
      const [p1x, p1z] = toWorldXZ(alongMin, sideMin);
      const [p2x, p2z] = toWorldXZ(alongMax, sideMax);
      slabs.push({
        minX: Math.min(p1x, p2x),
        minY,
        minZ: Math.min(p1z, p2z),
        maxX: Math.max(p1x, p2x),
        maxY,
        maxZ: Math.max(p1z, p2z),
        type,
        role,
      });
    };

    // Main central stone courtyard walkway
    pushLocalSlab(-9, 13, -2.5, 2.5, 0, 1, 'stone', 'pad');

    // Spawn ring / pad with team wool + gold outer trim border (keeps spawnPos y=1..2 clear)
    pushLocalSlab(-4, 0, -2, 2, 0, 1, cfg.woolBlock, 'pad');
    pushLocalSlab(-5, -4, -3, 3, 0, 1, 'gold_block', 'pad');
    pushLocalSlab(0, 1, -3, 3, 0, 1, 'gold_block', 'pad');
    pushLocalSlab(-4, 0, -3, -2, 0, 1, 'gold_block', 'pad');
    pushLocalSlab(-4, 0, 2, 3, 0, 1, 'gold_block', 'pad');

    // Bed platform pad (planks) + Bed Bunker canopy (4 pillars, low guard curbs, overhead team trim)
    const bx = Math.floor(cfg.bedPos.x);
    const bz = Math.floor(cfg.bedPos.z);
    slabs.push({ minX: bx - 1, minY: 0, minZ: bz - 1, maxX: bx + 2, maxY: 1, maxZ: bz + 2, type: 'planks', role: 'pad' });
    world.addShadowDecal({ x: cfg.bedPos.x + cfg.bedPos.dx * 0.5, y: 1.02, z: cfg.bedPos.z + cfg.bedPos.dz * 0.5, sx: 2.2, sz: 2.2 });

    for (const [a1, a2] of [
      [2.6, 3.4],
      [6.4, 7.2],
    ]) {
      for (const [s1, s2] of [
        [-2.6, -1.8],
        [1.8, 2.6],
      ]) {
        pushLocalSlab(a1, a2, s1, s2, 1, 3.2, 'stone', 'pillar');
        pushLocalSlab(a1, a2, s1, s2, 3.2, 3.55, 'gold_block', 'trim');
        const [px, pz] = toWorldXZ((a1 + a2) * 0.5, (s1 + s2) * 0.5);
        world.addShadowDecal({ x: px, y: 1.02, z: pz, sx: 1.4, sz: 1.4 });
      }
    }
    pushLocalSlab(2.6, 3.4, -1.8, -1.0, 1, 1.7, 'planks', 'trim');
    pushLocalSlab(2.6, 3.4, 1.0, 1.8, 1, 1.7, 'planks', 'trim');
    pushLocalSlab(6.4, 7.2, -1.8, -1.0, 1, 1.7, 'planks', 'trim');
    pushLocalSlab(6.4, 7.2, 1.0, 1.8, 1, 1.7, 'planks', 'trim');
    pushLocalSlab(2.6, 7.2, -2.6, -1.8, 3.55, 4.0, cfg.woolBlock, 'trim');
    pushLocalSlab(2.6, 7.2, 1.8, 2.6, 3.55, 4.0, cfg.woolBlock, 'trim');
    pushLocalSlab(2.6, 3.4, -1.8, 1.8, 3.55, 4.0, 'planks', 'trim');
    pushLocalSlab(6.4, 7.2, -1.8, 1.8, 3.55, 4.0, 'planks', 'trim');
    pushLocalSlab(3.8, 6.0, -1.6, 1.6, 3.85, 4.2, cfg.woolBlock, 'trim');

    // Team bed (2 breakable voxels stored directly in world.blocks)
    world.set(cfg.bedPos.x, cfg.bedPos.y, cfg.bedPos.z, cfg.bedBlock, false, tid);
    world.set(cfg.bedPos.x + cfg.bedPos.dx, cfg.bedPos.y, cfg.bedPos.z + cfg.bedPos.dz, cfg.bedBlock, false, tid);

    // Generator Pit around forgePos (along = -8)
    const fgx = Math.floor(cfg.forgePos.x);
    const fgz = Math.floor(cfg.forgePos.z);
    slabs.push({ minX: fgx - 1, minY: 0, minZ: fgz - 1, maxX: fgx + 2, maxY: 1, maxZ: fgz + 2, type: 'forge_plate', role: 'pad' });
    slabs.push({ minX: fgx, minY: 0, minZ: fgz, maxX: fgx + 1, maxY: 1, maxZ: fgz + 1, type: 'gold_block', role: 'pad' });
    pushLocalSlab(-9.8, -6.5, -2.6, -1.8, 1, 1.6, 'stone', 'trim');
    pushLocalSlab(-9.8, -6.5, 1.8, 2.6, 1, 1.6, 'stone', 'trim');
    pushLocalSlab(-9.8, -9.0, -1.8, 1.8, 1, 1.6, 'deepslate', 'trim');
    // Rear Forge Arch behind pit
    pushLocalSlab(-12.2, -10.8, -4.5, -2.8, 1, 5.4, 'deepslate', 'pillar');
    pushLocalSlab(-12.2, -10.8, 2.8, 4.5, 1, 5.4, 'deepslate', 'pillar');
    pushLocalSlab(-12.2, -10.6, -4.5, 4.5, 5.4, 6.1, cfg.woolBlock, 'trim');
    pushLocalSlab(-12.0, -10.8, -3.5, 3.5, 6.1, 6.5, 'gold_block', 'trim');

    // Item Shop Stall behind shopNpcPos (along = -2, side = +7)
    pushLocalSlab(-4.8, 0.8, 8.2, 12.2, 0, 1, 'stone', 'pad');
    pushLocalSlab(-4.4, 0.4, 8.2, 9.0, 1, 1.8, 'planks', 'trim'); // wooden stall counter
    pushLocalSlab(-4.4, -3.7, 8.3, 9.0, 1, 3.6, 'wood_log', 'pillar');
    pushLocalSlab(-0.3, 0.4, 8.3, 9.0, 1, 3.6, 'wood_log', 'pillar');
    pushLocalSlab(-4.4, -3.7, 11.4, 12.1, 1, 3.6, 'wood_log', 'pillar');
    pushLocalSlab(-0.3, 0.4, 11.4, 12.1, 1, 3.6, 'wood_log', 'pillar');
    pushLocalSlab(-4.8, 0.8, 8.0, 12.4, 3.6, 4.05, cfg.woolBlock, 'trim');
    pushLocalSlab(-4.2, 0.2, 8.0, 12.4, 4.05, 4.3, 'gold_block', 'trim');
    pushLocalSlab(-2.3, -1.7, 8.4, 9.0, 3.15, 3.6, 'lantern', 'beacon');
    // Blocky shopkeeper silhouette behind counter
    pushLocalSlab(-2.3, -1.7, 10.0, 10.7, 1, 2.1, 'deepslate', 'pillar');
    pushLocalSlab(-2.3, -1.7, 10.0, 10.7, 2.1, 2.55, 'gold_block', 'trim');

    // Upgrade / Team Chest Area behind upgradeNpcPos (along = -2, side = -7)
    pushLocalSlab(-4.8, 0.8, -12.2, -8.2, 1, 1.2, 'stone', 'dais');
    pushLocalSlab(-4.8, 0.8, -12.2, -11.4, 1.2, 2.8, 'deepslate', 'pillar');
    pushLocalSlab(-4.8, 0.8, -12.2, -11.4, 2.8, 3.15, 'gold_block', 'trim');

    // Bridge Launch Pad facing Center + Gatehouse Archway (LOD) + Banner Posts
    pushLocalSlab(10, 11.8, -4.4, -2.6, 1, 5.6, 'deepslate', 'collider');
    pushLocalSlab(10, 11.8, 2.6, 4.4, 1, 5.6, 'deepslate', 'collider');
    const [gx, gz] = toWorldXZ(10.9, 0);
    world.addLandmark({ kind: 'archway', x: gx, y: 1, z: gz, rotY: Math.atan2(sxDir, szDir), scale: 1.0, bbW: 7.4, bbH: 5.6 });
    const [gp1x, gp1z] = toWorldXZ(10.9, -3.5);
    const [gp2x, gp2z] = toWorldXZ(10.9, 3.5);
    world.addShadowDecal({ x: gp1x, y: 1.02, z: gp1z, sx: 2.2, sz: 2.2 });
    world.addShadowDecal({ x: gp2x, y: 1.02, z: gp2z, sx: 2.2, sz: 2.2 });

    // Launch deck extending slightly toward center + wool side trim
    pushLocalSlab(13, 16, -2, 2, 0, 1, 'planks', 'pad');
    pushLocalSlab(13, 16, -2.5, -2, 0, 1, cfg.woolBlock, 'pad');
    pushLocalSlab(13, 16, 2, 2.5, 0, 1, cfg.woolBlock, 'pad');

    // Outer Rim Parapets along 26x26 edges (leaving 7-block bridge opening at side=-3.5..3.5 on along=+12..13)
    pushLocalSlab(12, 13, -10, -3.5, 1, 1.8, 'stone', 'trim');
    pushLocalSlab(12, 13, 3.5, 10, 1, 1.8, 'stone', 'trim');
    pushLocalSlab(-13, -12, -10, 10, 1, 1.8, 'stone', 'trim');
    pushLocalSlab(-10, 10, -13, -12, 1, 1.8, 'stone', 'trim');
    pushLocalSlab(-10, 10, 12, 13, 1, 1.8, 'stone', 'trim');

    // 4 Corner Watchtowers (Near 3D <-> 2-triangle Billboard LOD + shadow decals)
    for (const [al, sd] of [
      [-11, -11],
      [11, -11],
      [-11, 11],
      [11, 11],
    ]) {
      pushLocalSlab(al - 1.3, al + 1.3, sd - 1.3, sd + 1.3, 1, 5.8, 'deepslate', 'collider');
      const [wx, wz] = toWorldXZ(al, sd);
      world.addLandmark({
        kind: 'watchtower',
        x: wx,
        y: 1,
        z: wz,
        rotY: Math.atan2(fxDir, fzDir),
        scale: 0.92,
        bbW: 3.1,
        bbH: 6.1,
        colorHex: cfg.hexInt,
      });
      world.addShadowDecal({ x: wx, y: 1.02, z: wz, sx: 3.4, sz: 3.4 });
    }

    // 2 Stylized Trees per Base (Near 3D <-> 2-triangle Billboard LOD + shadow decals)
    for (const [ta, ts, sc] of [
      [5.5, -9, 0.9],
      [5.5, 9, 0.95],
    ]) {
      const [tx, tz] = toWorldXZ(ta, ts);
      world.addLandmark({ kind: 'tree', x: tx, y: 1, z: tz, rotY: ta + ts, scale: sc, bbW: 2.9 * sc, bbH: 4.5 * sc });
      world.addShadowDecal({ x: tx, y: 1.02, z: tz, sx: 2.5 * sc, sz: 2.5 * sc });
    }

    // Distant Base Silhouette Billboard (shown at 82–128 units across void when distant)
    world.addLandmark({
      kind: 'base',
      x: cx,
      y: 0,
      z: cz,
      rotY: 0,
      scale: 1.0,
      bbW: 28,
      bbH: 17,
      colorHex: cfg.hexInt,
    });

    const baseIdx = world.addIslandCollider(finalizeIslandBounds(`base_${tid}`, 'base', cx, cz, slabs, tid));

    // Static minor props merged directly into this base's single mesh (zero extra draw calls)
    const [ch1x, ch1z] = toWorldXZ(-3.2, -9.8);
    const [ch2x, ch2z] = toWorldXZ(-0.8, -9.8);
    const chestRot = Math.atan2(sxDir, szDir);
    world.addProp({ islandIdx: baseIdx, kind: 'chest', x: ch1x, y: 1.2, z: ch1z, rotY: chestRot, scale: 0.95 });
    world.addProp({ islandIdx: baseIdx, kind: 'chest', x: ch2x, y: 1.2, z: ch2z, rotY: chestRot, scale: 0.95 });

    for (const sSide of [-3.2, 3.2]) {
      const [bxPos, bzPos] = toWorldXZ(12.2, sSide);
      world.addProp({
        islandIdx: baseIdx,
        kind: 'banner',
        x: bxPos,
        y: 1.0,
        z: bzPos,
        rotY: Math.atan2(fxDir, fzDir),
        scale: 0.95,
        colorHex: cfg.hexInt,
      });
    }

    for (const [ra, rs, sc] of [
      [-8, 6.2, 0.88],
      [-8, -6.2, 0.92],
    ]) {
      const [rx, rz] = toWorldXZ(ra, rs);
      world.addProp({ islandIdx: baseIdx, kind: 'rock', x: rx, y: 1, z: rz, rotY: ra * 0.7, scale: sc });
    }
    for (const [ma, ms] of [
      [8.5, -5.5],
      [8.5, 5.5],
    ]) {
      const [mx, mz] = toWorldXZ(ma, ms);
      world.addProp({ islandIdx: baseIdx, kind: 'moss', x: mx, y: 1.01, z: mz, rotY: ma * 0.5, scale: 0.85 });
    }
  }
}
