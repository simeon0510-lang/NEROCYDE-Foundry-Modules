import assert from "node:assert/strict";
const hooks = new Map();globalThis.Hooks={once(){},on(name,fn){hooks.set(name,[...hooks.get(name)??[],fn]);}};
Math.clamp??=(v,a,b)=>Math.min(b,Math.max(a,v));
const ID="true-eldritch-horror-entities";const origin={x:0,y:0};
const scene={grid:{size:100,distance:2},tokens:{contents:[],get(id){return this.contents.find(t=>t.id===id);},has(id){return Boolean(this.get(id));}}};
function token(id,x,y,woods){const t={id,parent:scene,level:"one",hidden:false,x,y,elevation:0,flags:woods?{[ID]:{woodsFingers:woods}}:{},movement:{state:"pending"},object:{center:{x,y},bounds:{contains:()=>true},checkCollision:()=>false},getCenterPoint(data){return data?{x:data.x,y:data.y}: {x:this.x,y:this.y};},async move(p){assert.equal(horror.isStunned(this),true,"stun is active before stop");this.x=p.x;this.y=p.y;this.object.center={x:p.x,y:p.y};this.movement.state="completed";return true;},async update(patch) { for(const [key,value] of Object.entries(patch)){const keys=key.split(".");let here=this;for(const k of keys.slice(0,-1))here=here[k]??={};here[keys.at(-1)]=value;}return this;},async setFlag(ns,k,v){const prev=this.flags[ns]?.[k]??{};this.flags[ns]??={};this.flags[ns][k]={...prev,...v,motion:v.motion?{...prev.motion,...v.motion}:prev.motion};return this;}};t.object.document=t;return t;}
const state={reach:4,innerReach:2,waitOutside:true,armed:true,spent:[],motion:{mode:"ambush",from:origin,to:origin,duration:0,start:1}};
const source=token("source",0,0,structuredClone(state)), player=token("player",150,0);scene.tokens.contents=[source,player];
globalThis.game={user:{id:"gm",isGM:true,targets:new Set()},users:{activeGM:{id:"gm"}},time:{serverTime:Date.now()},i18n:{localize:k=>k}};
globalThis.canvas={scene,ready:true,level:{id:"one"},tokens:{placeables:[source.object,player.object]}};
globalThis.CONFIG={Token:{movement:{actions:{teleport:{teleport:true},walk:{}}}}};globalThis.foundry={applications:{api:{ApplicationV2:class{},HandlebarsApplicationMixin:x=>x}}};globalThis.ui={notifications:{warn(){}}};
const zones=await import("../modules/true-eldritch-horror-entities/scripts/contact-zones.mjs");const ranges=await import("../modules/true-eldritch-horror-entities/scripts/creature-ranges.mjs");const horror=await import("../modules/true-eldritch-horror-entities/scripts/woods-fingers.mjs");
assert.deepEqual(zones.contactSettings({reach:4}),{reach:4,innerReach:2,waitOutside:true,visibleWhileWaiting:true,showSpawnShadow:false,screenEffects:true,contactReach:2});
assert.equal(zones.contactSettings({reach:4,innerReach:8}).innerReach,4);
assert.equal(zones.contactSettings({reach:4,innerReach:1,waitOutside:false}).contactReach,4);
const entry=zones.firstCircleEntry(origin,{x:-150,y:0},{x:150,y:0},100);assert(entry.x>=-100 && entry.x<-98);
assert.equal(zones.movementContact(origin,100,[{point:{x:-150,y:0},sameLevel:true},{point:{x:150,y:0},sameLevel:true,teleport:true}]),null);
let read=()=>source.flags[ID].woodsFingers;
await horror.advanceAmbush(source,read());assert.equal(read().motion.mode,"watch");assert.equal(horror.isStunned(player),false);assert.equal(ranges.sceneRanges(scene,"one").length,2);
await horror.applyReach(source,4,2,true,false);player.x=160;player.object.center={x:160,y:0};await horror.advanceAmbush(source,read());assert.equal(read().motion.mode,"watch");assert(read().motion.to.x > 0 && read().motion.to.x < 160*0.6);assert.equal(read().visibleWhileWaiting,false);
// The incoming move crosses the contact zone completely between frames. The game records
// the entry position and immediately stuns, then ends the route at that contact.
player.x=150;player.object.center={x:150,y:0};
horror.queueMovementContact(player,{origin:{x:-150,y:0,level:"one"},passed:{waypoints:[{x:150,y:0,level:"one",action:"walk"}]}});
await new Promise(resolve=>setTimeout(resolve,10));assert.equal(read().motion.mode,"capture");assert.equal(horror.isStunned(player),true);assert(Math.abs(player.x)<=100);
const capture=read().motion,impactAt=capture.start+zones.WOODS_STRIKE.impact,played=[];
game.audio={locked:false,environment:{},play(path,opts){played.push({path,opts});return Promise.resolve();}};
const visual={};assert.equal(zones.woodsImpactAt(capture),impactAt);
assert(!zones.woodsImpactOccurred(capture,impactAt-1));assert(zones.woodsImpactOccurred(capture,impactAt));
horror.syncStrikeImpact(source,capture,visual,capture.start);
horror.syncStrikeImpact(source,capture,visual,capture.start+zones.WOODS_STRIKE.windup);
horror.syncStrikeImpact(source,capture,visual,impactAt-1);
assert.deepEqual(played.map(x=>x.path.split("/").at(-1)),["woods-fingers-creak.wav","woods-fingers-swish.wav"]);
horror.syncStrikeImpact(source,capture,visual,impactAt);horror.syncStrikeImpact(source,capture,visual,impactAt+10);
assert.equal(played.filter(x=>x.path.endsWith("impact.mp3")).length,1);assert.equal(played.at(-1).opts.offset,0);assert.equal(visual.screenImpactKey,String(impactAt));
game.time.serverTime=capture.start+capture.duration;await horror.advanceAmbush(source,read());
assert.equal(read().motion.mode,"grip");assert.equal(read().motion.impactAt,impactAt);
horror.syncStrikeImpact(source,read().motion,visual,game.time.serverTime);horror.syncStrikeImpact(source,read().motion,{},game.time.serverTime);
assert.equal(played.filter(x=>x.path.endsWith("impact.mp3")).length,1);
horror.syncStrikeImpact(source,{mode:"grip",targetId:player.id,start:game.time.serverTime},{},game.time.serverTime);
assert.equal(played.filter(x=>x.path.endsWith("impact.mp3")).length,1,"legacy grip must not replay unknown impact");
console.log("PASS: real capture event stamps, shared visual/audio impact, exactly one approved strike sound, no replay after grip/reload.");
// Disable warning for this creature only and test full outer contact.
source.flags[ID].woodsFingers=structuredClone(state);player.x=150;player.object.center={x:150,y:0};player.movement.state="pending";
await horror.applyReach(source,4,2,false);assert.equal(ranges.sceneRanges(scene,"one").length,1);await horror.advanceAmbush(source,read());assert.equal(read().motion.mode,"capture");assert.equal(horror.isStunned(player),true);
// Outside both radii and through a blocked path it never starts the game capture.
source.flags[ID].woodsFingers=structuredClone(state);player.x=210;player.object.center={x:210,y:0};await horror.advanceAmbush(source,read());assert.equal(read().motion.mode,"ambush");
player.x=40;player.object.center={x:40,y:0};source.object.checkCollision=()=>true;await horror.advanceAmbush(source,read());assert.equal(read().motion.mode,"ambush");
console.log("PASS: defaults, colored zones, non-stunning outer warning, fast path entry, immediate stun before stopping movement, per-creature bypass, out-of-range and blocked cases");

