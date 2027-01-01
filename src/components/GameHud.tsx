import React, { useEffect, useRef } from 'react';
import {
  Map as MapIcon,
  Smartphone,
  Pause,
  Volume2,
  VolumeX,
  Star,
  Radio,
  Shield,
  Zap,
  Crosshair,
} from 'lucide-react';
import {
  detectIsMac,
  formatKeyCode,
  RADIO_STATIONS,
  WEAPONS_BY_ID,
  type HudSnapshot,
} from '../game/types';
import { ROAD_XS, ROAD_ZS } from '../game/world';

interface GameHudProps {
  hud: HudSnapshot;
  onOpenMap: () => void;
  onOpenPhone: () => void;
  onPause: () => void;
  onToggleMute: () => void;
  onCycleRadio: () => void;
  onOpenWeaponWheel: () => void;
}

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  onOpenMap,
  onOpenPhone,
  onPause,
  onToggleMute,
  onCycleRadio,
  onOpenWeaponWheel,
}) => {
  const minimapRef = useRef<HTMLCanvasElement | null>(null);
  const isMac = detectIsMac();
  const kb = hud.settings.keybinds;
  const weapon = WEAPONS_BY_ID[hud.equippedWeapon];

  // Render live road/district/entity minimap canvas
  useEffect(() => {
    const canvas = minimapRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    const scale = 0.62; // px per meter

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#0c1d30'; // ocean
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.translate(W / 2, H / 2);

    const tx = (wx: number) => (wx - hud.playerX) * scale;
    const tz = (wz: number) => (wz - hud.playerZ) * scale;

    // Landmass block
    ctx.fillStyle = '#1e2736';
    ctx.fillRect(tx(-142), tz(-260), 420 * scale, 510 * scale);
    // Beach strip
    ctx.fillStyle = '#6c5a3e';
    ctx.fillRect(tx(-152), tz(-240), 26 * scale, 330 * scale);
    // Suburbs green
    ctx.fillStyle = '#1e3528';
    ctx.fillRect(tx(84), tz(-50), 190 * scale, 260 * scale);
    // Crest hills
    ctx.fillStyle = '#25382e';
    ctx.fillRect(tx(58), tz(-240), 220 * scale, 190 * scale);

    // Roads
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = Math.max(2, 13 * scale);
    for (const rx of ROAD_XS) {
      ctx.beginPath();
      ctx.moveTo(tx(rx), tz(-212));
      ctx.lineTo(tx(rx), tz(204));
      ctx.stroke();
    }
    for (const rz of ROAD_ZS) {
      ctx.beginPath();
      ctx.moveTo(tx(-124), tz(rz));
      ctx.lineTo(tx(216), tz(rz));
      ctx.stroke();
    }

    // Police search radius circle
    if (hud.wantedStars > 0 && hud.searchRadius > 0) {
      ctx.strokeStyle = hud.isPoliceSearching ? 'rgba(251,191,36,0.65)' : 'rgba(239,68,68,0.65)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, hud.searchRadius * scale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // GPS route line
    if (hud.gpsTarget) {
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(tx(hud.gpsTarget.x), tz(hud.gpsTarget.z));
      ctx.stroke();
    }

    // Entity blips
    for (const d of hud.minimapDots) {
      const mx = tx(d.x);
      const mz = tz(d.z);
      if (mx < -W / 2 - 4 || mx > W / 2 + 4 || mz < -H / 2 - 4 || mz > H / 2 + 4) continue;
      ctx.beginPath();
      if (d.kind === 'target') {
        ctx.fillStyle = '#fbbf24';
        ctx.arc(mx, mz, 5, 0, Math.PI * 2);
      } else if (d.kind === 'police' || d.kind === 'heli') {
        ctx.fillStyle = '#38bdf8';
        ctx.arc(mx, mz, d.kind === 'heli' ? 5 : 3.5, 0, Math.PI * 2);
      } else if (d.kind === 'gang') {
        ctx.fillStyle = '#f43f5e';
        ctx.arc(mx, mz, 3.8, 0, Math.PI * 2);
      } else if (d.kind === 'vehicle') {
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(mx - 2.5, mz - 2.5, 5, 5);
        continue;
      } else {
        ctx.fillStyle = 'rgba(148,163,184,0.65)';
        ctx.arc(mx, mz, 2, 0, Math.PI * 2);
      }
      ctx.fill();
    }

    // Player heading arrow
    ctx.rotate(-hud.playerHeading + Math.PI);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }, [hud]);

  const radioLabel = RADIO_STATIONS.find((s) => s.id === hud.radioStation)?.name ?? 'Off';

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none overflow-hidden">
      {/* Sniper Scope Overlay */}
      {hud.isScoped && (
        <div
          className="fixed inset-0 pointer-events-none flex items-center justify-center"
          style={{
            background:
              'radial-gradient(circle at center, transparent 28%, rgba(4,7,14,0.96) 52%)',
          }}
        >
          <div className="w-[46vw] h-[1px] bg-emerald-400/75" />
          <div className="absolute h-[46vh] w-[1px] bg-emerald-400/75" />
        </div>
      )}

      {/* Center Crosshair & Hitmarker */}
      {!hud.inVehicle && !hud.isScoped && (
        <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none">
          <div
            className={`w-2 h-2 rounded-full border transition-transform ${
              hud.hitMarkerTimer > 0
                ? 'border-amber-400 scale-150 bg-amber-300/60'
                : 'border-white/85 bg-white/30'
            }`}
          />
        </div>
      )}

      {/* Top-Left: Wanted Stars & Active Mission Objective */}
      <div className="absolute top-4 left-4 flex flex-col gap-2 max-w-[300px]">
        {hud.wantedStars > 0 && (
          <div
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded"
            style={{ background: 'rgba(9,14,24,0.82)', border: '1px solid rgba(255,255,255,0.14)' }}
          >
            {[1, 2, 3, 4, 5].map((s) => (
              <Star
                key={s}
                className={`w-4 h-4 ${
                  s <= hud.wantedStars
                    ? hud.isPoliceSearching
                      ? 'text-amber-400 fill-amber-400'
                      : 'text-rose-500 fill-rose-500'
                    : 'text-slate-600'
                }`}
              />
            ))}
            <span className="ml-1.5 text-[11px] font-semibold tracking-wider uppercase text-slate-200">
              {hud.isPoliceSearching ? 'Evading' : 'Wanted'}
            </span>
          </div>
        )}

        {(hud.activeMissionTitle || hud.activeActivityName) && (
          <div
            className="px-3 py-2 rounded"
            style={{ background: 'rgba(9,14,24,0.78)', border: '1px solid rgba(255,255,255,0.12)' }}
          >
            <div className="flex items-center justify-between gap-3">
              <span className="text-[11px] uppercase tracking-[0.14em] text-amber-400 font-semibold">
                {hud.activeActivityName ?? hud.activeMissionTitle}
              </span>
              {(hud.activeMissionTimer !== null || hud.activeActivityScore) && (
                <span className="text-xs font-mono-num text-white font-semibold">
                  {hud.activeActivityScore ?? `${hud.activeMissionTimer}s`}
                </span>
              )}
            </div>
            {hud.activeMissionObjective && !hud.activeActivityName && (
              <p className="text-xs text-slate-200/90 mt-0.5 leading-snug">
                {hud.activeMissionObjective}
              </p>
            )}
            {hud.gpsDistance !== null && (
              <div className="text-[11px] text-cyan-300 font-mono-num mt-1">
                {hud.gpsDistance}m to waypoint
              </div>
            )}
          </div>
        )}
      </div>

      {/* Top-Right: Cash, Hero, Time & Compact Utility Buttons */}
      <div className="absolute top-4 right-4 flex flex-col items-end gap-2">
        <div className="flex items-center gap-2 pointer-events-auto">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => { e.currentTarget.blur(); onOpenMap(); }}
            aria-label="Open map"
            className="p-2 rounded text-slate-200 hover:text-white border border-white/15 hover:border-white/35 cursor-pointer transition-colors"
            style={{ background: 'rgba(9,14,24,0.82)' }}
          >
            <MapIcon className="w-4 h-4" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => { e.currentTarget.blur(); onOpenPhone(); }}
            aria-label="Open phone"
            className="p-2 rounded text-slate-200 hover:text-white border border-white/15 hover:border-white/35 cursor-pointer transition-colors"
            style={{ background: 'rgba(9,14,24,0.82)' }}
          >
            <Smartphone className="w-4 h-4" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => { e.currentTarget.blur(); onToggleMute(); }}
            aria-label={hud.settings.muted ? 'Unmute audio' : 'Mute audio'}
            className="p-2 rounded text-slate-200 hover:text-white border border-white/15 hover:border-white/35 cursor-pointer transition-colors"
            style={{ background: 'rgba(9,14,24,0.82)' }}
          >
            {hud.settings.muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => { e.currentTarget.blur(); onPause(); }}
            aria-label="Pause game"
            className="p-2 rounded text-slate-200 hover:text-white border border-white/15 hover:border-white/35 cursor-pointer transition-colors"
            style={{ background: 'rgba(9,14,24,0.82)' }}
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>

        <div className="text-right hud-text-shadow">
          <div className="font-display text-3xl font-bold text-emerald-400 leading-none tabular-nums">
            ${hud.cash.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-200/85 mt-1 font-medium">
            {hud.heroName} · {hud.timeOfDayLabel}
          </div>
        </div>
      </div>

      {/* Transient Toast Banner */}
      {hud.toastText && (
        <div
          className="fixed top-20 left-1/2 -translate-x-1/2 px-4 py-2 rounded text-xs font-semibold tracking-wide pointer-events-none"
          style={{
            background:
              hud.toastKind === 'reward'
                ? 'rgba(6,78,59,0.92)'
                : hud.toastKind === 'alert'
                ? 'rgba(136,19,55,0.92)'
                : 'rgba(9,14,24,0.9)',
            border: '1px solid rgba(255,255,255,0.2)',
            color: '#f8fafc',
          }}
        >
          {hud.toastText}
        </div>
      )}

      {/* Center-bottom Contextual Interaction Prompt */}
      {hud.interactionPrompt && (
        <div
          className="fixed bottom-24 left-1/2 -translate-x-1/2 px-3.5 py-1.5 rounded text-xs text-slate-100 font-medium"
          style={{ background: 'rgba(9,14,24,0.88)', border: '1px solid rgba(255,255,255,0.22)' }}
        >
          <span className="font-mono-num text-amber-400 font-semibold mr-1.5">
            {hud.nearShopKind && !hud.interactionPrompt.startsWith('Enter')
              ? formatKeyCode(kb.phone, isMac)
              : formatKeyCode(kb.interact, isMac)}
          </span>
          {hud.interactionPrompt}
        </div>
      )}

      {/* Bottom-Left: Minimap + Health / Armour / Stamina / Ability Bars */}
      <div className="absolute bottom-4 left-4 flex flex-col gap-2">
        <div
          className="rounded overflow-hidden relative"
          style={{
            width: 184,
            height: 122,
            border: '1px solid rgba(255,255,255,0.22)',
            background: '#0c1d30',
          }}
        >
          <canvas ref={minimapRef} width={184} height={122} className="block w-full h-full" />
          <div
            className="absolute bottom-1 left-2 text-[10px] font-semibold tracking-wider uppercase text-white hud-text-shadow"
          >
            {hud.districtName}
          </div>
        </div>

        {/* Vitality Bars */}
        <div className="w-[184px] grid grid-cols-3 gap-1">
          <div className="h-2 bg-slate-900/90 rounded-sm overflow-hidden border border-white/10" title="Health">
            <div className="h-full bg-emerald-400 transition-all duration-150" style={{ width: `${hud.health}%` }} />
          </div>
          <div className="h-2 bg-slate-900/90 rounded-sm overflow-hidden border border-white/10" title="Armour">
            <div className="h-full bg-sky-400 transition-all duration-150" style={{ width: `${hud.armour}%` }} />
          </div>
          <div className="h-2 bg-slate-900/90 rounded-sm overflow-hidden border border-white/10" title="Ability / Stamina">
            <div
              className={`h-full transition-all duration-150 ${hud.abilityActive ? 'bg-cyan-300' : 'bg-amber-400'}`}
              style={{ width: `${hud.abilityCharge * 100}%` }}
            />
          </div>
        </div>
        <div className="flex items-center justify-between text-[10px] font-mono-num text-slate-200/85 hud-text-shadow px-0.5">
          <span>HP {hud.health}</span>
          <span className="inline-flex items-center gap-0.5"><Shield className="w-2.5 h-2.5 text-sky-400" />{hud.armour}</span>
          <span className="inline-flex items-center gap-0.5">
            <Zap className="w-2.5 h-2.5 text-amber-400" />
            {formatKeyCode(kb.ability, isMac)}
          </span>
        </div>
      </div>

      {/* Bottom-Right: Active Weapon/Ammo OR Vehicle Speedometer & Radio */}
      <div className="absolute bottom-4 right-4 flex flex-col items-end gap-2">
        {hud.inVehicle ? (
          <div
            className="px-4 py-2.5 rounded text-right min-w-[190px]"
            style={{ background: 'rgba(9,14,24,0.86)', border: '1px solid rgba(255,255,255,0.16)' }}
          >
            <div className="flex items-baseline justify-end gap-1.5">
              <span className="font-display text-4xl font-bold text-white leading-none tabular-nums">
                {hud.vehicleSpeedKmh}
              </span>
              <span className="text-[11px] font-semibold text-amber-400">KM/H</span>
            </div>
            <div className="text-xs text-slate-200 font-medium mt-0.5">
              {hud.vehicleName} {hud.vehicleDrifting ? '· DRIFT' : ''}
            </div>
            <div className="mt-2 h-1.5 bg-slate-800 rounded overflow-hidden">
              <div
                className="h-full bg-cyan-400 transition-all duration-100"
                style={{ width: `${Math.round(hud.vehicleNitro * 100)}%` }}
              />
            </div>
            <div className="flex items-center justify-between mt-1.5 text-[10px] text-slate-300 pointer-events-auto">
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => { e.currentTarget.blur(); onCycleRadio(); }}
                className="inline-flex items-center gap-1 hover:text-amber-300 cursor-pointer"
              >
                <Radio className="w-3 h-3" /> {radioLabel}
              </button>
              <span className="font-mono-num">Hull {hud.vehicleHealth}%</span>
            </div>
          </div>
        ) : (
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => { e.currentTarget.blur(); onOpenWeaponWheel(); }}
            className="px-4 py-2.5 rounded text-right pointer-events-auto cursor-pointer hover:border-amber-400/60 transition-colors"
            style={{ background: 'rgba(9,14,24,0.84)', border: '1px solid rgba(255,255,255,0.16)' }}
            aria-label="Open weapon wheel"
          >
            <div className="flex items-center justify-end gap-2">
              <Crosshair className="w-4 h-4 text-amber-400" />
              <span className="text-sm font-semibold text-white">{weapon.name}</span>
            </div>
            <div className="font-display text-2xl font-bold text-slate-100 leading-tight tabular-nums mt-0.5">
              {weapon.isMelee
                ? 'MELEE'
                : hud.isReloading
                ? 'RELOAD...'
                : `${hud.ammoInMag} / ${hud.ammoReserve}`}
            </div>
            <div className="text-[10px] font-mono-num text-slate-300/80">
              {formatKeyCode(kb.weaponWheel, isMac)} Wheel · {formatKeyCode(kb.reload, isMac)} Reload
            </div>
          </button>
        )}
      </div>
    </div>
  );
};
