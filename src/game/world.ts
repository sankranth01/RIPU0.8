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

export type SlabRole = 'top' | 'underside' | 'dais' | 'pad' | 'pillar' | 'trim' | 'beacon';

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

export type PropKind = 'tree' | 'rock' | 'chest' | 'banner' | 'moss';

export interface ArenaProp {
  kind: PropKind;
  x: number;
  y: number;
  z: number;
  rotY: number;
  scale: number;
  colorHex?: number;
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
  private columnTopY: Map<number, number> = new Map();
  dirty = true;
  version = 0;

  clear() {
    this.blocks.clear();
    this.islandColliders = [];
    this.arenaProps = [];
    this.columnTopY.clear();
    this.dirty = true;
    this.version++;
  }

  addIslandCollider(island: IslandColliderGroup) {
    this.islandColliders.push(island);
    this.dirty = true;
    this.version++;
  }

  addProp(prop: ArenaProp) {
    this.arenaProps.push(prop);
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

  // 1. Massive 72x72 Center Island with Stepped Temple Pavilion, Generator Shrines, Ruined Arches & Rim Parapets
  {
    const slabs: TerrainSlab[] = [
      // Top grass platform (72x72: [-36..36))
      { minX: -CENTER_HALF, minY: 0, minZ: -CENTER_HALF, maxX: CENTER_HALF, maxY: 1, maxZ: CENTER_HALF, type: 'grass', role: 'top' },
      // Stepped underside layers
      { minX: -33, minY: -2, minZ: -33, maxX: 33, maxY: 0, maxZ: 33, type: 'dirt', role: 'underside' },
      { minX: -27, minY: -5, minZ: -27, maxX: 27, maxY: -2, maxZ: 27, type: 'stone', role: 'underside' },
      { minX: -19, minY: -9, minZ: -19, maxX: 19, maxY: -5, maxZ: 19, type: 'deepslate', role: 'underside' },
      { minX: -10, minY: -13, minZ: -10, maxX: 10, maxY: -9, maxZ: 10, type: 'deepslate', role: 'underside' },

      // Raised 24x24 central stone dais (y = 1..2)
      { minX: -CENTER_DAIS_HALF, minY: 1, minZ: -CENTER_DAIS_HALF, maxX: CENTER_DAIS_HALF, maxY: 2, maxZ: CENTER_DAIS_HALF, type: 'stone', role: 'dais' },
      // Short stairs on all 4 sides leading cleanly up onto the 24x24 dais (y = 1..1.5)
      { minX: -5, minY: 1, minZ: 12, maxX: 5, maxY: 1.5, maxZ: 14, type: 'cobble', role: 'dais' },
      { minX: -5, minY: 1, minZ: -14, maxX: 5, maxY: 1.5, maxZ: -12, type: 'cobble', role: 'dais' },
      { minX: 12, minY: 1, minZ: -5, maxX: 14, maxY: 1.5, maxZ: 5, type: 'cobble', role: 'dais' },
      { minX: -14, minY: 1, minZ: -5, maxX: -12, maxY: 1.5, maxZ: 5, type: 'cobble', role: 'dais' },
      // Low step borders flanking the stairs
      { minX: -12, minY: 1, minZ: 12, maxX: -5, maxY: 2.2, maxZ: 13, type: 'deepslate', role: 'trim' },
      { minX: 5, minY: 1, minZ: 12, maxX: 12, maxY: 2.2, maxZ: 13, type: 'deepslate', role: 'trim' },
      { minX: -12, minY: 1, minZ: -13, maxX: -5, maxY: 2.2, maxZ: -12, type: 'deepslate', role: 'trim' },
      { minX: 5, minY: 1, minZ: -13, maxX: 12, maxY: 2.2, maxZ: -12, type: 'deepslate', role: 'trim' },

      // Central emerald spire plinth + beacon (keeps (0,0,0) and (0,5,0) emerald_block)
      { minX: -2, minY: 2, minZ: -2, maxX: 3, maxY: 2.4, maxZ: 3, type: 'gold_block', role: 'dais' },
      { minX: -1, minY: 2.4, minZ: -1, maxX: 2, maxY: 4, maxZ: 2, type: 'deepslate', role: 'pillar' },
      { minX: 0, minY: 0, minZ: 0, maxX: 1, maxY: 10, maxZ: 1, type: 'emerald_block', role: 'beacon' },
    ];

    // Temple Pavilion: 4 Corner Pillars with Gold Caps + Overhead Roof Frame Beams
    for (const [px, pz] of [
      [-10, -10],
      [10, -10],
      [-10, 10],
      [10, 10],
    ]) {
      slabs.push({ minX: px - 1, minY: 2, minZ: pz - 1, maxX: px + 1, maxY: 3, maxZ: pz + 1, type: 'deepslate', role: 'pillar' });
      slabs.push({ minX: px - 0.85, minY: 3, minZ: pz - 0.85, maxX: px + 0.85, maxY: 7.5, maxZ: pz + 0.85, type: 'stone', role: 'pillar' });
      slabs.push({ minX: px - 1.1, minY: 7.5, minZ: pz - 1.1, maxX: px + 1.1, maxY: 8.5, maxZ: pz + 1.1, type: 'gold_block', role: 'trim' });
      slabs.push({ minX: px - 0.5, minY: 9.5, minZ: pz - 0.5, maxX: px + 0.5, maxY: 10.3, maxZ: pz + 0.5, type: 'lantern', role: 'beacon' });
    }
    // Pavilion perimeter roof frame beams (y = 8.5..9.5) & cross beams framing the spire
    slabs.push({ minX: -11, minY: 8.5, minZ: -11, maxX: 11, maxY: 9.4, maxZ: -9, type: 'deepslate', role: 'trim' });
    slabs.push({ minX: -11, minY: 8.5, minZ: 9, maxX: 11, maxY: 9.4, maxZ: 11, type: 'deepslate', role: 'trim' });
    slabs.push({ minX: -11, minY: 8.5, minZ: -9, maxX: -9, maxY: 9.4, maxZ: 9, type: 'deepslate', role: 'trim' });
    slabs.push({ minX: 9, minY: 8.5, minZ: -9, maxX: 11, maxY: 9.4, maxZ: 9, type: 'deepslate', role: 'trim' });
    // Inner cross beams & gold skylight ring
    slabs.push({ minX: -9, minY: 8.8, minZ: -0.6, maxX: -2, maxY: 9.4, maxZ: 0.6, type: 'stone', role: 'trim' });
    slabs.push({ minX: 2, minY: 8.8, minZ: -0.6, maxX: 9, maxY: 9.4, maxZ: 0.6, type: 'stone', role: 'trim' });
    slabs.push({ minX: -0.6, minY: 8.8, minZ: -9, maxX: 0.6, maxY: 9.4, maxZ: -2, type: 'stone', role: 'trim' });
    slabs.push({ minX: -0.6, minY: 8.8, minZ: 2, maxX: 0.6, maxY: 9.4, maxZ: 9, type: 'stone', role: 'trim' });
    slabs.push({ minX: -2.4, minY: 8.8, minZ: -2.4, maxX: 2.4, maxY: 9.5, maxZ: -1.6, type: 'gold_block', role: 'trim' });
    slabs.push({ minX: -2.4, minY: 8.8, minZ: 1.6, maxX: 2.4, maxY: 9.5, maxZ: 2.4, type: 'gold_block', role: 'trim' });
    slabs.push({ minX: -2.4, minY: 8.8, minZ: -1.6, maxX: -1.6, maxY: 9.5, maxZ: 1.6, type: 'gold_block', role: 'trim' });
    slabs.push({ minX: 1.6, minY: 8.8, minZ: -1.6, maxX: 2.4, maxY: 9.5, maxZ: 1.6, type: 'gold_block', role: 'trim' });

    // 4 Emerald/Diamond Generator Shrines around the 24x24 dais (stone rim + low pedestal + crystal above)
    const pylonCoords: Array<{ px: number; pz: number; gemType: BlockType }> = [
      { px: 16, pz: 0, gemType: 'emerald_block' },
      { px: -16, pz: 0, gemType: 'emerald_block' },
      { px: 0, pz: 16, gemType: 'diamond_block' },
      { px: 0, pz: -16, gemType: 'diamond_block' },
    ];
    for (const { px, pz, gemType } of pylonCoords) {
      // Generator pad inlaid flush at y=0
      slabs.push({ minX: px - 1, minY: 0, minZ: pz - 1, maxX: px + 2, maxY: 1, maxZ: pz + 2, type: gemType, role: 'pad' });
      // Stone rim framing flanks of generator pad (leaves cardinal approach completely open)
      if (px !== 0) {
        slabs.push({ minX: px - 1, minY: 1, minZ: pz - 2, maxX: px + 2, maxY: 1.5, maxZ: pz - 1, type: 'stone', role: 'trim' });
        slabs.push({ minX: px - 1, minY: 1, minZ: pz + 2, maxX: px + 2, maxY: 1.5, maxZ: pz + 3, type: 'stone', role: 'trim' });
      } else {
        slabs.push({ minX: px - 2, minY: 1, minZ: pz - 1, maxX: px - 1, maxY: 1.5, maxZ: pz + 2, type: 'stone', role: 'trim' });
        slabs.push({ minX: px + 2, minY: 1, minZ: pz - 1, maxX: px + 3, maxY: 1.5, maxZ: pz + 2, type: 'stone', role: 'trim' });
      }
      // Low stepped shrine pedestal beside pad (leaves x=0, z=20..24.5 open for bridging & tests)
      const sx = px === 0 ? Math.sign(pz) * 4 : px;
      const sz = pz === 0 ? -Math.sign(px) * 4 : pz;
      slabs.push({ minX: sx - 1, minY: 1, minZ: sz - 1, maxX: sx + 2, maxY: 1.8, maxZ: sz + 2, type: 'stone', role: 'pillar' });
      slabs.push({ minX: sx - 0.5, minY: 1.8, minZ: sz - 0.5, maxX: sx + 1.5, maxY: 4.2, maxZ: sz + 1.5, type: 'deepslate', role: 'pillar' });
      slabs.push({ minX: sx - 0.6, minY: 4.2, minZ: sz - 0.6, maxX: sx + 1.6, maxY: 4.8, maxZ: sz + 1.6, type: 'gold_block', role: 'trim' });
      slabs.push({ minX: sx, minY: 4.8, minZ: sz, maxX: sx + 1, maxY: 5.5, maxZ: sz + 1, type: gemType, role: 'beacon' });
    }

    // 4 Ruined Archways / Stone Gate Monuments facing the 4 base directions (±30)
    const gateDirs: Array<[number, number]> = [
      [30, 0],
      [-30, 0],
      [0, 30],
      [0, -30],
    ];
    for (const [gx, gz] of gateDirs) {
      if (gx !== 0) {
        // East / West gates (wide 8-block opening on Z = [-4..4])
        slabs.push({ minX: gx - 1, minY: 1, minZ: -6, maxX: gx + 1, maxY: 6.2, maxZ: -4, type: 'stone', role: 'pillar' });
        slabs.push({ minX: gx - 1, minY: 1, minZ: 4, maxX: gx + 1, maxY: 5.4, maxZ: 6, type: 'cobble', role: 'pillar' });
        slabs.push({ minX: gx - 1, minY: 6.2, minZ: -6, maxX: gx + 1, maxY: 7.0, maxZ: -1, type: 'deepslate', role: 'trim' });
        slabs.push({ minX: gx - 1, minY: 5.4, minZ: 1, maxX: gx + 1, maxY: 6.4, maxZ: 6, type: 'stone', role: 'trim' });
        slabs.push({ minX: gx - 0.6, minY: 7.0, minZ: -5.5, maxX: gx + 0.6, maxY: 7.5, maxZ: -4.2, type: 'gold_block', role: 'trim' });
      } else {
        // North / South gates (wide 8-block opening on X = [-4..4])
        slabs.push({ minX: -6, minY: 1, minZ: gz - 1, maxX: -4, maxY: 6.2, maxZ: gz + 1, type: 'stone', role: 'pillar' });
        slabs.push({ minX: 4, minY: 1, minZ: gz - 1, maxX: 6, maxY: 5.4, maxZ: gz + 1, type: 'cobble', role: 'pillar' });
        slabs.push({ minX: -6, minY: 6.2, minZ: gz - 1, maxX: -1, maxY: 7.0, maxZ: gz + 1, type: 'deepslate', role: 'trim' });
        slabs.push({ minX: 1, minY: 5.4, minZ: gz - 1, maxX: 6, maxY: 6.4, maxZ: gz + 1, type: 'stone', role: 'trim' });
        slabs.push({ minX: -5.5, minY: 7.0, minZ: gz - 0.6, maxX: -4.2, maxY: 7.5, maxZ: gz + 0.6, type: 'gold_block', role: 'trim' });
      }
    }

    // Outer Raised Stone Rim / Parapet along 72x72 edge (leaving 12-block wide cardinal bridge openings)
    for (const edge of [-36, 35]) {
      slabs.push({ minX: -34, minY: 1, minZ: edge, maxX: -6, maxY: 1.8, maxZ: edge + 1, type: 'stone', role: 'trim' });
      slabs.push({ minX: 6, minY: 1, minZ: edge, maxX: 34, maxY: 1.8, maxZ: edge + 1, type: 'stone', role: 'trim' });
      slabs.push({ minX: edge, minY: 1, minZ: -34, maxX: edge + 1, maxY: 1.8, maxZ: -6, type: 'stone', role: 'trim' });
      slabs.push({ minX: edge, minY: 1, minZ: 6, maxX: edge + 1, maxY: 1.8, maxZ: 34, type: 'stone', role: 'trim' });
    }

    // 4 Corner Bastion Watchtowers on the 72x72 Center Island
    for (const [wx, wz] of [
      [-33, -33],
      [31, -33],
      [-33, 31],
      [31, 31],
    ]) {
      slabs.push({ minX: wx - 1, minY: 1, minZ: wz - 1, maxX: wx + 3, maxY: 6.5, maxZ: wz + 3, type: 'deepslate', role: 'pillar' });
      slabs.push({ minX: wx - 1.2, minY: 6.5, minZ: wz - 1.2, maxX: wx + 3.2, maxY: 7.2, maxZ: wz + 3.2, type: 'gold_block', role: 'trim' });
      slabs.push({ minX: wx + 0.3, minY: 7.2, minZ: wz + 0.3, maxX: wx + 1.7, maxY: 8.6, maxZ: wz + 1.7, type: 'lantern', role: 'beacon' });
    }

    // Scattered Low Stone Cover Walls in outer Center quadrants
    for (const [cx, cz, horiz] of [
      [21, 16, true],
      [-21, -16, true],
      [21, -16, false],
      [-21, 16, false],
      [15, 22, false],
      [-15, -22, false],
      [15, -22, true],
      [-15, 22, true],
    ] as Array<[number, number, boolean]>) {
      if (horiz) {
        slabs.push({ minX: cx - 2, minY: 1, minZ: cz - 0.5, maxX: cx + 2, maxY: 2.2, maxZ: cz + 0.5, type: 'cobble', role: 'trim' });
      } else {
        slabs.push({ minX: cx - 0.5, minY: 1, minZ: cz - 2, maxX: cx + 0.5, maxY: 2.2, maxZ: cz + 2, type: 'cobble', role: 'trim' });
      }
    }

    world.addIslandCollider(finalizeIslandBounds('center', 'center', 0, 0, slabs));

    // Center Island Stylized Trees (8 around outer rim) & Mossy Rocks / Moss Patches
    const centerTrees: Array<[number, number, number]> = [
      [-28, -14, 1.1],
      [-28, 14, 1.0],
      [28, -14, 1.05],
      [28, 14, 1.12],
      [-14, -28, 1.0],
      [14, -28, 1.08],
      [-14, 28, 1.1],
      [14, 28, 0.96],
    ];
    for (let i = 0; i < centerTrees.length; i++) {
      const [tx, tz, sc] = centerTrees[i];
      world.addProp({ kind: 'tree', x: tx, y: 1, z: tz, rotY: i * 0.9, scale: sc });
    }
    const centerRocks: Array<[number, number, number]> = [
      [-24, -24, 1.15],
      [24, -24, 1.0],
      [-24, 24, 1.05],
      [24, 24, 1.2],
      [-26, -7, 0.85],
      [26, 7, 0.9],
      [-7, -26, 0.9],
      [7, 26, 0.85],
    ];
    for (let i = 0; i < centerRocks.length; i++) {
      const [rx, rz, sc] = centerRocks[i];
      world.addProp({ kind: 'rock', x: rx, y: 1, z: rz, rotY: i * 1.1, scale: sc });
    }
    for (const [mx, mz] of [
      [-18, -11],
      [18, 11],
      [-11, 18],
      [11, -18],
      [-29, -20],
      [29, 20],
      [-20, 29],
      [20, -29],
      [-8, -14],
      [8, 14],
    ]) {
      world.addProp({ kind: 'moss', x: mx, y: 1.01, z: mz, rotY: (mx + mz) * 0.4, scale: 1.0 });
    }
  }

  // 2. Four 14x14 Diamond Islands at (±74, ±74)
  for (let i = 0; i < DIAMOND_ISLANDS.length; i++) {
    const dia = DIAMOND_ISLANDS[i];
    const slabs: TerrainSlab[] = [
      { minX: dia.x - DIAMOND_HALF, minY: 0, minZ: dia.z - DIAMOND_HALF, maxX: dia.x + DIAMOND_HALF, maxY: 1, maxZ: dia.z + DIAMOND_HALF, type: 'stone', role: 'top' },
      { minX: dia.x - 6, minY: -2, minZ: dia.z - 6, maxX: dia.x + 6, maxY: 0, maxZ: dia.z + 6, type: 'dirt', role: 'underside' },
      { minX: dia.x - 4, minY: -5, minZ: dia.z - 4, maxX: dia.x + 4, maxY: -2, maxZ: dia.z + 4, type: 'stone', role: 'underside' },
      { minX: dia.x - 2, minY: -8, minZ: dia.z - 2, maxX: dia.x + 2, maxY: -5, maxZ: dia.z + 2, type: 'deepslate', role: 'underside' },
      { minX: dia.x - 1, minY: 0, minZ: dia.z - 1, maxX: dia.x + 2, maxY: 1, maxZ: dia.z + 2, type: 'diamond_block', role: 'pad' },
      { minX: dia.x, minY: 1, minZ: dia.z, maxX: dia.x + 1, maxY: 4.5, maxZ: dia.z + 1, type: 'diamond_block', role: 'beacon' },
    ];
    for (const [ox, oz] of [
      [-5, -5],
      [4, -5],
      [-5, 4],
      [4, 4],
    ]) {
      slabs.push({ minX: dia.x + ox, minY: 1, minZ: dia.z + oz, maxX: dia.x + ox + 1, maxY: 3, maxZ: dia.z + oz + 1, type: 'deepslate', role: 'pillar' });
      slabs.push({ minX: dia.x + ox, minY: 3, minZ: dia.z + oz, maxX: dia.x + ox + 1, maxY: 3.4, maxZ: dia.z + oz + 1, type: 'gold_block', role: 'trim' });
      slabs.push({ minX: dia.x + ox, minY: 3.4, minZ: dia.z + oz, maxX: dia.x + ox + 1, maxY: 4.2, maxZ: dia.z + oz + 1, type: 'lantern', role: 'beacon' });
    }
    world.addIslandCollider(finalizeIslandBounds(`diamond_${i}`, 'diamond', dia.x, dia.z, slabs));
  }

  // 3. Four 44x44 Base Islands at 120 blocks distance (W/E/N/S) with full Bedwars base structures
  for (const tid of TEAM_ORDER) {
    const cfg = TEAM_CONFIGS[tid];
    const cx = cfg.islandCenter.x;
    const cz = cfg.islandCenter.z;
    const fxDir = cfg.bridgeDir.x;
    const fzDir = cfg.bridgeDir.z;
    const sxDir = -fzDir;
    const szDir = fxDir;

    const slabs: TerrainSlab[] = [
      // 44x44 grass top slab
      { minX: cx - BASE_HALF, minY: 0, minZ: cz - BASE_HALF, maxX: cx + BASE_HALF, maxY: 1, maxZ: cz + BASE_HALF, type: 'grass', role: 'top' },
      // Stepped underside layers
      { minX: cx - 20, minY: -2, minZ: cz - 20, maxX: cx + 20, maxY: 0, maxZ: cz + 20, type: 'dirt', role: 'underside' },
      { minX: cx - 16, minY: -5, minZ: cz - 16, maxX: cx + 16, maxY: -2, maxZ: cz + 16, type: 'stone', role: 'underside' },
      { minX: cx - 11, minY: -9, minZ: cz - 11, maxX: cx + 11, maxY: -5, maxZ: cz + 11, type: 'deepslate', role: 'underside' },
      { minX: cx - 5, minY: -12, minZ: cz - 5, maxX: cx + 5, maxY: -9, maxZ: cz + 5, type: 'deepslate', role: 'underside' },
    ];

    const toWorldXZ = (along: number, side: number): [number, number] => [
      cx + fxDir * along + sxDir * side,
      cz + fzDir * along + szDir * side,
    ];

    // Helper to push an oriented slab relative to island center (along bridgeDir, sideDir)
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
    pushLocalSlab(-12, 22, -3.5, 3.5, 0, 1, 'stone', 'pad');

    // Spawn ring / pad with team wool + gold outer trim border (keeps spawnPos y=1..2 clear)
    pushLocalSlab(-5, 1, -3, 3, 0, 1, cfg.woolBlock, 'pad');
    pushLocalSlab(-6, -5, -4, 4, 0, 1, 'gold_block', 'pad');
    pushLocalSlab(1, 2, -4, 4, 0, 1, 'gold_block', 'pad');
    pushLocalSlab(-5, 1, -4, -3, 0, 1, 'gold_block', 'pad');
    pushLocalSlab(-5, 1, 3, 4, 0, 1, 'gold_block', 'pad');

    // Bed platform pad (planks) + Bed Bunker (4 corner posts, low guard walls, overhead frame canopy & gold trim)
    const bx = Math.floor(cfg.bedPos.x);
    const bz = Math.floor(cfg.bedPos.z);
    slabs.push({ minX: bx - 2, minY: 0, minZ: bz - 2, maxX: bx + 3, maxY: 1, maxZ: bz + 3, type: 'planks', role: 'pad' });

    // Bed bunker frame in local coords around along=+8, side=0
    for (const [a1, a2] of [
      [5, 6],
      [10, 11],
    ]) {
      for (const [s1, s2] of [
        [-3, -2],
        [2, 3],
      ]) {
        pushLocalSlab(a1, a2, s1, s2, 1, 3.4, 'stone', 'pillar');
        pushLocalSlab(a1, a2, s1, s2, 3.4, 3.8, 'gold_block', 'trim');
      }
    }
    // Low bed corner guard curbs (leaves center walkways open to break/defend bed)
    pushLocalSlab(5, 6, -2, -1, 1, 1.8, 'planks', 'trim');
    pushLocalSlab(5, 6, 1, 2, 1, 1.8, 'planks', 'trim');
    pushLocalSlab(10, 11, -2, -1, 1, 1.8, 'planks', 'trim');
    pushLocalSlab(10, 11, 1, 2, 1, 1.8, 'planks', 'trim');
    // Overhead bed bunker canopy frame + team-colored trim
    pushLocalSlab(5, 11, -3, -2, 3.8, 4.3, cfg.woolBlock, 'trim');
    pushLocalSlab(5, 11, 2, 3, 3.8, 4.3, cfg.woolBlock, 'trim');
    pushLocalSlab(5, 6, -2, 2, 3.8, 4.3, 'planks', 'trim');
    pushLocalSlab(10, 11, -2, 2, 3.8, 4.3, 'planks', 'trim');
    pushLocalSlab(6.5, 9.5, -2, 2, 4.1, 4.5, cfg.woolBlock, 'trim');

    // Team bed (2 breakable voxels stored directly in world.blocks)
    world.set(cfg.bedPos.x, cfg.bedPos.y, cfg.bedPos.z, cfg.bedBlock, false, tid);
    world.set(cfg.bedPos.x + cfg.bedPos.dx, cfg.bedPos.y, cfg.bedPos.z + cfg.bedPos.dz, cfg.bedBlock, false, tid);

    // Generator Pit around forgePos (recessed/curbed stone rim + forge_plate apron + gold_block center + rear arch)
    const fgx = Math.floor(cfg.forgePos.x);
    const fgz = Math.floor(cfg.forgePos.z);
    slabs.push({ minX: fgx - 2, minY: 0, minZ: fgz - 2, maxX: fgx + 3, maxY: 1, maxZ: fgz + 3, type: 'forge_plate', role: 'pad' });
    slabs.push({ minX: fgx, minY: 0, minZ: fgz, maxX: fgx + 1, maxY: 1, maxZ: fgz + 1, type: 'gold_block', role: 'pad' });
    pushLocalSlab(-17, -12, -3.5, -2.5, 1, 1.7, 'stone', 'trim');
    pushLocalSlab(-17, -12, 2.5, 3.5, 1, 1.7, 'stone', 'trim');
    pushLocalSlab(-17, -16, -2.5, 2.5, 1, 1.7, 'deepslate', 'trim');
    // Rear Forge Hangar Arch behind pit
    pushLocalSlab(-20, -18, -7, -4.5, 1, 7.5, 'deepslate', 'pillar');
    pushLocalSlab(-20, -18, 4.5, 7, 1, 7.5, 'deepslate', 'pillar');
    pushLocalSlab(-20, -17.5, -7, 7, 7.5, 8.4, cfg.woolBlock, 'trim');
    pushLocalSlab(-19.8, -17.7, -5, 5, 8.4, 8.9, 'gold_block', 'trim');

    // Item Shop Stall behind shopNpcPos (along = -3, side = +12)
    pushLocalSlab(-6.5, 0.5, 13.5, 18.5, 0, 1, 'stone', 'pad');
    pushLocalSlab(-6, 0, 13.5, 14.5, 1, 1.85, 'planks', 'trim'); // wooden stall counter
    pushLocalSlab(-6, -5.2, 13.6, 14.4, 1, 3.8, 'wood_log', 'pillar');
    pushLocalSlab(-0.8, 0, 13.6, 14.4, 1, 3.8, 'wood_log', 'pillar');
    pushLocalSlab(-6, -5.2, 17.6, 18.4, 1, 3.8, 'wood_log', 'pillar');
    pushLocalSlab(-0.8, 0, 17.6, 18.4, 1, 3.8, 'wood_log', 'pillar');
    pushLocalSlab(-6.5, 0.5, 13.2, 18.8, 3.8, 4.3, cfg.woolBlock, 'trim'); // market canopy roof
    pushLocalSlab(-5.5, -0.5, 13.2, 18.8, 4.3, 4.6, 'gold_block', 'trim'); // old-money gold roof trim
    pushLocalSlab(-3.4, -2.6, 13.7, 14.3, 3.3, 3.8, 'lantern', 'beacon'); // hanging booth lantern
    // Blocky shopkeeper mannequin behind the counter
    pushLocalSlab(-3.4, -2.6, 15.6, 16.4, 1, 2.2, 'deepslate', 'pillar');
    pushLocalSlab(-3.4, -2.6, 15.6, 16.4, 2.2, 2.75, 'gold_block', 'trim');

    // Upgrade / Team Chest Area behind upgradeNpcPos (along = -3, side = -12)
    pushLocalSlab(-6.5, 0.5, -18.5, -13.5, 1, 1.25, 'stone', 'dais');
    pushLocalSlab(-6.5, 0.5, -18.5, -17.5, 1.25, 3.1, 'deepslate', 'pillar');
    pushLocalSlab(-6.5, 0.5, -18.5, -17.5, 3.1, 3.5, 'gold_block', 'trim');
    const [ch1x, ch1z] = toWorldXZ(-4.5, -15.5);
    const [ch2x, ch2z] = toWorldXZ(-1.5, -15.5);
    const chestRot = Math.atan2(sxDir, szDir);
    world.addProp({ kind: 'chest', x: ch1x, y: 1.25, z: ch1z, rotY: chestRot, scale: 1.0 });
    world.addProp({ kind: 'chest', x: ch2x, y: 1.25, z: ch2z, rotY: chestRot, scale: 1.0 });

    // Bridge Launch Pad facing Center + Gatehouse Pillars + Banner Posts
    pushLocalSlab(18, 20, -6, -4, 1, 7.2, 'deepslate', 'pillar');
    pushLocalSlab(18, 20, 4, 6, 1, 7.2, 'deepslate', 'pillar');
    pushLocalSlab(18, 20, -6, 6, 7.2, 8.1, cfg.woolBlock, 'trim');
    pushLocalSlab(18, 20, -4, 4, 8.1, 8.5, 'gold_block', 'trim');
    pushLocalSlab(22, 28, -2, 2, 0, 1, 'planks', 'pad'); // bridge launch deck
    pushLocalSlab(22, 28, -2.5, -2, 0, 1, cfg.woolBlock, 'pad');
    pushLocalSlab(22, 28, 2, 2.5, 0, 1, cfg.woolBlock, 'pad');
    for (const sSide of [-4.2, 4.2]) {
      const [bxPos, bzPos] = toWorldXZ(21.4, sSide);
      world.addProp({
        kind: 'banner',
        x: bxPos,
        y: 1.0,
        z: bzPos,
        rotY: Math.atan2(fxDir, fzDir),
        scale: 1.0,
        colorHex: cfg.hexInt,
      });
    }

    // Outer Rim Parapets along 44x44 edges (leaving wide 10-block bridge opening at side=-5..5 on along=+21..22)
    pushLocalSlab(21, 22, -17, -5, 1, 2.0, 'stone', 'trim');
    pushLocalSlab(21, 22, 5, 17, 1, 2.0, 'stone', 'trim');
    pushLocalSlab(-22, -21, -17, 17, 1, 2.0, 'stone', 'trim');
    pushLocalSlab(-17, 17, -22, -21, 1, 2.0, 'stone', 'trim');
    pushLocalSlab(-17, 17, 21, 22, 1, 2.0, 'stone', 'trim');

    // 4 Corner Watchtowers with Gold Trim, Lanterns & Team Banners
    for (const [al1, al2] of [
      [-20, -17],
      [17, 20],
    ]) {
      for (const [sd1, sd2] of [
        [-20, -17],
        [17, 20],
      ]) {
        pushLocalSlab(al1, al2, sd1, sd2, 1, 6.5, 'deepslate', 'pillar');
        pushLocalSlab(al1 - 0.2, al2 + 0.2, sd1 - 0.2, sd2 + 0.2, 6.5, 7.6, cfg.woolBlock, 'trim');
        pushLocalSlab(al1 - 0.2, al2 + 0.2, sd1 - 0.2, sd2 + 0.2, 7.6, 8.1, 'gold_block', 'trim');
        pushLocalSlab(al1 + 0.8, al2 - 0.8, sd1 + 0.8, sd2 - 0.8, 8.1, 9.0, 'lantern', 'beacon');
        const [bnx, bnz] = toWorldXZ((al1 + al2) * 0.5, (sd1 + sd2) * 0.5);
        world.addProp({
          kind: 'banner',
          x: bnx,
          y: 8.1,
          z: bnz,
          rotY: Math.atan2(fxDir, fzDir),
          scale: 0.9,
          colorHex: cfg.hexInt,
        });
      }
    }

    // Stylized Base Trees, Rocks & Moss Patches
    for (const [ta, ts, sc] of [
      [10, -14, 0.95],
      [10, 14, 1.0],
    ]) {
      const [tx, tz] = toWorldXZ(ta, ts);
      world.addProp({ kind: 'tree', x: tx, y: 1, z: tz, rotY: ta + ts, scale: sc });
    }
    for (const [ra, rs, sc] of [
      [2, 15, 0.95],
      [3, -15, 1.05],
      [-13, 11, 0.9],
    ]) {
      const [rx, rz] = toWorldXZ(ra, rs);
      world.addProp({ kind: 'rock', x: rx, y: 1, z: rz, rotY: ra * 0.7, scale: sc });
    }
    for (const [ma, ms] of [
      [14, -8],
      [14, 8],
      [-9, -10],
      [-9, 10],
    ]) {
      const [mx, mz] = toWorldXZ(ma, ms);
      world.addProp({ kind: 'moss', x: mx, y: 1.01, z: mz, rotY: ma * 0.5, scale: 0.9 });
    }

    world.addIslandCollider(finalizeIslandBounds(`base_${tid}`, 'base', cx, cz, slabs, tid));
  }
}
