import React from 'react';

// Boot screen for Aether Rift. Deliberately dependency-free (React only):
// no engine, no socket, no motion, no 3D stack. It must render even when
// WebGL2 is unavailable or the 3D chunk fails to load.
function detectWebGL2(): boolean {
  try {
    if (typeof document === 'undefined') return false;
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return false;
    const loseExt = gl.getExtension('WEBGL_lose_context');
    if (loseExt) loseExt.loseContext();
    return true;
  } catch {
    return false;
  }
}

interface BootScreenProps {
  onLaunch: () => void;
}

export const BootScreen: React.FC<BootScreenProps> = ({ onLaunch }) => {
  const [webgl2] = React.useState(() => detectWebGL2());

  return (
    <div className="absolute inset-0 flex items-center justify-center bg-slate-950 p-8">
      <div className="absolute top-0 left-1/4 w-96 h-96 bg-blue-600/10 blur-[120px] rounded-full pointer-events-none" />
      <div className="absolute bottom-0 right-1/4 w-96 h-96 bg-red-600/10 blur-[120px] rounded-full pointer-events-none" />
      <div className="relative text-center space-y-8 max-w-md w-full">
        <div className="space-y-2">
          <svg className="w-16 h-16 mx-auto text-blue-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 2 L20 7 V17 L12 22 L4 17 V7 Z" />
            <path d="M12 2 V22" opacity="0.5" />
            <path d="M4 7 L20 17" opacity="0.5" />
            <path d="M20 7 L4 17" opacity="0.5" />
          </svg>
          <h1 className="text-6xl font-black tracking-tighter italic uppercase text-transparent bg-clip-text bg-gradient-to-b from-white to-slate-500">
            Aether Rift
          </h1>
          <p className="text-slate-400 font-mono tracking-widest uppercase text-sm">Taktyczne starcie 3D</p>
        </div>

        <div className="bg-slate-900/50 p-8 rounded-3xl border border-slate-800 backdrop-blur-xl space-y-6">
          <p className="text-slate-400 text-sm">
            Wybierz bohatera, prowadź armię i zniszcz wrogi Nexus.
          </p>
          <button
            onClick={onLaunch}
            className="group relative w-full px-8 py-4 bg-blue-600 rounded-2xl font-bold uppercase tracking-widest hover:bg-blue-500 transition-all active:scale-95 overflow-hidden shadow-lg shadow-blue-500/20 text-white"
          >
            <span className="relative z-10">Uruchom grę</span>
            <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent -translate-x-full group-hover:translate-x-full transition-transform duration-1000" />
          </button>
          <div className={`text-xs font-mono uppercase tracking-widest flex items-center justify-center gap-2 ${webgl2 ? 'text-emerald-400' : 'text-amber-400'}`}>
            <span className={`w-2 h-2 rounded-full ${webgl2 ? 'bg-emerald-500' : 'bg-amber-500 animate-pulse'}`} />
            {webgl2 ? 'WebGL2: dostępne' : 'WebGL2: niedostępne — gra uruchomi tryb awaryjny 2D'}
          </div>
        </div>
      </div>
    </div>
  );
};
