import React, { useEffect, useState } from 'react';
import { Html } from '@react-three/drei';
import { GameEngine } from '../game/engine';
import { Ping, PingType } from '../game/types';

const PING_STYLE: Record<PingType, { color: string; glyph: string; label: string }> = {
  [PingType.ATTACK]: { color: '#ef4444', glyph: '⚔', label: 'Attack' },
  [PingType.DEFEND]: { color: '#38bdf8', glyph: '⛨', label: 'Defend' },
  [PingType.DANGER]: { color: '#fbbf24', glyph: '!', label: 'Danger' },
  [PingType.ON_MY_WAY]: { color: '#34d399', glyph: '➤', label: 'On my way' },
};

// World-anchored ping markers (inside the R3F Canvas). Driven only by
// engine 'ping' events; expired pings are pruned on a 500ms interval.
export const PingMarkers: React.FC<{ engine: GameEngine }> = ({ engine }) => {
  const [pings, setPings] = useState<Ping[]>([]);

  useEffect(() => {
    const handle = (ping: Ping) => {
      if (!ping || !Number.isFinite(ping.x) || !Number.isFinite(ping.y)) return;
      setPings((prev) => [...prev.filter((p) => Date.now() - p.at < GameEngine.PING_TTL_MS), ping].slice(-20));
    };
    const off = engine.on('ping', handle);
    const id = setInterval(() => {
      setPings((prev) => {
        if (prev.length === 0) return prev;
        const now = Date.now();
        if (prev.every((p) => now - p.at < GameEngine.PING_TTL_MS)) return prev;
        return prev.filter((p) => now - p.at < GameEngine.PING_TTL_MS);
      });
    }, 500);
    return () => {
      off();
      clearInterval(id);
    };
  }, [engine]);

  return (
    <>
      {pings.map((p) => {
        const s = PING_STYLE[p.type] ?? PING_STYLE[PingType.DANGER];
        return (
          <Html key={p.id} position={[p.x, 60, p.y]} center zIndexRange={[500, 0]} style={{ pointerEvents: 'none' }}>
            <div className="flex flex-col items-center select-none pointer-events-none animate-ping" style={{ animationIterationCount: 3 }}>
              <div
                className="w-10 h-10 rounded-full flex items-center justify-center text-xl font-black border-[3px] bg-slate-950/70"
                style={{ borderColor: s.color, color: s.color, boxShadow: `0 0 18px ${s.color}` }}
              >
                {s.glyph}
              </div>
              <div
                className="mt-1 text-[10px] font-bold uppercase tracking-widest px-2 py-0.5 rounded-full bg-slate-950/70"
                style={{ color: s.color }}
              >
                {s.label}
              </div>
            </div>
          </Html>
        );
      })}
    </>
  );
};
