import React, { useEffect, useRef, useState } from 'react';
import { HudOverlay } from './components/HudOverlay';
import { TitleScreen } from './components/TitleScreen';
import { BedWarsEngine } from './game/engine';
import { GameHudSnapshot, GameMode, UpgradeId } from './game/types';

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<BedWarsEngine | null>(null);
  const [hud, setHud] = useState<GameHudSnapshot | null>(null);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const engine = new BedWarsEngine(el, (snapshot) => {
      setHud(snapshot);
    });
    engineRef.current = engine;

    try {
      const raw = localStorage.getItem('hud_settings_v1');
      if (raw) {
        const parsed = JSON.parse(raw) as { sensitivity?: unknown };
        if (typeof parsed.sensitivity === 'number' && Number.isFinite(parsed.sensitivity)) {
          engine.setLookSensitivity(parsed.sensitivity);
        }
      }
    } catch {
      // ignore invalid stored HUD settings
    }

    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      engine.startGame(params.get('mode') === 'solo' ? 'solo' : 'squad');
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    const syncFullscreen = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      setIsFullscreen(Boolean(doc.fullscreenElement || doc.webkitFullscreenElement));
    };
    syncFullscreen();
    document.addEventListener('fullscreenchange', syncFullscreen);
    document.addEventListener('webkitfullscreenchange', syncFullscreen);
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreen);
      document.removeEventListener('webkitfullscreenchange', syncFullscreen);
    };
  }, []);

  const handleToggleFullscreen = () => {
    try {
      const doc = document as Document & {
        webkitFullscreenElement?: Element | null;
        webkitExitFullscreen?: () => Promise<void> | void;
      };
      const root = document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void> | void;
      };

      if (doc.fullscreenElement || doc.webkitFullscreenElement) {
        const exit = doc.exitFullscreen?.bind(doc) ?? doc.webkitExitFullscreen?.bind(doc);
        if (exit) {
          Promise.resolve(exit()).catch(() => {});
        }
      } else {
        const req = root.requestFullscreen?.bind(root) ?? root.webkitRequestFullscreen?.bind(root);
        if (req) {
          Promise.resolve(req())
            .then(() => {
              try {
                const ori = (window.screen as unknown as { orientation?: { lock?: (o: string) => Promise<void> } }).orientation;
                if (ori?.lock && window.innerHeight > window.innerWidth) {
                  Promise.resolve(ori.lock('landscape')).catch(() => {});
                }
              } catch {
                // ignore unsupported orientation lock
              }
            })
            .catch(() => {});
        }
      }
    } catch {
      // ignore fullscreen restrictions in sandboxed iframes
    }
  };

  const handleSelectMode = (mode: GameMode) => engineRef.current?.setMode(mode);
  const handleStart = () => engineRef.current?.startGame();
  const handleSelectSlot = (slot: number) => engineRef.current?.selectSlot(slot);
  const handleToggleShop = () => engineRef.current?.toggleShop();
  const handleToggleMute = () => engineRef.current?.toggleMute();
  const handleTogglePause = () => engineRef.current?.togglePause();
  const handleTogglePointerLock = () => engineRef.current?.togglePointerLock();
  const handleRestart = () => engineRef.current?.startGame();
  const handleReturnTitle = () => engineRef.current?.returnToTitle();
  const handleBuyItem = (id: string) => engineRef.current?.buyItem(id) ?? { ok: false, reason: 'Unavailable' };
  const handleBuyUpgrade = (id: UpgradeId) => engineRef.current?.buyUpgrade(id) ?? { ok: false, reason: 'Unavailable' };
  const handleVirtualKey = (code: string, down: boolean) => engineRef.current?.setVirtualKey(code, down);
  const handlePrimary = () => engineRef.current?.triggerPrimaryAction();
  const handleSecondary = () => engineRef.current?.triggerSecondaryAction();
  const handleToggleCrouch = () => engineRef.current?.toggleCrouch();
  const handlePlaceHold = (down: boolean) => engineRef.current?.setPlaceHeld(down);
  const handleSensitivityChange = (mult: number) => engineRef.current?.setLookSensitivity(mult);
  const handleGetFps = () => engineRef.current?.getFps() ?? 0;

  return (
    <main className="relative w-full h-full overflow-hidden bg-sky-500">
      {/* Isolated WebGL container outside re-rendering React overlays */}
      <div
        ref={mountRef}
        data-testid="game-canvas-container"
        className="fixed inset-0 z-0 w-full h-full"
      />

      {hud && hud.phase === 'title' && (
        <TitleScreen
          mode={hud.mode}
          bestWins={hud.bestWins}
          isFullscreen={isFullscreen}
          onToggleFullscreen={handleToggleFullscreen}
          onSelectMode={handleSelectMode}
          onStart={handleStart}
        />
      )}

      {hud && hud.phase !== 'title' && (
        <HudOverlay
          hud={hud}
          isFullscreen={isFullscreen}
          onToggleFullscreen={handleToggleFullscreen}
          onSelectSlot={handleSelectSlot}
          onToggleShop={handleToggleShop}
          onToggleMute={handleToggleMute}
          onTogglePause={handleTogglePause}
          onTogglePointerLock={handleTogglePointerLock}
          onRestart={handleRestart}
          onReturnTitle={handleReturnTitle}
          onBuyItem={handleBuyItem}
          onBuyUpgrade={handleBuyUpgrade}
          onVirtualKey={handleVirtualKey}
          onPrimary={handlePrimary}
          onSecondary={handleSecondary}
          onToggleCrouch={handleToggleCrouch}
          onPlaceHold={handlePlaceHold}
          onSensitivityChange={handleSensitivityChange}
          onGetFps={handleGetFps}
        />
      )}
    </main>
  );
}
