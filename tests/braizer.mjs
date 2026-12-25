import assert from "node:assert/strict";
const hooks=new Map();globalThis.Hooks={once(){},on(name,fn){hooks.set(name,[...(hooks.get(name)??[]),fn]);}};
const ID="true-eldritch-horror-entities";let time=1000;
const scene={grid:{size:100,distance:2},tokens:{contents:[],get(id){return this.contents.find(t=>t.id===id);}},async createEmbeddedDocuments(type,arr){assert.equal(type,"Token");assert.equal(arr[0].actorId,null);assert(!("system" in arr[0]));return arr;}};
function token(id,x,y,state){return {id,name:id,parent:scene,level:"one",hidden:false,x,y,elevation:0,flags:state?{[ID]:{braizer:state}}:{},object:{center:{x,y},checkCollision:()=>false},getCenterPoint(data){return data?{x:data.x,y:data.y}:{x:this.x,y:this.y};},async update(patch){for(const [key,value] of Object.entries(patch)){const keys=key.split(".");let dest=this;for(const k of keys.slice(0,-1))dest=dest[k]??={};dest[keys.at(-1)]=value;}return this;},async move(position,opts){assert.equal(opts.animate,false);assert.equal(opts.pan,false);this.x=position.x;this.y=position.y;this.object.center={x:this.x,y:this.y};return true;}};}
const initial={reach:3,lightRadius:2,armed:true,phase:"idle",startedAt:1000};const spirit=token("spirit",0,0,{...initial}), player=token("player",140,0), outside=token("outside",151,0), other=token("other",60,0,{...initial});scene.tokens.contents=[spirit,player,outside,other];const deleted=[];scene.flags={};scene.update=async patch=>{for(const [key,value]of Object.entries(patch)){const keys=key.split(".");let o=scene;for(const k of keys.slice(0,-1))o=o[k]??={};o[keys.at(-1)]=value;}return scene;};scene.deleteEmbeddedDocuments=async(type,ids)=>{assert.equal(type,"Token");assert.deepEqual(ids,["spirit"]);assert(scene.flags[ID].braizerImpacts.some(e=>e.sourceId==="spirit"));deleted.push(...ids);scene.tokens.contents=scene.tokens.contents.filter(t=>!ids.includes(t.id));};
globalThis.game={user:{isGM:true,id:"gm"},users:{activeGM:{id:"gm"}},time:{get serverTime(){return time;}},i18n:{localize:k=>k}};globalThis.canvas={scene,ready:true,level:{id:"one"},tokens:{placeables:[]}};globalThis.CONST={TOKEN_DISPLAY_MODES:{NONE:0}};globalThis.ui={notifications:{info(){}}};
const logic=await import("../modules/true-eldritch-horror-entities/scripts/braizer-logic.mjs");const mob=await import("../modules/true-eldritch-horror-entities/scripts/braizer.mjs");
const get=()=>spirit.flags[ID].braizer;
assert(logic.targetAllowed(spirit,player));assert(!logic.targetAllowed(spirit,outside));assert(!logic.targetAllowed(spirit,other));assert.equal(logic.nearestBraizerTarget(spirit,scene.tokens.contents),player);
const spawned=await mob.spawnBraizer({x:100,y:100});assert.equal(spawned.actorId,null);assert(spawned.light.dim>0);assert.equal(spawned.flags[ID].braizer.phase,"idle");
await mob.advanceBraizer(spirit);assert.equal(get().phase,"dash");assert.equal(get().targetId,"player");assert(mob.isBraizerStunned(player));assert.equal(spirit.x,0);
assert.equal(logic.dashPosition(get(),time,{x:0,y:0}).x,0);
assert(logic.dashPosition(get(),time+170,{x:0,y:0}).x>0);
time+=170;await mob.advanceBraizer(spirit);assert.equal(get().phase,"dash");
time+=170;await mob.advanceBraizer(spirit);assert.equal(scene.tokens.get("spirit"),undefined);assert.deepEqual(deleted,["spirit"]);assert(!mob.isBraizerStunned(player));assert(scene.tokens.get("player"));const hit=logic.braizerImpacts(scene,time)[0];assert.equal(hit.targetId,"player");assert.equal(hit.point.x,140);assert.equal(hit.at,time);assert.equal(logic.braizerScreenStrength(hit,time+2000),1);assert.equal(logic.braizerScreenStrength(hit,time+2900),.5);assert.equal(logic.braizerScreenStrength(hit,time+3800),0);assert.equal(logic.braizerImpacts(scene,time+3800).length,0);
await mob.advanceBraizer(spirit);assert.deepEqual(deleted,["spirit"]);assert.equal(logic.braizerImpacts(scene,time).length,1);
time+=4000;assert(!mob.isBraizerStunned(player));scene.tokens.contents.push(spirit);
await mob.resetBraizer(spirit);assert.equal(get().phase,"idle");assert(spirit.light.dim>0);await mob.applyBraizerSettings(spirit,{armed:false,reach:1,lightRadius:1,flightAudio:"local/cry.ogg",impactAudio:"https://example.com/a.wav"});assert.equal(get().armed,false);assert.equal(get().flightAudio,"local/cry.ogg");assert.equal(get().impactAudio,"");await mob.advanceBraizer(spirit);assert.equal(get().phase,"idle");
console.log("PASS: actorless spirit, no system data, proximity range, other horrors excluded, consumed source, durable collision event, automatic screen fade, reset and optional local audio settings");

