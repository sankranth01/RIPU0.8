import * as THREE from 'three';
import { ArmorTier, ResourceType, SwordTier, TEAM_CONFIGS, TeamId } from './types';

export function buildSkyDome(): THREE.Mesh {
  const geo = new THREE.SphereGeometry(280, 24, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x1656b8) },
      midColor: { value: new THREE.Color(0x3f8fda) },
      horizonColor: { value: new THREE.Color(0xa6cff2) },
      bottomColor: { value: new THREE.Color(0x7fb4e5) },
      sunDir: { value: new THREE.Vector3(0.45, 0.72, 0.52).normalize() },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 bottomColor;
      uniform vec3 sunDir;
      varying vec3 vWorldDir;
      void main() {
        float h = vWorldDir.y;
        vec3 col;
        if (h >= 0.0) {
          float t1 = smoothstep(0.0, 0.25, h);
          float t2 = smoothstep(0.2, 0.9, h);
          col = mix(horizonColor, midColor, t1);
          col = mix(col, topColor, t2);
        } else {
          float tb = smoothstep(0.0, -0.65, h);
          col = mix(horizonColor, bottomColor, tb);
        }
        float sunDot = max(dot(normalize(vWorldDir), sunDir), 0.0);
        col += vec3(1.0, 0.94, 0.78) * pow(sunDot, 22.0) * 0.45;
        col += vec3(1.0, 0.98, 0.92) * smoothstep(0.996, 0.9985, sunDot) * 0.9;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return new THREE.Mesh(geo, mat);
}

/**
 * Composite low-poly mech Respawn Bed / Pod grounded at y = 0.
 */
export function buildBedModel(team: TeamId): THREE.Group {
  const cfg = TEAM_CONFIGS[team];
  const group = new THREE.Group();

  const hullMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.42, metalness: 0.65, flatShading: true });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.35, metalness: 0.72, flatShading: true });
  const blanketMat = new THREE.MeshStandardMaterial({
    color: cfg.hexInt,
    roughness: 0.38,
    metalness: 0.25,
    flatShading: true,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: cfg.hexInt,
    emissive: cfg.hexInt,
    emissiveIntensity: 1.45,
    roughness: 0.22,
    flatShading: true,
  });
  const pillowMat = new THREE.MeshStandardMaterial({
    color: 0xd8e2ee,
    roughness: 0.62,
    flatShading: true,
  });

  // Armored chassis plinth
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.22, 1.96), hullMat);
  base.position.set(0, 0.22, 0.5);
  base.castShadow = true;
  base.receiveShadow = true;
  group.add(base);

  // 4 corner mech stabilizer struts + glowing edge pips
  const legGeo = new THREE.CylinderGeometry(0.08, 0.12, 0.2, 6);
  const pipGeo = new THREE.BoxGeometry(0.12, 0.14, 0.12);
  for (const lx of [-0.42, 0.42]) {
    for (const lz of [-0.4, 1.4]) {
      const leg = new THREE.Mesh(legGeo, trimMat);
      leg.position.set(lx, 0.1, lz);
      group.add(leg);
      const pip = new THREE.Mesh(pipGeo, glowMat);
      pip.position.set(lx, 0.38, lz);
      group.add(pip);
    }
  }

  // Slanted headboard shield
  const head = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.34, 0.14), hullMat);
  head.position.set(0, 0.36, 1.42);
  head.castShadow = true;
  group.add(head);

  // Glowing reactor bar across headboard
  const accent = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.08, 0.17), glowMat);
  accent.position.set(0, 0.47, 1.42);
  group.add(accent);

  // Mattress deck
  const sheet = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.22, 1.72), pillowMat);
  sheet.position.set(0, 0.41, 0.46);
  sheet.receiveShadow = true;
  group.add(sheet);

  // Armored team canopy blanket with emissive energy seam
  const blanket = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.28, 1.32), blanketMat);
  blanket.position.set(0, 0.46, 0.16);
  blanket.castShadow = true;
  group.add(blanket);

  const seam = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.04, 1.24), glowMat);
  seam.position.set(0, 0.61, 0.16);
  group.add(seam);

  // Beveled low-poly pillow pad
  const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.18, 0.36), pillowMat);
  pillow.position.set(0, 0.58, 1.12);
  group.add(pillow);

  return group;
}

