import { isTargetExcluded, targetFilterChanged } from "./target-filter.mjs";
import { createFlightAudioManager,flightTargets,gameListeners,soundRadiusInSceneUnits } from "./braizer-flight-audio.mjs";
import { createBraizerVideo } from "./braizer-video.mjs";
import { movementContact } from "./contact-zones.mjs";
import { braizerState, braizerSettings, targetAllowed, nearestBraizerTarget, timing, phaseProgress, isHorror, braizerCue, braizerCueVolume, volumePercent, BRAIZER_AUDIO_DEFAULTS, automationGMId, dashPosition, controllerFor, documentCenter, braizerStunActive, braizerImpacts, braizerImpactRecord, BRAIZER_IMPACT_LIFETIME } from "./braizer-logic.mjs";
import { tokenCenter, radiusInPixels, registerRangeProvider, insideCircle } from "./creature-ranges.mjs";
import { withEntityOperation } from "./entity-settings.mjs";
const ID="true-eldritch-horror-entities", TITLE="Braizer", ROOT=`modules/${ID}`;
const instances=new Map(), impactInstances=new Map(), seenImpactAudio=new Set(), pending=new Set(), contactQueue=new Map();let texture, textureRequest, burstTexture, burstTextureRequest, videoPlayer, lastScan=0, sceneRef;let cueAvailability={flightAvailable:false,impactAvailable:false};let flightManager;let scannerTimer,impactPrunePending=false,tickBound=false;const previousPositions=new Map(),scanErrors=new Map(),pendingStuns=new Map(),stunStops=new Set();
const now=()=>game.time?.serverTime??Date.now();
const loc=key=>game.i18n.localize(`Eldritch.Braizer.${key}`);
const isGM=()=>Boolean(globalThis.game?.user?.isGM);
const users=()=>game.users?.contents??[game.users?.activeGM];
const electedGM=token=>controllerFor(braizerState(token),users(),game.users?.activeGM);
const activeGM=token=>isGM()&&electedGM(token)===game.user.id;
const prefix=`flags.${ID}.braizer`;
export const braizerMatches=token=>Boolean(braizerState(token));
export const BRAIZER={id:"braizer",name:TITLE,description:"Eldritch.Braizer.Description",template:`${ROOT}/templates/braizer.hbs`,matches:braizerMatches};
export const BRAIZER_FIELDS=["braizerReach","braizerLight","braizerArmed","braizerFlightEnabled","braizerImpactEnabled","braizerFlight","braizerImpact","braizerFlightVolume","braizerImpactVolume","braizerSoundRadius","braizerScreenEffects"];
export function readBraizerForm(element){return {reach:element.querySelector('[name=braizerReach]')?.valueAsNumber,lightRadius:element.querySelector('[name=braizerLight]')?.valueAsNumber,armed:element.querySelector('[name=braizerArmed]')?.checked,screenEffects:element.querySelector('[name=braizerScreenEffects]')?.checked,flightEnabled:element.querySelector('[name=braizerFlightEnabled]')?.checked,impactEnabled:element.querySelector('[name=braizerImpactEnabled]')?.checked,flightVolume:element.querySelector('[name=braizerFlightVolume]')?.valueAsNumber,impactVolume:element.querySelector('[name=braizerImpactVolume]')?.valueAsNumber,soundRadius:element.querySelector('[name=braizerSoundRadius]')?.valueAsNumber,flightAudio:element.querySelector('[name=braizerFlight]')?.value,impactAudio:element.querySelector('[name=braizerImpact]')?.value};}
export function writeBraizerForm(element,settings){const entries={braizerReach:settings.reach,braizerLight:settings.lightRadius,braizerArmed:settings.armed,braizerScreenEffects:settings.screenEffects,braizerFlightEnabled:settings.flightEnabled,braizerImpactEnabled:settings.impactEnabled,braizerFlightVolume:settings.flightVolume,braizerImpactVolume:settings.impactVolume,braizerSoundRadius:settings.soundRadius,braizerFlight:settings.flightAudio,braizerImpact:settings.impactAudio};for(const [k,v] of Object.entries(entries)){const field=element?.querySelector(`[name=${k}]`);if(!field)continue;if(field.type==="checkbox")field.checked=v;else field.value=v;}for(const phase of ["flight","impact"]){const output=element?.querySelector(`[data-braizer-volume="${phase}"]`);if(output)output.textContent=`${settings[phase+"Volume"]}%`;}}
let previewAudio,previewPhase;
export function stopBraizerPreview(){const old=previewAudio;previewAudio=undefined;previewPhase=undefined;if(old){old.pause();old.removeAttribute("src");old.load();}}
export function syncBraizerPreviewVolume(element,kind){
 const values=readBraizerForm(element),volume=volumePercent(values[kind+"Volume"],kind==="flight"?45:70),label=element.querySelector(`[data-braizer-volume="${kind}"]`);
 if(label)label.textContent=`${volume}%`;
 if(previewAudio&&previewPhase===kind)previewAudio.volume=volume/100;
}
export function previewBraizerCue(element,kind){
 if(!isGM()||!["flight","impact"].includes(kind))return false;
 stopBraizerPreview();
 const phase=kind==="flight"?"flight":"burst",values={...readBraizerForm(element),flightEnabled:true,impactEnabled:true};
 const source=braizerCue(values,phase,cueAvailability);
 const previewError=()=>{const status=element.querySelector("[data-settings-status]");if(status)status.textContent=loc("PreviewUnavailable");};
 if(!source){previewError();return false;}
 const sound=new Audio(source);sound.loop=kind==="flight";previewAudio=sound;previewPhase=kind;sound.volume=braizerCueVolume(values,phase);
 sound.addEventListener("ended",()=>{if(previewAudio===sound)stopBraizerPreview();},{once:true});
 sound.addEventListener("error",()=>{if(previewAudio===sound){stopBraizerPreview();previewError();}},{once:true});
 void sound.play().catch(()=>{if(previewAudio===sound){stopBraizerPreview();previewError();}});
 return true;
}
export function braizerContext(token){const raw=braizerState(token);return {...braizerSettings(raw),phaseLabel:`Eldritch.Braizer.Phase.${raw?.phase??"idle"}`};}
registerRangeProvider("braizer",token=>{
 if(!braizerMatches(token))return null;
 const settings=braizerSettings(braizerState(token)),zones=[{reach:settings.reach,color:0xffa43a,kind:"trigger"}];
 if(settings.flightEnabled)zones.push({reach:soundRadiusInSceneUnits(token,settings.soundRadius),color:0x82d8ed,kind:"audible"});
 return {zones};
});
export function lightFor(settings,phase){const dim=phase==="spent"?0:settings.lightRadius*(phase==="burst"?1.4:1);return {dim,bright:dim*0.42,color:"#ff963e",alpha:0.55,attenuation:1,animation:{type:"torch",speed:5,intensity:5}};}
function write(token,patch,extra={}){return token.update({...Object.fromEntries(Object.entries(patch).map(([k,v])=>[`${prefix}.${k}`,v])),...extra});}
function setPhase(token,phase,values={},extra={}){return write(token,{phase,startedAt:now(),...values},extra);}
export async function spawnBraizer(point){
 if(!isGM()||!canvas.ready)return null;
 const scene=canvas.scene,settings=braizerSettings(),size=scene.grid.size*0.75;
 const [token]=await scene.createEmbeddedDocuments("Token",[{name:TITLE,actorId:null,x:Math.round(point.x-size/2),y:Math.round(point.y-size/2),width:0.75,height:0.75,level:canvas.level.id,alpha:0,texture:{src:"icons/svg/fire.svg"},displayName:CONST.TOKEN_DISPLAY_MODES.NONE,displayBars:CONST.TOKEN_DISPLAY_MODES.NONE,sight:{enabled:false},light:lightFor(settings,"idle"),flags:{[ID]:{braizer:{...settings,phase:"idle",startedAt:now(),controllerId:game.user.id}}}}]);
 return token;
}
export function applyBraizerSettings(token,values){return withEntityOperation(token,async()=>{
 const state=braizerState(token);if(!isGM()||!state||token.parent!==canvas.scene)return false;
 const patch=braizerSettings({...state,...Object.fromEntries(Object.entries(values).filter(([,v])=>v!==undefined))});
 if(Object.entries(patch).every(([k,v])=>state[k]===v)&&token.light?.attenuation===1&&state.controllerId===game.user.id)return true;
 await write(token,{...patch,controllerId:game.user.id},{light:lightFor(patch,state.phase)});return true;
});}
export function resetBraizer(token){return withEntityOperation(token,async()=>{
 const state=braizerState(token);if(!isGM()||!state||token.parent!==canvas.scene)return false;
 const settings=braizerSettings(state);await setPhase(token,"idle",{targetId:null,origin:null,burstPoint:null,stunUntil:0,controllerId:game.user.id},{light:lightFor(settings,"idle")});return true;
});}
function pathClear(token,from,to){return !token.object?.checkCollision?.(to,{origin:from,type:"move"});}
export const isBraizerStopping=token=>stunStops.has(token);
export function isBraizerStunned(token){
 if(!token||isHorror(token))return false;
 const time=now(),pending=pendingStuns.get(token);if(pending&&pending.deadline>time&&!isTargetExcluded(pending.source,token))return true;
 return (token.parent?.tokens?.contents??[]).some(source=>braizerStunActive(source,token,time));
}
async function startBraizerRush(source,target,contact){
 if(!target||!contact||isTargetExcluded(source,target)||isBraizerStunned(target))return false;
 const origin=documentCenter(source),deadline=now()+timing.dash+timing.burst+550;
 pendingStuns.set(target,{source,deadline});
 try{
  // Commit the movement lock and strike phase before stopping any continued route.
  await setPhase(source,"dash",{targetId:target.id,origin,dashOrigin:origin,destination:contact,contactPoint:contact,stunUntil:deadline});
  if(isTargetExcluded(source,target)){await setPhase(source,"idle",{targetId:null,stunUntil:0,origin:null,destination:null,dashOrigin:null});return false;}
  const center=documentCenter(target);
  const position={x:Math.round(target.x+contact.x-center.x),y:Math.round(target.y+contact.y-center.y),elevation:target.elevation,level:target.level,action:"displace"};
  stunStops.add(target);
  try{
   if(target.movement?.user?.isSelf&&target.movement?.state!=="completed")try{target.stopMovement?.();}catch{}
   if(target.move&&(position.x!==target.x||position.y!==target.y||target.movement?.state==="pending"))
    await target.move(position,{animate:false,pan:false,showRuler:false});
  }catch(error){console.warn(TITLE+" stop contacted token",error);}
  finally{stunStops.delete(target);}
  return true;
 }finally{pendingStuns.delete(target);}
}
// Commit the authoritative impact first, then consume precisely this Braizer.
// Retrying a failed deletion cannot emit another impact.
async function commitImpact(token,state,point,targetId,at=now()){
  const scene=token.parent;if(!point||scene!==canvas.scene)return false;
  const event=braizerImpactRecord(token,state,point,targetId,at);
  await withEntityOperation(scene,async()=>{
    const records=braizerImpacts(scene,now());
    if(!records.some(e=>e.id===event.id)&&now()-event.at<BRAIZER_IMPACT_LIFETIME){
      await scene.update({["flags."+ID+".braizerImpacts"]:[...records,event]});
    }
  });
  const current=scene.tokens.get(token.id);
  if(current&&braizerMatches(current)&&["dash","burst"].includes(braizerState(current)?.phase)){
    await scene.deleteEmbeddedDocuments("Token",[token.id]);
  }
  return true;
}
function pruneImpacts(scene){
  if(impactPrunePending||!scene?.flags?.[ID]?.braizerImpacts?.length||automationGMId(users(),game.users?.activeGM)!==game.user.id)return;
  const entries=scene.flags[ID].braizerImpacts;
  if(braizerImpacts(scene,now()).length===entries.length)return;
  impactPrunePending=true;void withEntityOperation(scene,async()=>{
    const live=braizerImpacts(scene,now());if(live.length!==(scene.flags?.[ID]?.braizerImpacts??[]).length)await scene.update({["flags."+ID+".braizerImpacts"]:live});
  }).catch(error=>console.warn(TITLE+" impact cleanup",error)).finally(()=>impactPrunePending=false);
}
export async function advanceBraizer(token,state=braizerState(token)){
 if(!state||!token.object||token.parent!==canvas.scene||token.parent.tokens.get(token.id)!==token)return;
 const settings=braizerSettings(state);const phase=state.phase??"idle";
 if(token.light?.attenuation!==1)await token.update({"light.attenuation":1}).catch(error=>console.warn(TITLE+" light",error));
 if(phase==="spent")return;
 const lockedTarget=state.targetId&&token.parent.tokens.get(state.targetId);
 if(lockedTarget&&isTargetExcluded(token,lockedTarget)&&["dash","charge"].includes(phase)){
   await setPhase(token,"idle",{targetId:null,stunUntil:0,origin:null,destination:null,dashOrigin:null});return;
 }
 if(phase==="burst"){await commitImpact(token,state,state.burstPoint??tokenCenter(token),state.targetId,state.startedAt??now());return;}
 if(!settings.armed){if(phase!=="idle")await setPhase(token,"idle",{targetId:null,origin:null});return;}
 if(phase==="idle"){
  const queued=contactQueue.get(token);contactQueue.delete(token);
  const origin=documentCenter(token),radius=radiusInPixels(token,settings.reach);
  const crossed=queued&&token.parent.tokens.get(queued.id);
  if(crossed&&!crossed.hidden&&!isHorror(crossed)&&!isTargetExcluded(token,crossed)&&crossed.level===token.level&&insideCircle(origin,queued.point,radius)&&pathClear(token,origin,queued.point)){
   await startBraizerRush(token,crossed,queued.point);return;
  }
  const target=nearestBraizerTarget(token,token.parent.tokens.contents.filter(t=>!isBraizerStunned(t)),(a,b)=>pathClear(token,a,b));
  if(target)await startBraizerRush(token,target,documentCenter(target));return;
 }
 if(phase==="dash"){
  // Render the rush in scene space first. Foundry's displace action is a teleport,
  // so commit the already-visible arrival only once the rush has elapsed.
  if(phaseProgress(state,now())<1)return;
  const target=token.parent.tokens.get(state.targetId),destination=state.destination,actual=tokenCenter(token);
  if(target&&isTargetExcluded(token,target)){await setPhase(token,"idle",{targetId:null,stunUntil:0,origin:null,destination:null,dashOrigin:null});return;}
  if(!destination||!actual||!pathClear(token,state.dashOrigin??actual,destination)){
   await setPhase(token,"idle",{targetId:null,origin:null,destination:null,dashOrigin:null,stunUntil:0});return;
  }
  if(braizerState(token)?.phase!=="dash")return;
  const near=target?.parent===token.parent&&target.level===token.level&&Math.hypot(tokenCenter(target).x-destination.x,tokenCenter(target).y-destination.y)<=token.parent.grid.size*0.65;
  await commitImpact(token,state,destination,near?target.id:null,Number.isFinite(state.startedAt)?state.startedAt+timing.dash:now());
  return;
 }
 if(phase!=="charge"||phaseProgress(state,now())<1)return;
 const target=token.parent.tokens.get(state.targetId),origin=state.origin??tokenCenter(token),dashOrigin=tokenCenter(token);
 const destination=targetAllowed(token,target,origin,settings.reach)?tokenCenter(target):state.contactPoint;
 if(!destination||!insideCircle(origin,destination,radiusInPixels(token,settings.reach))||!pathClear(token,dashOrigin,destination)){
  await setPhase(token,"idle",{targetId:null,origin:null});return;
 }
 if(target)await startBraizerRush(token,target,destination);else await setPhase(token,"idle",{targetId:null,stunUntil:0});

}
function scan(){if(!isGM()||!canvas.ready)return;pruneImpacts(canvas.scene);
 for(const token of canvas.scene?.tokens.contents??[]){
  if(!braizerMatches(token)||!activeGM(token)||token.level!==canvas.level?.id||!token.object||pending.has(token))continue;
  const phase=braizerState(token).phase;if(phase==="spent")continue;pending.add(token);
  void withEntityOperation(token,()=>advanceBraizer(token)).then(()=>scanErrors.delete(token.id)).catch(error=>{scanErrors.set(token.id,String(error?.message??error));console.error(`${TITLE} game behavior`,error);}).finally(()=>pending.delete(token));
 }
}
function playCue(token,visual,state){
  if(!visual.detached||state.phase!=="burst"||game.audio.locked)return;
  const key=visual.impactKey,elapsed=now()-state.startedAt;
  if(seenImpactAudio.has(key)||elapsed<0||elapsed>timing.burst)return;
  seenImpactAudio.add(key);while(seenImpactAudio.size>128)seenImpactAudio.delete(seenImpactAudio.values().next().value);
  const path=braizerCue(state,"burst",{impactAvailable:true});
  if(path)void game.audio.play(path,{context:game.audio.environment,volume:braizerCueVolume(state,"burst"),offset:elapsed/1000}).catch(error=>console.warn(TITLE+" audio",error));
}
function ensureTick(){if(!tickBound&&canvas.app?.ticker){canvas.app.ticker.add(tick);tickBound=true;}}
function stopTickIfIdle(){if(!instances.size&&!impactInstances.size&&tickBound){canvas.app?.ticker.remove(tick);tickBound=false;}}
function impactToken(scene,event){return {id:event.sourceId,parent:scene,level:event.level,elevation:event.elevation,flags:{[ID]:{braizer:{...event,phase:"burst",startedAt:event.at,burstPoint:event.point,targetId:null}}},getCenterPoint:()=>event.point};}
export function syncBraizerImpacts(scene,{snapshot=false}={}){
  if(!canvas?.ready||scene!==canvas.scene)return;
  if(sceneRef!==scene){destroyAll();sceneRef=scene;}
  const at=now();
  for(const event of braizerImpacts(scene,at)){
    const key=(scene.id??"")+":"+event.id;
    if(snapshot)seenImpactAudio.add(key);
    if(event.level!==canvas.level?.id||event.hidden&&!isGM()||at-event.at>=timing.burst||impactInstances.has(key))continue;
    const token=impactToken(scene,event),visual=buildBraizerVisual(token);visual.detached=true;visual.impactKey=key;impactInstances.set(key,{token,visual,event});ensureTick();
    drawBraizerVisual(token,visual);
  }
  while(seenImpactAudio.size>128)seenImpactAudio.delete(seenImpactAudio.values().next().value);
}
export function buildBraizerVisual(token){
 const container=new PIXI.Container();container.name=`${TITLE} В· ${token.id}`;container.eventMode="none";container.sortLayer=canvas.primary.constructor.SORT_LAYERS.TOKENS+1;
 const glow=container.addChild(new PIXI.Graphics()), flame=container.addChild(new PIXI.Graphics());
 const sprite=container.addChild(new PIXI.Sprite(texture??PIXI.Texture.EMPTY));sprite.eventMode="none";sprite.anchor.set(0.5);
 const badge=container.addChild(PIXI.Sprite.from("icons/svg/daze.svg"));badge.eventMode="none";badge.anchor.set(0.5);badge.visible=false;
 canvas.primary.addChild(container);canvas.primary.sortDirty=true;return {container,glow,flame,sprite,badge};
}
export function drawBraizerVisual(token,visual){
 const state=braizerState(token);if(!state)return;const {container,glow,flame,sprite,badge}=visual,phase=state.phase??"idle",g=token.parent.grid.size,t=now()/1000;
 container.visible=phase!=="spent"&&(visual.detached||!braizerImpacts(token.parent,now()).some(e=>e.sourceId===token.id&&e.id===token.id+":"+String(state.startedAt)));if(!container.visible)return;
 const pos=phase==="burst"?state.burstPoint??tokenCenter(token):dashPosition(state,now(),tokenCenter(token));container.position.set(pos.x,pos.y);container.elevation=token.elevation;playCue(token,visual,state);
 if(badge){const target=token.parent.tokens.get(state.targetId),victim=target&&braizerStunActive(token,target,now())?tokenCenter(target):null;
 badge.visible=Boolean(victim);if(victim){badge.width=badge.height=g*0.31;badge.position.set(victim.x-pos.x,victim.y-pos.y-g*0.52);}}

 glow.clear();flame.clear();sprite.visible=phase!=="burst";
 if(phase==="burst"){
  const p=phaseProgress(state,now()),fade=Math.pow(1-p,1.65),spread=g*(0.2+1.05*p);
  // A pre-existing fireball artwork is used only for the momentary fire burst, never the ambient spirit.
  const fire=burstTexture??texture;
  if(fire){sprite.visible=true;sprite.texture=fire;sprite.blendMode=PIXI.BLEND_MODES.SCREEN;sprite.tint=0xffffff;
   sprite.width=sprite.height=g*(0.85+2.5*Math.sqrt(p));sprite.position.set(0,0);sprite.alpha=fade;}
  for(let i=0;i<18;i++){
   const angle=i*Math.PI*2/18+0.24*Math.sin(i*13),speed=0.65+0.35*Math.sin(i*4.17)**2;
   const r=spread*speed,px=Math.cos(angle)*r,py=Math.sin(angle)*r;
   const size=g*(0.035+0.035*Math.sin(i*5)**2)*Math.max(0.15,fade);
   flame.beginFill(0xff6c16,fade*0.28).drawCircle(px,py,size*2.3).endFill();
   flame.beginFill(i%3?0xffa432:0xffe6a2,fade*0.7).drawCircle(px,py,size).endFill();
  }
  glow.beginFill(0xffa128,fade*0.09).drawCircle(0,0,spread*0.85).endFill();return;
 }

 const animated=videoPlayer?.usable===true,source=animated?videoPlayer.texture:texture;
 sprite.visible=Boolean(source);
 if(source){
  if(sprite.texture!==source)sprite.texture=source;sprite.tint=0xffffff;
  sprite.blendMode=animated?PIXI.BLEND_MODES.SCREEN:PIXI.BLEND_MODES.NORMAL;
  const size=g*0.85*(phase==="charge"?1.09:1);
  sprite.width=size;sprite.height=size; sprite.position.set(0,0);
  sprite.alpha=phase==="charge"?1:0.92;
 }else{
  for(const [r,a] of [[0.25,0.06],[0.15,0.16],[0.06,0.85]])glow.beginFill(0xffb25f,a).drawCircle(0,0,g*r).endFill();
 }

}
function tick(){const scene=canvas.scene;if(!scene)return;for(const [key,{token,visual,event}]of impactInstances){if(now()-event.at>=timing.burst){visual.container.destroy({children:true});impactInstances.delete(key);}else drawBraizerVisual(token,visual);}stopTickIfIdle();videoPlayer?.update([...instances.keys()].some(id=>braizerState(scene.tokens.get(id))?.phase!=="spent"));for(const [id,visual] of instances){const token=scene.tokens.get(id);if(token){try{drawBraizerVisual(token,visual)}catch(error){if(!visual.failed){visual.failed=true;console.warn(TITLE+" draw",error);}}}}const time=performance.now();if(time-lastScan>=80){lastScan=time;scan();
  if(!game.audio.locked){
   flightManager??=createFlightAudioManager(src=>game.audio.create({src,context:game.audio.environment,singleton:false}));
   const consumed=new Set(braizerImpacts(scene,now()).map(e=>e.sourceId));const tokens=[...instances.keys()].map(id=>scene.tokens.get(id)).filter(t=>t&&!consumed.has(t.id));
   flightManager.sync(flightTargets(tokens,gameListeners(canvas,game.user),cueAvailability));
  }else flightManager?.clear();
 }}
