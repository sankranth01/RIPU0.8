import { BlockType, DIAMOND_ISLANDS, TEAM_CONFIGS, TEAM_ORDER, TeamId } from './types';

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

export function voxelKey(x: number, y: number, z: number): number {
  return ((x + 512) << 18) | ((z + 512) << 8) | ((y + 128) & 0xff);
}

function columnKey(x: number, z: number): number {
  return ((x + 512) << 10) | ((z + 512) & 0x3ff);
}

/**
 * Slab-method ray vs axis-aligned bounding box test for pinpoint crosshair targeting.
 * Returns hit distance along normalized/unnormalized ray direction, or null if missed / behind origin.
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

  const ty1 = (minY - oy) * invY;
  const ty2 = (maxY - oy) * invY;
  tmin = Math.max(tmin, Math.min(ty1, ty2));
  tmax = Math.min(tmax, Math.max(ty1, ty2));

  const tz1 = (minZ - oz) * invZ;
  const tz2 = (maxZ - oz) * invZ;
  tmin = Math.max(tmin, Math.min(tz1, tz2));
  tmax = Math.min(tmax, Math.max(tz1, tz2));

  if (tmax < 0 || tmin > tmax) return null;
  const hitT = tmin >= 0 ? tmin : tmax;
  if (hitT > maxDist) return null;
  return hitT;
}

export function isBedBlock(type: BlockType): TeamId | null {
  if (type === 'bed_red') return 'red';
  if (type === 'bed_blue') return 'blue';
  if (type === 'bed_yellow') return 'yellow';
  if (type === 'bed_green') return 'green';
  return null;
}

export function isSolidForCollision(type: BlockType): boolean {
  // Beds are low half-blocks, keep them walkable or slightly raised box
  if (isBedBlock(type)) return true;
  return true;
}

export class VoxelWorld {
  blocks: Map<number, VoxelEntry> = new Map();
  private columnTopY: Map<number, number> = new Map();
  dirty = true;
  version = 0;

  clear() {
    this.blocks.clear();
    this.columnTopY.clear();
    this.dirty = true;
    this.version++;
  }

  private refreshColumnTop(ix: number, iz: number) {
    const ck = columnKey(ix, iz);
    for (let y = 28; y >= -14; y--) {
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
    return this.blocks.get(voxelKey(Math.floor(x), Math.floor(y), Math.floor(z)));
  }

  has(x: number, y: number, z: number): boolean {
    return this.blocks.has(voxelKey(Math.floor(x), Math.floor(y), Math.floor(z)));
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
    if (iy < -8 || iy > 28) return false;
    if (Math.abs(ix) > 68 || Math.abs(iz) > 68) return false;
    if (this.has(ix, iy, iz)) return false;

    // Prevent blocking spawn pads directly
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

    if (endY < -14 || startY > 30 || endX < -70 || startX > 70 || endZ < -70 || startZ > 70) {
      return false;
    }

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
   * Checks if any block lies between (x0,y0,z0) and (x1,y1,z1) using Amanatides-Woo DDA.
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
      const entry = this.get(x, y, z);
      if (entry && i > 0) {
        return { x, y, z, nx, ny, nz, dist, entry };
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
    return null;
  }

  /**
   * Returns highest solid block Y top at integer (x, z) near or below startY, or null if void.
   */
  groundTopAt(x: number, z: number, startY = 8): number | null {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const colTop = this.columnTopY.get(columnKey(ix, iz));
    if (colTop === undefined) return null;
    const fromY = Math.min(Math.floor(startY), colTop);
    for (let y = fromY; y >= -6; y--) {
      const b = this.blocks.get(voxelKey(ix, y, iz));
      if (b) {
        return isBedBlock(b.type) ? y + 0.56 : y + 1;
      }
    }
    return null;
  }

  /**
   * Returns true if there is a solid block directly beneath (x, z) within maxDrop of footY.
   * Used for crouch edge protection so players cannot walk off ledges even over lower platforms.
   */
  hasImmediateSupport(x: number, footY: number, z: number, maxDrop = 0.55): boolean {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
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
   * Returns all visible blocks (blocks with at least 1 exposed neighbor face) for fast instanced rendering.
   */
  getVisibleBlocks(): VoxelEntry[] {
    const visible: VoxelEntry[] = [];
    for (const entry of this.blocks.values()) {
      if (isBedBlock(entry.type)) continue; // Beds are rendered as custom composite 3D models
      const { x, y, z } = entry;
      const occluded =
        this.isOpaqueSolid(x + 1, y, z) &&
        this.isOpaqueSolid(x - 1, y, z) &&
        this.isOpaqueSolid(x, y + 1, z) &&
        this.isOpaqueSolid(x, y - 1, z) &&
        this.isOpaqueSolid(x, y, z + 1) &&
        this.isOpaqueSolid(x, y, z - 1);
      if (!occluded) {
        visible.push(entry);
      }
    }
    return visible;
  }

  private isOpaqueSolid(x: number, y: number, z: number): boolean {
    const b = this.get(x, y, z);
    if (!b) return false;
    if (isBedBlock(b.type) || b.type === 'glass_trim') return false;
    return true;
  }
}