function makeSpriteLabel(text: string, subText: string, accentHex: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 72;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.fillRect(10, 8, 236, 56);
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 4;
  ctx.strokeRect(12, 10, 232, 52);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 28);

  ctx.fillStyle = accentHex;
  ctx.font = 'bold 16px "JetBrains Mono", monospace';
  ctx.fillText(subText, 128, 50);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.15, 0.6, 1);
  return sprite;
}

/**
 * Low-poly Mech Quartermaster / Forge Automaton NPC grounded at y = 0.
 */
export function buildNpcModel(kind: 'shop' | 'upgrade', team: TeamId, shadowTex: THREE.Texture): THREE.Group {
  const cfg = TEAM_CONFIGS[team];
  const group = new THREE.Group();

  // Contact shadow
  const sh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.85, 1.85),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.52 }),
  );
  sh.rotation.x = -Math.PI / 2;
  sh.position.y = 0.02;
  group.add(sh);

  const chassisMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.42, metalness: 0.68, flatShading: true });
  const accentColor = kind === 'shop' ? 0xf59e0b : 0x06b6d4;
  const armorMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.34, metalness: 0.58, flatShading: true });
  const trimMat = new THREE.MeshStandardMaterial({ color: cfg.hexInt, roughness: 0.4, metalness: 0.48, flatShading: true });
  const visorMat = new THREE.MeshStandardMaterial({
    color: kind === 'shop' ? 0xfef08a : 0x67e8f9,
    emissive: accentColor,
    emissiveIntensity: 2.1,
    roughness: 0.15,
    flatShading: true,
  });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.28, metalness: 0.85, flatShading: true });

  // Mech legs (chunky faceted cylinders)
  const legGeo = new THREE.BoxGeometry(0.24, 0.62, 0.3);
  for (const lx of [-0.17, 0.17]) {
    const leg = new THREE.Mesh(legGeo, chassisMat);
    leg.position.set(lx, 0.31, 0);
    leg.castShadow = true;
    group.add(leg);
  }

  // Armored chest chassis + shoulder pauldrons
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.72, 0.42), armorMat);
  torso.position.y = 0.96;
  torso.castShadow = true;
  group.add(torso);

  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), visorMat);
  core.position.set(0, 1.0, 0.23);
  group.add(core);

  for (const sx of [-0.46, 0.46]) {
    const pld = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.3, 0.44), trimMat);
    pld.position.set(sx, 1.24, 0);
    pld.rotation.z = sx < 0 ? 0.18 : -0.18;
    pld.castShadow = true;
    group.add(pld);
  }

  // Angular mech helmet with glowing visor slit
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.44, 0.48), chassisMat);
  head.position.y = 1.54;
  head.castShadow = true;
  group.add(head);

  const crest = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.56), trimMat);
  crest.position.set(0, 1.78, 0);
  group.add(crest);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.06), visorMat);
  visor.position.set(0, 1.55, 0.24);
  group.add(visor);

  // Futuristic counter or glowing forge anvil
  if (kind === 'shop') {
    const desk = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.68, 0.48), chassisMat);
    desk.position.set(0, 0.34, 0.66);
    desk.castShadow = true;
    group.add(desk);
    const deskStrip = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.07, 0.5), visorMat);
    deskStrip.position.set(0, 0.68, 0.66);
    group.add(deskStrip);
  } else {
    const anvilBase = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.26, 0.44), metalMat);
    anvilBase.position.set(0, 0.13, 0.66);
    const anvilNeck = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.2, 0.32), chassisMat);
    anvilNeck.position.set(0, 0.34, 0.66);
    const anvilTop = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.24, 0.5), metalMat);
    anvilTop.position.set(0, 0.54, 0.66);
    const plasmaBar = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.06, 0.16), visorMat);
    plasmaBar.position.set(0, 0.67, 0.66);
    group.add(anvilBase, anvilNeck, anvilTop, plasmaBar);
  }

  const label = makeSpriteLabel(
    kind === 'shop' ? 'ITEM SHOP' : 'UPGRADES',
    kind === 'shop' ? '[E] / [B] BUY' : '[F] DIAMONDS',
    kind === 'shop' ? '#fcd34d' : '#67e8f9',
  );
  label.position.set(0, 2.48, 0);
  group.add(label);

  return group;
}

