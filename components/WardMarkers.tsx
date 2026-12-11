import React, { useEffect, useState } from 'react';
import { Html } from '@react-three/drei';
import { GameEngine } from '../game/engine';
import { Ward } from '../game/types';

// World-anchored ward markers (inside the R3F Canvas). Driven by engine
// 'ward' events plus the synced ward list; expired wards are pruned.
export const WardMarkers: React.FC<{ engine: GameEngine }> = ({ engine }) => {
  const [wards, setWards] = useState<Ward[]>([]);

  useEffect(() => {
    const sync = () => {
      const now = Date.now();
      setWards(engine.wards.filter((w) => w.expiresAt > now));
    };
    const off = engine.on('ward', sync);
    sync();
    const id = setInterval(sync, 1000);
    return () => {
      off();
      clearInterval(id);
    };
  }, [engine]);

  return (
    <>
      {wards.map((w) => (
        <Html key={w.id} position={[w.x, 40, w.y]} center zIndexRange={[500, 0]} style={{ pointerEvents: 'none' }}>
          <div className="flex flex-col items-center select-none pointer-events-none">
            <div
              className="w-4 h-4 rotate-45 border-2 bg-slate-950/70"
              style={{
                borderColor: w.team === 'BLUE' ? '#22d3ee' : '#f472b6',
                boxShadow: `0 0 12px ${w.team === 'BLUE' ? '#22d3ee' : '#f472b6'}`,
              }}
            />
          </div>
        </Html>
      ))}
    </>
  );
};
