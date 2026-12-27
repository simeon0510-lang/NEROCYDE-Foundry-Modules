import assert from "node:assert/strict";
globalThis.Hooks={on(){},once(){}};
const logic=await import("../modules/true-eldritch-horror-entities/scripts/playmate-logic.mjs");
const {ID,PLAYMATE_FLAG,makeEncounter,readEncounter,playmatePhase,isPlaymateStunned,flagHolder,isEligibleViewer,choosePlaymateTarget}=logic;
const p={id:"p",isGM:false},q={id:"q",isGM:false},gm={id:"gm",isGM:true};
const actor={id:"linked",flags:{},testUserPermission:(u,l)=>l==="OWNER"&&(u===p||u===q)};
const token={id:"first",actorLink:true,actor,flags:{},hidden:false};
const start=1_000;
const top=makeEncounter(token,p.id,{delay:4},start,()=>.49999,"top");
const ball=makeEncounter(token,p.id,{delay:4},start,()=>.5,"ball");
assert.equal(top.outcome,"top");assert.equal(ball.outcome,"ball");
assert.equal(playmatePhase(top,start).stage,"waiting");assert.equal(playmatePhase(top,start).portrait,true);
assert.equal(playmatePhase(top,start+3999).hold,true);
assert.equal(playmatePhase(top,start+4000).stage,"spinning");
assert.equal(playmatePhase(top,start+8000).darkness,1);assert.equal(playmatePhase(top,start+8000).portrait,true);
assert.equal(playmatePhase(top,start+12000).stage,"reveal");
assert.equal(playmatePhase(top,start+12000).hold,false);
assert.equal(playmatePhase(top,start+11999).darkness,1);assert.equal(playmatePhase(top,start+12000).darkness,1);assert.equal(playmatePhase(top,start+12750).darkness,.5);assert.equal(playmatePhase(top,start+13500).darkness,0);
assert.equal(playmatePhase(top,start+16000),null);
assert.equal(playmatePhase(ball,start+3999).red,false);
assert.equal(playmatePhase(ball,start+4000).stage,"rolling");assert.equal(playmatePhase(ball,start+6999).red,false);assert.equal(playmatePhase(ball,start+7000).red,true);assert.equal(playmatePhase(ball,start+4000).portrait,true);
assert.equal(playmatePhase(ball,start+7000).portrait,true);
assert.equal(playmatePhase(ball,start+7000).hold,false);
assert.equal(playmatePhase(ball,start+500000).stage,"residual");assert.equal(playmatePhase(ball,start+500000).portrait,false);
assert.equal(playmatePhase(ball,start+500000).darkness,1);
assert.equal(flagHolder(token),actor);
actor.flags[ID]={[PLAYMATE_FLAG]:ball};
assert.equal(readEncounter(token),ball);
assert.equal(isPlaymateStunned(token,start+1000),true);
assert.equal(isPlaymateStunned(token,start+7000),false);
assert(isEligibleViewer(ball,token,p));assert(!isEligibleViewer(ball,token,q));assert(!isEligibleViewer(ball,token,gm));assert(isEligibleViewer(ball,token,gm,true));
const next={id:"new-scene-token",actorLink:true,actor,flags:{}};
assert.equal(readEncounter(next),ball);assert.equal(playmatePhase(readEncounter(next),start+900000).stage,"residual");
assert.equal(choosePlaymateTarget([next],p,[]),next);
assert.equal(choosePlaymateTarget([next],q,[]),null);
assert.equal(choosePlaymateTarget([next],gm,[]),null);assert.equal(choosePlaymateTarget([next],gm,[next]),next);
delete actor.flags[ID][PLAYMATE_FLAG];assert.equal(readEncounter(next),null);
const unlinked={id:"unlinked",actorLink:false,actor,flags:{[ID]:{[PLAYMATE_FLAG]:ball}}};assert.equal(flagHolder(unlinked),unlinked);assert.equal(readEncounter(unlinked),ball);
assert.equal(logic.normalizeSettings({delay:-2,spin:100,volume:2}).delay,0);
console.log("PASS: 50/50 branches, timing, private viewer even for co-owner, top fade, ball residual, actor-linked scene transfer and clear, unlinked token isolation");

