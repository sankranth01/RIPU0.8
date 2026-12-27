import React from 'react';
import { Download, Maximize2, Minimize2 } from 'lucide-react';
import { GameMode } from '../game/types';

interface TitleScreenProps {
  mode: GameMode;
  bestWins: number;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  onSelectMode: (mode: GameMode) => void;
  onStart: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  mode,
  bestWins,
  isFullscreen = false,
  onToggleFullscreen,
  onSelectMode,
  onStart,
}) => {
  return (
    <div className="fixed inset-0 z-20 flex flex-col items-center justify-between py-10 [@media(max-height:520px)]:py-3 px-6 pointer-events-none">
      {/* Subtle scrim band for guaranteed readability without hiding the live sky-island world */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(180deg, rgba(15, 29, 58, 0.42) 0%, rgba(15, 29, 58, 0.08) 42%, rgba(15, 29, 58, 0.52) 100%)',
        }}
      />

      {/* Corner Utility Controls: Download Complete Source & Fullscreen */}
      <div className="fixed top-4 right-4 [@media(max-height:520px)]:top-2.5 [@media(max-height:520px)]:right-2.5 z-30 pointer-events-auto flex items-center gap-2 [@media(max-height:520px)]:gap-1.5">
        <a
          href="/skybed-wars-source.zip"
          download="skybed-wars-source.zip"
          data-testid="download-code-btn"
          aria-label="Download Source Code"
          title="Download Complete Code (.zip)"
          className="voxel-btn hud-panel w-10 h-10 [@media(max-height:520px)]:w-9 [@media(max-height:520px)]:h-9 rounded-xl flex items-center justify-center text-sky-200 hover:text-white cursor-pointer"
        >
          <Download className="w-5 h-5 [@media(max-height:520px)]:w-4 [@media(max-height:520px)]:h-4" />
        </a>
        {onToggleFullscreen && (
          <button
            type="button"
            data-testid="fullscreen-btn"
            onClick={onToggleFullscreen}
            aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
            title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            className="voxel-btn hud-panel w-10 h-10 [@media(max-height:520px)]:w-9 [@media(max-height:520px)]:h-9 rounded-xl flex items-center justify-center text-sky-200 hover:text-white cursor-pointer"
          >
            {isFullscreen ? (
              <Minimize2 className="w-5 h-5 [@media(max-height:520px)]:w-4 [@media(max-height:520px)]:h-4" />
            ) : (
              <Maximize2 className="w-5 h-5 [@media(max-height:520px)]:w-4 [@media(max-height:520px)]:h-4" />
            )}
          </button>
        )}
      </div>

      {/* Top Emblem Lockup */}
      <div className="relative flex flex-col items-center mt-2 [@media(max-height:520px)]:mt-0">
        <svg viewBox="0 0 460 128" className="w-[min(460px,88vw)] [@media(max-height:520px)]:w-[min(320px,54vw)] h-auto drop-shadow-[0_10px_22px_rgba(10,18,36,0.65)]" aria-label="SkyBed Wars">
          {/* Voxel shield & bed crest */}
          <g transform="translate(230, 26)">
            <rect x="-46" y="-14" width="92" height="24" rx="5" fill="#1e293b" stroke="#facc15" strokeWidth="3" />
            <rect x="-34" y="-5" width="18" height="9" rx="2" fill="#f8fafc" />
            <rect x="-14" y="-7" width="48" height="11" rx="2" fill="#ef4444" />
          </g>
          {/* Main bold extruded display wordmark */}
          <text
            x="230"
            y="88"
            textAnchor="middle"
            fontFamily="Fredoka, Plus Jakarta Sans, sans-serif"
            fontWeight="700"
            fontSize="66"
            letterSpacing="1.5"
            fill="#0f172a"
            transform="translate(0, 5)"
          >
            SKYBED WARS
          </text>
          <text
            x="230"
            y="88"
            textAnchor="middle"
            fontFamily="Fredoka, Plus Jakarta Sans, sans-serif"
            fontWeight="700"
            fontSize="66"
            letterSpacing="1.5"
            fill="#ffffff"
            stroke="#1e293b"
            strokeWidth="7"
            paintOrder="stroke fill"
          >
            SKYBED WARS
          </text>
          <text
            x="230"
            y="114"
            textAnchor="middle"
            fontFamily="JetBrains Mono, monospace"
            fontWeight="700"
            fontSize="14"
            letterSpacing="4"
            fill="#fde047"
            stroke="#0f172a"
            strokeWidth="4"
            paintOrder="stroke fill"
          >
            4-TEAM VOXEL ARENA
          </text>
        </svg>
      </div>

      {/* Bottom Action Area (leaves center 3D Emerald Citadel 100% unobstructed) */}
      <div className="relative flex flex-col items-center gap-4 [@media(max-height:520px)]:gap-2 pointer-events-auto mb-2 [@media(max-height:520px)]:mb-0">
        <div className="flex items-center gap-2 p-1 rounded-xl" style={{ background: 'rgba(15, 23, 42, 0.78)', border: '2px solid rgba(255,255,255,0.16)' }}>
          <button
            type="button"
            onClick={() => onSelectMode('squad')}
            className={`voxel-btn px-4 py-2 [@media(max-height:520px)]:py-1.5 rounded-lg text-sm font-bold whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'squad' ? 'bg-blue-500 text-white shadow-sm' : 'text-slate-200 hover:text-white'
            }`}
          >
            4v4v4v4 Squad
          </button>
          <button
            type="button"
            onClick={() => onSelectMode('solo')}
            className={`voxel-btn px-4 py-2 [@media(max-height:520px)]:py-1.5 rounded-lg text-sm font-bold whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'solo' ? 'bg-blue-500 text-white shadow-sm' : 'text-slate-200 hover:text-white'
            }`}
          >
            1v1v1v1 Solo
          </button>
        </div>

        <button
          type="button"
          data-start="true"
          onClick={onStart}
          className="voxel-btn font-display px-12 py-4 [@media(max-height:520px)]:px-10 [@media(max-height:520px)]:py-2.5 rounded-2xl text-2xl [@media(max-height:520px)]:text-xl font-bold tracking-wide text-slate-950 bg-amber-400 hover:bg-amber-300 border-b-[5px] border-amber-600 shadow-[0_12px_28px_rgba(0,0,0,0.4)] cursor-pointer whitespace-nowrap"
        >
          Play Match
        </button>

        {bestWins > 0 && (
          <div className="text-xs font-mono-num text-amber-200 hud-text-shadow">
            Total Victories · {bestWins}
          </div>
        )}

        <div
          className="text-[13px] [@media(max-height:520px)]:text-[11px] font-semibold text-white/95 text-center tracking-wide px-4 py-1.5 rounded-full max-w-[94vw]"
          style={{ background: 'rgba(15, 23, 42, 0.62)' }}
        >
          Move WASD · Aim Drag/Mouse or Q/J/L · Jump Space · Hit Click · Place Right-Click/V · Shop B
        </div>
      </div>
    </div>
  );
};