function hash2d(x: number, z: number): number {
  const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise2d(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2d(ix, iz);
  const b = hash2d(ix + 1, iz);
  const c = hash2d(ix, iz + 1);
  const d = hash2d(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm2d(x: number, z: number): number {
  return (
    valueNoise2d(x * 0.25, z * 0.25) * 0.6 +
    valueNoise2d(x * 0.55 + 17.3, z * 0.55 - 9.1) * 0.3 +
    valueNoise2d(x * 1.1 - 5.2, z * 1.1 + 12.7) * 0.1
  );
}

function buildIslandUnderside(
  world: VoxelWorld,
  cx: number,
  cz: number,
  halfX: number,
  halfZ: number,
  depth: number,
) {
  for (let x = -halfX; x <= halfX; x++) {
    for (let z = -halfZ; z <= halfZ; z++) {
      const nx = x / Math.max(1, halfX);
      const nz = z / Math.max(1, halfZ);
      const distSq = nx * nx + nz * nz;
      const edgeNoise = (fbm2d(cx + x, cz + z) - 0.5) * 0.24;
      if (distSq + edgeNoise > 1.24) continue;

      world.set(cx + x, 0, cz + z, 'grass', true);

      // Sculpted rocky underside tapering with multi-octave procedural noise
      const taper = Math.max(0, 1 - Math.pow(distSq, 0.85) * 0.78);
      const stalactite = Math.pow(fbm2d(cx + x * 1.4 + 3.1, cz + z * 1.4 - 7.4), 1.4) * depth * 0.55;
      const colDepth = Math.max(1, Math.round(depth * taper + stalactite - 0.4));
      for (let d = 1; d <= colDepth; d++) {
        const mat: BlockType = d === 1 ? 'dirt' : d <= 3 ? 'stone' : 'deepslate';
        world.set(cx + x, -d, cz + z, mat, true);
      }
    }
  }
}

export function generateBedWarsWorld(world: VoxelWorld) {
  world.clear();

  // 1. Grand Center Emerald Citadel (bigger multi-tier mech fortress visible from every base!)
  buildIslandUnderside(world, 0, 0, 11, 11, 11);
  // Courtyard stone/deepslate concentric decking with emerald energy circuit lines
  for (let x = -10; x <= 10; x++) {
    for (let z = -10; z <= 10; z++) {
      const dist = Math.hypot(x, z);
      if (dist > 10.6) continue;
      if (Math.abs(x) <= 8 && Math.abs(z) <= 8) {
        const checker = (Math.abs(x) + Math.abs(z)) % 2 === 0;
        const ring = Math.max(Math.abs(x), Math.abs(z)) === 7;
        const axisLine = (x === 0 || z === 0) && Math.abs(x) <= 6 && Math.abs(z) <= 6;
        let mat: BlockType = checker ? 'stone' : 'cobble';
        if (ring) mat = 'deepslate';
        if (axisLine) mat = (Math.abs(x) + Math.abs(z)) % 2 === 0 ? 'emerald_block' : 'deepslate';
        world.set(x, 0, z, mat, true);
      }
      if (Math.abs(x) <= 2 && Math.abs(z) <= 2) {
        world.set(x, 0, z, x === 0 && z === 0 ? 'emerald_block' : 'deepslate', true);
      }
    }
  }
  // 4 Emerald generator pads
  world.set(5, 0, 0, 'emerald_block', true);
  world.set(-5, 0, 0, 'emerald_block', true);
  world.set(0, 0, 5, 'emerald_block', true);
  world.set(0, 0, -5, 'emerald_block', true);

  // 4 Grand Corner Mech Watchtowers with connecting upper sky-arches & beacon crowns
  const corners = [
    [-7, -7],
    [7, -7],
    [-7, 7],
    [7, 7],
  ];
  for (const [px, pz] of corners) {
    const sx = Math.sign(px);
    const sz = Math.sign(pz);
    // Chunky 3x3 armored base plinth
    for (let ox = -1; ox <= 1; ox++) {
      for (let oz = -1; oz <= 1; oz++) {
        if (Math.abs(ox) === 1 && Math.abs(oz) === 1) continue;
        world.set(px + ox, 1, pz + oz, 'deepslate', true);
      }
    }
    for (let y = 1; y <= 9; y++) {
      const m: BlockType = y === 9 ? 'lantern' : y === 6 ? 'emerald_block' : y <= 2 ? 'deepslate' : 'stone';
      world.set(px, y, pz, m, true);
    }
    // Tower crown collar
    for (let ox = -1; ox <= 1; ox++) {
      for (let oz = -1; oz <= 1; oz++) {
        if (ox === 0 && oz === 0) continue;
        world.set(px + ox, 8, pz + oz, Math.abs(ox) + Math.abs(oz) === 2 ? 'deepslate' : 'stone', true);
      }
    }
    // High flying arches reaching toward the cardinal gates
    for (let step = 1; step <= 4; step++) {
      const archY = step <= 2 ? 7 : 8;
      world.set(px - sx * step, archY, pz, step === 3 ? 'lantern' : 'deepslate', true);
      world.set(px, archY, pz - sz * step, step === 3 ? 'lantern' : 'deepslate', true);
    }
  }

  // Tall Central Emerald Reactor Spire (keeps emerald_block at y=0 and y=5 for tests!)
  for (let y = 1; y <= 9; y++) {
    const mat: BlockType =
      y === 3 || y === 5 || y === 7 || y === 9
        ? 'emerald_block'
        : y === 4 || y === 8
          ? 'lantern'
          : 'deepslate';
    world.set(0, y, 0, mat, true);
  }
  // 4 flying buttresses clasping the reactor spire
  for (const [dx, dz] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]) {
    world.set(dx * 2, 1, dz * 2, 'deepslate', true);
    world.set(dx * 2, 2, dz * 2, 'stone', true);
    world.set(dx, 3, dz, 'deepslate', true);
    world.set(dx, 6, dz, 'emerald_block', true);
  }

  // Wide fortified cardinal walkway stubs & gate pylons out from Center Citadel
  const cardDirs = [
    [0, 1],
    [0, -1],
    [1, 0],
    [-1, 0],
  ];
  for (const [dx, dz] of cardDirs) {
    const perpX = -dz;
    const perpZ = dx;
    for (let step = 10; step <= 15; step++) {
      const bx = dx * step;
      const bz = dz * step;
      world.set(bx, 0, bz, step % 2 === 0 ? 'emerald_block' : 'cobble', true);
      for (const s of [-1, 1]) {
        world.set(bx + perpX * s, 0, bz + perpZ * s, 'stone', true);
        if (step <= 12) {
          world.set(bx + perpX * s * 2, 0, bz + perpZ * s * 2, 'deepslate', true);
        }
      }
    }
    // Small glowing gate bollards flanking each cardinal exit
    for (const s of [-2, 2]) {
      const gx = dx * 10 + perpX * s;
      const gz = dz * 10 + perpZ * s;
      world.set(gx, 1, gz, 'deepslate', true);
      world.set(gx, 2, gz, 'lantern', true);
    }
  }

  // 2. Four Bigger Diamond Islands with Shrine Pillars & Corner Obelisks
  for (const dia of DIAMOND_ISLANDS) {
    buildIslandUnderside(world, dia.x, dia.z, 5, 5, 7);
    for (let dx = -4; dx <= 4; dx++) {
      for (let dz = -4; dz <= 4; dz++) {
        if (Math.abs(dx) === 4 && Math.abs(dz) === 4) continue;
        let mat: BlockType = Math.abs(dx) <= 2 && Math.abs(dz) <= 2 ? 'stone' : 'cobble';
        if (Math.abs(dx) === 3 && Math.abs(dz) === 3) mat = 'deepslate';
        if (dx === 0 && dz === 0) mat = 'diamond_block';
        else if ((Math.abs(dx) === 1 && dz === 0) || (Math.abs(dz) === 1 && dx === 0)) mat = 'diamond_block';
        world.set(dia.x + dx, 0, dia.z + dz, mat, true);
      }
    }
    // Corner beacon obelisks
    for (const [ox, oz] of [
      [-3, -3],
      [3, -3],
      [-3, 3],
      [3, 3],
    ]) {
      world.set(dia.x + ox, 1, dia.z + oz, 'deepslate', true);
      world.set(dia.x + ox, 2, dia.z + oz, 'stone', true);
      world.set(dia.x + ox, 3, dia.z + oz, 'lantern', true);
    }
    // Central Diamond Shrine pylon
    world.set(dia.x, 1, dia.z, 'deepslate', true);
    world.set(dia.x, 2, dia.z, 'diamond_block', true);
    world.set(dia.x, 3, dia.z, 'lantern', true);
    world.set(dia.x, 4, dia.z, 'diamond_block', true);
  }

  // 3. Four Much Bigger Team Base Islands with Mech Hangars, Watchtowers, NPC Pavilions & Gatehouses
  for (const tid of TEAM_ORDER) {
    const cfg = TEAM_CONFIGS[tid];
    const { x: cx, z: cz } = cfg.islandCenter;
    const alongZ = cfg.bridgeDir.x === 0;
    const halfX = alongZ ? 9 : 10;
    const halfZ = alongZ ? 10 : 9;
    const backX = -cfg.bridgeDir.x;
    const backZ = -cfg.bridgeDir.z;
    const sideX = -cfg.bridgeDir.z;
    const sideZ = cfg.bridgeDir.x;

    buildIslandUnderside(world, cx, cz, halfX, halfZ, 8);

    // Flatten wider stone courtyard + grassy terrace + team trim
    for (let dx = -halfX; dx <= halfX; dx++) {
      for (let dz = -halfZ; dz <= halfZ; dz++) {
        if (Math.abs(dx) === halfX && Math.abs(dz) === halfZ) continue;
        const inner = Math.abs(dx) <= (alongZ ? 7 : 8) && Math.abs(dz) <= (alongZ ? 8 : 7);
        const trimRing =
          Math.abs(dx) === (alongZ ? 7 : 8) && Math.abs(dz) <= (alongZ ? 8 : 7) ||
          Math.abs(dz) === (alongZ ? 8 : 7) && Math.abs(dx) <= (alongZ ? 7 : 8);
        const edgeAccent =
          Math.abs(dx) === (alongZ ? 5 : 6) && Math.abs(dz) === (alongZ ? 6 : 5);
        let mat: BlockType = inner ? 'stone' : 'grass';
        if (trimRing) mat = 'deepslate';
        if (edgeAccent) mat = cfg.woolBlock;
        world.set(cx + dx, 0, cz + dz, mat, true);
      }
    }

    // Starter team wood/wool pad under bed zone
    const { x: bx, z: bz, dx: bdx, dz: bdz } = cfg.bedPos;
    for (let ox = -1; ox <= 1; ox++) {
      for (let oz = -1; oz <= 1; oz++) {
        world.set(bx + ox, 0, bz + oz, 'planks', true);
      }
    }
    // Team bed (2 breakable voxels)
    world.set(bx, 1, bz, cfg.bedBlock, false, tid);
    world.set(bx + bdx, 1, bz + bdz, cfg.bedBlock, false, tid);

    // Forge recessed armored plate behind spawn
    const fx = Math.floor(cfg.forgePos.x);
    const fz = Math.floor(cfg.forgePos.z);
    for (let ox = -1; ox <= 1; ox++) {
      for (let oz = -1; oz <= 1; oz++) {
        world.set(fx + ox, 0, fz + oz, ox === 0 && oz === 0 ? 'gold_block' : 'forge_plate', true);
      }
    }

    // Grand Rear Mech Hangar / Forge Keep behind the forge
    for (const side of [-4, 4]) {
      const px = Math.round(cx + backX * 8 + sideX * side);
      const pz = Math.round(cz + backZ * 8 + sideZ * side);
      for (let y = 1; y <= 7; y++) {
        world.set(px, y, pz, y === 7 ? 'lantern' : y === 4 ? cfg.woolBlock : 'deepslate', true);
      }
      // Forward buttress wing stepping down
      const bx2 = Math.round(cx + backX * 7 + sideX * side);
      const bz2 = Math.round(cz + backZ * 7 + sideZ * side);
      for (let y = 1; y <= 5; y++) {
        world.set(bx2, y, bz2, y === 5 ? cfg.woolBlock : 'stone', true);
      }
    }
    // Vaulted roof beam & back parapet wall with reactor glowing accents
    for (let s = -4; s <= 4; s++) {
      const px = Math.round(cx + backX * 8 + sideX * s);
      const pz = Math.round(cz + backZ * 8 + sideZ * s);
      world.set(px, 6, pz, Math.abs(s) === 2 ? 'lantern' : cfg.woolBlock, true);
      world.set(px, 7, pz, Math.abs(s) % 2 === 0 ? 'deepslate' : 'stone', true);
      // Rear cover wall behind forge
      if (Math.abs(s) <= 3) {
        world.set(px, 1, pz, 'deepslate', true);
        world.set(px, 2, pz, s === 0 ? 'lantern' : 'stone', true);
        if (Math.abs(s) === 3) world.set(px, 3, pz, 'deepslate', true);
      }
    }
    // Overhang canopy projecting slightly over forge
    for (let s = -3; s <= 3; s++) {
      const px = Math.round(cx + backX * 7 + sideX * s);
      const pz = Math.round(cz + backZ * 7 + sideZ * s);
      world.set(px, 6, pz, s === 0 ? 'lantern' : 'deepslate', true);
    }

    // Two Rear/Side Chunky Watchtowers (flanking the wider team base!)
    for (const side of [-7, 7]) {
      const tx = Math.round(cx + backX * 5 + sideX * side);
      const tz = Math.round(cz + backZ * 5 + sideZ * side);
      for (let y = 1; y <= 6; y++) {
        world.set(tx, y, tz, y === 6 ? 'lantern' : y === 3 ? cfg.woolBlock : 'deepslate', true);
        world.set(tx + Math.sign(side) * sideX, y, tz + Math.sign(side) * sideZ, y === 6 ? 'stone' : 'stone', true);
      }
      // Crown battlement cap
      for (let ox = -1; ox <= 1; ox++) {
        world.set(
          Math.round(tx + sideX * ox),
          5,
          Math.round(tz + sideZ * ox),
          'deepslate',
          true,
        );
      }
    }

    // Low tactical flank parapets along exposed island sides
    for (const side of [-8, 8]) {
      for (let step = -2; step <= 4; step++) {
        if (step === 1 || step === 2) continue; // open side-escape vista
        const px = Math.round(cx + cfg.bridgeDir.x * step + sideX * side);
        const pz = Math.round(cz + cfg.bridgeDir.z * step + sideZ * side);
        world.set(px, 1, pz, Math.abs(step) % 2 === 0 ? 'deepslate' : 'stone', true);
        if (step === -2 || step === 4) world.set(px, 2, pz, 'stone', true);
      }
    }

    // Framing Pillars & Overhang Trim over both NPC alcoves (Shop & Upgrades)
    for (const npcPos of [cfg.shopNpcPos, cfg.upgradeNpcPos]) {
      const nx = Math.floor(npcPos.x);
      const nz = Math.floor(npcPos.z);
      const outDir = Math.sign((nx - cx) * sideX + (nz - cz) * sideZ) || 1;
      for (const along of [-1, 1]) {
        const px = Math.round(nx + sideX * outDir + cfg.bridgeDir.x * along);
        const pz = Math.round(nz + sideZ * outDir + cfg.bridgeDir.z * along);
        world.set(px, 1, pz, 'deepslate', true);
        world.set(px, 2, pz, 'wood_log', true);
        world.set(px, 3, pz, 'deepslate', true);
      }
      for (let along = -1; along <= 1; along++) {
        const rx = Math.round(nx + sideX * outDir + cfg.bridgeDir.x * along);
        const rz = Math.round(nz + sideZ * outDir + cfg.bridgeDir.z * along);
        world.set(rx, 4, rz, along === 0 ? 'lantern' : cfg.woolBlock, true);
      }
    }

    // Starter team-colored floor carpet leading straight from spawn toward bed & bridge
    for (let step = 1; step <= 8; step++) {
      const px = Math.round(cfg.spawnPos.x + cfg.bridgeDir.x * step);
      const pz = Math.round(cfg.spawnPos.z + cfg.bridgeDir.z * step);
      if (!world.has(px, 1, pz)) {
        world.set(px, 0, pz, step % 2 === 0 ? cfg.woolBlock : 'cobble', true);
      }
    }

    // Starter bridge stub pointing toward Center Emerald Citadel (3 wide x 5 blocks out)
    for (let step = 10; step <= 14; step++) {
      const px = cx + cfg.bridgeDir.x * step;
      const pz = cz + cfg.bridgeDir.z * step;
      world.set(px, 0, pz, cfg.woolBlock, true);
      world.set(px + sideX, 0, pz + sideZ, 'cobble', true);
      world.set(px - sideX, 0, pz - sideZ, 'cobble', true);
    }

    // Wide Front Bridgehead Gatehouse (side ±4 keeps center sightline to Bed & Citadel 100% clear!)
    for (const side of [-4, 4]) {
      const px = Math.round(cx + cfg.bridgeDir.x * 8 + sideX * side);
      const pz = Math.round(cz + cfg.bridgeDir.z * 8 + sideZ * side);
      for (let y = 1; y <= 5; y++) {
        world.set(px, y, pz, y === 5 ? 'lantern' : y === 1 ? 'deepslate' : 'stone', true);
      }
      // Low stepped side wing next to gate
      const wx = Math.round(cx + cfg.bridgeDir.x * 8 + sideX * (side + Math.sign(side)));
      const wz = Math.round(cz + cfg.bridgeDir.z * 8 + sideZ * (side + Math.sign(side)));
      world.set(wx, 1, wz, 'deepslate', true);
      world.set(wx, 2, wz, cfg.woolBlock, true);
    }
    // Overhead gateway lintel spanning cleanly high above the bridge exit
    for (let s = -4; s <= 4; s++) {
      const lx = Math.round(cx + cfg.bridgeDir.x * 8 + sideX * s);
      const lz = Math.round(cz + cfg.bridgeDir.z * 8 + sideZ * s);
      world.set(lx, 6, lz, Math.abs(s) === 2 ? 'lantern' : Math.abs(s) === 0 ? cfg.woolBlock : 'deepslate', true);
    }
  }
}
