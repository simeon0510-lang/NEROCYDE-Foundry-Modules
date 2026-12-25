import assert from "node:assert/strict";
const hooks=new Map(),once=new Map(),menus=new Map();
globalThis.Hooks={on(name,fn){hooks.set(name,[...(hooks.get(name)??[]),fn]);},once(name,fn){once.set(name,[...(once.get(name)??[]),fn]);}};
const ID="true-eldritch-horror-entities";let time=1000;
const scene={grid:{size:100,distance:2,units:"m"},tokens:{contents:[],get(id){return this.contents.find(t=>t.id===id);},has(id){return Boolean(this.get(id));}},
 async createEmbeddedDocuments(type,rows){assert.equal(type,"Token");assert.equal(rows[0].actorId,null);assert(!("system" in rows[0]));return rows;},
 async update(patch){for(const [key,value]of Object.entries(patch)){const keys=key.split(".");let obj=this;for(const k of keys.slice(0,-1))obj=obj[k]??={};obj[keys.at(-1)]=value;}}};
function token(id,x,y,state,kind="drowned"){
 return {id,name:id,x,y,parent:scene,level:"ground",hidden:false,flags:state?{[ID]:{[kind]:state}}:{},
 object:{center:{x,y}},getCenterPoint(){return {x:this.x,y:this.y};},
 async update(patch){for(const [key,value]of Object.entries(patch)){const keys=key.split(".");let obj=this;for(const k of keys.slice(0,-1))obj=obj[k]??={};obj[keys.at(-1)]=value;}return this;},
 get actor(){throw Error("Foreign Actor data must not be accessed");},move(pos){assert.equal(pos.action,"displace");this.x=pos.x;this.y=pos.y;this.moveCalls=(this.moveCalls??0)+1;return Promise.resolve();}};
}
const gm={id:"gm",name:"GM",isGM:true,active:true,role:4},playerUser={id:"p",name:"Player",isGM:false,active:true};
globalThis.game={user:gm,users:{contents:[gm,playerUser],activeGM:gm},time:{get serverTime(){return time;}},i18n:{localize:k=>k},
 settings:{registerMenu(id,key,value){menus.set(key,value);}},keybindings:{register(){}},modules:new Map([[ID,{}]]),
 system:{id:"foreign-v14-system"},get actors(){throw Error("Actor dependency");}};
globalThis.canvas={scene,ready:true,level:{id:"ground"},tokens:{placeables:[]}};
globalThis.CONST={TOKEN_DISPLAY_MODES:{NONE:0}};
class App{render(){this.rendered=true;return this;}}
globalThis.foundry={applications:{api:{ApplicationV2:App,HandlebarsApplicationMixin:Base=>Base}}};
const logic=await import("../modules/true-eldritch-horror-entities/scripts/drowned-logic.mjs");
const mob=await import("../modules/true-eldritch-horror-entities/scripts/drowned.mjs");
const ranges=await import("../modules/true-eldritch-horror-entities/scripts/creature-ranges.mjs");
const filter=await import("../modules/true-eldritch-horror-entities/scripts/target-filter.mjs");
const braizer=await import("../modules/true-eldritch-horror-entities/scripts/braizer-logic.mjs");
const initial={...logic.drownedSettings(),phase:"bubbling",startedAt:time,emergeFrom:0,poseFrom:0,poseAt:time,targetId:null,heading:null,controllerId:"gm"};
const hand=token("drowned",0,0,{...initial}),p=token("player",450,0),other=token("other",600,0),
 woods=token("woods",30,0,{reach:4},"woodsFingers"),b=token("braizer",30,0,{reach:3},"braizer"),c=token("carrion",40,0,{presence:5},"carrionWitness"),d=token("other-drowned",20,0,{...initial});
