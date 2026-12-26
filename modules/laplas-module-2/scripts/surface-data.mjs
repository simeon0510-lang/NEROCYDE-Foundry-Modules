import { ID } from "./shared.mjs";

export const LIBRARY_SETTING = "surfaceLibrary";
export const LEGACY_LIBRARY_ID = "laplas-surface-library";

function worldSetting(namespace, key) {
  try {
    const value = game.settings.get(namespace, key);
    if (value !== undefined) return value;
  } catch {
    // When the standalone module is disabled its old setting is no longer registered.
  }
  const doc = game.settings.storage?.get("world")?.getSetting?.(`${namespace}.${key}`);
  const raw = doc?.value;
  if (typeof raw !== "string") return raw;
  try { return JSON.parse(raw); } catch { return undefined; }
}

export function storedLibrary() {
  const integrated = worldSetting(ID, LIBRARY_SETTING);
  return Array.isArray(integrated?.entries) ? integrated.entries : undefined;
}

export function legacySurfaces() {
  const standalone = worldSetting(LEGACY_LIBRARY_ID, "surfaces");
  // An explicitly empty standalone list was intentional. Do not resurrect old entries.
  if (Array.isArray(standalone?.entries)) return standalone.entries;
  const previous = worldSetting(ID, "surfaces");
  return Array.isArray(previous) ? previous : [];
}

export function customSurfaces() {
  return storedLibrary() ?? legacySurfaces();
}

export async function migrateSurfaceLibrary() {
  if (!game.user.isGM || (game.users?.activeGM && game.users.activeGM.id !== game.user.id) || storedLibrary() !== undefined) return false;
  const legacyDocument = worldSetting(LEGACY_LIBRARY_ID, "surfaces");
  const entries = legacySurfaces();
  if (!entries.length && !Array.isArray(legacyDocument?.entries)) return false;
  // Copy, never delete either legacy setting. Existing region surface IDs stay unchanged.
  await game.settings.set(ID, LIBRARY_SETTING, { entries });
  return true;
}

export async function saveSurfaceLibrary(entries) {
  if (!game.user.isGM) return false;
  await game.settings.set(ID, LIBRARY_SETTING, { entries });
  return true;
}
