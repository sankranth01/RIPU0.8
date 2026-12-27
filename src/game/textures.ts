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

function makeCanvas(size = 32): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return { canvas, ctx };
}

function finalizeTexture(canvas: HTMLCanvasElement, maxAniso: number, isColor = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = Math.min(8, maxAniso || 1);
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
    valueNoise(x * 0.18, y * 0.18, seed) * 0.55 +
    valueNoise(x * 0.42, y * 0.42, seed + 13) * 0.3 +
    valueNoise(x * 0.85, y * 0.85, seed + 29) * 0.15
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
      const innerShadow = x === size - 2 || y === size - 2;
      const fbm = (fbmNoise(x, y, seed) * 2 - 1) * variance * 1.15;
      const grit = (r() * 2 - 1) * variance * 0.35;
      let mult = 1;
      if (edge) mult = 1 - borderDarken;
      else if (innerBevel && techSeam) mult = 1.1;
      else if (innerShadow && techSeam) mult = 0.9;
      const cr = Math.max(0, Math.min(255, Math.round((baseRgb[0] + fbm + grit) * mult)));
      const cg = Math.max(0, Math.min(255, Math.round((baseRgb[1] + fbm + grit) * mult)));
      const cb = Math.max(0, Math.min(255, Math.round((baseRgb[2] + fbm + grit) * mult)));
      ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
      ctx.fillRect(x, y, 1, 1);
    }
  }
}

export interface MaterialBank {
  blocks: Record<BlockType, THREE.MeshStandardMaterial | THREE.MeshStandardMaterial[]>;
  contactShadowTex: THREE.CanvasTexture;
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

  const trackMat = (mat: THREE.MeshStandardMaterial) => {
    mat.flatShading = true;
    createdMaterials.push(mat);
    return mat;
  };

  // Grass top with organic fBM patches & faceted blades
  const gTop = makeCanvas();
  drawNoisyBlock(gTop.ctx, [86, 174, 72], 26, 11, 0.08);
  const rG = seededRand(13);
  for (let i = 0; i < 42; i++) {
    gTop.ctx.fillStyle = rG() > 0.45 ? '#7ed960' : '#4a993d';
    gTop.ctx.fillRect(Math.floor(rG() * 29) + 1, Math.floor(rG() * 29) + 1, 2, 2);
  }
  const grassTopTex = trackTex(gTop.canvas);

  // Dirt with fBM soil strata
  const dirt = makeCanvas();
  drawNoisyBlock(dirt.ctx, [126, 88, 60], 24, 21, 0.08);
  for (let i = 0; i < 28; i++) {
    dirt.ctx.fillStyle = i % 2 === 0 ? '#5f402a' : '#966b49';
    dirt.ctx.fillRect((i * 11) % 28, (i * 7) % 28, 3, 2);
  }
  const dirtTex = trackTex(dirt.canvas);

  // Grass side
  const gSide = makeCanvas();
  drawNoisyBlock(gSide.ctx, [126, 88, 60], 20, 29, 0.08);
  for (let x = 0; x < 32; x++) {
    const drip = 5 + Math.round(fbmNoise(x * 1.4, 2, 31) * 5);
    for (let y = 0; y < drip; y++) {
      gSide.ctx.fillStyle = y === drip - 1 ? '#458a34' : (x + y) % 4 === 0 ? '#7ad45c' : '#56ae48';
      gSide.ctx.fillRect(x, y, 1, 1);
    }
  }
  const grassSideTex = trackTex(gSide.canvas);

  // Stone (brushed mech-alloy concrete plate with bevel seams)
  const stone = makeCanvas();
  drawNoisyBlock(stone.ctx, [132, 144, 160], 20, 37, 0.18, true);
  stone.ctx.fillStyle = 'rgba(20, 28, 42, 0.25)';
  stone.ctx.fillRect(0, 15, 32, 1);
  stone.ctx.fillRect(15, 0, 1, 32);
  stone.ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
  stone.ctx.fillRect(1, 16, 14, 1);
  stone.ctx.fillRect(17, 1, 14, 1);
  // Subtle corner bolts
  stone.ctx.fillStyle = '#536072';
  for (const [bx, by] of [
    [3, 3],
    [27, 3],
    [3, 27],
    [27, 27],
  ]) {
    stone.ctx.fillRect(bx, by, 2, 2);
  }
  const stoneTex = trackTex(stone.canvas);

