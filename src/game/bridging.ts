import { VoxelWorld } from './world';

export const CROUCH_HEIGHT_DROP = 0.5;
export const MAX_PLACE_REACH = 4.5;
export const BRIDGE_PLACE_INTERVAL = 0.15;

export interface BridgeTargetParams {
  px: number;
  py: number;
  pz: number;
  eyeHeight: number;
  yaw: number;
  pitch: number;
  moveX: number;
  moveZ: number;
  crouching: boolean;
  playerHalfW: number;
  playerHeight: number;
  world: VoxelWorld;
  maxReach?: number;
}

export interface GridCoord {
  x: number;
  y: number;
  z: number;
}

/**
 * Checks whether placing a block at (tx, ty, tz) is within maxReach of the player
 * and does not overlap the player's torso/head bounding box.
 */
export function isPlacementValid(
  tx: number,
  ty: number,
  tz: number,
  params: Pick<BridgeTargetParams, 'px' | 'py' | 'pz' | 'eyeHeight' | 'playerHalfW' | 'playerHeight' | 'world' | 'maxReach'>,
): boolean {
  const maxReach = params.maxReach ?? MAX_PLACE_REACH;
  if (!params.world.canPlaceAt(tx, ty, tz)) return false;

  const dist = Math.hypot(
    tx + 0.5 - params.px,
    ty + 0.5 - (params.py + params.eyeHeight),
    tz + 0.5 - params.pz,
  );
  if (dist > maxReach) return false;

  // Allow placing a support block directly beneath feet (small 0.04 vertical tolerance)
  const overlapPlayer =
    params.px + params.playerHalfW > tx &&
    params.px - params.playerHalfW < tx + 1 &&
    params.py + params.playerHeight > ty &&
    params.py + 0.04 < ty + 1 &&
    params.pz + params.playerHalfW > tz &&
    params.pz - params.playerHalfW < tz + 1;

  return !overlapPlayer;
}

/**
 * Quantizes a horizontal direction vector into a unit grid step (-1, 0, or 1 per axis).
 */
export function quantizeStep(dx: number, dz: number): { sx: number; sz: number } {
  const len = Math.hypot(dx, dz);
  if (len < 1e-4) return { sx: 0, sz: 0 };
  const nx = dx / len;
  const nz = dz / len;
  return {
    sx: Math.abs(nx) >= 0.38 ? (nx > 0 ? 1 : -1) : 0,
    sz: Math.abs(nz) >= 0.38 ? (nz > 0 ? 1 : -1) : 0,
  };
}

/**
 * Resolves the target grid cell for bridge placement without relying on a distant crosshair hit.
 * Priority:
 *  1. Directly beneath the player's current grid cell if they are over void/air.
 *  2. 1 block ahead/side in movement direction (or look direction if stationary) and 1 block below feet.
 *  3. Cardinal fallbacks when moving diagonally.
 *  4. Look direction 1 block ahead and below feet if movement direction already has a solid block.
 */
export function resolveBridgePlacementTarget(params: BridgeTargetParams): GridCoord | null {
  const baseX = Math.floor(params.px);
  const baseY = Math.floor(params.py + 0.05);
  const baseZ = Math.floor(params.pz);
  const targetY = baseY - 1;

  const lookDx = -Math.sin(params.yaw);
  const lookDz = -Math.cos(params.yaw);
  const isMoving = Math.hypot(params.moveX, params.moveZ) > 0.05;

  const overVoidNow = !params.world.hasImmediateSupport(params.px, params.py, params.pz, 0.55);
  const lookingDownOrGap = params.pitch < -0.18 || overVoidNow;

  // Activate bridge targeting when crouching, over void, or looking downward/forward over a gap
  if (!params.crouching && !lookingDownOrGap) {
    return null;
  }

  const candidates: GridCoord[] = [];
  const pushUnique = (x: number, y: number, z: number) => {
    if (!candidates.some((c) => c.x === x && c.y === y && c.z === z)) {
      candidates.push({ x, y, z });
    }
  };

  // 1. Directly beneath player's current grid cell if over void
  if (!params.world.has(baseX, targetY, baseZ)) {
    pushUnique(baseX, targetY, baseZ);
  }

  // 2. One block ahead/side in movement direction (and cardinal fallbacks for diagonal movement)
  if (isMoving) {
    const moveStep = quantizeStep(params.moveX, params.moveZ);
    if (moveStep.sx !== 0 || moveStep.sz !== 0) {
      pushUnique(baseX + moveStep.sx, targetY, baseZ + moveStep.sz);
      if (moveStep.sx !== 0 && moveStep.sz !== 0) {
        pushUnique(baseX + moveStep.sx, targetY, baseZ);
        pushUnique(baseX, targetY, baseZ + moveStep.sz);
      }
    }
  }

  // 3. One block ahead in horizontal look direction (works when stationary or facing the gap)
  const lookStep = quantizeStep(lookDx, lookDz);
  if (lookStep.sx !== 0 || lookStep.sz !== 0) {
    pushUnique(baseX + lookStep.sx, targetY, baseZ + lookStep.sz);
    if (lookStep.sx !== 0 && lookStep.sz !== 0) {
      pushUnique(baseX + lookStep.sx, targetY, baseZ);
      pushUnique(baseX, targetY, baseZ + lookStep.sz);
    }
  }

  for (const c of candidates) {
    if (isPlacementValid(c.x, c.y, c.z, params)) {
      return c;
    }
  }

  return null;
}

/**
 * Resolves either a bridge target cell (when crouching/looking down over a gap)
 * or falls back to raycast placement against an adjacent solid block face within maxReach.
 */
export function resolveBlockPlacement(params: BridgeTargetParams): GridCoord | null {
  const bridgeCell = resolveBridgePlacementTarget(params);
  if (bridgeCell) return bridgeCell;

  const cp = Math.cos(params.pitch);
  const dx = -Math.sin(params.yaw) * cp;
  const dy = Math.sin(params.pitch);
  const dz = -Math.cos(params.yaw) * cp;
  const maxReach = params.maxReach ?? MAX_PLACE_REACH;

  const hit = params.world.raycast(params.px, params.py + params.eyeHeight, params.pz, dx, dy, dz, maxReach);
  if (hit) {
    const tx = hit.x + hit.nx;
    const ty = hit.y + hit.ny;
    const tz = hit.z + hit.nz;
    if (isPlacementValid(tx, ty, tz, params)) {
      return { x: tx, y: ty, z: tz };
    }
  }

  return null;
}