export interface BotRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  armorChest: THREE.Mesh;
  armorHelm: THREE.Mesh;
  heldSword: THREE.Mesh;
  hpBarGroup: THREE.Group;
  hpBarFill: THREE.Mesh;
  hitFlashMats: THREE.MeshStandardMaterial[];
  shadowDisc: THREE.Mesh;
}

/**
 * Low-poly armored Mech Trooper bot rig with pauldrons, glowing visor, chest core, and thruster pack.
 */
export function buildBotModel(team: TeamId, name: string, shadowTex: THREE.Texture): BotRig {
  const cfg = TEAM_CONFIGS[team];
  const root = new THREE.Group();

  const shadowDisc = new THREE.Mesh(
    new THREE.PlaneGeometry(1.25, 1.25),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.45 }),
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.025;
  root.add(shadowDisc);

  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const teamMat = new THREE.MeshStandardMaterial({
    color: cfg.hexInt,
    roughness: 0.36,
    metalness: 0.48,
    flatShading: true,
  });
  const chassisMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.48,
    metalness: 0.65,
    flatShading: true,
  });
  const jointMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.55,
    metalness: 0.72,
    flatShading: true,
  });
  const armorMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.25,
    metalness: 0.82,
    flatShading: true,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: cfg.hexInt,
    emissive: cfg.hexInt,
    emissiveIntensity: 2.0,
    roughness: 0.15,
    flatShading: true,
  });
  const swordMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.65,
    roughness: 0.2,
    metalness: 0.75,
    flatShading: true,
  });
  const hitFlashMats = [teamMat, chassisMat, armorMat];

  // Chunky Mech Legs + armored boots
  const legGeo = new THREE.BoxGeometry(0.24, 0.56, 0.26);
  const bootGeo = new THREE.BoxGeometry(0.28, 0.16, 0.34);
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.16, 0.68, 0);
  const lLegMesh = new THREE.Mesh(legGeo, chassisMat);
  lLegMesh.position.y = -0.28;
  lLegMesh.castShadow = true;
  const lBoot = new THREE.Mesh(bootGeo, teamMat);
  lBoot.position.set(0, -0.6, -0.02);
  leftLeg.add(lLegMesh, lBoot);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.16, 0.68, 0);
  const rLegMesh = new THREE.Mesh(legGeo, chassisMat);
  rLegMesh.position.y = -0.28;
  rLegMesh.castShadow = true;
  const rBoot = new THREE.Mesh(bootGeo, teamMat);
  rBoot.position.set(0, -0.6, -0.02);
  rightLeg.add(rLegMesh, rBoot);
  bodyGroup.add(leftLeg, rightLeg);

  // Tapered Mech Torso + glowing chest core + twin jetpack thrusters
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.68, 0.36), teamMat);
  torso.position.y = 1.02;
  torso.castShadow = true;
  bodyGroup.add(torso);

  const chestCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), glowMat);
  chestCore.position.set(0, 1.08, -0.2);
  bodyGroup.add(chestCore);

  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.44, 0.2), jointMat);
  pack.position.set(0, 1.05, 0.25);
  pack.castShadow = true;
  bodyGroup.add(pack);
  for (const tx of [-0.14, 0.14]) {
    const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.12, 6), glowMat);
    vent.position.set(tx, 0.82, 0.26);
    bodyGroup.add(vent);
  }

  // Upgrade armor chestplate overlay
  const armorChest = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.52, 0.42), armorMat);
  armorChest.position.y = 1.06;
  armorChest.visible = false;
  bodyGroup.add(armorChest);

  // Low-poly Mech Helmet + fin crest + glowing visor facing -Z
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.4, 0.44), chassisMat);
  head.position.y = 1.56;
  head.castShadow = true;
  bodyGroup.add(head);

  const helmCrest = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.18, 0.48), teamMat);
  helmCrest.position.y = 1.82;
  bodyGroup.add(helmCrest);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.11, 0.05), glowMat);
  visor.position.set(0, 1.57, -0.22);
  bodyGroup.add(visor);

  const armorHelm = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.22, 0.5), armorMat);
  armorHelm.position.y = 1.72;
  armorHelm.visible = false;
  bodyGroup.add(armorHelm);

  // Articulated Mech Arms with angled shoulder pauldrons
  const armGeo = new THREE.BoxGeometry(0.2, 0.58, 0.22);
  const pldGeo = new THREE.BoxGeometry(0.28, 0.24, 0.34);

  const leftArm = new THREE.Group();
  leftArm.position.set(-0.42, 1.28, 0);
  const lPld = new THREE.Mesh(pldGeo, teamMat);
  lPld.position.set(-0.04, 0.06, 0);
  lPld.rotation.z = 0.22;
  lPld.castShadow = true;
  const lArmMesh = new THREE.Mesh(armGeo, chassisMat);
  lArmMesh.position.y = -0.28;
  lArmMesh.castShadow = true;
  leftArm.add(lPld, lArmMesh);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.42, 1.28, 0);
  const rPld = new THREE.Mesh(pldGeo, teamMat);
  rPld.position.set(0.04, 0.06, 0);
  rPld.rotation.z = -0.22;
  rPld.castShadow = true;
  const rArmMesh = new THREE.Mesh(armGeo, chassisMat);
  rArmMesh.position.y = -0.28;
  rArmMesh.castShadow = true;
  rightArm.add(rPld, rArmMesh);

  // Glowing Energy Blade held in right mech manipulator
  const heldSword = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.82, 0.14), swordMat);
  heldSword.position.set(0, -0.52, -0.28);
  heldSword.rotation.x = Math.PI * 0.36;
  rightArm.add(heldSword);

  bodyGroup.add(leftArm, rightArm);

  // Floating health bar group (billboards background and fill together)
  const hpBarGroup = new THREE.Group();
  hpBarGroup.position.set(0, 2.22, 0);
  const hpBg = new THREE.Mesh(
    new THREE.PlaneGeometry(0.95, 0.12),
    new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.DoubleSide }),
  );
  const hpBarFill = new THREE.Mesh(
    new THREE.PlaneGeometry(0.9, 0.08),
    new THREE.MeshBasicMaterial({ color: cfg.hexInt, side: THREE.DoubleSide }),
  );
  hpBarFill.position.set(0, 0, 0.015);
  hpBarGroup.add(hpBg, hpBarFill);
  root.add(hpBarGroup);

  const nameCanvas = document.createElement('canvas');
  nameCanvas.width = 256;
  nameCanvas.height = 48;
  const nctx = nameCanvas.getContext('2d')!;
  nctx.font = 'bold 26px "Plus Jakarta Sans", sans-serif';
  nctx.textAlign = 'center';
  nctx.textBaseline = 'middle';
  nctx.lineWidth = 6;
  nctx.strokeStyle = 'rgba(15, 23, 42, 0.9)';
  nctx.strokeText(name, 128, 24);
  nctx.fillStyle = cfg.accentHex;
  nctx.fillText(name, 128, 24);
  const nameTex = new THREE.CanvasTexture(nameCanvas);
  nameTex.colorSpace = THREE.SRGBColorSpace;
  const nameSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: nameTex, transparent: true }));
  nameSprite.scale.set(1.75, 0.32, 1);
  nameSprite.position.set(0, 2.45, 0);
  root.add(nameSprite);

  return {
    root,
    bodyGroup,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    armorChest,
    armorHelm,
    heldSword,
    hpBarGroup,
    hpBarFill,
    hitFlashMats,
    shadowDisc,
  };
}

