import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ArenaWorld,
  BOT,
  BOT_SPAWN,
  PHYSICS,
  PLAYER_SPAWN,
  createBotRuntime,
  createFighter,
  createPlacementTarget,
  createRayHit,
  rayIntersectsFighterAABB,
  resetFighter,
  resolveFighterCollision,
  resolvePlacementTarget,
  stepBotAI,
  stepFighter,
  tryMeleeRayAttack,
  tryRaycastBreakBlock,
  tryRaycastPlaceBlock,
} from './sandboxLogic.ts';
import { sanitizeSettings } from './sandboxSettings.ts';

const IDLE = { right: 0, forward: 0, jump: false, sprint: false, crouch: false };

test('player and bot use identical locked PHYSICS constants and stop cleanly', () => {
  const world = new ArenaWorld();
  const p = createFighter('player', PLAYER_SPAWN);
  stepFighter(world, p, { right: 0, forward: 1, jump: false, sprint: false, crouch: false }, 0.016);
  assert.equal(p.vz, -PHYSICS.walkSpeed);

  stepFighter(world, p, { right: 0, forward: 1, jump: false, sprint: true, crouch: false }, 0.016);
  assert.equal(p.sprinting, true);
  assert.equal(p.vz, -PHYSICS.sprintSpeed);

  stepFighter(world, p, { right: 0, forward: 1, jump: false, sprint: true, crouch: true }, 0.016);
  assert.equal(p.crouching, true);
  assert.equal(p.sprinting, false);
  assert.equal(p.vz, -PHYSICS.crouchSpeed);

  stepFighter(world, p, IDLE, 0.016);
  assert.equal(p.vx, 0);
  assert.equal(p.vz, 0);
  assert.equal(p.y, 0);
});

test('competitive bot pauses 0.4s before bridging 4-block gap and beats an idle player', () => {
  const world = new ArenaWorld();
  const player = createFighter('player', PLAYER_SPAWN);
  const bot = createFighter('bot', BOT_SPAWN);
  const rt = createBotRuntime(42);

  let bridged = false;
  let playerKilled = false;
  let firstBridgeTick = -1;
  let firstPlacedTick = -1;

  for (let i = 0; i < 1000; i++) {
    const ai = stepBotAI(world, bot, player, rt, 0.016);
    if (rt.state === 'BRIDGE') {
      bridged = true;
      if (firstBridgeTick < 0) firstBridgeTick = i;
    }
    if (ai.placedBlock && firstPlacedTick < 0) {
      firstPlacedTick = i;
    }
    stepFighter(world, bot, ai.input, 0.016);
    stepFighter(world, player, IDLE, 0.016);
    resolveFighterCollision(player, bot);
    if (!player.alive) {
      playerKilled = true;
      break;
    }
  }

  assert.equal(bridged, true);
  assert.ok(firstBridgeTick >= 0 && firstPlacedTick - firstBridgeTick >= 20, 'Bot should pause ~0.4s before placing first bridge block');
  assert.equal(playerKilled, true);
  assert.ok(player.deaths >= 1);
  assert.ok(bot.blocks < PHYSICS.spawnBlocks);
});

test('bot jumps <=3 block gap cleanly without needing blocks', () => {
  const world = new ArenaWorld();
  const player = createFighter('player', { x: 4, y: 0, z: 4, yaw: 0 });
  const bot = createFighter('bot', { x: 4, y: 0, z: -4, yaw: Math.PI });
  bot.blocks = 0; // Force jump-crossing on the 3-block lane (x = 4, gap z = -1..1)
  const rt = createBotRuntime(99);

  let jumped = false;
  let reachedPlayerPlatform = false;

  for (let i = 0; i < 300; i++) {
    const ai = stepBotAI(world, bot, player, rt, 0.016);
    if (ai.input.jump) jumped = true;
    stepFighter(world, bot, ai.input, 0.016);
    if (bot.alive && bot.z >= 2 && bot.onGround) {
      reachedPlayerPlatform = true;
      break;
    }
  }

  assert.equal(jumped, true);
  assert.equal(reachedPlayerPlatform, true);
  assert.equal(bot.alive, true);
});

