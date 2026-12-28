export const PHYSICS = {
  walkSpeed: 6.4,
  sprintSpeed: 8.4,
  crouchSpeed: 3.0,
  jumpVel: 9.2,
  gravity: 28,
  airControl: 0.72,
  meleeReach: 3.0,
  meleeDamage: 5,
  meleeCooldown: 0.36,
  meleeMinDot: 0.25,
  aimAssistMaxRad: (2.5 * Math.PI) / 180,
  kbHorizontal: 7.4,
  kbVertical: 4.1,
  sprintKbMult: 1.3,
  kbControlLock: 0.22,
  maxHp: 20,
  spawnBlocks: 64,
  placeReach: 4.5,
  placeRepeatInterval: 0.18,
  bridgeCooldown: 0.16,
  hitFlashDuration: 0.14,
  hitmarkerDuration: 0.16,
  voidY: -12,
  respawnDelay: 2.0,
  fighterHalfW: 0.3,
  fighterHeight: 1.8,
  crouchHeight: 1.35,
  stepHeight: 1.01,
} as const;

export const BOT = {
  decisionInterval: 0.1,
  reactionDelay: 0.32,
  aimErrorFarRad: (9 * Math.PI) / 180,
  aimErrorCloseRad: (3 * Math.PI) / 180,
  closeAimDist: 2.0,
  whiffChance: 0.15,
  strafeMinDist: 1.5,
  strafeMaxDist: 2.5,
  strafeFlipMin: 0.9,
  strafeFlipMax: 1.6,
  comboMinHits: 1,
  comboMaxHits: 2,
  comboStrafeDuration: 0.8,
  sprintOpenChance: 0.5,
  clutchAttemptChance: 0.6,
  bridgeTelegraphDelay: 0.4,
  jumpHitChance: 0.22,
  edgeProbeDist: 0.85,
  disengageHp: 9,
  disengageDuration: 2.5,
  disengageDist: 4.5,
  disengageCooldown: 6.0,
  clutchTriggerFallVy: 1.5,
} as const;

export const PLAYER_SPAWN = { x: 0, y: 0, z: 7, yaw: 0 } as const;
export const BOT_SPAWN = { x: 0, y: 0, z: -7, yaw: Math.PI } as const;

export type BotAIState = 'ENGAGE' | 'STRAFE' | 'CLUTCH' | 'BRIDGE' | 'DISENGAGE' | 'RESPAWN';

export interface VoxelCoord {
  x: number;
  y: number;
  z: number;
}

export interface VoxelRayHit {
  hit: boolean;
  bx: number;
  by: number;
  bz: number;
  nx: number;
  ny: number;
  nz: number;
  dist: number;
}

export function createRayHit(): VoxelRayHit {
  return { hit: false, bx: 0, by: 0, bz: 0, nx: 0, ny: 0, nz: 0, dist: 0 };
}

export class ArenaWorld {
  private staticBlocks = new Set<string>();
  private placedBlocks = new Map<string, VoxelCoord>();
  public version = 0;

  constructor() {
    this.buildDefaultArena();
  }

  private key(x: number, y: number, z: number): string {
    return `${x},${y},${z}`;
  }

  buildDefaultArena(): void {
    this.staticBlocks.clear();
    this.placedBlocks.clear();

    // Player island: x in [-7, 6], z in [2, 13], y = -1 (top at y = 0)
    for (let x = -7; x <= 6; x++) {
      for (let z = 2; z <= 13; z++) {
        this.staticBlocks.add(this.key(x, -1, z));
      }
    }

    // Bot island: x in [-7, 6], z in [-13, -3], y = -1 (4-block void gap z = -2..1)
    for (let x = -7; x <= 6; x++) {
      for (let z = -13; z <= -3; z++) {
        this.staticBlocks.add(this.key(x, -1, z));
      }
    }

    // Side 3-block jumpable lane on right flank (x in [3, 5], z = -2 -> gap z = -1,0,1 = 3 blocks)
    for (let x = 3; x <= 5; x++) {
      this.staticBlocks.add(this.key(x, -1, -2));
    }

    this.version += 1;
  }

  isStatic(x: number, y: number, z: number): boolean {
    return this.staticBlocks.has(this.key(x, y, z));
  }

  isPlaced(x: number, y: number, z: number): boolean {
    return this.placedBlocks.has(this.key(x, y, z));
  }

  isSolid(x: number, y: number, z: number): boolean {
    const k = this.key(x, y, z);
    return this.staticBlocks.has(k) || this.placedBlocks.has(k);
  }

  isInBounds(x: number, y: number, z: number): boolean {
    const bx = Math.floor(x);
    const by = Math.floor(y);
    const bz = Math.floor(z);
    return by >= -6 && by <= 20 && Math.abs(bx) <= 32 && Math.abs(bz) <= 32;
  }

  placeBlock(x: number, y: number, z: number): boolean {
    const bx = Math.floor(x);
    const by = Math.floor(y);
    const bz = Math.floor(z);
    if (!this.isInBounds(bx, by, bz)) return false;
    const k = this.key(bx, by, bz);
    if (this.staticBlocks.has(k) || this.placedBlocks.has(k)) return false;
    this.placedBlocks.set(k, { x: bx, y: by, z: bz });
    this.version += 1;
    return true;
  }

  removeBlock(x: number, y: number, z: number): boolean {
    const k = this.key(Math.floor(x), Math.floor(y), Math.floor(z));
    if (!this.placedBlocks.delete(k)) return false;
    this.version += 1;
    return true;
  }

  clearPlaced(): void {
    if (this.placedBlocks.size === 0) return;
    this.placedBlocks.clear();
    this.version += 1;
  }

  getStaticList(): VoxelCoord[] {
    const out: VoxelCoord[] = [];
    for (const k of this.staticBlocks) {
      const [x, y, z] = k.split(',').map(Number);
      out.push({ x, y, z });
    }
    return out;
  }

  getPlacedList(): IterableIterator<VoxelCoord> {
    return this.placedBlocks.values();
  }

  getPlacedCount(): number {
    return this.placedBlocks.size;
  }

  hasSupportAt(x: number, y: number, z: number, halfW: number = PHYSICS.fighterHalfW): boolean {
    const by = Math.floor(y - 0.06);
    const minX = Math.floor(x - halfW + 0.02);
    const maxX = Math.floor(x + halfW - 0.02);
    const minZ = Math.floor(z - halfW + 0.02);
    const maxZ = Math.floor(z + halfW - 0.02);
    for (let bx = minX; bx <= maxX; bx++) {
      for (let bz = minZ; bz <= maxZ; bz++) {
        if (this.isSolid(bx, by, bz)) return true;
      }
    }
    return false;
  }

  hasAdjacentSolid(bx: number, by: number, bz: number): boolean {
    return (
      this.isSolid(bx + 1, by, bz) ||
      this.isSolid(bx - 1, by, bz) ||
      this.isSolid(bx, by + 1, bz) ||
      this.isSolid(bx, by - 1, bz) ||
      this.isSolid(bx, by, bz + 1) ||
      this.isSolid(bx, by, bz - 1)
    );
  }

