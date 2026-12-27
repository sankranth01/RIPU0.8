export type TeamId = 'red' | 'blue' | 'yellow' | 'green';

export type GameMode = 'squad' | 'solo';

export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export type ResourceType = 'iron' | 'gold' | 'diamond' | 'emerald';

export type BlockType =
  | 'grass'
  | 'dirt'
  | 'stone'
  | 'cobble'
  | 'deepslate'
  | 'wood_log'
  | 'planks'
  | 'endstone'
  | 'obsidian'
  | 'wool_red'
  | 'wool_blue'
  | 'wool_yellow'
  | 'wool_green'
  | 'forge_plate'
  | 'gold_block'
  | 'diamond_block'
  | 'emerald_block'
  | 'glass_trim'
  | 'lantern'
  | 'bed_red'
  | 'bed_blue'
  | 'bed_yellow'
  | 'bed_green';

export type SwordTier = 'wood' | 'stone' | 'iron' | 'diamond';
export type PickaxeTier = 'none' | 'wood' | 'stone' | 'iron' | 'diamond';
export type ArmorTier = 'leather' | 'chain' | 'iron' | 'diamond';

export type ShopCategory = 'blocks' | 'weapons' | 'armor' | 'tools' | 'utility' | 'upgrades';

export type UpgradeId = 'sharpness' | 'protection' | 'haste' | 'forge' | 'healPool';

export type BotRole = 'defender' | 'rusher' | 'collector';

export interface TeamConfig {
  id: TeamId;
  name: string;
  short: string;
  hex: string;
  hexInt: number;
  accentHex: string;
  woolBlock: BlockType;
  bedBlock: BlockType;
  islandCenter: { x: number; z: number };
  spawnPos: { x: number; y: number; z: number };
  spawnYaw: number; // radians; 0 = -Z, PI = +Z, -PI/2 = +X, PI/2 = -X
  bedPos: { x: number; y: number; z: number; dx: number; dz: number };
  forgePos: { x: number; y: number; z: number };
  shopNpcPos: { x: number; y: number; z: number; yaw: number };
  upgradeNpcPos: { x: number; y: number; z: number; yaw: number };
  bridgeDir: { x: number; z: number };
}

export interface TeamUpgrades {
  sharpness: number; // 0..1
  protection: number; // 0..2
  haste: number; // 0..1
  forge: number; // 0..2
  healPool: number; // 0..1
}

export interface TeamState {
  id: TeamId;
  bedAlive: boolean;
  aliveCount: number;
  totalMembers: number;
  eliminated: boolean;
  upgrades: TeamUpgrades;
}

export interface Inventory {
  iron: number;
  gold: number;
  diamond: number;
  emerald: number;
  sword: SwordTier;
  pickaxe: PickaxeTier;
  armor: ArmorTier;
  hasShears: boolean;
  hasBow: boolean;
  hasKbStick: boolean;
  arrows: number;
  wool: number;
  planks: number;
  endstone: number;
  obsidian: number;
  goldenApples: number;
  fireballs: number;
  enderPearls: number;
  healthPotions: number;
}

export interface ShopItem {
  id: string;
  name: string;
  category: Exclude<ShopCategory, 'upgrades'>;
  costType: ResourceType;
  cost: number;
  amount: number;
  role: string;
  icon: string;
}

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  maxLevel: number;
  costs: number[]; // in diamonds
  role: string;
  icon: string;
}

export interface HotbarSlotInfo {
  slot: number; // 1..8
  id: string;
  label: string;
  count: number | null;
  tier?: string;
  active: boolean;
}

export interface TargetInfo {
  kind: 'block' | 'bed' | 'enemy' | 'shop' | 'upgrade';
  label: string;
  progress: number; // 0..1 for mining or HP ratio
  color: string;
}

export interface KillFeedEvent {
  id: number;
  text: string;
  color: string;
  isBed?: boolean;
  timestamp: number;
}

