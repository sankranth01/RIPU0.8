import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyShopPurchase,
  applyTeamUpgrade,
  computeBreakTime,
  computeMeleeDamage,
  evaluateMatchOutcome,
  formatMatchTime,
  getForgeIntervals,
  resetInventoryOnDeath,
} from './rules';
import { DEFAULT_INVENTORY, DEFAULT_UPGRADES, DIAMOND_ISLANDS, TEAM_CONFIGS, TEAM_ORDER } from './types';
import {
  BRIDGE_PLACE_INTERVAL,
  CROUCH_HEIGHT_DROP,
  MAX_PLACE_REACH,
  resolveBlockPlacement,
  resolveBridgePlacementTarget,
} from './bridging';
import { VoxelWorld, generateBedWarsWorld, isBedBlock, rayIntersectsAABB } from './world';

test('world generation creates all 4 team bases, beds, forge pads, diamond islands, and center citadel', () => {
  const world = new VoxelWorld();
  generateBedWarsWorld(world);

  // Center emerald spire exists
  assert.equal(world.get(0, 0, 0)?.type, 'emerald_block');
  assert.equal(world.get(0, 5, 0)?.type, 'emerald_block');

  // All 4 diamond islands exist
  for (const dia of DIAMOND_ISLANDS) {
    assert.equal(world.get(dia.x, 0, dia.z)?.type, 'diamond_block');
  }

  // Every team has 2 bed blocks, solid floor under spawn and forge, and clear sightline above spawn
  for (const tid of TEAM_ORDER) {
    const cfg = TEAM_CONFIGS[tid];
    const b1 = world.get(cfg.bedPos.x, cfg.bedPos.y, cfg.bedPos.z);
    const b2 = world.get(cfg.bedPos.x + cfg.bedPos.dx, cfg.bedPos.y, cfg.bedPos.z + cfg.bedPos.dz);
    assert.equal(isBedBlock(b1!.type), tid);
    assert.equal(isBedBlock(b2!.type), tid);
    assert.equal(b1?.protected, false);

    // Spawn floor is solid, head height is empty
    assert.ok(world.has(Math.floor(cfg.spawnPos.x), 0, Math.floor(cfg.spawnPos.z)));
    assert.equal(world.has(Math.floor(cfg.spawnPos.x), 1, Math.floor(cfg.spawnPos.z)), false);
    assert.equal(world.has(Math.floor(cfg.spawnPos.x), 2, Math.floor(cfg.spawnPos.z)), false);

    // Forge pad exists
    assert.equal(world.get(Math.floor(cfg.forgePos.x), 0, Math.floor(cfg.forgePos.z))?.type, 'gold_block');
  }
});

test('destroying a team bed removes both bed voxels and raycast hits placed blocks', () => {
  const world = new VoxelWorld();
  generateBedWarsWorld(world);

  assert.equal(world.destroyTeamBed('red'), 2);
  assert.equal(world.destroyTeamBed('red'), 0);

  // Placing a block works on empty air, fails on existing terrain
  assert.equal(world.canPlaceAt(0, 1, 20), true);
  world.set(0, 1, 20, 'wool_blue', false, 'blue');
  assert.equal(world.canPlaceAt(0, 1, 20), false);

  const hit = world.raycast(0.5, 1.5, 24.5, 0, 0, -1, 8);
  assert.ok(hit);
  assert.equal(hit.x, 0);
  assert.equal(hit.y, 1);
  assert.equal(hit.z, 20);
  assert.equal(hit.nz, 1);
});

test('shop purchases deduct currency and block duplicate tier downgrades', () => {
  let inv = DEFAULT_INVENTORY();
  inv.iron = 50;
  inv.gold = 20;
  inv.emerald = 10;

  // Buy wool
  let res = applyShopPurchase(inv, 'wool');
  assert.equal(res.ok, true);
  inv = res.inv;
  assert.equal(inv.iron, 46);
  assert.equal(inv.wool, 16);

  // Buy iron sword
  res = applyShopPurchase(inv, 'iron_sword');
  assert.equal(res.ok, true);
  inv = res.inv;
  assert.equal(inv.sword, 'iron');
  assert.equal(inv.gold, 13);

  // Cannot buy stone sword when owning iron sword
  res = applyShopPurchase(inv, 'stone_sword');
  assert.equal(res.ok, false);

  // Cannot buy obsidian without enough emeralds
  inv.emerald = 2;
  res = applyShopPurchase(inv, 'obsidian');
  assert.equal(res.ok, false);
});

