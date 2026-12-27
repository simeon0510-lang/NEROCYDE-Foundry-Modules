import { ID,PLAYMATE_FLAG,defaults,normalizeSettings,flagHolder,readEncounter,makeEncounter,playmatePhase,isPlaymateStunned,choosePlaymateTarget,playmateGradient,playmateHeartbeat } from "./playmate-logic.mjs";
import { highlightTarget,clearTargetHighlight } from "./target-filter.mjs";
import { isHorror } from "./braizer-logic.mjs";
import { buildCreatureReleaseButton } from "./release-button.mjs";
import { tokenCenter } from "./creature-ranges.mjs";
import { withEntityOperation } from "./entity-settings.mjs";
export {isPlaymateStunned};
const ASSET="modules/"+ID+"/assets/",SETTING="playmateDefaults";
const now=()=>globalThis.game?.time?.serverTime??Date.now();
const tr=k=>game.i18n.localize("Eldritch.Playmate."+k);
export const PLAYMATE={id:"the-playmate",name:"The Playmate",description:"Eldritch.Playmate.Description",template:"modules/"+ID+"/templates/playmate.hbs",matches:()=>false};
export function playmateContext(){
 let val;
 try{val=game.settings.get(ID,SETTING);}catch{}
 if(val&&!Object.hasOwn(val,"heartbeatEnabled")&&val.delay===4)val={...val,delay:7};return {playmate:normalizeSettings(val??defaults)};
}
function readForm(root){
 const d=Object.fromEntries(Object.keys(defaults).map(k=>{const el=root.querySelector("[name=playmate-"+k+"]");return [k,el?.type==="checkbox"?el.checked:el?.type==="number"||el?.type==="range"?(el.value===""?undefined:Number(el.value)):el?.value];}));
 return normalizeSettings(d);
}
export async function savePlaymateDefaults(root){
 if(!game.user.isGM)return false;
 await game.settings.set(ID,SETTING,readForm(root));return true;
}
const isViewed=t=>Boolean(t&&t.parent===globalThis.canvas?.scene&&t.parent?.tokens?.get?.(t.id)===t);
const isCurrent=t=>isViewed(t)&&t.level===canvas.level?.id&&!isHorror(t)&&!t.hidden;
function options(){
 const rows=[];
 for(const t of canvas.scene?.tokens?.contents??[]){
  if(!isCurrent(t))continue;
  const owners=(game.users?.contents??[]).filter(u=>!u.isGM&&t.actor?.testUserPermission?.(u,"OWNER"));
  // The GM must be able to test the full sequence even for player-owned actors.
  rows.push({t,userId:null,name:t.name+" (GM test)"});
  owners.sort((a,b)=>Number(b.active)-Number(a.active)||Number(b.character?.id===t.actor?.id)-Number(a.character?.id===t.actor?.id));
  for(const u of owners)rows.push({t,userId:u.id,name:t.name+" ("+u.name+")"});
 }
 return rows.sort((a,b)=>a.name.localeCompare(b.name));
}
export async function spawnPlaymate(token,userId,settings){
 if(!game.user.isGM||!isCurrent(token))return false;
 const holder=flagHolder(token);if(!holder?.setFlag)return false;
 const authorized=()=>{if(!game.user.isGM||!isCurrent(token)||flagHolder(token)!==holder)return false;if(!userId)return true;const u=game.users.get(userId);return Boolean(u&&!u.isGM&&token.actor?.testUserPermission?.(u,"OWNER"));};
 if(!authorized())return false;
 return withEntityOperation(holder,async()=>{
  if(!authorized()||playmatePhase(readEncounter(token),now()))return false;
  const e=makeEncounter(token,userId,settings,now());
  await holder.setFlag(ID,PLAYMATE_FLAG,e);
  return true;
 });
}
export async function clearPlaymate(token){
 if(!game.user.isGM||!isViewed(token))return false;
 const holder=flagHolder(token);if(!holder?.setFlag)return false;
 return withEntityOperation(holder,async()=>{if(!game.user.isGM||!isViewed(token)||flagHolder(token)!==holder)return false;const e=readEncounter(token);if(!playmatePhase(e,now())||Number.isFinite(e.clearedAt))return false;await holder.setFlag(ID,PLAYMATE_FLAG,{...e,clearedAt:now()});return true;});
}
export function showPlaymateTargets(root){
 if(!game.user.isGM)return;
 const list=root.querySelector("[data-playmate-targets]"),status=root.querySelector("[data-playmate-status]");if(!list)return;
 clearTargetHighlight();list.hidden=false;list.replaceChildren();
 const rows=options();
 if(!rows.length){list.textContent=tr("NoTargets");return;}
 for(const row of rows){
  const b=document.createElement("button");b.type="button";b.textContent=row.name+(playmatePhase(readEncounter(row.t),now())?" — "+tr("Active"):"");
  b.disabled=Boolean(playmatePhase(readEncounter(row.t),now()));
  b.addEventListener("pointerenter",()=>highlightTarget(row.t));b.addEventListener("pointerleave",clearTargetHighlight);
  b.addEventListener("focus",()=>highlightTarget(row.t));b.addEventListener("blur",clearTargetHighlight);
  b.addEventListener("click",async()=>{
   b.disabled=true;clearTargetHighlight();
   try{const settings=readForm(root);await game.settings.set(ID,SETTING,settings);const started=await spawnPlaymate(row.t,row.userId,settings);if(status)status.textContent=tr(started?"Started":"Failed");if(started){
    // Select the exact target at the UI entry point so GM preview is visible immediately.
    // This does not change the encounter recipient or expose it to another player.
    if(isCurrent(row.t))row.t.object?.control?.({releaseOthers:true});
    refreshPlaymate();list.hidden=true;list.replaceChildren();
   }else b.disabled=false;}
   catch(e){console.warn("Playmate spawn",e);if(status)status.textContent=tr("Failed");b.disabled=false;}
  });
  list.append(b);
 }
}
let previewAudio,previewHeartbeatTimer,previewHeartbeatStop;
function soundPath(kind,s){return kind==="top"?(s.laughPath||ASSET+"playmate-laugh.ogg"):(s.cryPath||ASSET+"playmate-cry.ogg");}
export function previewPlaymateAudio(root,kind){if(!game.user.isGM)return;stopPlaymatePreview();const s=readForm(root);
 if(kind==="heartFast"||kind==="heartSlow"){const a=new Audio(ASSET+"playmate-heartbeat-soft.wav");previewAudio=a;a.volume=s.heartbeatVolume;const play=()=>{a.currentTime=0;void a.play().catch(()=>{});};play();previewHeartbeatTimer=setInterval(play,60000/(kind==="heartFast"?s.heartFastBpm:s.heartSlowBpm));previewHeartbeatStop=setTimeout(stopPlaymatePreview,4300);return;}
 const a=new Audio(soundPath(kind,s));previewAudio=a;a.volume=s.volume;void a.play().catch(e=>console.warn("Playmate audio preview",e));}