const render=await import("../modules/true-eldritch-horror-entities/scripts/braizer-video.mjs");
assert.equal(render.loopBlend(0,4),0);
assert.equal(render.loopBlend(3,4),0);
assert(Math.abs(render.loopBlend(3.86,4)-0.5)<1e-9);
assert.equal(render.loopBlend(4,4),1);
assert.equal(render.loopBlend(NaN,4),0);
console.log("PASS: end of video fades into the initial frame without a hard reset");

assert.equal(logic.braizerCue({}, "flight"),logic.BRAIZER_AUDIO_DEFAULTS.flight);
assert.equal(logic.braizerCue({}, "burst"),logic.BRAIZER_AUDIO_DEFAULTS.impact);
assert.equal(logic.braizerCue({flightEnabled:false,flightAudio:"custom/a.ogg"},"flight"),"");
assert.equal(logic.braizerCue({impactEnabled:false,impactAudio:"custom/b.ogg"},"burst"),"");
assert.equal(logic.braizerCue({flightEnabled:false},"burst"),logic.BRAIZER_AUDIO_DEFAULTS.impact);
assert.equal(logic.braizerCue({impactEnabled:false},"flight"),logic.BRAIZER_AUDIO_DEFAULTS.flight);
assert.equal(logic.braizerCue({flightAudio:"custom/cry.ogg"},"flight"),"custom/cry.ogg");
assert.equal(logic.braizerCue({impactAudio:"https://invalid.example/sfx.mp3"},"burst"),logic.BRAIZER_AUDIO_DEFAULTS.impact);
assert.equal(logic.braizerCue({},"flight",{flightAvailable:false}),"");
assert(mob.BRAIZER_FIELDS.includes("braizerFlightEnabled") && mob.BRAIZER_FIELDS.includes("braizerImpactEnabled"));
await mob.applyBraizerSettings(spirit,{flightEnabled:false,impactEnabled:true});
assert.equal(get().flightEnabled,false);assert.equal(get().impactEnabled,true);
console.log("PASS: independent sound toggles, custom override, safe defaults, unavailable assets, persistent settings");

