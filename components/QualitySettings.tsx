import React, { useSyncExternalStore } from 'react';
import { MonitorCog, RotateCcw, X } from 'lucide-react';
import {
  getQualityState, subscribeQuality, setQualitySelection, applyManualTier,
  resetQuality, PROFILES,
  type QualitySelection, type QualityTier,
} from '../game/qualityProfiles';

const OPTIONS: { value: QualitySelection; label: string; hint: string }[] = [
  { value: 'AUTO', label: 'Automatic', hint: 'Detect hardware, adapt live' },
  { value: 'LOW', label: 'Low', hint: 'No shadows/post, minimal FX' },
  { value: 'MEDIUM', label: 'Medium', hint: '1024 shadows, reduced FX' },
  { value: 'HIGH', label: 'High', hint: 'Full shadows, FX, post' },
  { value: 'ULTRA', label: 'Ultra', hint: 'Denser grass, higher DPR' },
];

function describe(tier: QualityTier): string {
  const p = PROFILES[tier];
  const sh = p.shadowMapSize === 0 ? 'shadows off' : `shadows ${p.shadowMapSize}`;
  return `${sh} · DPR ≤${p.pixelRatioCap} · grass ${p.grass} · FX ${Math.round(p.fxDensity * 100)}% · post ${p.postprocessing ? 'on' : 'off'}`;
}

export const QualitySettings: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const state = useSyncExternalStore(subscribeQuality, getQualityState);

  const pick = (value: QualitySelection) => {
    if (value === 'AUTO') {
      resetQuality();
      // Re-run detection on next match load; keep current effective now.
      setQualitySelection('AUTO');
    } else {
      applyManualTier(value);
    }
  };

  return (
    <div className="absolute inset-0 z-[110] flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4" onClick={onClose}>
      <div
        className="w-full max-w-sm bg-slate-900 border border-slate-700 rounded-2xl p-6 space-y-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-black uppercase italic tracking-tight text-white flex items-center gap-2">
            <MonitorCog className="w-5 h-5" /> Graphics
          </h3>
          <button onClick={onClose} className="text-slate-400 hover:text-white transition-colors" aria-label="Close graphics settings">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="text-[11px] font-bold uppercase tracking-widest text-slate-400">
          Active profile: <span className="text-cyan-300">{state.effective}</span>
          {state.selection === 'AUTO' && <span className="text-slate-500"> (auto)</span>}
        </div>
        <div className="text-xs font-mono text-slate-500">{describe(state.effective)}</div>

        <div className="space-y-2">
          {OPTIONS.map(({ value, label, hint }) => {
            const active = state.selection === value;
            return (
              <button
                key={value}
                onClick={() => pick(value)}
                className={`w-full text-left px-4 py-2.5 rounded-xl border transition-all ${
                  active
                    ? 'border-cyan-500 bg-cyan-950/40 text-white'
                    : 'border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200'
                }`}
              >
                <div className="text-xs font-bold uppercase tracking-widest">{label}</div>
                <div className="text-[11px] text-slate-400">{hint}</div>
              </button>
            );
          })}
        </div>

        <div className="text-[11px] text-slate-500">
          Shadows, resolution, grass, FX and post apply instantly. Antialiasing
          applies on the next match load.
        </div>

        <button
          onClick={() => pick('AUTO')}
          className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold uppercase tracking-widest text-xs transition-all"
        >
          <RotateCcw className="w-4 h-4" /> Restore automatic
        </button>
      </div>
    </div>
  );
};
