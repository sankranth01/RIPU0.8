import React, { useCallback, useEffect, useRef, useState } from 'react';

interface VirtualJoystickProps {
  onVirtualKey: (code: string, down: boolean) => void;
  scale?: number;
  opacity?: number;
}

const OUTER_SIZE = 130;
const KNOB_SIZE = 54;
const MAX_TRAVEL = (OUTER_SIZE - KNOB_SIZE) / 2; // 38px
const DEADZONE = 10;

const MOVE_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD'] as const;

export const VirtualJoystick: React.FC<VirtualJoystickProps> = ({
  onVirtualKey,
  scale = 1,
  opacity = 0.85,
}) => {
  const padRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const pressedRef = useRef<Record<string, boolean>>({
    KeyW: false,
    KeyA: false,
    KeyS: false,
    KeyD: false,
  });

  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [active, setActive] = useState(false);

  const syncKeys = useCallback(
    (dx: number, dy: number) => {
      const next: Record<string, boolean> = {
        KeyW: dy < -DEADZONE,
        KeyS: dy > DEADZONE,
        KeyA: dx < -DEADZONE,
        KeyD: dx > DEADZONE,
      };
      for (const code of MOVE_KEYS) {
        if (pressedRef.current[code] !== next[code]) {
          pressedRef.current[code] = next[code];
          onVirtualKey(code, next[code]);
        }
      }
    },
    [onVirtualKey],
  );

  const releaseAll = useCallback(() => {
    pointerIdRef.current = null;
    setActive(false);
    setOffset({ x: 0, y: 0 });
    for (const code of MOVE_KEYS) {
      if (pressedRef.current[code]) {
        pressedRef.current[code] = false;
        onVirtualKey(code, false);
      }
    }
  }, [onVirtualKey]);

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
      syncKeys(dx, dy);
    },
    [syncKeys],
  );

  useEffect(() => {
    const onGlobalPointerUp = (e: PointerEvent) => {
      if (pointerIdRef.current !== null && e.pointerId === pointerIdRef.current) {
        releaseAll();
      }
    };
    const onWindowBlur = () => releaseAll();
    window.addEventListener('pointerup', onGlobalPointerUp);
    window.addEventListener('pointercancel', onGlobalPointerUp);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('pointerup', onGlobalPointerUp);
      window.removeEventListener('pointercancel', onGlobalPointerUp);
      window.removeEventListener('blur', onWindowBlur);
      for (const code of MOVE_KEYS) {
        if (pressedRef.current[code]) {
          pressedRef.current[code] = false;
          onVirtualKey(code, false);
        }
      }
    };
  }, [onVirtualKey, releaseAll]);

  return (
    <div
      style={{
        transform: `scale(${scale})`,
        transformOrigin: 'bottom left',
        opacity,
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
          e.stopPropagation();
          if (pointerIdRef.current !== e.pointerId) return;
          e.preventDefault();
          updateFromClient(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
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
          e.stopPropagation();
          if (pointerIdRef.current === e.pointerId) {
            releaseAll();
          }
        }}
        onLostPointerCapture={() => {
          if (pointerIdRef.current !== null) releaseAll();
        }}
        onTouchStart={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
        onContextMenu={(e) => e.preventDefault()}
        className={`relative pointer-events-auto touch-none select-none rounded-full flex items-center justify-center shrink-0 transition-colors ${
          active
            ? 'bg-slate-950/60 border-2 border-white/80 shadow-[0_0_20px_rgba(255,255,255,0.22),inset_0_0_16px_rgba(15,23,42,0.85)]'
            : 'bg-slate-950/42 border-2 border-white/40 shadow-[0_6px_18px_rgba(2,6,23,0.48),inset_0_0_14px_rgba(15,23,42,0.7)]'
        }`}
        style={{
          width: OUTER_SIZE,
          height: OUTER_SIZE,
        }}
      >
        {/* Subtle inner guide ring & cardinal markers */}
        <div className="absolute inset-4 rounded-full border border-white/15 pointer-events-none" />
        <span className="absolute top-2.5 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-white/55 pointer-events-none" />
        <span className="absolute bottom-2.5 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-white/40 pointer-events-none" />
        <span className="absolute left-2.5 top-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full bg-white/40 pointer-events-none" />
        <span className="absolute right-2.5 top-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full bg-white/40 pointer-events-none" />

        {/* Inner movable knob (54px) */}
        <div
          data-testid="virtual-joystick-knob"
          className={`rounded-full pointer-events-none flex items-center justify-center border-2 ${
            active
              ? 'bg-white/90 border-white shadow-[0_0_14px_rgba(255,255,255,0.55)]'
              : 'bg-slate-200/75 border-white/85 shadow-[0_4px_12px_rgba(0,0,0,0.55)]'
          }`}
          style={{
            width: KNOB_SIZE,
            height: KNOB_SIZE,
            transform: `translate3d(${offset.x}px, ${offset.y}px, 0)`,
            transition: active ? 'none' : 'transform 130ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          <div
            className={`w-4 h-4 rounded-full border ${
              active ? 'bg-slate-800/35 border-slate-700/45' : 'bg-slate-900/20 border-white/75'
            }`}
          />
        </div>
      </div>
    </div>
  );
};