assert.equal(logic.braizerCueVolume({}, "flight"),0.45);
assert.equal(logic.braizerCueVolume({flightVolume:0,impactVolume:100},"flight"),0);
assert.equal(logic.braizerCueVolume({flightVolume:0,impactVolume:100},"burst"),1);
assert.equal(logic.volumePercent(-20),0);assert.equal(logic.volumePercent(200),100);
assert.equal(logic.volumePercent(NaN),70);
await mob.applyBraizerSettings(spirit,{flightVolume:23,impactVolume:86});
assert.equal(get().flightVolume,23);assert.equal(get().impactVolume,86);
assert(mob.BRAIZER_FIELDS.includes("braizerFlightVolume")&&mob.BRAIZER_FIELDS.includes("braizerImpactVolume"));
const values={braizerFlight:{value:"custom/cry.ogg"},braizerImpact:{value:"custom/explode.ogg"},braizerFlightVolume:{valueAsNumber:42},braizerImpactVolume:{valueAsNumber:75}};
const element={querySelector(name){return values[name.match(/name=([^\]]+)/)?.[1]]??null;}};
let current;
globalThis.Audio=class{constructor(src){this.src=src;current=this;}addEventListener(){}play(){return Promise.resolve();}pause(){this.paused=true;}removeAttribute(){}load(){}};
assert(mob.previewBraizerCue(element,"flight"));assert.equal(current.src,"custom/cry.ogg");assert.equal(current.volume,0.42);
const cry=current;assert(mob.previewBraizerCue(element,"impact"));assert(cry.paused);assert.equal(current.src,"custom/explode.ogg");assert.equal(current.volume,0.75);
values.braizerImpactVolume.valueAsNumber=15;mob.syncBraizerPreviewVolume(element,"impact");assert.equal(current.volume,0.15);
mob.stopBraizerPreview();assert(current.paused);
game.user.isGM=false;assert(!mob.previewBraizerCue(element,"flight"));game.user.isGM=true;
console.log("PASS: independent audio levels, persistent sliders, GM-only local playback, stop and live preview volume");

const spatial=await import("../modules/true-eldritch-horror-entities/scripts/braizer-flight-audio.mjs");
const emitter=token("sound",0,0,{phase:"idle",flightEnabled:true,flightVolume:60,soundRadius:10});
assert.equal(logic.braizerSettings({}).soundRadius,10);
assert.equal(spatial.flightGain(emitter,[{level:"one",point:{x:0,y:0}}]),0.6);
assert(Math.abs(spatial.flightGain(emitter,[{level:"one",point:{x:250,y:0}}])-0.3)<1e-9);
assert.equal(spatial.flightGain(emitter,[{level:"one",point:{x:500,y:0}}]),0);
assert.equal(spatial.flightGain(emitter,[{level:"other",point:{x:0,y:0}}]),0);
assert.equal(logic.braizerCue({},"charge"),"");
emitter.flags[ID].braizer.phase="spent";assert.equal(spatial.flightGain(emitter,[{level:"one",point:{x:0,y:0}}]),0);
emitter.flags[ID].braizer.phase="idle";emitter.flags[ID].braizer.flightEnabled=false;assert.equal(spatial.flightGain(emitter,[{level:"one",point:{x:0,y:0}}]),0);
const created=[];const manager=spatial.createFlightAudioManager(src=>{const audio={src,playing:false,async load(){},async play(options){this.options=options;this.playing=true;},async fade(v){this.volume=v;},async stop(){this.playing=false;}};created.push(audio);return audio;});
manager.sync(new Map([["flight.mp3",0.4]]));await new Promise(r=>setTimeout(r,0));assert.equal(created[0].options.loop,true);assert.equal(created[0].options.volume,0.4);
manager.sync(new Map([["flight.mp3",0.2]]));assert.equal(created.length,1);assert.equal(created[0].volume,0.2);
manager.sync(new Map());assert.equal(created[0].playing,false);manager.clear();
console.log("PASS: sound follows listener distance, radius boundary, same level, no screams, loop and stop");

const autoUser={id:"mcp",name:"Laplas MCP",isGM:true,active:true},human={id:"gm",name:"Gamemaster",isGM:true,active:true};
assert.equal(logic.automationGMId([autoUser,human],autoUser),"gm");
assert.equal(logic.automationGMId([autoUser],autoUser),"mcp");
assert.equal(logic.automationGMId([autoUser,{...human,active:false}],autoUser),"mcp");
console.log("PASS: human GM takes priority, visible rush interpolates before token movement, fire light attenuation 1");

