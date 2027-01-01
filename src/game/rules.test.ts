import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addWantedHeat,
  calculateDamage,
  computeVehicleSpeedTarget,
  computeWantedStars,
  computeWeaponSpread,
  createDefaultSave,
  formatTimeHours,
  getDistrictAt,
  getTrafficLightPhase,
  sanitizeSaveData,
  stepWantedState,
  terrainHeightAt,
  WATER_LEVEL,
} from './rules';
import { formatKeyCode, VEHICLE_SPECS, WEAPONS_BY_ID } from './types';

test('terrainHeightAt produces ocean west, flat downtown center, and elevated hills east', () => {
  assert.ok(terrainHeightAt(-240, 0) < WATER_LEVEL, 'Pacific Ocean should be below water level');
  const dt = terrainHeightAt(-20, -10);
  assert.ok(dt >= 1.8 && dt <= 2.2, `Downtown should be flat around 2m, got ${dt}`);
  const hill = terrainHeightAt(160, -150);
  assert.ok(hill > 8, `Crest Hills should rise well above downtown, got ${hill}`);
});

test('getDistrictAt classifies all 7 regions cleanly', () => {
  assert.equal(getDistrictAt(-250, 0), 'ocean');
  assert.equal(getDistrictAt(-142, -20), 'beach');
  assert.equal(getDistrictAt(-18, -10), 'downtown');
  assert.equal(getDistrictAt(-60, 120), 'docks');
  assert.equal(getDistrictAt(150, 40), 'suburbs');
  assert.equal(getDistrictAt(150, -130), 'hills');
  assert.equal(getDistrictAt(-118, 0), 'highway');
});

test('wanted system escalates stars and cools down when out of line-of-sight', () => {
  let w = { stars: 0, heat: 0, cooldownTimer: 0, isSearching: false, searchRadius: 0 };
  w = addWantedHeat(w, 250);
  assert.equal(w.stars, 2);
  assert.equal(w.isSearching, false);

  // Stay out of sight for 2 seconds -> still searching, no heat loss yet
  w = stepWantedState(w, 2.0, false);
  assert.equal(w.isSearching, true);
  assert.equal(w.heat, 250);

  // After > 3s out of sight -> heat decays
  w = stepWantedState(w, 4.0, false);
  assert.ok(w.heat < 250, 'Heat should decay after escape cooldown');
  assert.equal(computeWantedStars(900), 5);
  assert.equal(computeWantedStars(0), 0);
});

test('calculateDamage absorbs 65% through armour before reducing health', () => {
  const res = calculateDamage(20, 100, 50);
  assert.equal(res.absorbed, 13);
  assert.equal(res.armour, 37);
  assert.equal(res.health, 93);
  assert.equal(res.killed, false);

  const lethal = calculateDamage(200, 50, 0);
  assert.equal(lethal.health, 0);
  assert.equal(lethal.killed, true);
});

test('weapon spread tightens while aiming and widens while moving', () => {
  const rifle = WEAPONS_BY_ID.rifle;
  const base = computeWeaponSpread(rifle, false, false);
  const aiming = computeWeaponSpread(rifle, false, true);
  const moving = computeWeaponSpread(rifle, true, false);
  assert.ok(aiming < base);
  assert.ok(moving > base);
});

test('vehicle speed target scales with engine upgrades and nitro', () => {
  const car = VEHICLE_SPECS.sports;
  const stock = computeVehicleSpeedTarget(car, 0, false);
  const upgraded = computeVehicleSpeedTarget(car, 3, false);
  const nitro = computeVehicleSpeedTarget(car, 3, true);
  assert.ok(upgraded > stock);
  assert.ok(nitro > upgraded);
});

test('traffic light cycle transitions smoothly between NS and EW phases', () => {
  assert.equal(getTrafficLightPhase(1), 'ns_green');
  assert.equal(getTrafficLightPhase(7), 'ns_yellow');
  assert.equal(getTrafficLightPhase(10), 'ew_green');
  assert.equal(getTrafficLightPhase(15), 'ew_yellow');
});

test('save sanitization protects against corrupt or partial JSON', () => {
  const def = createDefaultSave();
  const s = sanitizeSaveData({ cash: -500, health: 999, heroId: 'invalid' });
  assert.equal(s.cash, 0);
  assert.equal(s.health, 100);
  assert.equal(s.heroId, def.heroId);
  assert.equal(formatTimeHours(17.5), '5:30 PM');
  assert.equal(formatKeyCode('MetaLeft', true), 'Cmd');
  assert.equal(formatKeyCode('AltLeft', false), 'Alt');
});
