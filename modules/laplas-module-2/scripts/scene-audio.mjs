import { ID, ROOT, regionFlag } from "./shared.mjs";
import { customSurfaces } from "./surface-data.mjs";
export { customSurfaces };

const AUDIO = `${ROOT}/assets/audio`;
const SURFACES = ["earth", "grass", "mud", "water", "snow", "silent"];
export const WEATHER = ["auto", "off", "rain", "downpour", "snow"];
const WEATHER_VOLUME = { rain: 0.28, downpour: 0.44, snow: 0.24 };
const STEP_COUNTS = { earth: 4, grass: 5, mud: 4, water: 5, snow: 4 };
const WALK_STEP_INTERVAL_MS = 550;
const WALK_POSITION_SAMPLE_MS = 50;
const SILENT_ACTIONS = new Set(["fly", "displace", "teleport", "crawl", "swim", "burrow", "jump"]);
const walkers = new Map();
const lastStepAt = new WeakMap();
const lastSamples = new Map();
let weatherSound;
let weatherKey = "";
let weatherRequest = 0;
let audibleRegions = [];

export function surfaceOptions() {
  return [...SURFACES, ...customSurfaces().map(surface => surface.id)];
}

export function surfaceLabel(value) {
  return customSurfaces().find(surface => surface.id === value)?.name
    ?? game.i18n.localize(`LAPLAS.Audio.${value || "inherit"}`);
}

export function getAudioSettings(scene) {
  const data = regionFlag(scene, "sceneAudio") ?? {};
  return {
    weather: WEATHER.includes(data.weather) ? data.weather : "auto",
    ground: surfaceOptions().includes(data.ground) ? data.ground : "earth"
  };
}

function weatherFor(scene) {
  if (!scene) return "off";
  const { weather } = getAudioSettings(scene);
  if (weather !== "auto") return weather;
  return weatherForVisual(scene);
}

function reportAudioError(error) {
  console.warn("Laplas | Audio", error);
}

export function stopSceneSound(sound, fade = 100) {
  sound?.stop({ fade }).catch(reportAudioError);
}

async function play(src, options) {
  // AudioHelper.play constructs Sound synchronously; wait before selecting the ambient
  // context, otherwise a first-load weather cue can be attached to the music mixer.
  if (game.audio.locked) await game.audio.unlock;
  return game.audio.play(src, { context: game.audio.environment, ...options });
}

export function previewSceneAudio(type, value, scene) {
  if (type === "weather") {
    const key = value === "auto" ? weatherForVisual(scene) : value;
    return WEATHER_VOLUME[key] ? play(`${AUDIO}/weather/${key}.ogg`, { volume: WEATHER_VOLUME[key] }) : null;
  }
  return playStep(value, 0.55);
}

function weatherForVisual(scene) {
  return { rain: "rain", rainStorm: "downpour", snow: "snow", blizzard: "snow" }[scene?.weather] ?? "off";
}

export async function syncWeather(scene) {
  const kind = weatherFor(scene);
  const key = `${scene?.id}:${kind}`;
  if (key === weatherKey) return;
  weatherKey = key;
  stopSceneSound(weatherSound, 650);
  weatherSound = null;
  if (!WEATHER_VOLUME[kind]) return;

  const request = ++weatherRequest;
  const current = () => weatherKey === key && weatherRequest === request && canvas.scene === scene;
  try {
    if (game.audio.locked) await game.audio.unlock;
    if (!current()) return;
    const sound = await play(`${AUDIO}/weather/${kind}.ogg`, { volume: 0, loop: true });
    if (!current()) { stopSceneSound(sound, 0); return; }
    weatherSound = sound;
    await sound.fade(WEATHER_VOLUME[kind], { duration: 650 });
  } catch (error) {
    // A failed load must not permanently suppress future retries for this scene.
    if (current()) { weatherKey = ""; stopSceneSound(weatherSound, 0); weatherSound = null; }
    throw error;
  }
}

export function readSurface(region) {
  const { surface, priority } = regionFlag(region, "footsteps") ?? {};
  return { surface: surfaceOptions().includes(surface) ? surface : "", priority: Number(priority) || 0 };
}

function syncRegions() {
  audibleRegions = (canvas.scene?.regions?.contents ?? [])
    .map(region => ({ region, ...readSurface(region) }))
    .filter(({ surface }) => surface)
    .sort((a, b) => b.priority - a.priority || a.region.id.localeCompare(b.region.id));
}

export function refreshAudioSurfaces() {
  if (canvas.ready) syncRegions();
}

function surfaceAt(point, level) {
  const match = audibleRegions.find(({ region }) =>
    (!region.levels?.size || region.levels.has(level)) && region.testPoint(point));
  return match?.surface ?? getAudioSettings(canvas.scene).ground;
}

export function tokenSurface(token) {
  if (!token || token.document.parent !== canvas.scene) return null;
  return surfaceAt(pointOf(token), token.document.level || canvas.level?.id);
}