export function stopPlaymatePreview(){clearInterval(previewHeartbeatTimer);clearTimeout(previewHeartbeatStop);previewHeartbeatTimer=previewHeartbeatStop=null;if(previewAudio){previewAudio.pause();previewAudio=null;}}
let root,veil,toy,portrait,renderKey,sceneRef,timer,cueAudio,playingId,picker,heartAudio,heartKey,lastBeat,activeEncounterSignature;const seen=new Set(),buttons=new Map(),busy=new Set();
function stopCue(){if(cueAudio){cueAudio.pause();cueAudio=null;}playingId=null;}
function stopHeart(){if(heartAudio){heartAudio.pause();heartAudio=null;}heartKey=null;lastBeat=null;}
function syncHeart(encounter,phase,user){
 const beat=playmateHeartbeat(phase);if(!beat?.enabled||beat.gain<=0||user.isGM&&encounter.userId!==null){stopHeart();return;}
 if(heartKey!==encounter.id||!heartAudio){stopHeart();heartKey=encounter.id;heartAudio=new Audio(ASSET+"playmate-heartbeat-soft.wav");heartAudio.preload="auto";heartAudio.load();}
 if(beat.age>125||lastBeat===beat.index)return;lastBeat=beat.index;const a=heartAudio;try{a.currentTime=Math.max(0,beat.age/1000);a.volume=beat.gain;void a.play().catch(()=>{});}catch{}
}
function removeOverlay(){stopHeart();root?.remove();root=veil=toy=portrait=null;renderKey=null;stopCue();}
function makeOverlay(encounter){
 removeOverlay();root=document.createElement("div");root.dataset.eldritchPlaymate=encounter.id;root.setAttribute("aria-hidden","true");root.inert=true;
 Object.assign(root.style,{position:"fixed",inset:"0",zIndex:"2",pointerEvents:"none",overflow:"hidden"});
 veil=document.createElement("div");Object.assign(veil.style,{position:"absolute",inset:"0",pointerEvents:"none"});root.append(veil);
 toy=document.createElement("img");toy.src=ASSET+(encounter.outcome==="top"?"playmate-top.svg":"playmate-ball.svg");toy.alt="";Object.assign(toy.style,{position:"absolute",pointerEvents:"none",objectFit:"contain",transformOrigin:"50% 50%",filter:"drop-shadow(3px 4px 5px #000b)"});root.append(toy);
 portrait=document.createElement("img");portrait.src=ASSET+"playmate-girl.png";portrait.alt="";Object.assign(portrait.style,{position:"absolute",objectFit:"contain",borderRadius:"50%",pointerEvents:"none",filter:"drop-shadow(0px 0px 12px #080008e0)"});root.append(portrait);
 const hud=document.getElementById("hud");if(hud?.parentElement===document.body)document.body.insertBefore(root,hud);else document.body.append(root);
 renderKey=encounter.id;
}
function geometry(cv,target,settings){
 const center=tokenCenter(target),view=cv.app?.canvas??cv.app?.view,rect=view?.getBoundingClientRect?.(),renderer=cv.app?.renderer?.screen,transform=cv.stage?.worldTransform;
 if(!center||!rect||!renderer?.width||!renderer?.height||!transform?.apply)return null;
 const p=transform.apply(center),sx=rect.width/renderer.width,sy=rect.height/renderer.height;
 const grid=target.parent?.grid?.size??100,scale=Math.hypot(transform.a??1,transform.b??0)*sx;
 return {x:rect.left+p.x*sx,y:rect.top+p.y*sy,r:Math.max(46,grid*scale*Math.max(settings.radius,(Math.max(target.width??1,target.height??1)*.65)))};
}
function placeImage(img,x,y,size,angle,opacity){Object.assign(img.style,{width:size+"px",height:size+"px",left:(x-size/2)+"px",top:(y-size/2)+"px",transform:"rotate("+angle+"deg)",opacity:String(opacity)});}
function cueOnce(encounter,phase,user){
 if(phase.stage!=="reveal"||phase.revealElapsed<0||phase.revealElapsed>1400)return;
 if(user.isGM&&encounter.userId!==null)return;
 const key=encounter.id+":"+user.id;
 let played=seen.has(key);try{played||=sessionStorage.getItem("eldritch-playmate:"+key)==="1";}catch{}
 if(played)return;
 seen.add(key);try{sessionStorage.setItem("eldritch-playmate:"+key,"1");}catch{}
 if(encounter.outcome==="top"?!phase.s.laugh:!phase.s.cry)return;
 stopCue();const a=new Audio(soundPath(encounter.outcome,phase.s));cueAudio=a;playingId=encounter.id;a.volume=phase.s.volume;
 void a.play().catch(error=>console.warn("Playmate private cue",error));
}
function renderOverlay(cv,target,phase,e){
 if(renderKey!==e.id||!root?.isConnected)makeOverlay(e);
 const g=geometry(cv,target,phase.s);if(!g){root.style.visibility="hidden";return;}
 root.style.visibility="visible";const {x,y,r}=g;
 const reduced=globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
 const opacity=phase.darkness;
 veil.style.background=playmateGradient(x,y,r,phase,reduced);
 veil.style.opacity=String(opacity);
 const showToy=phase.stage==="rolling"||phase.stage==="spinning"||phase.stage==="reveal";
 if(showToy){
  const top=e.outcome==="top",t=phase.stage==="reveal"?1:phase.t,dx=top?-.46*r:-(1.55-1.42*t)*r,dy=top?.44*r:.28*r;
  const rot=reduced?0:top?((1-(1-t)**2)*720):t*630;
  const fadeIn=top?Math.min(1,t*12):Math.max(0,Math.min(1,(t-.10)*6));
  const size=Math.max(24,r*.32);placeImage(toy,x+dx,y+dy,size,rot,phase.stage==="reveal"?Math.max(0,1-phase.revealElapsed/1000):fadeIn);
 }else toy.style.opacity="0";
 if(phase.portrait){const alpha=phase.stage==="reveal"?Math.max(0,1-phase.revealElapsed/(phase.s.reveal*1000)):Math.min(1,phase.elapsed/550);placeImage(portrait,x+r*.65,y-r*.22,Math.max(38,r*.65),0,alpha);}else portrait.style.opacity="0";
}
function clearButtons(){picker?.abort();picker=null;for(const b of buttons.values())b.destroy();buttons.clear();busy.clear();}
function gmControls(cv,targets){
 if(!game.user.isGM||!cv.interface||!globalThis.PIXI)return;
 const ids=new Set(targets.filter(t=>{const phase=playmatePhase(readEncounter(t),now());return t.object?.bounds&&phase&&!phase.clearing;}).map(t=>t.id));
 for(const [id,b] of buttons)if(!ids.has(id)){b.destroy();buttons.delete(id);}
 for(const t of targets){if(!ids.has(t.id)||!t.object?.bounds)continue;let b=buttons.get(t.id);
  if(!b){b=buildCreatureReleaseButton(t,"The Playmate",tr("Clear"),{icon:"eye"});buttons.set(t.id,b);}
  const scale=1/(cv.stage?.scale?.x||1),bounds=t.object.bounds;b.position.set(bounds.x+bounds.width/2,bounds.y-50*scale);b.scale.set(scale);b.visible=true;
 }
 const view=cv.app?.canvas??cv.app?.view;
 if(!picker&&view?.addEventListener){picker=new AbortController();view.addEventListener("pointerdown",event=>{
  if(!game.user.isGM||event.button!==0)return;
  const p=new PIXI.Point();cv.app.renderer.events.mapPositionToPoint(p,event.clientX,event.clientY);
  for(const [id,b] of buttons){if(!b.visible||!b.hitArea.contains(b.toLocal(p).x,b.toLocal(p).y))continue;
   event.preventDefault();event.stopImmediatePropagation();const token=cv.scene.tokens.get(id);if(!token||busy.has(id))return;busy.add(id);void clearPlaymate(token).catch(console.warn).finally(()=>{busy.delete(id);refreshPlaymate();});return;}
 },{capture:true,signal:picker.signal});}
}
export function refreshPlaymate(){
 const cv=globalThis.canvas,user=globalThis.game?.user;if(!cv?.ready||!cv.scene||!user||!globalThis.document?.body){removeOverlay();if(buttons.size||picker)clearButtons();return;}
 if(sceneRef!==cv.scene){sceneRef=cv.scene;activeEncounterSignature=null;clearButtons();removeOverlay();}
 const sceneTokens=cv.scene.tokens?.contents??[],targets=sceneTokens.filter(t=>t.level===cv.level?.id&&!t.hidden&&!isHorror(t));
 if(user.isGM){
  gmControls(cv,targets);
  // Top encounters expire by clock alone, so the open compendium must not depend on token update hooks.
  const time=now(),signature=JSON.stringify(sceneTokens.flatMap(t=>{const e=readEncounter(t),p=playmatePhase(e,time);return p&&!p.clearing?[[t.id,e.id]]:[];}));
  if(signature!==activeEncounterSignature){activeEncounterSignature=signature;Hooks.callAll?.("eldritchPlaymateActiveChanged",cv.scene);}
 }else if(buttons.size||picker)clearButtons();
 const valid=targets.filter(t=>playmatePhase(readEncounter(t),now()));
 const target=choosePlaymateTarget(valid,user,cv.tokens?.controlled??[]);
 if(!target){removeOverlay();return;}
 const e=readEncounter(target),phase=playmatePhase(e,now());if(!phase){removeOverlay();return;}
 renderOverlay(cv,target,phase,e);syncHeart(e,phase,user);if(phase.clearing)stopCue();else cueOnce(e,phase,user);
}
function teardown(){if(timer){clearInterval(timer);timer=null;}clearButtons();removeOverlay();sceneRef=null;activeEncounterSignature=null;}
Hooks.once("init",()=>{game.settings.register?.(ID,SETTING,{scope:"world",config:false,type:Object,default:{...defaults}});});
Hooks.on("canvasReady",()=>{teardown();refreshPlaymate();timer=setInterval(refreshPlaymate,40);});
Hooks.on("canvasTearDown",teardown);Hooks.on("canvasInit",teardown);
for(const event of ["updateToken","updateActor","createToken","deleteToken","controlToken","updateUser","canvasPan","refreshToken"])Hooks.on(event,refreshPlaymate);
