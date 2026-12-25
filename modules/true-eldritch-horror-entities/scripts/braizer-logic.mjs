import { isTargetExcluded } from "./target-filter.mjs";
import { radiusInPixels, tokenCenter, insideCircle } from "./creature-ranges.mjs";
const ID="true-eldritch-horror-entities";
export const braizerState = token => token?.flags?.[ID]?.braizer;
export const isHorror = token => Boolean(token?.flags?.[ID]?.woodsFingers || braizerState(token) || token?.flags?.[ID]?.carrionWitness || token?.flags?.[ID]?.drowned || token?.flags?.[ID]?.burrower);
const clamp=(v,min,max,fallback)=>Number.isFinite(Number(v)) && Number(v)>0 ? Math.max(min,Math.min(max,Number(v))) : fallback;
export function soundPath(value) {
  const path=String(value??"").trim().replaceAll("\\","/");
  return path && !/^(?:[a-z]+:|\/)/i.test(path) && !path.split("/").includes("..") && /\.(?:wav|ogg|mp3|m4a|webm|flac)$/i.test(path) ? path : "";
}
export function volumePercent(value,fallback=70){return value===undefined||value===null||value===""||!Number.isFinite(Number(value))?fallback:Math.round(Math.max(0,Math.min(100,Number(value))));}
export function braizerSettings(state) {
  return { reach:clamp(state?.reach,0.5,50,3), lightRadius:clamp(state?.lightRadius,0.5,10,2), armed:state?.armed!==false,
    flightEnabled:state?.flightEnabled!==false, impactEnabled:state?.impactEnabled!==false, flightVolume:volumePercent(state?.flightVolume,45), impactVolume:volumePercent(state?.impactVolume), soundRadius:clamp(state?.soundRadius,0.5,100,10), flightAudio:soundPath(state?.flightAudio), impactAudio:soundPath(state?.impactAudio) };
}
export const BRAIZER_AUDIO_DEFAULTS=Object.freeze({flight:"modules/true-eldritch-horror-entities/assets/braizer-flight.mp3",impact:"modules/true-eldritch-horror-entities/assets/braizer-explosion.mp3"});
export function braizerCue(state,phase,{flightAvailable=true,impactAvailable=true}={}){
 const settings=braizerSettings(state);
 if(phase==="flight")return settings.flightEnabled?(settings.flightAudio||(flightAvailable?BRAIZER_AUDIO_DEFAULTS.flight:"")):"";
 if(phase==="burst")return settings.impactEnabled?(settings.impactAudio||(impactAvailable?BRAIZER_AUDIO_DEFAULTS.impact:"")):"";
 return "";
}
export function braizerCueVolume(state,phase){
 const settings=braizerSettings(state);return (phase==="flight"?settings.flightVolume:settings.impactVolume)/100;
}
export function documentCenter(token){return token?.getCenterPoint?.()??tokenCenter(token);}
export function targetAllowed(source,target,origin=documentCenter(source),reach=braizerSettings(braizerState(source)).reach) {
  return Boolean(target && target!==source && !target.hidden && !isHorror(target) && !isTargetExcluded(source,target) && target.parent===source.parent && target.level===source.level && insideCircle(origin,documentCenter(target),radiusInPixels(source,reach)));
}
export function nearestBraizerTarget(source,candidates,clearPath=()=>true) {
  const origin=documentCenter(source);if(!origin)return null;
  return candidates.filter(t=>targetAllowed(source,t,origin)&&clearPath(origin,documentCenter(t))).sort((a,b)=>Math.hypot(documentCenter(a).x-origin.x,documentCenter(a).y-origin.y)-Math.hypot(documentCenter(b).x-origin.x,documentCenter(b).y-origin.y)||String(a.id).localeCompare(String(b.id)))[0]??null;
}
// Keep a single elected GM; a headless MCP integration must not take over from a present human GM.
export function automationGMId(users,activeGM){
 const available=Array.from(users??[]).filter(u=>u?.isGM&&u.active!==false);
 const humans=available.filter(u=>!/(?:^|\s)MCP(?:\s|$)/i.test(u.name??""));
 if(humans.length){
  if(humans.some(u=>u.id===activeGM?.id))return activeGM.id;
  return humans.sort((a,b)=>(b.role??0)-(a.role??0)||String(a.id).localeCompare(String(b.id)))[0]?.id;
 }
 return activeGM?.id??available[0]?.id;
}
export function controllerFor(state,users,activeGM){
 const available=Array.from(users??[]).filter(u=>u?.isGM&&u.active!==false);
 const owner=available.find(u=>u.id===state?.controllerId&&!/(?:^|\s)MCP(?:\s|$)/i.test(u.name??""));
 return owner?.id??automationGMId(available,activeGM);
}
export const timing=Object.freeze({charge:110,dash:340,burst:730});
// Bounded, scene-local immobilization. No actor sheet or system-specific status is modified.
export function braizerStunActive(source,target,now){
 const state=braizerState(source);
 return Boolean(target&&source&&state&&source.parent===target.parent&&source.level===target.level&&!target.hidden&&!isHorror(target)&&!isTargetExcluded(source,target)&&state.armed!==false&&state.targetId===target.id&&["dash","charge","burst"].includes(state.phase)&&Number.isFinite(state.stunUntil)&&now<state.stunUntil);
}
export function dashPosition(state,now,fallback){
 const a=state?.dashOrigin??state?.origin,b=state?.destination;
 if(state?.phase!=="dash"||!a||!b)return fallback;
 const p=phaseProgress(state,now),e=p*p*(3-2*p);
 return {x:a.x+(b.x-a.x)*e,y:a.y+(b.y-a.y)*e};
}

export function phaseProgress(state, now) {const duration=timing[state?.phase]??0;return duration?Math.max(0,Math.min(1,(now-Number(state.startedAt||now))/duration)):1;}
