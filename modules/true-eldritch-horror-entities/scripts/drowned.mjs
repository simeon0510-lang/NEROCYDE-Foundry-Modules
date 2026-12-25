import { buildCreatureReleaseButton } from "./release-button.mjs";
import { DROWNED_ID as ID,DROWNED_TITLE as TITLE,DROWNED_AUDIO,DROWNED_GAZE_AUDIO,drownedGazeCue,drownedGazeTargets,drownedState,drownedMatches,drownedSettings,drownedCenter,nearestDrownedTarget,drownedEmergence,drownedRaise,drownedController,nextDrownedState,drownedCue,drownedBubbleTargets,drownedGlowTarget,drownedEligible,drownedStunActive,drownedReleaseSlot,drownedHeading,drownedGaze,smoothDrowned } from "./drowned-logic.mjs";
import { movementContact } from "./contact-zones.mjs";
import { radiusInPixels,insideCircle,registerRangeProvider } from "./creature-ranges.mjs";
import { withEntityOperation } from "./entity-settings.mjs";
import { targetFilterChanged,isTargetExcluded } from "./target-filter.mjs";
import { gameListeners,createFlightAudioManager } from "./braizer-flight-audio.mjs";
import { volumePercent } from "./braizer-logic.mjs";

const ROOT=`modules/${ID}`,ART=`${ROOT}/assets/drowned-hand.png`,OPEN_ART=`${ROOT}/assets/drowned-open-hand.png`;
const WRIST=[.84664,.71382],EYE=[.38714,.19980],OPEN_WRIST=[.48901,.75285];
const instances=new Map(),pending=new Set(),pendingStuns=new Map(),stunStops=new Set(),contactQueue=new Map(),previousPositions=new Map();
let sceneRef,texture,openTexture,textureRequest,openTextureRequest,gradient,scanner,audioManager,gazeManager,preview,previewKind,lastAudio=0;
let availability={sound:false,gaze:false};
const now=()=>game.time?.serverTime??Date.now();
const gm=()=>Boolean(globalThis.game?.user?.isGM);
const sceneTokens=scene=>scene?.tokens?.contents??[];
const prefix=`flags.${ID}.drowned`;
const activeGM=token=>gm()&&drownedController(drownedState(token),game.users?.contents??[],game.users?.activeGM)===game.user.id;
const loc=key=>game.i18n.localize(`Eldritch.Drowned.${key}`);
export {drownedMatches};
export const DROWNED={id:"the-drowned",name:TITLE,description:"Eldritch.Drowned.Description",template:`${ROOT}/templates/drowned.hbs`,matches:drownedMatches};
registerRangeProvider(DROWNED.id,token=>{
  if(!drownedMatches(token))return null;
  const {presence,aggro,soundRadius}=drownedSettings(drownedState(token));
  return {zones:[{reach:soundRadius,color:0x55cdd5,kind:"sound"},{reach:presence,color:0xffa43a,kind:"presence"},{reach:aggro,color:0xe65a65,kind:"aggro"}]};
});
function write(token,patch){return token.update(Object.fromEntries(Object.entries(patch).map(([key,value])=>[`${prefix}.${key}`,value])));}
export async function spawnDrowned(point){
  if(!gm()||!canvas.ready)return null;
  const scene=canvas.scene,size=scene.grid.size*.7,settings=drownedSettings();
  const [token]=await scene.createEmbeddedDocuments("Token",[{
    name:TITLE,actorId:null,x:Math.round(point.x-size/2),y:Math.round(point.y-size/2),width:.7,height:.7,
    level:canvas.level.id,alpha:0,texture:{src:ART},displayName:CONST.TOKEN_DISPLAY_MODES.NONE,
    displayBars:CONST.TOKEN_DISPLAY_MODES.NONE,sight:{enabled:false},
    flags:{[ID]:{drowned:{...settings,phase:"bubbling",startedAt:now(),emergeFrom:0,poseFrom:0,poseAt:now(),targetId:null,heading:null,aggroStuns:[],controllerId:game.user.id}}}
  }]);
  return token;
}
export function isDrownedStopping(target){return stunStops.has(target);}
export function isDrownedStunned(target){
  if(!target)return false;
  const at=now(),queued=pendingStuns.get(target);
  if(queued&&[...queued].some(([source])=>source.parent?.tokens?.has(source.id)&&!source.hidden&&drownedSettings(drownedState(source)).armed&&drownedSettings(drownedState(source)).stunEnabled&&drownedEligible(source,target)))return true;
  return sceneTokens(target.parent).some(source=>drownedStunActive(source,target,at));
}
function addPending(source,target){const map=pendingStuns.get(target)??new Map();map.set(source,true);pendingStuns.set(target,map);}
function removePending(source,target){const map=pendingStuns.get(target);map?.delete(source);if(!map?.size)pendingStuns.delete(target);}
function contactFor(source,target,points){
  const state=drownedState(source),settings=drownedSettings(state);
  if(!state||source.hidden||!settings.armed||!settings.stunEnabled||!drownedEligible(source,target)||!activeGM(source)||pendingStuns.get(target)?.has(source)||(Array.isArray(state.aggroStuns)&&state.aggroStuns.some(v=>v.id===target.id&&(v.held||v.inside!==false))))return;
  const origin=drownedCenter(source),radius=radiusInPixels(source,settings.aggro);
  // Do not mistake a route leaving the circle for a fresh entry. A long
  // trajectory can still re-enter after its initial inside segment.
  if(points.length>1&&points[0].sameLevel&&insideCircle(origin,points[0].point,radius)){
    const outside=points.findIndex(p=>!p.sameLevel||!insideCircle(origin,p.point,radius));if(outside<0)return;points=points.slice(outside);if(points.length<2)return;
  }
  const contact=movementContact(origin,radius,points);if(!contact)return;
  const map=contactQueue.get(source)??new Map();if(!map.has(target.id)){map.set(target.id,{target,contact});contactQueue.set(source,map);addPending(source,target);}
}
async function stopContact(target,contact){
  const center=drownedCenter(target);if(!center||!contact)return;
  const pos={x:Math.round(target.x+contact.x-center.x),y:Math.round(target.y+contact.y-center.y),elevation:target.elevation,level:target.level,action:"displace"};
  stunStops.add(target);
  try{if(target.movement?.user?.isSelf&&target.movement?.state!=="completed")try{target.stopMovement?.();}catch{}
    if(target.move&&(pos.x!==target.x||pos.y!==target.y||target.movement?.state==="pending"))await target.move(pos,{animate:false,pan:false,showRuler:false});
  }catch(error){console.warn(TITLE+" stop contacted token",error);}finally{stunStops.delete(target);}
}
export async function advanceDrowned(token,candidates=sceneTokens(token?.parent),at=now()){
  if(!gm()||!drownedMatches(token)||token.parent!==canvas.scene||token.hidden)return false;
  const state=drownedState(token),settings=drownedSettings(state),contacts=contactQueue.get(token)??new Map();contactQueue.delete(token);
  const effective=candidates.map(target=>{const queued=contacts.get(target.id);if(!queued||!drownedEligible(token,target)||!settings.armed||!settings.stunEnabled)return target;
    const proxy=Object.create(target);Object.defineProperty(proxy,"getCenterPoint",{value:()=>queued.contact});return proxy;});
  const patch=nextDrownedState(token,effective,at),prior=new Set((state.aggroStuns??[]).filter(v=>v.held??Number(v.until)>at).map(v=>v.id));
  const fresh=(patch?.aggroStuns??[]).filter(v=>v.held&&!prior.has(v.id)).map(visit=>({visit,target:candidates.find(t=>t.id===visit.id)})).filter(x=>x.target);
  for(const {target}of fresh)addPending(token,target);
  try{if(patch)await write(token,patch);
    for(const {target}of fresh){if(drownedEligible(token,target)&&!isTargetExcluded(token,target))await stopContact(target,contacts.get(target.id)?.contact??drownedCenter(target));}
    return Boolean(patch);
  }finally{for(const {target}of fresh)removePending(token,target);for(const {target}of contacts.values())removePending(token,target);}
}
function scan(){
  if(!gm()||!globalThis.canvas?.ready)return;
  const tokens=sceneTokens(canvas.scene);
  for(const token of tokens){
    if(!drownedMatches(token)||!activeGM(token)||!token.object||token.hidden||token.level!==canvas.level?.id||pending.has(token))continue;
    pending.add(token);
    void withEntityOperation(token,()=>advanceDrowned(token)).catch(error=>console.warn(TITLE+" behavior",error)).finally(()=>pending.delete(token));
  }
}
export function applyDrownedSettings(token,values){
  return withEntityOperation(token,async()=>{
    const state=drownedState(token);
    if(!gm()||!state||token.parent!==canvas.scene)return false;
    const patch=drownedSettings({...state,...Object.fromEntries(Object.entries(values).filter(([,v])=>v!==undefined))});
    if(Object.entries(patch).some(([k,v])=>state[k]!==v)||state.controllerId!==game.user.id)await write(token,{...patch,controllerId:game.user.id});
    return true;
  }).then(ok=>{if(ok)scan();return ok;});
}
export function claimDrownedController(token){
  if(!gm()||!drownedMatches(token)||token.parent!==canvas.scene)return Promise.resolve(false);
  return withEntityOperation(token,async()=>{
    if(drownedState(token).controllerId!==game.user.id)await write(token,{controllerId:game.user.id});
    return true;
  }).then(ok=>{scan();return ok;});
}
const fields={drownedPresence:"presence",drownedAggro:"aggro",drownedSoundRadius:"soundRadius",drownedArmed:"armed",drownedScreenEffects:"screenEffects",drownedVisible:"visibleWhileWaiting",
  drownedSize:"size",drownedRise:"riseSeconds",drownedSink:"sinkSeconds",drownedRaise:"raiseSeconds",
  drownedGlowEnabled:"glowEnabled",drownedGlowStrength:"glowStrength",drownedStunEnabled:"stunEnabled",drownedBubbleEnabled:"bubbleEnabled",drownedBubble:"bubbleAudio",drownedVolume:"bubbleVolume",drownedGazeEnabled:"gazeEnabled",drownedGaze:"gazeAudio",drownedGazeVolume:"gazeVolume"};