test('bot ring-outs an edge-near idle player into void', () => {
  const world = new ArenaWorld();
  // Place player near the +Z void edge of Player island (edge at z = 14.0)
  const player = createFighter('player', { x: 0, y: 0, z: 13.4, yaw: 0 });
  const bot = createFighter('bot', { x: 0, y: 0, z: 8.5, yaw: Math.PI });
  const rt = createBotRuntime(7);

  let ringedOut = false;
  for (let i = 0; i < 450; i++) {
    const ai = stepBotAI(world, bot, player, rt, 0.016);
    stepFighter(world, bot, ai.input, 0.016);
    stepFighter(world, player, IDLE, 0.016);
    if (!player.alive && player.y < PHYSICS.voidY) {
      ringedOut = true;
      break;
    }
  }

  assert.equal(ringedOut, true);
});

test('bot clutches with block placement when knocked toward void', () => {
  let clutched = false;

  for (let seed = 1; seed <= 10 && !clutched; seed++) {
    const world = new ArenaWorld();
    const player = createFighter('player', { x: 0, y: 0, z: 10.6, yaw: Math.PI });
    const bot = createFighter('bot', { x: 0, y: 0, z: 13.4, yaw: Math.PI });
    const rt = createBotRuntime(seed);
    const scratch = createRayHit();

    // Sprint-hit bot off the +Z edge at z = 14
    player.sprinting = true;
    player.sprintHitReady = true;
    const hitRes = tryMeleeRayAttack(world, player, bot, player.x, 1.56, player.z, 0, -0.1, 1, false, scratch);
    assert.equal(hitRes.hit, true);
    assert.equal(hitRes.sprintCrit, true);

    for (let i = 0; i < 180; i++) {
      const ai = stepBotAI(world, bot, player, rt, 0.016);
      stepFighter(world, bot, ai.input, 0.016);
      if (rt.clutchCount > 0 && bot.alive && bot.onGround && bot.y >= -2) {
        clutched = true;
        break;
      }
    }
  }

  assert.equal(clutched, true);
});

test('bot disengages below 9 HP for 2.5s and handles 20 respawn cycles cleanly', () => {
  const world = new ArenaWorld();
  const player = createFighter('player', { x: 0, y: 0, z: 6, yaw: 0 });
  const bot = createFighter('bot', { x: 0, y: 0, z: 3, yaw: Math.PI });
  const rt = createBotRuntime(123);

  assert.equal(BOT.reactionDelay, 0.32);
  assert.equal(BOT.whiffChance, 0.15);
  assert.equal(BOT.comboMinHits, 1);
  assert.equal(BOT.comboMaxHits, 2);
  assert.equal(BOT.comboStrafeDuration, 0.8);
  assert.equal(BOT.sprintOpenChance, 0.5);
  assert.equal(BOT.clutchAttemptChance, 0.6);
  assert.equal(BOT.disengageHp, 9);
  assert.equal(BOT.disengageDuration, 2.5);
  assert.equal(BOT.bridgeTelegraphDelay, 0.4);

  bot.hp = BOT.disengageHp - 1;
  let sawDisengage = false;
  for (let i = 0; i < 20; i++) {
    const ai = stepBotAI(world, bot, player, rt, 0.05);
    stepFighter(world, bot, ai.input, 0.05);
    if (rt.state === 'DISENGAGE') sawDisengage = true;
  }
  assert.equal(sawDisengage, true);

  for (let cycle = 1; cycle <= 20; cycle++) {
    resetFighter(bot, false);
    player.x = bot.x;
    player.z = bot.z + 2.0;
    player.yaw = 0;

    let killed = false;
    const scratch = createRayHit();
    for (let s = 0; s < 10 && !killed; s++) {
      player.attackCooldown = 0;
      const res = tryMeleeRayAttack(world, player, bot, player.x, 1.56, player.z, 0, -0.1, -1, false, scratch);
      assert.equal(res.hit, true);
      killed = res.killed;
    }
    assert.equal(killed, true);
    assert.equal(bot.alive, false);

    const aiDead = stepBotAI(world, bot, player, rt, 0.05);
    assert.equal(rt.state, 'RESPAWN');
    assert.equal(aiDead.swung, false);

    stepFighter(world, bot, IDLE, PHYSICS.respawnDelay - 0.1);
    assert.equal(bot.alive, false);
    const resp = stepFighter(world, bot, IDLE, 0.2);
    assert.equal(resp.respawned, true);
    assert.equal(bot.alive, true);
    assert.equal(bot.hp, PHYSICS.maxHp);
    assert.equal(bot.blocks, PHYSICS.spawnBlocks);
    assert.equal(bot.respawns, cycle);
  }
});

