import React, { useCallback, useEffect, useRef, useState } from 'react';

interface VirtualJoystickProps {
  onVirtualKey: (code: string, down: boolean) => void;
}

const OUTER_SIZE = 130;
const KNOB_SIZE = 56;
const MAX_TRAVEL = (OUTER_SIZE - KNOB_SIZE) / 2; // 37px
const DEADZONE = 10;

const MOVE_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD'] as const;

export const VirtualJoystick: React.FC<VirtualJoystickProps> = ({ onVirtualKey }) => {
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
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > MAX_TRAVEL) {
        const scale = MAX_TRAVEL / dist;
        dx *= scale;
        dy *= scale;
      }
      setOffset({ x: dx, y: dy });
      syncKeys(dx, dy);
    },
    [syncKeys],
  );

  useEffect(() => {
    const onWindowBlur = () => releaseAll();
    const onGlobalUp = (e: PointerEvent) => {
      if (pointerIdRef.current !== null && e.pointerId === pointerIdRef.current) {
        releaseAll();
      }
    };
    window.addEventListener('blur', onWindowBlur);
    window.addEventListener('pointerup', onGlobalUp);
    window.addEventListener('pointercancel', onGlobalUp);
    return () => {
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('pointerup', onGlobalUp);
      window.removeEventListener('pointercancel', onGlobalUp);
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
          ? 'bg-slate-950/70 border-2 border-amber-300 shadow-[0_0_24px_rgba(251,191,36,0.35),inset_0_0_18px_rgba(15,23,42,0.85)]'
          : 'bg-slate-950/55 border-2 border-amber-400/80 shadow-[0_8px_24px_rgba(2,6,23,0.55),inset_0_0_16px_rgba(15,23,42,0.75)]'
      }`}
      style={{
        width: OUTER_SIZE,
        height: OUTER_SIZE,
      }}
    >
      {/* Subtle gold inner guide ring & cardinal ticks */}
      <div className="absolute inset-4 rounded-full border border-amber-400/20 pointer-events-none" />
      <span className="absolute top-2 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-amber-300/65 pointer-events-none" />
      <span className="absolute bottom-2 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-amber-300/50 pointer-events-none" />
      <span className="absolute left-2 top-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full bg-amber-300/50 pointer-events-none" />
      <span className="absolute right-2 top-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full bg-amber-300/50 pointer-events-none" />

      {/* Inner movable knob (56px) */}
      <div
        data-testid="virtual-joystick-knob"
        className={`rounded-full pointer-events-none flex items-center justify-center border-2 ${
          active
            ? 'bg-gradient-to-b from-amber-300 to-amber-500 border-amber-100 shadow-[0_0_16px_rgba(251,191,36,0.65)]'
            : 'bg-gradient-to-b from-slate-600/95 to-slate-800/95 border-amber-300/85 shadow-[0_4px_12px_rgba(0,0,0,0.65)]'
        }`}
        style={{
          width: KNOB_SIZE,
          height: KNOB_SIZE,
          transform: `translate3d(${offset.x}px, ${offset.y}px, 0)`,
          transition: active ? 'none' : 'transform 140ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        <div
          className={`w-4 h-4 rounded-full border ${
            active ? 'bg-amber-100/80 border-amber-50' : 'bg-amber-400/35 border-amber-300/60'
          }`}
        />
      </div>
    </div>
  );
};
