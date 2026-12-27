import React from 'react';
import { ResourceType } from '../game/types';

export const ResourceIcon: React.FC<{ type: ResourceType; className?: string }> = ({ type, className = 'w-4 h-4' }) => {
  if (type === 'iron') {
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
        <path d="M4 15L8 8h8l4 7-3 4H7l-3-4z" fill="#cbd5e1" stroke="#334155" strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M8 8h8l2.2 4H5.8L8 8z" fill="#f1f5f9" />
      </svg>
    );
  }
  if (type === 'gold') {
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
        <path d="M4 15L8 8h8l4 7-3 4H7l-3-4z" fill="#eab308" stroke="#713f12" strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M8 8h8l2.2 4H5.8L8 8z" fill="#fef08a" />
      </svg>
    );
  }
  if (type === 'diamond') {
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
        <path d="M12 2L20 10l-8 12L4 10 12 2z" fill="#38bdf8" stroke="#0c4a6e" strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M12 4.5L16.5 10H7.5L12 4.5z" fill="#bae6fd" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path d="M8 3h8l4 5v8l-4 5H8l-4-5V8l4-5z" fill="#10b981" stroke="#064e3b" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M9.5 6h5l2 3v6l-2 3h-5l-2-3V9l2-3z" fill="#6ee7b7" />
    </svg>
  );
};

export const BedStatusIcon: React.FC<{ alive: boolean; color: string; className?: string }> = ({
  alive,
  color,
  className = 'w-5 h-5',
}) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    {alive ? (
      <>
        <rect x="2" y="13" width="20" height="5" rx="1" fill="#784421" stroke="#2d1a0c" strokeWidth="1.5" />
        <rect x="2" y="9" width="3" height="10" rx="0.5" fill="#523018" stroke="#2d1a0c" strokeWidth="1.2" />
        <rect x="19" y="11" width="3" height="8" rx="0.5" fill="#523018" stroke="#2d1a0c" strokeWidth="1.2" />
        <rect x="5" y="10" width="4.5" height="3.5" rx="0.8" fill="#f8fafc" stroke="#475569" strokeWidth="1" />
        <rect x="9.2" y="9.5" width="9.8" height="4.2" rx="0.8" fill={color} stroke="#0f172a" strokeWidth="1.1" />
      </>
    ) : (
      <path d="M6 6l12 12M18 6L6 18" stroke="#94a3b8" strokeWidth="2.8" strokeLinecap="round" />
    )}
  </svg>
);

