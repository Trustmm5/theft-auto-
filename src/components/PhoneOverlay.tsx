import React, { useState } from 'react';
import {
  X,
  Flag,
  Car,
  Crosshair,
  Shirt,
  Users,
  Radio,
  Save,
  Trophy,
  ExternalLink,
} from 'lucide-react';
import { SIDE_ACTIVITIES, STORY_MISSIONS } from '../game/missions';
import {
  HERO_SPECS,
  PAINT_SWATCHES,
  RADIO_STATIONS,
  VEHICLE_SPECS,
  WEAPON_LIST,
  type HeroId,
  type HudSnapshot,
  type RadioStationId,
  type VehicleType,
  type WeaponId,
} from '../game/types';

type PhoneTab = 'missions' | 'activities' | 'garage' | 'shop' | 'heroes' | 'radio' | 'save';

interface PhoneOverlayProps {
  hud: HudSnapshot;
  initialTab?: PhoneTab;
  onClose: () => void;
  onStartMission: (idx: number) => void;
  onSetHeistApproach: (approach: 'stealth' | 'loud') => void;
  onStartActivity: (id: 'race' | 'taxi' | 'delivery' | 'range') => void;
  onSwitchHero: (id: HeroId) => void;
  onBuyWeapon: (id: WeaponId) => void;
  onBuyArmour: () => void;
  onOutfit: (heroId: HeroId, outfitId: string) => void;
  onCustomizeVehicle: (type: VehicleType, action: 'paint' | 'engine' | 'armor' | 'nitro' | 'repair' | 'summon', color?: number) => void;
  onRadio: (station: RadioStationId) => void;
  onSave: () => void;
}