  /**
   * Allocation-free 3D voxel DDA raycast.
   */
  raycastVoxel(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxDist: number,
    out: VoxelRayHit,
  ): boolean {
    out.hit = false;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-6) return false;
    const rdx = dx / len;
    const rdy = dy / len;
    const rdz = dz / len;

    let bx = Math.floor(ox);
    let by = Math.floor(oy);
    let bz = Math.floor(oz);

    const stepX = rdx >= 0 ? 1 : -1;
    const stepY = rdy >= 0 ? 1 : -1;
    const stepZ = rdz >= 0 ? 1 : -1;

    const tDeltaX = Math.abs(rdx) > 1e-6 ? Math.abs(1 / rdx) : 1e6;
    const tDeltaY = Math.abs(rdy) > 1e-6 ? Math.abs(1 / rdy) : 1e6;
    const tDeltaZ = Math.abs(rdz) > 1e-6 ? Math.abs(1 / rdz) : 1e6;

    let tMaxX = Math.abs(rdx) > 1e-6 ? ((stepX > 0 ? bx + 1 - ox : ox - bx) * tDeltaX) : 1e6;
    let tMaxY = Math.abs(rdy) > 1e-6 ? ((stepY > 0 ? by + 1 - oy : oy - by) * tDeltaY) : 1e6;
    let tMaxZ = Math.abs(rdz) > 1e-6 ? ((stepZ > 0 ? bz + 1 - oz : oz - bz) * tDeltaZ) : 1e6;

    let nx = 0;
    let ny = 0;
    let nz = 0;
    let dist = 0;

    for (let i = 0; i < 48 && dist <= maxDist; i++) {
      if (i > 0 && this.isSolid(bx, by, bz)) {
        out.hit = true;
        out.bx = bx;
        out.by = by;
        out.bz = bz;
        out.nx = nx;
        out.ny = ny;
        out.nz = nz;
        out.dist = dist;
        return true;
      }

      if (tMaxX < tMaxY && tMaxX < tMaxZ) {
        dist = tMaxX;
        tMaxX += tDeltaX;
        bx += stepX;
        nx = -stepX;
        ny = 0;
        nz = 0;
      } else if (tMaxY < tMaxZ) {
        dist = tMaxY;
        tMaxY += tDeltaY;
        by += stepY;
        nx = 0;
        ny = -stepY;
        nz = 0;
      } else {
        dist = tMaxZ;
        tMaxZ += tDeltaZ;
        bz += stepZ;
        nx = 0;
        ny = 0;
        nz = -stepZ;
      }
    }

    return false;
  }

  hasLineOfSight(
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
    scratch: VoxelRayHit,
  ): boolean {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dz = z2 - z1;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 0.2) return true;
    const blocked = this.raycastVoxel(x1, y1, z1, dx, dy, dz, Math.max(0.1, dist - 0.2), scratch);
    return !blocked;
  }
}

export interface FighterState {
  id: 'player' | 'bot';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  hp: number;
  maxHp: number;
  blocks: number;
  alive: boolean;
  onGround: boolean;
  crouching: boolean;
  sprinting: boolean;
  sprintHitReady: boolean;
  justLanded: boolean;
  justJumped: boolean;
  kbTimer: number;
  attackCooldown: number;
  bridgeCooldown: number;
  hitFlashTimer: number;
  hitDirX: number;
  hitDirZ: number;
  respawnTimer: number;
  deaths: number;
  respawns: number;
  spawnX: number;
  spawnY: number;
  spawnZ: number;
  spawnYaw: number;
}

export interface FighterInput {
  right: number;
  forward: number;
  jump: boolean;
  sprint: boolean;
  crouch: boolean;
}

export function createFighter(
  id: 'player' | 'bot',
  spawn: { x: number; y: number; z: number; yaw: number },
): FighterState {
  return {
    id,
    x: spawn.x,
    y: spawn.y,
    z: spawn.z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: spawn.yaw,
    hp: PHYSICS.maxHp,
    maxHp: PHYSICS.maxHp,
    blocks: PHYSICS.spawnBlocks,
    alive: true,
    onGround: true,
    crouching: false,
    sprinting: false,
    sprintHitReady: false,
    justLanded: false,
    justJumped: false,
    kbTimer: 0,
    attackCooldown: 0,
    bridgeCooldown: 0,
    hitFlashTimer: 0,
    hitDirX: 0,
    hitDirZ: id === 'bot' ? -1 : 1,
    respawnTimer: 0,
    deaths: 0,
    respawns: 0,
    spawnX: spawn.x,
    spawnY: spawn.y,
    spawnZ: spawn.z,
    spawnYaw: spawn.yaw,
  };
}

export function resetFighter(f: FighterState, countAsRespawn = false): void {
  f.x = f.spawnX;
  f.y = f.spawnY;
  f.z = f.spawnZ;
  f.vx = 0;
  f.vy = 0;
  f.vz = 0;
  f.yaw = f.spawnYaw;
  f.hp = f.maxHp;
  f.blocks = PHYSICS.spawnBlocks;
  f.alive = true;
  f.onGround = true;
  f.crouching = false;
  f.sprinting = false;
  f.sprintHitReady = false;
  f.justLanded = false;
  f.justJumped = false;
  f.kbTimer = 0;
  f.attackCooldown = 0;
  f.bridgeCooldown = 0;
  f.hitFlashTimer = 0;
  f.hitDirX = 0;
  f.hitDirZ = f.id === 'bot' ? -1 : 1;
  f.respawnTimer = 0;
  if (countAsRespawn) f.respawns += 1;
}

export function getFighterHeight(f: FighterState): number {
  return f.crouching ? PHYSICS.crouchHeight : PHYSICS.fighterHeight;
}

function collidesAny(world: ArenaWorld, x: number, y: number, z: number, height: number): boolean {
  const half = PHYSICS.fighterHalfW;
  const eps = 0.002;
  const minX = Math.floor(x - half + eps);
  const maxX = Math.floor(x + half - eps);
  const minY = Math.floor(y + eps);
  const maxY = Math.floor(y + height - eps);
  const minZ = Math.floor(z - half + eps);
  const maxZ = Math.floor(z + half - eps);
  for (let bx = minX; bx <= maxX; bx++) {
    for (let by = minY; by <= maxY; by++) {
      for (let bz = minZ; bz <= maxZ; bz++) {
        if (world.isSolid(bx, by, bz)) return true;
      }
    }
  }
  return false;
}

export function fighterIntersectsVoxel(f: FighterState, bx: number, by: number, bz: number): boolean {
  const half = PHYSICS.fighterHalfW;
  const h = getFighterHeight(f);
  return (
    f.x + half > bx &&
    f.x - half < bx + 1 &&
    f.y + h > by &&
    f.y < by + 1 &&
    f.z + half > bz &&
    f.z - half < bz + 1
  );
}

