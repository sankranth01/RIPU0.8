import { HudControlId, HudElementLayout, HudLayoutMap } from './sandboxSettings';

export interface HudControlSpec {
  id: HudControlId;
  label: string;
  width: number;
  height: number;
}

export const HUD_CONTROL_SPECS: Record<HudControlId, HudControlSpec> = {
  joystick: { id: 'joystick', label: 'Joystick', width: 130, height: 130 },
  jump: { id: 'jump', label: 'Jump', width: 76, height: 76 },
  hit: { id: 'hit', label: 'Hit', width: 68, height: 68 },
  place: { id: 'place', label: 'Place', width: 64, height: 64 },
  crouch: { id: 'crouch', label: 'Crouch', width: 64, height: 64 },
  cam: { id: 'cam', label: 'Cam', width: 56, height: 56 },
  break: { id: 'break', label: 'Break', width: 56, height: 56 },
};

export const HUD_SAFE_INSETS = {
  x: 12,
  top: 56,
  bottom: 12,
} as const;

export function clampNum(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.min(max, Math.max(min, v));
}

export function clampControlCenterPx(
  xPx: number,
  yPx: number,
  width: number,
  height: number,
  effectiveScale: number,
  vw: number,
  vh: number,
): { x: number; y: number } {
  const halfW = (width * effectiveScale) / 2;
  const halfH = (height * effectiveScale) / 2;
  const minX = HUD_SAFE_INSETS.x + halfW;
  const maxX = vw - HUD_SAFE_INSETS.x - halfW;
  const minY = HUD_SAFE_INSETS.top + halfH;
  const maxY = vh - HUD_SAFE_INSETS.bottom - halfH;

  const x = minX <= maxX ? clampNum(xPx, minX, maxX) : vw / 2;
  const y = minY <= maxY ? clampNum(yPx, minY, maxY) : vh / 2;
  return { x, y };
}

export function getDefaultControlCenterPx(
  id: HudControlId,
  vw: number,
  vh: number,
  leftHanded: boolean,
  globalScale: number,
  joystickGlobalScale: number,
): { x: number; y: number } {
  const s = clampNum(globalScale, 0.7, 1.4);
  const js = clampNum(joystickGlobalScale, 0.7, 1.4);
  const edgePad = 16;
  const gap = 10 * s;

  const jumpW = HUD_CONTROL_SPECS.jump.width * s;
  const jumpH = HUD_CONTROL_SPECS.jump.height * s;
  const hitW = HUD_CONTROL_SPECS.hit.width * s;
  const placeH = HUD_CONTROL_SPECS.place.height * s;
  const camH = HUD_CONTROL_SPECS.cam.height * s;

  const jumpCxRight = vw - edgePad - jumpW / 2;
  const jumpCy = vh - edgePad - jumpH / 2;
  const hitCxRight = jumpCxRight - jumpW / 2 - gap - hitW / 2;
  const hitCy = vh - edgePad - (HUD_CONTROL_SPECS.hit.height * s) / 2;
  const row2Cy = jumpCy - jumpH / 2 - gap - placeH / 2;
  const row3Cy = row2Cy - placeH / 2 - gap - camH / 2;
  const joyCxLeft = edgePad + (HUD_CONTROL_SPECS.joystick.width * js) / 2;
  const joyCy = vh - edgePad - (HUD_CONTROL_SPECS.joystick.height * js) / 2;

  let rawX = jumpCxRight;
  let rawY = jumpCy;

  switch (id) {
    case 'joystick':
      rawX = leftHanded ? vw - joyCxLeft : joyCxLeft;
      rawY = joyCy;
      break;
    case 'jump':
      rawX = leftHanded ? vw - jumpCxRight : jumpCxRight;
      rawY = jumpCy;
      break;
    case 'hit':
      rawX = leftHanded ? vw - hitCxRight : hitCxRight;
      rawY = hitCy;
      break;
    case 'crouch':
      rawX = leftHanded ? vw - jumpCxRight : jumpCxRight;
      rawY = row2Cy;
      break;
    case 'place':
      rawX = leftHanded ? vw - hitCxRight : hitCxRight;
      rawY = row2Cy;
      break;
    case 'cam':
      rawX = leftHanded ? vw - jumpCxRight : jumpCxRight;
      rawY = row3Cy;
      break;
    case 'break':
      rawX = leftHanded ? vw - hitCxRight : hitCxRight;
      rawY = row3Cy;
      break;
  }

  const spec = HUD_CONTROL_SPECS[id];
  const effScale = id === 'joystick' ? js : s;
  return clampControlCenterPx(rawX, rawY, spec.width, spec.height, effScale, vw, vh);
}

export function resolveControlPlacement(
  id: HudControlId,
  layout: HudLayoutMap,
  vw: number,
  vh: number,
  leftHanded: boolean,
  globalScale: number,
  joystickGlobalScale: number,
): { x: number; y: number; itemScale: number; effectiveScale: number } {
  const spec = HUD_CONTROL_SPECS[id];
  const baseScale = id === 'joystick' ? joystickGlobalScale : globalScale;
  const saved: HudElementLayout | undefined = layout[id];
  const itemScale = saved ? clampNum(saved.scale, 0.6, 1.6) : 1;
  const effectiveScale = baseScale * itemScale;

  if (!saved) {
    const def = getDefaultControlCenterPx(id, vw, vh, leftHanded, globalScale, joystickGlobalScale);
    return { x: def.x, y: def.y, itemScale: 1, effectiveScale };
  }

  const rawX = (clampNum(saved.xPct, 2, 98) / 100) * vw;
  const rawY = (clampNum(saved.yPct, 2, 98) / 100) * vh;
  const clamped = clampControlCenterPx(rawX, rawY, spec.width, spec.height, effectiveScale, vw, vh);
  return { x: clamped.x, y: clamped.y, itemScale, effectiveScale };
}