export const PhoneOverlay: React.FC<PhoneOverlayProps> = ({
  hud,
  initialTab = 'missions',
  onClose,
  onStartMission,
  onSetHeistApproach,
  onStartActivity,
  onSwitchHero,
  onBuyWeapon,
  onBuyArmour,
  onOutfit,
  onCustomizeVehicle,
  onRadio,
  onSave,
}) => {
  const [tab, setTab] = useState<PhoneTab>(initialTab);
  const [selectedVeh, setSelectedVeh] = useState<VehicleType>(hud.vehicleType ?? 'sports');

  const tabs: { id: PhoneTab; label: string; icon: React.ReactNode }[] = [
    { id: 'missions', label: 'Story', icon: <Flag className="w-3.5 h-3.5" /> },
    { id: 'activities', label: 'Jobs', icon: <Trophy className="w-3.5 h-3.5" /> },
    { id: 'garage', label: 'Garage', icon: <Car className="w-3.5 h-3.5" /> },
    { id: 'shop', label: 'Shop', icon: <Crosshair className="w-3.5 h-3.5" /> },
    { id: 'heroes', label: 'Crew', icon: <Users className="w-3.5 h-3.5" /> },
    { id: 'radio', label: 'Radio', icon: <Radio className="w-3.5 h-3.5" /> },
    { id: 'save', label: 'Save', icon: <Save className="w-3.5 h-3.5" /> },
  ];

  const vSpec = VEHICLE_SPECS[selectedVeh];
  const vCustom = hud.vehicleCustoms[selectedVeh];

  return (
    <div
      className="fixed inset-0 z-30 flex items-end justify-end p-5 pointer-events-auto"
      style={{ background: 'rgba(5,9,17,0.52)' }}
      onClick={onClose}
    >
      <div
        className="w-[360px] max-w-[94vw] h-[580px] max-h-[88vh] rounded-2xl border border-white/20 flex flex-col overflow-hidden shadow-2xl"
        style={{ background: 'rgba(11,17,30,0.98)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Phone Status Bar */}
        <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold text-white">CoastPhone</div>
            <div className="text-[11px] text-emerald-400 font-mono-num">
              ${hud.cash.toLocaleString()} · {hud.timeOfDayLabel}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close phone"
            className="p-1.5 rounded text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Strip */}
        <div className="flex items-center gap-1 px-2 py-2 border-b border-white/10 overflow-x-auto nc-scroll">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                tab === t.id
                  ? 'bg-amber-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>

        {/* App Content */}
        <div className="flex-1 overflow-y-auto nc-scroll p-3.5 space-y-2.5">
          {tab === 'missions' && (
            <>
              <div className="p-2.5 rounded border border-amber-500/30 bg-amber-500/10">
                <div className="text-[11px] font-semibold text-amber-300 uppercase tracking-wider">
                  Heist Approach Plan
                </div>
                <div className="flex gap-2 mt-2">
                  {(['stealth', 'loud'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => onSetHeistApproach(mode)}
                      className={`flex-1 py-1.5 rounded text-xs font-medium cursor-pointer border ${
                        hud.heistApproach === mode
                          ? 'bg-amber-400 text-slate-950 border-amber-300'
                          : 'border-white/15 text-slate-200 hover:border-white/40'
                      }`}
                    >
                      {mode === 'stealth' ? 'Silent Infiltration' : 'Loud Breach'}
                    </button>
                  ))}
                </div>
              </div>

              {STORY_MISSIONS.map((m) => {
                const done = hud.completedMissions.includes(m.id);
                const active = hud.activeMissionId === m.id;
                return (
                  <div
                    key={m.id}
                    className={`p-3 rounded border ${
                      active ? 'border-amber-400 bg-white/5' : 'border-white/10 bg-white/[0.02]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-white">
                          {m.index + 1}. {m.title}
                        </div>
                        <div className="text-[11px] text-slate-300 mt-0.5 leading-snug">
                          {m.briefing}
                        </div>
                      </div>
                      <span className="text-[11px] font-mono-num text-emerald-400 shrink-0">
                        ${m.reward}
                      </span>
                    </div>
                    <div className="flex items-center justify-between mt-2">
                      <span className="text-[10px] uppercase tracking-wider text-slate-400">
                        {m.heistStage ?? m.kind} · {done ? 'Completed' : 'Available'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          onStartMission(m.index);
                          onClose();
                        }}
                        className="px-2.5 py-1 text-[11px] font-semibold bg-white/10 hover:bg-amber-500 hover:text-slate-950 rounded text-white cursor-pointer transition-colors"
                      >
                        {active ? 'Restart' : 'Track'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </>
          )}

          {tab === 'activities' && (
            <>
              <div className="text-xs text-slate-300 mb-1">
                Races won: {hud.racesWon} · Fares: {hud.taxiFaresDone} · Deliveries: {hud.deliveriesDone} · Best jump: {hud.bestStuntJump}m
              </div>
              {SIDE_ACTIVITIES.map((act) => (
                <div key={act.id} className="p-3 rounded border border-white/10 bg-white/[0.03]">
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-semibold text-white">{act.name}</div>
                    <div className="text-[11px] font-mono-num text-emerald-400">+${act.baseReward}</div>
                  </div>
                  <div className="text-[11px] text-slate-300 mt-0.5">{act.subtitle}</div>
                  {act.id !== 'stunts' && (
                    <button
                      type="button"
                      onClick={() => {
                        onStartActivity(act.id as 'race' | 'taxi' | 'delivery' | 'range');
                        onClose();
                      }}
                      className="mt-2 px-3 py-1 text-[11px] font-semibold bg-cyan-500 hover:bg-cyan-400 text-slate-950 rounded cursor-pointer"
                    >
                      Start Activity
                    </button>
                  )}
                </div>
              ))}
            </>
          )}

          {tab === 'garage' && (
            <>
              <select
                value={selectedVeh}
                onChange={(e) => setSelectedVeh(e.target.value as VehicleType)}
                className="w-full px-3 py-2 text-xs bg-slate-900 border border-white/20 rounded text-white"
              >
                {(Object.keys(VEHICLE_SPECS) as VehicleType[]).map((vt) => (
                  <option key={vt} value={vt}>
                    {VEHICLE_SPECS[vt].name} ({VEHICLE_SPECS[vt].category})
                  </option>
                ))}
              </select>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onCustomizeVehicle(selectedVeh, 'summon')}
                  className="py-2 text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded cursor-pointer"
                >
                  Deliver Nearby
                </button>
                <button
                  type="button"
                  onClick={() => onCustomizeVehicle(selectedVeh, 'repair')}
                  className="py-2 text-xs font-medium border border-white/20 text-white hover:border-emerald-400 rounded cursor-pointer"
                >
                  Repair ($150)
                </button>
              </div>

              <div>
                <div className="text-[11px] text-slate-400 uppercase tracking-wider mb-1.5">
                  Paint Respray ($120)
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {PAINT_SWATCHES.map((sw) => (
                    <button
                      key={sw.name}
                      type="button"
                      title={sw.name}
                      onClick={() => onCustomizeVehicle(selectedVeh, 'paint', sw.hex)}
                      className="h-7 rounded border border-white/25 cursor-pointer hover:scale-105 transition-transform"
                      style={{ background: `#${sw.hex.toString(16).padStart(6, '0')}` }}
                    />
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-1">
                {(['engine', 'armor', 'nitro'] as const).map((up) => {
                  const lv = vCustom[`${up}Level`];
                  const cost = vSpec.upgradeCost + lv * 400;
                  return (
                    <div key={up} className="flex items-center justify-between p-2.5 rounded border border-white/10">
                      <div>
                        <div className="text-xs font-medium text-white capitalize">{up} Upgrade</div>
                        <div className="text-[10px] text-slate-400">Level {lv} / 3</div>
                      </div>
                      <button
                        type="button"
                        disabled={lv >= 3}
                        onClick={() => onCustomizeVehicle(selectedVeh, up)}
                        className={`px-3 py-1.5 text-[11px] font-semibold rounded cursor-pointer ${
                          lv >= 3 ? 'bg-slate-800 text-slate-500 cursor-not-allowed' : 'bg-white/10 hover:bg-amber-500 hover:text-slate-950 text-white'
                        }`}
                      >
                        {lv >= 3 ? 'Max' : `$${cost}`}
                      </button>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {tab === 'shop' && (
            <>
              <button
                type="button"
                onClick={onBuyArmour}
                className="w-full py-2 px-3 rounded bg-sky-500/20 border border-sky-400/50 text-sky-200 hover:bg-sky-500/30 text-xs font-semibold cursor-pointer"
              >
                Refill Body Armour — $250
              </button>

              <div className="text-[11px] text-slate-400 uppercase tracking-wider pt-1">
                Weapons & Ammo
              </div>
              {WEAPON_LIST.filter((w) => w.id !== 'fists').map((w) => {
                const owned = hud.ownedWeapons.includes(w.id);
                return (
                  <div key={w.id} className="flex items-center justify-between p-2.5 rounded border border-white/10">
                    <div>
                      <div className="text-xs font-semibold text-white">{w.name}</div>
                      <div className="text-[10px] text-slate-400">{w.role}</div>
                    </div>
                    <button
                      type="button"
                      disabled={owned && w.isMelee}
                      onClick={() => onBuyWeapon(w.id)}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded cursor-pointer ${
                        owned && w.isMelee
                          ? 'bg-slate-800 text-slate-400 cursor-default'
                          : 'bg-white/10 hover:bg-emerald-400 hover:text-slate-950 text-white'
                      }`}
                    >
                      {!owned ? `Buy $${w.cost}` : w.isMelee ? 'Owned' : `Ammo $${w.ammoCost}`}
                    </button>
                  </div>
                );
              })}

              <div className="text-[11px] text-slate-400 uppercase tracking-wider pt-2 flex items-center gap-1">
                <Shirt className="w-3 h-3" /> Wardrobe ({HERO_SPECS[hud.heroId].name})
              </div>
              {HERO_SPECS[hud.heroId].outfits.map((o) => {
                const owned = hud.ownedOutfits[hud.heroId].includes(o.id);
                const equipped = hud.activeOutfit[hud.heroId] === o.id;
                return (
                  <div key={o.id} className="flex items-center justify-between p-2 rounded border border-white/10">
                    <span className="text-xs text-white">{o.name}</span>
                    <button
                      type="button"
                      onClick={() => onOutfit(hud.heroId, o.id)}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded cursor-pointer ${
                        equipped ? 'bg-amber-400 text-slate-950' : 'bg-white/10 hover:bg-white/20 text-white'
                      }`}
                    >
                      {equipped ? 'Worn' : owned ? 'Wear' : `$${o.cost}`}
                    </button>
                  </div>
                );
              })}
            </>
          )}

          {tab === 'heroes' && (
            <>
              {(['maya', 'kai'] as HeroId[]).map((hid) => {
                const h = HERO_SPECS[hid];
                const active = hud.heroId === hid;
                return (
                  <div
                    key={hid}
                    className={`p-3 rounded border ${
                      active ? 'border-amber-400 bg-white/5' : 'border-white/10'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-sm font-semibold text-white">{h.name}</div>
                        <div className="text-[11px] text-slate-400">{h.title}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onSwitchHero(hid)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded cursor-pointer ${
                          active ? 'bg-amber-400 text-slate-950' : 'bg-white/10 hover:bg-white/20 text-white'
                        }`}
                      >
                        {active ? 'Active' : 'Switch'}
                      </button>
                    </div>
                    <div className="text-xs text-cyan-300 mt-2 font-medium">{h.abilityName}</div>
                    <div className="text-[11px] text-slate-300 mt-0.5">{h.abilityDesc}</div>
                  </div>
                );
              })}
            </>
          )}

          {tab === 'radio' && (
            <div className="space-y-2">
              {RADIO_STATIONS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onRadio(s.id)}
                  className={`w-full flex items-center justify-between p-3 rounded border text-left cursor-pointer ${
                    hud.radioStation === s.id
                      ? 'border-amber-400 bg-amber-400/15 text-white'
                      : 'border-white/10 text-slate-200 hover:border-white/30'
                  }`}
                >
                  <div>
                    <div className="text-xs font-semibold">{s.name}</div>
                    <div className="text-[11px] text-slate-400">{s.genre}</div>
                  </div>
                  {hud.radioStation === s.id && (
                    <span className="text-[10px] font-semibold uppercase text-amber-300">On Air</span>
                  )}
                </button>
              ))}
            </div>
          )}

          {tab === 'save' && (
            <div className="space-y-3">
              <button
                type="button"
                onClick={onSave}
                className="w-full py-2.5 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs cursor-pointer"
              >
                Save Progress to Local Storage
              </button>
              {hud.savedNotice && (
                <div className="text-xs text-emerald-300 text-center">{hud.savedNotice}</div>
              )}
              <div className="p-3 rounded border border-white/10 text-xs text-slate-300 space-y-1.5">
                <div className="font-semibold text-white">Created by Ankush</div>
                <div className="flex flex-col gap-1">
                  <a
                    href="https://github.com/Trustmm5"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-cyan-300 hover:underline"
                  >
                    github.com/Trustmm5 <ExternalLink className="w-3 h-3" />
                  </a>
                  <a
                    href="https://www.linkedin.com/in/ankush-28b0a4360/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-cyan-300 hover:underline"
                  >
                    linkedin.com/in/ankush-28b0a4360 <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