scene.tokens.contents=[hand,p,other,woods,b,c,d];
const get=()=>logic.drownedState(hand);
assert.equal(get().presence,8);assert.equal(get().aggro,3);assert.equal(get().stunSeconds,undefined);assert(get().stunEnabled);assert.equal(get().soundRadius,12.8);assert.equal(logic.drownedSettings({presence:8,soundRadius:3}).soundRadius,8.5);
assert.equal(logic.drownedSettings({presence:2,aggro:7}).aggro,2);
assert.equal(logic.drownedSettings({bubbleAudio:"../unsafe.ogg"}).bubbleAudio,"");
const spawned=await mob.spawnDrowned({x:100,y:100});
assert.equal(spawned.actorId,null);assert.equal(spawned.alpha,0);assert.equal(spawned.flags[ID].drowned.phase,"bubbling");
assert(!("light"in spawned)&&!spawned.sight.enabled);
assert(braizer.isHorror(hand));for(const creature of [woods,b,c,d])assert(!logic.drownedEligible(hand,creature));
assert.deepEqual(filter.targetFilterOptions(scene).map(x=>x.id),["other","player"]);
assert.deepEqual(ranges.sceneRanges(scene,"ground").filter(r=>r.tokenId===hand.id).map(r=>[r.kind,r.radius]),[["sound",640],["presence",400],["aggro",150]]);
const listeners=[{level:"ground",point:{x:450,y:0}}];
assert(logic.drownedBubbleGain(hand,listeners)>0);
assert.equal(logic.drownedBubbleGain(hand,[{level:"upper",point:{x:0,y:0}}]),0);
assert.equal(logic.drownedBubbleGain(hand,[{level:"ground",point:{x:640,y:0}}]),0);
assert.equal(logic.drownedCue(get()),logic.DROWNED_AUDIO);assert.equal(logic.drownedGazeCue(get()),logic.DROWNED_GAZE_AUDIO);assert.equal(logic.drownedGazeCue({gazeEnabled:false}),"");assert.equal(logic.drownedGazeCue({gazeAudio:"custom/lure.ogg"},false),"custom/lure.ogg");assert.equal(logic.drownedGazeGain(hand,listeners),0);
assert(Math.abs(logic.drownedBubbleGain(hand,[{level:"ground",point:{x:520,y:0}}])-.225)<1e-8);
assert.equal(logic.drownedBubbleGain(hand,[{level:"ground",point:{x:400,y:0}},{level:"upper",point:{x:0,y:0}}]),.45);
assert.equal(logic.drownedBubbleGain(hand,[{level:"ground",point:{x:500,y:0}},{level:"ground",point:{x:400,y:0}}]),.45);
// An outer sound-ring listener never triggers Presence; only the eligible token does.
assert.equal(logic.nextDrownedState(hand,[p,other],time),null);
await mob.applyDrownedSettings(hand,{soundRadius:20});assert.equal(get().soundRadius,20);
assert.equal(ranges.sceneRanges(scene,"ground").find(r=>r.tokenId===hand.id&&r.kind==="sound").radius,1000);
assert(logic.drownedBubbleGain(hand,[{level:"ground",point:{x:850,y:0}}])>0);
await mob.applyDrownedSettings(hand,{soundRadius:12.8});
await mob.advanceDrowned(hand);assert.equal(get().phase,"bubbling");
p.x=350;assert.equal(logic.drownedBubbleGain(hand,listeners),0);await mob.advanceDrowned(hand);
assert.equal(get().phase,"rising");assert.equal(get().targetId,"player");assert.equal(get().heading,Math.PI/2);
time+=750;assert.equal(logic.drownedEmergence(get(),time),.5);assert.equal(logic.drownedGlowTarget(hand,scene.tokens.contents),null);
p.x=500;await mob.advanceDrowned(hand);assert.equal(get().phase,"sinking");assert.equal(logic.drownedEmergence(get(),time),.5);
time+=700;const partial=logic.drownedEmergence(get(),time);
p.x=350;await mob.advanceDrowned(hand);assert.equal(get().phase,"rising");assert.equal(logic.drownedEmergence(get(),time),partial);
time+=1500;await mob.advanceDrowned(hand);assert.equal(get().phase,"low");assert.equal(logic.drownedEmergence(get(),time),1);assert.equal(logic.drownedRaise(get(),time),0);assert(!logic.drownedGlowTarget(hand,scene.tokens.contents));
p.x=120;await mob.advanceDrowned(hand);assert.equal(get().phase,"raised");assert.equal(logic.drownedGlowTarget(hand,scene.tokens.contents),p);assert(logic.drownedStunActive(hand,p,time));const firstHold=get().aggroStuns.find(v=>v.id===p.id).enteredAt;
time+=325;assert(Math.abs(logic.drownedRaise(get(),time)-.5)<1e-9);const halfGaze=logic.drownedGazeGain(hand,[{level:"ground",point:{x:120,y:0}}]);assert(halfGaze>0&&halfGaze<.45);assert.equal(logic.drownedGazeGain(hand,[{level:"upper",point:{x:120,y:0}}]),0);
other.x=65;assert.equal(logic.drownedGlowTarget(hand,scene.tokens.contents),other);await mob.advanceDrowned(hand);assert.equal(get().targetId,"other");assert(logic.drownedStunActive(hand,p,time));assert(logic.drownedStunActive(hand,other,time));assert.equal(get().aggroStuns.find(v=>v.id===p.id).enteredAt,firstHold);
assert.equal(logic.drownedHeading(hand,other),Math.PI/2);assert(Math.abs(logic.drownedGaze(Math.PI-.01,-Math.PI+.01,1)-(Math.PI+.01))<1e-9);
p.x=350;other.x=500;assert.equal(logic.drownedGlowTarget(hand,scene.tokens.contents),null);assert(logic.drownedStunActive(hand,p,time));await mob.advanceDrowned(hand);assert.equal(get().aggroStuns.length,2);assert.equal(get().phase,"low");assert(await mob.releaseDrownedStun(hand,p.id));assert(await mob.releaseDrownedStun(hand,other.id));assert.equal(get().aggroStuns.length,0);assert.equal(logic.drownedRaise(get(),time),.5);
time+=650;assert.equal(logic.drownedRaise(get(),time),0);assert.equal(logic.drownedGazeGain(hand,listeners),0);
console.log("PASS: two gameplay radii plus independent outer sound radius, bubbling until Presence, reversible emergence, low hand, raised Aggro pose and shortest-arc eye direction, lower and extinguish immediately.");