export function applyArmorColorToBot(rig: BotRig, armor: ArmorTier, sword: SwordTier) {
  if (armor === 'leather') {
    rig.armorChest.visible = false;
    rig.armorHelm.visible = false;
  } else {
    rig.armorChest.visible = true;
    rig.armorHelm.visible = true;
    const mat = rig.armorChest.material as THREE.MeshStandardMaterial;
    if (armor === 'chain') mat.color.setHex(0x94a3b8);
    else if (armor === 'iron') mat.color.setHex(0xf1f5f9);
    else mat.color.setHex(0x38bdf8);
  }
  const sMat = rig.heldSword.material as THREE.MeshStandardMaterial;
  if (sword === 'wood') {
    sMat.color.setHex(0xc28a52);
    sMat.emissive.setHex(0x92400e);
    sMat.emissiveIntensity = 0.25;
  } else if (sword === 'stone') {
    sMat.color.setHex(0x94a3b8);
    sMat.emissive.setHex(0x475569);
    sMat.emissiveIntensity = 0.35;
  } else if (sword === 'iron') {
    sMat.color.setHex(0xf8fafc);
    sMat.emissive.setHex(0x93c5fd);
    sMat.emissiveIntensity = 0.75;
  } else {
    sMat.color.setHex(0x67e8f9);
    sMat.emissive.setHex(0x06b6d4);
    sMat.emissiveIntensity = 1.65;
  }
}