export function killFighter(f: FighterState): void {
  if (!f.alive) return;
  f.alive = false;
  f.hp = 0;
  f.vx = 0;
  f.vy = 0;
  f.vz = 0;
  f.hitFlashTimer = 0;
  f.respawnTimer = PHYSICS.respawnDelay;
  f.deaths += 1;
}

/**
 * Shared physics step for BOTH player and bot using identical locked PHYSICS.
 */
export function stepFighter(
  world: ArenaWorld,
  f: FighterState,
  input: FighterInput,
  dt: number,
): { died: boolean; respawned: boolean } {
  f.justLanded = false;
  f.justJumped = false;

  if (!f.alive) {
    f.hitFlashTimer = 0;
    f.respawnTimer -= dt;
    if (f.respawnTimer <= 0) {
      resetFighter(f, true);
      return { died: false, respawned: true };
    }
    return { died: false, respawned: false };
  }

  if (f.attackCooldown > 0) f.attackCooldown = Math.max(0, f.attackCooldown - dt);
  if (f.bridgeCooldown > 0) f.bridgeCooldown = Math.max(0, f.bridgeCooldown - dt);
  if (f.hitFlashTimer > 0) f.hitFlashTimer = Math.max(0, f.hitFlashTimer - dt);
  if (f.kbTimer > 0) f.kbTimer = Math.max(0, f.kbTimer - dt);

  f.crouching = input.crouch;
  const len = Math.hypot(input.right, input.forward);
  const moving = len > 0.0001;
  const wantsSprint = Boolean(moving && !f.crouching && input.sprint && input.forward > 0.15);
  if (wantsSprint && !f.sprinting) {
    f.sprintHitReady = true;
  }
  f.sprinting = wantsSprint;
  if (!wantsSprint && f.kbTimer <= 0) {
    f.sprintHitReady = false;
  }

  const speed = f.crouching
    ? PHYSICS.crouchSpeed
    : f.sprinting
      ? PHYSICS.sprintSpeed
      : PHYSICS.walkSpeed;

  let targetVx = 0;
  let targetVz = 0;
  if (moving) {
    const scale = len > 1 ? 1 / len : 1;
    const nr = input.right * scale;
    const nf = input.forward * scale;
    const sinY = Math.sin(f.yaw);
    const cosY = Math.cos(f.yaw);
    targetVx = (-sinY * nf + cosY * nr) * speed;
    targetVz = (-cosY * nf - sinY * nr) * speed;
  }

  if (f.kbTimer > 0) {
    const blend = Math.min(1, dt * 4.5);
    f.vx += (targetVx * 0.4 - f.vx) * blend;
    f.vz += (targetVz * 0.4 - f.vz) * blend;
  } else if (f.onGround) {
    f.vx = targetVx;
    f.vz = targetVz;
  } else if (moving) {
    const blend = Math.min(1, PHYSICS.airControl * Math.max(0.25, dt * 16));
    f.vx += (targetVx - f.vx) * blend;
    f.vz += (targetVz - f.vz) * blend;
  } else {
    const drag = Math.min(1, dt * 1.8);
    f.vx *= 1 - drag;
    f.vz *= 1 - drag;
    if (Math.hypot(f.vx, f.vz) < 0.05) {
      f.vx = 0;
      f.vz = 0;
    }
  }

  if (input.jump && f.onGround) {
    f.vy = PHYSICS.jumpVel;
    f.onGround = false;
    f.justJumped = true;
  }

  const height = getFighterHeight(f);

  // Move X with crouch edge-lock + 1-block auto step-up
  const dx = f.vx * dt;
  if (dx !== 0) {
    const nextX = f.x + dx;
    if (f.crouching && f.onGround && f.kbTimer <= 0 && !world.hasSupportAt(nextX, f.y, f.z)) {
      f.vx = 0;
    } else if (collidesAny(world, nextX, f.y, f.z, height)) {
      const stepY = Math.floor(f.y + 0.01) + 1;
      if (
        f.onGround &&
        stepY - f.y <= PHYSICS.stepHeight &&
        !collidesAny(world, nextX, stepY, f.z, height) &&
        !collidesAny(world, f.x, stepY, f.z, height)
      ) {
        f.x = nextX;
        f.y = stepY;
      } else {
        f.vx = 0;
      }
    } else {
      f.x = nextX;
    }
  }

  // Move Z with crouch edge-lock + 1-block auto step-up
  const dz = f.vz * dt;
  if (dz !== 0) {
    const nextZ = f.z + dz;
    if (f.crouching && f.onGround && f.kbTimer <= 0 && !world.hasSupportAt(f.x, f.y, nextZ)) {
      f.vz = 0;
    } else if (collidesAny(world, f.x, f.y, nextZ, height)) {
      const stepY = Math.floor(f.y + 0.01) + 1;
      if (
        f.onGround &&
        stepY - f.y <= PHYSICS.stepHeight &&
        !collidesAny(world, f.x, stepY, nextZ, height) &&
        !collidesAny(world, f.x, stepY, f.z, height)
      ) {
        f.z = nextZ;
        f.y = stepY;
      } else {
        f.vz = 0;
      }
    } else {
      f.z = nextZ;
    }
  }

  // Move Y under gravity
  f.vy -= PHYSICS.gravity * dt;
  const dy = f.vy * dt;
  const nextY = f.y + dy;
  if (dy <= 0) {
    if (collidesAny(world, f.x, nextY, f.z, height)) {
      f.y = Math.floor(nextY) + 1;
      if (collidesAny(world, f.x, f.y, f.z, height)) {
        f.y = Math.floor(f.y) + 1;
      }
      if (!f.onGround) f.justLanded = true;
      f.vy = 0;
      f.onGround = true;
    } else {
      f.y = nextY;
      const supported = world.hasSupportAt(f.x, f.y, f.z);
      if (supported && Math.abs(f.y - Math.round(f.y)) < 0.04 && f.y >= -0.05) {
        if (!f.onGround) f.justLanded = true;
        f.y = Math.round(f.y);
        f.vy = 0;
        f.onGround = true;
      } else {
        f.onGround = false;
      }
    }
  } else {
    if (collidesAny(world, f.x, nextY, f.z, height)) {
      f.vy = 0;
    } else {
      f.y = nextY;
      f.onGround = false;
    }
  }

  if (f.y < PHYSICS.voidY) {
    killFighter(f);
    return { died: true, respawned: false };
  }

  return { died: false, respawned: false };
}

export function resolveFighterCollision(a: FighterState, b: FighterState): void {
  if (!a.alive || !b.alive) return;
  if (Math.abs(a.y - b.y) > 1.75) return;
  const minDist = PHYSICS.fighterHalfW * 2;
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  const absX = Math.abs(dx);
  const absZ = Math.abs(dz);
  if (absX < minDist && absZ < minDist) {
    const ox = minDist - absX;
    const oz = minDist - absZ;
    if (ox < oz) {
      const push = ox * 0.5;
      a.x += dx >= 0 ? push : -push;
      b.x -= dx >= 0 ? push : -push;
    } else {
      const push = oz * 0.5;
      a.z += dz >= 0 ? push : -push;
      b.z -= dz >= 0 ? push : -push;
    }
  }
}

