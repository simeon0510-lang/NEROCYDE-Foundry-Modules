import { isTargetExcluded } from "./target-filter.mjs";
import { radiusInPixels, insideCircle, tokenCenter } from "./creature-ranges.mjs";
import { controllerFor, soundPath, volumePercent, isHorror } from "./braizer-logic.mjs";

export const CARRION_ID = "true-eldritch-horror-entities";
export const CARRION_TITLE = "Carrion Witness";
export const CARRION_AUDIO_VARIANTS = Object.freeze(["carrion-caw-1.mp3","carrion-caw-2.mp3"].map(name=>`modules/${CARRION_ID}/assets/${name}`));
export const CARRION_AUDIO = CARRION_AUDIO_VARIANTS[0];
export const CARRION_WINGS=Object.freeze({landing:`modules/${CARRION_ID}/assets/carrion-wings-landing.ogg`,departing:`modules/${CARRION_ID}/assets/carrion-wings-takeoff.ogg`});
export const carrionState = token => token?.flags?.[CARRION_ID]?.carrionWitness;
export const carrionMatches = token => Boolean(carrionState(token));

const clamp = (value, min, max, fallback) =>
  value === undefined || value === null || value === "" || !Number.isFinite(Number(value))
    ? fallback : Math.max(min, Math.min(max, Number(value)));
export function carrionSettings(state = {}) {
  const presence = clamp(state.presence, 0.5, 100, 10);
  return {
    presence, aggro: clamp(state.aggro, 0.5, presence, Math.min(4, presence)),
    armed: state.armed !== false, screenEffects:state.screenEffects!==false,
    screechEnabled: state.screechEnabled !== false,
    screechAudio: soundPath(state.screechAudio),
    screechVolume: volumePercent(state.screechVolume, 70),
    wingLandingEnabled:state.wingLandingEnabled!==false,wingLandingAudio:soundPath(state.wingLandingAudio),wingLandingVolume:volumePercent(state.wingLandingVolume,55),
    wingTakeoffEnabled:state.wingTakeoffEnabled!==false,wingTakeoffAudio:soundPath(state.wingTakeoffAudio),wingTakeoffVolume:volumePercent(state.wingTakeoffVolume,55),
    wingRadius:clamp(state.wingRadius,0.5,100,15),
    landingSeconds: clamp(state.landingSeconds, 0.5, 12, 1.5),
    takeoffSeconds: clamp(state.takeoffSeconds, 0.5, 12, 2),
    leaveDelay: clamp(state.leaveDelay, 0, 30, 2),
    size: clamp(state.size, 0.2, 2, 0.95),
  };
}

