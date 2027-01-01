import React, { useState } from 'react';
import { ExternalLink, Play, Save, RotateCcw } from 'lucide-react';
import {
  detectIsMac,
  formatKeyCode,
  type GraphicsQuality,
  type HudSnapshot,
  type Keybinds,
  type TimePreset,
} from '../game/types';

type PauseTab = 'main' | 'settings' | 'controls' | 'credits';

interface PauseMenuProps {
  hud: HudSnapshot;
  initialTab?: PauseTab;
  onResume: () => void;
  onSave: () => void;
  onMainMenu: () => void;
  onQuality: (q: GraphicsQuality) => void;
  onTimePreset: (t: TimePreset) => void;
  onToggleWeather: () => void;
  onVolumes: (master: number, radio: number, muted: boolean) => void;
  onSensitivity: (sens: number, invertY: boolean) => void;
  onRebind: (action: keyof Keybinds, code: string) => void;
}

export const PauseMenu: React.FC<PauseMenuProps> = ({
  hud,
  initialTab = 'main',
  onResume,
  onSave,
  onMainMenu,
  onQuality,
  onTimePreset,
  onToggleWeather,
  onVolumes,
  onSensitivity,
  onRebind,
}) => {
  const [tab, setTab] = useState<PauseTab>(initialTab);
  const [rebinding, setRebinding] = useState<keyof Keybinds | null>(null);
  const isMac = detectIsMac();

  const handleBindClick = (action: keyof Keybinds) => {
    setRebinding(action);
    const listener = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      onRebind(action, e.code);
      setRebinding(null);
      window.removeEventListener('keydown', listener, true);
    };
    window.addEventListener('keydown', listener, true);
  };

  const s = hud.settings;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4"
      style={{ background: 'rgba(5,9,17,0.84)' }}
    >
      <div
        className="w-full max-w-xl rounded-xl border border-white/15 overflow-hidden flex flex-col max-h-[88vh]"
        style={{ background: 'rgba(11,17,30,0.98)' }}
      >
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between">
          <h2 className="font-display text-3xl font-bold text-white tracking-wide">
            Paused
          </h2>
          <div className="flex items-center gap-1">
            {(['main', 'settings', 'controls', 'credits'] as PauseTab[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`px-3 py-1.5 text-xs font-medium rounded capitalize cursor-pointer ${
                  tab === t ? 'bg-amber-500 text-slate-950 font-semibold' : 'text-slate-300 hover:bg-white/10'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        <div className="p-6 overflow-y-auto nc-scroll space-y-4">
          {tab === 'main' && (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="p-3 rounded border border-white/10 bg-white/[0.03]">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400">Cash</div>
                  <div className="font-display text-2xl font-bold text-emerald-400 tabular-nums">${hud.cash.toLocaleString()}</div>
                </div>
                <div className="p-3 rounded border border-white/10 bg-white/[0.03]">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400">Missions</div>
                  <div className="font-display text-2xl font-bold text-white tabular-nums">{hud.completedMissions.length}/10</div>
                </div>
                <div className="p-3 rounded border border-white/10 bg-white/[0.03]">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400">Distance</div>
                  <div className="font-display text-2xl font-bold text-cyan-300 tabular-nums">{hud.distanceTraveled}m</div>
                </div>
              </div>

              <button
                type="button"
                onClick={onResume}
                className="w-full py-3 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" /> Resume
              </button>
              <button
                type="button"
                onClick={onSave}
                className="w-full py-2.5 rounded border border-white/20 hover:border-emerald-400 text-white text-sm font-medium flex items-center justify-center gap-2 cursor-pointer"
              >
                <Save className="w-4 h-4 text-emerald-400" /> Save Progress
              </button>
              <button
                type="button"
                onClick={onMainMenu}
                className="w-full py-2.5 rounded border border-white/15 hover:border-white/35 text-slate-200 text-sm font-medium flex items-center justify-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" /> Main Menu
              </button>
            </div>
          )}

          {tab === 'settings' && (
            <div className="space-y-4">
              <div>
                <label className="text-xs text-slate-300 font-medium block mb-1.5">
                  Graphics Quality
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['low', 'medium', 'high'] as GraphicsQuality[]).map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => onQuality(q)}
                      className={`py-2 rounded text-xs font-semibold capitalize border cursor-pointer ${
                        s.quality === q
                          ? 'bg-amber-500 text-slate-950 border-amber-400'
                          : 'border-white/15 text-slate-200 hover:border-white/35'
                      }`}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs text-slate-300 font-medium block mb-1.5">
                  Time of Day & Weather
                </label>
                <div className="grid grid-cols-5 gap-1.5">
                  {(['golden', 'day', 'dusk', 'night', 'cycle'] as TimePreset[]).map((tp) => (
                    <button
                      key={tp}
                      type="button"
                      onClick={() => onTimePreset(tp)}
                      className={`py-1.5 rounded text-[11px] font-medium capitalize border cursor-pointer ${
                        s.timePreset === tp
                          ? 'bg-cyan-400 text-slate-950 border-cyan-300'
                          : 'border-white/15 text-slate-200 hover:border-white/35'
                      }`}
                    >
                      {tp}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={onToggleWeather}
                  className="mt-2 w-full py-2 rounded border border-white/20 text-xs text-white hover:border-cyan-400 cursor-pointer"
                >
                  Weather: {s.weather === 'rain' ? 'Rain (Wet Roads & Puddles)' : 'Clear Coastal Sky'} — Toggle
                </button>
              </div>

              <div className="space-y-2.5">
                <label className="block text-xs text-slate-300">
                  Master Volume ({Math.round(s.masterVolume * 100)}%)
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={s.masterVolume}
                    onChange={(e) => onVolumes(parseFloat(e.target.value), s.radioVolume, s.muted)}
                    className="w-full mt-1"
                  />
                </label>
                <label className="block text-xs text-slate-300">
                  Car Radio Volume ({Math.round(s.radioVolume * 100)}%)
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={s.radioVolume}
                    onChange={(e) => onVolumes(s.masterVolume, parseFloat(e.target.value), s.muted)}
                    className="w-full mt-1"
                  />
                </label>
                <label className="block text-xs text-slate-300">
                  Look Sensitivity ({s.sensitivity.toFixed(1)}×)
                  <input
                    type="range"
                    min={0.4}
                    max={2.2}
                    step={0.1}
                    value={s.sensitivity}
                    onChange={(e) => onSensitivity(parseFloat(e.target.value), s.invertY)}
                    className="w-full mt-1"
                  />
                </label>
              </div>
            </div>
          )}

          {tab === 'controls' && (
            <div className="space-y-1.5">
              <div className="text-xs text-slate-400 mb-2">
                Click any binding and press a key ({isMac ? 'macOS' : 'Windows'} labels). Gamepad supported automatically.
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(Object.keys(s.keybinds) as (keyof Keybinds)[]).map((action) => (
                  <button
                    key={action}
                    type="button"
                    onClick={() => handleBindClick(action)}
                    className="flex items-center justify-between px-3 py-2 rounded border border-white/15 hover:border-amber-400 text-xs cursor-pointer"
                  >
                    <span className="text-slate-300 capitalize">{action.replace(/([A-Z])/g, ' $1')}</span>
                    <span className="font-mono-num text-amber-300 font-semibold">
                      {rebinding === action ? 'Press key...' : formatKeyCode(s.keybinds[action], isMac)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {tab === 'credits' && (
            <div className="space-y-3 text-xs text-slate-300 leading-relaxed">
              <div className="p-3.5 rounded border border-white/15 bg-white/[0.03]">
                <div className="font-display text-2xl font-bold text-white">Created by Ankush</div>
                <div className="flex flex-wrap gap-4 mt-2">
                  <a
                    href="https://github.com/Trustmm5"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-cyan-300 hover:underline"
                  >
                    GitHub <ExternalLink className="w-3 h-3" />
                  </a>
                  <a
                    href="https://www.linkedin.com/in/ankush-28b0a4360/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-cyan-300 hover:underline"
                  >
                    LinkedIn <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
              <div>
                <div className="font-semibold text-white mb-1">Asset & Software Licenses</div>
                <ul className="space-y-1 text-[11px] text-slate-300">
                  <li>· All 3D models, textures, normal/roughness/AO maps, shaders & audio: 100% original procedural (CC0 / MIT).</li>
                  <li>· Three.js — MIT License.</li>
                  <li>· Rapier3D (`@dimforge/rapier3d-compat`) — Apache 2.0 License.</li>
                  <li>· React & Lucide Icons — MIT / ISC Licenses.</li>
                </ul>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
