import {BURROWER_ID as ID,BURROWER_TITLE as TITLE,BURROWER_ART,BURROWER_AUDIO,burrowerMoveCue,burrowerMoveTargets,burrowerState,burrowerMatches,burrowerSettings,burrowerCenter,burrowerAnchor,burrowerPosition,burrowerController,burrowerEligible,burrowerHeld,reconcileBurrower,planBurrowerMove,acceptedBurrowerSegments} from "./burrower-logic.mjs";
import {registerRangeProvider,radiusInPixels,insideCircle,clampVector} from "./creature-ranges.mjs";
import {withEntityOperation} from "./entity-settings.mjs";
import {targetFilterChanged} from "./target-filter.mjs";
import {buildCreatureReleaseButton} from "./release-button.mjs";
import {gameListeners,createFlightAudioManager} from "./braizer-flight-audio.mjs";
import {drownedStunActive} from "./drowned-logic.mjs";
const ROOT=`modules/${ID}`,MARK=`${ROOT}/assets/burrower-marker.svg`;
const instances=new Map(),eventKeys=new Map(),pendingHolds=new Map(),stopping=new Set(),textures=new Map();let sceneRef,defaultArtAvailable=false,soundAvailable=false,audioManager,preview,lastAudio=0;
const gm=()=>Boolean(globalThis.game?.user?.isGM),now=()=>game.time?.serverTime??Date.now(),sceneTokens=scene=>scene?.tokens?.contents??[],prefix=`flags.${ID}.burrower`;
const activeGM=source=>gm()&&burrowerController(burrowerState(source),game.users?.contents??[],game.users?.activeGM)===game.user.id;
const loc=key=>game.i18n.localize(`Eldritch.Burrower.${key}`);
const write=(source,patch)=>source.update(Object.fromEntries(Object.entries(patch).map(([k,v])=>[`${prefix}.${k}`,v])));
export {burrowerMatches};
export const BURROWER={id:"the-burrower",name:TITLE,description:"Eldritch.Burrower.Description",template:`${ROOT}/templates/burrower.hbs`,matches:burrowerMatches};
registerRangeProvider(BURROWER.id,source=>burrowerMatches(source)?{zones:[{reach:burrowerSettings(burrowerState(source)).reach,color:0xdfa33d,kind:"burrower",center:burrowerAnchor(source)}]}:null);
export async function spawnBurrower(point){
  if(!gm()||!canvas.ready)return null;const scene=canvas.scene,size=scene.grid.size*.65,settings=burrowerSettings();
  const [token]=await scene.createEmbeddedDocuments("Token",[{name:TITLE,actorId:null,x:Math.round(point.x-size/2),y:Math.round(point.y-size/2),width:.65,height:.65,level:canvas.level.id,alpha:0,texture:{src:MARK},displayName:CONST.TOKEN_DISPLAY_MODES.NONE,displayBars:CONST.TOKEN_DISPLAY_MODES.NONE,sight:{enabled:false},flags:{[ID]:{burrower:{...settings,anchor:{x:point.x,y:point.y},position:{x:point.x,y:point.y},targetId:null,heldId:null,heldAt:null,spentId:null,motionUntil:0,motionTargetId:null,controllerId:game.user.id}}}}]);return token;
}
export function isBurrowerStopping(target){return stopping.has(target);}
export function isBurrowerStunned(target){if(!target)return false;const sources=pendingHolds.get(target);if(sources&&[...sources].some(s=>s.parent?.tokens?.has(s.id)&&!s.hidden&&burrowerSettings(burrowerState(s)).armed&&burrowerEligible(s,target)))return true;return sceneTokens(target.parent).some(s=>burrowerHeld(s,target));}
function addPending(source,target){const sources=pendingHolds.get(target)??new Set();sources.add(source);pendingHolds.set(target,sources);}
function removePending(source,target){const sources=pendingHolds.get(target);sources?.delete(source);if(!sources?.size)pendingHolds.delete(target);}
function clearPath(source,a,b){if(Math.hypot(a.x-b.x,a.y-b.y)<1e-6)return true;try{return !source.object?.checkCollision?.(b,{origin:a,type:"move",mode:"any"});}catch{return false;}}
async function stopContact(target,contact){
 const center=burrowerCenter(target);if(!center||!contact)return;const pos={x:Math.round(target.x+contact.x-center.x),y:Math.round(target.y+contact.y-center.y),elevation:target.elevation,level:target.level,action:"displace"};stopping.add(target);
 try{if(target.movement?.user?.isSelf&&target.movement?.state!=="completed")try{target.stopMovement?.();}catch{}if(target.move&&(pos.x!==target.x||pos.y!==target.y||target.movement?.state==="pending"))await target.move(pos,{animate:false,pan:false,showRuler:false});}catch(error){console.warn(TITLE+" contact stop",error);}finally{stopping.delete(target);}
}
export async function advanceBurrower(source,target,segments,at=now()){
 if(!gm()||!burrowerMatches(source)||source.parent!==canvas.scene||source.hidden)return false;
 const result=planBurrowerMove(source,target,segments,sceneTokens(source.parent),at,(a,b)=>clearPath(source,a,b));if(!result.patch)return false;
 if(result.contact)addPending(source,target);
 try{await write(source,result.patch);if(result.contact&&burrowerHeld(source,target))await stopContact(target,result.contact);return true;}finally{if(result.contact)removePending(source,target);}
}
function eventSeen(target,movement,segments){
 // The hook delivers only server-accepted segments per operation. Include the
 // operation ID and points in the dedup key; chained route segments remain distinct.
 const key=movement?.id?`${movement.id}/${segments.map(s=>`${s.a.x},${s.a.y}:${s.b.x},${s.b.y}:${s.level}:${s.accepted}`).join(";")}`:null;
 if(!key)return false;let seen=eventKeys.get(target.id);if(!seen){seen=new Set();eventKeys.set(target.id,seen);}if(seen.has(key))return true;seen.add(key);while(seen.size>96)seen.delete(seen.values().next().value);return false;
}
export function queueBurrowerMovement(target,movement){
 if(!gm()||!globalThis.canvas?.ready||target.parent!==canvas.scene||isBurrowerStopping(target)||burrowerMatches(target))return;
 const segments=acceptedBurrowerSegments(target,movement,globalThis.CONFIG?.Token?.movement?.actions??{});if(!segments.length||eventSeen(target,movement,segments))return;
 for(const source of sceneTokens(target.parent)){if(!burrowerMatches(source)||!activeGM(source)||source.hidden||source.level!==target.level)continue;
  void withEntityOperation(source,()=>advanceBurrower(source,target,segments)).catch(error=>console.warn(TITLE+" pursuit",error));}
}
function reconcileAll(){if(!gm()||!globalThis.canvas?.ready)return;for(const source of sceneTokens(canvas.scene))if(burrowerMatches(source)&&activeGM(source))void withEntityOperation(source,async()=>{const patch=reconcileBurrower(source,sceneTokens(source.parent));if(patch)await write(source,patch);}).catch(error=>console.warn(TITLE+" reconcile",error));}
export function applyBurrowerSettings(source,values){return withEntityOperation(source,async()=>{if(!gm()||!burrowerMatches(source)||source.parent!==canvas.scene)return false;const state=burrowerState(source),settings=burrowerSettings({...state,...Object.fromEntries(Object.entries(values).filter(([,v])=>v!==undefined))}),patch={...settings,controllerId:game.user.id};
 if(!settings.armed)Object.assign(patch,{targetId:null,heldId:null,heldAt:null,spentId:null,motionUntil:0,motionTargetId:null});await write(source,patch);const next=reconcileBurrower(source,sceneTokens(source.parent));if(next)await write(source,next);return true;});}