export function carrionCenter(token) {
  return token?.getCenterPoint?.() ?? tokenCenter(token);
}
export function carrionEligible(source, target) {
  return Boolean(source && target && target !== source && target.parent === source.parent &&
    target.level === source.level && !target.hidden && !isHorror(target) && !carrionMatches(target) &&
    !isTargetExcluded(source, target) && carrionCenter(target));
}
export function nearestCarrionTarget(source, candidates, reach = carrionSettings(carrionState(source)).presence) {
  const origin = carrionCenter(source), radius = radiusInPixels(source, reach);
  if (!origin || !radius) return null;
  return (candidates ?? []).filter(target => carrionEligible(source, target) &&
    insideCircle(origin, carrionCenter(target), radius)).map(target => ({
      target,
      distance: Math.hypot(carrionCenter(target).x - origin.x, carrionCenter(target).y - origin.y)
    })).sort((a, b) => a.distance - b.distance || String(a.target.id).localeCompare(String(b.target.id)))[0]?.target ?? null;
}
export function carrionPhaseDuration(state) {
  const settings = carrionSettings(state);
  return state?.phase === "landing" ? settings.landingSeconds * 1000 :
    state?.phase === "departing" ? settings.takeoffSeconds * 1000 : 0;
}
export function carrionProgress(state, now) {
  const duration = carrionPhaseDuration(state);
  if (!duration) return 1;
  const started = Number(state?.startedAt ?? now);
  return Math.max(0, Math.min(1, (now - started) / duration));
}
export function carrionController(state, users, activeGM) {
  return controllerFor(state, users, activeGM);
}
// The only automatic effects are flight, watching, and an alarm sound. There is
// no actor access, movement of any other token, summon, damage, stun, or roll.
export function nextCarrionState(source, candidates, now) {
  const state = carrionState(source);
  if (!state) return null;
  const settings = carrionSettings(state);
  const phase = state.phase ?? "absent";
  const target = settings.armed ? nearestCarrionTarget(source, candidates, settings.presence) : null;
  const inAggro = target && insideCircle(carrionCenter(source), carrionCenter(target), radiusInPixels(source, settings.aggro));
  const targetId = target?.id ?? null;
  const patch = {};
  const set = (key, value) => { if (state[key] !== value) patch[key] = value; };
  // Existing actorless bird flags from older builds have no saved heading.
  // Initialize once from the current eligible token without forcing a respawn.
  if(target&&!Number.isFinite(state.bodyHeading))set("bodyHeading",headingFor(source,target));
  function enter(next, aggro = false) {
    set("phase", next);
    set("startedAt", now);
    if(next==="landing"&&target)set("bodyHeading",headingFor(source,target));
    set("targetId", targetId);
    set("emptySince", null);
    alarm(aggro);
  }
  function alarm(active) {
    const aggro = Boolean(active);
    set("aggroActive", aggro);
    if (aggro && !state.aggroActive) {
      set("aggroAt", now);
      if(target)set("bodyHeading",headingFor(source,target));
    }
    if (!aggro) set("aggroAt", null);
  }
  switch (phase) {
    case "absent":
      if (target) enter("landing");
      else { set("targetId", null); alarm(false); set("emptySince", null); }
      break;
    case "landing":
      if (!target) enter("departing");
      else if (carrionProgress(state, now) >= 1) enter("perched", inAggro);
      else { set("targetId", targetId); alarm(false); }
      break;
    case "perched":
      if (target) {
        set("targetId", targetId); set("emptySince", null); alarm(inAggro);
      } else {
        set("targetId", null); alarm(false);
        if (!settings.armed || settings.leaveDelay <= 0 ||
          (Number.isFinite(state.emptySince) && now - state.emptySince >= settings.leaveDelay * 1000)) enter("departing");
        else if (!Number.isFinite(state.emptySince)) set("emptySince", now);
      }
      break;
    case "departing":
      if (target) enter("landing");
      else if (carrionProgress(state, now) >= 1) enter("absent");
      else { set("targetId", null); alarm(false); }
      break;
    default:
      enter(target ? "landing" : "absent");
  }
  return Object.keys(patch).length ? patch : null;
}

