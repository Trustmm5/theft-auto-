import React from 'react';
import { X, Navigation, Home } from 'lucide-react';
import { STORY_MISSIONS, WORLD_POIS } from '../game/missions';
import type { HudSnapshot } from '../game/types';
import { ROAD_XS, ROAD_ZS } from '../game/world';

interface WorldMapModalProps {
  hud: HudSnapshot;
  onSetWaypoint: (x: number, z: number, label: string) => void;
  onClearWaypoint: () => void;
  onTeleportSafehouse: (idx: number) => void;
  onClose: () => void;
}

const MAP_MIN = -280;
const MAP_MAX = 280;
const MAP_SPAN = MAP_MAX - MAP_MIN;

export const WorldMapModal: React.FC<WorldMapModalProps> = ({
  hud,
  onSetWaypoint,
  onClearWaypoint,
  onTeleportSafehouse,
  onClose,
}) => {
  const toPct = (v: number) => ((v - MAP_MIN) / MAP_SPAN) * 100;

  const handleMapClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const fx = (e.clientX - rect.left) / rect.width;
    const fz = (e.clientY - rect.top) / rect.height;
    const wx = MAP_MIN + fx * MAP_SPAN;
    const wz = MAP_MIN + fz * MAP_SPAN;
    onSetWaypoint(Math.round(wx), Math.round(wz), 'Custom GPS Pin');
  };

  const mission = STORY_MISSIONS.find((m) => m.id === hud.activeMissionId);

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4"
      style={{ background: 'rgba(5,9,17,0.86)' }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl rounded-lg overflow-hidden border border-white/15 flex flex-col max-h-[90vh]"
        style={{ background: 'rgba(11,17,30,0.98)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
          <div>
            <h2 className="font-display text-2xl font-bold text-white tracking-wide">
              Neon Coast Map
            </h2>
            <p className="text-xs text-slate-300">
              Click anywhere on the map to set a GPS waypoint · Current district: {hud.districtName}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {hud.gpsTarget && (
              <button
                type="button"
                onClick={onClearWaypoint}
                className="px-3 py-1.5 text-xs border border-white/20 rounded text-slate-200 hover:text-white cursor-pointer"
              >
                Clear GPS
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close map"
              className="p-2 rounded text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-[1fr_240px] flex-1 min-h-0">
          {/* Interactive Map Canvas */}
          <div
            className="relative w-full aspect-[4/3] md:aspect-auto md:min-h-[440px] overflow-hidden cursor-crosshair"
            style={{ background: '#0b2238' }}
            onClick={handleMapClick}
          >
            {/* Landmass regions */}
            <div
              className="absolute"
              style={{
                left: `${toPct(-144)}%`,
                top: `${toPct(-260)}%`,
                width: `${(424 / MAP_SPAN) * 100}%`,
                height: `${(510 / MAP_SPAN) * 100}%`,
                background: '#1e293b',
              }}
            />
            <div
              className="absolute"
              style={{
                left: `${toPct(-156)}%`,
                top: `${toPct(-250)}%`,
                width: `${(28 / MAP_SPAN) * 100}%`,
                height: `${(340 / MAP_SPAN) * 100}%`,
                background: '#7a6342',
              }}
            />
            <div
              className="absolute"
              style={{
                left: `${toPct(82)}%`,
                top: `${toPct(-46)}%`,
                width: `${(198 / MAP_SPAN) * 100}%`,
                height: `${(266 / MAP_SPAN) * 100}%`,
                background: '#1f3b2c',
              }}
            />
            <div
              className="absolute"
              style={{
                left: `${toPct(58)}%`,
                top: `${toPct(-255)}%`,
                width: `${(220 / MAP_SPAN) * 100}%`,
                height: `${(210 / MAP_SPAN) * 100}%`,
                background: '#2c4233',
              }}
            />

            {/* Road grid */}
            {ROAD_XS.map((rx) => (
              <div
                key={`x${rx}`}
                className="absolute bg-slate-500/75"
                style={{
                  left: `${toPct(rx - 5)}%`,
                  top: `${toPct(-212)}%`,
                  width: `${(10 / MAP_SPAN) * 100}%`,
                  height: `${(416 / MAP_SPAN) * 100}%`,
                }}
              />
            ))}
            {ROAD_ZS.map((rz) => (
              <div
                key={`z${rz}`}
                className="absolute bg-slate-500/75"
                style={{
                  left: `${toPct(-124)}%`,
                  top: `${toPct(rz - 5)}%`,
                  width: `${(340 / MAP_SPAN) * 100}%`,
                  height: `${(10 / MAP_SPAN) * 100}%`,
                }}
              />
            ))}

            {/* District Labels */}
            {[
              { label: 'SUNSET BEACH', x: -165, z: -20 },
              { label: 'DOWNTOWN', x: -18, z: -65 },
              { label: 'HARBOR DOCKS', x: -78, z: 138 },
              { label: 'PALM SUBURBS', x: 158, z: 68 },
              { label: 'CREST HILLS', x: 156, z: -135 },
              { label: 'COASTAL HWY', x: -112, z: -190 },
            ].map((d) => (
              <div
                key={d.label}
                className="absolute -translate-x-1/2 -translate-y-1/2 text-[10px] font-bold tracking-[0.14em] text-slate-200/75 pointer-events-none hud-text-shadow whitespace-nowrap"
                style={{ left: `${toPct(d.x)}%`, top: `${toPct(d.z)}%` }}
              >
                {d.label}
              </div>
            ))}

            {/* POIs */}
            {WORLD_POIS.map((p) => {
              const color =
                p.kind === 'safehouse' ? '#34d399' :
                p.kind === 'garage' ? '#f59e0b' :
                p.kind === 'gunshop' ? '#ef4444' :
                p.kind === 'clothes' ? '#ec4899' : '#22d3ee';
              return (
                <button
                  key={p.id}
                  type="button"
                  title={p.label}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSetWaypoint(p.x, p.z, p.label);
                  }}
                  className="absolute -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full border-2 border-slate-950 cursor-pointer hover:scale-125 transition-transform"
                  style={{ left: `${toPct(p.x)}%`, top: `${toPct(p.z)}%`, background: color }}
                />
              );
            })}

            {/* Active Mission Marker */}
            {mission && (
              <div
                className="absolute -translate-x-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-amber-400 border-2 border-slate-950 shadow pointer-events-none"
                style={{ left: `${toPct(mission.targetX)}%`, top: `${toPct(mission.targetZ)}%` }}
                title={mission.title}
              />
            )}

            {/* Custom GPS marker */}
            {hud.gpsTarget && (
              <div
                className="absolute -translate-x-1/2 -translate-y-1/2 w-4 h-4 rounded-full border-2 border-cyan-300 pointer-events-none"
                style={{ left: `${toPct(hud.gpsTarget.x)}%`, top: `${toPct(hud.gpsTarget.z)}%` }}
              />
            )}

            {/* Player marker */}
            <div
              className="absolute -translate-x-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-white border-2 border-slate-950 shadow pointer-events-none"
              style={{ left: `${toPct(hud.playerX)}%`, top: `${toPct(hud.playerZ)}%` }}
            />
          </div>

          {/* Right Legend & Fast Travel */}
          <div className="p-4 border-t md:border-t-0 md:border-l border-white/10 overflow-y-auto nc-scroll space-y-4">
            <div>
              <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold mb-2">
                Safehouses (Fast Travel)
              </div>
              <div className="space-y-1.5">
                {WORLD_POIS.filter((p) => p.kind === 'safehouse').map((s, idx) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      onTeleportSafehouse(idx);
                      onClose();
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-xs text-slate-100 rounded border border-white/15 hover:border-emerald-400 cursor-pointer text-left"
                    style={{ background: 'rgba(20,30,48,0.8)' }}
                  >
                    <Home className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span className="truncate">{s.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold mb-2">
                Legend
              </div>
              <div className="space-y-1.5 text-xs text-slate-300">
                <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-amber-400 inline-block" /> Mission Objective</div>
                <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-emerald-400 inline-block" /> Safehouse</div>
                <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block" /> Garage & Upgrades</div>
                <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block" /> Armory (Weapons)</div>
                <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-pink-500 inline-block" /> Apparel Shop</div>
                <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-cyan-400 inline-block" /> Side Activities</div>
              </div>
            </div>

            {hud.gpsTarget && (
              <div className="pt-2 border-t border-white/10 text-xs">
                <div className="flex items-center gap-1.5 text-cyan-300 font-medium">
                  <Navigation className="w-3.5 h-3.5" /> {hud.gpsTarget.label}
                </div>
                <div className="text-slate-300 font-mono-num mt-0.5">{hud.gpsDistance}m away</div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
