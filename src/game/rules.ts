import {
  ARMOR_REDUCTION,
  ArmorTier,
  BLOCK_BREAK_TIME,
  BlockType,
  Inventory,
  PickaxeTier,
  SWORD_DAMAGE,
  SHOP_ITEMS,
  SwordTier,
  TEAM_CONFIGS,
  TeamState,
  TeamUpgrades,
  UPGRADE_DEFS,
  UpgradeId,
} from './types';

const SWORD_RANK: Record<SwordTier, number> = {
  wood: 0,
  stone: 1,
  iron: 2,
  diamond: 3,
};

const PICK_RANK: Record<PickaxeTier, number> = {
  none: 0,
  wood: 1,
  stone: 2,
  iron: 3,
  diamond: 4,
};

const ARMOR_RANK: Record<ArmorTier, number> = {
  leather: 0,
  chain: 1,
  iron: 2,
  diamond: 3,
};

export function computeMeleeDamage(
  sword: SwordTier,
  attackerUpgrades: TeamUpgrades,
  defenderArmor: ArmorTier,
  defenderUpgrades: TeamUpgrades,
  isCrit = false,
): number {
  let dmg = SWORD_DAMAGE[sword];
  if (attackerUpgrades.sharpness > 0) dmg *= 1.25;
  if (isCrit) dmg *= 1.25;

  let reduction = ARMOR_REDUCTION[defenderArmor];
  if (defenderUpgrades.protection === 1) reduction += 0.15;
  if (defenderUpgrades.protection >= 2) reduction += 0.28;
  reduction = Math.min(0.8, reduction);

  return Math.max(0.5, Number((dmg * (1 - reduction)).toFixed(2)));
}

export function computeBreakTime(
  blockType: BlockType,
  pickaxe: PickaxeTier,
  hasShears: boolean,
  upgrades: TeamUpgrades,
): number {
  const base = BLOCK_BREAK_TIME[blockType];
  if (base >= 90) return Infinity; // indestructible terrain

  let speedMult = 1.0;
  const isWool = blockType.startsWith('wool_');
  const isStoneLike = blockType === 'endstone' || blockType === 'obsidian';

  if (isWool && hasShears) {
    speedMult = 3.2;
  } else if (isStoneLike) {
    if (pickaxe === 'diamond') speedMult = blockType === 'obsidian' ? 2.4 : 4.0;
    else if (pickaxe === 'iron') speedMult = blockType === 'obsidian' ? 1.15 : 2.8;
    else if (pickaxe === 'stone') speedMult = blockType === 'obsidian' ? 0.55 : 2.0;
    else if (pickaxe === 'wood') speedMult = blockType === 'obsidian' ? 0.35 : 1.5;
    else speedMult = blockType === 'obsidian' ? 0.18 : 0.65;
  } else if (blockType === 'planks') {
    if (pickaxe === 'diamond') speedMult = 1.5;
    else if (pickaxe === 'iron') speedMult = 1.3;
  }

  if (upgrades.haste > 0) speedMult *= 1.5;
  return base / speedMult;
}

export function canAffordShopItem(inv: Inventory, itemId: string): { ok: boolean; reason?: string } {
  const item = SHOP_ITEMS.find((i) => i.id === itemId);
  if (!item) return { ok: false, reason: 'Unknown item' };

  if (inv[item.costType] < item.cost) {
    return { ok: false, reason: `Need ${item.cost} ${item.costType}` };
  }

  if (item.id === 'stone_sword' && SWORD_RANK[inv.sword] >= SWORD_RANK.stone) return { ok: false, reason: 'Already owned' };
  if (item.id === 'iron_sword' && SWORD_RANK[inv.sword] >= SWORD_RANK.iron) return { ok: false, reason: 'Already owned' };
  if (item.id === 'diamond_sword' && SWORD_RANK[inv.sword] >= SWORD_RANK.diamond) return { ok: false, reason: 'Already owned' };

  if (item.id === 'chain_armor' && ARMOR_RANK[inv.armor] >= ARMOR_RANK.chain) return { ok: false, reason: 'Already owned' };
  if (item.id === 'iron_armor' && ARMOR_RANK[inv.armor] >= ARMOR_RANK.iron) return { ok: false, reason: 'Already owned' };
  if (item.id === 'diamond_armor' && ARMOR_RANK[inv.armor] >= ARMOR_RANK.diamond) return { ok: false, reason: 'Already owned' };

  if (item.id === 'wood_pickaxe' && PICK_RANK[inv.pickaxe] >= PICK_RANK.wood) return { ok: false, reason: 'Already owned' };
  if (item.id === 'iron_pickaxe' && PICK_RANK[inv.pickaxe] >= PICK_RANK.iron) return { ok: false, reason: 'Already owned' };
  if (item.id === 'diamond_pickaxe' && PICK_RANK[inv.pickaxe] >= PICK_RANK.diamond) return { ok: false, reason: 'Already owned' };

  if (item.id === 'shears' && inv.hasShears) return { ok: false, reason: 'Already owned' };
  if (item.id === 'bow' && inv.hasBow) return { ok: false, reason: 'Already owned' };
  if (item.id === 'kb_stick' && inv.hasKbStick) return { ok: false, reason: 'Already owned' };

  return { ok: true };
}