export function rayIntersectsFighterAABB(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  f: FighterState,
  maxDist: number,
): number {
  if (!f.alive) return -1;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-6) return -1;
  const rx = dx / len;
  const ry = dy / len;
  const rz = dz / len;

  const minX = f.x - PHYSICS.fighterHalfW;
  const maxX = f.x + PHYSICS.fighterHalfW;
  const minY = f.y;
  const maxY = f.y + getFighterHeight(f);
  const minZ = f.z - PHYSICS.fighterHalfW;
  const maxZ = f.z + PHYSICS.fighterHalfW;

  let tMin = 0;
  let tMax = maxDist;

  if (Math.abs(rx) < 1e-8) {
    if (ox < minX || ox > maxX) return -1;
  } else {
    const inv = 1 / rx;
    let t1 = (minX - ox) * inv;
    let t2 = (maxX - ox) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return -1;
  }

  if (Math.abs(ry) < 1e-8) {
    if (oy < minY || oy > maxY) return -1;
  } else {
    const inv = 1 / ry;
    let t1 = (minY - oy) * inv;
    let t2 = (maxY - oy) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return -1;
  }

  if (Math.abs(rz) < 1e-8) {
    if (oz < minZ || oz > maxZ) return -1;
  } else {
    const inv = 1 / rz;
    let t1 = (minZ - oz) * inv;
    let t2 = (maxZ - oz) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return -1;
  }

  return tMin >= 0 && tMin <= maxDist ? tMin : -1;
}

export interface MeleeResult {
  hit: boolean;
  killed: boolean;
  sprintCrit: boolean;
  aimAssisted: boolean;
}

export function tryMeleeRayAttack(
  world: ArenaWorld,
  attacker: FighterState,
  victim: FighterState,
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  allowAimAssist: boolean,
  scratchHit: VoxelRayHit,
): MeleeResult {
  if (!attacker.alive || !victim.alive || attacker.attackCooldown > 0) {
    return { hit: false, killed: false, sprintCrit: false, aimAssisted: false };
  }

  attacker.attackCooldown = PHYSICS.meleeCooldown;

  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-6) {
    return { hit: false, killed: false, sprintCrit: false, aimAssisted: false };
  }
  const rx = dx / len;
  const ry = dy / len;
  const rz = dz / len;

  const entityDist = rayIntersectsFighterAABB(ox, oy, oz, rx, ry, rz, victim, PHYSICS.meleeReach);
  const blkHit = world.raycastVoxel(ox, oy, oz, rx, ry, rz, PHYSICS.meleeReach, scratchHit);
  const blkDist = blkHit ? scratchHit.dist : Infinity;

  let hitOk = entityDist >= 0 && entityDist <= blkDist;
  let aimAssisted = false;

  if (!hitOk && allowAimAssist) {
    const h = getFighterHeight(victim);
    const cx = victim.x - ox;
    const cy = victim.y + h * 0.5 - oy;
    const cz = victim.z - oz;
    const proj = Math.max(0, Math.min(PHYSICS.meleeReach, cx * rx + cy * ry + cz * rz));
    const px = ox + rx * proj;
    const py = oy + ry * proj;
    const pz = oz + rz * proj;

    const candX = Math.max(victim.x - PHYSICS.fighterHalfW, Math.min(victim.x + PHYSICS.fighterHalfW, px));
    const candY = Math.max(victim.y, Math.min(victim.y + h, py));
    const candZ = Math.max(victim.z - PHYSICS.fighterHalfW, Math.min(victim.z + PHYSICS.fighterHalfW, pz));

    const vx = candX - ox;
    const vy = candY - oy;
    const vz = candZ - oz;
    const vLen = Math.hypot(vx, vy, vz);
    if (vLen > 0.001 && vLen <= PHYSICS.meleeReach) {
      const sx = vx / vLen;
      const sy = vy / vLen;
      const sz = vz / vLen;
      const cosAngle = sx * rx + sy * ry + sz * rz;
      if (cosAngle >= Math.cos(PHYSICS.aimAssistMaxRad)) {
        const snapEntDist = rayIntersectsFighterAABB(ox, oy, oz, sx, sy, sz, victim, PHYSICS.meleeReach);
        const snapBlkHit = world.raycastVoxel(ox, oy, oz, sx, sy, sz, PHYSICS.meleeReach, scratchHit);
        const snapBlkDist = snapBlkHit ? scratchHit.dist : Infinity;
        if (snapEntDist >= 0 && snapEntDist <= snapBlkDist) {
          hitOk = true;
          aimAssisted = true;
        }
      }
    }
  }

  if (!hitOk) {
    return { hit: false, killed: false, sprintCrit: false, aimAssisted: false };
  }

  const hdx = victim.x - attacker.x;
  const hdz = victim.z - attacker.z;
  const hDist = Math.hypot(hdx, hdz);
  const dirX = hDist > 0.001 ? hdx / hDist : -Math.sin(attacker.yaw);
  const dirZ = hDist > 0.001 ? hdz / hDist : -Math.cos(attacker.yaw);

  const sprintCrit = attacker.sprinting && attacker.sprintHitReady;
  if (sprintCrit) attacker.sprintHitReady = false;
  const kbMult = sprintCrit ? PHYSICS.sprintKbMult : 1.0;

  victim.vx = dirX * PHYSICS.kbHorizontal * kbMult;
  victim.vz = dirZ * PHYSICS.kbHorizontal * kbMult;
  victim.vy = Math.max(victim.vy, PHYSICS.kbVertical);
  victim.onGround = false;
  victim.kbTimer = PHYSICS.kbControlLock;
  victim.hitDirX = dirX;
  victim.hitDirZ = dirZ;
  victim.hitFlashTimer = PHYSICS.hitFlashDuration;
  victim.hp = Math.max(0, victim.hp - PHYSICS.meleeDamage);

  if (victim.hp <= 0) {
    killFighter(victim);
    return { hit: true, killed: true, sprintCrit, aimAssisted };
  }

  return { hit: true, killed: false, sprintCrit, aimAssisted };
}

export interface PlacementTarget {
  valid: boolean;
  px: number;
  py: number;
  pz: number;
  rayEndX: number;
  rayEndY: number;
  rayEndZ: number;
  dirX: number;
  dirY: number;
  dirZ: number;
  hitBlock: boolean;
  snappedBridge: boolean;
}

export function createPlacementTarget(): PlacementTarget {
  return {
    valid: false,
    px: 0,
    py: 0,
    pz: 0,
    rayEndX: 0,
    rayEndY: 0,
    rayEndZ: 0,
    dirX: 0,
    dirY: 0,
    dirZ: -1,
    hitBlock: false,
    snappedBridge: false,
  };
}