export interface GameHudSnapshot {
  phase: GamePhase;
  mode: GameMode;
  matchTimeSec: number;
  hp: number;
  maxHp: number;
  absorptionHp: number;
  alive: boolean;
  respawnTimer: number;
  activeSlot: number;
  inventory: Inventory;
  teams: TeamState[];
  kills: number;
  finalKills: number;
  bedsBroken: number;
  damageTaken: number;
  bestWins: number;
  victory: boolean | null;
  eliminatedReason: string;
  shopOpen: boolean;
  scoreboardOpen: boolean;
  muted: boolean;
  sneaking: boolean;
  sprinting: boolean;
  pointerLocked: boolean;
  target: TargetInfo | null;
  banner: KillFeedEvent | null;
  recentKills: KillFeedEvent[];
  playerPos: { x: number; y: number; z: number };
  nearNpc: 'shop' | 'upgrade' | null;
  botSummary: Array<{
    id: string;
    name: string;
    team: TeamId;
    alive: boolean;
    kills: number;
    bedsBroken: number;
    isPlayer?: boolean;
  }>;
  damageFlash: number;
  hitMarker: boolean;
}

export const TEAM_ORDER: TeamId[] = ['red', 'blue', 'yellow', 'green'];

export const PLAYER_TEAM: TeamId = 'blue';

export const ISLAND_DIST = 120;
export const CENTER_HALF = 36; // 72x72 center island
export const CENTER_DAIS_HALF = 12; // 24x24 central dais
export const BASE_HALF = 22; // 44x44 surrounding base islands
export const DIAMOND_HALF = 7; // 14x14 diamond islands

export const TEAM_CONFIGS: Record<TeamId, TeamConfig> = {
  // Blue (Player team) on West (-X) island facing Center (+X)
  blue: {
    id: 'blue',
    name: 'Blue',
    short: 'B',
    hex: '#3b82f6',
    hexInt: 0x3b82f6,
    accentHex: '#93c5fd',
    woolBlock: 'wool_blue',
    bedBlock: 'bed_blue',
    islandCenter: { x: -ISLAND_DIST, z: 0 },
    spawnPos: { x: -ISLAND_DIST - 2, y: 1.01, z: 0 },
    spawnYaw: -Math.PI / 2, // facing East (+X) toward Center
    bedPos: { x: -ISLAND_DIST + 8, y: 1, z: 0, dx: -1, dz: 0 },
    forgePos: { x: -ISLAND_DIST - 14, y: 1, z: 0 },
    shopNpcPos: { x: -ISLAND_DIST - 3, y: 1, z: 12, yaw: Math.PI },
    upgradeNpcPos: { x: -ISLAND_DIST - 3, y: 1, z: -12, yaw: 0 },
    bridgeDir: { x: 1, z: 0 },
  },
  // Red on East (+X) island facing Center (-X)
  red: {
    id: 'red',
    name: 'Red',
    short: 'R',
    hex: '#ef4444',
    hexInt: 0xef4444,
    accentHex: '#fca5a5',
    woolBlock: 'wool_red',
    bedBlock: 'bed_red',
    islandCenter: { x: ISLAND_DIST, z: 0 },
    spawnPos: { x: ISLAND_DIST + 2, y: 1.01, z: 0 },
    spawnYaw: Math.PI / 2, // facing West (-X) toward Center
    bedPos: { x: ISLAND_DIST - 8, y: 1, z: 0, dx: 1, dz: 0 },
    forgePos: { x: ISLAND_DIST + 14, y: 1, z: 0 },
    shopNpcPos: { x: ISLAND_DIST + 3, y: 1, z: -12, yaw: 0 },
    upgradeNpcPos: { x: ISLAND_DIST + 3, y: 1, z: 12, yaw: Math.PI },
    bridgeDir: { x: -1, z: 0 },
  },
  // Yellow on North (-Z) island facing Center (+Z)
  yellow: {
    id: 'yellow',
    name: 'Yellow',
    short: 'Y',
    hex: '#eab308',
    hexInt: 0xeab308,
    accentHex: '#fde047',
    woolBlock: 'wool_yellow',
    bedBlock: 'bed_yellow',
    islandCenter: { x: 0, z: -ISLAND_DIST },
    spawnPos: { x: 0, y: 1.01, z: -ISLAND_DIST - 2 },
    spawnYaw: Math.PI, // facing South (+Z) toward Center
    bedPos: { x: 0, y: 1, z: -ISLAND_DIST + 8, dx: 0, dz: -1 },
    forgePos: { x: 0, y: 1, z: -ISLAND_DIST - 14 },
    shopNpcPos: { x: -12, y: 1, z: -ISLAND_DIST - 3, yaw: -Math.PI / 2 },
    upgradeNpcPos: { x: 12, y: 1, z: -ISLAND_DIST - 3, yaw: Math.PI / 2 },
    bridgeDir: { x: 0, z: 1 },
  },
  // Green on South (+Z) island facing Center (-Z)
  green: {
    id: 'green',
    name: 'Green',
    short: 'G',
    hex: '#22c55e',
    hexInt: 0x22c55e,
    accentHex: '#86efac',
    woolBlock: 'wool_green',
    bedBlock: 'bed_green',
    islandCenter: { x: 0, z: ISLAND_DIST },
    spawnPos: { x: 0, y: 1.01, z: ISLAND_DIST + 2 },
    spawnYaw: 0, // facing North (-Z) toward Center
    bedPos: { x: 0, y: 1, z: ISLAND_DIST - 8, dx: 0, dz: 1 },
    forgePos: { x: 0, y: 1, z: ISLAND_DIST + 14 },
    shopNpcPos: { x: 12, y: 1, z: ISLAND_DIST + 3, yaw: Math.PI / 2 },
    upgradeNpcPos: { x: -12, y: 1, z: ISLAND_DIST + 3, yaw: -Math.PI / 2 },
    bridgeDir: { x: 0, z: -1 },
  },
};

