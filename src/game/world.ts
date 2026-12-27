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

export type LandmarkKind = 'pagoda' | 'shipMast' | 'pine' | 'crystal' | 'ship';

export interface ArenaLandmark {
  kind: LandmarkKind;
  team?: TeamId;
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
    if (!isProtected && !isBedBlock(type) && this.getSlabAt(ix, iy, iz) !== undefined) {
      // Cell is already part of a solid island slab; do not overlap
      return;
    }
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
        iy >= Math.floor(cfg.spawnPos.y) &&
        iy <= Math.floor(cfg.spawnPos.y) + 2
      ) {
        return false;
      }
      if (
        Math.abs(ix - Math.floor(cfg.forgePos.x)) <= 1 &&
        Math.abs(iz - Math.floor(cfg.forgePos.z)) <= 1 &&
        iy >= Math.floor(cfg.forgePos.y) &&
        iy <= Math.floor(cfg.forgePos.y) + 1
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
   * Returns highest solid block/slab Y top intersecting a 2D AABB footprint below startY,
   * preventing players on deck/ledge edges from missing floor snaps.
   */
  groundTopAtBox(minX: number, minZ: number, maxX: number, maxZ: number, startY = 12): number | null {
    let bestTop: number | null = null;

    const startIX = Math.floor(minX);
    const endIX = Math.floor(maxX);
    const startIZ = Math.floor(minZ);
    const endIZ = Math.floor(maxZ);
    for (let ix = startIX; ix <= endIX; ix++) {
      for (let iz = startIZ; iz <= endIZ; iz++) {
        const colTop = this.columnTopY.get(columnKey(ix, iz));
        if (colTop === undefined) continue;
        const fromY = Math.min(Math.floor(startY), colTop);
        for (let y = fromY; y >= -12; y--) {
          const b = this.blocks.get(voxelKey(ix, y, iz));
          if (b) {
            const top = isBedBlock(b.type) ? y + 0.56 : y + 1;
            if (top <= startY + 0.1 && (bestTop === null || top > bestTop)) {
              bestTop = top;
            }
            break;
          }
        }
      }
    }

    for (let i = 0; i < this.islandColliders.length; i++) {
      const isl = this.islandColliders[i];
      if (maxX <= isl.minX || minX >= isl.maxX || maxZ <= isl.minZ || minZ >= isl.maxZ) continue;
      for (let s = 0; s < isl.slabs.length; s++) {
        const sl = isl.slabs[s];
        if (minX < sl.maxX && maxX > sl.minX && minZ < sl.maxZ && maxZ > sl.minZ && sl.minY <= startY && sl.maxY <= startY + 0.1) {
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

function addTerracedUnderside(
  slabs: TerrainSlab[],
  cx: number,
  cz: number,
  halfW: number,
  halfD: number,
  isCenter: boolean,
) {
  if (isCenter) {
    // Tiered sand/dirt shelf beneath 44x44 top
    slabs.push({ minX: cx - halfW + 1.5, minY: -1.6, minZ: cz - halfD + 1.5, maxX: cx + halfW - 1.5, maxY: 0, maxZ: cz + halfD - 1.5, type: 'endstone', role: 'underside' });
    // Protruding rocky crag overhangs along corners and flanks (non-rectangular silhouette)
    for (const [sx, sz] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ]) {
      slabs.push({
        minX: cx + (sx < 0 ? -halfW + 1 : halfW - 9),
        minY: -3.4,
        minZ: cz + (sz < 0 ? -halfD + 1 : halfD - 9),
        maxX: cx + (sx < 0 ? -halfW + 9 : halfW - 1),
        maxY: -1.2,
        maxZ: cz + (sz < 0 ? -halfD + 9 : halfD - 1),
        type: 'dirt',
        role: 'underside',
      });
      slabs.push({
        minX: cx + (sx < 0 ? -15 : 8),
        minY: -6.5,
        minZ: cz + (sz < 0 ? -15 : 8),
        maxX: cx + (sx < 0 ? -8 : 15),
        maxY: -3.0,
        maxZ: cz + (sz < 0 ? -8 : 15),
        type: 'stone',
        role: 'underside',
      });
    }
    // Stepped dirt, stone, and tapered deepslate crag terraces
    slabs.push({ minX: cx - 18.5, minY: -3.8, minZ: cz - 18.5, maxX: cx + 18.5, maxY: -1.6, maxZ: cz + 18.5, type: 'dirt', role: 'underside' });
    slabs.push({ minX: cx - 14.5, minY: -6.8, minZ: cz - 14.5, maxX: cx + 14.5, maxY: -3.8, maxZ: cz + 14.5, type: 'stone', role: 'underside' });
    slabs.push({ minX: cx - 9.5, minY: -9.8, minZ: cz - 9.5, maxX: cx + 9.5, maxY: -6.8, maxZ: cz + 9.5, type: 'cobble', role: 'underside' });
    slabs.push({ minX: cx - 5.0, minY: -13.0, minZ: cz - 5.0, maxX: cx + 5.0, maxY: -9.8, maxZ: cz + 5.0, type: 'deepslate', role: 'underside' });
    slabs.push({ minX: cx - 2.2, minY: -15.5, minZ: cz - 2.2, maxX: cx + 2.2, maxY: -13.0, maxZ: cz + 2.2, type: 'deepslate', role: 'underside' });
    return;
  }

  // 26x26 Sky-Ship floating island terraced cliff layers
  slabs.push({ minX: cx - halfW + 1.0, minY: -1.5, minZ: cz - halfD + 1.0, maxX: cx + halfW - 1.0, maxY: 0, maxZ: cz + halfD - 1.0, type: 'endstone', role: 'underside' });
  slabs.push({ minX: cx - 10.5, minY: -3.5, minZ: cz - 10.5, maxX: cx + 10.5, maxY: -1.5, maxZ: cz + 10.5, type: 'dirt', role: 'underside' });
  for (const [sx, sz] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ]) {
    slabs.push({
      minX: cx + (sx < 0 ? -11.5 : 5.5),
      minY: -3.8,
      minZ: cz + (sz < 0 ? -11.5 : 5.5),
      maxX: cx + (sx < 0 ? -5.5 : 11.5),
      maxY: -1.2,
      maxZ: cz + (sz < 0 ? -5.5 : 11.5),
      type: 'stone',
      role: 'underside',
    });
  }
  slabs.push({ minX: cx - 7.8, minY: -6.2, minZ: cz - 7.8, maxX: cx + 7.8, maxY: -3.5, maxZ: cz + 7.8, type: 'stone', role: 'underside' });
  slabs.push({ minX: cx - 4.4, minY: -9.0, minZ: cz - 4.4, maxX: cx + 4.4, maxY: -6.2, maxZ: cz + 4.4, type: 'deepslate', role: 'underside' });
  slabs.push({ minX: cx - 1.8, minY: -11.2, minZ: cz - 1.8, maxX: cx + 1.8, maxY: -9.0, maxZ: cz + 1.8, type: 'deepslate', role: 'underside' });
}

export function generateBedWarsWorld(world: VoxelWorld) {
  world.clear();

  // 1. 44x44 Center Island = Tiered Pagoda / Sky Citadel with 4 clear cardinal docking causeways
  {
    const slabs: TerrainSlab[] = [
      // Top grass platform (44x44: [-22..22))
      { minX: -CENTER_HALF, minY: 0, minZ: -CENTER_HALF, maxX: CENTER_HALF, maxY: 1, maxZ: CENTER_HALF, type: 'grass', role: 'top' },
    ];
    addTerracedUnderside(slabs, 0, 0, CENTER_HALF, CENTER_HALF, true);

    // Pale-sandstone promenade border ring + 4 completely open stone docking causeways (W/E/N/S)
    slabs.push({ minX: -22, minY: 0, minZ: -22, maxX: 22, maxY: 1, maxZ: -19, type: 'endstone', role: 'pad' });
    slabs.push({ minX: -22, minY: 0, minZ: 19, maxX: 22, maxY: 1, maxZ: 22, type: 'endstone', role: 'pad' });
    slabs.push({ minX: -22, minY: 0, minZ: -19, maxX: -19, maxY: 1, maxZ: 19, type: 'endstone', role: 'pad' });
    slabs.push({ minX: 19, minY: 0, minZ: -19, maxX: 22, maxY: 1, maxZ: 19, type: 'endstone', role: 'pad' });

    // Open stone/cobble docking lanes from edge +-22 straight into the dais stairs +-8
    slabs.push({ minX: -22, minY: 0, minZ: -3.5, maxX: -8, maxY: 1, maxZ: 3.5, type: 'stone', role: 'pad' });
    slabs.push({ minX: 8, minY: 0, minZ: -3.5, maxX: 22, maxY: 1, maxZ: 3.5, type: 'stone', role: 'pad' });
    slabs.push({ minX: -3.5, minY: 0, minZ: -22, maxX: 3.5, maxY: 1, maxZ: -8, type: 'stone', role: 'pad' });
    slabs.push({ minX: -3.5, minY: 0, minZ: 8, maxX: 3.5, maxY: 1, maxZ: 22, type: 'stone', role: 'pad' });

    // Raised 16x16 central stone/sandstone dais (y = 1..2)
    slabs.push({ minX: -CENTER_DAIS_HALF, minY: 1, minZ: -CENTER_DAIS_HALF, maxX: CENTER_DAIS_HALF, maxY: 2, maxZ: CENTER_DAIS_HALF, type: 'stone', role: 'dais' });
    slabs.push({ minX: -4.2, minY: 1, minZ: -4.2, maxX: 4.2, maxY: 2, maxZ: 4.2, type: 'endstone', role: 'dais' });

    // Climbable 0.5-block stairs on all 4 cardinal docking sides (y = 1..1.5, leaving [-3..3] open!)
    slabs.push({ minX: -3, minY: 1, minZ: 8, maxX: 3, maxY: 1.5, maxZ: 10, type: 'cobble', role: 'dais' });
    slabs.push({ minX: -3, minY: 1, minZ: -10, maxX: 3, maxY: 1.5, maxZ: -8, type: 'cobble', role: 'dais' });
    slabs.push({ minX: 8, minY: 1, minZ: -3, maxX: 10, maxY: 1.5, maxZ: 3, type: 'cobble', role: 'dais' });
    slabs.push({ minX: -10, minY: 1, minZ: -3, maxX: -8, maxY: 1.5, maxZ: 3, type: 'cobble', role: 'dais' });

    // Explicit AABB dais edge curbs/balustrades flanking the 4 open stairs (y = 2..2.95)
    for (const [x1, z1, x2, z2] of [
      [-8, 7.2, -3.2, 8],
      [3.2, 7.2, 8, 8],
      [-8, -8, -3.2, -7.2],
      [3.2, -8, 8, -7.2],
      [7.2, -8, 8, -3.2],
      [7.2, 3.2, 8, 8],
      [-8, -8, -7.2, -3.2],
      [-8, 3.2, -7.2, 8],
    ]) {
      slabs.push({ minX: x1, minY: 2, minZ: z1, maxX: x2, maxY: 2.85, maxZ: z2, type: 'deepslate', role: 'trim' });
      slabs.push({ minX: x1, minY: 2.85, minZ: z1, maxX: x2, maxY: 3.1, maxZ: z2, type: 'gold_block', role: 'trim' });
    }

    // Central Dark-Purple/Gold Portal Frame & Glowing Emerald Crystal Core (keeps (0,0,0) & (0,5,0) emerald_block!)
    slabs.push({ minX: -1.5, minY: 2, minZ: -1.5, maxX: 2.5, maxY: 2.45, maxZ: 2.5, type: 'gold_block', role: 'dais' });
    slabs.push({ minX: -2.3, minY: 2.45, minZ: -0.5, maxX: -1.3, maxY: 6.0, maxZ: 1.5, type: 'obsidian', role: 'pillar' });
    slabs.push({ minX: 2.3, minY: 2.45, minZ: -0.5, maxX: 3.3, maxY: 6.0, maxZ: 1.5, type: 'obsidian', role: 'pillar' });
    slabs.push({ minX: -2.3, minY: 6.0, minZ: -0.5, maxX: 3.3, maxY: 6.6, maxZ: 1.5, type: 'gold_block', role: 'trim' });
    slabs.push({ minX: -1.8, minY: 5.5, minZ: -0.3, maxX: 2.8, maxY: 6.0, maxZ: 1.3, type: 'obsidian', role: 'trim' });
    slabs.push({ minX: 0, minY: 0, minZ: 0, maxX: 1, maxY: 6.2, maxZ: 1, type: 'emerald_block', role: 'beacon' });
    world.addShadowDecal({ x: 0.5, y: 2.03, z: 0.5, sx: 4.8, sz: 4.8 });

    // Pagoda Ground-Tier Support Pillars & Solid Corner Walls (4 open docking entrances [-2.75..2.75] on W/E/N/S)
    for (const [px, pz] of [
      [-6.5, -6.5],
      [6.5, -6.5],
      [-6.5, 6.5],
      [6.5, 6.5],
    ]) {
      slabs.push({ minX: px - 0.75, minY: 2, minZ: pz - 0.75, maxX: px + 0.75, maxY: 2.8, maxZ: pz + 0.75, type: 'deepslate', role: 'pillar' });
      slabs.push({ minX: px - 0.65, minY: 2.8, minZ: pz - 0.65, maxX: px + 0.65, maxY: 6.5, maxZ: pz + 0.65, type: 'wood_log', role: 'pillar' });
      world.addShadowDecal({ x: px, y: 2.03, z: pz, sx: 2.4, sz: 2.4 });
    }
    for (const [px, pz] of [
      [-6.5, -3.3],
      [-6.5, 3.3],
      [6.5, -3.3],
      [6.5, 3.3],
      [-3.3, -6.5],
      [3.3, -6.5],
      [-3.3, 6.5],
      [3.3, 6.5],
    ]) {
      slabs.push({ minX: px - 0.55, minY: 2, minZ: pz - 0.55, maxX: px + 0.55, maxY: 6.5, maxZ: pz + 0.55, type: 'wood_log', role: 'pillar' });
      world.addShadowDecal({ x: px, y: 2.03, z: pz, sx: 1.8, sz: 1.8 });
    }
    // Solid Pagoda Corner Walls between corner & doorway pillars (explicit AABB collision)
    for (const [x1, z1, x2, z2] of [
      [-6.8, -5.8, -6.1, -3.8],
      [-6.8, 3.8, -6.1, 5.8],
      [6.1, -5.8, 6.8, -3.8],
      [6.1, 3.8, 6.8, 5.8],
      [-5.8, -6.8, -3.8, -6.1],
      [3.8, -6.8, 5.8, -6.1],
      [-5.8, 6.1, -3.8, 6.8],
      [3.8, 6.1, 5.8, 6.8],
    ]) {
      slabs.push({ minX: x1, minY: 2, minZ: z1, maxX: x2, maxY: 4.5, maxZ: z2, type: 'planks', role: 'trim' });
      slabs.push({ minX: x1, minY: 4.5, minZ: z1, maxX: x2, maxY: 5.0, maxZ: z2, type: 'gold_block', role: 'trim' });
    }
    // Pagoda Doorway Overhead Beams (y = 5.7..6.5, leaving 3.7 blocks of vertical clearance)
    slabs.push({ minX: -7.1, minY: 5.7, minZ: -6.8, maxX: -6.0, maxY: 6.5, maxZ: 6.8, type: 'wood_log', role: 'trim' });
    slabs.push({ minX: 6.0, minY: 5.7, minZ: -6.8, maxX: 7.1, maxY: 6.5, maxZ: 6.8, type: 'wood_log', role: 'trim' });
    slabs.push({ minX: -6.8, minY: 5.7, minZ: -7.1, maxX: 6.8, maxY: 6.5, maxZ: -6.0, type: 'wood_log', role: 'trim' });
    slabs.push({ minX: -6.8, minY: 5.7, minZ: 6.0, maxX: 6.8, maxY: 6.5, maxZ: 7.1, type: 'wood_log', role: 'trim' });

    // Explicit AABB Colliders for Pagoda Upper Tiered Roofs, Balcony Floor & Balcony Railings (matches pagoda3dGeo)
    slabs.push({ minX: -9.5, minY: 6.5, minZ: -9.5, maxX: 9.5, maxY: 7.6, maxZ: 9.5, type: 'wood_log', role: 'collider' });
    slabs.push({ minX: -7.2, minY: 7.6, minZ: -7.2, maxX: 7.2, maxY: 8.2, maxZ: 7.2, type: 'planks', role: 'collider' });
    slabs.push({ minX: -7.2, minY: 8.2, minZ: -7.2, maxX: 7.2, maxY: 9.3, maxZ: -6.5, type: 'wood_log', role: 'collider' });
    slabs.push({ minX: -7.2, minY: 8.2, minZ: 6.5, maxX: 7.2, maxY: 9.3, maxZ: 7.2, type: 'wood_log', role: 'collider' });
    slabs.push({ minX: -7.2, minY: 8.2, minZ: -6.5, maxX: -6.5, maxY: 9.3, maxZ: 6.5, type: 'wood_log', role: 'collider' });
    slabs.push({ minX: 6.5, minY: 8.2, minZ: -6.5, maxX: 7.2, maxY: 9.3, maxZ: 6.5, type: 'wood_log', role: 'collider' });
    slabs.push({ minX: -4.8, minY: 8.2, minZ: -4.8, maxX: 4.8, maxY: 11.4, maxZ: 4.8, type: 'wood_log', role: 'collider' });
    slabs.push({ minX: -6.8, minY: 11.4, minZ: -6.8, maxX: 6.8, maxY: 12.6, maxZ: 6.8, type: 'wood_log', role: 'collider' });
    slabs.push({ minX: -3.2, minY: 12.6, minZ: -3.2, maxX: 3.2, maxY: 16.2, maxZ: 3.2, type: 'wood_log', role: 'collider' });

    // Multi-Tiered Pagoda Superstructure Landmark (Near-3D <25u <-> 2-triangle Billboard >30u with hysteresis)
    world.addLandmark({ kind: 'pagoda', x: 0, y: 1, z: 0, rotY: 0, scale: 1.0, bbW: 21, bbH: 20 });

    // 4 Emerald/Diamond Generator Pads inlaid flush along approaches + side crystal plinths (keeps cardinal lanes open!)
    const genPads: Array<{ px: number; pz: number; sx: number; sz: number; gemType: BlockType; crystalHex: number }> = [
      { px: 11, pz: 0, sx: 11.5, sz: -5.5, gemType: 'emerald_block', crystalHex: 0x34d399 },
      { px: -11, pz: 0, sx: -11.5, sz: 5.5, gemType: 'emerald_block', crystalHex: 0x34d399 },
      { px: 0, pz: 11, sx: 5.5, sz: 11.5, gemType: 'diamond_block', crystalHex: 0x38bdf8 },
      { px: 0, pz: -11, sx: -5.5, sz: -11.5, gemType: 'diamond_block', crystalHex: 0x38bdf8 },
    ];
    for (const { px, pz, sx, sz, gemType, crystalHex } of genPads) {
      slabs.push({ minX: px - 1, minY: 0, minZ: pz - 1, maxX: px + 2, maxY: 1, maxZ: pz + 2, type: gemType, role: 'pad' });
      // Crystal cluster off the main causeway with explicit collider AABB
      slabs.push({ minX: sx - 0.85, minY: 1, minZ: sz - 0.85, maxX: sx + 0.85, maxY: 2.6, maxZ: sz + 0.85, type: 'deepslate', role: 'collider' });
      world.addLandmark({ kind: 'crystal', x: sx, y: 1, z: sz, rotY: (sx + sz) * 0.4, scale: 1.0, bbW: 2.2, bbH: 2.8, crystalHex });
      world.addShadowDecal({ x: sx, y: 1.03, z: sz, sx: 2.2, sz: 2.2 });
    }

    // Outer Corner Quadrant Pine Trees (4 corners + 4 flank edges, completely clear of all 4 docking approaches)
    const centerPines: Array<[number, number, number]> = [
      [-16.5, -16.5, 1.08],
      [16.5, -16.5, 1.06],
      [-16.5, 16.5, 1.05],
      [16.5, 16.5, 1.1],
      [-18.0, -11.0, 0.92],
      [18.0, 11.0, 0.94],
      [-11.0, 18.0, 0.92],
      [11.0, -18.0, 0.95],
    ];
    for (let i = 0; i < centerPines.length; i++) {
      const [tx, tz, sc] = centerPines[i];
      slabs.push({ minX: tx - 0.45, minY: 1, minZ: tz - 0.45, maxX: tx + 0.45, maxY: 4.8 * sc, maxZ: tz + 0.45, type: 'wood_log', role: 'collider' });
      world.addLandmark({ kind: 'pine', x: tx, y: 1, z: tz, rotY: i * 0.8, scale: sc, bbW: 2.9 * sc, bbH: 5.4 * sc });
      world.addShadowDecal({ x: tx, y: 1.03, z: tz, sx: 2.8 * sc, sz: 2.8 * sc });
    }

    // 4 Corner Crystal Clusters in outer quadrants with explicit AABBs
    for (const [cx, cz] of [
      [-13.5, -13.5],
      [13.5, -13.5],
      [-13.5, 13.5],
      [13.5, 13.5],
    ]) {
      slabs.push({ minX: cx - 0.85, minY: 1, minZ: cz - 0.85, maxX: cx + 0.85, maxY: 2.5, maxZ: cz + 0.85, type: 'deepslate', role: 'collider' });
      world.addLandmark({ kind: 'crystal', x: cx, y: 1, z: cz, rotY: cx * 0.3, scale: 0.95, bbW: 2.1, bbH: 2.7, crystalHex: 0x34d399 });
      world.addShadowDecal({ x: cx, y: 1.03, z: cz, sx: 2.1, sz: 2.1 });
    }

    // Corner pagoda lanterns along outer promenade corners
    for (const [lx, lz] of [
      [-20, -20],
      [20, -20],
      [-20, 20],
      [20, 20],
    ]) {
      slabs.push({ minX: lx - 0.5, minY: 1, minZ: lz - 0.5, maxX: lx + 0.5, maxY: 2.4, maxZ: lz + 0.5, type: 'deepslate', role: 'pillar' });
      slabs.push({ minX: lx - 0.4, minY: 2.4, minZ: lz - 0.4, maxX: lx + 0.4, maxY: 3.1, maxZ: lz + 0.4, type: 'lantern', role: 'beacon' });
    }

    world.addIslandCollider(finalizeIslandBounds('center', 'center', 0, 0, slabs));
  }

  // 2. Four 10x10 Diamond Islands at (±42, ±42) with terraced cliff undersides & crystal clusters
  for (let i = 0; i < DIAMOND_ISLANDS.length; i++) {
    const dia = DIAMOND_ISLANDS[i];
    const slabs: TerrainSlab[] = [
      { minX: dia.x - DIAMOND_HALF, minY: 0, minZ: dia.z - DIAMOND_HALF, maxX: dia.x + DIAMOND_HALF, maxY: 1, maxZ: dia.z + DIAMOND_HALF, type: 'endstone', role: 'top' },
      { minX: dia.x - 4.2, minY: -1.8, minZ: dia.z - 4.2, maxX: dia.x + 4.2, maxY: 0, maxZ: dia.z + 4.2, type: 'dirt', role: 'underside' },
      { minX: dia.x - 3.0, minY: -4.2, minZ: dia.z - 3.0, maxX: dia.x + 3.0, maxY: -1.8, maxZ: dia.z + 3.0, type: 'stone', role: 'underside' },
      { minX: dia.x - 1.5, minY: -6.5, minZ: dia.z - 1.5, maxX: dia.x + 1.5, maxY: -4.2, maxZ: dia.z + 1.5, type: 'deepslate', role: 'underside' },
      { minX: dia.x - 1, minY: 0, minZ: dia.z - 1, maxX: dia.x + 2, maxY: 1, maxZ: dia.z + 2, type: 'diamond_block', role: 'pad' },
      { minX: dia.x, minY: 1, minZ: dia.z, maxX: dia.x + 1, maxY: 3.4, maxZ: dia.z + 1, type: 'diamond_block', role: 'beacon' },
    ];
    for (const [ox, oz] of [
      [-3.5, -3.5],
      [3.5, 3.5],
    ]) {
      slabs.push({ minX: dia.x + ox - 0.85, minY: 1, minZ: dia.z + oz - 0.85, maxX: dia.x + ox + 0.85, maxY: 2.5, maxZ: dia.z + oz + 0.85, type: 'deepslate', role: 'collider' });
      world.addLandmark({ kind: 'crystal', x: dia.x + ox, y: 1, z: dia.z + oz, rotY: ox + oz, scale: 0.9, bbW: 2.0, bbH: 2.6, crystalHex: 0x38bdf8 });
      world.addShadowDecal({ x: dia.x + ox, y: 1.03, z: dia.z + oz, sx: 2.0, sz: 2.0 });
    }
    world.addShadowDecal({ x: dia.x + 0.5, y: 1.03, z: dia.z + 0.5, sx: 2.4, sz: 2.4 });
    world.addIslandCollider(finalizeIslandBounds(`diamond_${i}`, 'diamond', dia.x, dia.z, slabs));
  }

  // 3. Four 26x26 Base Islands at 68 distance = Floating Sky-Ship Galleons
  for (const tid of TEAM_ORDER) {
    const cfg = TEAM_CONFIGS[tid];
    const cx = cfg.islandCenter.x;
    const cz = cfg.islandCenter.z;
    const fxDir = cfg.bridgeDir.x;
    const fzDir = cfg.bridgeDir.z;
    const sxDir = -fzDir;
    const szDir = fxDir;

    const slabs: TerrainSlab[] = [
      // 26x26 grass floating-island top
      { minX: cx - BASE_HALF, minY: 0, minZ: cz - BASE_HALF, maxX: cx + BASE_HALF, maxY: 1, maxZ: cz + BASE_HALF, type: 'grass', role: 'top' },
    ];
    addTerracedUnderside(slabs, cx, cz, BASE_HALF, BASE_HALF, false);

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

    // Pale-sand border ledges around grassy shore edges
    pushLocalSlab(-13, 13, -13, -11, 0, 1, 'endstone', 'pad');
    pushLocalSlab(-13, 13, 11, 13, 0, 1, 'endstone', 'pad');
    pushLocalSlab(-13, -11.5, -11, 11, 0, 1, 'endstone', 'pad');

    // Wooden Plank Ship Main Deck (along = -6..+13, side = -5.5..+5.5, y = 0..1)
    pushLocalSlab(-6, 13, -5.5, 5.5, 0, 1, 'planks', 'pad');
    // Tapered wooden bow floor (along = +13..+15.5) with open bow ramp facing Center
    pushLocalSlab(13, 15.5, -2.8, 2.8, 0, 1, 'planks', 'pad');
    pushLocalSlab(13, 14.5, -3.5, -2.8, 0, 1, cfg.woolBlock, 'pad');
    pushLocalSlab(13, 14.5, 2.8, 3.5, 0, 1, cfg.woolBlock, 'pad');

    // Curved / Stepped Ship Hull Parapets along Port & Starboard Sides (explicit AABB collision, bow ramp [-2.8..2.8] open)
    pushLocalSlab(-6.2, 8.0, -6.4, -5.3, 1, 2.35, 'wood_log', 'trim');
    pushLocalSlab(-6.2, 8.0, 5.3, 6.4, 1, 2.35, 'wood_log', 'trim');
    pushLocalSlab(-5.5, 7.5, -6.5, -6.1, 1.5, 2.1, cfg.woolBlock, 'trim');
    pushLocalSlab(-5.5, 7.5, 6.1, 6.5, 1.5, 2.1, cfg.woolBlock, 'trim');
    // Curved bow bulwark steps
    pushLocalSlab(8.0, 10.6, -5.3, -4.1, 1, 2.1, 'wood_log', 'trim');
    pushLocalSlab(8.0, 10.6, 4.1, 5.3, 1, 2.1, 'wood_log', 'trim');
    pushLocalSlab(10.6, 13.2, -4.0, -2.9, 1, 1.85, 'planks', 'trim');
    pushLocalSlab(10.6, 13.2, 2.9, 4.0, 1, 1.85, 'planks', 'trim');
    // Bow corner lantern posts flanking open bow ramp
    pushLocalSlab(12.2, 13.2, -3.9, -2.9, 1.85, 2.6, 'lantern', 'beacon');
    pushLocalSlab(12.2, 13.2, 2.9, 3.9, 1.85, 2.6, 'lantern', 'beacon');

    // Spawn Ring Pad at spawnPos (along = -2, side = 0, y = 0..1)
    pushLocalSlab(-3.5, -0.5, -1.5, 1.5, 0, 1, cfg.woolBlock, 'pad');
    pushLocalSlab(-4, -3.5, -2, 2, 0, 1, 'gold_block', 'pad');
    pushLocalSlab(-0.5, 0, -2, 2, 0, 1, 'gold_block', 'pad');

    // Raised Stern Deck & Stern Cabin/Canopy at Back (along = -12.2..-6, housing the Team Bed at y = 2)
    pushLocalSlab(-12.2, -6.0, -5.6, 5.6, 1, 2, 'planks', 'dais');
    // Climbable 0.5-block Stern Cabin Stairs (along = -6..-5, side = -2.5..2.5)
    pushLocalSlab(-6.0, -5.0, -2.5, 2.5, 1, 1.5, 'planks', 'dais');
    // Solid Stern Cabin Side Walls, Rear Transom Wall, and Doorway Cheek Walls (leaving central [-2.3..2.3] doorway open)
    pushLocalSlab(-12.2, -11.2, -5.6, 5.6, 2, 5.4, 'wood_log', 'pillar');
    pushLocalSlab(-11.2, -6.0, -5.6, -4.6, 2, 5.2, 'planks', 'trim');
    pushLocalSlab(-11.2, -6.0, 4.6, 5.6, 2, 5.2, 'planks', 'trim');
    pushLocalSlab(-7.0, -6.0, -4.6, -2.3, 2, 5.2, 'wood_log', 'pillar');
    pushLocalSlab(-7.0, -6.0, 2.3, 4.6, 2, 5.2, 'wood_log', 'pillar');
    // Solid Stern Cabin Canopy Roof (y = 5.2..5.9) + Gold/Team Roof Trim
    pushLocalSlab(-12.5, -5.6, -5.9, 5.9, 5.2, 5.85, 'wood_log', 'trim');
    pushLocalSlab(-11.8, -6.2, -5.0, 5.0, 5.85, 6.25, cfg.woolBlock, 'trim');
    pushLocalSlab(-10.5, -7.5, -2.5, 2.5, 6.25, 6.55, 'gold_block', 'trim');

    // Team Bed inside Stern Cabin at y = 2
    world.set(cfg.bedPos.x, cfg.bedPos.y, cfg.bedPos.z, cfg.bedBlock, false, tid);
    world.set(cfg.bedPos.x + cfg.bedPos.dx, cfg.bedPos.y, cfg.bedPos.z + cfg.bedPos.dz, cfg.bedBlock, false, tid);
    world.addShadowDecal({ x: cfg.bedPos.x + cfg.bedPos.dx * 0.5 + 0.5, y: 2.03, z: cfg.bedPos.z + cfg.bedPos.dz * 0.5 + 0.5, sx: 2.3, sz: 2.3 });

    // Central Mast (along = +4.8, side = 0) + Generator Crystal Forge Pad at Mast Base (forgePos at along = +3, side = 0)
    const fgx = Math.floor(cfg.forgePos.x);
    const fgz = Math.floor(cfg.forgePos.z);
    slabs.push({ minX: fgx - 1, minY: 0, minZ: fgz - 1, maxX: fgx + 2, maxY: 1, maxZ: fgz + 2, type: 'forge_plate', role: 'pad' });
    slabs.push({ minX: fgx, minY: 0, minZ: fgz, maxX: fgx + 1, maxY: 1, maxZ: fgz + 1, type: 'gold_block', role: 'pad' });
    // Mast base collar + explicit full-height AABB collider for central mast pole
    pushLocalSlab(4.1, 5.5, -0.7, 0.7, 1, 1.65, 'wood_log', 'pillar');
    pushLocalSlab(4.3, 5.3, -0.5, 0.5, 1.65, 10.6, 'wood_log', 'collider');
    const [mx, mz] = toWorldXZ(4.8, 0);
    world.addLandmark({
      kind: 'shipMast',
      team: tid,
      x: mx,
      y: 1,
      z: mz,
      rotY: Math.atan2(fxDir, fzDir),
      scale: 1.0,
      bbW: 9.2,
      bbH: 11.4,
      colorHex: cfg.hexInt,
    });
    world.addShadowDecal({ x: mx, y: 1.03, z: mz, sx: 3.4, sz: 3.4 });

    // Compact Shop Stall on Starboard Deck (along = -2.4..+0.4, side = +4.2..+7.6) — explicit AABBs
    pushLocalSlab(-2.6, 0.6, 4.2, 7.6, 0, 1, 'planks', 'pad');
    pushLocalSlab(-2.4, 0.4, 4.2, 4.9, 1, 1.85, 'planks', 'trim'); // counter
    pushLocalSlab(-2.4, 0.4, 6.9, 7.6, 1, 3.6, 'wood_log', 'pillar'); // solid back wall
    pushLocalSlab(-2.4, -1.7, 4.2, 4.9, 1, 3.6, 'wood_log', 'pillar');
    pushLocalSlab(-0.3, 0.4, 4.2, 4.9, 1, 3.6, 'wood_log', 'pillar');
    pushLocalSlab(-2.7, 0.7, 4.0, 7.8, 3.6, 4.1, cfg.woolBlock, 'trim');
    pushLocalSlab(-2.1, 0.1, 4.0, 7.8, 4.1, 4.35, 'gold_block', 'trim');
    pushLocalSlab(-1.3, -0.7, 4.2, 4.8, 3.15, 3.6, 'lantern', 'beacon');

    // Upgrade Anvil / Chest Stand on Port Deck (along = -2.6..+0.6, side = -7.6..-4.2) — explicit AABBs
    pushLocalSlab(-2.6, 0.6, -7.6, -4.2, 0, 1, 'planks', 'pad');
    pushLocalSlab(-2.5, 0.5, -7.6, -6.2, 1, 1.3, 'stone', 'dais');
    pushLocalSlab(-2.5, 0.5, -7.6, -6.9, 1.3, 3.1, 'wood_log', 'pillar');
    pushLocalSlab(-2.5, 0.5, -7.6, -6.9, 3.1, 3.4, 'gold_block', 'trim');
    // Solid chest AABB colliders matching the 2 deck chests
    pushLocalSlab(-2.2, -1.0, -7.2, -6.1, 1.3, 2.2, 'planks', 'collider');
    pushLocalSlab(-0.6, 0.6, -7.2, -6.1, 1.3, 2.2, 'planks', 'collider');

    // 3 Layered Pine Trees + 2 Small Crystal Clusters on Outer Island Grassy/Sandy Edges (never blocking deck/bow!)
    for (const [ta, ts, sc] of [
      [3.5, -10.0, 0.96],
      [3.5, 10.0, 1.0],
      [-9.5, 10.0, 0.92],
    ]) {
      pushLocalSlab(ta - 0.45, ta + 0.45, ts - 0.45, ts + 0.45, 1, 4.6 * sc, 'wood_log', 'collider');
      const [tx, tz] = toWorldXZ(ta, ts);
      world.addLandmark({ kind: 'pine', x: tx, y: 1, z: tz, rotY: ta + ts, scale: sc, bbW: 2.8 * sc, bbH: 5.2 * sc });
      world.addShadowDecal({ x: tx, y: 1.03, z: tz, sx: 2.6 * sc, sz: 2.6 * sc });
    }
    for (const [ca, cs, sc] of [
      [-9.5, -10.0, 0.92],
      [8.5, -9.2, 0.88],
    ]) {
      pushLocalSlab(ca - 0.8, ca + 0.8, cs - 0.8, cs + 0.8, 1, 2.5, 'deepslate', 'collider');
      const [kx, kz] = toWorldXZ(ca, cs);
      world.addLandmark({ kind: 'crystal', x: kx, y: 1, z: kz, rotY: ca * 0.5, scale: sc, bbW: 2.0 * sc, bbH: 2.5 * sc, crystalHex: 0x38bdf8 });
      world.addShadowDecal({ x: kx, y: 1.03, z: kz, sx: 2.0 * sc, sz: 2.0 * sc });
    }

    // Distant Whole-Sky-Ship Billboard Silhouette (swaps >78u <-> <70u with hysteresis)
    world.addLandmark({
      kind: 'ship',
      team: tid,
      x: cx,
      y: 0,
      z: cz,
      rotY: 0,
      scale: 1.0,
      bbW: 29,
      bbH: 22,
      colorHex: cfg.hexInt,
    });

    const baseIdx = world.addIslandCollider(finalizeIslandBounds(`base_${tid}`, 'base', cx, cz, slabs, tid));

    // Merged minor chests on the port upgrade stand (rendered in island bodyMesh, zero extra draw calls)
    const [ch1x, ch1z] = toWorldXZ(-1.6, -6.65);
    const [ch2x, ch2z] = toWorldXZ(0.0, -6.65);
    const chestRot = Math.atan2(sxDir, szDir);
    world.addProp({ islandIdx: baseIdx, kind: 'chest', x: ch1x, y: 1.3, z: ch1z, rotY: chestRot, scale: 0.95 });
    world.addProp({ islandIdx: baseIdx, kind: 'chest', x: ch2x, y: 1.3, z: ch2z, rotY: chestRot, scale: 0.95 });
  }
}
