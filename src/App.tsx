import React, { useCallback, useEffect, useRef, useState } from 'react';
import { VirtualJoystick } from './components/VirtualJoystick';
import { BedWarsEngine, SandboxSnapshot } from './game/engine';

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<BedWarsEngine | null>(null);
  const jumpPointerRef = useRef<number | null>(null);

  const [snap, setSnap] = useState<SandboxSnapshot>({
    hitMarker: false,
    botHp: 20,
    botMaxHp: 20,
    botAlive: true,
  });
  const [fps, setFps] = useState(0);
  const [jumpActive, setJumpActive] = useState(false);
  const [attackActive, setAttackActive] = useState(false);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const engine = new BedWarsEngine(el, (next) => {
      setSnap(next);
    });
    engineRef.current = engine;

    const fpsTimer = window.setInterval(() => {
      const val = engine.getFps();
      if (val > 0) setFps(val);
    }, 1000);

    const onBlur = () => {
      jumpPointerRef.current = null;
      setJumpActive(false);
      setAttackActive(false);
      engine.setVirtualJump(false);
    };
    window.addEventListener('blur', onBlur);

    return () => {
      window.removeEventListener('blur', onBlur);
      window.clearInterval(fpsTimer);
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleJoystickMove = useCallback((x: number, y: number) => {
    engineRef.current?.setJoystickMove(x, y);
  }, []);

  const handleReset = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.preventDefault();
    engineRef.current?.resetArena();
  };

  const handleJumpDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.preventDefault();
    jumpPointerRef.current = e.pointerId;
    setJumpActive(true);
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // ignore synthetic capture errors
    }
    engineRef.current?.setVirtualJump(true);
  };

  const handleJumpUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (jumpPointerRef.current === e.pointerId) {
      e.preventDefault();
      jumpPointerRef.current = null;
      setJumpActive(false);
      engineRef.current?.setVirtualJump(false);
    }
  };

  const handleAttackDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.preventDefault();
    setAttackActive(true);
    engineRef.current?.triggerAttack();
  };

  const handleAttackUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setAttackActive(false);
  };

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#88b8e6]">
      <div
        ref={mountRef}
        data-testid="game-canvas-container"
        className="fixed inset-0 z-0 w-full h-full"
      />

      <div className="fixed inset-0 z-10 pointer-events-none select-none">
        {/* Tiny FPS Counter (top-left) */}
        <div
          data-testid="sandbox-fps"
          className="fixed top-2.5 left-3 font-mono-num text-xs font-semibold text-white/90 hud-text-shadow"
        >
          FPS {fps > 0 ? fps : '--'}
        </div>

        {/* Small Reset Button (top-right) */}
        <button
          type="button"
          data-testid="sandbox-reset-btn"
          onPointerDown={handleReset}
          onTouchStart={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
          className="pointer-events-auto touch-none select-none fixed top-2.5 right-3 px-3 py-1.5 rounded-lg bg-slate-950/60 border border-white/35 text-white text-xs font-bold cursor-pointer active:bg-slate-800/80"
        >
          Reset
        </button>

        {/* Center Crosshair + Hitmarker */}
        <div
          data-testid="sandbox-crosshair"
          className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none"
        >
          <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
            <line x1="12" y1="5" x2="12" y2="9.5" stroke="#0f172a" strokeWidth="3" strokeLinecap="round" />
            <line x1="12" y1="14.5" x2="12" y2="19" stroke="#0f172a" strokeWidth="3" strokeLinecap="round" />
            <line x1="5" y1="12" x2="9.5" y2="12" stroke="#0f172a" strokeWidth="3" strokeLinecap="round" />
            <line x1="14.5" y1="12" x2="19" y2="12" stroke="#0f172a" strokeWidth="3" strokeLinecap="round" />
            <line x1="12" y1="5" x2="12" y2="9.5" stroke="#f8fafc" strokeWidth="1.5" strokeLinecap="round" />
            <line x1="12" y1="14.5" x2="12" y2="19" stroke="#f8fafc" strokeWidth="1.5" strokeLinecap="round" />
            <line x1="5" y1="12" x2="9.5" y2="12" stroke="#f8fafc" strokeWidth="1.5" strokeLinecap="round" />
            <line x1="14.5" y1="12" x2="19" y2="12" stroke="#f8fafc" strokeWidth="1.5" strokeLinecap="round" />
            {snap.hitMarker && (
              <>
                <line x1="7" y1="7" x2="10" y2="10" stroke="#fde047" strokeWidth="2.4" strokeLinecap="round" />
                <line x1="17" y1="7" x2="14" y2="10" stroke="#fde047" strokeWidth="2.4" strokeLinecap="round" />
                <line x1="7" y1="17" x2="10" y2="14" stroke="#fde047" strokeWidth="2.4" strokeLinecap="round" />
                <line x1="17" y1="17" x2="14" y2="14" stroke="#fde047" strokeWidth="2.4" strokeLinecap="round" />
              </>
            )}
          </svg>
        </div>

        {/* Joystick (bottom-left, 130px ring / 54px knob) */}
        <div className="fixed bottom-4 left-4 pointer-events-none">
          <VirtualJoystick onMove={handleJoystickMove} />
        </div>

        {/* Jump + Attack (bottom-right) */}
        <div className="fixed bottom-4 right-4 flex items-end gap-3 pointer-events-none">
          <button
            type="button"
            data-testid="sandbox-attack-btn"
            aria-label="Attack"
            onPointerDown={handleAttackDown}
            onPointerUp={handleAttackUp}
            onPointerCancel={handleAttackUp}
            onPointerLeave={handleAttackUp}
            onTouchStart={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
            className={`pointer-events-auto touch-none select-none w-[68px] h-[68px] rounded-2xl border-2 text-white text-xs font-bold cursor-pointer ${
              attackActive ? 'bg-red-500 border-red-100 scale-95' : 'bg-red-900/75 border-red-300/70'
            }`}
          >
            HIT
          </button>

          <button
            type="button"
            data-testid="sandbox-jump-btn"
            aria-label="Jump"
            onPointerDown={handleJumpDown}
            onPointerUp={handleJumpUp}
            onPointerCancel={handleJumpUp}
            onLostPointerCapture={() => {
              if (jumpPointerRef.current !== null) {
                jumpPointerRef.current = null;
                setJumpActive(false);
                engineRef.current?.setVirtualJump(false);
              }
            }}
            onTouchStart={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
            className={`pointer-events-auto touch-none select-none w-[76px] h-[76px] rounded-2xl border-2 text-white text-xs font-bold cursor-pointer ${
              jumpActive ? 'bg-sky-400 border-white scale-95' : 'bg-slate-950/65 border-white/60'
            }`}
          >
            JUMP
          </button>
        </div>

        {/* Minimal bot HP state readout (updates only on hit/death/respawn) */}
        <div
          data-testid="sandbox-bot-hp"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 font-mono-num text-[11px] font-bold text-white/90 bg-slate-950/55 border border-white/25 px-2.5 py-1 rounded-md pointer-events-none"
        >
          {snap.botAlive ? `BOT ${snap.botHp}/${snap.botMaxHp}` : 'BOT RESPAWNING'}
        </div>
      </div>
    </main>
  );
}
