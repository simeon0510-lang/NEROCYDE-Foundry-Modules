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

export function rawSurfaceEntries() {
  return storedLibrary() ?? legacySurfaces();
}

export function customSurfaces() {
  // A malformed old entry must not break scene startup, search, or preview.
  // Keep the source setting intact, repairing its presentation only.
  return rawSurfaceEntries().filter(entry => entry && typeof entry.id === "string" && entry.id).map(entry => ({
    ...entry,
    name: typeof entry.name === "string" && entry.name.trim() ? entry.name : entry.id,
    paths: Array.isArray(entry.paths) ? entry.paths.filter(path => typeof path === "string" && path.trim()) : []
  }));
}
let migrationInFlight;

export async function migrateSurfaceLibrary() {
  if (!game.user.isGM || (game.users?.activeGM && game.users.activeGM.id !== game.user.id) || storedLibrary() !== undefined) return false;
  if (migrationInFlight) return migrationInFlight;
  const legacyDocument = worldSetting(LEGACY_LIBRARY_ID, "surfaces");
  const entries = legacySurfaces();
  if (!entries.length && !Array.isArray(legacyDocument?.entries)) return false;
  // Copy, never delete either legacy setting. Existing region surface IDs stay unchanged.
  migrationInFlight = Promise.resolve(game.settings.set(ID, LIBRARY_SETTING, { entries })).then(() => true);
  try { return await migrationInFlight; }
  finally { migrationInFlight = undefined; }
}

export async function saveSurfaceLibrary(entries) {
  if (!game.user.isGM) return false;
  // Do not allow this client's initial migration to overwrite a just-saved edit.
  if (migrationInFlight) await migrationInFlight;
  await game.settings.set(ID, LIBRARY_SETTING, { entries });
  return true;
}
