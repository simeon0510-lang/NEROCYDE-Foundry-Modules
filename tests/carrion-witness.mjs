import assert from "node:assert/strict";
const hooks=new Map(), once=new Map(), opts=new Map();
globalThis.Hooks={
  on(name,fn){hooks.set(name,[...(hooks.get(name)??[]),fn]);},
  once(name,fn){once.set(name,[...(once.get(name)??[]),fn]);}
};
const ID="true-eldritch-horror-entities";
let time=1000;
const scene={grid:{size:100,distance:2},tokens:{contents:[],get(id){return this.contents.find(t=>t.id===id);},has(id){return Boolean(this.get(id));}},
  async createEmbeddedDocuments(type,rows){assert.equal(type,"Token");assert.equal(rows[0].actorId,null);assert(!("system" in rows[0]));return rows;},
  async update(patch){for(const [key,value] of Object.entries(patch)){let obj=this;const keys=key.split(".");for(const k of keys.slice(0,-1))obj=obj[k]??={};obj[keys.at(-1)]=value;}}};
function token(id,x,y,state,kind="carrionWitness") {
  return {id,name:id,parent:scene,level:"one",hidden:false,x,y,flags:state?{[ID]:{[kind]:state}}:{},
    object:{center:{x,y}},getCenterPoint(){return {x:this.x,y:this.y};},
    async update(patch){for(const [key,value] of Object.entries(patch)){const keys=key.split(".");let obj=this;for(const k of keys.slice(0,-1))obj=obj[k]??={};obj[keys.at(-1)]=value;}return this;},
    // These getters prove the bird never touches a character schema or actor data.
    get actor(){throw new Error("Foreign Actor schema unexpectedly accessed");},
    move(){throw new Error("Carrion Witness must not move tokens mechanically");}
  };
}
const gm={id:"gm",name:"GM",role:4,isGM:true,active:true}, playerUser={id:"p",name:"Player",isGM:false,active:true};
globalThis.game={
 user:gm,users:{contents:[gm,playerUser],activeGM:gm},time:{get serverTime(){return time;}},i18n:{localize:k=>k},
 settings:{registerMenu(id,key,value){opts.set(key,value);}},keybindings:{register(){}},modules:new Map([[ID,{}]]),
 system:{id:"foreign-v14-system"},get actors(){throw Error("No Actor dependencies");}
};
globalThis.canvas={scene,ready:true,level:{id:"one"},tokens:{placeables:[]}};
globalThis.CONST={TOKEN_DISPLAY_MODES:{NONE:0}};
class App{render(){this.rendered=true;return this;}}
globalThis.foundry={applications:{api:{ApplicationV2:App,HandlebarsApplicationMixin:Base=>Base}}};
const logic=await import("../modules/true-eldritch-horror-entities/scripts/carrion-logic.mjs");
const mob=await import("../modules/true-eldritch-horror-entities/scripts/carrion-witness.mjs");
const ranges=await import("../modules/true-eldritch-horror-entities/scripts/creature-ranges.mjs");
const filter=await import("../modules/true-eldritch-horror-entities/scripts/target-filter.mjs");
const braizer=await import("../modules/true-eldritch-horror-entities/scripts/braizer-logic.mjs");
const initial={...logic.carrionSettings(),phase:"absent",startedAt:time,targetId:null,aggroActive:false,aggroAt:null,emptySince:null,controllerId:"gm"};
const bird=token("bird",0,0,{...initial}), target=token("player",600,0), second=token("npc",800,0);
const other=token("monster",20,0,{reach:4},"woodsFingers"), spirit=token("braizer",30,0,{reach:3},"braizer"), another=token("other-bird",40,0,{...initial});
scene.tokens.contents=[bird,target,second,other,spirit,another];
const get=()=>logic.carrionState(bird);
assert.deepEqual(logic.carrionSettings({presence:2,aggro:5,screechAudio:"../evil.mp3",screechVolume:101}),{...logic.carrionSettings(),presence:2,aggro:2,screechVolume:100});
const spawned=await mob.spawnCarrion({x:100,y:100});
assert.equal(spawned.actorId,null);assert.equal(spawned.alpha,0);assert.equal(spawned.flags[ID].carrionWitness.phase,"absent");
assert.equal(spawned.x+spawned.width*50,100.5); // integer coordinate quantization
assert(braizer.isHorror(bird));assert(!logic.carrionEligible(bird,other));assert(!logic.carrionEligible(bird,spirit));assert(!logic.carrionEligible(bird,another));
assert.deepEqual(filter.targetFilterOptions(scene).map(row=>row.id),["npc","player"]);
assert.equal(ranges.sceneRanges(scene,"one").filter(r=>r.tokenId==="bird").length,2);
assert.deepEqual(ranges.sceneRanges(scene,"one").filter(r=>r.tokenId==="bird").map(r=>[r.kind,r.radius]),[["presence",500],["aggro",200]]);
await mob.advanceCarrion(bird);assert.equal(get().phase,"absent");
target.x=450;await mob.advanceCarrion(bird);assert.equal(get().phase,"landing");assert.equal(get().targetId,"player");assert.equal(get().aggroActive,false);assert.equal(get().bodyHeading,Math.PI/2);
// A saved perched bird from before bodyHeading is initialized on its next scan.
const oldBird=token("old-bird",0,0,{...initial,phase:"perched",startedAt:time,bodyHeading:null});
assert.equal(logic.nextCarrionState(oldBird,[target],time).bodyHeading,Math.PI/2);
assert.equal(logic.carrionFlightPose(get(),time,100).y,240);
time+=1500;await mob.advanceCarrion(bird);assert.equal(get().phase,"perched");assert.equal(get().aggroActive,false);
target.x=0;target.y=-190;await mob.advanceCarrion(bird);assert.equal(get().phase,"perched");assert.equal(get().aggroActive,true);assert.equal(get().aggroAt,time);assert.equal(get().bodyHeading,0);target.x=190;target.y=0;
assert.equal(logic.nextGaze(0,0),0);assert(Math.abs(logic.nextGaze(Math.PI-0.01,-Math.PI+0.01,1)-(Math.PI+0.01))<1e-9);assert.equal(logic.headTwist,undefined);
const listeners=[{level:"one",point:{x:100,y:0}}];assert(Math.abs(logic.carrionSoundGain(bird,listeners)-0.56)<1e-9);
assert.equal(logic.carrionSoundGain(bird,[{level:"two",point:{x:0,y:0}}]),0);
assert.equal(logic.carrionSoundGain(bird,[{level:"one",point:{x:500,y:0}}]),0);
assert.equal(logic.carrionCue(get()),logic.CARRION_AUDIO);
assert.equal(logic.carrionCue(get(),false),"");assert.equal(logic.carrionCues(get()).length,2);assert.deepEqual(logic.carrionSoundTargets([bird],listeners,true).get(bird.id).paths,logic.CARRION_AUDIO_VARIANTS);
second.x=80;await mob.advanceCarrion(bird);assert.equal(get().targetId,"npc");
second.x=700;target.x=400;await mob.advanceCarrion(bird);assert.equal(get().phase,"perched");assert.equal(get().aggroActive,false);assert.equal(logic.carrionSoundGain(bird,listeners),0);
target.x=600;await mob.advanceCarrion(bird);assert.equal(get().emptySince,time);assert.equal(get().phase,"perched");
time+=1999;await mob.advanceCarrion(bird);assert.equal(get().phase,"perched");
time+=1;await mob.advanceCarrion(bird);assert.equal(get().phase,"departing");assert.equal(get().aggroActive,false);
time+=1999;await mob.advanceCarrion(bird);assert.equal(get().phase,"departing");
time+=1;await mob.advanceCarrion(bird);assert.equal(get().phase,"absent");
console.log("PASS: presence and aggro, exactly two zones, nearest player, delay, flight state, no attack or token movement, shortest-arc gaze without spin and spatial alarm");