  // Cobble (interlocking armored hex-style masonry)
  const cobble = makeCanvas();
  drawNoisyBlock(cobble.ctx, [126, 136, 150], 22, 43, 0.18, true);
  cobble.ctx.fillStyle = '#475161';
  cobble.ctx.fillRect(0, 10, 32, 1);
  cobble.ctx.fillRect(0, 21, 32, 1);
  cobble.ctx.fillRect(14, 0, 1, 10);
  cobble.ctx.fillRect(6, 11, 1, 10);
  cobble.ctx.fillRect(22, 11, 1, 10);
  cobble.ctx.fillRect(16, 22, 1, 10);
  const cobbleTex = trackTex(cobble.canvas);

  // Deepslate (dark gunmetal mech hull plating!)
  const deep = makeCanvas();
  drawNoisyBlock(deep.ctx, [56, 66, 84], 16, 53, 0.22, true);
  deep.ctx.fillStyle = '#1f2633';
  deep.ctx.fillRect(0, 15, 32, 2);
  deep.ctx.fillRect(15, 0, 2, 16);
  deep.ctx.fillStyle = '#6c7e9b';
  deep.ctx.fillRect(4, 4, 8, 2);
  deep.ctx.fillRect(20, 20, 8, 2);
  const deepTex = trackTex(deep.canvas);

  // Wood log (reinforced timber rib)
  const log = makeCanvas();
  drawNoisyBlock(log.ctx, [106, 72, 44], 18, 61, 0.12);
  for (let x = 4; x < 32; x += 6) {
    log.ctx.fillStyle = '#4c301a';
    log.ctx.fillRect(x, 0, 2, 32);
  }
  log.ctx.fillStyle = '#6b7280';
  log.ctx.fillRect(0, 14, 32, 3);
  const logTex = trackTex(log.canvas);

  // Oak Planks (composite ribbed decking)
  const planks = makeCanvas();
  drawNoisyBlock(planks.ctx, [180, 134, 78], 16, 71, 0.12, true);
  planks.ctx.fillStyle = '#6d4b26';
  for (let y = 7; y < 32; y += 8) planks.ctx.fillRect(0, y, 32, 1);
  planks.ctx.fillRect(16, 0, 1, 8);
  planks.ctx.fillRect(6, 8, 1, 8);
  planks.ctx.fillRect(24, 16, 1, 8);
  planks.ctx.fillRect(12, 24, 1, 8);
  const planksTex = trackTex(planks.canvas);

  // End Stone (ceramic composite armor plate)
  const endstone = makeCanvas();
  drawNoisyBlock(endstone.ctx, [218, 214, 168], 20, 83, 0.14, true);
  for (let i = 0; i < 32; i++) {
    endstone.ctx.fillStyle = i % 2 === 0 ? '#b7b382' : '#ece9c2';
    endstone.ctx.fillRect((i * 9) % 28 + 1, (i * 13) % 28 + 1, 3, 2);
  }
  const endstoneTex = trackTex(endstone.canvas);

  // Obsidian (dark crystalline carbon armor)
  const obsidian = makeCanvas();
  drawNoisyBlock(obsidian.ctx, [28, 20, 46], 14, 97, 0.2, true);
  const rO = seededRand(99);
  for (let i = 0; i < 34; i++) {
    obsidian.ctx.fillStyle = rO() > 0.45 ? '#6d44ad' : '#181028';
    obsidian.ctx.fillRect(Math.floor(rO() * 28) + 1, Math.floor(rO() * 28) + 1, 3, 2);
  }
  const obsidianTex = trackTex(obsidian.canvas);

