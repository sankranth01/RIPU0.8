import { DEFAULT_PHYSICS, PhysicsPvpSettings } from './sandboxSettings';

export const ARENA_HALF_SIZE = 32; // 64x64 blocks
export const PLAYER_HALF_W = 0.35;
export const BOT_HALF_W = 0.4;
export const PLAYER_SPAWN = { x: 0, y: 0, z: 4, yaw: 0 } as const;
export const BOT_SPAWN = { x: 0, y: 0, z: -4 } as const;

export const MOVE_SPEED = DEFAULT_PHYSICS.walkSpeed;
export const GRAVITY = DEFAULT_PHYSICS.gravity;
export const JUMP_VEL = DEFAULT_PHYSICS.jumpVel;

export const BOT_MAX_HP = 20;
export const BOT_RESPAWN_DELAY = DEFAULT_PHYSICS.botRespawnDelay;
export const BOT_HIT_FLASH_DURATION = 0.14;
export const BOT_KNOCKBACK_SPEED = DEFAULT_PHYSICS.knockbackHorizontal;
export const BOT_FRICTION = 26;

export const MELEE_RANGE = DEFAULT_PHYSICS.meleeReach;
export const MELEE_DAMAGE = DEFAULT_PHYSICS.meleeDamage;
export const MELEE_COOLDOWN = DEFAULT_PHYSICS.attackCooldown;
export const MELEE_MIN_DOT = 0.25;
export const HITMARKER_DURATION = 0.16;

export interface PlayerKinematics {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  onGround: boolean;
  crouching: boolean;
  sprinting: boolean;
  justLanded: boolean;
  justJumped: boolean;
}

export interface BotState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  onGround: boolean;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnTimer: number;
  hitFlashTimer: number;
  hitDirX: number;
  hitDirZ: number;
  deaths: number;
  respawns: number;
}

export interface PlayerStepInput {
  right: number;
  forward: number;
  jump: boolean;
  sprint: boolean;
  crouch: boolean;
}

export function createInitialPlayer(): PlayerKinematics {
  return {
    x: PLAYER_SPAWN.x,
    y: PLAYER_SPAWN.y,
    z: PLAYER_SPAWN.z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: PLAYER_SPAWN.yaw,
    onGround: true,
    crouching: false,
    sprinting: false,
    justLanded: false,
    justJumped: false,
  };
}

export function createInitialBot(): BotState {
  return {
    x: BOT_SPAWN.x,
    y: BOT_SPAWN.y,
    z: BOT_SPAWN.z,
    vx: 0,
    vy: 0,
    vz: 0,
    onGround: true,
    hp: BOT_MAX_HP,
    maxHp: BOT_MAX_HP,
    alive: true,
    respawnTimer: 0,
    hitFlashTimer: 0,
    hitDirX: 0,
    hitDirZ: -1,
    deaths: 0,
    respawns: 0,
  };
}

export function resetPlayer(p: PlayerKinematics): void {
  p.x = PLAYER_SPAWN.x;
  p.y = PLAYER_SPAWN.y;
  p.z = PLAYER_SPAWN.z;
  p.vx = 0;
  p.vy = 0;
  p.vz = 0;
  p.yaw = PLAYER_SPAWN.yaw;
  p.onGround = true;
  p.crouching = false;
  p.sprinting = false;
  p.justLanded = false;
  p.justJumped = false;
}

export function resetBot(b: BotState, countAsRespawn = false): void {
  b.x = BOT_SPAWN.x;
  b.y = BOT_SPAWN.y;
  b.z = BOT_SPAWN.z;
  b.vx = 0;
  b.vy = 0;
  b.vz = 0;
  b.onGround = true;
  b.hp = b.maxHp;
  b.alive = true;
  b.respawnTimer = 0;
  b.hitFlashTimer = 0;
  b.hitDirX = 0;
  b.hitDirZ = -1;
  if (countAsRespawn) b.respawns += 1;
}

/**
 * Crisp horizontal movement: instant acceleration & stop on ground, tunable air control,
 * sprint/crouch speed scaling, and zero jitter at rest.
 */