test('aggressive player wins flat-ground duel against nerfed bot', () => {
  let playerWins = 0;
  for (const seed of [11, 22, 33, 44, 55]) {
    const world = new ArenaWorld();
    const player = createFighter('player', { x: 0, y: 0, z: 9, yaw: 0 });
    const bot = createFighter('bot', { x: 0, y: 0, z: 3, yaw: Math.PI });
    const rt = createBotRuntime(seed);

    const scratch = createRayHit();
    for (let i = 0; i < 600 && player.alive && bot.alive; i++) {
      const dx = bot.x - player.x;
      const dz = bot.z - player.z;
      const dist = Math.hypot(dx, dz);
      player.yaw = Math.atan2(-dx, -dz);

      const ai = stepBotAI(world, bot, player, rt, 0.016);
      stepFighter(world, bot, ai.input, 0.016);
      stepFighter(
        world,
        player,
        { right: 0, forward: dist > 1.8 ? 1 : 0.2, jump: false, sprint: true, crouch: false },
        0.016,
      );
      resolveFighterCollision(player, bot);
      if (dist <= PHYSICS.meleeReach && player.attackCooldown <= 0) {
        const dy = bot.y + 1.0 - (player.y + 1.56);
        tryMeleeRayAttack(world, player, bot, player.x, player.y + 1.56, player.z, dx, dy, dz, false, scratch);
      }
    }
    if (!bot.alive && player.alive) playerWins += 1;
  }
  assert.ok(playerWins >= 4, `Expected aggressive player to win majority of duels, won ${playerWins}/5`);
});

test('raycast place/break updates block count cleanly and settings contain no physics fields', () => {
  const world = new ArenaWorld();
  const player = createFighter('player', { x: 0, y: 0, z: 7, yaw: 0 });
  const bot = createFighter('bot', BOT_SPAWN);
  const hit = createRayHit();

  // Look downward toward floor in front of player
  const placed = tryRaycastPlaceBlock(world, player, bot, 0, 1.56, 7, 0, -0.7, -0.7, hit);
  assert.ok(placed !== null);
  assert.equal(player.blocks, PHYSICS.spawnBlocks - 1);
  assert.equal(world.isPlaced(placed.x, placed.y, placed.z), true);

  const broken = tryRaycastBreakBlock(world, player, 0, 1.56, 7, 0, -0.7, -0.7, hit);
  assert.deepEqual(broken, placed);
  assert.equal(world.isPlaced(placed.x, placed.y, placed.z), false);
  assert.equal(player.blocks, PHYSICS.spawnBlocks);

  // Settings lock: ignore injected physics properties & clamp HUD/sensitivity bounds
  const sanitized = sanitizeSettings({
    controls: { leftHanded: true, touchSensitivity: 5.0, buttonScale: 0.2, buttonOpacity: 0.1 },
    hud: { showHitboxes: true },
    hudLayout: { jump: { xPct: 99, yPct: 1, scale: 3.0 } },
    physics: { walkSpeed: 99 },
  }) as unknown as Record<string, unknown>;
  assert.equal('physics' in sanitized, false);
  assert.equal((sanitized.controls as { touchSensitivity: number }).touchSensitivity, 3.0);
  assert.equal((sanitized.controls as { buttonScale: number }).buttonScale, 0.7);
  assert.equal((sanitized.controls as { buttonOpacity: number }).buttonOpacity, 0.3);
  assert.equal((sanitized.hud as { showHitboxes: boolean }).showHitboxes, true);
  assert.deepEqual((sanitized.hudLayout as { jump: unknown }).jump, { xPct: 98, yPct: 2, scale: 1.6 });
});