export function buildPickupMesh(type: ResourceType): THREE.Object3D {
  const g = new THREE.Group();
  if (type === 'iron' || type === 'gold') {
    const mat = new THREE.MeshStandardMaterial({
      color: type === 'iron' ? 0xe2e8f0 : 0xfacc15,
      roughness: type === 'iron' ? 0.22 : 0.16,
      metalness: 0.88,
      emissive: type === 'iron' ? 0x94a3b8 : 0xf59e0b,
      emissiveIntensity: type === 'iron' ? 0.45 : 0.95,
      flatShading: true,
    });
    const ingot = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.24), mat);
    g.add(ingot);
    const bevel = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 0.16), mat);
    bevel.position.y = 0.11;
    g.add(bevel);
  } else {
    const color = type === 'diamond' ? 0x38bdf8 : 0x10b981;
    const emissive = type === 'diamond' ? 0x0ea5e9 : 0x10b981;
    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.1,
      metalness: 0.35,
      emissive,
      emissiveIntensity: 1.6,
      flatShading: true,
    });
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), mat);
    gem.scale.y = 1.4;
    g.add(gem);
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.36, 0.03, 5, 10),
      new THREE.MeshBasicMaterial({ color }),
    );
    halo.rotation.x = Math.PI / 2;
    g.add(halo);
  }
  return g;
}

export interface ViewModelRig {
  root: THREE.Group;
  swordGroup: THREE.Group;
  swordBlade: THREE.Mesh;
  pickGroup: THREE.Group;
  pickHead: THREE.Mesh;
  blockGroup: THREE.Group;
  blockMesh: THREE.Mesh;
  appleGroup: THREE.Group;
  fireballGroup: THREE.Group;
  pearlGroup: THREE.Group;
  bowGroup: THREE.Group;
  stickGroup: THREE.Group;
}