function trySnapBridgeSupportRay(
  world: ArenaWorld,
  actor: FighterState,
  ox: number,
  oy: number,
  oz: number,
  moveForward: number,
  out: PlacementTarget,
): boolean {
  if (!actor.alive || !actor.onGround) return false;
  if (!actor.crouching && moveForward >= -0.15) return false;

  const floorY = Math.floor(actor.y + 0.01) - 1;
  const backX = Math.sin(actor.yaw);
  const backZ = Math.cos(actor.yaw);

  const ux = Math.floor(actor.x);
  const uz = Math.floor(actor.z);

  const stepPrimaryX = Math.abs(backX) >= Math.abs(backZ) ? (backX >= 0 ? 1 : -1) : 0;
  const stepPrimaryZ = Math.abs(backX) >= Math.abs(backZ) ? 0 : (backZ >= 0 ? 1 : -1);
  const stepSecX = stepPrimaryX === 0 ? (backX >= 0 ? 1 : -1) : 0;
  const stepSecZ = stepPrimaryZ === 0 ? (backZ >= 0 ? 1 : -1) : 0;

  let sx = 0;
  let sz = 0;
  let nx = 0;
  let nz = 0;
  let found = false;

  const tryPair = (candSx: number, candSz: number, candNx: number, candNz: number): boolean => {
    if (!world.isSolid(candSx, floorY, candSz)) return false;
    if (world.isSolid(candSx + candNx, floorY, candSz + candNz)) return false;
    const faceX = candSx + 0.5 + candNx * 0.5;
    const faceZ = candSz + 0.5 + candNz * 0.5;
    // Eye must be on the open air side of the support face so the DDA ray enters through that face
    const sideDot = (ox - faceX) * candNx + (oz - faceZ) * candNz;
    if (sideDot <= 0.005) return false;
    sx = candSx;
    sz = candSz;
    nx = candNx;
    nz = candNz;
    return true;
  };

  if (!world.isSolid(ux, floorY, uz)) {
    // Actor center is already over the air cell; check behind-adjacent support block
    found =
      tryPair(ux - stepPrimaryX, uz - stepPrimaryZ, stepPrimaryX, stepPrimaryZ) ||
      tryPair(ux - stepSecX, uz - stepSecZ, stepSecX, stepSecZ) ||
      tryPair(ux + stepPrimaryX, uz + stepPrimaryZ, -stepPrimaryX, -stepPrimaryZ) ||
      tryPair(ux + stepSecX, uz + stepSecZ, -stepSecX, -stepSecZ);
  } else {
    // Actor center is still over solid block; check if adjacent backward cell is air
    found =
      tryPair(ux, uz, stepPrimaryX, stepPrimaryZ) ||
      tryPair(ux, uz, stepSecX, stepSecZ);
  }

  if (!found) return false;

  const aimX = Math.max(sx + 0.15, Math.min(sx + 0.85, ox)) * (1 - Math.abs(nx)) + (sx + 0.5 + nx * 0.45) * Math.abs(nx);
  const aimY = floorY + 0.35;
  const aimZ = Math.max(sz + 0.15, Math.min(sz + 0.85, oz)) * (1 - Math.abs(nz)) + (sz + 0.5 + nz * 0.45) * Math.abs(nz);

  const rx = aimX - ox;
  const ry = aimY - oy;
  const rz = aimZ - oz;
  const len = Math.hypot(rx, ry, rz);
  if (len < 1e-6 || len > PHYSICS.placeReach) return false;

  out.dirX = rx / len;
  out.dirY = ry / len;
  out.dirZ = rz / len;
  return true;
}

export function resolvePlacementTarget(
  world: ArenaWorld,
  actor: FighterState,
  other: FighterState,
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  moveForward: number,
  scratchHit: VoxelRayHit,
  out: PlacementTarget,
): PlacementTarget {
  out.valid = false;
  out.hitBlock = false;
  out.snappedBridge = false;

  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-6) {
    out.dirX = 0;
    out.dirY = 0;
    out.dirZ = -1;
    out.rayEndX = ox;
    out.rayEndY = oy;
    out.rayEndZ = oz;
    return out;
  }

  out.dirX = dx / len;
  out.dirY = dy / len;
  out.dirZ = dz / len;

  if (trySnapBridgeSupportRay(world, actor, ox, oy, oz, moveForward, out)) {
    out.snappedBridge = true;
  }

  const hit = world.raycastVoxel(ox, oy, oz, out.dirX, out.dirY, out.dirZ, PHYSICS.placeReach, scratchHit);
  if (!hit) {
    out.rayEndX = ox + out.dirX * PHYSICS.placeReach;
    out.rayEndY = oy + out.dirY * PHYSICS.placeReach;
    out.rayEndZ = oz + out.dirZ * PHYSICS.placeReach;
    return out;
  }

  out.hitBlock = true;
  out.rayEndX = ox + out.dirX * scratchHit.dist;
  out.rayEndY = oy + out.dirY * scratchHit.dist;
  out.rayEndZ = oz + out.dirZ * scratchHit.dist;

  const px = scratchHit.bx + scratchHit.nx;
  const py = scratchHit.by + scratchHit.ny;
  const pz = scratchHit.bz + scratchHit.nz;
  out.px = px;
  out.py = py;
  out.pz = pz;

  if (!actor.alive || actor.blocks <= 0) return out;
  if (!world.isInBounds(px, py, pz)) return out;
  if (world.isSolid(px, py, pz)) return out;
  if (fighterIntersectsVoxel(actor, px, py, pz)) return out;
  if (other.alive && fighterIntersectsVoxel(other, px, py, pz)) return out;

  out.valid = true;
  return out;
}

export function tryRaycastPlaceBlock(
  world: ArenaWorld,
  actor: FighterState,
  other: FighterState,
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  scratchHit: VoxelRayHit,
  moveForward = 0,
  scratchTarget?: PlacementTarget,
): VoxelCoord | null {
  const target = scratchTarget ?? createPlacementTarget();
  resolvePlacementTarget(world, actor, other, ox, oy, oz, dx, dy, dz, moveForward, scratchHit, target);
  if (!target.valid) return null;
  if (!world.placeBlock(target.px, target.py, target.pz)) return null;
  actor.blocks -= 1;
  return { x: target.px, y: target.py, z: target.pz };
}

export function tryRaycastBreakBlock(
  world: ArenaWorld,
  actor: FighterState,
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  scratchHit: VoxelRayHit,
): VoxelCoord | null {
  if (!actor.alive) return null;
  if (!world.raycastVoxel(ox, oy, oz, dx, dy, dz, PHYSICS.placeReach, scratchHit)) return null;
  if (!world.isPlaced(scratchHit.bx, scratchHit.by, scratchHit.bz)) return null;
  if (!world.removeBlock(scratchHit.bx, scratchHit.by, scratchHit.bz)) return null;
  actor.blocks += 1;
  return { x: scratchHit.bx, y: scratchHit.by, z: scratchHit.bz };
}

