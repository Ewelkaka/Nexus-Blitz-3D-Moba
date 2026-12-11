import React from 'react';
import { motion } from 'motion/react';
import { Swords, Shield, AlertTriangle, Navigation } from 'lucide-react';
import { PingType } from '../game/types';

interface PingWheelProps {
  x: number;
  y: number;
  onSelect: (type: PingType) => void;
  onCancel: () => void;
}

const OPTIONS: { type: PingType; label: string; Icon: React.ReactNode; ring: string; text: string }[] = [
  { type: PingType.ATTACK, label: 'Attack', Icon: <Swords className="w-5 h-5" />, ring: 'hover:border-red-400/70', text: 'text-red-400' },
  { type: PingType.DEFEND, label: 'Defend', Icon: <Shield className="w-5 h-5" />, ring: 'hover:border-sky-400/70', text: 'text-sky-400' },
  { type: PingType.DANGER, label: 'Danger', Icon: <AlertTriangle className="w-5 h-5" />, ring: 'hover:border-amber-400/70', text: 'text-amber-400' },
  { type: PingType.ON_MY_WAY, label: 'On my way', Icon: <Navigation className="w-5 h-5" />, ring: 'hover:border-emerald-400/70', text: 'text-emerald-400' },
];

// Radial ping picker, opened by pressing G and clicking a map location.
// Placed at the click point (clamped into the viewport).
export const PingWheel: React.FC<PingWheelProps> = ({ x, y, onSelect, onCancel }) => {
  const cx = Math.max(120, Math.min(window.innerWidth - 120, x));
  const cy = Math.max(120, Math.min(window.innerHeight - 120, y));

  return (
    <div className="fixed inset-0 z-[80]" onContextMenu={(e) => { e.preventDefault(); onCancel(); }}>
      {/* Click-away cancels */}
      <div className="absolute inset-0" onClick={onCancel} />
      <motion.div
        initial={{ opacity: 0, scale: 0.7 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ type: 'spring', stiffness: 500, damping: 30 }}
        className="absolute"
        style={{ left: cx, top: cy }}
      >
        <div className="relative -translate-x-1/2 -translate-y-1/2 w-44 h-44">
          <div className="absolute inset-0 rounded-full bg-slate-950/70 border border-slate-700/60 backdrop-blur-sm" />
          {OPTIONS.map((opt, i) => {
            const angle = -Math.PI / 2 + (i * Math.PI * 2) / OPTIONS.length;
            const ox = Math.cos(angle) * 62;
            const oy = Math.sin(angle) * 62;
            return (
              <button
                key={opt.type}
                onClick={(e) => { e.stopPropagation(); onSelect(opt.type); }}
                className={`absolute w-16 h-16 -ml-8 -mt-8 rounded-full bg-slate-900/95 border-2 border-slate-700 ${opt.ring} flex flex-col items-center justify-center gap-0.5 transition-all hover:scale-110 active:scale-95 shadow-xl`}
                style={{ left: `calc(50% + ${ox}px)`, top: `calc(50% + ${oy}px)` }}
                title={opt.label}
              >
                <span className={opt.text}>{opt.Icon}</span>
                <span className="text-[8px] font-bold uppercase tracking-wide text-slate-300">{opt.label}</span>
              </button>
            );
          })}
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-[10px] font-black uppercase tracking-widest text-slate-500">
            Ping
          </div>
        </div>
      </motion.div>
    </div>
  );
};