test('hudLayout clamps custom positions safely across landscape and portrait viewports', async () => {
  const { HUD_CONTROL_SPECS, pxToClampedPct, resolveAllControlPlacements, resolveControlPlacement } = await import(
    './hudLayout.ts'
  );
  const saved = pxToClampedPct('jump', 5000, -100, 1.5, 1.2, 1.0, 844, 390);
  assert.ok(saved.xPct <= 98 && saved.yPct >= 2);
  assert.equal(saved.scale, 1.5);

  const portrait = resolveControlPlacement('jump', { jump: saved }, 390, 844, false, 1.2, 1.0);
  const halfW = (76 * portrait.effectiveScale) / 2;
  const halfH = (76 * portrait.effectiveScale) / 2;
  assert.ok(portrait.x + halfW <= 390 - 11.9);
  assert.ok(portrait.y - halfH >= 55.9);

  // Dragging HIT onto BREAK/CAM zone in landscape still de-overlaps cleanly in 390x844 portrait
  const customHit = pxToClampedPct('hit', 650, 290, 1.25, 1.15, 1.0, 844, 390);
  const resolved = resolveAllControlPlacements({ hit: customHit }, 390, 844, false, 1.15, 1.0);
  const keys = Object.keys(resolved) as Array<keyof typeof resolved>;
  for (let i = 0; i < keys.length; i++) {
    for (let j = i + 1; j < keys.length; j++) {
      const a = resolved[keys[i]];
      const b = resolved[keys[j]];
      const specA = HUD_CONTROL_SPECS[keys[i]];
      const specB = HUD_CONTROL_SPECS[keys[j]];
      const overlapX = (specA.width * a.effectiveScale + specB.width * b.effectiveScale) * 0.5 - Math.abs(b.x - a.x);
      const overlapY = (specA.height * a.effectiveScale + specB.height * b.effectiveScale) * 0.5 - Math.abs(b.y - a.y);
      assert.ok(!(overlapX > 1 && overlapY > 1), `Unexpected overlap between ${keys[i]} and ${keys[j]}`);
    }
  }
});