function destroyAll(){if(scannerTimer){clearInterval(scannerTimer);scannerTimer=undefined;}previousPositions.clear();scanErrors.clear();pendingStuns.clear();stunStops.clear();for(const visual of instances.values())if(!visual.container.destroyed)visual.container.destroy({children:true});instances.clear();for(const {visual}of impactInstances.values())if(!visual.container.destroyed)visual.container.destroy({children:true});impactInstances.clear();flightManager?.clear();flightManager=undefined;videoPlayer?.destroy();videoPlayer=undefined;contactQueue.clear();canvas.app?.ticker.remove(tick);tickBound=false;sceneRef=null;}
function sync(token){if(!canvas.ready||token.parent!==canvas.scene)return;if(sceneRef!==canvas.scene){destroyAll();sceneRef=canvas.scene;}
 const wanted=canvas.scene.tokens.has(token.id)&&braizerMatches(token)&&token.level===canvas.level?.id&&(!token.hidden||isGM());const present=instances.get(token.id);
 if(wanted&&!present){ensureTick();instances.set(token.id,buildBraizerVisual(token));}
 else if(present&&!wanted){present.container.destroy({children:true});instances.delete(token.id);if(!instances.size){stopTickIfIdle();videoPlayer?.update(false);flightManager?.clear();}}}