export const DROWNED_FIELDS=Object.keys(fields);
export function readDrownedForm(element){
  return Object.fromEntries(Object.entries(fields).map(([name,key])=>{
    const field=element?.querySelector(`[name="${name}"]`);
    return [key,field?.type==="checkbox"?field.checked:field?.type==="text"?field.value:field?.valueAsNumber];
  }));
}
export function writeDrownedForm(element,settings){
  for(const [name,key]of Object.entries(fields)){
    const field=element?.querySelector(`[name="${name}"]`);
    if(!field)continue;
    if(field.type==="checkbox")field.checked=settings[key];else field.value=settings[key];
    if(name==="drownedAggro")field.max=settings.presence;
    if(name==="drownedSoundRadius")field.min=settings.presence+.5;
  }
  const out=element?.querySelector("[data-drowned-volume]");if(out)out.textContent=`${settings.bubbleVolume}%`;const gaze=element?.querySelector("[data-drowned-gaze-volume]");if(gaze)gaze.textContent=`${settings.gazeVolume}%`;
}
export function drownedContext(token){const state=drownedState(token);const settings=drownedSettings(state);return {...settings,soundMinimum:settings.presence+.5,phaseLabel:`Eldritch.Drowned.Phase.${state?.phase??"bubbling"}`};}
export function stopDrownedPreview(){const old=preview;preview=undefined;previewKind=undefined;if(old){old.pause();old.removeAttribute("src");old.load();}}
export function syncDrownedPreviewVolume(element){
  const values=drownedSettings(readDrownedForm(element)),out=element?.querySelector("[data-drowned-volume]"),gaze=element?.querySelector("[data-drowned-gaze-volume]");
  if(out)out.textContent=`${values.bubbleVolume}%`;if(gaze)gaze.textContent=`${values.gazeVolume}%`;if(preview)preview.volume=(previewKind==="gaze"?values.gazeVolume:values.bubbleVolume)/100;
}
export function previewDrownedCue(element,kind="bubble"){
  if(!gm())return false;stopDrownedPreview();
  const values={...readDrownedForm(element),bubbleEnabled:true,gazeEnabled:true},src=kind==="gaze"?drownedGazeCue(values,availability.gaze):drownedCue(values,availability.sound);
  const fail=()=>{const status=element?.querySelector("[data-settings-status]");if(status)status.textContent=loc("SoundUnavailable");};
  if(!src){fail();return false;}
  const sound=new Audio(src);preview=sound;previewKind=kind;const settings=drownedSettings(values);sound.volume=(kind==="gaze"?settings.gazeVolume:settings.bubbleVolume)/100;
  sound.addEventListener("ended",()=>{if(preview===sound)stopDrownedPreview();},{once:true});
  sound.addEventListener("error",()=>{if(preview===sound){stopDrownedPreview();fail();}},{once:true});
  void sound.play().catch(()=>{if(preview===sound){stopDrownedPreview();fail();}});
  return true;
}

