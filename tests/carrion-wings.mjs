import assert from "node:assert/strict";
import {createCarrionWingManager} from "../modules/true-eldritch-horror-entities/scripts/carrion-wing-audio.mjs";
globalThis.Hooks={on(){},once(){}}; const logic=await import("../modules/true-eldritch-horror-entities/scripts/carrion-logic.mjs");
const ID=logic.CARRION_ID,scene={grid:{size:100,distance:2},tokens:{contents:[]}},phase={phase:"landing",startedAt:1000};
const bird={id:"bird",parent:scene,level:"one",hidden:false,flags:{[ID]:{carrionWitness:phase}},getCenterPoint(){return {x:0,y:0};}};
const target={id:"target",name:"target",parent:scene,level:"one",hidden:false,flags:{},x:300,getCenterPoint(){return {x:this.x,y:0};}};
scene.tokens.contents=[bird,target];const listeners=[{level:"one",point:{x:300,y:0}}];
assert.equal(logic.carrionSettings({}).wingLandingEnabled,true);assert.equal(logic.carrionSettings({}).wingTakeoffEnabled,true);
assert.equal(logic.carrionSettings({wingRadius:0,wingLandingVolume:140}).wingRadius,.5);assert.equal(logic.carrionSettings({wingLandingVolume:140}).wingLandingVolume,100);
assert.equal(logic.carrionWingCue(phase,"landing"),logic.CARRION_WINGS.landing);assert.equal(logic.carrionWingCue(phase,"departing",false),"");
assert.equal(logic.carrionWingCue({wingLandingAudio:"custom/flap.ogg"},"landing",false),"custom/flap.ogg");assert.equal(logic.carrionWingCue({wingTakeoffEnabled:false},"departing"),"");
assert(Math.abs(logic.carrionWingGain(bird,listeners)-.33)<1e-8);assert.equal(logic.carrionWingGain(bird,[{level:"two",point:{x:0,y:0}}]),0);
const desired=()=>logic.carrionWingTargets([bird],listeners,true,clock);let clock=1000;
assert.equal(desired().get("bird").key,"landing/1000");
let sounds=[],deferNext=false,resolveLoad;const flush=()=>new Promise(r=>setTimeout(r,0));
function createSound(path){const sound={path,playing:false,loads:0,plays:0,stops:0,volume:0,load(){this.loads++;return deferNext?new Promise(r=>{resolveLoad=r;}):Promise.resolve();},play(o){this.plays++;this.playing=true;this.volume=o.volume;assert.equal(o.loop,false);return Promise.resolve();},stop(){this.stops++;this.playing=false;},on(event,fn){assert.equal(event,"end");this.end=()=>{this.playing=false;fn();};}};sounds.push(sound);return sound;}
const mgr=createCarrionWingManager(createSound);
mgr.sync(desired());await flush();assert.equal(sounds.length,1);assert.equal(sounds[0].plays,1);
clock+=100;mgr.sync(desired());mgr.sync(desired());await flush();assert.equal(sounds.length,1);
sounds[0].end();mgr.sync(desired());await flush();assert.equal(sounds.length,1);
// Reversal creates one distinct departure; entering Presence again during it
// cancels the sound immediately and the new landing can have its own cue.
target.x=700;clock+=300;Object.assign(phase,logic.nextCarrionState(bird,[target],clock));assert.equal(phase.phase,"departing");
mgr.sync(desired());await flush();assert.equal(sounds.length,2);assert.equal(sounds[1].path,logic.CARRION_WINGS.departing);
target.x=300;mgr.sync(desired());assert(sounds[1].stops>0);clock+=100;Object.assign(phase,logic.nextCarrionState(bird,[target],clock));mgr.sync(desired());await flush();assert.equal(sounds.length,3);assert.equal(sounds[2].path,logic.CARRION_WINGS.landing);
// Leaving audible range cancels and doesn't retrigger within the same phase.
const audible=desired();audible.get("bird").gain=0;mgr.sync(audible);assert(sounds[2].stops>0);mgr.sync(desired());await flush();assert.equal(sounds.length,3);
// Excluding a target immediately silences active landing even before the GM phase update.
scene.flags={[ID]:{targetFilter:["target"]}}; // exact filter is applied via public API below
const filter=await import("../modules/true-eldritch-horror-entities/scripts/target-filter.mjs");
globalThis.game={user:{isGM:true}};globalThis.canvas={scene};scene.update=async patch=>{for(const [k,v]of Object.entries(patch)){let obj=scene;const keys=k.split(".");for(const a of keys.slice(0,-1))obj=obj[a]??={};obj[keys.at(-1)]=v;}};
await filter.setExcludedTargets(scene,[target.id]);assert.equal(logic.carrionWingGain(bird,listeners),0);await filter.setExcludedTargets(scene,[]);
// An asynchronous load that resolves after phase cancellation must not play.
clock+=2000;phase.startedAt=clock;phase.phase="landing";deferNext=true;mgr.sync(desired());assert.equal(sounds.length,4);mgr.sync(new Map());resolveLoad();await flush();assert.equal(sounds[3].plays,0);assert(sounds[3].stops>0);deferNext=false;
// Reloading halfway through a flight never starts a late wing sound.
clock+=700;mgr.sync(desired());await flush();assert.equal(sounds.length,4);mgr.clear();
console.log("PASS: independent wing cue defaults/custom paths, spatial volume, one-shot landing and departure, rapid reversals, filter, mute, cancellation and no late or repeated playback");
