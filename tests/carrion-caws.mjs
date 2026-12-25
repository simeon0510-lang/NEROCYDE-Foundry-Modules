import assert from "node:assert/strict";
import { createCarrionCawManager } from "../modules/true-eldritch-horror-entities/scripts/carrion-caw-audio.mjs";

let time=0,seq=0;
const timers=new Map(),sounds=[];
let random=[0.1,0,0.9,1,0.2,0.4];
const schedule=(fn,delay)=>{const id=++seq;timers.set(id,{fn,at:time+delay});return id;};
const cancel=id=>timers.delete(id);
function createSound(path,withEvents=true) {
  const events={};
  const sound={path,duration:0.7,playing:false,volume:0,
    async load(){},async play(options){this.playing=true;this.options=options;this.volume=options.volume;},
    async stop(){this.playing=false;this.stopped=true;},
    finish(){this.playing=false;events.end?.();}
  };
  if(withEvents)sound.on=(event,fn)=>{events[event]=fn;};
  sounds.push(sound);return sound;
}
const manager=createCarrionCawManager(path=>createSound(path),{random:()=>random.shift()??0.5,schedule,cancel});
const settle=async()=>{for(let i=0;i<5;i++)await Promise.resolve();};
async function forward(at){
  time=at;
  for(const [id,timer] of [...timers])if(timer.at<=time){timers.delete(id);timer.fn();}
  await settle();
}
const targets=new Map([["bird",{paths:["one.mp3","two.mp3"],gain:0.7}]]);
manager.sync(targets);await settle();
assert.equal(sounds.length,1);assert.equal(sounds[0].options.loop,false);assert.equal(sounds[0].path,"one.mp3");
time=700;sounds[0].finish();assert.equal([...timers.values()][0].at,2700);
await forward(2699);assert.equal(sounds.length,1);
await forward(2700);assert.equal(sounds.length,2);assert.equal(sounds[1].path,"two.mp3");
manager.sync(new Map([["bird",{paths:["one.mp3","two.mp3"],gain:0.25}]]));assert.equal(sounds[1].volume,0.25);
time=3400;sounds[1].finish();assert.equal([...timers.values()][0].at,8400);
await forward(8399);assert.equal(sounds.length,2);
manager.sync(new Map());assert.equal(timers.size,0);await forward(9000);assert.equal(sounds.length,2);
manager.sync(targets);await settle();assert.equal(sounds.length,3);manager.sync(new Map());assert(sounds[2].stopped);assert.equal(timers.size,0);
console.log("PASS: natural end then randomized gaps, non-loop playback, no repeated stock caw, distance volume, immediate cancel");

manager.sync(new Map([["bird",{paths:["custom/one.ogg"],gain:0.4}]]));await settle();
assert.equal(sounds.at(-1).path,"custom/one.ogg");assert.equal(sounds.at(-1).options.volume,0.4);
manager.clear();assert.equal(timers.size,0);
let completeLoad;
const racing=createCarrionCawManager(path=>{const sound=createSound(path);sound.load=()=>new Promise(r=>completeLoad=r);return sound;},{schedule,cancel});
racing.sync(targets);await settle();const loading=sounds.at(-1);racing.clear();completeLoad();await settle();
assert(loading.stopped);assert(!loading.options);
console.log("PASS: custom single-clip source, correct gain, teardown, no playback from an asynchronously loading excluded bird.");

const watchdog=createCarrionCawManager(path=>createSound(path,false),{random:()=>0,schedule,cancel});
watchdog.sync(targets);await settle();
const last=sounds.at(-1);assert.equal(last.options.loop,false);
const firstCheck=[...timers.values()][0].at;
await forward(firstCheck);
assert.equal([...timers.values()][0].at,time+150); // still playing: don't start gap yet
last.finish();await forward(time+150);
assert.equal([...timers.values()][0].at,time+2000);
watchdog.clear();
console.log("PASS: missing-end-event watchdog waits until playback actually completes, then schedules the random pause.");
