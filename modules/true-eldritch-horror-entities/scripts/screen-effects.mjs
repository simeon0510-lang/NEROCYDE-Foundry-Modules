import { buildCreatureReleaseButton } from "./release-button.mjs";
import { nearestCarrionTarget,carrionSettings } from "./carrion-logic.mjs";
import { isHorror,automationGMId,braizerImpacts,braizerScreenStrength,timing } from "./braizer-logic.mjs";
import { drownedStunActive } from "./drowned-logic.mjs";
import { burrowerHeld } from "./burrower-logic.mjs";
import { isTargetExcluded } from "./target-filter.mjs";
import { contactSettings,woodsImpactAt,woodsImpactOccurred } from "./contact-zones.mjs";
import { withinCreatureReach,tokenCenter } from "./creature-ranges.mjs";
const ID="true-eldritch-horror-entities",KINDS=["burrower","drowned","woodsFingers","braizer","carrionWitness"];
const tokenFlags=source=>source?.flags?.[ID]??{};
const flagList=(source,key)=>Array.isArray(tokenFlags(source)[key])?tokenFlags(source)[key]:[];
export const screenEffectEnabled=state=>state?.screenEffects!==false;
function ownedBy(doc,user){
  if(!doc||!user||user.isGM||doc.hidden||doc.actorId===null||isHorror(doc))return false;
  // Ownership is a native Foundry document permission, not an actor-system field.
  try{if(typeof doc.testUserPermission==="function")return Boolean(doc.testUserPermission(user,"OWNER"));}catch{}
  try{const actor=doc.actor;if(typeof actor?.testUserPermission==="function")return Boolean(actor.testUserPermission(user,"OWNER"));return actor?.isOwner===true;}catch{return false;}
}
export function heldScreenTokens(canvas,user){
  if(!canvas?.ready||!canvas.scene||!user||user.isGM)return [];
  const valid=object=>{const doc=object?.document;return doc&&doc.parent===canvas.scene&&doc.level===canvas.level?.id&&ownedBy(doc,user);};
  const controls=canvas.tokens?.controlled??[],controlled=controls.filter(valid);
  // A player controlling a specific owned token sees its effects, not those of
  // another owned character elsewhere. With no selection, use visible owners.
  const selected=controls.length?controlled:(canvas.tokens?.placeables??[]).filter(o=>valid(o)&&o.isVisible!==false);
  return [...new Map(selected.map(o=>[o.document.id,o.document])).values()];
}
function woodsHeld(source,target){
  const state=tokenFlags(source).woodsFingers,motion=state?.motion;
  if(!state||motion?.targetId!==target.id||isTargetExcluded(source,target))return false;
  if(motion.mode==="capture")return withinCreatureReach(source,motion.capturePoint??tokenCenter(target),contactSettings(state).contactReach);
  // The same confirmed grip state drives the existing Release Finger control.
  // Do not discard a real existing hold because a renderer center is stale.
  return motion.mode==="grip";
}
export function activeScreenTargets(canvas,user,at,targets=heldScreenTokens(canvas,user)){
  const active=new Map();
  const add=(kind,target,source)=>{if(!active.has(kind))active.set(kind,[]);active.get(kind).push({target,source});};
  for(const source of canvas?.scene?.tokens?.contents??[]){
    if(source.level!==canvas.level?.id)continue;const flags=tokenFlags(source);
    if(source.hidden&&!woodsImpactOccurred(flags.woodsFingers?.motion,at))continue;
    for(const target of targets){if(target.parent!==source.parent||target.level!==source.level)continue;
      if(flags.burrower&&screenEffectEnabled(flags.burrower)&&burrowerHeld(source,target))add("burrower",target,source);
      if(flags.drowned&&screenEffectEnabled(flags.drowned)&&drownedStunActive(source,target,at))add("drowned",target,source);
      // Impact occurs when capture completes and the finger actually grips.
      if(woodsImpactOccurred(flags.woodsFingers?.motion,at)&&screenEffectEnabled(flags.woodsFingers)&&woodsHeld(source,target))add("woodsFingers",target,source);
      // Braizer uses the scene impact event, not the consumed token.
      const bird=flags.carrionWitness;
      if(bird?.phase==="perched"&&bird.aggroActive&&bird.armed!==false&&screenEffectEnabled(bird)&&nearestCarrionTarget(source,[target],carrionSettings(bird).aggro))add("carrionWitness",target,source);
    }
  }
  for(const event of braizerImpacts(canvas?.scene,at)){
    if(event.level!==canvas?.level?.id||event.screenEffects===false||event.hidden&&!user?.isGM)continue;
    const target=targets.find(t=>t.id===event.targetId);if(!target||target.hidden||isTargetExcluded(canvas.scene,target))continue;
    const strength=braizerScreenStrength(event,at);if(!strength)continue;
    if(!active.has("braizer"))active.set("braizer",[]);
    active.get("braizer").push({target,source:{id:event.sourceId},key:event.id,strength,residual:at-event.at>=timing.burst,event});
  }
  return active;
}
export function activeScreenKinds(canvas,user,at){return new Set(activeScreenTargets(canvas,user,at).keys());}
export function screenWindow(cv,target,w,h){
  const center=tokenCenter(target),view=cv.app?.canvas??cv.app?.view;
  const rect=view?.getBoundingClientRect?.(),renderer=cv.app?.renderer?.screen;
  if(!center||!rect||!renderer?.width||!renderer?.height||!cv.stage?.worldTransform?.apply)return null;
  const transform=cv.stage.worldTransform,p=transform.apply(center),px=rect.left+p.x*rect.width/renderer.width,py=rect.top+p.y*rect.height/renderer.height;
  if(px<0||py<0||px>w||py>h)return null;
  const size=target.parent?.grid?.size??100,scaleX=Math.hypot(transform.a??1,transform.b??0)*rect.width/renderer.width,scaleY=Math.hypot(transform.c??0,transform.d??1)*rect.height/renderer.height;
  return {x:px,y:py,rx:Math.max(85,(target.width??1)*size*scaleX*.8+32),ry:Math.max(85,(target.height??1)*size*scaleY*.8+32)};
}
// Prefer the most distinctive effect rather than stacking multiple opaque edge
// layers. When one source releases, the next active hold continues seamlessly.
export function preferredScreenKind(active){return KINDS.find(kind=>active?.has(kind))??null;}
let overlay,styleLink,kind,previewKind,previewTimer,timer,sceneRef,canvasActive=false,warpedCanvas,holes,shownSources=new Set();
const now=()=>globalThis.game?.time?.serverTime??Date.now();
const gmButtons=new Map(),clearBusy=new Set();let clearPicker;
export const PANIC_FADE_MS=6000;
function eventKey(kind,{target,source,key}){if(key)return key;
  const f=tokenFlags(source),state=f[kind];let stamp;
  if(kind==="woodsFingers")stamp=woodsImpactAt(state.motion)??state.motion?.start;
  if(kind==="drowned")stamp=state.aggroStuns?.find(v=>v.id===target.id)?.enteredAt;
  if(kind==="burrower")stamp=state.heldAt;
  if(kind==="braizer")stamp=state.startedAt;
  if(kind==="carrionWitness")stamp=state.aggroAt;
  return kind+":"+source.id+":"+String(stamp??0);
}
function suppressed(entry,kind){return flagList(entry.target,"screenFxCleared").includes(eventKey(kind,entry));}
const RESIDUAL_KINDS=new Set(["drowned","carrionWitness"]);
function validResidual(cv,target,record){
  if(!record||typeof record.key!=="string"||typeof record.sourceId!=="string"||!RESIDUAL_KINDS.has(record.kind))return null;
  const source=cv.scene.tokens?.contents?.find(t=>t.id===record.sourceId);if(!source||source.hidden||source.level!==target.level||isTargetExcluded(source,target))return null;
  const state=tokenFlags(source)[record.kind];
  return state&&state.armed!==false&&screenEffectEnabled(state)&&RESIDUAL_KINDS.has(record.kind)?source:null;
}
export function residualLedger(cv,target,raw,at){
  const before=flagList(target,"screenFxResiduals"),oldCleared=flagList(target,"screenFxCleared").filter(key=>typeof key==="string"),active=new Map();
  for(const [k,entries]of raw)for(const e of entries){if(k==="braizer"||e.target.id!==target.id)continue;const key=eventKey(k,e);active.set(key,{kind:k,sourceId:e.source.id,key});}
  const cleared=oldCleared.filter(key=>active.has(key));
  const records=before.filter(record=>validResidual(cv,target,record)&&!oldCleared.includes(record.key)).map(record=>({...record,endAt:active.has(record.key)?null:record.endAt??at}));
  for(const [key,e]of active){if(!RESIDUAL_KINDS.has(e.kind)||oldCleared.includes(key))continue;
    const i=records.findIndex(r=>r.kind===e.kind&&r.sourceId===e.sourceId);if(i<0)records.push({...e,endAt:null});else if(records[i].key!==key)records[i]={...e,endAt:null};
  }
  return {records,cleared};
}
function visibleEffects(cv,raw,at,targets){
  const result=new Map(),add=(kind,e)=>{if(!result.has(kind))result.set(kind,[]);result.get(kind).push(e);};
  for(const [k,entries]of raw)for(const e of entries)if(k==="braizer"||!suppressed(e,k))add(k,{...e,key:eventKey(k,e),strength:e.strength??1});
  for(const target of targets)for(const record of flagList(target,"screenFxResiduals")){
    const source=validResidual(cv,target,record);if(!source||flagList(target,"screenFxCleared").includes(record.key))continue;
    if((result.get(record.kind)??[]).some(e=>e.target.id===target.id&&e.source.id===source.id))continue;
    const elapsed=record.endAt==null?0:Math.max(0,at-record.endAt);
    const strength=record.kind==="carrionWitness"?Math.max(.22,1-.78*elapsed/PANIC_FADE_MS):.76;
    add(record.kind,{target,source,key:record.key,strength,residual:true});
  }
  return result;
}
// GM controls represent any valid victim, including unowned and actorless
// test tokens. Player clients still use the separate owner-only gate above.
export function gmTargets(cv){return (cv?.scene?.tokens?.contents??[]).filter(t=>t.level===cv.level?.id&&!t.hidden&&!isHorror(t));}
export function gmPreviewTarget(cv){
  const valid=new Map(gmTargets(cv).map(t=>[t.id,t]));return (cv.tokens?.controlled??[]).map(o=>valid.get(o.document?.id)).filter(Boolean).at(-1)??null;
}
export function focusEffects(active,target){
  const selected=new Map();if(!target)return selected;
  for(const [k,entries]of active){const filtered=entries.filter(e=>e.target.id===target.id);if(filtered.length)selected.set(k,filtered);}
  return selected;
}
function clearGMButtons(){clearPicker?.abort();clearPicker=undefined;for(const b of gmButtons.values())b.destroy();gmButtons.clear();clearBusy.clear();}
function renderGMButtons(cv,raw,visible,targets){
  if(!cv.interface||!globalThis.PIXI)return;
  const byTarget=new Map();for(const [k,entries]of visible)for(const e of entries){if(k==="braizer")continue;if(!byTarget.has(e.target.id))byTarget.set(e.target.id,[]);byTarget.get(e.target.id).push(e.key??eventKey(k,e));}
  const current=new Map(targets.map(t=>[t.id,t]));
  for(const [id,button]of gmButtons){if(!byTarget.has(id)||!current.get(id)?.object?.bounds){button.destroy();gmButtons.delete(id);}}
  for(const [id,keys]of byTarget){const target=current.get(id),bounds=target?.object?.bounds;if(!bounds)continue;
    let button=gmButtons.get(id);if(!button){button=buildCreatureReleaseButton(target,"Screen Effects",game.i18n?.localize?.("Eldritch.Library.ClearScreenEffect")??"Clear Screen Effect",{icon:"eye"});gmButtons.set(id,button);}
    const scale=1/(cv.stage?.scale?.x||1);button.position.set(bounds.x+bounds.width/2,bounds.y-18*scale);button.scale.set(scale);button.visible=true;button.effectKeys=keys;
  }
  // GM is the authoritative writer of the visual-only encounter ledger.
  const controller=automationGMId(game.users?.contents??[],game.users?.activeGM)??game.user.id;
  if(controller===game.user.id)for(const target of targets){
    if(clearBusy.has(target.id)||typeof target.update!=="function")continue;
    const old=tokenFlags(target).screenFxCleared??[],previous=tokenFlags(target).screenFxResiduals??[];
    const {records,cleared}=residualLedger(cv,target,raw,now());
    if(JSON.stringify(old)!==JSON.stringify(cleared)||JSON.stringify(previous)!==JSON.stringify(records)){
      clearBusy.add(target.id);void target.update({["flags."+ID+".screenFxCleared"]:cleared,["flags."+ID+".screenFxResiduals"]:records}).catch(error=>console.warn("Eldritch Screen Effects sync",error)).finally(()=>clearBusy.delete(target.id));
    }
  }
  const view=cv.app?.canvas??cv.app?.view;
  if(!clearPicker&&view?.addEventListener){clearPicker=new AbortController();view.addEventListener("pointerdown",e=>{
    if(!game.user.isGM||e.button!==0||cv.scene!==sceneRef||!cv.ready)return;const p=new PIXI.Point();cv.app.renderer.events.mapPositionToPoint(p,e.clientX,e.clientY);
    for(const [id,button]of gmButtons){if(!button.visible)continue;const q=button.toLocal(p);if(!button.hitArea.contains(q.x,q.y))continue;
      e.preventDefault();e.stopImmediatePropagation();const target=cv.scene.tokens.get(id);if(!target||clearBusy.has(id))return;
      clearBusy.add(id);const keys=[...new Set([...flagList(target,"screenFxCleared").filter(key=>typeof key==="string"),...button.effectKeys])];
      void target.update({["flags."+ID+".screenFxCleared"]:keys,["flags."+ID+".screenFxResiduals"]:[]}).catch(error=>console.warn("Eldritch Screen Effects clear",error)).finally(()=>{clearBusy.delete(id);refreshScreenEffects();});return;
    }
  },{capture:true,signal:clearPicker.signal});}
}
function removeOverlay(){clearWoodsJolt();woodsVisualKey=undefined;clearDrownedRefraction();drownedGpuRejected=false;overlay?.remove();overlay=undefined;holes=undefined;kind=undefined;shownSources.clear();warpedCanvas?.classList.remove("eldritch-canvas-drowned","eldritch-canvas-carrion","eldritch-canvas-pulse","eldritch-drowned-gpu");warpedCanvas=undefined;}
function stopPreviewTimer(){if(previewTimer!==undefined){clearTimeout(previewTimer);previewTimer=undefined;}previewKind=undefined;}
export function stopScreenPreview(){stopPreviewTimer();refreshScreenEffects();}
const svg=(name,attrs={})=>{const el=document.createElementNS("http://www.w3.org/2000/svg",name);for(const [key,value]of Object.entries(attrs))el.setAttribute(key,value);return el;};
function makeHands(root){
  const art=svg("svg",{width:"100%",height:"100%",preserveAspectRatio:"none",class:"eldritch-screen-handfield"});
  const defs=svg("defs"),mask=svg("mask",{id:"eldritch-hand-window",maskUnits:"userSpaceOnUse"}),gradient=svg("radialGradient",{id:"eldritch-hand-feather"});
  gradient.append(svg("stop",{offset:"0.76","stop-color":"black"}),svg("stop",{offset:"1","stop-color":"black","stop-opacity":"0"}));defs.append(gradient);
  mask.append(svg("rect",{width:"100%",height:"100%",fill:"white"}));holes=svg("g");mask.append(holes);defs.append(mask);art.append(defs);
  const field=svg("g",{mask:"url(#eldritch-hand-window)"});field.append(svg("rect",{width:"100%",height:"100%",fill:"#171217","fill-opacity":".88"}));
  // Overlapping copies of the approved alpha hand ring: each rotation reveals different hands.
  const rows=4,cols=6,step=25;
  for(let i=0;i<rows*cols;i++){
    const col=i%cols,row=Math.floor(i/cols),x=(col-1)*step+(row%2)*10,y=(row-1)*35;
    const image=svg("image",{href:"modules/"+ID+"/assets/burrower-grip.png",x:x+"%",y:y+"%",width:"45%",height:"60%",opacity:String(.88+(i%3)*.045),preserveAspectRatio:"xMidYMid meet"});
    image.style.transformBox="fill-box";image.style.transformOrigin="center";image.style.transform="rotate("+((i*71)%360)+"deg)";field.append(image);
  }art.append(field);root.append(art);
}
// Lightweight GPU refraction of only the Foundry primary map group. No
// changing map transform, hit coordinates, or the separate interface group.
const DROWNED_WAVE_SHADER=`
precision highp float;
varying vec2 vTextureCoord;
uniform sampler2D uSampler;
uniform vec4 inputSize;
uniform vec4 inputClamp;
uniform float time;
void main(){
  vec2 p=vTextureCoord*inputSize.xy;
  float wx=sin(p.y*.026+time*.72)+.48*sin(p.y*.054-p.x*.012-time*.48);
  float wy=sin(p.x*.018+p.y*.009-time*.61);
  vec2 uv=clamp(vTextureCoord+vec2(wx*3.1,wy*1.9)*inputSize.zw,inputClamp.xy,inputClamp.zw);
  vec4 color=texture2D(uSampler,uv)*.64;
  color+=texture2D(uSampler,clamp(uv+vec2(1.0,0.5)*inputSize.zw,inputClamp.xy,inputClamp.zw))*.18;
  color+=texture2D(uSampler,clamp(uv-vec2(1.0,0.5)*inputSize.zw,inputClamp.xy,inputClamp.zw))*.18;
  gl_FragColor=color;
}`;
let drownedFilter,drownedPrimary,drownedTicker,drownedGpuRejected=false,drownedSlowFrames=0;
const reducedHaze=()=>globalThis.matchMedia?.("(prefers-reduced-motion: reduce), (prefers-contrast: more)")?.matches;
function clearDrownedRefraction(){
  if(drownedTicker){drownedTicker.remove(tickDrownedRefraction);drownedTicker=undefined;}
  if(drownedPrimary&&drownedFilter&&!drownedPrimary.destroyed){const rest=(drownedPrimary.filters??[]).filter(f=>f!==drownedFilter);drownedPrimary.filters=rest.length?rest:null;}
  drownedFilter?.destroy();drownedFilter=undefined;drownedPrimary=undefined;drownedSlowFrames=0;
}
function tickDrownedRefraction(){
  if(!drownedFilter)return;
  drownedFilter.uniforms.time=(performance.now()%1000000)/1000;
  // Sustained slow rendering gets the inexpensive static fallback for this encounter.
  drownedSlowFrames=(drownedTicker?.elapsedMS??0)>52?drownedSlowFrames+1:Math.max(0,drownedSlowFrames-2);
  if(drownedSlowFrames>=12){drownedGpuRejected=true;clearDrownedRefraction();warpedCanvas?.classList.remove("eldritch-drowned-gpu");}
}
function syncDrownedRefraction(cv){
  const view=warpedCanvas,primary=cv?.primary,ticker=cv?.app?.ticker;
  const oversized=(view?.clientWidth??0)>2200||(view?.clientHeight??0)>1450;
  const gl=cv?.app?.renderer?.gl,precision=gl?.getShaderPrecisionFormat?.(gl.FRAGMENT_SHADER,gl.HIGH_FLOAT);
  if(drownedGpuRejected||precision?.precision===0||reducedHaze()||oversized||!primary||primary.destroyed||!ticker||!globalThis.PIXI?.Filter){
    clearDrownedRefraction();view?.classList.remove("eldritch-drowned-gpu");return;
  }
  if(drownedFilter&&drownedPrimary===primary){if(!(primary.filters??[]).includes(drownedFilter))primary.filters=[...(primary.filters??[]),drownedFilter];return;}
  clearDrownedRefraction();
  try{
    drownedFilter=new PIXI.Filter(undefined,DROWNED_WAVE_SHADER,{time:0});drownedFilter.padding=0;drownedPrimary=primary;primary.filters=[...(primary.filters??[]),drownedFilter];
    drownedTicker=ticker;ticker.add(tickDrownedRefraction);view?.classList.add("eldritch-drowned-gpu");
  }catch(error){clearDrownedRefraction();view?.classList.remove("eldritch-drowned-gpu");console.warn("Drowned haze fallback",error);}
}
function makeDrownedHaze(root){const haze=document.createElement("div");haze.className="eldritch-screen-water";root.append(haze);}
function makeOverlay(next){
  const doc=globalThis.document;if(!doc?.body)return;
  if(!styleLink?.isConnected){styleLink=doc.createElement("link");styleLink.rel="stylesheet";styleLink.href="modules/"+ID+"/styles/screen-effects.css";styleLink.dataset.eldritchScreenStyles="true";doc.head.append(styleLink);}
  const root=doc.createElement("div");root.className="eldritch-screen-effect eldritch-screen-"+next;root.dataset.eldritchScreenEffect=next;root.setAttribute("aria-hidden","true");root.inert=true;
  Object.assign(root.style,{position:"fixed",inset:"0",zIndex:"1",pointerEvents:"none",overflow:"hidden"});
  const veil=doc.createElement("div");veil.className="eldritch-screen-veil";root.append(veil);
  if(next==="burrower")makeHands(root);

  if(next==="drowned")makeDrownedHaze(root);
  if(next==="braizer")for(let i=0;i<24;i++){const ember=doc.createElement("i");ember.className="eldritch-ember";ember.style.setProperty("--x",((i*73)%100)+"%");ember.style.setProperty("--y",(35+(i*31)%65)+"%");ember.style.setProperty("--delay",(i%7)*.035+"s");root.append(ember);}
  const hud=doc.getElementById("hud");if(hud?.parentElement===doc.body)doc.body.insertBefore(root,hud);else doc.body.append(root);
  overlay=root;kind=next;
  warpedCanvas=globalThis.canvas?.app?.canvas??globalThis.canvas?.app?.view??doc.querySelector("#board");
  if(next==="drowned"&&warpedCanvas){warpedCanvas.classList.add("eldritch-canvas-drowned");syncDrownedRefraction(globalThis.canvas);}
  if(next==="carrionWitness")warpedCanvas?.classList.add("eldritch-canvas-carrion");
}
const WOODS_JOLT_MS=260,seenWoodsJolts=new Set();let woodsVisualKey,woodsJoltUntil=0;
function clearWoodsJolt(){
  warpedCanvas?.classList.remove("eldritch-canvas-woods-jolt");
  warpedCanvas?.style.removeProperty("--eldritch-woods-jolt-elapsed");woodsJoltUntil=0;
}
function syncWoodsHit(cv,entries,at){
  // The newest actually seen hit wins; unrelated held tokens do not restart it.
  const entry=[...entries].sort((a,b)=>(woodsImpactAt(tokenFlags(b.source).woodsFingers?.motion)??0)-(woodsImpactAt(tokenFlags(a.source).woodsFingers?.motion)??0))[0];
  const motion=entry&&tokenFlags(entry.source).woodsFingers?.motion,impactAt=woodsImpactAt(motion),stamp=impactAt??motion?.start;
  const key=entry?[cv.scene.id??"",entry.source.id,entry.target.id,stamp??0].join(":"):"preview";
  if(woodsJoltUntil&&at>=woodsJoltUntil)clearWoodsJolt();
  if(key===woodsVisualKey)return;woodsVisualKey=key;clearWoodsJolt();
  const elapsed=previewKind==="woodsFingers"&&!entry?0:Number.isFinite(stamp)?Math.min(4000,Math.max(0,at-stamp)):4000;
  overlay.style.setProperty("--eldritch-strike-elapsed",-elapsed+"ms");
  const veil=overlay.querySelector(".eldritch-screen-veil");veil?.classList.remove("eldritch-woods-hit");if(veil){void veil.offsetWidth;veil.classList.add("eldritch-woods-hit");}
  // Unknown/legacy timestamps are visual holds only. A reload or selection of
  // an old grip cannot create a fresh jolt, even if the hold is persistent.
  if(!entry||!Number.isFinite(impactAt)||at<impactAt||at-impactAt>=WOODS_JOLT_MS||seenWoodsJolts.has(key))return;
  seenWoodsJolts.add(key);while(seenWoodsJolts.size>128)seenWoodsJolts.delete(seenWoodsJolts.values().next().value);
  if(reducedHaze()||!warpedCanvas)return;
  warpedCanvas.style.setProperty("--eldritch-woods-jolt-elapsed",-(at-impactAt)+"ms");woodsJoltUntil=impactAt+WOODS_JOLT_MS;
  void warpedCanvas.offsetWidth;warpedCanvas.classList.add("eldritch-canvas-woods-jolt");
}
function syncWindows(cv,entries){
  if(!holes)return;const w=overlay.clientWidth||innerWidth,h=overlay.clientHeight||innerHeight;
  const windows=[...new Map(entries.map(({target})=>[target.id,target])).values()].map(t=>screenWindow(cv,t,w,h)).filter(Boolean);
  if(!windows.length)windows.push({x:w/2,y:h/2,rx:Math.max(95,w*.12),ry:Math.max(95,h*.16)});
  holes.replaceChildren(...windows.map(({x,y,rx,ry})=>svg("ellipse",{cx:x,cy:y,rx,ry,fill:"url(#eldritch-hand-feather)"})));
}
export function refreshScreenEffects(){
  const cv=globalThis.canvas,user=globalThis.game?.user;if(!canvasActive||!cv?.ready||!cv.scene||!user||!globalThis.document?.body){removeOverlay();if(gmButtons.size||clearPicker)clearGMButtons();return;}
  if(sceneRef!==cv.scene){sceneRef=cv.scene;stopPreviewTimer();removeOverlay();clearGMButtons();}
  const at=now(),targets=user.isGM?gmTargets(cv):heldScreenTokens(cv,user),raw=activeScreenTargets(cv,user,at,targets),active=visibleEffects(cv,raw,at,targets);
  if(user.isGM)renderGMButtons(cv,raw,active,targets);else if(gmButtons.size||clearPicker)clearGMButtons();
  const focused=user.isGM?focusEffects(active,gmPreviewTarget(cv)):active;
  const next=previewKind&&user.isGM?previewKind:preferredScreenKind(focused);
  if(next!==kind||!overlay?.isConnected){removeOverlay();if(next)makeOverlay(next);}
  if(next){if(next==="drowned")syncDrownedRefraction(cv);const entries=focused.get(next)??[];shownSources=new Set(entries.filter(e=>!e.residual).map(({source})=>source.id));if(next==="burrower")syncWindows(cv,entries);if(next==="woodsFingers")syncWoodsHit(cv,entries,at);if(next==="braizer"){const hit=entries[0]?.event;overlay.style.setProperty("--eldritch-braizer-elapsed",-(hit?Math.max(0,at-hit.at):0)+"ms");}if(["carrionWitness","braizer","drowned"].includes(next)){overlay.style.opacity=String(entries.length?Math.max(...entries.map(e=>e.strength??1)):1);overlay.classList.toggle("eldritch-screen-residual",entries.length>0&&entries.every(e=>e.residual));}}
}
Hooks.on("eldritchCarrionCaw",id=>{
  if(kind!=="carrionWitness"||!shownSources.has(id))return;
  overlay?.classList.remove("eldritch-caw-pulse");warpedCanvas?.classList.remove("eldritch-canvas-pulse");
  if(overlay){void overlay.offsetWidth;overlay.classList.add("eldritch-caw-pulse");}warpedCanvas?.classList.add("eldritch-canvas-pulse");
});
export function previewScreenEffect(next){if(!globalThis.game?.user?.isGM||!KINDS.includes(next)||!canvasActive||!globalThis.canvas?.ready)return false;stopPreviewTimer();previewKind=next;refreshScreenEffects();previewTimer=setTimeout(stopScreenPreview,3500);return true;}
function clearEffects(){canvasActive=false;clearGMButtons();if(timer!==undefined){clearInterval(timer);timer=undefined;}stopPreviewTimer();removeOverlay();sceneRef=undefined;}
Hooks.on("canvasReady",()=>{clearEffects();canvasActive=true;sceneRef=globalThis.canvas?.scene;refreshScreenEffects();if(globalThis.document?.body)timer=setInterval(refreshScreenEffects,120);});
Hooks.on("canvasTearDown",clearEffects);Hooks.on("canvasInit",clearEffects);
for(const hook of ["updateToken","deleteToken","createToken","updateScene","updateActor","updateUser","controlToken","refreshToken","canvasPan"])Hooks.on(hook,refreshScreenEffects);