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
import { DEFAULT_PHYSICS, sanitizeSettings } from './sandboxSettings.ts';

test('player accelerates instantly, sprints/crouches accurately, and stops with zero jitter at rest', () => {
  const p = createInitialPlayer();
  stepPlayer(p, { right: 0, forward: 1, jump: false, sprint: false, crouch: false }, 0.016);
  assert.equal(p.vz, -MOVE_SPEED);
  assert.equal(p.sprinting, false);

  stepPlayer(p, { right: 0, forward: 1, jump: false, sprint: true, crouch: false }, 0.016);
  assert.equal(p.sprinting, true);
  assert.ok(Math.abs(p.vz) > MOVE_SPEED);

  stepPlayer(p, { right: 0, forward: 1, jump: false, sprint: true, crouch: true }, 0.016);
  assert.equal(p.crouching, true);
  assert.equal(p.sprinting, false);
  assert.ok(Math.abs(p.vz) < MOVE_SPEED);

  stepPlayer(p, { right: 0, forward: 0, jump: false, sprint: false, crouch: false }, 0.016);
  assert.equal(p.vx, 0);
  assert.equal(p.vz, 0);
  assert.equal(p.y, 0);
  assert.equal(p.vy, 0);
});

test('jump rises under gravity and sets justLanded cleanly at y=0 with no bounce', () => {
  const p = createInitialPlayer();
  stepPlayer(p, 0, 0, true, 0.016);
  assert.equal(p.onGround, false);
  assert.equal(p.justJumped, true);
  assert.ok(p.y > 0);

  let landedSeen = false;
  for (let i = 0; i < 120; i++) {
    stepPlayer(p, 0, 0, false, 0.016);
    if (p.justLanded) landedSeen = true;
  }
  assert.equal(landedSeen, true);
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

test('bot receives horizontal + vertical knockback and settles cleanly on ground', () => {
  const p = createInitialPlayer();
  const b = createInitialBot();
  assert.equal(Math.hypot(b.x - p.x, b.z - p.z), 8);

  assert.deepEqual(attemptMeleeHit(p, b), { hit: false, killed: false });
  assert.equal(b.hp, BOT_MAX_HP);

  p.z = b.z + 2.5;
  p.yaw = 0;
  assert.equal(attemptMeleeHit(p, b).hit, true);
  assert.ok(b.hp < BOT_MAX_HP);
  assert.ok(b.hitFlashTimer > 0);
  assert.ok(b.vz < 0);
  assert.ok(b.vy > 0);
  assert.equal(b.onGround, false);

  for (let i = 0; i < 120; i++) {
    stepBot(b, 0.016);
  }
  assert.equal(b.onGround, true);
  assert.equal(b.y, 0);
  assert.equal(b.vx, 0);
  assert.equal(b.vz, 0);

  p.yaw = Math.PI;
  const hpBefore = b.hp;
  assert.deepEqual(attemptMeleeHit(p, b), { hit: false, killed: false });
  assert.equal(b.hp, hpBefore);
});

test('bot hit -> death -> respawn loop is stable across 25 consecutive repeats', () => {
  const p = createInitialPlayer();
  const b = createInitialBot();

  for (let cycle = 1; cycle <= 25; cycle++) {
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

    stepBot(b, BOT_RESPAWN_DELAY - 0.1);
    assert.equal(b.alive, false);

    const respawned = stepBot(b, 0.2);
    assert.equal(respawned, true);
    assert.equal(b.alive, true);
    assert.equal(b.hp, BOT_MAX_HP);
    assert.equal(b.x, BOT_SPAWN.x);
    assert.equal(b.z, BOT_SPAWN.z);
    assert.equal(b.vx, 0);
    assert.equal(b.vy, 0);
    assert.equal(b.vz, 0);
    assert.equal(b.hitFlashTimer, 0);
    assert.equal(b.respawns, cycle);
  }
});

test('resetPlayer, collision separation, and settings sanitization clamp safely', () => {
  const p = createInitialPlayer();
  const b = createInitialBot();
  p.x = b.x + 0.1;
  p.z = b.z + 0.2;
  resolvePlayerBotCollision(p, b);
  assert.ok(Math.abs(p.x - b.x) >= 0.7 || Math.abs(p.z - b.z) >= 0.7);

  resetPlayer(p);
  resetBot(b);
  assert.deepEqual(
    { x: p.x, y: p.y, z: p.z, vx: p.vx, vy: p.vy, vz: p.vz },
    { x: PLAYER_SPAWN.x, y: 0, z: PLAYER_SPAWN.z, vx: 0, vy: 0, vz: 0 },
  );

  const sanitized = sanitizeSettings({
    controls: { touchSensitivity: 99, leftHanded: true, sprintMode: 'toggle' },
    camera: { fov: 10, perspective: 'first' },
    physics: { walkSpeed: 500, knockbackVertical: -4 },
  });
  assert.equal(sanitized.controls.touchSensitivity, 2.5);
  assert.equal(sanitized.controls.leftHanded, true);
  assert.equal(sanitized.controls.sprintMode, 'toggle');
  assert.equal(sanitized.camera.fov, 60);
  assert.equal(sanitized.camera.perspective, 'first');
  assert.equal(sanitized.physics.walkSpeed, 11.0);
  assert.equal(sanitized.physics.knockbackVertical, 0.0);
  assert.equal(sanitized.physics.gravity, DEFAULT_PHYSICS.gravity);
});