export function claimBurrowerController(source){return withEntityOperation(source,async()=>{if(!gm()||!burrowerMatches(source)||source.parent!==canvas.scene)return false;if(burrowerState(source).controllerId!==game.user.id)await write(source,{controllerId:game.user.id});return true;});}
export function resetBurrower(source){return withEntityOperation(source,async()=>{if(!gm()||!burrowerMatches(source)||source.parent!==canvas.scene)return false;const anchor=burrowerAnchor(source);await write(source,{anchor,position:anchor,heldId:null,heldAt:null,targetId:null,spentId:null,motionUntil:0,motionTargetId:null,controllerId:game.user.id});return true;});}
export function setBurrowerPosition(source,point){return withEntityOperation(source,async()=>{if(!gm()||!burrowerMatches(source)||source.parent!==canvas.scene||burrowerState(source).heldId)return false;const anchor=burrowerAnchor(source),v=clampVector({x:point.x-anchor.x,y:point.y-anchor.y},radiusInPixels(source,burrowerSettings(burrowerState(source)).reach));await write(source,{position:{x:anchor.x+v.x,y:anchor.y+v.y},targetId:null,motionUntil:0,motionTargetId:null});return true;});}
export function releaseBurrower(source,targetId,expected){return withEntityOperation(source,async()=>{if(!gm()||!burrowerMatches(source)||source.parent!==canvas.scene)return false;const state=burrowerState(source);if(state.heldId!==targetId||(expected!==undefined&&state.heldAt!==expected))return false;const target=source.parent.tokens.get(targetId),inside=target&&burrowerEligible(source,target)&&insideCircle(burrowerAnchor(source),burrowerCenter(target),radiusInPixels(source,burrowerSettings(state).reach));await write(source,{heldId:null,heldAt:null,targetId:null,spentId:inside?targetId:null,motionUntil:0,motionTargetId:null});if(target)removePending(source,target);return true;});}
const fields={burrowerReach:"reach",burrowerArmed:"armed",burrowerScreenEffects:"screenEffects",burrowerGripEnabled:"gripEnabled",burrowerGripScale:"gripScale",burrowerGripArt:"gripArt",burrowerMoveEnabled:"moveEnabled",burrowerMoveAudio:"moveAudio",burrowerMoveVolume:"moveVolume",burrowerSoundRadius:"soundRadius"};export const BURROWER_FIELDS=Object.keys(fields);
export function readBurrowerForm(element){return Object.fromEntries(Object.entries(fields).map(([name,key])=>{const f=element?.querySelector(`[name="${name}"]`);return [key,f?.type==="checkbox"?f.checked:f?.type==="text"?f.value:f?.valueAsNumber];}));}
export function writeBurrowerForm(element,settings){for(const [name,key]of Object.entries(fields)){const f=element?.querySelector(`[name="${name}"]`);if(!f)continue;if(f.type==="checkbox")f.checked=settings[key];else f.value=settings[key];}const out=element?.querySelector("[data-burrower-volume]");if(out)out.textContent=`${settings.moveVolume}%`;}
export function burrowerContext(source){const state=burrowerState(source);return {...burrowerSettings(state),held:Boolean(state?.heldId),phaseLabel:`Eldritch.Burrower.Phase.${state?.heldId?"held":state?.targetId?"following":"waiting"}`};}
export function stopBurrowerPreview(){const old=preview;preview=undefined;if(old){old.pause();old.removeAttribute("src");old.load();}}
export function syncBurrowerPreviewVolume(element){const volume=burrowerSettings(readBurrowerForm(element)).moveVolume,out=element?.querySelector("[data-burrower-volume]");if(out)out.textContent=`${volume}%`;if(preview)preview.volume=volume/100;}
export function previewBurrowerCue(element){if(!gm())return false;stopBurrowerPreview();const values={...readBurrowerForm(element),moveEnabled:true},src=burrowerMoveCue(values,soundAvailable);if(!src)return false;const sound=new Audio(src);preview=sound;sound.volume=burrowerSettings(values).moveVolume/100;sound.addEventListener("ended",()=>{if(preview===sound)stopBurrowerPreview();},{once:true});sound.addEventListener("error",()=>{if(preview===sound)stopBurrowerPreview();},{once:true});void sound.play().catch(()=>{if(preview===sound)stopBurrowerPreview();});return true;}
function requestTexture(path){if(!path)return null;let entry=textures.get(path);if(!entry){entry={texture:null};textures.set(path,entry);void PIXI.Assets.load(new URL(path,document.baseURI).href).then(texture=>entry.texture=texture).catch(()=>{});}return entry.texture;}
export function buildBurrowerVisual(source){const container=new PIXI.Container();container.name=`${TITLE} | ${source.id}`;container.eventMode="none";container.sortLayer=canvas.primary.constructor.SORT_LAYERS.TOKENS+1;
 const anchor=container.addChild(new PIXI.Graphics()),current=container.addChild(new PIXI.Graphics()),grip=container.addChild(new PIXI.Sprite(PIXI.Texture.EMPTY)),badge=container.addChild(PIXI.Sprite.from("icons/svg/daze.svg"));grip.anchor.set(.5);badge.anchor.set(.5);for(const element of [anchor,current,grip,badge])element.visible=false;canvas.primary.addChild(container);canvas.primary.sortDirty=true;return {container,anchor,current,grip,badge,release:null};}