test('melee ray-vs-AABB respects 0.6x1.8 hitbox, block occlusion, and 2.5deg mobile aim-assist', () => {
  const world = new ArenaWorld();
  const player = createFighter('player', { x: 0, y: 0, z: 7, yaw: 0 });
  const bot = createFighter('bot', { x: 0, y: 0, z: 4.5, yaw: Math.PI });
  const scratch = createRayHit();

  // Direct center ray hits (dist = 2.5 - 0.3 = 2.2 <= 3.0)
  const aabbDist = rayIntersectsFighterAABB(0, 1.56, 7, 0, -0.1, -1, bot, PHYSICS.meleeReach);
  assert.ok(aabbDist > 1.8 && aabbDist <= PHYSICS.meleeReach);

  // Off-body desktop ray misses (10 deg off-axis, > 0.3 halfW at dist 2.5)
  player.attackCooldown = 0;
  const offMiss = tryMeleeRayAttack(world, player, bot, 0, 1.56, 7, 0.35, -0.1, -1, false, scratch);
  assert.equal(offMiss.hit, false);

  // Crouched hitbox shrinks to 1.35: ray at y=1.56 horizontal misses crouched bot
  bot.crouching = true;
  player.attackCooldown = 0;
  const crouchMiss = tryMeleeRayAttack(world, player, bot, 0, 1.56, 7, 0, 0, -1, false, scratch);
  assert.equal(crouchMiss.hit, false);
  bot.crouching = false;

  // Mobile aim-assist snaps <= 2.5 deg when clear LOS & in reach
  // At dz = 2.5, AABB edge is at x = 0.3. Aiming at x = 0.36 is ~1.37 deg past AABB edge!
  player.attackCooldown = 0;
  const assistHit = tryMeleeRayAttack(world, player, bot, 0, 1.56, 7, 0.36 / 2.5, -0.1 / 2.5, -1, true, scratch);
  assert.equal(assistHit.hit, true);
  assert.equal(assistHit.aimAssisted, true);

  // Occlude bot with a wall of placed blocks at z = 5
  world.placeBlock(0, 0, 5);
  world.placeBlock(0, 1, 5);
  player.attackCooldown = 0;
  const occludedCenter = tryMeleeRayAttack(world, player, bot, 0, 1.56, 7, 0, -0.1, -1, true, scratch);
  assert.equal(occludedCenter.hit, false);
});

test('crouch-bridge 10 blocks backward without falling, preview matches final cell, and never places inside self', () => {
  const world = new ArenaWorld();
  // Start near +Z edge of player island (island z in [2, 13], edge at z = 14.0), facing -Z so walking backward moves +Z over open void!
  const player = createFighter('player', { x: 0.5, y: 0, z: 13.5, yaw: 0 });
  const bot = createFighter('bot', { x: 0, y: 0, z: -8, yaw: Math.PI });
  const scratch = createRayHit();
  const previewTarget = createPlacementTarget();
  const placedTarget = createPlacementTarget();

  let placedCount = 0;
  let holdTimer = 0;

  for (let i = 0; i < 650 && placedCount < 10; i++) {
    const dt = 0.016;
    stepFighter(world, player, { right: 0, forward: -1, jump: false, sprint: false, crouch: true }, dt);
    assert.equal(player.alive, true, 'Player fell during backward crouch-bridge');
    assert.equal(player.onGround, true);

    const eyeY = player.y + 1.196;
    const dx = -Math.sin(player.yaw);
    const dz = -Math.cos(player.yaw);

    holdTimer -= dt;
    if (holdTimer <= 0) {
      resolvePlacementTarget(world, player, bot, player.x, eyeY, player.z, dx, -0.15, dz, -1, scratch, previewTarget);
      if (previewTarget.valid) {
        const res = tryRaycastPlaceBlock(
          world,
          player,
          bot,
          player.x,
          eyeY,
          player.z,
          dx,
          -0.15,
          dz,
          scratch,
          -1,
          placedTarget,
        );
        if (res) {
          assert.deepEqual(res, { x: previewTarget.px, y: previewTarget.py, z: previewTarget.pz });
          assert.equal(previewTarget.snappedBridge, true);
          placedCount += 1;
          holdTimer = PHYSICS.placeRepeatInterval;
        }
      }
    }
  }

  assert.equal(placedCount, 10);
  for (let z = 14; z <= 23; z++) {
    assert.equal(world.isPlaced(0, -1, z), true, `Expected bridge block at (0, -1, ${z})`);
  }
  assert.ok(player.z > 22.5, `Expected player to bridge >= 10 blocks backward, ended at z=${player.z}`);

  // Direct placement overlapping self AABB is rejected
  const selfRes = tryRaycastPlaceBlock(
    world,
    player,
    bot,
    player.x,
    player.y + 1.2,
    player.z,
    0,
    -1,
    0,
    scratch,
    0,
    placedTarget,
  );
  assert.equal(selfRes, null);
});


