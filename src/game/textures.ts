import * as THREE from 'three';
import { BlockType } from './types';

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function makeCanvas(size = 16): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return { canvas, ctx };
}

function finalizeTexture(canvas: HTMLCanvasElement, _maxAniso: number, isColor = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

function hashN(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hashN(ix, iy, seed);
  const b = hashN(ix + 1, iy, seed);
  const c = hashN(ix, iy + 1, seed);
  const d = hashN(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbmNoise(x: number, y: number, seed: number): number {
  return (
    valueNoise(x * 0.3, y * 0.3, seed) * 0.55 +
    valueNoise(x * 0.65, y * 0.65, seed + 13) * 0.3 +
    valueNoise(x * 1.2, y * 1.2, seed + 29) * 0.15
  );
}

function drawNoisyBlock(
  ctx: CanvasRenderingContext2D,
  baseRgb: [number, number, number],
  variance: number,
  seed: number,
  borderDarken = 0.14,
  techSeam = false,
) {
  const size = ctx.canvas.width;
  const r = seededRand(seed);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const edge = x === 0 || y === 0 || x === size - 1 || y === size - 1;
      const innerBevel = x === 1 || y === 1;
      const fbm = (fbmNoise(x, y, seed) * 2 - 1) * variance * 1.1;
      const grit = (r() * 2 - 1) * variance * 0.35;
      let mult = 1;
      if (edge) mult = 1 - borderDarken;
      else if (innerBevel && techSeam) mult = 1.08;
      const cr = Math.max(0, Math.min(255, Math.round((baseRgb[0] + fbm + grit) * mult)));
      const cg = Math.max(0, Math.min(255, Math.round((baseRgb[1] + fbm + grit) * mult)));
      const cb = Math.max(0, Math.min(255, Math.round((baseRgb[2] + fbm + grit) * mult)));
      ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
      ctx.fillRect(x, y, 1, 1);
    }
  }
}

export type BillboardKind =
  | 'pagoda'
  | 'ship_blue'
  | 'ship_red'
  | 'ship_yellow'
  | 'ship_green'
  | 'mast_blue'
  | 'mast_red'
  | 'mast_yellow'
  | 'mast_green'
  | 'pine'
  | 'crystal';

export interface MaterialBank {
  blocks: Record<BlockType, THREE.MeshLambertMaterial | THREE.MeshLambertMaterial[]>;
  textures: Record<string, THREE.CanvasTexture>;
  placedBlockMat: THREE.MeshLambertMaterial;
  tiledVertexMat: THREE.MeshLambertMaterial;
  emissiveVertexMat: THREE.MeshBasicMaterial;
  contactShadowTex: THREE.CanvasTexture;
  shadowDecalMat: THREE.MeshBasicMaterial;
  billboardMats: Record<BillboardKind, THREE.MeshBasicMaterial>;
  makeTiledMaterial: (texKey: string, repeatX: number, repeatY: number) => THREE.MeshLambertMaterial;
  dispose: () => void;
}

export function createMaterialBank(renderer: THREE.WebGLRenderer): MaterialBank {
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const createdTextures: THREE.Texture[] = [];
  const createdMaterials: THREE.Material[] = [];

  const trackTex = (canvas: HTMLCanvasElement, isColor = true) => {
    const t = finalizeTexture(canvas, maxAniso, isColor);
    createdTextures.push(t);
    return t;
  };

  const trackMat = (mat: THREE.MeshLambertMaterial) => {
    mat.flatShading = true;
    createdMaterials.push(mat);
    return mat;
  };

  // 16x16 Grass top with pixel turf tufts & subtle tile groove trim
  const gTop = makeCanvas(16);
  drawNoisyBlock(gTop.ctx, [86, 174, 72], 24, 11, 0.1);
  const rG = seededRand(13);
  for (let i = 0; i < 22; i++) {
    gTop.ctx.fillStyle = rG() > 0.42 ? '#84e064' : '#418f36';
    const gx = Math.floor(rG() * 14) + 1;
    const gy = Math.floor(rG() * 14) + 1;
    gTop.ctx.fillRect(gx, gy, 1, 1);
    if (i % 4 === 0 && gy > 1) {
      gTop.ctx.fillStyle = '#6ad152';
      gTop.ctx.fillRect(gx, gy - 1, 1, 1);
    }
  }
  gTop.ctx.fillStyle = 'rgba(20, 48, 20, 0.14)';
  gTop.ctx.fillRect(0, 15, 16, 1);
  gTop.ctx.fillRect(15, 0, 1, 16);
  const grassTopTex = trackTex(gTop.canvas);

  // 16x16 Dirt
  const dirt = makeCanvas(16);
  drawNoisyBlock(dirt.ctx, [126, 88, 60], 22, 21, 0.08);
  for (let i = 0; i < 12; i++) {
    dirt.ctx.fillStyle = i % 2 === 0 ? '#5f402a' : '#966b49';
    dirt.ctx.fillRect((i * 5) % 14, (i * 3) % 14, 2, 1);
  }
  const dirtTex = trackTex(dirt.canvas);

  // 16x16 Grass side
  const gSide = makeCanvas(16);
  drawNoisyBlock(gSide.ctx, [126, 88, 60], 18, 29, 0.08);
  for (let x = 0; x < 16; x++) {
    const drip = 3 + Math.round(fbmNoise(x * 1.4, 2, 31) * 3);
    for (let y = 0; y < drip; y++) {
      gSide.ctx.fillStyle = y === drip - 1 ? '#458a34' : (x + y) % 3 === 0 ? '#7ad45c' : '#56ae48';
      gSide.ctx.fillRect(x, y, 1, 1);
    }
  }
  const grassSideTex = trackTex(gSide.canvas);

  // 16x16 Stone
  const stone = makeCanvas(16);
  drawNoisyBlock(stone.ctx, [132, 144, 160], 18, 37, 0.16, true);
  stone.ctx.fillStyle = 'rgba(20, 28, 42, 0.25)';
  stone.ctx.fillRect(0, 7, 16, 1);
  stone.ctx.fillRect(7, 0, 1, 16);
  stone.ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  stone.ctx.fillRect(1, 8, 6, 1);
  stone.ctx.fillRect(8, 1, 7, 1);
  const stoneTex = trackTex(stone.canvas);

  // 16x16 Cobble
  const cobble = makeCanvas(16);
  drawNoisyBlock(cobble.ctx, [126, 136, 150], 20, 43, 0.16, true);
  cobble.ctx.fillStyle = '#475161';
  cobble.ctx.fillRect(0, 5, 16, 1);
  cobble.ctx.fillRect(0, 10, 16, 1);
  cobble.ctx.fillRect(7, 0, 1, 5);
  cobble.ctx.fillRect(3, 6, 1, 4);
  cobble.ctx.fillRect(11, 6, 1, 4);
  const cobbleTex = trackTex(cobble.canvas);

  // 16x16 Deepslate
  const deep = makeCanvas(16);
  drawNoisyBlock(deep.ctx, [56, 66, 84], 14, 53, 0.2, true);
  deep.ctx.fillStyle = '#1f2633';
  deep.ctx.fillRect(0, 7, 16, 1);
  deep.ctx.fillRect(7, 0, 1, 8);
  deep.ctx.fillStyle = '#6c7e9b';
  deep.ctx.fillRect(2, 2, 4, 1);
  deep.ctx.fillRect(10, 10, 4, 1);
  const deepTex = trackTex(deep.canvas);

  // 16x16 Wood log
  const log = makeCanvas(16);
  drawNoisyBlock(log.ctx, [106, 72, 44], 16, 61, 0.12);
  for (let x = 2; x < 16; x += 3) {
    log.ctx.fillStyle = '#4c301a';
    log.ctx.fillRect(x, 0, 1, 16);
  }
  const logTex = trackTex(log.canvas);

  // 16x16 Oak Planks
  const planks = makeCanvas(16);
  drawNoisyBlock(planks.ctx, [180, 134, 78], 14, 71, 0.12, true);
  planks.ctx.fillStyle = '#6d4b26';
  for (let y = 3; y < 16; y += 4) planks.ctx.fillRect(0, y, 16, 1);
  planks.ctx.fillRect(8, 0, 1, 4);
  planks.ctx.fillRect(3, 4, 1, 4);
  planks.ctx.fillRect(12, 8, 1, 4);
  const planksTex = trackTex(planks.canvas);

  // 16x16 End Stone
  const endstone = makeCanvas(16);
  drawNoisyBlock(endstone.ctx, [218, 214, 168], 18, 83, 0.14, true);
  const endstoneTex = trackTex(endstone.canvas);

  // 16x16 Obsidian
  const obsidian = makeCanvas(16);
  drawNoisyBlock(obsidian.ctx, [28, 20, 46], 12, 97, 0.18, true);
  const rO = seededRand(99);
  for (let i = 0; i < 14; i++) {
    obsidian.ctx.fillStyle = rO() > 0.45 ? '#6d44ad' : '#181028';
    obsidian.ctx.fillRect(Math.floor(rO() * 14) + 1, Math.floor(rO() * 14) + 1, 2, 1);
  }
  const obsidianTex = trackTex(obsidian.canvas);

  // 16x16 Neutral tintable block texture with crisp pixel groove/bevel trim for merged vertex-color geometry
  const neutralBlock = makeCanvas(16);
  drawNoisyBlock(neutralBlock.ctx, [234, 234, 234], 15, 111, 0.18, true);
  neutralBlock.ctx.fillStyle = 'rgba(255,255,255,0.24)';
  neutralBlock.ctx.fillRect(1, 1, 14, 1);
  neutralBlock.ctx.fillRect(1, 1, 1, 14);
  neutralBlock.ctx.fillStyle = 'rgba(0,0,0,0.22)';
  neutralBlock.ctx.fillRect(0, 7, 16, 1);
  neutralBlock.ctx.fillRect(7, 0, 1, 16);
  neutralBlock.ctx.fillRect(2, 14, 12, 1);
  neutralBlock.ctx.fillRect(14, 2, 1, 12);
  const neutralBlockTex = trackTex(neutralBlock.canvas);

  // 16x16 Team wools
  const makeWool = (rgb: [number, number, number], seed: number) => {
    const c = makeCanvas(16);
    drawNoisyBlock(c.ctx, rgb, 14, seed, 0.16, true);
    c.ctx.fillStyle = 'rgba(255,255,255,0.16)';
    c.ctx.fillRect(2, 2, 12, 1);
    c.ctx.fillRect(2, 2, 1, 12);
    c.ctx.fillStyle = 'rgba(0,0,0,0.18)';
    c.ctx.fillRect(2, 13, 12, 1);
    c.ctx.fillRect(13, 2, 1, 12);
    return trackTex(c.canvas);
  };

  const woolRedTex = makeWool([224, 58, 64], 101);
  const woolBlueTex = makeWool([48, 124, 242], 103);
  const woolYellowTex = makeWool([236, 188, 36], 107);
  const woolGreenTex = makeWool([42, 198, 98], 109);

  // 16x16 Forge plate
  const forge = makeCanvas(16);
  drawNoisyBlock(forge.ctx, [72, 78, 92], 12, 121, 0.2, true);
  forge.ctx.strokeStyle = '#f2c15a';
  forge.ctx.lineWidth = 2;
  forge.ctx.strokeRect(2, 2, 12, 12);
  forge.ctx.fillStyle = '#333a48';
  forge.ctx.fillRect(4, 4, 8, 8);
  forge.ctx.fillStyle = '#ffd56e';
  forge.ctx.fillRect(6, 6, 4, 4);
  const forgeTex = trackTex(forge.canvas);

  // 16x16 Ore / Energy core shrine blocks
  const makeGemBlock = (outer: string, mid: string, core: string, hi: string) => {
    const c = makeCanvas(16);
    c.ctx.fillStyle = outer;
    c.ctx.fillRect(0, 0, 16, 16);
    c.ctx.fillStyle = mid;
    c.ctx.fillRect(1, 1, 14, 14);
    c.ctx.fillStyle = core;
    c.ctx.fillRect(3, 3, 10, 10);
    c.ctx.fillStyle = hi;
    c.ctx.fillRect(4, 4, 5, 2);
    c.ctx.fillRect(4, 4, 2, 6);
    c.ctx.fillStyle = 'rgba(0,0,0,0.22)';
    c.ctx.fillRect(1, 7, 14, 1);
    c.ctx.fillRect(7, 1, 1, 14);
    return trackTex(c.canvas);
  };

  const goldBlockTex = makeGemBlock('#8c610d', '#d9a423', '#f7cf47', '#fff5b0');
  const diamondBlockTex = makeGemBlock('#136985', '#2ec4e8', '#7cf0ff', '#e0fbff');
  const emeraldBlockTex = makeGemBlock('#0f6333', '#22b862', '#52f295', '#d0ffe2');

  // 16x16 Lantern
  const lantern = makeCanvas(16);
  lantern.ctx.fillStyle = '#2d3340';
  lantern.ctx.fillRect(0, 0, 16, 16);
  lantern.ctx.fillStyle = '#ffcb6b';
  lantern.ctx.fillRect(2, 2, 12, 12);
  lantern.ctx.fillStyle = '#fff8dc';
  lantern.ctx.fillRect(4, 4, 8, 8);
  lantern.ctx.fillStyle = '#3b4252';
  lantern.ctx.fillRect(7, 2, 1, 12);
  lantern.ctx.fillRect(2, 7, 12, 1);
  const lanternTex = trackTex(lantern.canvas);

  // Soft contact shadow radial texture
  const shC = makeCanvas(64);
  const grad = shC.ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, 'rgba(10, 14, 28, 0.58)');
  grad.addColorStop(0.55, 'rgba(10, 14, 28, 0.28)');
  grad.addColorStop(1, 'rgba(10, 14, 28, 0)');
  shC.ctx.fillStyle = grad;
  shC.ctx.fillRect(0, 0, 64, 64);
  const contactShadowTex = new THREE.CanvasTexture(shC.canvas);
  createdTextures.push(contactShadowTex);

  const grassSideMat = trackMat(new THREE.MeshLambertMaterial({ map: grassSideTex }));
  const grassTopMat = trackMat(new THREE.MeshLambertMaterial({ map: grassTopTex }));
  const dirtMat = trackMat(new THREE.MeshLambertMaterial({ map: dirtTex }));
  const grassMat = [grassSideMat, grassSideMat, grassTopMat, dirtMat, grassSideMat, grassSideMat];

  const textures: Record<string, THREE.CanvasTexture> = {
    grass_top: grassTopTex,
    grass_side: grassSideTex,
    dirt: dirtTex,
    stone: stoneTex,
    cobble: cobbleTex,
    deepslate: deepTex,
    wood_log: logTex,
    planks: planksTex,
    endstone: endstoneTex,
    obsidian: obsidianTex,
    wool_red: woolRedTex,
    wool_blue: woolBlueTex,
    wool_yellow: woolYellowTex,
    wool_green: woolGreenTex,
    forge_plate: forgeTex,
    gold_block: goldBlockTex,
    diamond_block: diamondBlockTex,
    emerald_block: emeraldBlockTex,
    lantern: lanternTex,
  };

  const blocks: Record<BlockType, THREE.MeshLambertMaterial | THREE.MeshLambertMaterial[]> = {
    grass: grassMat,
    dirt: dirtMat,
    stone: trackMat(new THREE.MeshLambertMaterial({ map: stoneTex })),
    cobble: trackMat(new THREE.MeshLambertMaterial({ map: cobbleTex })),
    deepslate: trackMat(new THREE.MeshLambertMaterial({ map: deepTex })),
    wood_log: trackMat(new THREE.MeshLambertMaterial({ map: logTex })),
    planks: trackMat(new THREE.MeshLambertMaterial({ map: planksTex })),
    endstone: trackMat(new THREE.MeshLambertMaterial({ map: endstoneTex })),
    obsidian: trackMat(
      new THREE.MeshLambertMaterial({
        map: obsidianTex,
        emissive: 0x4c1d95,
        emissiveIntensity: 0.28,
      }),
    ),
    wool_red: trackMat(new THREE.MeshLambertMaterial({ map: woolRedTex })),
    wool_blue: trackMat(new THREE.MeshLambertMaterial({ map: woolBlueTex })),
    wool_yellow: trackMat(new THREE.MeshLambertMaterial({ map: woolYellowTex })),
    wool_green: trackMat(new THREE.MeshLambertMaterial({ map: woolGreenTex })),
    forge_plate: trackMat(
      new THREE.MeshLambertMaterial({
        map: forgeTex,
        emissive: 0xd97706,
        emissiveIntensity: 0.22,
      }),
    ),
    gold_block: trackMat(
      new THREE.MeshLambertMaterial({
        map: goldBlockTex,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.35,
      }),
    ),
    diamond_block: trackMat(
      new THREE.MeshLambertMaterial({
        map: diamondBlockTex,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.65,
      }),
    ),
    emerald_block: trackMat(
      new THREE.MeshLambertMaterial({
        map: emeraldBlockTex,
        emissive: 0x10b981,
        emissiveIntensity: 0.65,
      }),
    ),
    glass_trim: trackMat(
      new THREE.MeshLambertMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.5 }),
    ),
    lantern: trackMat(
      new THREE.MeshLambertMaterial({
        map: lanternTex,
        emissive: 0xffb845,
        emissiveIntensity: 0.85,
      }),
    ),
    bed_red: trackMat(new THREE.MeshLambertMaterial({ map: woolRedTex })),
    bed_blue: trackMat(new THREE.MeshLambertMaterial({ map: woolBlueTex })),
    bed_yellow: trackMat(new THREE.MeshLambertMaterial({ map: woolYellowTex })),
    bed_green: trackMat(new THREE.MeshLambertMaterial({ map: woolGreenTex })),
  };

  const placedBlockMat = trackMat(new THREE.MeshLambertMaterial({ map: neutralBlockTex }));
  const tiledVertexMat = trackMat(new THREE.MeshLambertMaterial({ map: neutralBlockTex, vertexColors: true }));
  const emissiveVertexMat = new THREE.MeshBasicMaterial({ map: neutralBlockTex, vertexColors: true });
  createdMaterials.push(emissiveVertexMat);

  const tiledMatCache = new Map<string, THREE.MeshLambertMaterial>();
  const makeTiledMaterial = (texKey: string, repeatX: number, repeatY: number): THREE.MeshLambertMaterial => {
    const cacheKey = `${texKey}_${repeatX}_${repeatY}`;
    const existing = tiledMatCache.get(cacheKey);
    if (existing) return existing;

    const base = textures[texKey] ?? stoneTex;
    const cloned = new THREE.CanvasTexture(base.image as HTMLCanvasElement);
    cloned.magFilter = THREE.NearestFilter;
    cloned.minFilter = THREE.NearestFilter;
    cloned.generateMipmaps = false;
    cloned.wrapS = THREE.RepeatWrapping;
    cloned.wrapT = THREE.RepeatWrapping;
    cloned.colorSpace = THREE.SRGBColorSpace;
    cloned.repeat.set(repeatX, repeatY);
    cloned.needsUpdate = true;
    createdTextures.push(cloned);
    const mat = trackMat(new THREE.MeshLambertMaterial({ map: cloned }));
    tiledMatCache.set(cacheKey, mat);
    return mat;
  };

  const shadowDecalMat = new THREE.MeshBasicMaterial({
    map: contactShadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.48,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  createdMaterials.push(shadowDecalMat);

  // Pre-rendered 2D pixel-art billboard impostor sprites (NearestFilter, generateMipmaps=false, depthWrite=false + alphaTest to prevent Z-fighting/flicker)
  const makeBillboardTex = (w: number, h: number, paint: (ctx: CanvasRenderingContext2D) => void) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    paint(ctx);
    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    createdTextures.push(tex);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      alphaTest: 0.45,
      transparent: false,
      depthWrite: false,
      side: THREE.FrontSide,
    });
    createdMaterials.push(mat);
    return mat;
  };

  // 1. Center Multi-Tiered Sky Citadel Pagoda sprite (64x80)
  const pagodaBbMat = makeBillboardTex(64, 80, (ctx) => {
    // Tier 1 support pillars & open entrance arch
    ctx.fillStyle = '#5c3a22';
    ctx.fillRect(11, 56, 6, 24);
    ctx.fillRect(47, 56, 6, 24);
    ctx.fillRect(20, 56, 4, 24);
    ctx.fillRect(40, 56, 4, 24);
    // Dark-purple/gold portal core inside doorway
    ctx.fillStyle = '#2a1647';
    ctx.fillRect(26, 60, 12, 20);
    ctx.fillStyle = '#34d399';
    ctx.fillRect(29, 63, 6, 15);
    ctx.fillStyle = '#a7f3d0';
    ctx.fillRect(30, 65, 3, 8);
    // Tier 1 overhanging dark-wood & gold roof with upturned corner eaves
    ctx.fillStyle = '#3f2616';
    ctx.fillRect(5, 50, 54, 7);
    ctx.fillStyle = '#75492b';
    ctx.fillRect(8, 47, 48, 5);
    ctx.fillStyle = '#e5b235';
    ctx.fillRect(3, 47, 5, 4); // left upturned eave
    ctx.fillRect(56, 47, 5, 4); // right upturned eave
    ctx.fillRect(6, 54, 52, 2);

    // Tier 2 balcony railings & keep wall
    ctx.fillStyle = '#8c6239';
    ctx.fillRect(13, 41, 38, 6);
    ctx.fillStyle = '#d9a423';
    ctx.fillRect(13, 41, 38, 1);
    ctx.fillStyle = '#5c2b29';
    ctx.fillRect(17, 32, 30, 10);
    ctx.fillStyle = '#ffcb6b';
    ctx.fillRect(24, 34, 4, 5);
    ctx.fillRect(36, 34, 4, 5);
    // Tier 2 upturned roof
    ctx.fillStyle = '#3f2616';
    ctx.fillRect(10, 27, 44, 6);
    ctx.fillStyle = '#75492b';
    ctx.fillRect(14, 24, 36, 4);
    ctx.fillStyle = '#e5b235';
    ctx.fillRect(8, 24, 4, 4);
    ctx.fillRect(52, 24, 4, 4);

    // Tier 3 upper sanctum & golden roof + spire ornament
    ctx.fillStyle = '#5c2b29';
    ctx.fillRect(22, 16, 20, 8);
    ctx.fillStyle = '#3f2616';
    ctx.fillRect(17, 12, 30, 5);
    ctx.fillStyle = '#e5b235';
    ctx.fillRect(15, 10, 3, 3);
    ctx.fillRect(46, 10, 3, 3);
    ctx.fillStyle = '#f7cf47';
    ctx.fillRect(24, 8, 16, 4);
    ctx.fillRect(30, 1, 4, 8);
    ctx.fillStyle = '#fff5b0';
    ctx.fillRect(31, 0, 2, 4);

    // Tall vertical yellow/white/gold striped banner on right side
    ctx.fillStyle = '#75492b';
    ctx.fillRect(49, 28, 9, 2);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(51, 30, 6, 34);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(53, 30, 2, 34);
    ctx.fillStyle = '#d97706';
    for (let y = 35; y < 64; y += 8) ctx.fillRect(51, y, 6, 2);
  });

  // 2. Team Sky-Ship Galleon Hull + Sail + Terrace silhouette (64x56)
  const makeShipBb = (sailMain: string, sailHi: string, sailShade: string) =>
    makeBillboardTex(64, 56, (ctx) => {
      // Stepped floating-island underside cliffs (dirt + pale sand + stone + deepslate keel)
      ctx.fillStyle = '#d8cfa4';
      ctx.fillRect(6, 39, 52, 3);
      ctx.fillStyle = '#7e583c';
      ctx.fillRect(10, 42, 44, 4);
      ctx.fillStyle = '#647287';
      ctx.fillRect(17, 46, 30, 5);
      ctx.fillStyle = '#384254';
      ctx.fillRect(25, 51, 14, 5);

      // Grass rim & wooden plank hull
      ctx.fillStyle = '#56ae48';
      ctx.fillRect(5, 36, 54, 3);
      ctx.fillStyle = '#8b5a2b';
      ctx.fillRect(9, 32, 46, 6);
      ctx.fillStyle = '#b4864e';
      ctx.fillRect(11, 33, 42, 2);
      // Stern cabin at left & bow ramp at right
      ctx.fillStyle = '#6e4523';
      ctx.fillRect(10, 24, 14, 9);
      ctx.fillStyle = sailMain;
      ctx.fillRect(10, 22, 14, 3);
      ctx.fillStyle = '#e5b235';
      ctx.fillRect(10, 21, 14, 1);

      // Central wooden mast & crossbeam
      ctx.fillStyle = '#5c3a21';
      ctx.fillRect(32, 4, 4, 29);
      ctx.fillRect(20, 10, 28, 2);

      // Blocky team-colored sail
      ctx.fillStyle = sailShade;
      ctx.fillRect(22, 12, 24, 16);
      ctx.fillStyle = sailMain;
      ctx.fillRect(23, 12, 21, 14);
      ctx.fillStyle = sailHi;
      ctx.fillRect(28, 12, 7, 14);
      // Top pennant
      ctx.fillStyle = '#facc15';
      ctx.fillRect(32, 2, 7, 3);
    });

  // 3. Mid-range Sky-Ship Mast & Team Sail billboard (48x64)
  const makeMastBb = (sailMain: string, sailHi: string, sailShade: string) =>
    makeBillboardTex(48, 64, (ctx) => {
      // Mast pole & crow's nest
      ctx.fillStyle = '#4c301a';
      ctx.fillRect(21, 5, 6, 59);
      ctx.fillStyle = '#8a5a32';
      ctx.fillRect(22, 6, 3, 58);
      ctx.fillStyle = '#b4864e';
      ctx.fillRect(18, 15, 12, 4);
      // Horizontal crossbeam
      ctx.fillStyle = '#5c3a21';
      ctx.fillRect(5, 18, 38, 3);
      // Blocky team-colored billowing sail
      ctx.fillStyle = sailShade;
      ctx.fillRect(7, 21, 34, 28);
      ctx.fillStyle = sailMain;
      ctx.fillRect(8, 21, 31, 26);
      ctx.fillStyle = sailHi;
      ctx.fillRect(18, 21, 10, 26);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(8, 21, 32, 2);
      ctx.fillRect(8, 44, 32, 2);
      // Pennant at peak
      ctx.fillStyle = sailMain;
      ctx.fillRect(25, 2, 12, 5);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(23, 0, 3, 5);
    });

  // 4. Tall layered blocky pine tree sprite (40x64)
  const pineBbMat = makeBillboardTex(40, 64, (ctx) => {
    ctx.fillStyle = '#4b311c';
    ctx.fillRect(17, 40, 6, 24);
    ctx.fillStyle = '#6e4a2b';
    ctx.fillRect(18, 40, 2, 24);
    // 4 stacked conical pine foliage tiers
    ctx.fillStyle = '#1b4f26';
    ctx.fillRect(4, 35, 32, 10);
    ctx.fillRect(7, 25, 26, 11);
    ctx.fillRect(10, 15, 20, 11);
    ctx.fillRect(14, 5, 12, 11);
    ctx.fillStyle = '#2d7539';
    ctx.fillRect(6, 36, 24, 7);
    ctx.fillRect(9, 26, 19, 8);
    ctx.fillRect(12, 16, 14, 8);
    ctx.fillRect(15, 6, 8, 8);
    ctx.fillStyle = '#4da855';
    ctx.fillRect(16, 2, 8, 5);
    ctx.fillRect(18, 0, 4, 3);
  });

  // 5. Glowing Sky Crystal Cluster sprite (36x44)
  const crystalBbMat = makeBillboardTex(36, 44, (ctx) => {
    // Stone base
    ctx.fillStyle = '#384254';
    ctx.fillRect(6, 32, 24, 12);
    ctx.fillStyle = '#647287';
    ctx.fillRect(8, 33, 18, 6);
    // Jagged cyan/emerald crystal shards
    ctx.fillStyle = '#0ea5e9';
    ctx.fillRect(14, 4, 8, 30);
    ctx.fillRect(7, 15, 6, 19);
    ctx.fillRect(23, 12, 6, 22);
    ctx.fillStyle = '#67e8f9';
    ctx.fillRect(15, 6, 5, 24);
    ctx.fillRect(8, 17, 3, 14);
    ctx.fillRect(24, 14, 3, 16);
    ctx.fillStyle = '#e0fbff';
    ctx.fillRect(16, 7, 2, 10);
  });

  return {
    blocks,
    textures,
    placedBlockMat,
    tiledVertexMat,
    emissiveVertexMat,
    contactShadowTex,
    shadowDecalMat,
    billboardMats: {
      pagoda: pagodaBbMat,
      ship_blue: makeShipBb('#3b82f6', '#93c5fd', '#1d4ed8'),
      ship_red: makeShipBb('#ef4444', '#fca5a5', '#b91c1c'),
      ship_yellow: makeShipBb('#eab308', '#fef08a', '#a16207'),
      ship_green: makeShipBb('#22c55e', '#86efac', '#15803d'),
      mast_blue: makeMastBb('#3b82f6', '#93c5fd', '#1d4ed8'),
      mast_red: makeMastBb('#ef4444', '#fca5a5', '#b91c1c'),
      mast_yellow: makeMastBb('#eab308', '#fef08a', '#a16207'),
      mast_green: makeMastBb('#22c55e', '#86efac', '#15803d'),
      pine: pineBbMat,
      crystal: crystalBbMat,
    },
    makeTiledMaterial,
    dispose: () => {
      createdTextures.forEach((t) => t.dispose());
      createdMaterials.forEach((m) => m.dispose());
    },
  };
}