export const ItemIcon: React.FC<{ name: string; teamHex?: string; className?: string }> = ({
  name,
  teamHex = '#3b82f6',
  className = 'w-6 h-6',
}) => {
  switch (name) {
    case 'wool':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <rect x="3" y="3" width="18" height="18" rx="2" fill={teamHex} stroke="#0f172a" strokeWidth="1.8" />
          <path d="M3 9h18M3 15h18M9 3v18M15 3v18" stroke="rgba(255,255,255,0.28)" strokeWidth="1.2" />
        </svg>
      );
    case 'planks':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <rect x="3" y="3" width="18" height="18" rx="2" fill="#c28e50" stroke="#4d3115" strokeWidth="1.8" />
          <path d="M3 9h18M3 15h18M11 3v6M15 9v6M8 15v6" stroke="#6b451f" strokeWidth="1.5" />
        </svg>
      );
    case 'endstone':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <rect x="3" y="3" width="18" height="18" rx="2" fill="#e6e4b3" stroke="#78754a" strokeWidth="1.8" />
          <rect x="6" y="7" width="4" height="3" fill="#c9c691" />
          <rect x="13" y="13" width="5" height="3" fill="#c9c691" />
        </svg>
      );
    case 'obsidian':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <rect x="3" y="3" width="18" height="18" rx="2" fill="#231736" stroke="#090412" strokeWidth="1.8" />
          <path d="M6 7l4-1M14 10l4 2M8 16l3 2" stroke="#7e4cc7" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'sword_wood':
    case 'sword_stone':
    case 'sword_iron':
    case 'sword_diamond': {
      const col =
        name === 'sword_diamond' ? '#22d3ee' : name === 'sword_iron' ? '#f1f5f9' : name === 'sword_stone' ? '#94a3b8' : '#b47b44';
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <path d="M18.5 3.5l2 2-9.5 9.5-2-2 9.5-9.5z" fill={col} stroke="#0f172a" strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M6.5 11.5l6 6" stroke="#ca8a04" strokeWidth="2.8" strokeLinecap="round" />
          <path d="M5 19l3.5-3.5" stroke="#78350f" strokeWidth="3" strokeLinecap="round" />
        </svg>
      );
    }
    case 'pick_wood':
    case 'pick_iron':
    case 'pick_diamond': {
      const col = name === 'pick_diamond' ? '#22d3ee' : name === 'pick_iron' ? '#e2e8f0' : '#b47b44';
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <path d="M5 19l9.5-9.5" stroke="#78350f" strokeWidth="3" strokeLinecap="round" />
          <path d="M8 5c5-1 9.5 1.5 11 6.5l-2.5 1C15.2 9 12 7.5 8 8V5z" fill={col} stroke="#0f172a" strokeWidth="1.6" strokeLinejoin="round" />
        </svg>
      );
    }
    case 'armor_chain':
    case 'armor_iron':
    case 'armor_diamond': {
      const col = name === 'armor_diamond' ? '#38bdf8' : name === 'armor_iron' ? '#f1f5f9' : '#94a3b8';
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <path d="M7 4h3l2 3 2-3h3l3 4-2 3-1-1v10H7V10l-1 1-2-3 3-4z" fill={col} stroke="#0f172a" strokeWidth="1.6" strokeLinejoin="round" />
        </svg>
      );
    }
    case 'shears':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <path d="M7 17l10-10M17 17L7 7" stroke="#e2e8f0" strokeWidth="3" strokeLinecap="round" />
          <circle cx="7" cy="17" r="2.8" fill="none" stroke="#94a3b8" strokeWidth="2" />
          <circle cx="17" cy="17" r="2.8" fill="none" stroke="#94a3b8" strokeWidth="2" />
        </svg>
      );
    case 'apple':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <rect x="11" y="3" width="2" height="4" fill="#78350f" />
          <path d="M12 7c3-1 7 1 7 5.5C19 17 15.5 21 12 20c-3.5 1-7-3-7-7.5C5 8 9 6 12 7z" fill="#facc15" stroke="#854d0e" strokeWidth="1.7" />
        </svg>
      );
    case 'fireball':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="7.5" fill="#f97316" stroke="#7c2d12" strokeWidth="1.8" />
          <circle cx="11" cy="11" r="4" fill="#fde047" />
        </svg>
      );
    case 'pearl':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="7.5" fill="#0f766e" stroke="#042f2e" strokeWidth="1.8" />
          <circle cx="9.5" cy="9.5" r="2.4" fill="#5eead4" />
        </svg>
      );
    case 'potion':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <rect x="9.5" y="3" width="5" height="4" fill="#e2e8f0" stroke="#334155" strokeWidth="1.4" />
          <circle cx="12" cy="14" r="6.5" fill="#f43f5e" stroke="#881337" strokeWidth="1.6" />
          <circle cx="10" cy="12" r="1.8" fill="#fecdd3" />
        </svg>
      );
    case 'bow':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <path d="M7 19C4 13 11 5 19 5" fill="none" stroke="#a16207" strokeWidth="3" strokeLinecap="round" />
          <line x1="7" y1="19" x2="19" y2="5" stroke="#f8fafc" strokeWidth="1.4" />
        </svg>
      );
    case 'arrow':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <path d="M5 19L19 5M19 5h-5M19 5v5" stroke="#fde68a" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'stick':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <path d="M5 19L19 5" stroke="#a855f7" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M5 19L19 5" stroke="#fde68a" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    default:
      return <ResourceIcon type="diamond" className={className} />;
  }
};