export const DIAMOND_ISLANDS = [
  { x: 74, z: 74 },
  { x: -74, z: 74 },
  { x: 74, z: -74 },
  { x: -74, z: -74 },
];

export const EMERALD_GENERATORS = [
  { x: 16.5, y: 1, z: 0.5 },
  { x: -15.5, y: 1, z: 0.5 },
  { x: 0.5, y: 1, z: 16.5 },
  { x: 0.5, y: 1, z: -15.5 },
];

export const BLOCK_BREAK_TIME: Record<BlockType, number> = {
  grass: 99,
  dirt: 99,
  stone: 99,
  cobble: 99,
  deepslate: 99,
  wood_log: 99,
  forge_plate: 99,
  gold_block: 99,
  diamond_block: 99,
  emerald_block: 99,
  glass_trim: 99,
  lantern: 99,
  wool_red: 0.45,
  wool_blue: 0.45,
  wool_yellow: 0.45,
  wool_green: 0.45,
  planks: 1.0,
  endstone: 1.8,
  obsidian: 5.2,
  bed_red: 0.9,
  bed_blue: 0.9,
  bed_yellow: 0.9,
  bed_green: 0.9,
};

export const SWORD_DAMAGE: Record<SwordTier, number> = {
  wood: 4,
  stone: 5.5,
  iron: 7,
  diamond: 9,
};

export const ARMOR_REDUCTION: Record<ArmorTier, number> = {
  leather: 0.08,
  chain: 0.24,
  iron: 0.38,
  diamond: 0.54,
};