export interface BotRuntime {
  state: BotAIState;
  aiAccum: number;
  reactionTimer: number;
  aimErrorYaw: number;
  comboCount: number;
  comboTarget: number;
  strafeHoldTimer: number;
  strafeDir: number;
  strafeFlipTimer: number;
  disengageTimer: number;
  disengageCooldown: number;
  hadLos: boolean;
  engageRolled: boolean;
  engageSprintAllowed: boolean;
  clutchDecided: boolean;
  clutchAllowed: boolean;
  wasBridging: boolean;
  bridgeTelegraphTimer: number;
  desiredForward: number;
  desiredRight: number;
  desiredSprint: boolean;
  desiredCrouch: boolean;
  wantsJump: boolean;
  jumpIsGapCross: boolean;
  targetYaw: number;
  clutchCount: number;
  rngState: number;
  rayScratch: VoxelRayHit;
  gapOut: { hasVoidAhead: boolean; gapWidth: number; hasLanding: boolean };
}

export function createBotRuntime(seed = 1337): BotRuntime {
  return {
    state: 'ENGAGE',
    aiAccum: 0,
    reactionTimer: BOT.reactionDelay,
    aimErrorYaw: 0,
    comboCount: 0,
    comboTarget: BOT.comboMinHits,
    strafeHoldTimer: 0,
    strafeDir: 1,
    strafeFlipTimer: 1.2,
    disengageTimer: 0,
    disengageCooldown: 0,
    hadLos: false,
    engageRolled: false,
    engageSprintAllowed: false,
    clutchDecided: false,
    clutchAllowed: false,
    wasBridging: false,
    bridgeTelegraphTimer: 0,
    desiredForward: 0,
    desiredRight: 0,
    desiredSprint: false,
    desiredCrouch: false,
    wantsJump: false,
    jumpIsGapCross: false,
    targetYaw: BOT_SPAWN.yaw,
    clutchCount: 0,
    rngState: seed >>> 0,
    rayScratch: createRayHit(),
    gapOut: { hasVoidAhead: false, gapWidth: 0, hasLanding: false },
  };
}

function nextRand(rt: BotRuntime): number {
  rt.rngState = (rt.rngState * 1664525 + 1013904223) >>> 0;
  return rt.rngState / 4294967296;
}

function wrapAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

function probeSupport(world: ArenaWorld, x: number, y: number, z: number, dirX: number, dirZ: number, dist: number = BOT.edgeProbeDist): boolean {
  const checkY = y > 0 ? 0 : y;
  return world.hasSupportAt(x + dirX * dist, checkY, z + dirZ * dist, 0.22);
}

function measureGap(
  world: ArenaWorld,
  x: number,
  y: number,
  z: number,
  dirX: number,
  dirZ: number,
  out: { hasVoidAhead: boolean; gapWidth: number; hasLanding: boolean },
): void {
  out.hasVoidAhead = false;
  out.gapWidth = 0;
  out.hasLanding = false;
  const checkY = y > 0 ? 0 : y;

  let gapStart = -1;
  for (let d = 0.65; d <= 6.2; d += 0.35) {
    const solid = world.hasSupportAt(x + dirX * d, checkY, z + dirZ * d, 0.22);
    if (!solid && gapStart < 0) {
      gapStart = d;
      out.hasVoidAhead = true;
    } else if (solid && gapStart >= 0) {
      out.gapWidth = d - gapStart;
      out.hasLanding = true;
      return;
    }
  }
  if (gapStart >= 0) {
    out.gapWidth = 6.2 - gapStart;
  }
}

function tryBotClutchPlace(world: ArenaWorld, bot: FighterState, player: FighterState): boolean {
  if (bot.blocks <= 0 || bot.bridgeCooldown > 0) return false;
  const bx = Math.floor(bot.x);
  const bz = Math.floor(bot.z);
  const baseBy = Math.max(-2, Math.min(2, Math.floor(bot.y - 0.15)));

  // Try directly below feet first, then up to 1 block around & 1 block higher/lower attached to solid ground
  for (let dy = 0; dy >= -1; dy--) {
    const ty = baseBy + dy;
    if (world.hasAdjacentSolid(bx, ty, bz) && !fighterIntersectsVoxel(bot, bx, ty, bz) && (!player.alive || !fighterIntersectsVoxel(player, bx, ty, bz))) {
      if (world.placeBlock(bx, ty, bz)) {
        bot.blocks -= 1;
        bot.bridgeCooldown = PHYSICS.bridgeCooldown;
        return true;
      }
    }
  }

  for (let ox = -1; ox <= 1; ox++) {
    for (let oz = -1; oz <= 1; oz++) {
      if (ox === 0 && oz === 0) continue;
      const tx = bx + ox;
      const tz = bz + oz;
      if (world.hasAdjacentSolid(tx, baseBy, tz) && !fighterIntersectsVoxel(bot, tx, baseBy, tz) && (!player.alive || !fighterIntersectsVoxel(player, tx, baseBy, tz))) {
        if (world.placeBlock(tx, baseBy, tz)) {
          bot.blocks -= 1;
          bot.bridgeCooldown = PHYSICS.bridgeCooldown;
          return true;
        }
      }
    }
  }

  return false;
}

function tryBotBridgeForward(
  world: ArenaWorld,
  bot: FighterState,
  player: FighterState,
  dirX: number,
  dirZ: number,
): boolean {
  if (bot.blocks <= 0 || bot.bridgeCooldown > 0) return false;
  const floorY = Math.floor(bot.y) - 1;
  // Find first unsupported cell along dirX, dirZ within reach that attaches to solid edge
  for (let d = 0.75; d <= 2.4; d += 0.4) {
    const tx = Math.floor(bot.x + dirX * d);
    const tz = Math.floor(bot.z + dirZ * d);
    if (!world.isSolid(tx, floorY, tz) && world.hasAdjacentSolid(tx, floorY, tz)) {
      if (!fighterIntersectsVoxel(bot, tx, floorY, tz) && (!player.alive || !fighterIntersectsVoxel(player, tx, floorY, tz))) {
        if (world.placeBlock(tx, floorY, tz)) {
          bot.blocks -= 1;
          bot.bridgeCooldown = PHYSICS.bridgeCooldown;
          return true;
        }
      }
    }
  }
  return false;
}

export interface BotStepResult {
  input: FighterInput;
  swung: boolean;
  hitPlayer: boolean;
  killedPlayer: boolean;
  placedBlock: boolean;
}

const IDLE_INPUT: FighterInput = {
  right: 0,
  forward: 0,
  jump: false,
  sprint: false,
  crouch: false,
};

/**
 * Competitive Bot AI:
 * - 10Hz AI decisions, per-step movement & exact-cooldown attacks, zero per-tick allocations.
 */