p.x=100;await mob.advanceDrowned(hand);assert(logic.drownedGlowTarget(hand,scene.tokens.contents));
await filter.setExcludedTargets(scene,[p.id,hand.id]);assert(filter.isTargetExcluded(hand,p));assert(!logic.drownedStunActive(hand,p,time));assert(!filter.isTargetExcluded(hand,hand));assert.equal(logic.drownedGlowTarget(hand,scene.tokens.contents),null);
await mob.advanceDrowned(hand);assert.equal(get().phase,"sinking");assert.equal(logic.drownedBubbleGain(hand,listeners),0);
time+=1400;await mob.advanceDrowned(hand);assert.equal(get().phase,"bubbling");assert(logic.drownedBubbleGain(hand,listeners)>0);
await filter.setExcludedTargets(scene,[]);await mob.advanceDrowned(hand);assert.equal(get().phase,"rising");await mob.applyDrownedSettings(hand,{armed:false,bubbleEnabled:false,visibleWhileWaiting:false});await mob.advanceDrowned(hand);assert.equal(get().phase,"sinking");
assert.equal(logic.drownedCue(get()),"");assert.equal(logic.drownedBubbleGain(hand,listeners),0);
await mob.applyDrownedSettings(hand,{bubbleEnabled:true,bubbleAudio:"custom/water.ogg",bubbleVolume:22,glowEnabled:false});
assert.equal(logic.drownedCue(get()),"custom/water.ogg");assert.equal(get().bubbleVolume,22);assert(!get().visibleWhileWaiting);assert(!get().glowEnabled);
assert.equal(logic.drownedGlowTarget(hand,scene.tokens.contents),null);
p.hidden=true;assert(!logic.drownedEligible(hand,p));p.hidden=false;p.level="upper";assert(!logic.drownedEligible(hand,p));p.level="ground";
game.user=playerUser;assert.equal(await mob.spawnDrowned({x:5,y:5}),null);assert.equal(await mob.applyDrownedSettings(hand,{presence:1}),false);assert(!mob.previewDrownedCue({}));game.user=gm;
console.log("PASS: shared filter immediately suppresses glow and triggers retreat, mute/custom/visibility toggles, hidden and level exclusion, GM-only settings.");