function pointOf(token) {
  return token.document.getCenterPoint({ x: token.x, y: token.y, elevation: token.document.elevation });
}

function playStep(surface, volume) {
  const custom = customSurfaces().find(entry => entry.id === surface);
  const count = custom?.paths.length ?? STEP_COUNTS[surface];
  if (!count || !volume) return null;
  const previous = lastSamples.get(surface);
  const last = count > 1 && previous <= count ? previous : null;
  let choice = 1 + Math.floor(Math.random() * (last ? count - 1 : count));
  if (last && choice >= last) choice++;
  lastSamples.set(surface, choice);
  const extension = surface === "earth" ? "wav" : "ogg";
  const path = custom ? custom.paths[choice - 1] : `${AUDIO}/steps/${surface}-${choice}.${extension}`;
  return play(path, { volume });
}

export function listenerVolume(token, point) {
  const viewedLevel = canvas.level?.id;
  const sourceLevel = token.document.level ?? viewedLevel;
  if (viewedLevel && sourceLevel && sourceLevel !== viewedLevel) return 0;
  const sameLevel = other => (other.document.level ?? viewedLevel) === sourceLevel;
  const controlled = canvas.tokens.controlled.filter(sameLevel);
  const owned = game.user.isGM ? [] : canvas.tokens.placeables.filter(other => sameLevel(other) && other.actor?.isOwner && !other.document.hidden);
  if (controlled.includes(token) || (!game.user.isGM && owned.includes(token))) return 0.55;
  const listeners = (controlled.length ? controlled : game.user.isGM ? [] : owned).map(pointOf);
  if (!listeners.length && game.user.isGM) {
    const pivot = canvas.stage.pivot;
    listeners.push({ x: pivot.x, y: pivot.y, elevation: point.elevation });
  }
  if (!listeners.length) return 0;
  const grid = canvas.scene.grid;
  const distance = Math.min(...listeners.map(pos => Math.hypot(
    (pos.x - point.x) * grid.distance / grid.size,
    (pos.y - point.y) * grid.distance / grid.size,
    pos.elevation - point.elevation
  )));
  return 0.55 * Math.max(0, Math.min(1, (8 - distance) / 5));
}

function stopWalking(doc) {
  clearInterval(walkers.get(doc)?.timer);
  walkers.delete(doc);
}

function trackMovement(doc, movement) {
  const token = doc.object;
  if (doc.parent !== canvas.scene || game.audio.locked) return;
  const walking = movement.passed.waypoints.some(({ action }) =>
    !SILENT_ACTIONS.has(action) && !CONFIG.Token.movement.actions[action]?.teleport);
  if (!token || !doc.actor || !walking || (doc.hidden && !game.user.isGM)) return stopWalking(doc);
  const stride = canvas.scene.grid.size * 0.65;
  let state = walkers.get(doc);
  if (!state) {
    state = { point: pointOf(token), travelled: stride * 0.7 };
    state.tick = () => {
      if (doc.parent !== canvas.scene || token.destroyed || (doc.hidden && !game.user.isGM)) return stopWalking(doc);
      const point = pointOf(token);
      const distance = Math.hypot(point.x - state.point.x, point.y - state.point.y);
      state.point = point;
      if (!distance) return;
      state.travelled = Math.min(stride, state.travelled + distance);
      const now = performance.now();
      if (state.travelled < stride || now - (lastStepAt.get(doc) ?? -Infinity) < WALK_STEP_INTERVAL_MS) return;
      state.travelled = 0;
      const sound = playStep(tokenSurface(token), listenerVolume(token, point));
      if (sound) {
        lastStepAt.set(doc, now);
        sound.catch(reportAudioError);
      }
    };
    state.timer = setInterval(state.tick, WALK_POSITION_SAMPLE_MS);
    walkers.set(doc, state);
  }
  const currentMove = Symbol();
  state.currentMove = currentMove;
  Promise.resolve(movement.animation?.ended).catch(reportAudioError).then(() => {
    if (walkers.get(doc)?.currentMove !== currentMove) return;
    state.tick();
    stopWalking(doc);
  });
}

Hooks.on("canvasReady", () => {
  syncRegions();
  syncWeather(canvas.scene).catch(reportAudioError);
});
Hooks.on("canvasTearDown", () => {
  weatherKey = "";
  stopSceneSound(weatherSound, 150);
  weatherSound = null;
  for (const doc of walkers.keys()) stopWalking(doc);
  audibleRegions = [];
});
Hooks.on("updateScene", scene => {
  if (scene === canvas.scene) syncWeather(scene).catch(reportAudioError);
});
for (const hook of ["createRegion", "updateRegion", "deleteRegion"]) {
  Hooks.on(hook, region => {
    if (region.parent === canvas.scene) syncRegions();
  });
}
Hooks.on("moveToken", trackMovement);
Hooks.on("stopToken", stopWalking);
Hooks.on("deleteToken", stopWalking);