export function stepBotAI(
  world: ArenaWorld,
  bot: FighterState,
  player: FighterState,
  rt: BotRuntime,
  dt: number,
): BotStepResult {
  let placedBlock = false;
  let swung = false;
  let hitPlayer = false;
  let killedPlayer = false;

  if (!bot.alive) {
    rt.state = 'RESPAWN';
    rt.reactionTimer = BOT.reactionDelay;
    rt.hadLos = false;
    rt.comboCount = 0;
    rt.disengageTimer = 0;
    rt.strafeHoldTimer = 0;
    rt.engageRolled = false;
    rt.clutchDecided = false;
    rt.clutchAllowed = false;
    rt.wasBridging = false;
    rt.bridgeTelegraphTimer = 0;
    return { input: IDLE_INPUT, swung: false, hitPlayer: false, killedPlayer: false, placedBlock: false };
  }

  if (rt.disengageCooldown > 0) rt.disengageCooldown = Math.max(0, rt.disengageCooldown - dt);
  if (rt.strafeHoldTimer > 0) rt.strafeHoldTimer = Math.max(0, rt.strafeHoldTimer - dt);
  if (rt.disengageTimer > 0) rt.disengageTimer = Math.max(0, rt.disengageTimer - dt);
  if (rt.bridgeTelegraphTimer > 0) rt.bridgeTelegraphTimer = Math.max(0, rt.bridgeTelegraphTimer - dt);

  if (!player.alive) {
    rt.state = 'ENGAGE';
    rt.hadLos = false;
    rt.engageRolled = false;
    rt.wasBridging = false;
    rt.bridgeTelegraphTimer = 0;
    return { input: IDLE_INPUT, swung: false, hitPlayer: false, killedPlayer: false, placedBlock: false };
  }

  const dx = player.x - bot.x;
  const dz = player.z - bot.z;
  const dist = Math.hypot(dx, dz);
  const toPlayerX = dist > 0.001 ? dx / dist : 0;
  const toPlayerZ = dist > 0.001 ? dz / dist : 1;
  const yawToPlayer = Math.atan2(-dx, -dz);

  // Clutch reflex (60% per knock-off event) when falling over void
  const overVoid = !world.hasSupportAt(bot.x, Math.min(0, bot.y), bot.z, 0.2);
  if (bot.onGround || !overVoid) {
    rt.clutchDecided = false;
    rt.clutchAllowed = false;
  }
  if (
    !bot.onGround &&
    overVoid &&
    bot.blocks > 0 &&
    !rt.jumpIsGapCross &&
    bot.y <= 0.15 &&
    bot.y >= -3.5 &&
    bot.vy < 0
  ) {
    if (!rt.clutchDecided) {
      rt.clutchDecided = true;
      rt.clutchAllowed = nextRand(rt) < BOT.clutchAttemptChance;
    }
    if (rt.clutchAllowed) {
      rt.state = 'CLUTCH';
      if (tryBotClutchPlace(world, bot, player)) {
        placedBlock = true;
        rt.clutchCount += 1;
      }
      bot.yaw = yawToPlayer;
      return {
        input: {
          right: 0,
          forward: 0.75,
          jump: false,
          sprint: false,
          crouch: false,
        },
        swung: false,
        hitPlayer: false,
        killedPlayer: false,
        placedBlock,
      };
    }
  }

  // 10Hz AI Decision Loop
  rt.aiAccum -= dt;
  const hasLos = world.hasLineOfSight(
    bot.x,
    bot.y + 1.5,
    bot.z,
    player.x,
    player.y + 1.3,
    player.z,
    rt.rayScratch,
  );
  if (hasLos && !rt.hadLos) {
    rt.reactionTimer = BOT.reactionDelay;
  }
  rt.hadLos = hasLos;

  if (rt.reactionTimer > 0) {
    rt.reactionTimer = Math.max(0, rt.reactionTimer - dt);
  }

  if (rt.aiAccum <= 0) {
    rt.aiAccum += BOT.decisionInterval;

    // Aim error: ±4° normally, ±1° inside 2 blocks
    const maxErr = dist <= BOT.closeAimDist ? BOT.aimErrorCloseRad : BOT.aimErrorFarRad;
    rt.aimErrorYaw = (nextRand(rt) * 2 - 1) * maxErr;

    // Strafe direction flip every 0.6 - 1.2s
    rt.strafeFlipTimer -= BOT.decisionInterval;
    if (rt.strafeFlipTimer <= 0) {
      rt.strafeFlipTimer = BOT.strafeFlipMin + nextRand(rt) * (BOT.strafeFlipMax - BOT.strafeFlipMin);
      rt.strafeDir *= -1;
    }

    // Disengage trigger below 6 HP
    if (bot.hp < BOT.disengageHp && rt.disengageTimer <= 0 && rt.disengageCooldown <= 0) {
      rt.disengageTimer = BOT.disengageDuration;
      rt.disengageCooldown = BOT.disengageCooldown;
      rt.strafeHoldTimer = 0;
    }

    // Edge positioning check: does player have void close behind them?
    const voidBehindPlayer = !world.hasSupportAt(
      player.x + toPlayerX * 1.85,
      player.y,
      player.z + toPlayerZ * 1.85,
      0.22,
    );
    const rightX = Math.cos(yawToPlayer);
    const rightZ = -Math.sin(yawToPlayer);
    // Check if void lies to left or right of player so bot circles to inland side to put void behind player
    const voidLeftOfPlayer = !world.hasSupportAt(player.x - rightX * 1.8, player.y, player.z - rightZ * 1.8, 0.22);
    const voidRightOfPlayer = !world.hasSupportAt(player.x + rightX * 1.8, player.y, player.z + rightZ * 1.8, 0.22);

    rt.wantsJump = false;
    rt.jumpIsGapCross = false;
    rt.desiredCrouch = false;
    rt.desiredSprint = false;
    rt.desiredForward = 0;
    rt.desiredRight = 0;
    rt.targetYaw = yawToPlayer + rt.aimErrorYaw;

    if (rt.reactionTimer > 0) {
      // Hold briefly during 0.32s perception reaction delay
    } else if (rt.disengageTimer > 0) {
      rt.state = 'DISENGAGE';
      rt.engageRolled = false;
      rt.wasBridging = false;
      const awayX = -toPlayerX;
      const awayZ = -toPlayerZ;
      const safeAway = probeSupport(world, bot.x, bot.y, bot.z, awayX, awayZ);
      const safeStrafe = probeSupport(world, bot.x, bot.y, bot.z, rightX * rt.strafeDir, rightZ * rt.strafeDir);

      if (dist < BOT.disengageDist && safeAway) {
        rt.desiredForward = -0.95;
        rt.desiredRight = safeStrafe ? rt.strafeDir * 0.45 : 0;
      } else {
        // Circle at 4+ blocks keeping distance
        rt.desiredForward = dist < BOT.disengageDist ? -0.45 : 0.15;
        rt.desiredRight = safeStrafe ? rt.strafeDir * 0.9 : 0;
      }
    } else {
      // Evaluate gap ahead toward player
      measureGap(world, bot.x, bot.y, bot.z, toPlayerX, toPlayerZ, rt.gapOut);
      const gap = rt.gapOut;

      if (gap.hasVoidAhead && gap.gapWidth > 3.05 && gap.hasLanding && bot.blocks > 0 && dist > 3.2) {
        rt.state = 'BRIDGE';
        rt.engageRolled = false;
        if (!rt.wasBridging) {
          rt.wasBridging = true;
          rt.bridgeTelegraphTimer = BOT.bridgeTelegraphDelay;
        }
        rt.desiredForward = rt.bridgeTelegraphTimer > 0 ? 0 : 0.72;
        rt.desiredRight = 0;
        rt.desiredCrouch = false;
        rt.desiredSprint = false;
      } else if (gap.hasVoidAhead && gap.gapWidth <= 3.05 && gap.hasLanding && dist > 2.6) {
        rt.state = 'ENGAGE';
        rt.wasBridging = false;
        rt.desiredForward = 1.0;
        rt.desiredRight = 0;
        rt.desiredSprint = true;
        const nearLedge = !probeSupport(world, bot.x, bot.y, bot.z, toPlayerX, toPlayerZ, 1.1);
        rt.wantsJump = bot.onGround && nearLedge;
        rt.jumpIsGapCross = nearLedge;
      } else if (
        rt.strafeHoldTimer > 0 ||
        (dist >= BOT.strafeMinDist && dist <= BOT.strafeMaxDist && bot.attackCooldown > 0.06)
      ) {
        rt.state = 'STRAFE';
        rt.engageRolled = false;
        rt.wasBridging = false;
        // Put void behind player when near an edge
        if (voidLeftOfPlayer && !voidRightOfPlayer) {
          rt.strafeDir = 1;
        } else if (voidRightOfPlayer && !voidLeftOfPlayer) {
          rt.strafeDir = -1;
        }
        const strafeDirX = rightX * rt.strafeDir;
        const strafeDirZ = rightZ * rt.strafeDir;
        const strafeSafe = probeSupport(world, bot.x, bot.y, bot.z, strafeDirX, strafeDirZ);
        if (!strafeSafe) rt.strafeDir *= -1;

        rt.desiredRight = rt.strafeDir * 0.9;
        if (dist < BOT.strafeMinDist) {
          rt.desiredForward = -0.35;
        } else if (dist > BOT.strafeMaxDist) {
          rt.desiredForward = 0.55;
        } else {
          rt.desiredForward = voidBehindPlayer ? 0.35 : 0.05;
        }
        rt.desiredSprint = rt.desiredForward > 0.45;
        if (bot.onGround && dist <= PHYSICS.meleeReach + 0.4 && nextRand(rt) < BOT.jumpHitChance) {
          rt.wantsJump = true;
        }
      } else {
        rt.state = 'ENGAGE';
        rt.wasBridging = false;
        if (!rt.engageRolled) {
          rt.engageRolled = true;
          rt.engageSprintAllowed = nextRand(rt) < BOT.sprintOpenChance;
        }
        rt.desiredForward = 1.0;
        rt.desiredSprint = rt.engageSprintAllowed;

        // If player has void near one flank, offset approach to push them toward the void
        if (voidLeftOfPlayer && !voidRightOfPlayer) {
          rt.desiredRight = 0.45;
        } else if (voidRightOfPlayer && !voidLeftOfPlayer) {
          rt.desiredRight = -0.45;
        } else if (!hasLos) {
          rt.desiredRight = rt.strafeDir * 0.75;
        }

        if (bot.onGround && dist > 2.2 && dist <= 4.3 && nextRand(rt) < BOT.jumpHitChance * 0.75) {
          rt.wantsJump = true;
        }
      }
    }
  }

  // Smooth yaw tracking toward targetYaw (keep aim error intact)
  const yawDiff = wrapAngle(rt.targetYaw - bot.yaw);
  bot.yaw = wrapAngle(bot.yaw + yawDiff * Math.min(1, dt * 22));

  // Execute BRIDGE step block placement after 0.4s telegraph pause
  if (rt.state === 'BRIDGE' && rt.bridgeTelegraphTimer <= 0) {
    if (tryBotBridgeForward(world, bot, player, toPlayerX, toPlayerZ)) {
      placedBlock = true;
    }
  }

  // Edge probe safety filter every physics step: never walk blindly into void
  let finalFwd = rt.desiredForward;
  let finalRight = rt.desiredRight;
  let finalSprint = rt.desiredSprint;

  if (bot.onGround && !rt.jumpIsGapCross && (Math.abs(finalFwd) > 0.01 || Math.abs(finalRight) > 0.01)) {
    const sinY = Math.sin(bot.yaw);
    const cosY = Math.cos(bot.yaw);
    const mag = Math.hypot(finalRight, finalFwd) || 1;
    const nr = finalRight / mag;
    const nf = finalFwd / mag;
    const moveWorldX = -sinY * nf + cosY * nr;
    const moveWorldZ = -cosY * nf - sinY * nr;

    if (!probeSupport(world, bot.x, bot.y, bot.z, moveWorldX, moveWorldZ)) {
      // Check if pure lateral strafe is safe instead of walking into void
      const altX = cosY * (rt.strafeDir || 1);
      const altZ = -sinY * (rt.strafeDir || 1);
      if (probeSupport(world, bot.x, bot.y, bot.z, altX, altZ)) {
        finalFwd = 0;
        finalRight = (rt.strafeDir || 1) * 0.8;
        finalSprint = false;
      } else {
        finalFwd = 0;
        finalRight = 0;
        finalSprint = false;
      }
    }
  }

  // Exact cooldown melee attack check every step
  const playerFallingIntoVoid =
    player.y < -0.8 && !world.hasSupportAt(player.x, 0, player.z, 0.25);
  if (
    !playerFallingIntoVoid &&
    rt.reactionTimer <= 0 &&
    rt.disengageTimer <= 0 &&
    rt.state !== 'BRIDGE' &&
    hasLos &&
    dist <= PHYSICS.meleeReach &&
    bot.attackCooldown <= 0
  ) {
    // Align yaw briefly within aim error before swing
    const swingDot =
      dist > 0.001
        ? (dx / dist) * -Math.sin(bot.yaw) + (dz / dist) * -Math.cos(bot.yaw)
        : 1;
    if (swingDot >= PHYSICS.meleeMinDot) {
      swung = true;
      if (nextRand(rt) < BOT.whiffChance) {
        bot.attackCooldown = PHYSICS.meleeCooldown;
      } else {
        const eyeY = bot.y + (bot.crouching ? 1.12 : 1.56);
        const rdx = -Math.sin(bot.yaw);
        const rdz = -Math.cos(bot.yaw);
        const rdy = (player.y + getFighterHeight(player) * 0.5 - eyeY) / Math.max(0.4, dist);
        const res = tryMeleeRayAttack(world, bot, player, bot.x, eyeY, bot.z, rdx, rdy, rdz, false, rt.rayScratch);
        if (res.hit) {
          hitPlayer = true;
          killedPlayer = res.killed;
          rt.comboCount += 1;
          if (rt.comboCount >= rt.comboTarget) {
            rt.comboCount = 0;
            rt.comboTarget = nextRand(rt) < 0.5 ? BOT.comboMinHits : BOT.comboMaxHits;
            rt.strafeHoldTimer = BOT.comboStrafeDuration;
          }
        }
      }
    }
  }

  const jumpNow = rt.wantsJump;
  rt.wantsJump = false;

  return {
    input: {
      right: finalRight,
      forward: finalFwd,
      jump: jumpNow,
      sprint: finalSprint,
      crouch: rt.desiredCrouch,
    },
    swung,
    hitPlayer,
    killedPlayer,
    placedBlock,
  };
}