  // Team mech composite wool blocks with subtle glowing seam accent feel
  const makeWool = (rgb: [number, number, number], seed: number) => {
    const c = makeCanvas();
    drawNoisyBlock(c.ctx, rgb, 16, seed, 0.16, true);
    c.ctx.fillStyle = 'rgba(255,255,255,0.16)';
    c.ctx.fillRect(4, 4, 24, 2);
    c.ctx.fillRect(4, 4, 2, 24);
    c.ctx.fillStyle = 'rgba(0,0,0,0.18)';
    c.ctx.fillRect(4, 26, 24, 2);
    c.ctx.fillRect(26, 4, 2, 24);
    return trackTex(c.canvas);
  };

  const woolRedTex = makeWool([224, 58, 64], 101);
  const woolBlueTex = makeWool([48, 124, 242], 103);
  const woolYellowTex = makeWool([236, 188, 36], 107);
  const woolGreenTex = makeWool([42, 198, 98], 109);

  // Forge plate (industrial reactor floor pad)
  const forge = makeCanvas();
  drawNoisyBlock(forge.ctx, [72, 78, 92], 14, 121, 0.22, true);
  forge.ctx.strokeStyle = '#f2c15a';
  forge.ctx.lineWidth = 3;
  forge.ctx.strokeRect(4, 4, 24, 24);
  forge.ctx.fillStyle = '#333a48';
  forge.ctx.fillRect(8, 8, 16, 16);
  forge.ctx.fillStyle = '#ffd56e';
  forge.ctx.fillRect(13, 13, 6, 6);
  const forgeTex = trackTex(forge.canvas);

  // Ore / Energy core shrine blocks (Gold, Diamond, Emerald)
  const makeGemBlock = (outer: string, mid: string, core: string, hi: string) => {
    const c = makeCanvas();
    c.ctx.fillStyle = outer;
    c.ctx.fillRect(0, 0, 32, 32);
    c.ctx.fillStyle = mid;
    c.ctx.fillRect(2, 2, 28, 28);
    c.ctx.fillStyle = core;
    c.ctx.fillRect(5, 5, 22, 22);
    c.ctx.fillStyle = hi;
    c.ctx.fillRect(7, 7, 10, 4);
    c.ctx.fillRect(7, 7, 4, 12);
    // Tech grid crossbar
    c.ctx.fillStyle = 'rgba(0,0,0,0.22)';
    c.ctx.fillRect(2, 15, 28, 2);
    c.ctx.fillRect(15, 2, 2, 28);
    return trackTex(c.canvas);
  };

  const goldBlockTex = makeGemBlock('#8c610d', '#d9a423', '#f7cf47', '#fff5b0');
  const diamondBlockTex = makeGemBlock('#136985', '#2ec4e8', '#7cf0ff', '#e0fbff');
  const emeraldBlockTex = makeGemBlock('#0f6333', '#22b862', '#52f295', '#d0ffe2');

  // Lantern (high-output glowing mech beacon)
  const lantern = makeCanvas();
  lantern.ctx.fillStyle = '#2d3340';
  lantern.ctx.fillRect(0, 0, 32, 32);
  lantern.ctx.fillStyle = '#ffcb6b';
  lantern.ctx.fillRect(4, 4, 24, 24);
  lantern.ctx.fillStyle = '#fff8dc';
  lantern.ctx.fillRect(8, 8, 16, 16);
  lantern.ctx.fillStyle = '#3b4252';
  lantern.ctx.fillRect(15, 4, 2, 24);
  lantern.ctx.fillRect(4, 15, 24, 2);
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

  const grassMat = [
    trackMat(new THREE.MeshStandardMaterial({ map: grassSideTex, roughness: 0.88, metalness: 0.04 })),
    trackMat(new THREE.MeshStandardMaterial({ map: grassSideTex, roughness: 0.88, metalness: 0.04 })),
    trackMat(new THREE.MeshStandardMaterial({ map: grassTopTex, roughness: 0.85, metalness: 0.04 })),
    trackMat(new THREE.MeshStandardMaterial({ map: dirtTex, roughness: 0.94, metalness: 0.0 })),
    trackMat(new THREE.MeshStandardMaterial({ map: grassSideTex, roughness: 0.88, metalness: 0.04 })),
    trackMat(new THREE.MeshStandardMaterial({ map: grassSideTex, roughness: 0.88, metalness: 0.04 })),
  ];

