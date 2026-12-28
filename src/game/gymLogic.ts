export const DEV_MODE = true;

export const PHYSICS = {
  fixedDt: 1 / 60,
  maxFrameDt: 0.05,
  gravity: 30,
  jumpVelocity: 8.7,
  coyoteTime: 0.1,
  jumpBuffer: 0.12,
  sprintThreshold: 0.85,
  sprintSpeed: 6.4,
  walkSpeed: 4.3,
  crouchSpeed: 1.9,
  groundAccelTime: 0.09,
  groundStopTime: 0.07,
  airControl: 0.6,
  stepHeight: 1.01,
  playerWidth: 0.6,
  playerHeight: 1.8,
  crouchHeightDrop: 0.45,
  bridgeInterval: 0.18,
  meleeRange: 3.0,
  meleeCooldown: 0.38,
  meleeDamage: 5,
  maxHp: 20,
  kbHorizontal: 7.5,
  kbVertical: 4.3,
  sprintKbMult: 1.35,
  hitStopDuration: 0.07,
  hitShakeIntensity: 0.22,
  voidY: -20,
  respawnDelay: 2.0,
  spawnBlocks: 64,
} as const;

export const BOT = {
  reactionDelay: 0.2,
  attackWindup: 0.2,
  attackCooldown: 0.45,
  strafeMinDist: 1.5,
  strafeMaxDist: 2.5,
  strafeJumpChance: 0.015,
  retreatHpThreshold: 6,
  retreatDuration: 2.0,
  edgeProbeDist: 0.65,
} as const;

export const PLAYER_SPAWN = { x: 0, y: 0, z: 8, yaw: 0 } as const;
export const BOT_SPAWN = { x: 0, y: 0, z: -7, yaw: Math.PI } as const;
export const PLATFORM_HALF_X = 8;
export const PLATFORM_A_Z_MIN = 2;
export const PLATFORM_A_Z_MAX = 15;
export const PLATFORM_B_Z_MIN = -15;
export const PLATFORM_B_Z_MAX = -2;

export type BotAIState = 'CHASE' | 'STRAFE' | 'ATTACK' | 'RETREAT' | 'BRIDGE' | 'RESPAWN';

export interface PlacedBlock {
  x: number;
  y: number;
  z: number;
}

export class GymWorld {
  private staticBlocks = new Set<string>();
  private placedBlocks = new Map<string, PlacedBlock>();
  public version = 0;

  constructor() {
    this.buildDefaultGym();
  }

  private key(x: number, y: number, z: number): string {
    return `${x},${y},${z}`;
  }