export function stepPlayer(
  p: PlayerKinematics,
  input: PlayerStepInput,
  dt: number,
  physics?: PhysicsPvpSettings,
): void;
export function stepPlayer(
  p: PlayerKinematics,
  right: number,
  forward: number,
  jumpPressed: boolean,
  dt: number,
  physics?: PhysicsPvpSettings,
): void;
export function stepPlayer(
  p: PlayerKinematics,
  inputOrRight: PlayerStepInput | number,
  forwardOrDt?: number | PhysicsPvpSettings,
  jumpPressed?: boolean | PhysicsPvpSettings,
  dtArg?: number,
  physicsArg?: PhysicsPvpSettings,
): void {
  let input: PlayerStepInput;
  let dt: number;
  let physics: PhysicsPvpSettings;

  if (typeof inputOrRight === 'number') {
    input = {
      right: inputOrRight,
      forward: typeof forwardOrDt === 'number' ? forwardOrDt : 0,
      jump: Boolean(jumpPressed),
      sprint: false,
      crouch: false,
    };
    dt = dtArg ?? 0.016;
    physics = physicsArg ?? DEFAULT_PHYSICS;
  } else {
    input = inputOrRight;
    dt = typeof forwardOrDt === 'number' ? forwardOrDt : 0.016;
    physics =
      typeof jumpPressed === 'object' && jumpPressed !== null
        ? (jumpPressed as unknown as PhysicsPvpSettings)
        : (physicsArg ?? DEFAULT_PHYSICS);
  }

  p.justLanded = false;
  p.justJumped = false;
  p.crouching = input.crouch;

  const len = Math.hypot(input.right, input.forward);
  const moving = len > 0.0001;
  p.sprinting = Boolean(moving && !p.crouching && input.sprint && input.forward > 0.15);

  const speed = p.crouching
    ? physics.walkSpeed * physics.crouchMultiplier
    : p.sprinting
      ? physics.walkSpeed * physics.sprintMultiplier
      : physics.walkSpeed;

  let targetVx = 0;
  let targetVz = 0;
  if (moving) {
    const scale = len > 1 ? 1 / len : 1;
    const nr = input.right * scale;
    const nf = input.forward * scale;
    const sinY = Math.sin(p.yaw);
    const cosY = Math.cos(p.yaw);
    targetVx = (-sinY * nf + cosY * nr) * speed;
    targetVz = (-cosY * nf - sinY * nr) * speed;
  }

  if (p.onGround) {
    p.vx = targetVx;
    p.vz = targetVz;
  } else {
    const blend = Math.min(1, physics.airControl * Math.max(0.25, dt * 16));
    p.vx += (targetVx - p.vx) * blend;
    p.vz += (targetVz - p.vz) * blend;
    if (!moving && Math.hypot(p.vx, p.vz) < 0.05) {
      p.vx = 0;
      p.vz = 0;
    }
  }

  if (input.jump && p.onGround) {
    p.vy = physics.jumpVel;
    p.onGround = false;
    p.justJumped = true;
  }

  p.x += p.vx * dt;
  p.z += p.vz * dt;

  const maxPos = ARENA_HALF_SIZE - PLAYER_HALF_W;
  if (p.x > maxPos) {
    p.x = maxPos;
    p.vx = 0;
  } else if (p.x < -maxPos) {
    p.x = -maxPos;
    p.vx = 0;
  }
  if (p.z > maxPos) {
    p.z = maxPos;
    p.vz = 0;
  } else if (p.z < -maxPos) {
    p.z = -maxPos;
    p.vz = 0;
  }

  if (!p.onGround || p.vy > 0) {
    p.vy -= physics.gravity * dt;
    p.y += p.vy * dt;
    if (p.y <= 0) {
      p.y = 0;
      p.vy = 0;
      p.onGround = true;
      p.justLanded = true;
    }
  } else {
    p.y = 0;
    p.vy = 0;
  }
}

export function resolvePlayerBotCollision(p: PlayerKinematics, b: BotState): void {
  if (!b.alive) return;
  if (Math.abs(p.y - b.y) > 1.75) return;
  const minDist = PLAYER_HALF_W + BOT_HALF_W;
  const dx = p.x - b.x;
  const dz = p.z - b.z;
  const absX = Math.abs(dx);
  const absZ = Math.abs(dz);
  if (absX < minDist && absZ < minDist) {
    const ox = minDist - absX;
    const oz = minDist - absZ;
    if (ox < oz) {
      p.x += dx >= 0 ? ox : -ox;
      p.vx = 0;
    } else {
      p.z += dz >= 0 ? oz : -oz;
      p.vz = 0;
    }
  }
}