// Procedural transparent gradient; no external textures, hard ray or
// actual illumination/vision rules. Rendered beneath native fog-of-war.
function softTexture(){
  if(gradient)return gradient;
  const surface=document.createElement("canvas");surface.width=surface.height=128;
  const ctx=surface.getContext("2d"),g=ctx.createRadialGradient(64,64,0,64,64,64);
  g.addColorStop(0,"rgba(255,255,255,1)");g.addColorStop(.2,"rgba(255,255,255,.73)");
  g.addColorStop(.48,"rgba(255,255,255,.28)");g.addColorStop(.75,"rgba(255,255,255,.05)");g.addColorStop(1,"rgba(255,255,255,0)");
  ctx.fillStyle=g;ctx.fillRect(0,0,128,128);gradient=PIXI.Texture.from(surface);return gradient;
}
function luminous(parent,tint){
  const sprite=parent.addChild(new PIXI.Sprite(softTexture()));sprite.anchor.set(.5);sprite.tint=tint;sprite.blendMode=PIXI.BLEND_MODES.SCREEN;return sprite;
}
function seedOf(id){let seed=0;for(const c of String(id))seed=(seed*31+c.charCodeAt(0))>>>0;return seed/4294967296;}
export function buildDrownedVisual(token){
  const container=new PIXI.Container();container.name=`${TITLE} | ${token.id}`;container.eventMode="none";
  container.sortLayer=canvas.primary.constructor.SORT_LAYERS.TOKENS+1;
  const bubbles=container.addChild(new PIXI.Container());
  const puddle=bubbles.addChild(new PIXI.Sprite(softTexture()));puddle.anchor.set(.5);puddle.tint=0x344b4d;
  const rings=bubbles.addChild(new PIXI.Graphics()),drops=bubbles.addChild(new PIXI.Graphics());
  const handGroup=container.addChild(new PIXI.Container());
  const open=handGroup.addChild(new PIXI.Sprite(openTexture??PIXI.Texture.EMPTY));open.anchor.set(...OPEN_WRIST);
  const hand=handGroup.addChild(new PIXI.Sprite(texture??PIXI.Texture.EMPTY));hand.anchor.set(...WRIST);
  const glowGroup=handGroup.addChild(new PIXI.Container());
  const beam=luminous(glowGroup,0xd9f1e8),halo=luminous(glowGroup,0xe9fff2),eye=luminous(glowGroup,0xfffbe5);
  const marker=container.addChild(new PIXI.Graphics());
  const badgeLayer=container.addChild(new PIXI.Container()),stunBadges=new Map(),releaseButtons=new Map();
  canvas.primary.addChild(container);canvas.primary.sortDirty=true;
  return {container,bubbles,puddle,rings,drops,handGroup,open,hand,glowGroup,beam,halo,eye,marker,badgeLayer,stunBadges,releaseButtons,gaze:0,seed:seedOf(token.id),disposed:false};
}
function destroyVisual(visual){visual.disposed=true;for(const button of visual.releaseButtons.values())if(!button.destroyed)button.destroy({children:true});visual.releaseButtons.clear();if(!visual.container.destroyed)visual.container.destroy({children:true});}
export function drownedReleaseButtons(){const buttons=[];if(!gm())return buttons;for(const [id,visual]of instances){const source=canvas.scene?.tokens.get(id);if(!source)continue;for(const [targetId,button]of visual.releaseButtons){const target=source.parent.tokens.get(targetId),visit=drownedState(source)?.aggroStuns?.find(v=>v.id===targetId);if(target&&visit&&drownedStunActive(source,target,now()))buttons.push({source,target,button,enteredAt:visit.enteredAt});}}return buttons;}
export function releaseDrownedStun(source,targetId,expected){return withEntityOperation(source,async()=>{
  if(!gm()||!drownedMatches(source)||source.parent!==canvas.scene)return false;
  const state=drownedState(source),visit=state.aggroStuns?.find(v=>v.id===targetId);if(!visit||!(visit.held??Number(visit.until)>now())||(expected!==undefined&&visit.enteredAt!==expected))return false;
  const target=source.parent.tokens.get(targetId),inside=target&&drownedEligible(source,target)&&insideCircle(drownedCenter(source),drownedCenter(target),radiusInPixels(source,drownedSettings(state).aggro));
  const visits=state.aggroStuns.filter(v=>v.id!==targetId);if(inside)visits.push({id:targetId,held:false,inside:true,enteredAt:Number(visit.enteredAt??now())});
  await write(source,{aggroStuns:visits.sort((a,b)=>a.id.localeCompare(b.id))});if(target)removePending(source,target);return true;
});}
function drawBubbles(visual,grid,at,alpha){
  const {bubbles,puddle,rings,drops,seed}=visual;
  bubbles.visible=alpha>0.001;bubbles.alpha=alpha;
  if(!bubbles.visible)return;
  const seconds=at/1000+seed*3;
  puddle.width=grid*.59;puddle.height=grid*.39;puddle.alpha=.33;
  rings.clear();drops.clear();
  for(let i=0;i<4;i++){
    const p=(seconds*.55+i/4)%1,r=grid*(.045+.26*p),a=(1-p)*.35;
    rings.lineStyle(Math.max(.65,grid*.009),0xa8c3bb,a).drawEllipse(0,0,r,r*.62);
    rings.lineStyle(Math.max(.5,grid*.004),0x526e6b,a*.75).drawEllipse(grid*.025,-grid*.01,r*.86,r*.50);
  }
  for(let i=0;i<6;i++){
    const p=(seconds*(.55+.04*i)+i*.271)%1,x=Math.sin(i*2.4+seed*6)*grid*.15,y=Math.cos(i*1.76)*grid*.095-grid*.048*p;
    const radius=grid*(.012+.032*Math.sin(Math.PI*p)),a=.08+.40*Math.sin(Math.PI*p);
    drops.lineStyle(Math.max(.55,grid*.007),0xc6ddd2,a).beginFill(0x759f9d,a*.27).drawCircle(x,y,radius).endFill();
    drops.beginFill(0xeaf8e7,a*.6).drawCircle(x-radius*.31,y-radius*.36,radius*.22).endFill();
  }
}
export function drawDrownedVisual(token,visual,at=now()){
  const state=drownedState(token);if(!state)return;
  const settings=drownedSettings(state),phase=state.phase??"bubbling",grid=token.parent.grid.size,center=drownedCenter(token);
  if(!center)return;
  const {container,handGroup,open,hand,glowGroup,beam,halo,eye,marker}=visual;
  container.position.set(center.x,center.y);
  if(container.elevation!==token.elevation){container.elevation=token.elevation;canvas.primary.sortDirty=true;}
  const emerge=drownedEmergence(state,at),raised=drownedRaise(state,at);
  const waiting=settings.visibleWhileWaiting?(phase==="bubbling"?1:phase==="rising"?1-smoothDrowned(emerge*3):0):0;
  const gmMarker=gm()&&phase==="bubbling"&&!settings.visibleWhileWaiting;
  const activeStuns=new Map(sceneTokens(token.parent).filter(target=>drownedStunActive(token,target,at)).map(target=>[target.id,drownedCenter(target)]));
  for(const [id,badge]of visual.stunBadges){if(!activeStuns.has(id)){badge.destroy();visual.stunBadges.delete(id);}}
  for(const [id,pos]of activeStuns){if(!pos)continue;let badge=visual.stunBadges.get(id);if(!badge){badge=visual.badgeLayer.addChild(PIXI.Sprite.from("icons/svg/daze.svg"));badge.anchor.set(.5);badge.eventMode="none";visual.stunBadges.set(id,badge);}badge.width=badge.height=grid*.31;badge.position.set(pos.x-center.x,pos.y-center.y-grid*.52);}
  for(const [id,button]of visual.releaseButtons){if(!activeStuns.has(id)||!gm()){button.destroy({children:true});visual.releaseButtons.delete(id);}}
  if(gm()&&canvas.interface)for(const [id,pos]of activeStuns){const target=token.parent.tokens.get(id);if(!target?.object)continue;let button=visual.releaseButtons.get(id);if(!button){button=buildCreatureReleaseButton(token,TITLE,loc("ReleaseIllusion"),{icon:"eye",tooltip:"Release Illusion"});visual.releaseButtons.set(id,button);}const bounds=target.object.bounds,scale=1/(canvas.stage?.scale?.x||1);button.visible=Boolean(bounds);if(bounds){button.position.set(bounds.x+bounds.width/2,bounds.bottom+(18+31*drownedReleaseSlot(token,target,sceneTokens(token.parent),at))*scale);button.scale.set(scale);}}
  container.visible=waiting>.001||emerge>.001||gmMarker||phase==="rising"||phase==="sinking"||activeStuns.size>0;
  marker.visible=gmMarker;if(gmMarker&&visual.markerGrid!==grid){
    visual.markerGrid=grid;marker.clear().lineStyle(Math.max(1.5,grid*.013),0x9eb3a7,.9).drawCircle(0,0,grid*.11).moveTo(-grid*.06,0).lineTo(grid*.06,0).moveTo(0,-grid*.06).lineTo(0,grid*.06);
  }
  drawBubbles(visual,grid,at,waiting);
  handGroup.visible=false;open.visible=false;hand.visible=false;glowGroup.visible=false;
  if(phase==="bubbling")return;
  const close=phase==="raised"&&settings.armed?nearestDrownedTarget(token,sceneTokens(token.parent),settings.aggro):null;
  const lit=drownedGlowTarget(token,sceneTokens(token.parent));
  // The eye/palm follows the closest eligible target in red, by shortest arc.
  const size=grid*settings.size,fullWidth=size*(.72+.38*raised),fullHeight=fullWidth;
  let desired=close?drownedHeading(token,close,visual.gaze):Number.isFinite(state.heading)?state.heading:visual.gaze;
  // The approved hand's eye is left of its wrist. Compensate for that lateral
  // offset so the eye, rather than the wrist, aims at the player. Keep the
  // raised eyeball round instead of stretching it anisotropically.
  const closerCenter=close&&drownedCenter(close);
  if(closerCenter){const distance=Math.hypot(closerCenter.x-center.x,closerCenter.y-center.y+grid*.025*raised);
    if(distance>1)desired+=Math.asin(Math.max(-.8,Math.min(.8,-(EYE[0]-WRIST[0])*fullWidth/distance)));}
  if(!visual.hasGaze){visual.gaze=desired;visual.hasGaze=true;}
  else visual.gaze=drownedGaze(visual.gaze,desired);
  handGroup.rotation=visual.gaze;handGroup.position.set(0,-grid*.025*raised);
  if(emerge<=.001)return;
  // The two approved stills share a ground pivot. During a red-zone transition
  // the empty reaching hand briefly sinks, then the eyeball grip emerges. This
  // deterministic interpolation reverses continuously on a rapid boundary exit.
  const openMix=openTexture?1-smoothDrowned((raised-.05)/.55):0;
  const eyeMix=openTexture?smoothDrowned((raised-.35)/.60):1;
  const appear=smoothDrowned(emerge),openScale=size*.82*(.46+.54*appear)*(.58+.42*openMix);
  if(openTexture&&openMix>.005){
    if(open.texture!==openTexture)open.texture=openTexture;
    open.width=open.height=openScale;open.alpha=appear*openMix;open.visible=open.alpha>.005;
  }
  if(texture&&eyeMix>.005){
    if(hand.texture!==texture)hand.texture=texture;
    hand.anchor.set(...WRIST);
    hand.width=hand.height=fullWidth*(.46+.54*appear)*(.62+.38*eyeMix);
    hand.alpha=appear*eyeMix;hand.visible=hand.alpha>.005;
  }
  handGroup.visible=open.visible||hand.visible;
  // Ground-relative pivot and eye position remain coherent through scaling.
  const eyeX=(EYE[0]-WRIST[0])*hand.width,eyeY=(EYE[1]-WRIST[1])*hand.height;
  if(lit&&phase==="raised"&&hand.visible){
    const intensity=settings.glowStrength/100*smoothDrowned(raised)*eyeMix;
    glowGroup.position.set(eyeX,eyeY);glowGroup.visible=intensity>.005;
    // Aim the diffuse light from the actual off-centre iris toward the token,
    // not from the wrist pivot. The hand itself still rotates smoothly.
    const targetCenter=drownedCenter(lit),angle=handGroup.rotation;
    const worldEyeX=center.x+handGroup.x+Math.cos(angle)*eyeX-Math.sin(angle)*eyeY;
    const worldEyeY=center.y+handGroup.y+Math.sin(angle)*eyeX+Math.cos(angle)*eyeY;
    glowGroup.rotation=targetCenter?Math.atan2(targetCenter.y-worldEyeY,targetCenter.x-worldEyeX)+Math.PI/2-angle:0;
    beam.width=grid*(.57+.12*raised);beam.height=grid*(1.1+.35*raised);
    beam.position.set(0,-grid*.44);beam.alpha=.38*intensity;
    halo.width=grid*.38;halo.height=grid*.62;halo.position.set(0,-grid*.16);halo.alpha=.32*intensity;
    eye.width=eye.height=grid*.25;eye.position.set(0,0);eye.alpha=.45*intensity;
  }
}
function updateAudio(){
  if(game.audio?.locked||!game.audio?.create){audioManager?.clear();gazeManager?.clear();return;}
  audioManager??=createFlightAudioManager(src=>game.audio.create({src,context:game.audio.environment,singleton:false}));
  const tokens=[...instances.keys()].map(id=>canvas.scene?.tokens.get(id)).filter(Boolean);
  const listeners=gameListeners(canvas,game.user);audioManager.sync(drownedBubbleTargets(tokens,listeners,availability.sound));
  gazeManager??=createFlightAudioManager(src=>game.audio.create({src,context:game.audio.environment,singleton:false}));gazeManager.sync(drownedGazeTargets(tokens,listeners,availability.gaze,now()));
}
function tick(){
  for(const [id,visual]of instances){
    const token=canvas.scene?.tokens.get(id);
    if(token)try{drawDrownedVisual(token,visual);}catch(error){if(!visual.failed){visual.failed=true;console.warn(TITLE+" draw",error);}}
  }
  const time=performance.now();if(time-lastAudio>100){lastAudio=time;updateAudio();}
}
function clear(){
  if(scanner){clearInterval(scanner);scanner=undefined;}
  for(const visual of instances.values())destroyVisual(visual);
  instances.clear();pending.clear();pendingStuns.clear();contactQueue.clear();stunStops.clear();previousPositions.clear();canvas.app?.ticker.remove(tick);audioManager?.clear();audioManager=undefined;gazeManager?.clear();gazeManager=undefined;sceneRef=undefined;
}
function sync(token){
  if(!globalThis.canvas?.ready||token.parent!==canvas.scene)return;
  if(sceneRef!==canvas.scene){clear();sceneRef=canvas.scene;}
  const wanted=canvas.scene.tokens.has(token.id)&&drownedMatches(token)&&token.level===canvas.level?.id&&(!token.hidden||gm()),existing=instances.get(token.id);
  if(wanted&&!existing&&canvas.app?.ticker&&canvas.primary){
    if(!instances.size)canvas.app.ticker.add(tick);
    instances.set(token.id,buildDrownedVisual(token));
  }else if(existing&&!wanted){
    destroyVisual(existing);instances.delete(token.id);
    if(!instances.size){canvas.app?.ticker.remove(tick);audioManager?.clear();gazeManager?.clear();}
  }
}
Hooks.on("canvasReady",async()=>{
  const scene=canvas.scene;if(sceneRef!==scene){clear();sceneRef=scene;}
  const available=async path=>fetch(path,{method:"HEAD"}).then(r=>r.ok).catch(()=>false);
  const check=Promise.all([available(DROWNED_AUDIO),available(DROWNED_GAZE_AUDIO)]);
  textureRequest??=PIXI.Assets.load(new URL(ART,document.baseURI).href).catch(error=>{console.warn(TITLE+" static art",error);return null;});
  openTextureRequest??=PIXI.Assets.load(new URL(OPEN_ART,document.baseURI).href).catch(error=>{console.warn(TITLE+" open hand art",error);return null;});
  [texture,openTexture]=await Promise.all([textureRequest,openTextureRequest]);if(scene!==canvas.scene||!canvas.ready)return;
  sceneTokens(scene).forEach(token=>{const point=drownedCenter(token);if(point)previousPositions.set(token.id,{point,level:token.level});sync(token);});clearInterval(scanner);scanner=setInterval(scan,100);scan();
  const [sound,gaze]=await check;if(scene===canvas.scene&&canvas.ready)availability={sound,gaze};
});
Hooks.on("canvasTearDown",()=>{stopDrownedPreview();clear();});
for(const hook of ["createToken","deleteToken"])Hooks.on(hook,token=>{sync(token);scan();});
Hooks.on("updateToken",(target,changes={})=>{
  sync(target);if(!globalThis.canvas?.ready||target.parent!==canvas.scene)return;
  if(gm()&&!stunStops.has(target)&&("x"in changes||"y"in changes||"level"in changes)){
    const point=drownedCenter(target),previous=previousPositions.get(target.id);
    if(point){for(const source of sceneTokens(target.parent))if(drownedMatches(source))contactFor(source,target,[...(previous?[{point:previous.point,sameLevel:previous.level===source.level}]:[]),{point,sameLevel:target.level===source.level}]);previousPositions.set(target.id,{point,level:target.level});}
  }scan();
});
Hooks.on("moveToken",(target,movement)=>{
  if(!globalThis.canvas?.ready||!gm()||target.parent!==canvas.scene||stunStops.has(target))return;
  const waypoints=[movement?.origin,...(movement?.passed?.waypoints??[])].filter(Boolean);
  for(const source of sceneTokens(target.parent))if(drownedMatches(source))contactFor(source,target,waypoints.map(w=>({point:target.getCenterPoint(w),sameLevel:(w.level??target.level)===source.level,teleport:globalThis.CONFIG?.Token?.movement?.actions?.[w.action]?.teleport===true})));
  scan();
});
Hooks.on("updateScene",(scene,changes)=>{if(scene!==canvas.scene||!targetFilterChanged(changes))return;scan();if(instances.size)updateAudio();});