  buildDefaultGym(): void {
    this.staticBlocks.clear();
    this.placedBlocks.clear();

    // Platform A (Player side): x in [-8,7], z in [2,15], y = -1 (top surface y = 0)
    for (let x = -PLATFORM_HALF_X; x < PLATFORM_HALF_X; x++) {
      for (let z = PLATFORM_A_Z_MIN; z <= PLATFORM_A_Z_MAX; z++) {
        this.staticBlocks.add(this.key(x, -1, z));
      }
    }

    // Platform B (Bot side): x in [-8,7], z in [-15,-2], y = -1 (3-block gap: z = -1, 0, 1)
    for (let x = -PLATFORM_HALF_X; x < PLATFORM_HALF_X; x++) {
      for (let z = PLATFORM_B_Z_MIN; z <= PLATFORM_B_Z_MAX; z++) {
        this.staticBlocks.add(this.key(x, -1, z));
      }
    }

    // 1-block auto step-up test ledges on Platform A
    for (let x = -6; x <= -3; x++) {
      this.staticBlocks.add(this.key(x, 0, 5));
    }
    this.staticBlocks.add(this.key(4, 0, 6));
    this.staticBlocks.add(this.key(5, 0, 6));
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

  placeBlock(x: number, y: number, z: number): boolean {
    const bx = Math.floor(x);
    const by = Math.floor(y);
    const bz = Math.floor(z);
    if (by < -5 || by > 24 || Math.abs(bx) > 36 || Math.abs(bz) > 36) return false;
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

  getStaticList(): PlacedBlock[] {
    const out: PlacedBlock[] = [];
    for (const k of this.staticBlocks) {
      const [x, y, z] = k.split(',').map(Number);
      out.push({ x, y, z });
    }
    return out;
  }

  getPlacedList(): IterableIterator<PlacedBlock> {
    return this.placedBlocks.values();
  }

  getPlacedCount(): number {
    return this.placedBlocks.size;
  }

  hasSupportAt(x: number, y: number, z: number, halfW = PHYSICS.playerWidth * 0.5): boolean {
    const by = Math.floor(y - 0.05);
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
  coyoteTimer: number;
  jumpBufferTimer: number;
  attackCooldown: number;
  bridgeCooldown: number;
  hitStopTimer: number;
  hitFlashTimer: number;
  kbTimer: number;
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
  jumpHeld: boolean;
  jumpPressed?: boolean;
  placeHeld?: boolean;
}

export interface BotRuntime {
  state: BotAIState;
  reactionTimer: number;
  windupTimer: number;
  retreatTimer: number;
  retreatCooldown: number;
  strafeDir: number;
  strafeFlipTimer: number;
  rngState: number;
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
    coyoteTimer: PHYSICS.coyoteTime,
    jumpBufferTimer: 0,
    attackCooldown: 0,
    bridgeCooldown: 0,
    hitStopTimer: 0,
    hitFlashTimer: 0,
    kbTimer: 0,
    respawnTimer: 0,
    deaths: 0,
    respawns: 0,
    spawnX: spawn.x,
    spawnY: spawn.y,
    spawnZ: spawn.z,
    spawnYaw: spawn.yaw,
  };
}

export function createBotRuntime(): BotRuntime {
  return {
    state: 'CHASE',
    reactionTimer: BOT.reactionDelay,
    windupTimer: 0,
    retreatTimer: 0,
    retreatCooldown: 0,
    strafeDir: 1,
    strafeFlipTimer: 1.4,
    rngState: 1337,
  };
}

function nextRand(rt: BotRuntime): number {
  rt.rngState = (rt.rngState * 1664525 + 1013904223) >>> 0;
  return rt.rngState / 4294967296;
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
  f.coyoteTimer = PHYSICS.coyoteTime;
  f.jumpBufferTimer = 0;
  f.attackCooldown = 0;
  f.bridgeCooldown = 0;
  f.hitStopTimer = 0;
  f.hitFlashTimer = 0;
  f.kbTimer = 0;
  f.respawnTimer = 0;
  if (countAsRespawn) f.respawns += 1;
}

export function getFighterHeight(f: FighterState): number {
  return f.crouching ? PHYSICS.playerHeight - PHYSICS.crouchHeightDrop : PHYSICS.playerHeight;
}

function collidesAny(world: GymWorld, x: number, y: number, z: number, height: number): boolean {
  const half = PHYSICS.playerWidth * 0.5;
  const eps = 0.001;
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

export function fighterIntersectsBlock(f: FighterState, bx: number, by: number, bz: number): boolean {
  const half = PHYSICS.playerWidth * 0.5;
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

function approach(current: number, target: number, maxDelta: number): number {
  if (current < target) return Math.min(current + maxDelta, target);
  if (current > target) return Math.max(current - maxDelta, target);
  return target;
}

export function tryAssistedBridge(
  world: GymWorld,
  f: FighterState,
  inputForward: number,
  placeHeld: boolean,
): PlacedBlock | null {
  if (!f.alive || !placeHeld || f.blocks <= 0 || f.bridgeCooldown > 0) return null;
  if (inputForward >= -0.2) return null;

  const belowY = Math.floor(f.y - 0.08);
  const backX = Math.sin(f.yaw);
  const backZ = Math.cos(f.yaw);

  // Check directly beneath feet first, then 1 block behind in facing direction
  const fx = Math.floor(f.x);
  const fz = Math.floor(f.z);
  const tx = Math.floor(f.x + backX * 0.72);
  const tz = Math.floor(f.z + backZ * 0.72);

  let placeX = tx;
  let placeZ = tz;
  if (!world.isSolid(fx, belowY, fz)) {
    placeX = fx;
    placeZ = fz;
  } else if (world.isSolid(tx, belowY, tz)) {
    const tx2 = Math.floor(f.x + backX * 1.15);
    const tz2 = Math.floor(f.z + backZ * 1.15);
    if (world.isSolid(tx2, belowY, tz2)) return null;
    placeX = tx2;
    placeZ = tz2;
  }

  // Must attach to an adjacent solid block (below-behind face)
  const hasNeighbor =
    world.isSolid(placeX + 1, belowY, placeZ) ||
    world.isSolid(placeX - 1, belowY, placeZ) ||
    world.isSolid(placeX, belowY, placeZ + 1) ||
    world.isSolid(placeX, belowY, placeZ - 1) ||
    world.isSolid(placeX, belowY - 1, placeZ);
  if (!hasNeighbor) return null;

  if (!world.placeBlock(placeX, belowY, placeZ)) return null;
  f.blocks -= 1;
  f.bridgeCooldown = PHYSICS.bridgeInterval;
  return { x: placeX, y: belowY, z: placeZ };
}

export function killFighter(f: FighterState): void {
  if (!f.alive) return;
  f.alive = false;
  f.hp = 0;
  f.vx = 0;
  f.vy = 0;
  f.vz = 0;
  f.respawnTimer = PHYSICS.respawnDelay;
  f.deaths += 1;
}

export function stepFighter(
  world: GymWorld,
  f: FighterState,
  input: FighterInput,
  dt: number,
): { died: boolean; respawned: boolean } {
  if (!f.alive) {
    f.hitFlashTimer = 0;
    f.hitStopTimer = 0;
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

  if (input.jumpPressed || input.jumpHeld) {
    f.jumpBufferTimer = input.jumpPressed ? PHYSICS.jumpBuffer : Math.max(f.jumpBufferTimer, PHYSICS.jumpBuffer * 0.5);
  } else if (f.jumpBufferTimer > 0) {
    f.jumpBufferTimer = Math.max(0, f.jumpBufferTimer - dt);
  }

  // 70ms hit-stop freezes both fighters briefly on impact
  if (f.hitStopTimer > 0) {
    f.hitStopTimer = Math.max(0, f.hitStopTimer - dt);
    return { died: false, respawned: false };
  }

  // Assisted bridge when holding PLACE + moving backward
  if (input.placeHeld && input.forward < -0.2) {
    tryAssistedBridge(world, f, input.forward, true);
  }

  const rawMag = Math.hypot(input.right, input.forward);
  const clampedMag = Math.min(1, rawMag);
  const wantsSprint = !f.crouching && clampedMag > PHYSICS.sprintThreshold && input.forward > 0.5;
  if (wantsSprint && !f.sprinting) {
    f.sprintHitReady = true;
  }
  f.sprinting = wantsSprint;
  if (!wantsSprint && f.kbTimer <= 0) {
    f.sprintHitReady = false;
  }

  const maxSpeed = f.crouching ? PHYSICS.crouchSpeed : f.sprinting ? PHYSICS.sprintSpeed : PHYSICS.walkSpeed;
  let targetVx = 0;
  let targetVz = 0;
  if (rawMag > 0.001) {
    const nr = (input.right / rawMag) * clampedMag;
    const nf = (input.forward / rawMag) * clampedMag;
    const sinY = Math.sin(f.yaw);
    const cosY = Math.cos(f.yaw);
    targetVx = (-sinY * nf + cosY * nr) * maxSpeed;
    targetVz = (-cosY * nf - sinY * nr) * maxSpeed;
  }

  // Ground accel < 0.1s, stop < 0.08s; air control 0.6; preserve knockback impulse cleanly
  if (f.onGround && f.kbTimer <= 0) {
    const accelRate = (maxSpeed / PHYSICS.groundAccelTime) * dt;
    const stopRate = (PHYSICS.sprintSpeed / PHYSICS.groundStopTime) * dt;
    const rate = rawMag > 0.001 ? accelRate : stopRate;
    f.vx = approach(f.vx, targetVx, rate);
    f.vz = approach(f.vz, targetVz, rate);
    if (rawMag <= 0.001 && Math.hypot(f.vx, f.vz) < 0.05) {
      f.vx = 0;
      f.vz = 0;
    }
  } else {
    const airRate = (maxSpeed / PHYSICS.groundAccelTime) * PHYSICS.airControl * dt;
    if (f.kbTimer > 0) {
      const drag = 6.5 * dt;
      f.vx = approach(f.vx, targetVx * 0.4, drag);
      f.vz = approach(f.vz, targetVz * 0.4, drag);
    } else if (rawMag > 0.001) {
      f.vx = approach(f.vx, targetVx, airRate);
      f.vz = approach(f.vz, targetVz, airRate);
    } else {
      const airDrag = 8.0 * dt;
      f.vx = approach(f.vx, 0, airDrag);
      f.vz = approach(f.vz, 0, airDrag);
    }
  }

  // Coyote time & jump buffer
  if (f.onGround) {
    f.coyoteTimer = PHYSICS.coyoteTime;
  } else if (f.coyoteTimer > 0) {
    f.coyoteTimer = Math.max(0, f.coyoteTimer - dt);
  }

  if (f.jumpBufferTimer > 0 && f.coyoteTimer > 0) {
    f.vy = PHYSICS.jumpVelocity;
    f.onGround = false;
    f.coyoteTimer = 0;
    f.jumpBufferTimer = 0;
  }

  const height = getFighterHeight(f);

  // Move X with crouch edge-lock + 1-block auto step-up
  const dx = f.vx * dt;
  if (dx !== 0) {
    let nextX = f.x + dx;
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
    let nextZ = f.z + dz;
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

  // Move Y with gravity and zero tunneling
  f.vy -= PHYSICS.gravity * dt;
  const dy = f.vy * dt;
  const nextY = f.y + dy;
  if (dy <= 0) {
    if (collidesAny(world, f.x, nextY, f.z, height)) {
      f.y = Math.floor(nextY) + 1;
      if (collidesAny(world, f.x, f.y, f.z, height)) {
        f.y = Math.floor(f.y) + 1;
      }
      f.vy = 0;
      f.onGround = true;
    } else {
      f.y = nextY;
      f.onGround = world.hasSupportAt(f.x, f.y, f.z) && Math.abs(f.y - Math.round(f.y)) < 0.01;
      if (f.onGround) {
        f.y = Math.round(f.y);
        f.vy = 0;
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

export interface AttackOutcome {
  hit: boolean;
  killed: boolean;
  sprintCrit: boolean;
}

export function tryMeleeAttack(
  attacker: FighterState,
  victim: FighterState,
  cooldownOverride: number = PHYSICS.meleeCooldown,
): AttackOutcome {
  if (!attacker.alive || !victim.alive || attacker.attackCooldown > 0) {
    return { hit: false, killed: false, sprintCrit: false };
  }

  attacker.attackCooldown = cooldownOverride;

  const dx = victim.x - attacker.x;
  const dy = victim.y + getFighterHeight(victim) * 0.5 - (attacker.y + getFighterHeight(attacker) * 0.5);
  const dz = victim.z - attacker.z;
  const dist3d = Math.hypot(dx, dy, dz);
  const horiz = Math.hypot(dx, dz);

  if (dist3d > PHYSICS.meleeRange) {
    return { hit: false, killed: false, sprintCrit: false };
  }

  if (horiz > 0.01) {
    const fwdX = -Math.sin(attacker.yaw);
    const fwdZ = -Math.cos(attacker.yaw);
    const dot = (dx / horiz) * fwdX + (dz / horiz) * fwdZ;
    if (dot < 0.1) {
      return { hit: false, killed: false, sprintCrit: false };
    }
  }

  const sprintCrit = attacker.sprintHitReady && attacker.sprinting;
  attacker.sprintHitReady = false;
  const kbMult = sprintCrit ? PHYSICS.sprintKbMult : 1.0;

  const nx = horiz > 0.001 ? dx / horiz : -Math.sin(attacker.yaw);
  const nz = horiz > 0.001 ? dz / horiz : -Math.cos(attacker.yaw);

  victim.vx = nx * PHYSICS.kbHorizontal * kbMult;
  victim.vz = nz * PHYSICS.kbHorizontal * kbMult;
  victim.vy = PHYSICS.kbVertical;
  victim.onGround = false;
  victim.kbTimer = 0.28;
  victim.hitFlashTimer = 0.16;
  victim.hitStopTimer = PHYSICS.hitStopDuration;
  attacker.hitStopTimer = PHYSICS.hitStopDuration;

  victim.hp = Math.max(0, victim.hp - PHYSICS.meleeDamage);
  if (victim.hp <= 0) {
    killFighter(victim);
    return { hit: true, killed: true, sprintCrit };
  }

  return { hit: true, killed: false, sprintCrit };
}

function hasGapAhead(world: GymWorld, x: number, y: number, z: number, dirX: number, dirZ: number): boolean {
  const probeX = x + dirX * BOT.edgeProbeDist;
  const probeZ = z + dirZ * BOT.edgeProbeDist;
  return !world.hasSupportAt(probeX, y, probeZ, 0.25);
}

function hasSolidPlatformAhead(
  world: GymWorld,
  x: number,
  y: number,
  z: number,
  dirX: number,
  dirZ: number,
  maxDist: number,
): boolean {
  for (let d = 1.2; d <= maxDist; d += 0.6) {
    if (world.hasSupportAt(x + dirX * d, y, z + dirZ * d, 0.25)) return true;
  }
  return false;
}

export function stepBotAI(
  world: GymWorld,
  bot: FighterState,
  player: FighterState,
  rt: BotRuntime,
  dt: number,
): { input: FighterInput; hitPlayer: boolean } {
  const idle: FighterInput = { right: 0, forward: 0, jumpHeld: false, placeHeld: false };

  if (!bot.alive) {
    rt.state = 'RESPAWN';
    rt.windupTimer = 0;
    rt.retreatTimer = 0;
    return { input: idle, hitPlayer: false };
  }

  if (rt.retreatCooldown > 0) rt.retreatCooldown = Math.max(0, rt.retreatCooldown - dt);

  if (!player.alive) {
    bot.crouching = false;
    rt.state = 'CHASE';
    rt.windupTimer = 0;
    return { input: idle, hitPlayer: false };
  }

  if (rt.reactionTimer > 0) {
    rt.reactionTimer = Math.max(0, rt.reactionTimer - dt);
    return { input: idle, hitPlayer: false };
  }

  const dx = player.x - bot.x;
  const dz = player.z - bot.z;
  const dist = Math.hypot(dx, dz);
  const toPlayerX = dist > 0.001 ? dx / dist : 0;
  const toPlayerZ = dist > 0.001 ? dz / dist : 1;
  const yawToPlayer = Math.atan2(-dx, -dz);

  // Retreat trigger at HP < 6 for 2s, then re-engage
  if (bot.hp < BOT.retreatHpThreshold && rt.retreatTimer <= 0 && rt.retreatCooldown <= 0) {
    rt.retreatTimer = BOT.retreatDuration;
    rt.retreatCooldown = 6.0;
    rt.windupTimer = 0;
  }

  // ATTACK windup continuation (0.2s visible flash before executing hit)
  if (rt.windupTimer > 0) {
    rt.state = 'ATTACK';
    bot.crouching = false;
    bot.yaw = yawToPlayer;
    rt.windupTimer -= dt;
    if (rt.windupTimer <= 0) {
      const outcome = tryMeleeAttack(bot, player, BOT.attackCooldown);
      return { input: idle, hitPlayer: outcome.hit };
    }
    return { input: idle, hitPlayer: false };
  }

  // RETREAT state
  if (rt.retreatTimer > 0) {
    rt.state = 'RETREAT';
    rt.retreatTimer -= dt;
    bot.crouching = false;
    const awayX = -toPlayerX;
    const awayZ = -toPlayerZ;
    bot.yaw = Math.atan2(-awayX, -awayZ);
    // Edge probe: never retreat off a ledge into void
    if (bot.onGround && hasGapAhead(world, bot.x, bot.y, bot.z, awayX, awayZ)) {
      return { input: { right: rt.strafeDir * 0.6, forward: 0, jumpHeld: false }, hitPlayer: false };
    }
    return { input: { right: 0, forward: 0.95, jumpHeld: false }, hitPlayer: false };
  }

  // Enter ATTACK if within melee range & off cooldown
  if (dist <= PHYSICS.meleeRange && bot.attackCooldown <= 0) {
    rt.state = 'ATTACK';
    bot.crouching = false;
    bot.yaw = yawToPlayer;
    rt.windupTimer = BOT.attackWindup;
    return { input: idle, hitPlayer: false };
  }

  // Check if a void gap separates bot from player -> BRIDGE using assisted bridge rules
  const gapAhead = hasGapAhead(world, bot.x, bot.y, bot.z, toPlayerX, toPlayerZ);
  const landAcross = hasSolidPlatformAhead(world, bot.x, bot.y, bot.z, toPlayerX, toPlayerZ, 7.0);
  if (rt.state === 'BRIDGE' || (gapAhead && landAcross && dist > 1.8 && bot.blocks > 0)) {
    if (!gapAhead && dist < 3.0) {
      rt.state = 'CHASE';
      bot.crouching = false;
    } else if (bot.blocks > 0 && (!world.hasSupportAt(bot.x + toPlayerX * 0.7, bot.y, bot.z + toPlayerZ * 0.7, 0.25) || gapAhead)) {
      rt.state = 'BRIDGE';
      // Face opposite to travel direction so assisted bridge places behind-below safely
      bot.yaw = Math.atan2(dx, dz);
      bot.crouching = true;
      return {
        input: { right: 0, forward: -0.9, jumpHeld: false, placeHeld: true },
        hitPlayer: false,
      };
    } else {
      rt.state = 'CHASE';
      bot.crouching = false;
    }
  }

  // STRAFE between hits at 1.5 - 2.5 blocks
  if (dist >= BOT.strafeMinDist && dist <= BOT.strafeMaxDist && bot.attackCooldown > 0) {
    rt.state = 'STRAFE';
    bot.crouching = false;
    bot.yaw = yawToPlayer;
    rt.strafeFlipTimer -= dt;
    if (rt.strafeFlipTimer <= 0) {
      rt.strafeFlipTimer = 1.0 + nextRand(rt) * 1.1;
      rt.strafeDir *= -1;
    }
    const rightX = Math.cos(bot.yaw) * rt.strafeDir;
    const rightZ = -Math.sin(bot.yaw) * rt.strafeDir;
    const strafeSafe = !hasGapAhead(world, bot.x, bot.y, bot.z, rightX, rightZ);
    const shouldJump = bot.onGround && nextRand(rt) < BOT.strafeJumpChance;
    return {
      input: { right: strafeSafe ? rt.strafeDir * 0.85 : 0, forward: 0, jumpHeld: shouldJump },
      hitPlayer: false,
    };
  }

  // CHASE: auto-sprint toward player, auto-step, edge-safe jump gaps
  rt.state = 'CHASE';
  bot.crouching = false;
  bot.yaw = yawToPlayer;
  let jumpHeld = false;
  if (gapAhead) {
    if (landAcross && bot.blocks <= 0 && bot.onGround) {
      jumpHeld = true;
    } else {
      // Never walk blindly into void
      return { input: idle, hitPlayer: false };
    }
  }
  return {
    input: { right: 0, forward: 1.0, jumpHeld },
    hitPlayer: false,
  };
}
