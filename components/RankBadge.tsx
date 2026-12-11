import React from 'react';
import { TIERS } from '../ranked/config';

// Original tier badge: CSS hexagon in the tier color + roman numeral.
// No borrowed game assets.
const ROMAN = ['IV', 'III', 'II', 'I'];

export const RankBadge: React.FC<{ tier: string; division: number; size?: 'sm' | 'md' | 'lg' }> = ({
  tier,
  division,
  size = 'md',
}) => {
  const def = TIERS.find((t) => t.id === tier);
  const color = def?.color ?? '#475569';
  const glow = def?.glow ?? 'rgba(71,85,105,0.3)';
  const dims = size === 'lg' ? 'w-20 h-20' : size === 'sm' ? 'w-10 h-10' : 'w-14 h-14';
  const text = size === 'lg' ? 'text-lg' : size === 'sm' ? 'text-[10px]' : 'text-sm';
  const label = !tier ? '?' : division >= 0 ? ROMAN[Math.min(3, Math.max(0, division))] : '★';
  return (
    <div
      className={`${dims} flex items-center justify-center font-black ${text} shrink-0`}
      style={{
        color,
        background: `linear-gradient(160deg, #0f172a 0%, #1e293b 100%)`,
        border: `2px solid ${color}`,
        clipPath: 'polygon(25% 5%, 75% 5%, 100% 50%, 75% 95%, 25% 95%, 0% 50%)',
        filter: `drop-shadow(0 0 12px ${glow})`,
      }}
      title={def ? def.name : 'Unranked'}
    >
      <span className="translate-y-[1px]">{label}</span>
    </div>
  );
};
