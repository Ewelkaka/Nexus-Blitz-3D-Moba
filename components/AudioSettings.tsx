import React, { useState } from 'react';
import { Volume2, VolumeX, RotateCcw, X } from 'lucide-react';
import { soundManager, AudioSettings as Settings, DEFAULT_AUDIO_SETTINGS } from '../game/SoundManager';

const ROWS: { key: keyof Omit<Settings, 'muted'>; label: string }[] = [
  { key: 'master', label: 'Master' },
  { key: 'music', label: 'Music' },
  { key: 'sfx', label: 'Effects' },
  { key: 'ambient', label: 'Ambient' },
  { key: 'voice', label: 'Announcer' },
];

export const AudioSettings: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [settings, setSettings] = useState<Settings>(() => soundManager.getSettings());

  const update = (patch: Partial<Settings>) => {
    soundManager.setSettings(patch);
    setSettings(soundManager.getSettings());
  };

  return (
    <div className="absolute inset-0 z-[110] flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4" onClick={onClose}>
      <div
        className="w-full max-w-sm bg-slate-900 border border-slate-700 rounded-2xl p-6 space-y-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-black uppercase italic tracking-tight text-white">Audio</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-white transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-3">
          {ROWS.map(({ key, label }) => (
            <div key={key} className="flex items-center gap-3">
              <span className="w-20 text-[11px] font-bold uppercase tracking-widest text-slate-400">{label}</span>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(settings[key] * 100)}
                onChange={(e) => update({ [key]: Number(e.target.value) / 100 } as Partial<Settings>)}
                className="flex-1 accent-violet-500"
                aria-label={`${label} volume`}
              />
              <span className="w-10 text-right text-xs font-mono text-slate-300 tabular-nums">
                {Math.round(settings[key] * 100)}
              </span>
            </div>
          ))}
        </div>

        <div className="flex gap-2 pt-2">
          <button
            onClick={() => update({ muted: !settings.muted })}
            className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl font-bold uppercase tracking-widest text-xs transition-all ${
              settings.muted ? 'bg-red-600 hover:bg-red-500 text-white' : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
            }`}
          >
            {settings.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            {settings.muted ? 'Muted' : 'Mute'}
          </button>
          <button
            onClick={() => {
              soundManager.resetSettings();
              setSettings({ ...DEFAULT_AUDIO_SETTINGS });
            }}
            className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold uppercase tracking-widest text-xs transition-all"
          >
            <RotateCcw className="w-4 h-4" /> Reset
          </button>
        </div>
        <p className="text-[10px] text-slate-500 text-center">Settings save automatically on this device.</p>
      </div>
    </div>
  );
};