export function pxToClampedPct(
  id: HudControlId,
  xPx: number,
  yPx: number,
  itemScale: number,
  globalScale: number,
  joystickGlobalScale: number,
  vw: number,
  vh: number,
): HudElementLayout {
  const spec = HUD_CONTROL_SPECS[id];
  const baseScale = id === 'joystick' ? joystickGlobalScale : globalScale;
  const safeScale = clampNum(itemScale, 0.6, 1.6);
  const clamped = clampControlCenterPx(xPx, yPx, spec.width, spec.height, baseScale * safeScale, vw, vh);
  return {
    xPct: Math.round(clampNum((clamped.x / Math.max(1, vw)) * 100, 2, 98) * 100) / 100,
    yPct: Math.round(clampNum((clamped.y / Math.max(1, vh)) * 100, 2, 98) * 100) / 100,
    scale: Math.round(safeScale * 100) / 100,
  };
}

const CONTROL_ORDER: ReadonlyArray<HudControlId> = [
  'joystick',
  'jump',
  'hit',
  'place',
  'crouch',
  'cam',
  'break',
];

export type ResolvedPlacementMap = Record<
  HudControlId,
  { x: number; y: number; itemScale: number; effectiveScale: number }
>;

export function resolveAllControlPlacements(
  layout: HudLayoutMap,
  vw: number,
  vh: number,
  leftHanded: boolean,
  globalScale: number,
  joystickGlobalScale: number,
): ResolvedPlacementMap {
  const map = {} as ResolvedPlacementMap;
  for (const id of CONTROL_ORDER) {
    map[id] = resolveControlPlacement(id, layout, vw, vh, leftHanded, globalScale, joystickGlobalScale);
  }

  // Gentle separation pass so aspect-ratio flips (landscape <-> portrait) never stack buttons on top of each other
  const pad = 6;
  for (let pass = 0; pass < 12; pass++) {
    let moved = false;
    for (let i = 0; i < CONTROL_ORDER.length; i++) {
      const idA = CONTROL_ORDER[i];
      const specA = HUD_CONTROL_SPECS[idA];
      const a = map[idA];
      for (let j = i + 1; j < CONTROL_ORDER.length; j++) {
        const idB = CONTROL_ORDER[j];
        const specB = HUD_CONTROL_SPECS[idB];
        const b = map[idB];
        const reqX = (specA.width * a.effectiveScale + specB.width * b.effectiveScale) * 0.5 + pad;
        const reqY = (specA.height * a.effectiveScale + specB.height * b.effectiveScale) * 0.5 + pad;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const ox = reqX - Math.abs(dx);
        const oy = reqY - Math.abs(dy);
        if (ox > 0 && oy > 0) {
          moved = true;
          const aCustom = Boolean(layout[idA]);
          const bCustom = Boolean(layout[idB]);
          const wA = aCustom && !bCustom ? 0.15 : !aCustom && bCustom ? 0.85 : 0.5;
          const wB = 1 - wA;
          if (ox < oy && ox < reqX * 0.6) {
            const dir = dx === 0 ? (idA === 'joystick' ? 1 : -1) : Math.sign(dx);
            const push = ox + 0.5;
            const cA = clampControlCenterPx(a.x - dir * push * wA, a.y, specA.width, specA.height, a.effectiveScale, vw, vh);
            const cB = clampControlCenterPx(b.x + dir * push * wB, b.y, specB.width, specB.height, b.effectiveScale, vw, vh);
            const remA = push - Math.abs(cB.x - b.x) - Math.abs(cA.x - a.x);
            a.x = cA.x;
            b.x = cB.x;
            if (remA > 0.5) {
              const fbA = clampControlCenterPx(a.x - dir * remA, a.y, specA.width, specA.height, a.effectiveScale, vw, vh);
              const fbB = clampControlCenterPx(b.x + dir * remA, b.y, specB.width, specB.height, b.effectiveScale, vw, vh);
              a.x = fbA.x;
              b.x = fbB.x;
            }
          } else {
            const dir = dy === 0 ? -1 : Math.sign(dy);
            const push = oy + 0.5;
            const cA = clampControlCenterPx(a.x, a.y - dir * push * wA, specA.width, specA.height, a.effectiveScale, vw, vh);
            const cB = clampControlCenterPx(b.x, b.y + dir * push * wB, specB.width, specB.height, b.effectiveScale, vw, vh);
            const remY = push - Math.abs(cB.y - b.y) - Math.abs(cA.y - a.y);
            a.y = cA.y;
            b.y = cB.y;
            if (remY > 0.5) {
              const fbA = clampControlCenterPx(a.x, a.y - dir * remY, specA.width, specA.height, a.effectiveScale, vw, vh);
              const fbB = clampControlCenterPx(b.x, b.y + dir * remY, specB.width, specB.height, b.effectiveScale, vw, vh);
              a.y = fbA.y;
              b.y = fbB.y;
            }
          }
        }
      }
    }
    if (!moved) break;
  }

  return map;
}

