import assert from "node:assert/strict";
import fs from "node:fs";
import {waitForEntity, withEntityOperation, writeEntityFields} from "../modules/true-eldritch-horror-entities/scripts/entity-settings.mjs";
const id="true-eldritch-horror-entities", prefix=`flags.${id}.woodsFingers.`;
const inits=[],menus=new Map();globalThis.Hooks={once(name,fn){if(name==="init")inits.push(fn);},on(){}};
Math.clamp??=(v,a,b)=>Math.min(b,Math.max(a,v));
class Input {constructor(type,value){this.type=type;this.value=value;this.checked=type==="checkbox"&&value===true;this.handlers={};} get valueAsNumber(){return Number(this.value);} addEventListener(event,fn){this.handlers[event]=fn;} async change(value){if(this.type==="checkbox")this.checked=value;else this.value=value;return this.handlers.change?.({currentTarget:this});}}
class App {async _onRender(){} render(){return this;}}
globalThis.foundry={applications:{api:{ApplicationV2:App,HandlebarsApplicationMixin:x=>x}}};
const scene={id:"test",grid:{size:100,distance:2,units:"m"},tokens:{contents:[],get(id){return this.contents.find(t=>t.id===id);}}};
const patchLog=[];
function token(id){return {id,name:id,parent:scene,flags:{[globalThis.modId]:{woodsFingers:{reach:4,innerReach:2,waitOutside:true,visibleWhileWaiting:true,motion:{mode:"ambush",from:{x:0,y:0},to:{x:0,y:0},duration:0},armed:true}}},async update(patch){await new Promise(resolve=>setTimeout(resolve,3));patchLog.push([id,patch]);for(const [key,val] of Object.entries(patch)){const keys=key.split(".");let dest=this;for(const k of keys.slice(0,-1))dest=dest[k]??={};dest[keys.at(-1)]=val;}return this;},object:{center:{x:0,y:0},checkCollision:()=>false},getCenterPoint(){return {x:0,y:0};}};}
globalThis.modId=id;const a=token("a"),b=token("b");scene.tokens.contents=[a,b];globalThis.canvas={scene,ready:false};
globalThis.game={user:{isGM:true,targets:new Set()},time:{serverTime:1000},i18n:{localize:k=>k},modules:new Map([[id,{active:true}]]),settings:{registerMenu(i,k,options){menus.set(k,options.type);}},keybindings:{register(){}}};globalThis.ui={notifications:{warn(){},error(){}}};
const horror=await import("../modules/true-eldritch-horror-entities/scripts/woods-fingers.mjs");for(const fn of inits)fn();
const panel=new (menus.get("monsterLibrary"))();panel.monster={matches:()=>true};panel.selected="a";
const template=fs.readFileSync(new URL("../modules/true-eldritch-horror-entities/templates/woods-fingers.hbs",import.meta.url),"utf8");
const fields={entity:new Input("select","a"),reach:new Input("number",4),innerReach:new Input("number",2),waitOutside:new Input("checkbox",true),visibleWhileWaiting:new Input("checkbox",true),showSpawnShadow:new Input("checkbox",false),screenEffects:new Input("checkbox",true)};
for(const name of Object.keys(fields))assert(template.includes(`name="${name}"`));
const status={textContent:""};panel.element={querySelector(selector){if(selector==="[data-settings-status]")return status;const m=selector.match(/name=(?:"([^"]+)"|([^\]]+))/);return fields[m?.[1]??m?.[2]];}};
await panel._onRender(await panel._prepareContext(),{});
const saved=t=>t.flags[id].woodsFingers;
assert.equal((await panel._prepareContext()).showSpawnShadow,false);assert.equal((await panel._prepareContext()).screenEffects,true);const motionBefore=structuredClone(saved(a).motion);
await fields.showSpawnShadow.change(true);await waitForEntity(a);assert.equal(saved(a).showSpawnShadow,true);assert.equal(saved(b).showSpawnShadow,undefined);assert.deepEqual(saved(a).motion,motionBefore);
await fields.screenEffects.change(false);await waitForEntity(a);assert.equal(saved(a).screenEffects,false);assert.equal(saved(b).screenEffects,undefined);assert.deepEqual(saved(a).motion,motionBefore);
await fields.screenEffects.change(true);await waitForEntity(a);assert.equal(saved(a).screenEffects,true);
await fields.showSpawnShadow.change(false);await waitForEntity(a);assert.equal(saved(a).showSpawnShadow,false);assert.deepEqual(saved(a).motion,motionBefore);
// Direct checkbox events save without an Apply click. Commands must see the persisted settings.
await fields.visibleWhileWaiting.change(false);await waitForEntity(a);assert.equal(saved(a).visibleWhileWaiting,false);assert.equal(saved(b).visibleWhileWaiting,true);
await fields.waitOutside.change(false);await waitForEntity(a);assert.equal(saved(a).waitOutside,false);
await fields.reach.change(8);await fields.innerReach.change(3);await waitForEntity(a);assert.equal(saved(a).reach,8);assert.equal(saved(a).innerReach,3);
// Rapid changes, then switch to another entity before the first writes complete.
void fields.visibleWhileWaiting.change(true);void fields.visibleWhileWaiting.change(false);await fields.entity.change("b");await waitForEntity(a);
assert.equal(saved(a).visibleWhileWaiting,false);assert.equal(fields.visibleWhileWaiting.checked,true);assert.equal(fields.reach.value,4);
void fields.visibleWhileWaiting.change(false);void fields.innerReach.change(1);await waitForEntity(b);assert.equal(saved(b).visibleWhileWaiting,false);assert.equal(saved(b).innerReach,1);assert.equal(saved(a).innerReach,3);
await fields.entity.change("a");assert.equal(fields.showSpawnShadow.checked,false);assert.equal(fields.visibleWhileWaiting.checked,false);assert.equal(fields.waitOutside.checked,false);assert.equal(fields.reach.value,8);assert.equal(fields.innerReach.value,3);
// Press an action without blurring the edited fields. It persists every control first.
fields.reach.value=6;fields.innerReach.value=2.5;fields.waitOutside.checked=true;fields.visibleWhileWaiting.checked=true;
await panel.constructor.DEFAULT_OPTIONS.actions.command.call(panel,{}, {dataset:{mode:"hide"}});assert.equal(saved(a).reach,6);assert.equal(saved(a).innerReach,2.5);assert.equal(saved(a).waitOutside,true);assert.equal(saved(a).visibleWhileWaiting,true);
// Concurrent animation updates use only the animation paths and cannot overwrite settings.
await Promise.all([withEntityOperation(a,()=>writeEntityFields(a,id,{motion:{mode:"watch",from:{x:0,y:0},to:{x:1,y:0},duration:0}})),horror.applyReach(a,9,4,false,false),withEntityOperation(a,()=>writeEntityFields(a,id,{motion:{mode:"ambush",from:{x:0,y:0},to:{x:0,y:0},duration:0}}))]);
assert.equal(saved(a).reach,9);assert.equal(saved(a).innerReach,4);assert.equal(saved(a).waitOutside,false);assert.equal(saved(a).visibleWhileWaiting,false);
assert(patchLog.every(([,patch])=>Object.keys(patch).every(key=>key.startsWith(prefix))));
const reopened=await panel._prepareContext();assert.equal(reopened.visibleWhileWaiting,false);assert.equal(reopened.reach,9);
console.log("PASS: actual form event bindings autosave six controls including opt-in spawn shadow and screen effects, rapid toggles, isolated entities, commands flush settings, reopening and concurrent animation preserve values");
