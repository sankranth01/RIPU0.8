import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARENA_HALF_SIZE,
  BOT_MAX_HP,
  BOT_RESPAWN_DELAY,
  BOT_SPAWN,
  MOVE_SPEED,
  PLAYER_HALF_W,
  PLAYER_SPAWN,
  attemptMeleeHit,
  createInitialBot,
  createInitialPlayer,
  resetBot,
  resetPlayer,
  resolvePlayerBotCollision,
  stepBot,
  stepPlayer,
} from './sandboxLogic.ts';

test('player accelerates instantly, stops with zero sliding, and never jitters at rest', () => {
  const p = createInitialPlayer();
  stepPlayer(p, 0, 1, false, 0.016);
  assert.equal(p.vz, -MOVE_SPEED);
  assert.equal(p.vx, 0);
  assert.equal(p.y, 0);
  assert.equal(p.onGround, true);

  stepPlayer(p, 0, 0, false, 0.016);
  assert.equal(p.vx, 0);
  assert.equal(p.vz, 0);
  assert.equal(p.y, 0);
  assert.equal(p.vy, 0);
});

test('jump rises under gravity and lands cleanly at y=0 with no bounce', () => {
  const p = createInitialPlayer();
  stepPlayer(p, 0, 0, true, 0.016);
  assert.equal(p.onGround, false);
  assert.ok(p.y > 0);

  for (let i = 0; i < 120; i++) {
    stepPlayer(p, 0, 0, false, 0.016);
  }
  assert.equal(p.onGround, true);
  assert.equal(p.y, 0);
  assert.equal(p.vy, 0);
});

test('player stays clamped inside 64x64 arena bounds', () => {
  const p = createInitialPlayer();
  for (let i = 0; i < 600; i++) {
    stepPlayer(p, 0, 1, false, 0.05);
  }
  assert.equal(p.z, -(ARENA_HALF_SIZE - PLAYER_HALF_W));
  assert.equal(p.vz, 0);
});

test('bot spawns 8 blocks away and melee hits only within range and facing cone', () => {
  const p = createInitialPlayer();
  const b = createInitialBot();
  assert.equal(Math.hypot(b.x - p.x, b.z - p.z), 8);

  // Too far away at spawn
  assert.deepEqual(attemptMeleeHit(p, b), { hit: false, killed: false });
  assert.equal(b.hp, BOT_MAX_HP);

  // Move into melee range facing bot
  p.z = b.z + 2.5;
  p.yaw = 0;
  assert.equal(attemptMeleeHit(p, b).hit, true);
  assert.ok(b.hp < BOT_MAX_HP);
  assert.ok(b.hitFlashTimer > 0);
  assert.ok(b.vz < 0);

  // Facing away should miss
  p.yaw = Math.PI;
  const hpBefore = b.hp;
  assert.deepEqual(attemptMeleeHit(p, b), { hit: false, killed: false });
  assert.equal(b.hp, hpBefore);
});

test('bot hit -> death -> respawn loop is stable across 25 consecutive repeats', () => {
  const p = createInitialPlayer();
  const b = createInitialBot();

  for (let cycle = 1; cycle <= 25; cycle++) {
    // Place player right in front of dummy
    p.x = b.x;
    p.z = b.z + 2.0;
    p.yaw = 0;

    let killed = false;
    for (let swings = 0; swings < 10 && !killed; swings++) {
      const res = attemptMeleeHit(p, b);
      assert.equal(res.hit, true);
      killed = res.killed;
      stepBot(b, 0.05);
    }

    assert.equal(killed, true);
    assert.equal(b.alive, false);
    assert.equal(b.hp, 0);
    assert.equal(b.deaths, cycle);

    // Wait slightly less than 2s -> still dead
    stepBot(b, BOT_RESPAWN_DELAY - 0.1);
    assert.equal(b.alive, false);

    // Complete 2s -> respawns cleanly at origin
    const respawned = stepBot(b, 0.2);
    assert.equal(respawned, true);
    assert.equal(b.alive, true);
    assert.equal(b.hp, BOT_MAX_HP);
    assert.equal(b.x, BOT_SPAWN.x);
    assert.equal(b.z, BOT_SPAWN.z);
    assert.equal(b.vx, 0);
    assert.equal(b.vz, 0);
    assert.equal(b.hitFlashTimer, 0);
    assert.equal(b.respawns, cycle);
  }
});

test('resetPlayer and resetBot restore exact spawn states and collision separates bodies', () => {
  const p = createInitialPlayer();
  const b = createInitialBot();
  p.x = b.x + 0.1;
  p.z = b.z + 0.2;
  resolvePlayerBotCollision(p, b);
  assert.ok(Math.abs(p.x - b.x) >= 0.7 || Math.abs(p.z - b.z) >= 0.7);

  b.hp = 5;
  b.alive = false;
  resetPlayer(p);
  resetBot(b);
  assert.deepEqual(
    { x: p.x, y: p.y, z: p.z, vx: p.vx, vy: p.vy, vz: p.vz },
    { x: PLAYER_SPAWN.x, y: 0, z: PLAYER_SPAWN.z, vx: 0, vy: 0, vz: 0 },
  );
  assert.equal(b.alive, true);
  assert.equal(b.hp, BOT_MAX_HP);
  assert.equal(b.x, BOT_SPAWN.x);
  assert.equal(b.z, BOT_SPAWN.z);
});
