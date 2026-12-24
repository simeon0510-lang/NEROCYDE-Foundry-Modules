import { radiusInPixels, tokenCenter } from "./creature-ranges.mjs";
import { braizerSettings, braizerState, braizerCue, braizerCueVolume, isHorror, dashPosition } from "./braizer-logic.mjs";
export function soundRadiusInSceneUnits(token,metres){
 const unit=String(token?.parent?.grid?.units??"m").trim().toLowerCase();
 return /^(ft|feet|foot|фут|футы)$/.test(unit)?metres/0.3048:/^(km|км)$/.test(unit)?metres/1000:metres;
}
export function flightGain(source,listeners,now=globalThis.game?.time?.serverTime??Date.now()){
 const state=braizerState(source),settings=braizerSettings(state);
 if(!state||!settings.flightEnabled||!["idle","charge","dash"].includes(state.phase??"idle")||source.hidden)return 0;
 const center=dashPosition(state,now,tokenCenter(source)),radius=radiusInPixels(source,soundRadiusInSceneUnits(source,settings.soundRadius));if(!center||!radius)return 0;
 let gain=0;
 for(const listener of listeners){
  if(listener.level!==source.level||!listener.point)continue;
  const distance=Math.hypot(listener.point.x-center.x,listener.point.y-center.y);
  if(Number.isFinite(distance)&&distance<radius)gain=Math.max(gain,(1-distance/radius)*braizerCueVolume(state,"flight"));
 }
 return gain;
}
export function gameListeners(canvas,user){
 const valid=token=>token?.document&&!isHorror(token.document)&&!token.document.hidden;
 let tokens=(canvas.tokens?.controlled??[]).filter(valid);
 if(!tokens.length&&!user.isGM)tokens=(canvas.tokens?.placeables??[]).filter(t=>valid(t)&&t.actor?.isOwner&&t.isVisible);
 return tokens.map(t=>({level:t.document.level,point:tokenCenter(t.document)})).filter(t=>t.point);
}
// Like Foundry's native ambient sound layer, share identical sound paths and take the loudest source.
export function flightTargets(tokens,listeners,availability){
 const desired=new Map();
 for(const token of tokens){
  const gain=flightGain(token,listeners),path=braizerCue(braizerState(token),"flight",availability);
  if(path&&gain>0)desired.set(path,Math.max(gain,desired.get(path)??0));
 }
 return desired;
}
export function createFlightAudioManager(createSound){
 const active=new Map();
 function stop(entry){
  entry.cancelled=true;
  if(entry.sound.playing){entry.sound.volume=0;void entry.sound.stop({fade:0}).catch(()=>{});}
 }
 function clear(){for(const entry of active.values())stop(entry);active.clear();}
 function sync(targets){
  for(const [path,entry] of active)if(!targets.has(path)){stop(entry);active.delete(path);}
  for(const [path,gain] of targets){
   let entry=active.get(path);
   if(entry){
    entry.gain=gain;
    if(entry.sound.playing&&Math.abs((entry.lastGain??0)-gain)>0.01){entry.lastGain=gain;void entry.sound.fade(gain,{duration:100}).catch(()=>{});}
    continue;
   }
   const sound=createSound(path);entry={sound,gain,lastGain:0,cancelled:false};active.set(path,entry);
   void (async()=>{try{
    await sound.load();
    if(entry.cancelled||active.get(path)!==entry)return;
    const desired=entry.gain;entry.lastGain=desired;
    await sound.play({volume:desired,loop:true,fade:100});
    if(entry.cancelled||active.get(path)!==entry){sound.volume=0;await sound.stop({fade:0});}
   }catch(error){if(active.get(path)===entry)active.delete(path);console.warn("Braizer flight sound",error);}})();
  }
 }
 return {sync,clear};
}
