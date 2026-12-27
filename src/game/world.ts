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
  private columnTopY: Map<number, number> = new Map();
  dirty = true;
  version = 0;

  clear() {
    this.blocks.clear();
    this.islandColliders = [];
    this.columnTopY.clear();
    this.dirty = true;
    this.version++;
  }

  addIslandCollider(island: IslandColliderGroup) {
    this.islandColliders.push(island);
    this.dirty = true;
    this.version++;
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

  // 1. Massive 72x72 Center Island with stepped underside, 24x24 central dais, and 4 generator pylons
  {
    const slabs: TerrainSlab[] = [
      // Top grass platform (72x72: [-36..36))
      { minX: -CENTER_HALF, minY: 0, minZ: -CENTER_HALF, maxX: CENTER_HALF, maxY: 1, maxZ: CENTER_HALF, type: 'grass', role: 'top' },
      // Stepped underside layers
      { minX: -33, minY: -2, minZ: -33, maxX: 33, maxY: 0, maxZ: 33, type: 'dirt', role: 'underside' },
      { minX: -27, minY: -5, minZ: -27, maxX: 27, maxY: -2, maxZ: 27, type: 'stone', role: 'underside' },
      { minX: -19, minY: -9, minZ: -19, maxX: 19, maxY: -5, maxZ: 19, type: 'deepslate', role: 'underside' },
      { minX: -10, minY: -13, minZ: -10, maxX: 10, maxY: -9, maxZ: 10, type: 'deepslate', role: 'underside' },
      // Raised 24x24 central dais (y = 1..2)
      { minX: -CENTER_DAIS_HALF, minY: 1, minZ: -CENTER_DAIS_HALF, maxX: CENTER_DAIS_HALF, maxY: 2, maxZ: CENTER_DAIS_HALF, type: 'stone', role: 'dais' },
      // Central emerald spire (y = 0..10 so (0,0,0) and (0,5,0) resolve to emerald_block)
      { minX: -1, minY: 2, minZ: -1, maxX: 2, maxY: 4, maxZ: 2, type: 'deepslate', role: 'pillar' },
      { minX: 0, minY: 0, minZ: 0, maxX: 1, maxY: 10, maxZ: 1, type: 'emerald_block', role: 'beacon' },
    ];

    // 4 Emerald generator pads & glowing pylons spaced around the 24x24 dais
    const pylonCoords: Array<[number, number]> = [
      [16, 0],
      [-16, 0],
      [0, 16],
      [0, -16],
    ];
    for (const [px, pz] of pylonCoords) {
      // Generator pad inlaid flush at y=0
      slabs.push({ minX: px - 1, minY: 0, minZ: pz - 1, maxX: px + 2, maxY: 1, maxZ: pz + 2, type: 'emerald_block', role: 'pad' });
      // Side pylon tower beside pad so pickup spot & cardinal approach stay open
      const sx = px === 0 ? Math.sign(pz) * 4 : px;
      const sz = pz === 0 ? -Math.sign(px) * 4 : pz;
      slabs.push({ minX: sx - 1, minY: 1, minZ: sz - 1, maxX: sx + 2, maxY: 7, maxZ: sz + 2, type: 'deepslate', role: 'pillar' });
      slabs.push({ minX: sx, minY: 7, minZ: sz, maxX: sx + 1, maxY: 9, maxZ: sz + 1, type: 'emerald_block', role: 'beacon' });
    }

    // 4 Corner Citadel Watchtowers on the 72x72 center island
    for (const [wx, wz] of [
      [-26, -26],
      [25, -26],
      [-26, 25],
      [25, 25],
    ]) {
      slabs.push({ minX: wx - 1, minY: 1, minZ: wz - 1, maxX: wx + 2, maxY: 8, maxZ: wz + 2, type: 'deepslate', role: 'pillar' });
      slabs.push({ minX: wx, minY: 8, minZ: wz, maxX: wx + 1, maxY: 10, maxZ: wz + 1, type: 'lantern', role: 'beacon' });
    }

    world.addIslandCollider(finalizeIslandBounds('center', 'center', 0, 0, slabs));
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
      { minX: dia.x, minY: 1, minZ: dia.z, maxX: dia.x + 1, maxY: 5, maxZ: dia.z + 1, type: 'diamond_block', role: 'beacon' },
    ];
    for (const [ox, oz] of [
      [-5, -5],
      [4, -5],
      [-5, 4],
      [4, 4],
    ]) {
      slabs.push({ minX: dia.x + ox, minY: 1, minZ: dia.z + oz, maxX: dia.x + ox + 1, maxY: 3, maxZ: dia.z + oz + 1, type: 'deepslate', role: 'pillar' });
      slabs.push({ minX: dia.x + ox, minY: 3, minZ: dia.z + oz, maxX: dia.x + ox + 1, maxY: 4, maxZ: dia.z + oz + 1, type: 'lantern', role: 'beacon' });
    }
    world.addIslandCollider(finalizeIslandBounds(`diamond_${i}`, 'diamond', dia.x, dia.z, slabs));
  }

  // 3. Four 44x44 Base Islands at 120 blocks distance (W/E/N/S -> ~50-56 block void gap to center)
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
      const p1x = cx + fxDir * alongMin + sxDir * sideMin;
      const p1z = cz + fzDir * alongMin + szDir * sideMin;
      const p2x = cx + fxDir * alongMax + sxDir * sideMax;
      const p2z = cz + fzDir * alongMax + szDir * sideMax;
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

    // Scaled central courtyard walkway pad & spawn pad
    pushLocalSlab(-12, 22, -4, 4, 0, 1, 'stone', 'pad');
    pushLocalSlab(-5, 1, -3, 3, 0, 1, cfg.woolBlock, 'pad');

    // Bed platform pad (planks)
    const bx = Math.floor(cfg.bedPos.x);
    const bz = Math.floor(cfg.bedPos.z);
    slabs.push({ minX: bx - 2, minY: 0, minZ: bz - 2, maxX: bx + 3, maxY: 1, maxZ: bz + 3, type: 'planks', role: 'pad' });

    // Team bed (2 breakable voxels stored directly in world.blocks)
    world.set(cfg.bedPos.x, cfg.bedPos.y, cfg.bedPos.z, cfg.bedBlock, false, tid);
    world.set(cfg.bedPos.x + cfg.bedPos.dx, cfg.bedPos.y, cfg.bedPos.z + cfg.bedPos.dz, cfg.bedBlock, false, tid);

    // Forge generator pad at rear of base
    const fgx = Math.floor(cfg.forgePos.x);
    const fgz = Math.floor(cfg.forgePos.z);
    slabs.push({ minX: fgx - 2, minY: 0, minZ: fgz - 2, maxX: fgx + 3, maxY: 1, maxZ: fgz + 3, type: 'forge_plate', role: 'pad' });
    slabs.push({ minX: fgx, minY: 0, minZ: fgz, maxX: fgx + 1, maxY: 1, maxZ: fgz + 1, type: 'gold_block', role: 'pad' });

    // 4 Proportional Corner Defense Pillars (scaled for 44x44 base)
    for (const [al1, al2] of [
      [-19, -16],
      [16, 19],
    ]) {
      for (const [sd1, sd2] of [
        [-19, -16],
        [16, 19],
      ]) {
        pushLocalSlab(al1, al2, sd1, sd2, 1, 7, 'deepslate', 'pillar');
        pushLocalSlab(al1 + 1, al2 - 1, sd1 + 1, sd2 - 1, 7, 9, cfg.woolBlock, 'trim');
        pushLocalSlab(al1 + 1, al2 - 1, sd1 + 1, sd2 - 1, 9, 10, 'lantern', 'beacon');
      }
    }

    // Rear Forge Hangar Arch behind forge
    pushLocalSlab(-20, -18, -8, -5, 1, 8, 'deepslate', 'pillar');
    pushLocalSlab(-20, -18, 5, 8, 1, 8, 'deepslate', 'pillar');
    pushLocalSlab(-20, -17, -8, 8, 8, 9, cfg.woolBlock, 'trim');
    pushLocalSlab(-20, -18, -6, 6, 1, 3, 'stone', 'pillar');

    // Front Bridgehead Gatehouse Pillars & Stub extending 6 blocks toward center (leaves ~56 block void gap)
    pushLocalSlab(18, 20, -6, -4, 1, 7, 'deepslate', 'pillar');
    pushLocalSlab(18, 20, 4, 6, 1, 7, 'deepslate', 'pillar');
    pushLocalSlab(18, 20, -6, 6, 7, 8, cfg.woolBlock, 'trim');
    pushLocalSlab(22, 28, -2, 2, 0, 1, cfg.woolBlock, 'pad');

    world.addIslandCollider(finalizeIslandBounds(`base_${tid}`, 'base', cx, cz, slabs, tid));
  }
}