test('team upgrades scale sword damage, protection, forge intervals, and break speed', () => {
  let inv = DEFAULT_INVENTORY();
  inv.diamond = 10;
  let upgrades = DEFAULT_UPGRADES();

  const u1 = applyTeamUpgrade(inv, upgrades, 'sharpness');
  assert.equal(u1.ok, true);
  inv = u1.inv;
  upgrades = u1.upgrades;

  const baseDmg = computeMeleeDamage('iron', DEFAULT_UPGRADES(), 'leather', DEFAULT_UPGRADES());
  const sharpDmg = computeMeleeDamage('iron', upgrades, 'leather', DEFAULT_UPGRADES());
  assert.ok(sharpDmg > baseDmg);

  const protUp = applyTeamUpgrade(inv, upgrades, 'protection');
  assert.equal(protUp.ok, true);
  const reducedDmg = computeMeleeDamage('iron', upgrades, 'iron', protUp.upgrades);
  assert.ok(reducedDmg < sharpDmg);

  // Break speed: shears shred wool, stone terrain is indestructible
  const bareWool = computeBreakTime('wool_red', 'none', false, DEFAULT_UPGRADES());
  const shearWool = computeBreakTime('wool_red', 'none', true, DEFAULT_UPGRADES());
  assert.ok(shearWool < bareWool);
  assert.equal(computeBreakTime('stone', 'diamond', true, upgrades), Infinity);

  // Forge upgrades enable emeralds at base
  assert.equal(getForgeIntervals(0).emeraldSec, null);
  assert.ok(getForgeIntervals(1).emeraldSec! > 0);
  assert.ok(getForgeIntervals(2).ironSec < getForgeIntervals(0).ironSec);
});

test('death reset keeps permanent armor and win/loss evaluation works', () => {
  const inv = DEFAULT_INVENTORY();
  inv.armor = 'diamond';
  inv.sword = 'diamond';
  inv.pickaxe = 'diamond';
  inv.gold = 12;

  const after = resetInventoryOnDeath(inv);
  assert.equal(after.armor, 'diamond');
  assert.equal(after.sword, 'wood');
  assert.equal(after.pickaxe, 'iron');
  assert.equal(after.gold, 0);

  const teams = TEAM_ORDER.map((id) => ({
    id,
    bedAlive: id === 'blue',
    aliveCount: id === 'blue' ? 1 : 0,
    totalMembers: 1,
    eliminated: id !== 'blue',
    upgrades: DEFAULT_UPGRADES(),
  }));
  assert.equal(evaluateMatchOutcome(teams, 'blue', false), 'victory');
  assert.equal(evaluateMatchOutcome(teams, 'blue', true), 'defeat');
  assert.equal(formatMatchTime(125), '2:05');
});

test('crosshair rayIntersectsAABB accurately hits and misses enemy hitboxes', () => {
  // Bot hitbox centered at (0, 1..2.8, -3)
  const hitCenter = rayIntersectsAABB(0, 2.0, 0, 0, 0, -1, -0.45, 1.0, -3.45, 0.45, 2.8, -2.55, 5.0);
  assert.ok(hitCenter !== null && Math.abs(hitCenter - 2.55) < 0.01);

  // Aiming slightly off to the side misses
  const missSide = rayIntersectsAABB(0, 2.0, 0, 0.6, 0, -1, -0.45, 1.0, -3.45, 0.45, 2.8, -2.55, 5.0);
  assert.equal(missSide, null);

  // Target behind camera misses
  const missBehind = rayIntersectsAABB(0, 2.0, 0, 0, 0, 1, -0.45, 1.0, -3.45, 0.45, 2.8, -2.55, 5.0);
  assert.equal(missBehind, null);

  // Target beyond maxDist misses
  const missFar = rayIntersectsAABB(0, 2.0, 0, 0, 0, -1, -0.45, 1.0, -8.45, 0.45, 2.8, -7.55, 5.0);
  assert.equal(missFar, null);
});

test('hasImmediateSupport protects crouch edges even above lower islands', () => {
  const world = new VoxelWorld();
  // Platform block at (0, 0, 20) and a lower platform far below at (0, -4, 19)
  world.set(0, 0, 20, 'stone', true);
  world.set(0, -4, 19, 'stone', true);

  assert.equal(world.hasImmediateSupport(0.5, 1.0, 20.5, 0.55), true);
  // Stepping to z = 19.8 has no immediate support within 0.55 drop despite the block at y=-4
  assert.equal(world.hasImmediateSupport(0.5, 1.0, 19.8, 0.55), false);
});

