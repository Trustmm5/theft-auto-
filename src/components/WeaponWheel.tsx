import React from 'react';
import { WEAPON_LIST, type WeaponId } from '../game/types';

interface WeaponWheelProps {
  ownedWeapons: WeaponId[];
  equippedWeapon: WeaponId;
  weaponAmmo: Record<WeaponId, number>;
  onSelect: (id: WeaponId) => void;
  onClose: () => void;
}

export const WeaponWheel: React.FC<WeaponWheelProps> = ({
  ownedWeapons,
  equippedWeapon,
  weaponAmmo,
  onSelect,
  onClose,
}) => {
  const cx = 200;
  const cy = 200;
  const r = 134;

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center"
      style={{ background: 'rgba(6,10,18,0.68)' }}
      onClick={onClose}
    >
      <div
        className="relative w-[400px] h-[400px] max-w-[92vw] max-h-[92vw]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Center label */}
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <div className="text-[11px] tracking-[0.2em] uppercase text-amber-400 font-semibold">
            Arsenal
          </div>
          <div className="font-display text-2xl font-bold text-white mt-0.5">
            {WEAPON_LIST.find((w) => w.id === equippedWeapon)?.name}
          </div>
          <div className="text-xs text-slate-300 mt-0.5">Click slot or press 1–0</div>
        </div>

        {/* Radial weapon buttons */}
        {WEAPON_LIST.map((w, idx) => {
          const angle = (idx / WEAPON_LIST.length) * Math.PI * 2 - Math.PI / 2;
          const x = cx + Math.cos(angle) * r;
          const y = cy + Math.sin(angle) * r;
          const owned = ownedWeapons.includes(w.id);
          const active = equippedWeapon === w.id;
          return (
            <button
              key={w.id}
              type="button"
              disabled={!owned}
              onClick={() => {
                onSelect(w.id);
                onClose();
              }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 w-[92px] py-2 px-2 rounded text-center border transition-colors ${
                active
                  ? 'border-amber-400 text-slate-950 bg-amber-400 font-bold cursor-pointer'
                  : owned
                  ? 'border-white/25 text-white hover:border-amber-300 cursor-pointer'
                  : 'border-white/10 text-slate-500 cursor-not-allowed'
              }`}
              style={{
                left: `${(x / 400) * 100}%`,
                top: `${(y / 400) * 100}%`,
                background: active ? '#fbbf24' : owned ? 'rgba(13,20,34,0.94)' : 'rgba(9,13,22,0.72)',
              }}
            >
              <div className="text-[11px] font-semibold leading-tight truncate">{w.name}</div>
              <div className={`text-[10px] font-mono-num ${active ? 'text-slate-900' : 'text-slate-300'}`}>
                {!owned ? 'Locked' : w.isMelee ? '∞' : weaponAmmo[w.id] ?? 0}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