let sound;
globalThis.Audio=class{constructor(path){this.src=path;sound=this;}addEventListener(){}play(){return Promise.resolve();}pause(){this.paused=true;}removeAttribute(){}load(){}};
const values={drownedSoundRadius:{type:"number",valueAsNumber:18},drownedBubble:{type:"text",value:"custom/water.ogg"},drownedVolume:{type:"range",valueAsNumber:44}};
assert(mob.DROWNED_FIELDS.includes("drownedSoundRadius")&&mob.DROWNED_FIELDS.includes("drownedStunEnabled"));
const element={querySelector(q){return values[q.match(/name="([^"]+)"/)?.[1]]??null;}};
assert.equal(mob.readDrownedForm(element).soundRadius,18);await mob.applyDrownedSettings(hand,mob.readDrownedForm(element));assert.equal(get().soundRadius,18);
assert(mob.previewDrownedCue(element));assert.equal(sound.src,"custom/water.ogg");assert.equal(sound.volume,.44);
values.drownedVolume.valueAsNumber=15;mob.syncDrownedPreviewVolume(element);assert.equal(sound.volume,.15);mob.stopDrownedPreview();assert(sound.paused);
values.drownedGaze={type:"text",value:"custom/gaze.ogg"};values.drownedGazeVolume={type:"range",valueAsNumber:33};assert(mob.previewDrownedCue(element,"gaze"));assert.equal(sound.src,"custom/gaze.ogg");assert.equal(sound.volume,.33);values.drownedGazeVolume.valueAsNumber=18;mob.syncDrownedPreviewVolume(element);assert.equal(sound.volume,.18);mob.stopDrownedPreview();assert(sound.paused);
console.log("PASS: GM preview, live volume and stop.");

await import("../modules/true-eldritch-horror-entities/scripts/woods-fingers.mjs");
for(const fn of once.get("init")??[])fn();
const app=new (menus.get("monsterLibrary").type)();const context=await app._prepareContext();
assert(context.monsters.some(m=>m.id==="the-drowned"));
app.monster=context.monsters.find(m=>m.id==="the-drowned");const ctx=await app._prepareContext();assert(ctx.entities.some(e=>e.id==="drowned"));assert.equal(ctx.presence,8);assert.equal(ctx.soundRadius,18);
assert(game.modules.get(ID).api.creatureLibrary.list(scene).some(e=>e.id==="drowned"));
class FakeToken{constructor(doc){this.document=doc;this.layer={active:true};} _onClickLeft2(){this.sheetOpened=true;} _canControl(){return true;} control(){return true;}}
globalThis.CONFIG={Token:{objectClass:FakeToken},Canvas:{layers:{tokens:{layerClass:class{}}}}};
for(const fn of once.get("setup")??[])fn();
const object=new FakeToken(hand);game.user=playerUser;assert.equal(object._canControl(playerUser),false);assert.equal(object.control(),false);assert.equal(object._onClickLeft2({stopPropagation(){}}),false);assert(!object.sheetOpened);
game.user=gm;assert.equal(object._onClickLeft2({stopPropagation(){}}),false);assert(!object.sheetOpened);await new Promise(r=>setTimeout(r,0));
console.log("PASS: actual monster menu, actorless list, GM settings double click, players cannot select.");

scene.tokens.contents=[hand,p];Object.assign(hand.flags[ID].drowned,initial,{armed:true,phase:"bubbling",controllerId:"gm",startedAt:time});
Object.assign(p,{x:600,y:0,hidden:false,level:"ground"});p.object.center={x:600,y:0};
for(const fn of hooks.get("updateToken")??[])fn(p,{x:600});
await new Promise(r=>setTimeout(r,0));assert.equal(get().phase,"bubbling");
p.x=350;for(const fn of hooks.get("updateToken")??[])fn(p,{x:350});
await new Promise(r=>setTimeout(r,0));assert.equal(get().phase,"rising");
time+=1500;for(const fn of hooks.get("updateToken")??[])fn(p,{});await new Promise(r=>setTimeout(r,0));assert.equal(get().phase,"low");
p.x=100;for(const fn of hooks.get("updateToken")??[])fn(p,{x:100});await new Promise(r=>setTimeout(r,0));assert.equal(get().phase,"raised");
const api=game.modules.get(ID).api;assert(api.isStunned(p));assert((hooks.get("preMoveToken")??[]).some(fn=>fn(p)===false));
const enteredAt=get().aggroStuns.find(v=>v.id===p.id).enteredAt;time+=300000;assert(api.isStunned(p));await mob.advanceDrowned(hand);assert.equal(get().aggroStuns.find(v=>v.id===p.id).enteredAt,enteredAt);
// GM release is persistent within the same encounter and cannot be done by players.
game.user=playerUser;assert.equal(await mob.releaseDrownedStun(hand,p.id,enteredAt),false);game.user=gm;
assert.equal(await mob.releaseDrownedStun(hand,p.id,enteredAt-1),false);assert(await mob.releaseDrownedStun(hand,p.id,enteredAt));assert(!api.isStunned(p));await mob.advanceDrowned(hand);assert(!api.isStunned(p));
assert(!(hooks.get("preMoveToken")??[]).some(fn=>fn(p)===false));
// Exit red, enter again, and get exactly one new persistent hold.
p.x=300;await mob.advanceDrowned(hand);assert(!get().aggroStuns.length);p.x=100;await mob.advanceDrowned(hand);assert(api.isStunned(p));assert(get().aggroStuns[0].enteredAt>enteredAt);
// A GM displacement out of red/Presence does not clear a persistent hold.
p.x=650;await mob.advanceDrowned(hand);assert(api.isStunned(p));time+=5000;await mob.advanceDrowned(hand);assert(api.isStunned(p));assert(await mob.releaseDrownedStun(hand,p.id));assert(!api.isStunned(p));p.x=100;await mob.advanceDrowned(hand);assert(api.isStunned(p));
await mob.applyDrownedSettings(hand,{stunEnabled:false});assert(!api.isStunned(p));await mob.applyDrownedSettings(hand,{stunEnabled:true});await mob.advanceDrowned(hand);
await filter.setExcludedTargets(scene,[p.id]);for(const fn of hooks.get("updateScene")??[])fn(scene,{flags:{[ID]:{excludedTargets:[p.id]}}});
await new Promise(r=>setTimeout(r,0));assert.equal(get().phase,"sinking");
assert.equal(game.modules.get(ID).api.isStunned(p),false);
// Crossing the red circle in one movement catches the first contact, not the far endpoint.
await filter.setExcludedTargets(scene,[]);Object.assign(hand.flags[ID].drowned,initial,{phase:"low",startedAt:time,aggroStuns:[]});
p.x=350;for(const fn of hooks.get("updateToken")??[])fn(p,{x:350});await new Promise(r=>setTimeout(r,0));
p.x=-350;for(const fn of hooks.get("updateToken")??[])fn(p,{x:-350});await new Promise(r=>setTimeout(r,0));assert(api.isStunned(p));assert(p.x>=148&&p.x<=150);assert(p.moveCalls>0);
// Distinguish several simultaneous source locks; releasing an illusion never
// releases another Drowned or the Woods Fingers contact.
scene.tokens.contents=[hand,p,d,woods];p.object.center={x:p.x,y:p.y};d.flags[ID].drowned={...initial,phase:"raised",aggroStuns:[{id:p.id,held:true,inside:true,enteredAt:time}]};
woods.flags[ID].woodsFingers={reach:4,innerReach:3,armed:true,motion:{mode:"grip",targetId:p.id,from:{x:0,y:0},to:{x:30,y:0}}};
assert.equal(logic.drownedReleaseSlot(hand,p,scene.tokens.contents,time),1);assert.equal(logic.drownedReleaseSlot(d,p,scene.tokens.contents,time),2);
assert(await mob.releaseDrownedStun(hand,p.id));assert(!logic.drownedStunActive(hand,p,time));assert(logic.drownedStunActive(d,p,time));assert(api.isStunned(p));
assert.equal(logic.drownedReleaseSlot(d,p,scene.tokens.contents,time),1);assert(await mob.releaseDrownedStun(d,p.id));assert(!logic.drownedStunActive(d,p,time));assert(api.isStunned(p));
woods.flags[ID].woodsFingers.motion={mode:"hide"};assert(!api.isStunned(p));
console.log("PASS: actual movement/filter hooks react even with stale Pixi positions, movement-only persistent stun with explicit GM release/rearm, no damage or actor data.");