for(const mode of ["watch","ambush"]){assert.equal(zones.waitingArtworkVisible({visibleWhileWaiting:false,motion:{mode}}),false);assert.equal(zones.waitingArtworkVisible({visibleWhileWaiting:true,motion:{mode}}),true);}
for(const mode of ["capture","strike","grip","extend"]){assert.equal(zones.waitingArtworkVisible({visibleWhileWaiting:false,motion:{mode}}),true);}
console.log("PASS: waiting artwork hidden for all viewers, visible on attack; radius overlay independent");

for(const mode of ["hide","ambush","watch","strike","capture","grip","extend"]){
  assert.equal(zones.spawnShadowVisible({motion:{mode}}),false,"legacy entities must default to no shadow");
  assert.equal(zones.spawnShadowVisible({showSpawnShadow:false,motion:{mode}}),false);
  assert.equal(zones.spawnShadowVisible({showSpawnShadow:true,visibleWhileWaiting:true,motion:{mode}}),true);
  assert.equal(zones.spawnShadowVisible({showSpawnShadow:true,motion:{mode}},true),false,"native hidden entity cannot reveal shadow");
}
assert.equal(zones.spawnShadowVisible({showSpawnShadow:true,visibleWhileWaiting:false,motion:{mode:"watch"}}),false);
assert.equal(zones.spawnShadowVisible({showSpawnShadow:true,visibleWhileWaiting:false,motion:{mode:"strike"}}),true);
console.log("PASS: spawn shadow is strictly opt-in for every pose, never overrides hidden waiting or hidden token state");
