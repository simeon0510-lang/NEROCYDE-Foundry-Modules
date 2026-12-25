import { CARRION_ID as ID, CARRION_TITLE as TITLE, CARRION_AUDIO_VARIANTS, CARRION_WINGS, carrionWingCue, carrionWingTargets, carrionState, carrionMatches, carrionSettings, carrionCenter, nearestCarrionTarget, carrionProgress, carrionPhaseDuration, carrionController, nextCarrionState, carrionCues, carrionSoundTargets, carrionFlightPose, headingFor, nextGaze } from "./carrion-logic.mjs";
import { registerRangeProvider } from "./creature-ranges.mjs";
import { withEntityOperation } from "./entity-settings.mjs";
import { targetFilterChanged } from "./target-filter.mjs";
import { gameListeners } from "./braizer-flight-audio.mjs";
import { createCarrionWingManager } from "./carrion-wing-audio.mjs";
import { createCarrionCawManager } from "./carrion-caw-audio.mjs";
import { createCarrionClip } from "./carrion-video.mjs";
import { volumePercent } from "./braizer-logic.mjs";

const ROOT = `modules/${ID}`, ART = `${ROOT}/assets/carrion-witness.png`, IDLE = `${ROOT}/assets/carrion-idle.png`;
const CLIPS = Object.freeze({ landing:`${ROOT}/assets/carrion-landing.webm`, departing:`${ROOT}/assets/carrion-takeoff.webm` });
// Hand-traced central head/neck regions in the actual source pixel spaces.
// The inverse body hole never reaches either folded or skeletal wing. A small
// overlap of opaque neck feathers keeps the joint filled at every head angle.
const HEAD_GEOMETRY=Object.freeze({
  folded:{
    pixels:640,pivot:[320,215],protect:[[0,230,306,410],[334,230,306,410]],headProtect:[[0,235,294,405],[346,235,294,405]],
    head:[[286,145],[354,145],[354,215],[348,225],[342,231],[337,242],[328,247],[320,249],[312,247],[303,242],[298,231],[292,225],[286,215]],
    hole:[[290,145],[350,145],[350,211],[344,218],[337,222],[303,222],[296,218],[290,211]]
  },
  aggro:{
    pixels:1024,pivot:[512,280],protect:[[0,250,414,774],[610,250,414,774]],
    head:[[414,0],[610,0],[610,281],[599,296],[582,309],[561,322],[536,327],[512,329],[488,327],[463,322],[441,309],[424,297],[414,281]],
    hole:[[420,0],[608,0],[608,284],[582,294],[552,300],[472,300],[441,294],[420,284]]
  }
});
const headMaskTextures=new WeakMap();
function featheredHeadMasks(geometry){
  let masks=headMaskTextures.get(geometry);
  if(masks)return masks;
  function build(points,inverse){
    const surface=document.createElement("canvas");
    surface.width=surface.height=geometry.pixels;
    const ctx=surface.getContext("2d");
    ctx.fillStyle="#fff";
    if(inverse){ctx.fillRect(0,0,surface.width,surface.height);ctx.globalCompositeOperation="destination-out";}
    // Only the central neck seam needs feathering; the polygon bounds are
    // outside the actual head silhouette and clear of both wings.
    ctx.filter="blur("+Math.max(2,geometry.pixels/230)+"px)";
    ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.fill();
    // Hard protection for mapped wing regions, even against the feather blur.
    ctx.filter="none";ctx.globalCompositeOperation=inverse?"source-over":"destination-out";
    for(const rectangle of inverse?geometry.protect:(geometry.headProtect??geometry.protect))ctx.fillRect(...rectangle);
    return PIXI.Texture.from(surface);
  }
  masks={body:build(geometry.hole,true),head:build(geometry.head,false)};
  headMaskTextures.set(geometry,masks);
  return masks;
}
const instances = new Map(), pending = new Set();
let sceneRef, texture, idleTexture, textureRequest, idleTextureRequest, timer, audioManager, wingManager, preview, previewKind, lastAudio = 0;
let availability = { landing:false, departing:false, sound:[],wings:[],wingsReady:false };
const now = () => game.time?.serverTime ?? Date.now();
const isGM = () => Boolean(globalThis.game?.user?.isGM);
const prefix = `flags.${ID}.carrionWitness`;
const activeGM = token => isGM() && carrionController(carrionState(token), game.users?.contents ?? [], game.users?.activeGM) === game.user.id;
const loc = key => game.i18n.localize(`Eldritch.Carrion.${key}`);
const sceneTokens = scene => scene?.tokens?.contents ?? [];
export { carrionMatches };
export const CARRION = {
  id:"carrion-witness", name:TITLE, description:"Eldritch.Carrion.Description",
  template:`${ROOT}/templates/carrion-witness.hbs`, matches:carrionMatches,
};
registerRangeProvider(CARRION.id, token => {
  if (!carrionMatches(token)) return null;
  const {presence,aggro} = carrionSettings(carrionState(token));
  return {zones:[{reach:presence,color:0xffa43a,kind:"presence"},{reach:aggro,color:0xe65a65,kind:"aggro"}]};
});
function write(token, patch) {
  return token.update(Object.fromEntries(Object.entries(patch).map(([key,value]) => [`${prefix}.${key}`,value])));
}
export async function spawnCarrion(point) {
  if (!isGM() || !canvas.ready) return null;
  const scene = canvas.scene, size = scene.grid.size * 0.65, settings = carrionSettings();
  const [token] = await scene.createEmbeddedDocuments("Token", [{
    name:TITLE, actorId:null, x:Math.round(point.x-size/2), y:Math.round(point.y-size/2),
    width:0.65, height:0.65, level:canvas.level.id, alpha:0,
    texture:{src:ART}, displayName:CONST.TOKEN_DISPLAY_MODES.NONE, displayBars:CONST.TOKEN_DISPLAY_MODES.NONE,
    sight:{enabled:false},
    flags:{[ID]:{carrionWitness:{...settings,phase:"absent",startedAt:now(),targetId:null,aggroActive:false,aggroAt:null,bodyHeading:null,emptySince:null,controllerId:game.user.id}}}
  }]);
  return token;
}
export async function advanceCarrion(token, candidates = sceneTokens(token?.parent), at = now()) {
  if (!isGM() || !carrionMatches(token) || token.parent !== canvas.scene || token.hidden) return false;
  const patch = nextCarrionState(token, candidates, at);
  if (patch) await write(token, patch);
  return Boolean(patch);
}
function scan() {
  if (!isGM() || !globalThis.canvas?.ready) return;
  const tokens = sceneTokens(canvas.scene);
  for (const token of tokens) {
    if (!carrionMatches(token) || !activeGM(token) || !token.object || token.hidden || token.level !== canvas.level?.id || pending.has(token)) continue;
    pending.add(token);
    void withEntityOperation(token, () => advanceCarrion(token)).catch(error => console.warn(TITLE+" behavior",error)).finally(()=>pending.delete(token));
  }
}
export function applyCarrionSettings(token, values) {
  return withEntityOperation(token, async()=>{
    const state = carrionState(token);
    if (!isGM() || !state || token.parent !== canvas.scene) return false;
    const patch = carrionSettings({...state, ...Object.fromEntries(Object.entries(values).filter(([,value]) => value !== undefined))});
    if (Object.entries(patch).some(([key,val])=>state[key]!==val)||state.controllerId!==game.user.id)
      await write(token,{...patch,controllerId:game.user.id});
    return true;
  }).then(ok=>{if(ok)scan();return ok;});
}
export function claimCarrionController(token) {
  if (!isGM() || !carrionMatches(token) || token.parent!==canvas.scene) return Promise.resolve(false);
  return withEntityOperation(token,async()=>{
    if(carrionState(token).controllerId!==game.user.id) await write(token,{controllerId:game.user.id});
    return true;
  }).then(ok=>{scan();return ok;});
}
const fields = {
  carrionPresence:"presence", carrionAggro:"aggro", carrionArmed:"armed", carrionScreenEffects:"screenEffects", carrionSize:"size",
  carrionLanding:"landingSeconds", carrionTakeoff:"takeoffSeconds", carrionLeaveDelay:"leaveDelay",
  carrionScreechEnabled:"screechEnabled", carrionScreech:"screechAudio", carrionVolume:"screechVolume",
  carrionWingLandingEnabled:"wingLandingEnabled",carrionWingLanding:"wingLandingAudio",carrionWingLandingVolume:"wingLandingVolume",
  carrionWingTakeoffEnabled:"wingTakeoffEnabled",carrionWingTakeoff:"wingTakeoffAudio",carrionWingTakeoffVolume:"wingTakeoffVolume",carrionWingRadius:"wingRadius"
};
export const CARRION_FIELDS = Object.keys(fields);
export function readCarrionForm(element) {
  return Object.fromEntries(Object.entries(fields).map(([name,key])=>{
    const field=element?.querySelector(`[name="${name}"]`);
    return [key,field?.type==="checkbox"?field.checked:field?.type==="text"?field.value:field?.valueAsNumber];
  }));
}
export function writeCarrionForm(element, settings) {
  for (const [name,key] of Object.entries(fields)) {
    const field=element?.querySelector(`[name="${name}"]`);
    if (!field) continue;
    if (field.type==="checkbox") field.checked=settings[key]; else field.value=settings[key];
    if (name==="carrionAggro") field.max=settings.presence;
  }
  const output=element?.querySelector("[data-carrion-volume]");
  if(output)output.textContent=`${settings.screechVolume}%`;
  for(const [kind,key]of [["landing","wingLandingVolume"],["departing","wingTakeoffVolume"]]){const out=element?.querySelector(`[data-carrion-wing-volume="${kind}"]`);if(out)out.textContent=`${settings[key]}%`;}
}
export function carrionContext(token) {
  const state=carrionState(token);
  return {...carrionSettings(state),phaseLabel:`Eldritch.Carrion.Phase.${state?.phase??"absent"}`};
}
export function stopCarrionPreview() {
  const old = preview; preview=undefined;previewKind=undefined;
  if (old) { old.pause();old.removeAttribute("src");old.load(); }
}
export function previewCarrionCue(element,kind="alarm") {
  if (!isGM()) return false;
  stopCarrionPreview();
  const values = {...readCarrionForm(element),screechEnabled:true,wingLandingEnabled:true,wingTakeoffEnabled:true};
  const cues=kind==="alarm"?carrionCues(values,availability.sound):[carrionWingCue(values,kind,availability.wings)],src=cues[Math.floor(Math.random()*cues.length)];
  const fail=()=>{const status=element?.querySelector("[data-settings-status]");if(status)status.textContent=loc("SoundUnavailable");};
  if(!src){fail();return false;}
  const sound=new Audio(src);preview=sound;previewKind=kind;
  const settings=carrionSettings(values);sound.volume=(kind==="landing"?settings.wingLandingVolume:kind==="departing"?settings.wingTakeoffVolume:settings.screechVolume)/100;
  sound.addEventListener("ended",()=>{if(preview===sound)stopCarrionPreview();},{once:true});
  sound.addEventListener("error",()=>{if(preview===sound){stopCarrionPreview();fail();}},{once:true});
  void sound.play().catch(()=>{if(preview===sound){stopCarrionPreview();fail();}});
  return true;
}
export function syncCarrionPreviewVolume(element) {
  const volume=volumePercent(readCarrionForm(element).screechVolume,70),out=element?.querySelector("[data-carrion-volume]");
  if(out)out.textContent=`${volume}%`;
  const settings=carrionSettings(readCarrionForm(element));
  for(const [kind,key]of [["landing","wingLandingVolume"],["departing","wingTakeoffVolume"]]){const label=element?.querySelector(`[data-carrion-wing-volume="${kind}"]`);if(label)label.textContent=`${settings[key]}%`;}
  if(preview)preview.volume=(previewKind==="landing"?settings.wingLandingVolume:previewKind==="departing"?settings.wingTakeoffVolume:volume)/100;
}

