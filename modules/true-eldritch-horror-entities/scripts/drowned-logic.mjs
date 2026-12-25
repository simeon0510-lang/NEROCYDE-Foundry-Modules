import { isTargetExcluded } from "./target-filter.mjs";
import { radiusInPixels, insideCircle, tokenCenter } from "./creature-ranges.mjs";
import { controllerFor, soundPath, volumePercent, isHorror } from "./braizer-logic.mjs";

export const DROWNED_ID="true-eldritch-horror-entities";
export const DROWNED_TITLE="The Drowned";
export const DROWNED_AUDIO=`modules/${DROWNED_ID}/assets/drowned-bubbles.ogg`;
export const DROWNED_GAZE_AUDIO=`modules/${DROWNED_ID}/assets/drowned-gaze.ogg`;
export const drownedState=token=>token?.flags?.[DROWNED_ID]?.drowned;
export const drownedMatches=token=>Boolean(drownedState(token));
const clamp=(value,min,max,fallback)=>value===undefined||value===null||value===""||!Number.isFinite(Number(value))?fallback:Math.max(min,Math.min(max,Number(value)));
export const smoothDrowned=value=>{const v=Math.max(0,Math.min(1,value));return v*v*(3-2*v);};
export function drownedSettings(state={}) {
  const presence=clamp(state.presence,0.5,100,8);
  return {
    presence,aggro:clamp(state.aggro,0.5,presence,Math.min(3,presence)),soundRadius:clamp(state.soundRadius,presence+.5,160,Math.max(presence+.5,Math.round(presence*16)/10)),
    armed:state.armed!==false,screenEffects:state.screenEffects!==false,visibleWhileWaiting:state.visibleWhileWaiting!==false,
    bubbleEnabled:state.bubbleEnabled!==false,bubbleAudio:soundPath(state.bubbleAudio),bubbleVolume:volumePercent(state.bubbleVolume,45),
    gazeEnabled:state.gazeEnabled!==false,gazeAudio:soundPath(state.gazeAudio),gazeVolume:volumePercent(state.gazeVolume,45),
    glowEnabled:state.glowEnabled!==false,glowStrength:clamp(state.glowStrength,0,100,45),stunEnabled:state.stunEnabled!==false,
    size:clamp(state.size,0.2,2.5,0.9),riseSeconds:clamp(state.riseSeconds,0.3,12,1.5),
    sinkSeconds:clamp(state.sinkSeconds,0.3,12,1.4),raiseSeconds:clamp(state.raiseSeconds,0.2,6,0.65)
  };
}
export const drownedCenter=token=>token?.getCenterPoint?.()??tokenCenter(token);
export function drownedEligible(source,target){
  return Boolean(source&&target&&source!==target&&target.parent===source.parent&&target.level===source.level&&!target.hidden&&!isHorror(target)&&!drownedMatches(target)&&!isTargetExcluded(source,target)&&drownedCenter(target));
}
export function nearestDrownedTarget(source,candidates,reach=drownedSettings(drownedState(source)).presence){
  const origin=drownedCenter(source),radius=radiusInPixels(source,reach);
  if(!origin||!radius)return null;
  return (candidates??[]).filter(target=>drownedEligible(source,target)&&insideCircle(origin,drownedCenter(target),radius))
    .map(target=>({target,distance:Math.hypot(drownedCenter(target).x-origin.x,drownedCenter(target).y-origin.y)}))
    .sort((a,b)=>a.distance-b.distance||String(a.target.id).localeCompare(String(b.target.id)))[0]?.target??null;
}
export function drownedDuration(state) {
  const settings=drownedSettings(state);
  return state?.phase==="rising"?settings.riseSeconds*1000:state?.phase==="sinking"?settings.sinkSeconds*1000:0;
}
export function drownedPhaseProgress(state,now){
  const duration=drownedDuration(state);
  return duration?Math.max(0,Math.min(1,(now-Number(state?.startedAt??now))/duration)):1;
}
export function drownedEmergence(state,now){
  const phase=state?.phase??"bubbling",from=clamp(state?.emergeFrom,0,1,phase==="sinking"?1:0),p=smoothDrowned(drownedPhaseProgress(state,now));
  if(phase==="rising")return from+(1-from)*p;
  if(phase==="sinking")return from*(1-p);
  return ["low","raised"].includes(phase)?1:0;
}
export function drownedRaise(state,now){
  const phase=state?.phase??"bubbling",settings=drownedSettings(state),target=phase==="raised"?1:0;
  const from=clamp(state?.poseFrom,0,1,target),p=smoothDrowned((now-Number(state?.poseAt??now))/(settings.raiseSeconds*1000));
  return from+(target-from)*p;
}
export const drownedController=(state,users,activeGM)=>controllerFor(state,users,activeGM);
export function drownedHeading(source,target,fallback=0){
  const a=drownedCenter(source),b=drownedCenter(target);
  return !a||!b||(a.x===b.x&&a.y===b.y)?fallback:Math.atan2(b.y-a.y,b.x-a.x)+Math.PI/2;
}
export function drownedGaze(previous,desired,gain=.16){
  return previous+Math.atan2(Math.sin(desired-previous),Math.cos(desired-previous))*gain;
}
// A visit stays held until the GM releases it, even when the gaze changes
// or the target is displaced outside Aggro. A released visit rearms only on exit.
export function drownedAggroStuns(source,candidates,now){
  const state=drownedState(source),settings=drownedSettings(state),old=Array.isArray(state?.aggroStuns)?state.aggroStuns:[];
  if(!state||!settings.armed||!settings.stunEnabled||source.hidden)return [];
  const origin=drownedCenter(source),radius=radiusInPixels(source,settings.aggro),result=[];
  for(const t of candidates??[]){
    if(!drownedEligible(source,t))continue;
    const inside=insideCircle(origin,drownedCenter(t),radius),prior=old.find(visit=>visit.id===t.id);
    // Migrate the local development build's former timer flags without
    // unexpectedly re-stunning a player whose old timer already expired.
    const held=prior?.held??(Number(prior?.until)>now),wasInside=prior?.inside??Boolean(prior);
    if(held)result.push({id:t.id,held:true,inside,enteredAt:Number(prior.enteredAt??prior.until??now)});
    else if(inside)result.push({id:t.id,held:!wasInside,inside:true,enteredAt:wasInside?Number(prior?.enteredAt??prior?.until??now):now});
  }
  return result.sort((a,b)=>a.id.localeCompare(b.id));
}
export function drownedStunActive(source,target,now){
  const state=drownedState(source),settings=drownedSettings(state);
  if(!state||source.hidden||!settings.armed||!settings.stunEnabled||!drownedEligible(source,target))return false;
  const visit=state.aggroStuns?.find?.(v=>v.id===target.id);
  return Boolean(visit&&(visit.held??Number(visit.until)>now));
}
// Distinct vertical release slots prevent overlapping controls when several
// creatures hold the same token. Keep the existing Woods Fingers slot at 18px.
export function drownedReleaseSlot(source,target,candidates,now){
  const holders=(candidates??[]).filter(t=>drownedStunActive(t,target,now)).sort((a,b)=>String(a.id).localeCompare(String(b.id)));
  const woods=(candidates??[]).some(t=>{const motion=t?.flags?.[DROWNED_ID]?.woodsFingers?.motion;return t.level===target.level&&["grip","capture"].includes(motion?.mode)&&motion.targetId===target.id;});
  return Math.max(0,holders.findIndex(t=>t.id===source.id))+(woods?1:0);
}
// Actorless, movement-only stun; no character stats, damage, rolls or summoning.
export function nextDrownedState(source,candidates,now){
  const state=drownedState(source);
  if(!state)return null;
  const settings=drownedSettings(state),phase=state.phase??"bubbling";
  const target=settings.armed?nearestDrownedTarget(source,candidates,settings.presence):null;
  const close=Boolean(target&&insideCircle(drownedCenter(source),drownedCenter(target),radiusInPixels(source,settings.aggro)));
  const patch={};
  const set=(key,value)=>{if(state[key]!==value)patch[key]=value;};
  const visits=drownedAggroStuns(source,candidates,now);if(JSON.stringify(state.aggroStuns??[])!==JSON.stringify(visits))patch.aggroStuns=visits;
  function enter(next){
    set("phase",next);set("startedAt",now);
    set("emergeFrom",drownedEmergence(state,now));set("poseFrom",drownedRaise(state,now));set("poseAt",now);
    set("targetId",target?.id??null);
    if(next==="rising"&&target)set("heading",drownedHeading(source,target,Number(state.heading)||0));
  }
  if(!target)set("targetId",null);
  else set("targetId",target.id);
  switch(phase){
    case "bubbling":if(target)enter("rising");break;
    case "rising":
      if(!target)enter("sinking");
      else if(drownedPhaseProgress(state,now)>=1)enter(close?"raised":"low");
      break;
    case "low":if(!target)enter("sinking");else if(close)enter("raised");break;
    case "raised":if(!target)enter("sinking");else if(!close)enter("low");break;
    case "sinking":
      if(target)enter("rising");
      else if(drownedPhaseProgress(state,now)>=1)enter("bubbling");
      break;
    default:enter(target?"rising":"bubbling");
  }
  return Object.keys(patch).length?patch:null;
}
export function drownedCue(state,available=true){
  const settings=drownedSettings(state);
  return settings.bubbleEnabled?settings.bubbleAudio||(available?DROWNED_AUDIO:""):"";
}
export function drownedBubbleGain(source,listeners,candidates=source?.parent?.tokens?.contents){
  const state=drownedState(source),settings=drownedSettings(state);
  if(!state||source.hidden||(state.phase??"bubbling")!=="bubbling"||!settings.bubbleEnabled)return 0;
  // Silence immediately on entry, even before the GM transition is persisted.
  if(settings.armed&&nearestDrownedTarget(source,candidates,settings.presence))return 0;
  // The separate outer sound ring never triggers creature behaviour. Volume reaches
  // the configured level just outside Presence, where the bubbling ceases on entry.
  const origin=drownedCenter(source),radius=radiusInPixels(source,settings.soundRadius),inner=radiusInPixels(source,settings.presence);
  if(!origin||!radius)return 0;
  let gain=0;
  for(const listener of listeners??[]){
    if(listener.level!==source.level||!listener.point)continue;
    const d=Math.hypot(listener.point.x-origin.x,listener.point.y-origin.y);
    if(d<radius)gain=Math.max(gain,Math.max(0,Math.min(1,(radius-d)/Math.max(1,radius-inner)))*settings.bubbleVolume/100);
  }
  return gain;
}
export function drownedBubbleTargets(tokens,listeners,available){
  const result=new Map();
  for(const token of tokens){
    const path=drownedCue(drownedState(token),available),gain=drownedBubbleGain(token,listeners);
    if(path&&gain>0)result.set(path,Math.max(gain,result.get(path)??0));
  }
  return result;
}
export function drownedGazeCue(state,available=true){const settings=drownedSettings(state);return settings.gazeEnabled?settings.gazeAudio||(available?DROWNED_GAZE_AUDIO:""):"";}
export function drownedGazeGain(source,listeners,candidates=source?.parent?.tokens?.contents,at=globalThis.game?.time?.serverTime??Date.now()){
  const state=drownedState(source),settings=drownedSettings(state);
  if(!state||source.hidden||!settings.armed||!settings.gazeEnabled||!["raised","low"].includes(state.phase)||!nearestDrownedTarget(source,candidates,settings.presence))return 0;
  const eyeMix=smoothDrowned((drownedRaise(state,at)-.35)/.60);if(eyeMix<=0)return 0;
  const origin=drownedCenter(source),radius=radiusInPixels(source,settings.presence),inner=radiusInPixels(source,settings.aggro);if(!origin||!radius)return 0;
  let gain=0;
  for(const listener of listeners??[]){if(listener.level!==source.level||!listener.point)continue;const d=Math.hypot(listener.point.x-origin.x,listener.point.y-origin.y);if(d<radius)gain=Math.max(gain,Math.max(0,Math.min(1,(radius-d)/Math.max(1,radius-inner)))*settings.gazeVolume/100*eyeMix);}
  return gain;
}
export function drownedGazeTargets(tokens,listeners,available,at){const result=new Map();for(const token of tokens){const path=drownedGazeCue(drownedState(token),available),gain=drownedGazeGain(token,listeners,undefined,at);if(path&&gain>0)result.set(path,Math.max(gain,result.get(path)??0));}return result;}
export function drownedGlowTarget(source,candidates){
  const state=drownedState(source),settings=drownedSettings(state);
  return state?.phase==="raised"&&settings.armed&&settings.glowEnabled&&settings.glowStrength>0
    ?nearestDrownedTarget(source,candidates,settings.aggro):null;
}
