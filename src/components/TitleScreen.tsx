import React from 'react';
import { Play, RotateCcw, SlidersHorizontal, ExternalLink } from 'lucide-react';
import { detectIsMac, formatKeyCode, type Keybinds } from '../game/types';

interface TitleScreenProps {
  hasSave: boolean;
  keybinds: Keybinds;
  onStart: () => void;
  onContinue: () => void;
  onOpenSettings: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  hasSave,
  keybinds,
  onStart,
  onContinue,
  onOpenSettings,
}) => {
  const isMac = detectIsMac();
  const k = (code: string) => formatKeyCode(code, isMac);

  return (
    <div
      className="fixed inset-0 z-20 flex flex-col justify-between pointer-events-none"
      style={{
        background:
          'linear-gradient(90deg, rgba(7,11,20,0.82) 0%, rgba(7,11,20,0.38) 42%, rgba(7,11,20,0.06) 76%, rgba(7,11,20,0.18) 100%), linear-gradient(0deg, rgba(7,11,20,0.72) 0%, rgba(7,11,20,0.0) 18%)',
      }}
    >
      {/* Top quiet brand line */}
      <div className="flex items-center justify-between px-8 pt-6 md:px-12 md:pt-8">
        <div className="text-xs font-medium tracking-[0.22em] text-amber-200/85 uppercase hud-text-shadow">
          Open-World Action Driving
        </div>
        <div className="flex items-center gap-4 text-xs text-slate-200/80 hud-text-shadow pointer-events-auto">
          <span>Created by Ankush</span>
          <a
            href="https://github.com/Trustmm5"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-slate-100 hover:text-amber-300 transition-colors"
            aria-label="Ankush GitHub profile"
          >
            GitHub <ExternalLink className="w-3 h-3" />
          </a>
          <a
            href="https://www.linkedin.com/in/ankush-28b0a4360/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-slate-100 hover:text-amber-300 transition-colors"
            aria-label="Ankush LinkedIn profile"
          >
            LinkedIn <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      {/* Left-third negative-space title lockup & primary actions */}
      <div className="px-8 md:px-14 max-w-xl pointer-events-auto">
        <svg
          viewBox="0 0 460 128"
          className="w-full max-w-[420px] h-auto mb-3"
          role="img"
          aria-label="Neon Coast"
        >
          {/* Coastal sunset disc & horizon waves emblem */}
          <defs>
            <linearGradient id="ncSunGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ffd166" />
              <stop offset="55%" stopColor="#ff8c42" />
              <stop offset="100%" stopColor="#ff476f" />
            </linearGradient>
          </defs>
          <circle cx="42" cy="58" r="32" fill="url(#ncSunGrad)" opacity="0.95" />
          <rect x="6" y="57" width="72" height="3" fill="#0b1220" />
          <rect x="10" y="65" width="64" height="3.5" fill="#0b1220" />
          <rect x="18" y="74" width="48" height="4" fill="#0b1220" />
          <rect x="2" y="88" width="80" height="2.5" rx="1" fill="#22d3ee" />
          {/* Wordmark */}
          <text
            x="96"
            y="62"
            fill="#f8fafc"
            fontFamily="Barlow Condensed, sans-serif"
            fontWeight="800"
            fontSize="64"
            letterSpacing="4"
          >
            NEON
          </text>
          <text
            x="96"
            y="108"
            fill="#ff9f43"
            fontFamily="Barlow Condensed, sans-serif"
            fontWeight="700"
            fontSize="50"
            letterSpacing="11"
          >
            COAST
          </text>
        </svg>

        <p className="text-sm md:text-base text-slate-200/90 leading-relaxed mb-7 max-w-md hud-text-shadow">
          Six seamless districts. Eight vehicles. Ten heist missions under a living sunset sky.
        </p>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            data-start="true"
            onClick={onStart}
            className="inline-flex items-center gap-2.5 px-7 py-3 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm tracking-wide rounded-md transition-colors cursor-pointer shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
          >
            <Play className="w-4 h-4 fill-current" />
            Play
          </button>

          {hasSave && (
            <button
              type="button"
              onClick={onContinue}
              className="inline-flex items-center gap-2 px-5 py-3 text-slate-100 hover:text-white border border-white/25 hover:border-white/50 text-sm font-medium rounded-md transition-colors cursor-pointer"
              style={{ background: 'rgba(11,17,30,0.82)' }}
            >
              <RotateCcw className="w-4 h-4" />
              Continue
            </button>
          )}

          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-2 px-4 py-3 text-slate-200 hover:text-white border border-white/20 hover:border-white/40 text-sm font-medium rounded-md transition-colors cursor-pointer"
            style={{ background: 'rgba(11,17,30,0.68)' }}
          >
            <SlidersHorizontal className="w-4 h-4" />
            Settings
          </button>
        </div>
      </div>

      {/* Single flat control hint line */}
      <div className="px-8 pb-6 md:px-12 md:pb-8 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-200/80 hud-text-shadow">
        <div className="font-mono-num tracking-wide">
          {k(keybinds.forward)}{k(keybinds.left)}{k(keybinds.backward)}{k(keybinds.right)} Move · {k(keybinds.sprint)} Sprint · {k(keybinds.jump)} Jump/Drift · {k(keybinds.interact)} Vehicle · {k(keybinds.weaponWheel)} Weapons · {k(keybinds.map)} Map · {k(keybinds.phone)} Phone · {k(keybinds.pause)} Pause
        </div>
        <div className="text-slate-300/70">
          {isMac ? 'macOS' : 'Windows'} · Keyboard, Mouse & Gamepad
        </div>
      </div>
    </div>
  );
};