// The selected landing point is the invisible actorless token's center. Flight
// animation is purely visual; no actor or unrelated token is moved.
export function buildCarrionVisual(token) {
  const container = new PIXI.Container();
  container.name = `${TITLE} | ${token.id}`; container.eventMode="none";
  container.sortLayer=canvas.primary.constructor.SORT_LAYERS.TOKENS+1;
  const marker = container.addChild(new PIXI.Graphics());
  const flight = container.addChild(new PIXI.Sprite(texture??PIXI.Texture.EMPTY));
  flight.anchor.set(0.5);
  const perched=container.addChild(new PIXI.Container());
  // Body and head are split by non-destructive masks on the approved transparent
  // PNG. Head pivots over the neck and can rotate through an entire revolution.
  const body=perched.addChild(new PIXI.Sprite(texture??PIXI.Texture.EMPTY));body.anchor.set(0.5);
  const bodyMask=perched.addChild(new PIXI.Sprite(PIXI.Texture.EMPTY));bodyMask.anchor.set(0.5);
  body.mask=bodyMask;
  const headGroup=perched.addChild(new PIXI.Container());
  const head=headGroup.addChild(new PIXI.Sprite(texture??PIXI.Texture.EMPTY));head.anchor.set(0.5);
  const headMask=headGroup.addChild(new PIXI.Sprite(PIXI.Texture.EMPTY));headMask.anchor.set(0.5);
  head.mask=headMask;
  canvas.primary.addChild(container);canvas.primary.sortDirty=true;
  return {container,marker,flight,perched,body,bodyMask,headGroup,head,headMask,gaze:0,clipKey:null,clip:null,disposed:false};
}
function stopClip(visual) {
  if(visual.clip&&visual.flight.texture===visual.clip.texture)visual.flight.texture=texture??PIXI.Texture.EMPTY;
  visual.clip?.destroy();visual.clip=null;visual.clipKey=null;
}
function setClip(visual,state) {
  const phase=state.phase,key=CLIPS[phase]&&availability[phase]?`${phase}/${state.startedAt}`:null;
  if(visual.clipKey===key)return;
  stopClip(visual);
  if(!key)return;
  visual.clipKey=key;
  void createCarrionClip(new URL(CLIPS[phase],document.baseURI).href).then(clip=>{
    if(visual.disposed||visual.clipKey!==key){clip.destroy();return;}
    visual.clip=clip;
  }).catch(error=>{if(visual.clipKey===key)console.warn(TITLE+" clip: static fallback",error);});
}
function destroyVisual(visual) {
  visual.disposed=true;stopClip(visual);
  if(!visual.container.destroyed)visual.container.destroy({children:true});
}
export function drawCarrionVisual(token,visual,at=now()) {
  const state=carrionState(token);
  if(!state)return;
  const settings=carrionSettings(state),phase=state.phase??"absent",g=token.parent.grid.size;
  const {container,marker,flight,perched,body,bodyMask,head,headGroup,headMask}=visual;
  const center=carrionCenter(token);if(!center)return;
  const bodyRotation=Number.isFinite(state.bodyHeading)?state.bodyHeading:(Number(token.rotation)||0)*Math.PI/180;
  container.position.set(center.x,center.y);container.rotation=bodyRotation;
  if(container.elevation!==token.elevation){container.elevation=token.elevation;canvas.primary.sortDirty=true;}
  const markerVisible=phase==="absent"&&isGM();
  container.visible=phase!=="absent"||markerVisible;
  marker.visible=markerVisible;flight.visible=false;perched.visible=false;
  if(markerVisible){
    if(visual.markerSize!==g){visual.markerSize=g;marker.clear().lineStyle(Math.max(1.5,g*0.015),0xe7b55a,0.8).beginFill(0x201713,0.6).drawCircle(0,0,g*0.115).endFill().moveTo(-g*0.07,0).lineTo(g*0.07,0).moveTo(0,-g*0.07).lineTo(0,g*0.07);}
    stopClip(visual);return;
  }
  if(phase==="absent"){stopClip(visual);return;}
  const size=g*settings.size;
  if(phase==="landing"||phase==="departing"){
    setClip(visual,state);
    visual.clip?.update(carrionProgress(state,at),carrionPhaseDuration(state));
    const source=visual.clip?.usable?visual.clip.texture:texture;
    if(!source)return;
    if(flight.texture!==source)flight.texture=source;
    const pose=carrionFlightPose(state,at,g);
    flight.position.set(pose.x,pose.y);
    // An unobtrusive fallback wing pulse if the animation isn't loaded yet.
    const flutter=visual.clip?.usable?1:0.94+0.13*Math.sin(at/65);
    const scale=visual.clip?.usable?1:0.69;
    flight.width=size*pose.scale*flutter*scale;flight.height=size*pose.scale*scale;
    flight.alpha=pose.alpha;flight.visible=true;
    return;
  }
  stopClip(visual);
  const resting=state.aggroActive?(texture??idleTexture):(idleTexture??texture);
  if(!resting)return;
  perched.visible=true;
  const folded=Boolean(idleTexture)&&resting===idleTexture,artSize=size*(folded?1:0.69);
  body.texture=resting;head.texture=resting;
  const geometry=folded?HEAD_GEOMETRY.folded:HEAD_GEOMETRY.aggro;
  if(visual.maskArt!==resting){
    visual.maskArt=resting;
    const masks=featheredHeadMasks(geometry);
    bodyMask.texture=masks.body;headMask.texture=masks.head;
  }
  const pivotX=artSize*(geometry.pivot[0]/geometry.pixels-.5),pivotY=artSize*(geometry.pivot[1]/geometry.pixels-.5);
  body.width=body.height=artSize;
  bodyMask.width=bodyMask.height=artSize;
  headGroup.position.set(pivotX,pivotY);
  head.width=head.height=artSize;head.position.set(-pivotX,-pivotY);
  headMask.width=headMask.height=artSize;headMask.position.set(-pivotX,-pivotY);
  const target=nearestCarrionTarget(token,sceneTokens(token.parent),settings.presence);
  const desired=target?headingFor(token,target,bodyRotation):0;
  visual.gaze=nextGaze(visual.gaze,desired,target?0.15:0.05);
  // Track the target through any angle by the shortest arc, never an automated full revolution.
  headGroup.rotation=visual.gaze+Math.sin(at/450)*0.055+(state.aggroActive?Math.sin(at/62)*0.035:0);
}
function updateAudio() {
  if (game.audio?.locked || !game.audio?.create) { audioManager?.clear();wingManager?.clear();return; }
  audioManager??=createCarrionCawManager(src=>game.audio.create({src,context:game.audio.environment,singleton:false}),{onCaw:id=>Hooks.callAll("eldritchCarrionCaw",id)});
  const tokens=[...instances.keys()].map(id=>canvas.scene?.tokens.get(id)).filter(Boolean);
  const listeners=gameListeners(canvas,game.user);audioManager.sync(carrionSoundTargets(tokens,listeners,availability.sound));
  if(availability.wingsReady){wingManager??=createCarrionWingManager(src=>game.audio.create({src,context:game.audio.environment,singleton:false}));wingManager.sync(carrionWingTargets(tokens,listeners,availability.wings,now()));}
}
function tick() {
  for (const [id, visual] of instances) {
    const token=canvas.scene?.tokens.get(id);
    if(token)try{drawCarrionVisual(token,visual)}catch(error){if(!visual.failed){visual.failed=true;console.warn(TITLE+" draw",error);}}
  }
  const time=performance.now();
  if(time-lastAudio>100){lastAudio=time;updateAudio();}
}
function clear() {
  if(timer){clearInterval(timer);timer=undefined;}
  for(const visual of instances.values())destroyVisual(visual);
  instances.clear();pending.clear();
  canvas.app?.ticker.remove(tick);audioManager?.clear();audioManager=undefined;wingManager?.clear();wingManager=undefined;sceneRef=undefined;
}
function sync(token) {
  if (!globalThis.canvas?.ready||token.parent!==canvas.scene) return;
  if(sceneRef!==canvas.scene){clear();sceneRef=canvas.scene;}
  const wanted=canvas.scene.tokens.has(token.id)&&carrionMatches(token)&&token.level===canvas.level?.id&&(!token.hidden||isGM());
  const existing=instances.get(token.id);
  if(wanted&&!existing&&canvas.app?.ticker&&canvas.primary){
    if(!instances.size)canvas.app.ticker.add(tick);
    instances.set(token.id,buildCarrionVisual(token));
  }else if(existing&&!wanted){
    destroyVisual(existing);instances.delete(token.id);
    if(!instances.size){canvas.app?.ticker.remove(tick);audioManager?.clear();wingManager?.clear();}
  }
}
Hooks.on("canvasReady",async()=>{
  const scene=canvas.scene;
  if(sceneRef!==scene){clear();sceneRef=scene;}
  const available=async path=>fetch(path,{method:"HEAD"}).then(r=>r.ok).catch(()=>false);
  const request=Promise.all([available(CLIPS.landing),available(CLIPS.departing),...CARRION_AUDIO_VARIANTS.map(available),...Object.values(CARRION_WINGS).map(available)]);
  textureRequest??=PIXI.Assets.load(new URL(ART,document.baseURI).href).catch(error=>{console.warn(TITLE+" art",error);return null;});
  idleTextureRequest??=PIXI.Assets.load(new URL(IDLE,document.baseURI).href).catch(()=>null);
  [texture,idleTexture]=await Promise.all([textureRequest,idleTextureRequest]);
  if(scene!==canvas.scene||!canvas.ready)return;
  sceneTokens(scene).forEach(sync);
  clearInterval(timer);timer=setInterval(scan,100);scan();
  const [landing,departing,...soundResults]=await request;
  if(scene===canvas.scene&&canvas.ready)availability={landing,departing,sound:CARRION_AUDIO_VARIANTS.filter((_,i)=>soundResults[i]),wings:Object.values(CARRION_WINGS).filter((_,i)=>soundResults[CARRION_AUDIO_VARIANTS.length+i]),wingsReady:true};
});
Hooks.on("canvasTearDown",()=>{stopCarrionPreview();clear();});
for(const hook of ["createToken","deleteToken","updateToken"])Hooks.on(hook,token=>{
  sync(token);scan();if(instances.size)updateAudio();
});
Hooks.on("updateScene",(scene,changes)=>{
  if(scene!==canvas.scene||!targetFilterChanged(changes))return;
  scan();if(instances.size)updateAudio();
});