export function carrionCues(state, available = true) {
  const settings = carrionSettings(state);
  if(!settings.screechEnabled)return [];
  if(settings.screechAudio)return [settings.screechAudio];
  if(Array.isArray(available))return CARRION_AUDIO_VARIANTS.filter(path=>available.includes(path));
  return available?Array.from(CARRION_AUDIO_VARIANTS):[];
}
export function carrionCue(state, available=true){return carrionCues(state,available)[0]??"";}
// Sound is heard inside the existing Presence zone only. Aggro is the
// trigger, not an extra sound-radius setting.
export function carrionSoundGain(source, listeners, candidates = source?.parent?.tokens?.contents) {
  const state = carrionState(source), settings = carrionSettings(state);
  if (!state || source.hidden || state.phase !== "perched" || !state.aggroActive ||
      !settings.armed || !settings.screechEnabled || !nearestCarrionTarget(source, candidates, settings.aggro)) return 0;
  const origin = carrionCenter(source), radius = radiusInPixels(source, settings.presence);
  if (!origin || !radius) return 0;
  let gain = 0;
  for (const listener of listeners ?? []) {
    if (listener.level !== source.level || !listener.point) continue;
    const d = Math.hypot(listener.point.x - origin.x, listener.point.y - origin.y);
    if (d < radius) gain = Math.max(gain, (1 - d / radius) * settings.screechVolume / 100);
  }
  return gain;
}
export function carrionSoundTargets(tokens, listeners, available) {
  const desired = new Map();
  for (const token of tokens) {
    const paths = carrionCues(carrionState(token), available), gain = carrionSoundGain(token, listeners);
    if (paths.length && gain > 0) desired.set(token.id,{paths,gain});
  }
  return desired;
}
export function carrionWingCue(state,phase,available=true){
  const settings=carrionSettings(state),landing=phase==="landing";
  if(!["landing","departing"].includes(phase)||!(landing?settings.wingLandingEnabled:settings.wingTakeoffEnabled))return "";
  const custom=landing?settings.wingLandingAudio:settings.wingTakeoffAudio;
  return custom||((available===true||available?.includes?.(CARRION_WINGS[phase]))?CARRION_WINGS[phase]:"");
}
export function carrionWingGain(source,listeners,candidates=source?.parent?.tokens?.contents){
  const state=carrionState(source),settings=carrionSettings(state),phase=state?.phase;
  if(!state||source.hidden||!["landing","departing"].includes(phase))return 0;
  if(phase==="landing"&&(!settings.armed||!nearestCarrionTarget(source,candidates,settings.presence)||!settings.wingLandingEnabled))return 0;
  if(phase==="departing"&&(!settings.wingTakeoffEnabled||(settings.armed&&nearestCarrionTarget(source,candidates,settings.presence))))return 0;
  const origin=carrionCenter(source),radius=radiusInPixels(source,settings.wingRadius),volume=phase==="landing"?settings.wingLandingVolume:settings.wingTakeoffVolume;
  if(!origin||!radius)return 0;
  let gain=0;
  for(const listener of listeners??[]){if(listener.level!==source.level||!listener.point)continue;const d=Math.hypot(listener.point.x-origin.x,listener.point.y-origin.y);if(d<radius)gain=Math.max(gain,(1-d/radius)*volume/100);}
  return gain;
}
export function carrionWingTargets(tokens,listeners,available,at){
  const desired=new Map();
  for(const token of tokens){const state=carrionState(token),phase=state?.phase;
    if(!["landing","departing"].includes(phase))continue;
    const elapsed=Math.max(0,at-Number(state.startedAt??at));
    if(elapsed>=carrionPhaseDuration(state))continue;
    desired.set(token.id,{key:`${phase}/${state.startedAt}`,path:carrionWingCue(state,phase,available),gain:carrionWingGain(token,listeners),elapsed});
  }
  return desired;
}
export const smooth = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
export function carrionFlightPose(state, now, grid) {
  const p = carrionProgress(state, now), e = smooth(p), phase = state?.phase;
  if (phase === "landing") return { x:0, y: grid * 2.4 * (1 - e), alpha: Math.min(1, p * 4), scale: 1 + 0.25 * (1 - e) };
  if (phase === "departing") return { x:0, y: -grid * 2.4 * e, alpha: Math.min(1, (1-p)*4), scale: 1 + 0.25 * e };
  return { x:0, y:0, alpha:1, scale:1 };
}
export function headingFor(source, target, rotation = 0) {
  const a = carrionCenter(source), b = carrionCenter(target);
  if (!a || !b || (a.x === b.x && a.y === b.y)) return 0;
  return Math.atan2(b.y - a.y, b.x - a.x) + Math.PI / 2 - rotation;
}
export function nextGaze(previous, desired, gain = 0.13) {
  const delta = Math.atan2(Math.sin(desired - previous), Math.cos(desired - previous));
  return previous + delta * gain;
}
