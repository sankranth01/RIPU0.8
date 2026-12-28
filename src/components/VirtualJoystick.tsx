import React, { useCallback, useEffect, useRef, useState } from 'react';

interface VirtualJoystickProps {
  onMove?: (x: number, y: number) => void;
  onVirtualKey?: (code: string, down: boolean) => void;
  scale?: number;
  itemScale?: number;
  opacity?: number;
  deadzone?: number;
  originCorner?: 'bottom left' | 'bottom right' | 'center';
  disabled?: boolean;
}

const OUTER_SIZE = 130;
const KNOB_SIZE = 54;
const MAX_TRAVEL = (OUTER_SIZE - KNOB_SIZE) / 2; // 38px
const MOVE_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD'] as const;

export const VirtualJoystick: React.FC<VirtualJoystickProps> = ({
  onMove,
  onVirtualKey,
  scale,
  itemScale = 1,
  opacity,
  deadzone = 8,
  originCorner = 'bottom left',
  disabled = false,
}) => {
  const padRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const onMoveRef = useRef(onMove);
  const onVirtualKeyRef = useRef(onVirtualKey);
  const deadzoneRef = useRef(deadzone);
  onMoveRef.current = onMove;
  onVirtualKeyRef.current = onVirtualKey;
  deadzoneRef.current = deadzone;

  const pressedRef = useRef<Record<string, boolean>>({
    KeyW: false,
    KeyA: false,
    KeyS: false,
    KeyD: false,
  });

  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [active, setActive] = useState(false);

  const syncKeys = useCallback((dx: number, dy: number) => {
    const keyFn = onVirtualKeyRef.current;
    if (!keyFn) return;
    const dz = deadzoneRef.current;
    const next: Record<string, boolean> = {
      KeyW: dy < -dz,
      KeyS: dy > dz,
      KeyA: dx < -dz,
      KeyD: dx > dz,
    };
    for (const code of MOVE_KEYS) {
      if (pressedRef.current[code] !== next[code]) {
        pressedRef.current[code] = next[code];
        keyFn(code, next[code]);
      }
    }
  }, []);

  const releaseAll = useCallback(() => {
    pointerIdRef.current = null;
    setActive(false);
    setOffset({ x: 0, y: 0 });
    onMoveRef.current?.(0, 0);
    const keyFn = onVirtualKeyRef.current;
    if (keyFn) {
      for (const code of MOVE_KEYS) {
        if (pressedRef.current[code]) {
          pressedRef.current[code] = false;
          keyFn(code, false);
        }
      }
    }
  }, []);

  const updateFromClient = useCallback(
    (clientX: number, clientY: number) => {
      const pad = padRef.current;
      if (!pad) return;
      const rect = pad.getBoundingClientRect();
      const visualScale = rect.width > 0 ? rect.width / OUTER_SIZE : 1;
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = (clientX - cx) / visualScale;
      let dy = (clientY - cy) / visualScale;
      const dist = Math.hypot(dx, dy);
      if (dist > MAX_TRAVEL) {
        const s = MAX_TRAVEL / dist;
        dx *= s;
        dy *= s;
      }
      setOffset({ x: dx, y: dy });
      if (dist < deadzoneRef.current) {
        onMoveRef.current?.(0, 0);
      } else {
        onMoveRef.current?.(dx / MAX_TRAVEL, -dy / MAX_TRAVEL);
      }
      syncKeys(dx, dy);
    },
    [syncKeys],
  );

  useEffect(() => {
    const onGlobalEnd = (e: PointerEvent) => {
      if (pointerIdRef.current !== null && e.pointerId === pointerIdRef.current) {
        releaseAll();
      }
    };
    const onBlur = () => releaseAll();
    window.addEventListener('pointerup', onGlobalEnd);
    window.addEventListener('pointercancel', onGlobalEnd);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('pointerup', onGlobalEnd);
      window.removeEventListener('pointercancel', onGlobalEnd);
      window.removeEventListener('blur', onBlur);
      releaseAll();
    };
  }, [releaseAll]);

  useEffect(() => {
    if (disabled) {
      releaseAll();
    }
  }, [disabled, releaseAll]);

  const scaleExpr = scale !== undefined ? `${scale * itemScale}` : `calc(var(--joy-scale, var(--hud-scale, 1)) * ${itemScale})`;
  const opacityExpr = opacity !== undefined ? `${opacity}` : 'var(--joy-opacity, var(--hud-opacity, 1))';

  return (
    <div
      style={{
        transform: `scale(${scaleExpr})`,
        transformOrigin: originCorner,
        opacity: opacityExpr,
      }}
      className="pointer-events-none"
    >
      <div
        ref={padRef}
        role="application"
        aria-label="Movement Joystick"
        data-testid="virtual-joystick"
        data-active={active ? 'true' : 'false'}
        onPointerDown={(e) => {
          if (disabled) return;
          e.stopPropagation();
          e.preventDefault();
          if (pointerIdRef.current !== null && pointerIdRef.current !== e.pointerId) return;
          pointerIdRef.current = e.pointerId;
          try {
            e.currentTarget.setPointerCapture?.(e.pointerId);
          } catch {
            // ignore synthetic pointer capture errors
          }
          setActive(true);
          updateFromClient(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (disabled) return;
          e.stopPropagation();
          if (pointerIdRef.current !== e.pointerId) return;
          e.preventDefault();
          updateFromClient(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (disabled) return;
          e.stopPropagation();
          if (pointerIdRef.current !== e.pointerId) return;
          e.preventDefault();
          try {
            if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
              e.currentTarget.releasePointerCapture(e.pointerId);
            }
          } catch {
            // ignore release errors
          }
          releaseAll();
        }}
        onPointerCancel={(e) => {
          if (disabled) return;
          e.stopPropagation();
          if (pointerIdRef.current === e.pointerId) {
            releaseAll();
          }
        }}
        onLostPointerCapture={() => {
          if (pointerIdRef.current !== null) releaseAll();
        }}
        onTouchStart={(e) => {
          if (!disabled) e.stopPropagation();
        }}
        onTouchMove={(e) => {
          if (!disabled) e.stopPropagation();
        }}
        onContextMenu={(e) => e.preventDefault()}
        className={`relative touch-none select-none rounded-full flex items-center justify-center shrink-0 border-2 ${
          disabled ? 'pointer-events-none' : 'pointer-events-auto'
        } ${active ? 'bg-slate-950/60 border-white/80' : 'bg-slate-950/40 border-white/40'}`}
        style={{
          width: OUTER_SIZE,
          height: OUTER_SIZE,
        }}
      >
        <div
          data-testid="virtual-joystick-knob"
          className={`rounded-full pointer-events-none border-2 ${
            active ? 'bg-white/90 border-white' : 'bg-slate-200/75 border-white/85'
          }`}
          style={{
            width: KNOB_SIZE,
            height: KNOB_SIZE,
            transform: `translate3d(${offset.x}px, ${offset.y}px, 0)`,
            transition: active ? 'none' : 'transform 120ms ease-out',
          }}
        />
      </div>
    </div>
  );
};