Hooks.on("canvasReady",async()=>{
 const scene=canvas.scene;
 const available=async path=>fetch(path,{method:"HEAD"}).then(r=>r.ok).catch(()=>false);
 void Promise.all([available(BRAIZER_AUDIO_DEFAULTS.flight),available(BRAIZER_AUDIO_DEFAULTS.impact)]).then(([flightAvailable,impactAvailable])=>{cueAvailability={flightAvailable,impactAvailable};});
 textureRequest??=PIXI.Assets.load(new URL(`${ROOT}/assets/braizer.png`,document.baseURI).href).catch(error=>{console.warn(TITLE+" idle image",error);return null;});
 burstTextureRequest??=PIXI.Assets.load(new URL(`${ROOT}/assets/braizer-burst.png`,document.baseURI).href).catch(error=>{console.warn(TITLE+" burst image",error);return null;});
 [texture,burstTexture]=await Promise.all([textureRequest,burstTextureRequest]);
 if(scene!==canvas.scene||!canvas.ready)return;
 if(sceneRef!==scene){destroyAll();sceneRef=scene;}
 syncBraizerImpacts(scene,{snapshot:true});scene.tokens.forEach(token=>{sync(token);const center=documentCenter(token);if(center)previousPositions.set(token.id,{point:center,level:token.level});});
 clearInterval(scannerTimer);scannerTimer=setInterval(scan,80);scan();
 const current=sceneRef;
 try{
  const loaded=await createBraizerVideo(`${ROOT}/assets/braizer-idle.mp4`);
  if(scene!==canvas.scene||!canvas.ready||sceneRef!==current){loaded.destroy();return;}
  videoPlayer?.destroy();videoPlayer=loaded;
 }catch(error){console.warn(`${TITLE}: using static light fallback`,error);}
});
Hooks.on("canvasTearDown",()=>{stopBraizerPreview();destroyAll();});
Hooks.on("updateScene",(scene,changes)=>{if(scene===canvas.scene){if(Object.hasOwn(changes??{}, "flags."+ID+".braizerImpacts")||Object.hasOwn(changes?.flags?.[ID]??{},"braizerImpacts"))syncBraizerImpacts(scene);if(targetFilterChanged(changes))scan();}});
for(const hook of ["createToken","deleteToken"])Hooks.on(hook,sync);
Hooks.on("updateToken",(target,changes)=>{
 sync(target);
 if(!canvas.ready||target.parent!==canvas.scene)return;
 if(!isHorror(target)&&!target.hidden&&!isBraizerStopping(target)&&!isBraizerStunned(target)&&("x" in changes||"y" in changes||"level" in changes)){
  const point=documentCenter(target),previous=previousPositions.get(target.id);
  if(point){
   for(const source of canvas.scene.tokens.contents){
    const state=braizerState(source);if(!state||!activeGM(source)||isTargetExcluded(source,target)||!braizerSettings(state).armed||(state.phase??"idle")!=="idle"||source.level!==target.level)continue;
    const origin=documentCenter(source),radius=radiusInPixels(source,braizerSettings(state).reach);
    const contact=movementContact(origin,radius,[...(previous?[{point:previous.point,sameLevel:previous.level===source.level}]:[]),{point,sameLevel:true}]);
    if(contact&&pathClear(source,origin,contact)&&!contactQueue.has(source))contactQueue.set(source,{id:target.id,point:contact});
   }
   previousPositions.set(target.id,{point,level:target.level});
  }
 }
 scan();
});
export function claimBraizerController(token){
 if(!isGM()||!braizerMatches(token)||token.parent!==canvas.scene)return Promise.resolve(false);
 return withEntityOperation(token,async()=>{if(braizerState(token).controllerId!==game.user.id)await write(token,{controllerId:game.user.id});return true;}).then(result=>{scan();return result;});
}
export function braizerDiagnostic(token){
 if(!braizerMatches(token))return "No Braizer selected.";
 const state=braizerState(token),settings=braizerSettings(state),origin=documentCenter(token),grid=token.parent.grid;
 const candidates=token.parent.tokens.contents.filter(t=>t!==token&&!t.hidden&&!isHorror(t)&&!isTargetExcluded(token,t)&&t.level===token.level&&documentCenter(t));
 const ordered=candidates.map(t=>({t,d:Math.hypot(documentCenter(t).x-origin.x,documentCenter(t).y-origin.y)*grid.distance/grid.size})).sort((a,b)=>a.d-b.d);
 const nearest=ordered[0],controller=users().find(u=>u?.id===electedGM(token));
 const blocked=nearest&&nearest.d<=settings.reach&&!pathClear(token,origin,documentCenter(nearest.t));
 return `Automation: ${controller?.name??electedGM(token)??"none"} | Phase: ${state.phase??"idle"} | Armed: ${settings.armed} | Trigger: ${settings.reach} | Nearest: ${nearest?nearest.d.toFixed(2):"none"}${blocked?" | Wall blocks path":""}${scanErrors.has(token.id)?" | Error: "+scanErrors.get(token.id):""}`;
}

Hooks.on("moveToken",(target,movement)=>{
 if(!canvas.ready||!isGM()||target.parent!==canvas.scene)return;
 if(!target.hidden&&!isHorror(target)&&!isBraizerStopping(target)&&!isBraizerStunned(target)){
  for(const source of canvas.scene.tokens.contents){
   const state=braizerState(source);if(!state||!activeGM(source)||isTargetExcluded(source,target)||!braizerSettings(state).armed||(state.phase??"idle")!=="idle"||source.level!==target.level||!source.object)continue;
   const origin=tokenCenter(source),radius=radiusInPixels(source,braizerSettings(state).reach);
   const points=[movement?.origin,...(movement?.passed?.waypoints??[])].filter(Boolean).map(w=>({point:target.getCenterPoint(w),sameLevel:(w.level??target.level)===source.level,teleport:CONFIG.Token.movement.actions?.[w.action]?.teleport===true}));
   const point=movementContact(origin,radius,points);
   if(point&&pathClear(source,origin,point)&&!contactQueue.has(source))contactQueue.set(source,{id:target.id,point});
  }
 }
 scan();
});