export interface MeleeResult {
  hit: boolean;
  killed: boolean;
}

export function attemptMeleeHit(
  p: PlayerKinematics,
  b: BotState,
  physics: PhysicsPvpSettings = DEFAULT_PHYSICS,
): MeleeResult {
  if (!b.alive) return { hit: false, killed: false };

  const dx = b.x - p.x;
  const dz = b.z - p.z;
  const dy = Math.abs(b.y - p.y);
  const dist = Math.hypot(dx, dz);

  if (dist > physics.meleeReach || dy > 2.4) {
    return { hit: false, killed: false };
  }

  let dirX = -Math.sin(p.yaw);
  let dirZ = -Math.cos(p.yaw);
  if (dist > 0.001) {
    const nx = dx / dist;
    const nz = dz / dist;
    const dot = nx * dirX + nz * dirZ;
    if (dot < MELEE_MIN_DOT) {
      return { hit: false, killed: false };
    }
    dirX = nx;
    dirZ = nz;
  }

  const sprintKbBonus = p.sprinting ? 1.25 : 1.0;
  b.vx = dirX * physics.knockbackHorizontal * sprintKbBonus;
  b.vz = dirZ * physics.knockbackHorizontal * sprintKbBonus;
  if (physics.knockbackVertical > 0.01) {
    b.vy = Math.max(b.vy, physics.knockbackVertical);
    b.onGround = false;
  }
  b.hitDirX = dirX;
  b.hitDirZ = dirZ;

  b.hp = Math.max(0, b.hp - physics.meleeDamage);
  b.hitFlashTimer = BOT_HIT_FLASH_DURATION;

  if (b.hp <= 0) {
    b.alive = false;
    b.respawnTimer = physics.botRespawnDelay;
    b.vx = 0;
    b.vy = 0;
    b.vz = 0;
    b.onGround = true;
    b.deaths += 1;
    return { hit: true, killed: true };
  }

  return { hit: true, killed: false };
}

export function stepBot(b: BotState, dt: number, physics: PhysicsPvpSettings = DEFAULT_PHYSICS): boolean {
  if (!b.alive) {
    b.hitFlashTimer = 0;
    b.respawnTimer -= dt;
    if (b.respawnTimer <= 0) {
      resetBot(b, true);
      return true;
    }
    return false;
  }

  if (b.hitFlashTimer > 0) {
    b.hitFlashTimer = Math.max(0, b.hitFlashTimer - dt);
  }

  const speed = Math.hypot(b.vx, b.vz);
  if (speed > 0.001) {
    b.x += b.vx * dt;
    b.z += b.vz * dt;
    const maxPos = ARENA_HALF_SIZE - BOT_HALF_W;
    if (b.x > maxPos) {
      b.x = maxPos;
      b.vx = 0;
    } else if (b.x < -maxPos) {
      b.x = -maxPos;
      b.vx = 0;
    }
    if (b.z > maxPos) {
      b.z = maxPos;
      b.vz = 0;
    } else if (b.z < -maxPos) {
      b.z = -maxPos;
      b.vz = 0;
    }
    const friction = b.onGround ? BOT_FRICTION : BOT_FRICTION * 0.25;
    const nextSpeed = Math.max(0, speed - friction * dt);
    if (nextSpeed === 0) {
      b.vx = 0;
      b.vz = 0;
    } else {
      const ratio = nextSpeed / speed;
      b.vx *= ratio;
      b.vz *= ratio;
    }
  } else {
    b.vx = 0;
    b.vz = 0;
  }

  if (!b.onGround || b.vy > 0) {
    b.vy -= physics.gravity * dt;
    b.y += b.vy * dt;
    if (b.y <= 0) {
      b.y = 0;
      b.vy = 0;
      b.onGround = true;
    }
  } else {
    b.y = 0;
    b.vy = 0;
  }

  return false;
}