test('bridging places directly beneath void or 1 block in movement direction within 4.5 reach', () => {
  assert.equal(CROUCH_HEIGHT_DROP, 0.5);
  assert.equal(MAX_PLACE_REACH, 4.5);
  assert.equal(BRIDGE_PLACE_INTERVAL, 0.15);

  const world = new VoxelWorld();
  world.set(0, 0, 20, 'wool_blue', false, 'blue');

  // Standing on (0,0,20) crouching and moving backward toward -Z places (0,0,19)
  const targetBack = resolveBridgePlacementTarget({
    px: 0.5,
    py: 1.0,
    pz: 20.2,
    eyeHeight: 1.06,
    yaw: Math.PI, // looking +Z while stepping -Z
    pitch: -0.4,
    moveX: 0,
    moveZ: -3.0,
    crouching: true,
    playerHalfW: 0.3,
    playerHeight: 1.25,
    world,
  });
  assert.deepEqual(targetBack, { x: 0, y: 0, z: 19 });

  // Moving sideways (+X) places 1 block ahead in movement direction (1,0,20)
  const targetSide = resolveBridgePlacementTarget({
    px: 0.8,
    py: 1.0,
    pz: 20.5,
    eyeHeight: 1.06,
    yaw: 0,
    pitch: -0.3,
    moveX: 3.0,
    moveZ: 0,
    crouching: true,
    playerHalfW: 0.3,
    playerHeight: 1.25,
    world,
  });
  assert.deepEqual(targetSide, { x: 1, y: 0, z: 20 });

  // Standing directly over void places right beneath current cell (5,0,20)
  const targetVoid = resolveBridgePlacementTarget({
    px: 5.5,
    py: 1.0,
    pz: 20.5,
    eyeHeight: 1.06,
    yaw: 0,
    pitch: -0.1,
    moveX: 0,
    moveZ: -3.0,
    crouching: false,
    playerHalfW: 0.3,
    playerHeight: 1.25,
    world,
  });
  assert.deepEqual(targetVoid, { x: 5, y: 0, z: 20 });

  // Distant target fails reach limit of 4.5 blocks
  world.set(0, 1, 14, 'wool_blue', false, 'blue');
  const targetTooFar = resolveBlockPlacement({
    px: 0.5,
    py: 1.0,
    pz: 20.5,
    eyeHeight: 1.56,
    yaw: 0,
    pitch: 0,
    moveX: 0,
    moveZ: 0,
    crouching: false,
    playerHalfW: 0.3,
    playerHeight: 1.75,
    world,
  });
  assert.equal(targetTooFar, null);
});

test('sky fleet and pagoda citadel have solid structure AABBs, climbable 0.5 stairs, and open approaches', () => {
  const world = new VoxelWorld();
  generateBedWarsWorld(world);

  // Blue Sky-Ship (cx=-68, cz=0, bow=+X): hull parapet, mast pole, stern cabin wall, and shop counter block movement
  assert.equal(world.isBoxColliding(-68.3, 1.05, 5.5, -67.7, 2.75, 6.1), true); // starboard hull parapet
  assert.equal(world.isBoxColliding(-63.5, 1.5, -0.3, -62.9, 3.2, 0.3), true); // central mast pole
  assert.equal(world.isBoxColliding(-79.8, 2.05, -0.5, -79.2, 3.8, 0.5), true); // stern cabin back transom
  assert.equal(world.isBoxColliding(-69.5, 1.05, 4.3, -68.9, 2.8, 4.8), true); // shop stall counter

  // Blue bow ramp (+X = -54) & Center cardinal causeways remain open above deck
  assert.equal(world.isBoxColliding(-54.3, 1.05, -0.3, -53.7, 2.8, 0.3), false);
  assert.equal(world.isBoxColliding(-0.3, 1.05, 13.7, 0.3, 2.8, 14.3), false);
  assert.equal(world.isBoxColliding(-6.8, 2.05, -0.3, -6.2, 3.8, 0.3), false); // open West pagoda entrance

  // Center Pagoda pillars, corner walls, and dais balustrades are solid AABBs
  assert.equal(world.isBoxColliding(-6.8, 2.05, -6.8, -6.2, 3.8, -6.2), true); // corner pillar
  assert.equal(world.isBoxColliding(-6.7, 2.05, 4.5, -6.2, 3.8, 5.1), true); // corner wall
  assert.equal(world.isBoxColliding(-5.5, 2.05, 7.3, -4.9, 3.8, 7.9), true); // dais balustrade

  // 0.5-block Pagoda stair top at (0, z=9) is detected cleanly and headroom above 1.5 is unobstructed
  const stairTop = world.groundTopAtBox(-0.3, 8.7, 0.3, 9.3, 1.55);
  assert.equal(stairTop, 1.5);
  assert.equal(world.isBoxColliding(-0.3, 1.52, 8.7, 0.3, 3.25, 9.3), false);
});