target.x=100;await mob.advanceCarrion(bird);time+=1500;await mob.advanceCarrion(bird);assert(get().aggroActive);
await filter.setExcludedTargets(scene,[target.id,bird.id]);assert(filter.isTargetExcluded(bird,target));assert(!filter.isTargetExcluded(bird,bird));
assert.equal(logic.carrionSoundGain(bird,listeners),0);await mob.advanceCarrion(bird);assert(!get().aggroActive);
await filter.setExcludedTargets(scene,[]);await mob.advanceCarrion(bird);assert(get().aggroActive);
await mob.applyCarrionSettings(bird,{screechEnabled:false,screechAudio:"custom/bird.ogg",screechVolume:0});
assert.equal(logic.carrionCue(get()),"");assert.equal(logic.carrionSoundGain(bird,listeners),0);
await mob.applyCarrionSettings(bird,{screechEnabled:true,screechVolume:40,armed:false});
await mob.advanceCarrion(bird);assert.equal(get().phase,"departing");assert(!get().aggroActive);
assert.equal(logic.carrionCue(get()),"custom/bird.ogg");
target.hidden=true;target.level="two";assert(!logic.carrionEligible(bird,target));
const north=token("north",0,-100);assert.equal(logic.headingFor(bird,north),0);
assert(Math.abs(logic.nextGaze(Math.PI-0.01,-Math.PI+0.01,1)-(Math.PI+0.01))<1e-9);
const mcp={id:"mcp",name:"Laplas MCP",isGM:true,active:true};
assert.equal(logic.carrionController({controllerId:"mcp"},[gm,mcp],mcp),"gm");
game.user=playerUser;assert.equal(await mob.spawnCarrion({x:0,y:0}),null);assert.equal(await mob.applyCarrionSettings(bird,{aggro:1}),false);assert(!mob.previewCarrionCue({}));game.user=gm;
console.log("PASS: scene filter immediately suppresses active alarm, optional custom audio and mute, disarm, hidden/level filtering, GM control");