export function applyShopPurchase(inv: Inventory, itemId: string): { ok: boolean; inv: Inventory; reason?: string } {
  const check = canAffordShopItem(inv, itemId);
  if (!check.ok) return { ok: false, inv, reason: check.reason };

  const item = SHOP_ITEMS.find((i) => i.id === itemId)!;
  const next: Inventory = { ...inv };
  next[item.costType] -= item.cost;

  switch (item.id) {
    case 'wool':
      next.wool += item.amount;
      break;
    case 'planks':
      next.planks += item.amount;
      break;
    case 'endstone':
      next.endstone += item.amount;
      break;
    case 'obsidian':
      next.obsidian += item.amount;
      break;
    case 'stone_sword':
      next.sword = 'stone';
      break;
    case 'iron_sword':
      next.sword = 'iron';
      break;
    case 'diamond_sword':
      next.sword = 'diamond';
      break;
    case 'kb_stick':
      next.hasKbStick = true;
      break;
    case 'bow':
      next.hasBow = true;
      if (next.arrows < 8) next.arrows += 8;
      break;
    case 'arrows':
      next.arrows += item.amount;
      break;
    case 'chain_armor':
      next.armor = 'chain';
      break;
    case 'iron_armor':
      next.armor = 'iron';
      break;
    case 'diamond_armor':
      next.armor = 'diamond';
      break;
    case 'wood_pickaxe':
      next.pickaxe = 'wood';
      break;
    case 'iron_pickaxe':
      next.pickaxe = 'iron';
      break;
    case 'diamond_pickaxe':
      next.pickaxe = 'diamond';
      break;
    case 'shears':
      next.hasShears = true;
      break;
    case 'golden_apple':
      next.goldenApples += item.amount;
      break;
    case 'fireball':
      next.fireballs += item.amount;
      break;
    case 'ender_pearl':
      next.enderPearls += item.amount;
      break;
    case 'health_potion':
      next.healthPotions += item.amount;
      break;
  }

  return { ok: true, inv: next };
}

export function applyTeamUpgrade(
  inv: Inventory,
  upgrades: TeamUpgrades,
  upgradeId: UpgradeId,
): { ok: boolean; inv: Inventory; upgrades: TeamUpgrades; reason?: string } {
  const def = UPGRADE_DEFS.find((u) => u.id === upgradeId);
  if (!def) return { ok: false, inv, upgrades, reason: 'Unknown upgrade' };

  const curLevel = upgrades[upgradeId];
  if (curLevel >= def.maxLevel) return { ok: false, inv, upgrades, reason: 'Maxed' };

  const cost = def.costs[curLevel];
  if (inv.diamond < cost) return { ok: false, inv, upgrades, reason: `Need ${cost} diamond` };

  return {
    ok: true,
    inv: { ...inv, diamond: inv.diamond - cost },
    upgrades: { ...upgrades, [upgradeId]: curLevel + 1 },
  };
}

export function getForgeIntervals(forgeLevel: number): { ironSec: number; goldSec: number; emeraldSec: number | null } {
  if (forgeLevel >= 2) {
    return { ironSec: 0.7, goldSec: 2.6, emeraldSec: 12 };
  }
  if (forgeLevel === 1) {
    return { ironSec: 1.0, goldSec: 3.8, emeraldSec: 20 };
  }
  return { ironSec: 1.4, goldSec: 5.5, emeraldSec: null };
}

export function resetInventoryOnDeath(inv: Inventory): Inventory {
  // Authentic Bed Wars rule: keep permanent armor tier, pickaxe downgrade by 1, shears kept, reset sword to wood, drop resources
  const pickDown: Record<PickaxeTier, PickaxeTier> = {
    none: 'none',
    wood: 'wood',
    stone: 'wood',
    iron: 'stone',
    diamond: 'iron',
  };
  return {
    iron: Math.floor(inv.iron * 0.25), // keep small mercy stipend on respawn
    gold: 0,
    diamond: 0,
    emerald: 0,
    sword: 'wood',
    pickaxe: pickDown[inv.pickaxe],
    armor: inv.armor,
    hasShears: inv.hasShears,
    hasBow: false,
    hasKbStick: false,
    arrows: 0,
    wool: Math.max(8, Math.min(16, inv.wool)),
    planks: 0,
    endstone: 0,
    obsidian: 0,
    goldenApples: 0,
    fireballs: 0,
    enderPearls: 0,
    healthPotions: 0,
  };
}

export function evaluateMatchOutcome(
  teams: TeamState[],
  playerTeam: TeamState['id'],
  playerEliminated: boolean,
): 'ongoing' | 'victory' | 'defeat' {
  if (playerEliminated) return 'defeat';

  const myTeam = teams.find((t) => t.id === playerTeam);
  if (myTeam && myTeam.eliminated) return 'defeat';

  const remainingEnemies = teams.filter((t) => t.id !== playerTeam && !t.eliminated);
  if (remainingEnemies.length === 0) return 'victory';

  return 'ongoing';
}

export function totalBlocksInInventory(inv: Inventory): number {
  return inv.wool + inv.planks + inv.endstone + inv.obsidian;
}

export function getPlaceableBlockType(inv: Inventory, team: TeamState['id']): { block: BlockType; key: 'wool' | 'planks' | 'endstone' | 'obsidian' } | null {
  if (inv.wool > 0) return { block: TEAM_CONFIGS[team].woolBlock, key: 'wool' };
  if (inv.planks > 0) return { block: 'planks', key: 'planks' };
  if (inv.endstone > 0) return { block: 'endstone', key: 'endstone' };
  if (inv.obsidian > 0) return { block: 'obsidian', key: 'obsidian' };
  return null;
}

export function formatMatchTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}
