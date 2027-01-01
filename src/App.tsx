import { useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { PauseMenu } from './components/PauseMenu';
import { PhoneOverlay } from './components/PhoneOverlay';
import { TitleScreen } from './components/TitleScreen';
import { WeaponWheel } from './components/WeaponWheel';
import { WorldMapModal } from './components/WorldMapModal';
import { NeonCoastEngine } from './game/engine';
import { hasSavedGame } from './game/save';
import { DEFAULT_KEYBINDS, type HudSnapshot } from './game/types';

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<NeonCoastEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [showMap, setShowMap] = useState(false);
  const [showPhone, setShowPhone] = useState(false);
  const [showWheel, setShowWheel] = useState(false);
  const [pauseTab, setPauseTab] = useState<'main' | 'settings' | 'controls' | 'credits'>('main');
  const [saveExists, setSaveExists] = useState(() => hasSavedGame());

  useEffect(() => {
    if (!mountRef.current) return;
    const params = new URLSearchParams(window.location.search);
    const autostart = params.get('autostart') === '1';

    const engine = new NeonCoastEngine(mountRef.current, (snap) => {
      setHud(snap);
    }, autostart);
    engineRef.current = engine;

    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
        return;
      }
      if (e.code === 'KeyM') {
        setShowMap((v) => {
          const next = !v;
          engine.overlayOpenRef.current = next;
          return next;
        });
        setShowPhone(false);
        setShowWheel(false);
      } else if (e.code === 'KeyP') {
        setShowPhone((v) => {
          const next = !v;
          engine.overlayOpenRef.current = next;
          return next;
        });
        setShowMap(false);
        setShowWheel(false);
      } else if (e.code === 'Tab') {
        e.preventDefault();
        setShowWheel((v) => {
          const next = !v;
          engine.overlayOpenRef.current = next;
          return next;
        });
      } else if (e.code === 'Escape') {
        setShowMap(false);
        setShowPhone(false);
        setShowWheel(false);
        setTimeout(() => {
          engine.overlayOpenRef.current = false;
        }, 0);
      }
    };
    window.addEventListener('keydown', onKey);

    return () => {
      window.removeEventListener('keydown', onKey);
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const engine = engineRef.current;

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#070b14]">
      {/* Isolated WebGL canvas mount so HUD updates never tear down or reset Three.js */}
      <div ref={mountRef} className="fixed inset-0 w-full h-full" />

      {/* Title Screen */}
      {(!hud || hud.screen === 'title') && (
        <TitleScreen
          hasSave={saveExists}
          keybinds={hud?.settings.keybinds ?? DEFAULT_KEYBINDS}
          onStart={() => engine?.startGame(false)}
          onContinue={() => engine?.startGame(true)}
          onOpenSettings={() => {
            setPauseTab('settings');
            engine?.startGame(false);
            engine?.pauseGame();
          }}
        />
      )}

      {/* Active Gameplay HUD */}
      {hud && hud.screen === 'playing' && (
        <GameHud
          hud={hud}
          onOpenMap={() => { setShowMap((v) => !v); setShowPhone(false); }}
          onOpenPhone={() => { setShowPhone((v) => !v); setShowMap(false); }}
          onPause={() => { setPauseTab('main'); engine?.pauseGame(); }}
          onToggleMute={() => engine?.setVolumes(hud.settings.masterVolume, hud.settings.radioVolume, !hud.settings.muted)}
          onCycleRadio={() => engine?.cycleRadio()}
          onOpenWeaponWheel={() => setShowWheel(true)}
        />
      )}

      {/* Weapon Wheel */}
      {hud && hud.screen === 'playing' && showWheel && (
        <WeaponWheel
          ownedWeapons={hud.ownedWeapons}
          equippedWeapon={hud.equippedWeapon}
          weaponAmmo={hud.weaponAmmo}
          onSelect={(id) => engine?.selectWeapon(id)}
          onClose={() => { setShowWheel(false); if (engine) engine.overlayOpenRef.current = false; }}
        />
      )}

      {/* Full Interactive Map */}
      {hud && hud.screen === 'playing' && showMap && (
        <WorldMapModal
          hud={hud}
          onSetWaypoint={(x, z, label) => engine?.setCustomWaypoint(x, z, label)}
          onClearWaypoint={() => engine?.clearWaypoint()}
          onTeleportSafehouse={(idx) => engine?.teleportToSafehouse(idx)}
          onClose={() => { setShowMap(false); if (engine) engine.overlayOpenRef.current = false; }}
        />
      )}

      {/* In-World Smartphone */}
      {hud && hud.screen === 'playing' && showPhone && (
        <PhoneOverlay
          hud={hud}
          initialTab={hud.nearShopKind === 'garage' ? 'garage' : hud.nearShopKind === 'gunshop' || hud.nearShopKind === 'clothes' ? 'shop' : 'missions'}
          onClose={() => { setShowPhone(false); if (engine) engine.overlayOpenRef.current = false; }}
          onStartMission={(idx) => engine?.startStoryMission(idx)}
          onSetHeistApproach={(a) => engine?.setHeistApproach(a)}
          onStartActivity={(id) => engine?.startActivity(id)}
          onSwitchHero={(id) => engine?.switchHero(id)}
          onBuyWeapon={(id) => engine?.buyWeaponOrAmmo(id)}
          onBuyArmour={() => engine?.buyArmour()}
          onOutfit={(h, o) => engine?.buyOrEquipOutfit(h, o)}
          onCustomizeVehicle={(t, a, c) => engine?.customizeVehicle(t, a, c)}
          onRadio={(s) => engine?.setRadioStation(s)}
          onSave={() => { engine?.saveGameNow(); setSaveExists(true); }}
        />
      )}

      {/* Pause Menu & Settings */}
      {hud && hud.screen === 'paused' && (
        <PauseMenu
          hud={hud}
          initialTab={pauseTab}
          onResume={() => engine?.resumeGame()}
          onSave={() => { engine?.saveGameNow(); setSaveExists(true); }}
          onMainMenu={() => {
            setShowMap(false);
            setShowPhone(false);
            setShowWheel(false);
            engine?.returnToTitle();
          }}
          onQuality={(q) => engine?.setQualityPreset(q)}
          onTimePreset={(t) => engine?.setTimePreset(t)}
          onToggleWeather={() => engine?.toggleWeather()}
          onVolumes={(m, r, mu) => engine?.setVolumes(m, r, mu)}
          onSensitivity={(s, inv) => engine?.setSensitivity(s, inv)}
          onRebind={(act, code) => engine?.rebindKey(act, code)}
        />
      )}

      {/* Game Over / Victory Modal */}
      {hud && (hud.screen === 'gameover' || hud.screen === 'victory') && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center p-4"
          style={{ background: 'rgba(5,9,17,0.86)' }}
        >
          <div
            className="w-full max-w-md rounded-xl border border-white/20 p-6 text-center space-y-4"
            style={{ background: 'rgba(11,17,30,0.98)' }}
          >
            <h2
              className={`font-display text-4xl font-bold tracking-wide ${
                hud.screen === 'victory' ? 'text-amber-400' : 'text-rose-500'
              }`}
            >
              {hud.screen === 'victory' ? 'Heist Complete' : 'Downed'}
            </h2>
            <p className="text-xs text-slate-300">{hud.lastRunReason}</p>
            <div className="grid grid-cols-3 gap-2">
              <div className="p-2.5 rounded border border-white/10">
                <div className="text-[10px] text-slate-400 uppercase">Cash</div>
                <div className="font-display text-xl font-bold text-emerald-400 tabular-nums">${hud.cash.toLocaleString()}</div>
              </div>
              <div className="p-2.5 rounded border border-white/10">
                <div className="text-[10px] text-slate-400 uppercase">Missions</div>
                <div className="font-display text-xl font-bold text-white tabular-nums">{hud.completedMissions.length}/10</div>
              </div>
              <div className="p-2.5 rounded border border-white/10">
                <div className="text-[10px] text-slate-400 uppercase">Elims</div>
                <div className="font-display text-xl font-bold text-amber-300 tabular-nums">{hud.kills}</div>
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                data-start="true"
                onClick={() => engine?.restartAfterDefeat()}
                className="flex-1 py-2.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm cursor-pointer"
              >
                {hud.screen === 'victory' ? 'Keep Playing' : 'Respawn'}
              </button>
              <button
                type="button"
                onClick={() => engine?.returnToTitle()}
                className="px-4 py-2.5 rounded border border-white/20 text-slate-200 text-sm cursor-pointer"
              >
                Menu
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
