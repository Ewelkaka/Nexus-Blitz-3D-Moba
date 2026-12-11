import React, { useState } from 'react';
import { X, RotateCcw, Gamepad2, MousePointer2, Keyboard } from 'lucide-react';
import {
  controls, updateControls, resetControls, keyConflict,
  ControlSettings as Settings, ControlScheme, CameraMode, DEFAULT_CONTROLS,
} from '../game/controlSettings';
import { isSparkEnabled, setSparkEnabled } from '../game/sparkAssets';

function KeyCapture({ value, onPick, conflict }: { value: string; onPick: (k: string) => void; conflict: string | null }) {
  const [capturing, setCapturing] = useState(false);
  return (
    <div className="flex items-center gap-2">
      <button
        onClick={() => setCapturing(true)}
        onKeyDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (e.key === 'Escape') {
            setCapturing(false);
            return;
          }
          if (/^[a-zA-Z]$/.test(e.key)) {
            onPick(e.key.toLowerCase());
            setCapturing(false);
          }
        }}
        className={`w-12 py-1.5 rounded-lg border font-mono font-black text-sm transition-colors ${
          capturing
            ? 'border-amber-400 bg-amber-500/20 text-amber-200 animate-pulse'
            : 'border-slate-600 bg-slate-800 text-slate-200 hover:border-slate-500'
        }`}
        title="Click, then press a letter key"
      >
        {capturing ? '?' : value.toUpperCase()}
      </button>
      {conflict && <span className="text-[10px] text-amber-300">{conflict}</span>}
    </div>
  );
}

export const ControlSettings: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [, force] = useState(0);
  const refresh = () => force((n) => n + 1);
  const update = (patch: Partial<Settings>) => {
    updateControls(patch);
    refresh();
  };

  const amConflict = keyConflict(controls.attackMoveKey, controls.scheme);
  const stopConflict = keyConflict(controls.stopKey, controls.scheme);
  const dupConflict =
    controls.attackMoveKey === controls.stopKey ? 'Attack-move and Stop share a key' : null;

  return (
    <div className="absolute inset-0 z-[110] flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4" onClick={onClose}>
      <div
        className="w-full max-w-md bg-slate-900 border border-slate-700 rounded-2xl p-6 space-y-5 shadow-2xl max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-black uppercase italic tracking-tight text-white">Controls</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-white transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scheme */}
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-slate-400">
            <Keyboard className="w-3.5 h-3.5" /> Movement scheme
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(['MOBA', 'WASD'] as ControlScheme[]).map((s) => (
              <button
                key={s}
                onClick={() => update({ scheme: s })}
                className={`py-2.5 rounded-xl font-bold uppercase tracking-widest text-xs border transition-all ${
                  controls.scheme === s
                    ? 'border-violet-500 bg-violet-500/20 text-violet-200'
                    : 'border-slate-700 bg-slate-800/50 text-slate-400 hover:text-slate-200'
                }`}
              >
                {s === 'MOBA' ? 'Click to move' : 'WASD + mouse'}
              </button>
            ))}
          </div>
          <p className="text-[10px] text-slate-500">
            {controls.scheme === 'MOBA'
              ? 'Right-click moves and attacks. A issues attack-move, S stops.'
              : 'WASD steers directly (normalized diagonals). Right-click still attacks.'}
          </p>
        </div>

        {/* Attack + stop keys (MOBA scheme) */}
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-slate-400">
            <MousePointer2 className="w-3.5 h-3.5" /> Combat keys
          </div>
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-300">Attack-move</span>
            <KeyCapture value={controls.attackMoveKey} onPick={(k) => update({ attackMoveKey: k })} conflict={amConflict} />
          </div>
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-300">Stop</span>
            <KeyCapture value={controls.stopKey} onPick={(k) => update({ stopKey: k })} conflict={stopConflict} />
          </div>
          {dupConflict && <p className="text-[10px] text-amber-300">{dupConflict}</p>}
        </div>

        {/* Camera */}
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-slate-400">
            <Gamepad2 className="w-3.5 h-3.5" /> Camera (Space / Y)
          </div>
          <div className="grid grid-cols-3 gap-2">
            {(['locked', 'semi', 'free'] as CameraMode[]).map((m) => (
              <button
                key={m}
                onClick={() => update({ cameraMode: m })}
                className={`py-2 rounded-xl text-[11px] font-bold uppercase tracking-widest border transition-all ${
                  controls.cameraMode === m
                    ? 'border-blue-500 bg-blue-500/20 text-blue-200'
                    : 'border-slate-700 bg-slate-800/50 text-slate-400 hover:text-slate-200'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
          <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
            <span>Edge scrolling</span>
            <input
              type="checkbox"
              checked={controls.edgeScroll}
              onChange={(e) => update({ edgeScroll: e.target.checked })}
              className="w-4 h-4 accent-violet-500"
            />
          </label>
          <div className="flex items-center gap-3">
            <span className="w-24 text-[11px] text-slate-400 uppercase font-bold">Scroll speed</span>
            <input
              type="range" min={200} max={2500} step={50}
              value={controls.edgeSpeed}
              onChange={(e) => update({ edgeSpeed: Number(e.target.value) })}
              className="flex-1 accent-violet-500"
              disabled={!controls.edgeScroll}
            />
            <span className="w-12 text-right text-xs font-mono text-slate-300 tabular-nums">{controls.edgeSpeed}</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="w-24 text-[11px] text-slate-400 uppercase font-bold">Edge margin</span>
            <input
              type="range" min={4} max={80} step={2}
              value={controls.edgeMargin}
              onChange={(e) => update({ edgeMargin: Number(e.target.value) })}
              className="flex-1 accent-violet-500"
              disabled={!controls.edgeScroll}
            />
            <span className="w-12 text-right text-xs font-mono text-slate-300 tabular-nums">{controls.edgeMargin}px</span>
          </div>
          <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
            <span>Right-click moves (off = attack only)</span>
            <input
              type="checkbox"
              checked={controls.clickMove}
              onChange={(e) => update({ clickMove: e.target.checked })}
              className="w-4 h-4 accent-violet-500"
            />
          </label>
          <label
            className="flex items-center justify-between text-xs text-slate-300 cursor-pointer"
            title="Use validated Unity Spark models instead of shipped ones (off by default)"
          >
            <span>Unity Spark models (validated only)</span>
            <input
              type="checkbox"
              checked={isSparkEnabled()}
              onChange={(e) => {
                setSparkEnabled(e.target.checked);
                refresh();
              }}
              className="w-4 h-4 accent-violet-500"
            />
          </label>
        </div>

        <div className="flex gap-2">
          <button
            onClick={() => {
              resetControls();
              refresh();
            }}
            className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold uppercase tracking-widest text-xs transition-all"
          >
            <RotateCcw className="w-4 h-4" /> Defaults
          </button>
        </div>
        <p className="text-[10px] text-slate-500 text-center">
          Defaults restored: {DEFAULT_CONTROLS.scheme} · {DEFAULT_CONTROLS.cameraMode} · edge {DEFAULT_CONTROLS.edgeSpeed}. Settings save automatically.
        </p>
      </div>
    </div>
  );
};