export const SHOP_ITEMS: ShopItem[] = [
  // Blocks
  { id: 'wool', name: 'Team Wool', category: 'blocks', costType: 'iron', cost: 4, amount: 16, role: 'Fast bridge block', icon: 'wool' },
  { id: 'planks', name: 'Oak Planks', category: 'blocks', costType: 'gold', cost: 4, amount: 8, role: 'Sturdy bed cover', icon: 'planks' },
  { id: 'endstone', name: 'End Stone', category: 'blocks', costType: 'iron', cost: 24, amount: 12, role: 'Blast-resistant', icon: 'endstone' },
  { id: 'obsidian', name: 'Obsidian', category: 'blocks', costType: 'emerald', cost: 4, amount: 4, role: 'Ultimate defense', icon: 'obsidian' },
  // Weapons
  { id: 'stone_sword', name: 'Stone Sword', category: 'weapons', costType: 'iron', cost: 10, amount: 1, role: '5.5 melee damage', icon: 'sword_stone' },
  { id: 'iron_sword', name: 'Iron Sword', category: 'weapons', costType: 'gold', cost: 7, amount: 1, role: '7 melee damage', icon: 'sword_iron' },
  { id: 'diamond_sword', name: 'Diamond Sword', category: 'weapons', costType: 'emerald', cost: 4, amount: 1, role: '9 melee damage', icon: 'sword_diamond' },
  { id: 'kb_stick', name: 'KB Stick', category: 'weapons', costType: 'gold', cost: 5, amount: 1, role: 'High void knockback', icon: 'stick' },
  { id: 'bow', name: 'Bow', category: 'weapons', costType: 'gold', cost: 12, amount: 1, role: 'Ranged knockoff', icon: 'bow' },
  { id: 'arrows', name: 'Arrows', category: 'weapons', costType: 'gold', cost: 2, amount: 8, role: 'Ammo for bow', icon: 'arrow' },
  // Armor (permanent)
  { id: 'chain_armor', name: 'Chain Armor', category: 'armor', costType: 'iron', cost: 40, amount: 1, role: 'Permanent · 24% def', icon: 'armor_chain' },
  { id: 'iron_armor', name: 'Iron Armor', category: 'armor', costType: 'gold', cost: 12, amount: 1, role: 'Permanent · 38% def', icon: 'armor_iron' },
  { id: 'diamond_armor', name: 'Diamond Armor', category: 'armor', costType: 'emerald', cost: 6, amount: 1, role: 'Permanent · 54% def', icon: 'armor_diamond' },
  // Tools
  { id: 'wood_pickaxe', name: 'Wood Pickaxe', category: 'tools', costType: 'iron', cost: 10, amount: 1, role: 'Breaks End Stone', icon: 'pick_wood' },
  { id: 'iron_pickaxe', name: 'Iron Pickaxe', category: 'tools', costType: 'gold', cost: 3, amount: 1, role: 'Fast stone mining', icon: 'pick_iron' },
  { id: 'diamond_pickaxe', name: 'Diamond Pickaxe', category: 'tools', costType: 'gold', cost: 6, amount: 1, role: 'Breaks Obsidian', icon: 'pick_diamond' },
  { id: 'shears', name: 'Shears', category: 'tools', costType: 'iron', cost: 20, amount: 1, role: 'Instant wool shred', icon: 'shears' },
  // Utility
  { id: 'golden_apple', name: 'Golden Apple', category: 'utility', costType: 'gold', cost: 3, amount: 1, role: 'Heal +8 & shield', icon: 'apple' },
  { id: 'fireball', name: 'Fireball', category: 'utility', costType: 'iron', cost: 40, amount: 1, role: 'Blasts wool & foes', icon: 'fireball' },
  { id: 'ender_pearl', name: 'Ender Pearl', category: 'utility', costType: 'emerald', cost: 4, amount: 1, role: 'Teleport throw', icon: 'pearl' },
  { id: 'health_potion', name: 'Heal Potion', category: 'utility', costType: 'emerald', cost: 2, amount: 1, role: 'Instant full heal', icon: 'potion' },
];

export const UPGRADE_DEFS: UpgradeDef[] = [
  { id: 'sharpness', name: 'Sharpened Swords', maxLevel: 1, costs: [4], role: '+25% team melee damage', icon: 'sharpness' },
  { id: 'protection', name: 'Reinforced Armor', maxLevel: 2, costs: [2, 4], role: '+15% / +28% defense', icon: 'protection' },
  { id: 'haste', name: 'Maniac Miner', maxLevel: 1, costs: [2], role: '+50% mining speed', icon: 'haste' },
  { id: 'forge', name: 'Iron Forge', maxLevel: 2, costs: [2, 4], role: 'Faster Iron, Gold & Emerald', icon: 'forge' },
  { id: 'healPool', name: 'Heal Pool', maxLevel: 1, costs: [2], role: 'Regen HP at home base', icon: 'heal' },
];

export const DEFAULT_INVENTORY: () => Inventory = () => ({
  iron: 0,
  gold: 0,
  diamond: 0,
  emerald: 0,
  sword: 'wood',
  pickaxe: 'none',
  armor: 'leather',
  hasShears: false,
  hasBow: false,
  hasKbStick: false,
  arrows: 0,
  wool: 0,
  planks: 0,
  endstone: 0,
  obsidian: 0,
  goldenApples: 0,
  fireballs: 0,
  enderPearls: 0,
  healthPotions: 0,
});

export const DEFAULT_UPGRADES: () => TeamUpgrades = () => ({
  sharpness: 0,
  protection: 0,
  haste: 0,
  forge: 0,
  healPool: 0,
});
