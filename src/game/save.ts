import { createDefaultSave, sanitizeSaveData } from './rules';
import type { SaveData } from './types';

const STORAGE_KEY = 'neon_coast_save_v1';

export function hasSavedGame(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}

export function loadSaveData(): SaveData {
  try {
    if (typeof localStorage === 'undefined') return createDefaultSave();
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultSave();
    return sanitizeSaveData(JSON.parse(raw));
  } catch {
    return createDefaultSave();
  }
}

export function persistSaveData(data: SaveData): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    const payload: SaveData = { ...data, savedAt: new Date().toISOString() };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function clearSaveData(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // ignore storage restrictions
  }
}