assert(logic.playmateGradient(200,300,120,playmatePhase(ball,start+3999)).includes("rgba(0,0,0,1)"));assert(logic.playmateGradient(200,300,120,playmatePhase(ball,start+8500)).match(/rgba\([1-9][0-9],0,/));

assert(!logic.playmateGradient(200,300,120,playmatePhase(ball,start+6999)).match(/rgba\([1-9]/));

const cleared={...ball,clearedAt:start+12000};assert.equal(playmatePhase(cleared,start+12000).darkness,1);assert.equal(playmatePhase(cleared,start+12750).darkness,.5);assert(!playmatePhase(cleared,start+12000).hold);assert.equal(playmatePhase(cleared,start+13500),null);const longTop=makeEncounter(token,p.id,{fade:8,reveal:2,delay:4},start,()=>.1,"long");assert.equal(playmatePhase(longTop,start+14000).stage,"fading");assert.equal(playmatePhase(longTop,start+16000).darkness,.5);assert.equal(playmatePhase(longTop,start+20000),null);

assert.equal(logic.defaults.delay,7);
const heart=t=>logic.playmateHeartbeat(playmatePhase(ball,start+t));
assert.equal(heart(0).bpm,124);assert(heart(5800).bpm<124&&heart(5800).bpm>64);assert.equal(heart(7000).bpm,64);assert.equal(heart(11000).bpm,124);assert.equal(heart(0).pulse,0);assert.equal(logic.playmateHeartbeat(playmatePhase(top,start+14000)),null);
const pulses=Array.from({length:100},(_,i)=>heart(11000+i*100));assert(pulses.some(b=>b.pulse>0.7));assert(pulses.some(b=>b.skip&&b.pulse===0));assert(pulses.every(b=>b.gain>0));assert.equal(logic.playmateHeartbeat(playmatePhase(cleared,start+12000)),null);
console.log("PASS: default 7s delay, fast waiting rhythm, gradual slowdown, residual synchronized pulse with visual-only skipped beats, and stop on clear.");

// Malformed/legacy flags are harmless, and a queued encounter cannot write into a stale scene.
assert.deepEqual(logic.normalizeSettings(null),logic.defaults);
assert.equal(logic.normalizeSettings({delay:"",spin:null}).delay,logic.defaults.delay);
assert.equal(logic.normalizeSettings({delay:"",spin:null}).spin,logic.defaults.spin);
assert(playmatePhase({...top,settings:null},start));
const {withEntityOperation}=await import("../modules/true-eldritch-horror-entities/scripts/entity-settings.mjs");
const {spawnPlaymate,clearPlaymate,refreshPlaymate}=await import("../modules/true-eldritch-horror-entities/scripts/playmate.mjs");
const makeScene=id=>({id,tokens:new Map()});
const a=makeScene("a"),b=makeScene("b"),setCalls=[];
const linked={id:"linked-transfer",flags:{},testUserPermission:(u,l)=>l==="OWNER"&&u.id===p.id,async setFlag(id,key,value){this.flags[id]??={};this.flags[id][key]={...this.flags[id][key],...value};setCalls.push([id,key,value]);}};
const one={id:"one",parent:a,level:"floor",actorLink:true,actor:linked,hidden:false};
const two={...one,id:"two",parent:b};
a.tokens.set(one.id,one);b.tokens.set(two.id,two);
Object.defineProperty(a.tokens,"contents",{get(){return [...this.values()];}});
Object.defineProperty(b.tokens,"contents",{get(){return [...this.values()];}});
globalThis.game={user:gm,users:new Map([[p.id,p],[q.id,q]]),time:{serverTime:start}};
globalThis.canvas={scene:a,level:{id:"floor"},ready:true,tokens:{controlled:[]}};
assert.equal(await spawnPlaymate(one,q.id,{}),false);
assert.equal(await spawnPlaymate(one,p.id,{}),true);
assert.equal(setCalls.length,1);
assert.equal(readEncounter(one),readEncounter(two));
canvas.scene=b;game.time.serverTime=start+1000;
assert.equal(await clearPlaymate(one),false);
assert.equal(await clearPlaymate(two),true);
assert.equal(setCalls.length,2);
assert.equal(playmatePhase(readEncounter(two),start+1000).stage,"clearing");
delete linked.flags[ID][PLAYMATE_FLAG];
canvas.scene=a;
let unblock;
const locked=withEntityOperation(linked,()=>new Promise(resolve=>{unblock=resolve;}));
while(!unblock)await Promise.resolve();
const queued=spawnPlaymate(one,p.id,{});
canvas.scene=b;unblock();await locked;
assert.equal(await queued,false);
assert.equal(readEncounter(one),null);
assert.equal(setCalls.length,2);
canvas.scene=a;
const active=makeEncounter(one,p.id,{},start,()=>.9,"queued-clear");
linked.flags[ID][PLAYMATE_FLAG]=active;
unblock=undefined;
const lockedClear=withEntityOperation(linked,()=>new Promise(resolve=>{unblock=resolve;}));
while(!unblock)await Promise.resolve();
const staleClear=clearPlaymate(one);
canvas.scene=b;unblock();await lockedClear;
assert.equal(await staleClear,false);
assert.equal(readEncounter(two),active);
assert.equal(await clearPlaymate(two),true);
assert.equal(setCalls.length,3);
delete linked.flags[ID][PLAYMATE_FLAG];
canvas.scene=a;a.tokens.delete(one.id);
assert.equal(await spawnPlaymate(one,p.id,{}),false);
a.tokens.set(one.id,one);
// Top expiry is clock-driven: while the GM views the scene, expiration refreshes the
// compendium even with no token/actor updates. Repeated frames do not spam hooks.
globalThis.document={body:{}};
let clockUpdates=0;Hooks.callAll=(event,scene)=>{assert.equal(event,"eldritchPlaymateActiveChanged");assert.equal(scene,a);clockUpdates++;};
linked.flags[ID][PLAYMATE_FLAG]=makeEncounter(one,p.id,{delay:1,spin:1,reveal:1,fade:.5},start,()=>.1,"clock-top");
game.time.serverTime=start;refreshPlaymate();refreshPlaymate();assert.equal(clockUpdates,1);
game.time.serverTime=start+3001;refreshPlaymate();refreshPlaymate();assert.equal(clockUpdates,2);
console.log("PASS: malformed settings, linked transfer, stale scene and deleted-token guards, queued spawn/clear isolation, clock-driven compendium refresh.");

// Foundry retains absent nested flag keys on setFlag. A fresh encounter must
// explicitly overwrite clearedAt or every later spawn is already expired.
canvas.scene=a;game.time.serverTime=start+5000;
linked.flags[ID][PLAYMATE_FLAG]={...makeEncounter(one,p.id,{},start,()=>.9,"previous"),clearedAt:start+100};
assert.equal(await spawnPlaymate(one,p.id,{}),true);
assert.equal(readEncounter(one).clearedAt,null);
assert.equal(playmatePhase(readEncounter(one),game.time.serverTime).stage,"waiting");
assert.equal(isPlaymateStunned(one,game.time.serverTime),true);
console.log("PASS: restart restores waiting animation after deep-merged clear flag.");

// The replacement sound fits even the fastest beat and has safe digital headroom.
const {readFileSync}=await import("node:fs");
const wav=readFileSync(new URL("../modules/true-eldritch-horror-entities/assets/playmate-heartbeat-soft.wav",import.meta.url));
assert.equal(wav.toString("ascii",0,4),"RIFF");assert.equal(wav.toString("ascii",8,12),"WAVE");
assert.equal(wav.readUInt16LE(20),1);assert.equal(wav.readUInt16LE(22),1);assert.equal(wav.readUInt16LE(34),16);
assert.equal(wav.toString("ascii",36,40),"data");assert(wav.readUInt32LE(40)/wav.readUInt32LE(28)<60/150);
let peak=0;for(let i=44;i<wav.length;i+=2)peak=Math.max(peak,Math.abs(wav.readInt16LE(i)));assert(peak>0&&peak<9000);
const script=readFileSync(new URL("../modules/true-eldritch-horror-entities/scripts/playmate.mjs",import.meta.url),"utf8");assert.equal(script.split("playmate-heartbeat-soft.wav").length-1,2);
console.log("PASS: replacement heartbeat is mono PCM, bounded in peak and duration, used in both preview and game.");