export function buildFirstPersonViewModel(team: TeamId): ViewModelRig {
  const root = new THREE.Group();
  root.position.set(0.46, -0.38, -0.68);

  const gripMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.48, metalness: 0.72, flatShading: true });
  const teamGlow = TEAM_CONFIGS[team].hexInt;

  // Low-poly Mech Energy Blade angled crisply in lower-right
  const swordGroup = new THREE.Group();
  const hilt = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.21, 0.05), gripMat);
  const pommel = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.042, 0),
    new THREE.MeshStandardMaterial({ color: teamGlow, emissive: teamGlow, emissiveIntensity: 1.45, flatShading: true }),
  );
  pommel.position.y = -0.115;
  const guardMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.85, roughness: 0.24, flatShading: true });
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.048, 0.075), guardMat);
  guard.position.y = 0.098;
  const wingGeo = new THREE.BoxGeometry(0.075, 0.032, 0.068);
  const wingL = new THREE.Mesh(wingGeo, guardMat);
  wingL.position.set(-0.135, 0.125, 0);
  wingL.rotation.z = 0.45;
  const wingR = new THREE.Mesh(wingGeo, guardMat);
  wingR.position.set(0.135, 0.125, 0);
  wingR.rotation.z = -0.45;
  const guardCore = new THREE.Mesh(
    new THREE.BoxGeometry(0.072, 0.052, 0.09),
    new THREE.MeshStandardMaterial({ color: teamGlow, emissive: teamGlow, emissiveIntensity: 1.55, flatShading: true }),
  );
  guardCore.position.y = 0.098;
  const bladeMat = new THREE.MeshStandardMaterial({
    color: 0xc28a52,
    emissive: 0x92400e,
    emissiveIntensity: 0.35,
    roughness: 0.22,
    metalness: 0.65,
    flatShading: true,
  });
  const swordBlade = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.46, 0.036), bladeMat);
  swordBlade.position.y = 0.345;
  const bladeTip = new THREE.Mesh(new THREE.ConeGeometry(0.054, 0.13, 4), bladeMat);
  bladeTip.scale.set(1.2, 1, 0.46);
  bladeTip.rotation.y = Math.PI / 4;
  bladeTip.position.y = 0.64;
  const fuller = new THREE.Mesh(
    new THREE.BoxGeometry(0.018, 0.34, 0.044),
    new THREE.MeshStandardMaterial({ color: teamGlow, emissive: teamGlow, emissiveIntensity: 1.45, flatShading: true }),
  );
  fuller.position.y = 0.31;
  swordGroup.add(hilt, pommel, guard, wingL, wingR, guardCore, swordBlade, bladeTip, fuller);
  swordGroup.position.set(0.06, -0.06, -0.05);
  swordGroup.rotation.set(0.28, -0.52, 0.26);
  root.add(swordGroup);

  // Mech Plasma Pickaxe
  const pickGroup = new THREE.Group();
  const pShaft = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.56, 0.055), gripMat);
  const pickHead = new THREE.Mesh(
    new THREE.BoxGeometry(0.48, 0.095, 0.075),
    new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.35,
      roughness: 0.24,
      metalness: 0.8,
      flatShading: true,
    }),
  );
  pickHead.position.y = 0.26;
  pickGroup.add(pShaft, pickHead);
  pickGroup.rotation.set(0.12, -0.36, 0.1);
  pickGroup.visible = false;
  root.add(pickGroup);

  // Faceted mech building block
  const blockGroup = new THREE.Group();
  const blockMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.32, 0.32),
    new THREE.MeshStandardMaterial({ color: teamGlow, roughness: 0.48, metalness: 0.32, flatShading: true }),
  );
  blockGroup.rotation.set(0.22, 0.62, 0);
  blockGroup.position.set(0.02, 0.04, 0.05);
  blockGroup.add(blockMesh);
  blockGroup.visible = false;
  root.add(blockGroup);

  // Golden Reactor Cell (Golden Apple)
  const appleGroup = new THREE.Group();
  const apple = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.14, 0),
    new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      roughness: 0.2,
      metalness: 0.78,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.15,
      flatShading: true,
    }),
  );
  const stem = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.09, 0.04), gripMat);
  stem.position.y = 0.16;
  appleGroup.add(apple, stem);
  appleGroup.visible = false;
  root.add(appleGroup);

  // Plasma Fireball
  const fireballGroup = new THREE.Group();
  const fbCore = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.14, 0),
    new THREE.MeshStandardMaterial({
      color: 0xfb923c,
      emissive: 0xf97316,
      emissiveIntensity: 2.2,
      roughness: 0.2,
      flatShading: true,
    }),
  );
  fireballGroup.add(fbCore);
  fireballGroup.visible = false;
  root.add(fireballGroup);

  // Warp Core (Ender Pearl)
  const pearlGroup = new THREE.Group();
  const pearl = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.14, 0),
    new THREE.MeshStandardMaterial({
      color: 0x2dd4bf,
      emissive: 0x14b8a6,
      emissiveIntensity: 1.9,
      roughness: 0.15,
      metalness: 0.55,
      flatShading: true,
    }),
  );
  pearlGroup.add(pearl);
  pearlGroup.visible = false;
  root.add(pearlGroup);

  // Compound Mech Bow
  const bowGroup = new THREE.Group();
  const bowArc = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.032, 5, 10, Math.PI), gripMat);
  bowArc.rotation.z = -Math.PI / 2;
  const bowString = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.52, 0.015), new THREE.MeshBasicMaterial({ color: 0x7dd3fc }));
  bowString.position.x = -0.02;
  bowGroup.add(bowArc, bowString);
  bowGroup.rotation.set(0.1, -0.45, 0.1);
  bowGroup.visible = false;
  root.add(bowGroup);

  // Shock Baton (KB Stick)
  const stickGroup = new THREE.Group();
  const stick = new THREE.Mesh(
    new THREE.BoxGeometry(0.055, 0.66, 0.055),
    new THREE.MeshStandardMaterial({
      color: 0xc084fc,
      emissive: 0x9333ea,
      emissiveIntensity: 1.65,
      roughness: 0.3,
      metalness: 0.55,
      flatShading: true,
    }),
  );
  stickGroup.add(stick);
  stickGroup.rotation.set(0.18, -0.35, 0.1);
  stickGroup.visible = false;
  root.add(stickGroup);

  return {
    root,
    swordGroup,
    swordBlade,
    pickGroup,
    pickHead,
    blockGroup,
    blockMesh,
    appleGroup,
    fireballGroup,
    pearlGroup,
    bowGroup,
    stickGroup,
  };
}