function destroyVisual(v){if(v.release&&!v.release.destroyed)v.release.destroy({children:true});v.container.destroy({children:true});}
function releaseSlot(source,target,at){const candidates=sceneTokens(source.parent),otherDrowned=candidates.filter(t=>drownedStunActive(t,target,at)).length,woods=candidates.some(t=>{const m=t.flags?.[ID]?.woodsFingers?.motion;return ["grip","capture"].includes(m?.mode)&&m.targetId===target.id;});const holders=candidates.filter(t=>burrowerHeld(t,target)).sort((a,b)=>a.id.localeCompare(b.id));return otherDrowned+(woods?1:0)+Math.max(0,holders.findIndex(t=>t.id===source.id));}
export function drawBurrowerVisual(source,v,at=now()){
 const state=burrowerState(source),settings=burrowerSettings(state),anchor=burrowerAnchor(source),pos=burrowerPosition(source),grid=source.parent.grid.size;if(!anchor||!pos)return;
 const target=source.parent.tokens.get(state?.heldId),held=burrowerHeld(source,target),showGM=gm();v.container.visible=showGM||held;
 v.anchor.visible=v.current.visible=showGM;if(showGM){v.anchor.clear().lineStyle(Math.max(1.5,grid*.012),0xdda33d,.9).drawCircle(anchor.x,anchor.y,grid*.09).moveTo(anchor.x-grid*.06,anchor.y).lineTo(anchor.x+grid*.06,anchor.y).moveTo(anchor.x,anchor.y-grid*.06).lineTo(anchor.x,anchor.y+grid*.06);v.current.clear().lineStyle(Math.max(1.5,grid*.012),0xe68c65,.9).beginFill(0xe68c65,.25).drawCircle(pos.x,pos.y,grid*.075).endFill();}
 v.grip.visible=v.badge.visible=false;if(held){const center=burrowerCenter(target),width=(Number(target.width)||1)*grid,height=(Number(target.height)||1)*grid;
   if(settings.gripEnabled){const texture=requestTexture(settings.gripArt||(defaultArtAvailable?BURROWER_ART:""));if(texture){v.grip.texture=texture;v.grip.position.set(center.x,center.y);v.grip.width=width*settings.gripScale;v.grip.height=height*settings.gripScale;v.grip.visible=true;}}
   v.badge.visible=true;v.badge.width=v.badge.height=grid*.31;v.badge.position.set(center.x,center.y-height*.52-grid*.12);
   if(showGM&&canvas.interface&&target.object?.bounds){if(!v.release)v.release=buildCreatureReleaseButton(source,TITLE,loc("ReleaseGrip"),{tooltip:"Release Burrower"});const bounds=target.object.bounds,scale=1/(canvas.stage?.scale?.x||1);v.release.visible=true;v.release.position.set(bounds.x+bounds.width/2,bounds.bottom+(18+31*releaseSlot(source,target,at))*scale);v.release.scale.set(scale);}
 }
 if(v.release&&(!held||!showGM)){v.release.destroy({children:true});v.release=null;}
}
export function burrowerReleaseButtons(){const buttons=[];if(!gm())return buttons;for(const [id,v]of instances){const source=canvas.scene?.tokens.get(id),state=burrowerState(source),target=source?.parent.tokens.get(state?.heldId);if(v.release&&source&&burrowerHeld(source,target))buttons.push({source,target,button:v.release,heldAt:state.heldAt});}return buttons;}
function updateAudio(){if(game.audio?.locked||!game.audio?.create){audioManager?.clear();return;}audioManager??=createFlightAudioManager(src=>game.audio.create({src,context:game.audio.environment,singleton:false}));const tokens=[...instances.keys()].map(id=>canvas.scene?.tokens.get(id)).filter(Boolean);audioManager.sync(burrowerMoveTargets(tokens,gameListeners(canvas,game.user),soundAvailable,now()));}
function tick(){for(const [id,v]of instances){const source=canvas.scene?.tokens.get(id);if(source)try{drawBurrowerVisual(source,v);}catch(error){if(!v.failed){v.failed=true;console.warn(TITLE+" draw",error);}}}const t=performance.now();if(t-lastAudio>80){lastAudio=t;updateAudio();}}
function clear(){for(const v of instances.values())destroyVisual(v);instances.clear();eventKeys.clear();pendingHolds.clear();stopping.clear();canvas.app?.ticker?.remove(tick);audioManager?.clear();audioManager=undefined;sceneRef=undefined;}
function sync(source){if(!globalThis.canvas?.ready||source.parent!==canvas.scene)return;if(sceneRef!==canvas.scene){clear();sceneRef=canvas.scene;}const wanted=canvas.scene.tokens.has(source.id)&&burrowerMatches(source)&&source.level===canvas.level?.id&&(!source.hidden||gm()),existing=instances.get(source.id);if(wanted&&!existing&&canvas.primary&&canvas.app?.ticker){if(!instances.size)canvas.app.ticker.add(tick);instances.set(source.id,buildBurrowerVisual(source));}else if(existing&&!wanted){destroyVisual(existing);instances.delete(source.id);if(!instances.size){canvas.app?.ticker?.remove(tick);audioManager?.clear();}}}
Hooks.on("canvasReady",async()=>{const scene=canvas.scene;if(sceneRef!==scene){clear();sceneRef=scene;}const available=path=>fetch(path,{method:"HEAD"}).then(r=>r.ok).catch(()=>false);[defaultArtAvailable,soundAvailable]=await Promise.all([available(BURROWER_ART),available(BURROWER_AUDIO)]);if(scene!==canvas.scene||!canvas.ready)return;sceneTokens(scene).forEach(sync);reconcileAll();});
Hooks.on("canvasTearDown",()=>{stopBurrowerPreview();clear();});
Hooks.on("moveToken",(target,movement)=>queueBurrowerMovement(target,movement));
Hooks.on("updateToken",(target,changes)=>{sync(target);if(changes&&burrowerMatches(target)&&activeGM(target)&&(Object.hasOwn(changes,"x")||Object.hasOwn(changes,"y"))){
  void withEntityOperation(target,async()=>{const anchor=burrowerAnchor(target),pos=burrowerPosition(target),center=burrowerCenter(target);if(anchor&&pos&&center&&Math.hypot(center.x-anchor.x,center.y-anchor.y)>.75)await write(target,{anchor:center,position:{x:pos.x+center.x-anchor.x,y:pos.y+center.y-anchor.y},motionUntil:0,motionTargetId:null});}).catch(error=>console.warn(TITLE+" reposition anchor",error));}
 if(changes&&(Object.hasOwn(changes,"hidden")||Object.hasOwn(changes,"level")))reconcileAll();if(instances.size)updateAudio();});
Hooks.on("createToken",sync);Hooks.on("deleteToken",target=>{sync(target);eventKeys.delete(target.id);reconcileAll();});
Hooks.on("updateScene",(scene,changes)=>{if(scene===canvas.scene&&targetFilterChanged(changes)){reconcileAll();if(instances.size)updateAudio();}});