  const blocks: Record<BlockType, THREE.MeshStandardMaterial | THREE.MeshStandardMaterial[]> = {
    grass: grassMat,
    dirt: trackMat(new THREE.MeshStandardMaterial({ map: dirtTex, roughness: 0.94, metalness: 0.02 })),
    stone: trackMat(new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.62, metalness: 0.22 })),
    cobble: trackMat(new THREE.MeshStandardMaterial({ map: cobbleTex, roughness: 0.68, metalness: 0.2 })),
    deepslate: trackMat(new THREE.MeshStandardMaterial({ map: deepTex, roughness: 0.44, metalness: 0.55 })),
    wood_log: trackMat(new THREE.MeshStandardMaterial({ map: logTex, roughness: 0.78, metalness: 0.12 })),
    planks: trackMat(new THREE.MeshStandardMaterial({ map: planksTex, roughness: 0.74, metalness: 0.08 })),
    endstone: trackMat(new THREE.MeshStandardMaterial({ map: endstoneTex, roughness: 0.66, metalness: 0.15 })),
    obsidian: trackMat(
      new THREE.MeshStandardMaterial({
        map: obsidianTex,
        roughness: 0.25,
        metalness: 0.58,
        emissive: new THREE.Color(0x4c1d95),
        emissiveIntensity: 0.25,
      }),
    ),
    wool_red: trackMat(new THREE.MeshStandardMaterial({ map: woolRedTex, roughness: 0.56, metalness: 0.24 })),
    wool_blue: trackMat(new THREE.MeshStandardMaterial({ map: woolBlueTex, roughness: 0.56, metalness: 0.24 })),
    wool_yellow: trackMat(new THREE.MeshStandardMaterial({ map: woolYellowTex, roughness: 0.56, metalness: 0.24 })),
    wool_green: trackMat(new THREE.MeshStandardMaterial({ map: woolGreenTex, roughness: 0.56, metalness: 0.24 })),
    forge_plate: trackMat(
      new THREE.MeshStandardMaterial({
        map: forgeTex,
        roughness: 0.36,
        metalness: 0.72,
        emissive: new THREE.Color(0xd97706),
        emissiveIntensity: 0.22,
      }),
    ),
    gold_block: trackMat(
      new THREE.MeshStandardMaterial({
        map: goldBlockTex,
        roughness: 0.2,
        metalness: 0.88,
        emissive: new THREE.Color(0xf59e0b),
        emissiveIntensity: 0.42,
      }),
    ),
    diamond_block: trackMat(
      new THREE.MeshStandardMaterial({
        map: diamondBlockTex,
        roughness: 0.18,
        metalness: 0.45,
        emissive: new THREE.Color(0x0ea5e9),
        emissiveIntensity: 1.28,
      }),
    ),
    emerald_block: trackMat(
      new THREE.MeshStandardMaterial({
        map: emeraldBlockTex,
        roughness: 0.18,
        metalness: 0.42,
        emissive: new THREE.Color(0x10b981),
        emissiveIntensity: 1.32,
      }),
    ),
    glass_trim: trackMat(
      new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.5 }),
    ),
    lantern: trackMat(
      new THREE.MeshStandardMaterial({
        map: lanternTex,
        roughness: 0.25,
        metalness: 0.12,
        emissive: new THREE.Color(0xffb845),
        emissiveIntensity: 1.42,
      }),
    ),
    bed_red: trackMat(new THREE.MeshStandardMaterial({ map: woolRedTex, roughness: 0.5 })),
    bed_blue: trackMat(new THREE.MeshStandardMaterial({ map: woolBlueTex, roughness: 0.5 })),
    bed_yellow: trackMat(new THREE.MeshStandardMaterial({ map: woolYellowTex, roughness: 0.5 })),
    bed_green: trackMat(new THREE.MeshStandardMaterial({ map: woolGreenTex, roughness: 0.5 })),
  };

  return {
    blocks,
    contactShadowTex,
    dispose: () => {
      createdTextures.forEach((t) => t.dispose());
      createdMaterials.forEach((m) => m.dispose());
    },
  };
}
