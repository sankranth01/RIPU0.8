export const ARENA_HALF_SIZE = 32; // 64x64 blocks
export const PLAYER_HALF_W = 0.35;
export const BOT_HALF_W = 0.4;
export const PLAYER_SPAWN = { x: 0, y: 0, z: 4, yaw: 0 } as const;
export const BOT_SPAWN = { x: 0, y: 0, z: -4 } as const;

export const MOVE_SPEED = 7.5;
export const GRAVITY = 28;
export const JUMP_VEL = 9.4;

export const BOT_MAX_HP = 20;
export const BOT_RESPAWN_DELAY = 2.0;
export const BOT_HIT_FLASH_DURATION = 0.14;
export const BOT_KNOCKBACK_SPEED = 7.5;
export const BOT_FRICTION = 26;

export const MELEE_RANGE = 4.5;
export const MELEE_DAMAGE = 5;
export const MELEE_COOLDOWN = 0.22;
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
}

export interface BotState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnTimer: number;
  hitFlashTimer: number;
  deaths: number;
  respawns: number;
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
  };
}

export function createInitialBot(): BotState {
  return {
    x: BOT_SPAWN.x,
    y: BOT_SPAWN.y,
    z: BOT_SPAWN.z,
    vx: 0,
    vz: 0,
    hp: BOT_MAX_HP,
    maxHp: BOT_MAX_HP,
    alive: true,
    respawnTimer: 0,
    hitFlashTimer: 0,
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
}

export function resetBot(b: BotState, countAsRespawn = false): void {
  b.x = BOT_SPAWN.x;
  b.y = BOT_SPAWN.y;
  b.z = BOT_SPAWN.z;
  b.vx = 0;
  b.vz = 0;
  b.hp = b.maxHp;
  b.alive = true;
  b.respawnTimer = 0;
  b.hitFlashTimer = 0;
  if (countAsRespawn) b.respawns += 1;
}

/**
 * Crisp horizontal movement: instant acceleration to target speed, instant stop when input is zero.
 * Zero sliding, zero residual jitter at rest.
 */
export function stepPlayer(
  p: PlayerKinematics,
  inputRight: number,
  inputForward: number,
  jumpPressed: boolean,
  dt: number,
): void {
  const len = Math.hypot(inputRight, inputForward);
  if (len > 0.0001) {
    const scale = len > 1 ? 1 / len : 1;
    const nr = inputRight * scale;
    const nf = inputForward * scale;
    // Forward direction at yaw=0 is (0, -1); right is (+1, 0)
    const sinY = Math.sin(p.yaw);
    const cosY = Math.cos(p.yaw);
    p.vx = (-sinY * nf + cosY * nr) * MOVE_SPEED;
    p.vz = (-cosY * nf - sinY * nr) * MOVE_SPEED;
  } else {
    p.vx = 0;
    p.vz = 0;
  }

  if (jumpPressed && p.onGround) {
    p.vy = JUMP_VEL;
    p.onGround = false;
  }

  p.x += p.vx * dt;
  p.z += p.vz * dt;

  // Clamp strictly inside 64x64 slab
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

  // Gravity & crisp ground snap (no bounce, no jitter at rest)
  if (!p.onGround || p.vy > 0) {
    p.vy -= GRAVITY * dt;
    p.y += p.vy * dt;
    if (p.y <= 0) {
      p.y = 0;
      p.vy = 0;
      p.onGround = true;
    }
  } else {
    p.y = 0;
    p.vy = 0;
  }
}

export function resolvePlayerBotCollision(p: PlayerKinematics, b: BotState): void {
  if (!b.alive) return;
  if (p.y > 1.8) return; // jumped cleanly over dummy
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

export function attemptMeleeHit(p: PlayerKinematics, b: BotState): MeleeResult {
  if (!b.alive) return { hit: false, killed: false };

  const dx = b.x - p.x;
  const dz = b.z - p.z;
  const dy = Math.abs(b.y - p.y);
  const dist = Math.hypot(dx, dz);

  if (dist > MELEE_RANGE || dy > 2.2) {
    return { hit: false, killed: false };
  }

  if (dist > 0.001) {
    const fwdX = -Math.sin(p.yaw);
    const fwdZ = -Math.cos(p.yaw);
    const dot = (dx / dist) * fwdX + (dz / dist) * fwdZ;
    if (dot < MELEE_MIN_DOT) {
      return { hit: false, killed: false };
    }
    b.vx = (dx / dist) * BOT_KNOCKBACK_SPEED;
    b.vz = (dz / dist) * BOT_KNOCKBACK_SPEED;
  } else {
    b.vx = -Math.sin(p.yaw) * BOT_KNOCKBACK_SPEED;
    b.vz = -Math.cos(p.yaw) * BOT_KNOCKBACK_SPEED;
  }

  b.hp = Math.max(0, b.hp - MELEE_DAMAGE);
  b.hitFlashTimer = BOT_HIT_FLASH_DURATION;

  if (b.hp <= 0) {
    b.alive = false;
    b.respawnTimer = BOT_RESPAWN_DELAY;
    b.vx = 0;
    b.vz = 0;
    b.deaths += 1;
    return { hit: true, killed: true };
  }

  return { hit: true, killed: false };
}

export function stepBot(b: BotState, dt: number): boolean {
  if (!b.alive) {
    b.hitFlashTimer = 0;
    b.respawnTimer -= dt;
    if (b.respawnTimer <= 0) {
      resetBot(b, true);
      return true; // state changed: respawned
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
    const nextSpeed = Math.max(0, speed - BOT_FRICTION * dt);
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

  return false;
}