assert.equal(logic.controllerFor({controllerId:"gm"},[autoUser,human],autoUser),"gm");assert.equal(logic.controllerFor({controllerId:"mcp"},[autoUser,human],autoUser),"gm");
console.log("PASS: controlled GM and immediate transition into dash on entry");

// Exercise actual module updateToken event, not just the exported state transition.
scene.tokens.has=function(id){return this.contents.some(t=>t.id===id)};
scene.tokens.contents=[spirit,player];
spirit.x=0;spirit.y=0;spirit.object.center={x:0,y:0};
spirit.flags[ID].braizer={phase:"idle",armed:true,reach:3,controllerId:"gm",startedAt:time};
player.x=180;player.y=0;player.object.center={x:180,y:0};
for(const listener of hooks.get("updateToken")??[])listener(player,{x:180});
await new Promise(r=>setTimeout(r,0));assert.equal(get().phase,"idle");
player.x=100; // server document changed; Pixi still drawing last position
for(const listener of hooks.get("updateToken")??[])listener(player,{x:100});
await new Promise(r=>setTimeout(r,0));
assert.equal(get().phase,"dash");assert(Math.abs(get().destination.x-150)<=1);assert(Math.abs(player.x-150)<=1);assert(mob.isBraizerStunned(player));time=get().stunUntil+1;assert(!mob.isBraizerStunned(player));
console.log("PASS: actual updateToken hook starts rush at the new document position, even with stale renderer coordinates");

console.log("PASS: target is immobilized immediately on entry, fast crossing stops at the boundary, release after burst or safety deadline");

const filter=await import("../modules/true-eldritch-horror-entities/scripts/target-filter.mjs");
scene.flags={};scene.update=async patch=>{for(const [key,value] of Object.entries(patch)){const keys=key.split(".");let obj=scene;for(const k of keys.slice(0,-1))obj=obj[k]??={};obj[keys.at(-1)]=value;}return scene;};
scene.tokens.contents=[spirit,player,other];
assert.deepEqual(filter.targetFilterOptions(spirit).map(x=>x.id),["player"]);
await filter.setExcludedTargets(spirit,[player.id,other.id,"missing",player.id]);
assert.deepEqual([...filter.excludedTargetIds(spirit)],[player.id]);
assert(filter.isTargetExcluded(spirit,player));assert(filter.isTargetExcluded(other,player));
assert(!logic.targetAllowed(spirit,player));assert(!logic.targetAllowed(other,player));
assert(!logic.braizerStunActive(spirit,player,time));
game.user.isGM=false;assert.equal(await filter.setExcludedTargets(spirit,[]),false);game.user.isGM=true;
await filter.setExcludedTargets(spirit,[]);assert(!filter.isTargetExcluded(spirit,player));
console.log("PASS: scene-wide target filters, ordinary scene tokens only, GM write guard, exclusion releases stun");

const otherScene={tokens:{contents:[]},flags:{[ID]:{excludedTargets:[]}}};
const cloneSource={...spirit,parent:otherScene},cloneTarget={...player,parent:otherScene};otherScene.tokens.contents=[cloneSource,cloneTarget];
await filter.setExcludedTargets(scene,[player.id]);assert(filter.isTargetExcluded(spirit,player));assert(!filter.isTargetExcluded(cloneSource,cloneTarget));
spirit.flags[ID].braizer={phase:"dash",armed:true,reach:3,controllerId:"gm",targetId:player.id,stunUntil:time+1000,startedAt:time,origin:{x:0,y:0},destination:{x:100,y:0}};
assert(!mob.isBraizerStunned(player));await mob.advanceBraizer(spirit);assert.equal(get().phase,"idle");assert.equal(get().targetId,null);
await filter.setExcludedTargets(scene,[]);assert(!filter.isTargetExcluded(other,player));
const newer=token("new",0,0,{phase:"idle",armed:true});scene.tokens.contents.push(newer);
await filter.setExcludedTargets(scene,[player.id]);assert(filter.isTargetExcluded(newer,player));
console.log("PASS: immediate scene-wide update, existing and future creatures, isolated scenes, cancels ongoing dash");