const fields={carrionScreech:{type:"text",value:"custom/cry.ogg"},carrionVolume:{type:"range",valueAsNumber:44}};
let sound;
globalThis.Audio=class{constructor(src){this.src=src;sound=this;}addEventListener(){}play(){return Promise.resolve();}pause(){this.paused=true;}removeAttribute(){}load(){}};
const element={querySelector(q){return fields[q.match(/name="([^"]+)"/)?.[1]]??null;}};
assert(mob.previewCarrionCue(element));assert.equal(sound.src,"custom/cry.ogg");assert.equal(sound.volume,0.44);
fields.carrionVolume.valueAsNumber=15;mob.syncCarrionPreviewVolume(element);assert.equal(sound.volume,0.15);mob.stopCarrionPreview();assert(sound.paused);
fields.carrionWingLanding={type:"text",value:"custom/landing.ogg"};fields.carrionWingLandingVolume={type:"range",valueAsNumber:63};
fields.carrionWingTakeoff={type:"text",value:"custom/takeoff.ogg"};fields.carrionWingTakeoffVolume={type:"range",valueAsNumber:51};
assert(mob.previewCarrionCue(element,"landing"));assert.equal(sound.src,"custom/landing.ogg");assert.equal(sound.volume,.63);
fields.carrionWingLandingVolume.valueAsNumber=18;mob.syncCarrionPreviewVolume(element);assert.equal(sound.volume,.18);
assert(mob.previewCarrionCue(element,"departing"));assert.equal(sound.src,"custom/takeoff.ogg");assert.equal(sound.volume,.51);mob.stopCarrionPreview();assert(sound.paused);
assert(mob.CARRION_FIELDS.includes("carrionWingRadius")&&mob.CARRION_FIELDS.includes("carrionWingLandingEnabled")&&mob.CARRION_FIELDS.includes("carrionWingTakeoffEnabled"));
assert(mob.CARRION_FIELDS.includes("carrionPresence")&&mob.CARRION_FIELDS.includes("carrionAggro")&&mob.CARRION_FIELDS.includes("carrionScreechEnabled"));
console.log("PASS: GM preview, live volume and stop");

await import("../modules/true-eldritch-horror-entities/scripts/woods-fingers.mjs");
for(const fn of once.get("init")??[])fn();
const app=new (opts.get("monsterLibrary").type)();
const context=await app._prepareContext();assert(context.monsters.some(m=>m.id==="carrion-witness"));
app.monster=context.monsters.find(m=>m.id==="carrion-witness");
const carrionCtx=await app._prepareContext();assert(carrionCtx.entities.some(e=>e.id==="bird"));assert.equal(carrionCtx.presence,10);
assert(game.modules.get(ID).api.creatureLibrary.list(scene).some(e=>e.id==="bird"));
const fakeTokenClass=class {constructor(document){this.document=document;this.layer={active:true};} _onClickLeft2(){this.sheetOpened=true;} _canControl(){return true;} control(){return true;}};
globalThis.CONFIG={Token:{objectClass:fakeTokenClass},Canvas:{layers:{tokens:{layerClass:class{}}}}};
for(const fn of once.get("setup")??[])fn();
game.user=playerUser;const object=new fakeTokenClass(bird);assert.equal(object._canControl(playerUser),false);assert.equal(object.control(),false);assert.equal(object._onClickLeft2({stopPropagation(){}}),false);assert(!object.sheetOpened);
game.user=gm;assert.equal(object._onClickLeft2({stopPropagation(){}}),false);assert(!object.sheetOpened);
console.log("PASS: actual module menu lists Carrion Witness, actorless creature list, GM settings open instead of character sheet, players cannot select.");

// Actual updateToken hook reacts to server document coordinates, not stale Pixi position.
scene.tokens.contents=[bird,target];
await filter.setExcludedTargets(scene,[]);
Object.assign(bird.flags[ID].carrionWitness,initial,{armed:true,phase:"absent",controllerId:"gm",startedAt:time});
Object.assign(target,{x:600,y:0,hidden:false,level:"one"});
target.object.center={x:600,y:0};
for(const fn of hooks.get("updateToken")??[])fn(target,{x:600});
await new Promise(r=>setTimeout(r,0));assert.equal(get().phase,"absent");
target.x=450;
for(const fn of hooks.get("updateToken")??[])fn(target,{x:450});
await new Promise(r=>setTimeout(r,0));assert.equal(get().phase,"landing");assert.equal(get().targetId,"player");
time+=1500;
for(const fn of hooks.get("updateToken")??[])fn(target,{});
await new Promise(r=>setTimeout(r,0));assert.equal(get().phase,"perched");
target.x=100;
for(const fn of hooks.get("updateToken")??[])fn(target,{x:100});
await new Promise(r=>setTimeout(r,0));assert(get().aggroActive);
await filter.setExcludedTargets(scene,[target.id]);
for(const fn of hooks.get("updateScene")??[])fn(scene,{flags:{[ID]:{excludedTargets:[target.id]}}});
await new Promise(r=>setTimeout(r,0));assert(!get().aggroActive);assert.equal(get().targetId,null);
console.log("PASS: actual Foundry updateToken and updateScene hooks react immediately to movement and target filters, even with stale visual coordinates.");
