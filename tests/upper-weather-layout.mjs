import assert from "node:assert/strict";
const callbacks=[],menus=new Map();
globalThis.FormApplication=class {constructor(object){this.object=object;}};
globalThis.Hooks={on(){},once(name,fn){if(name==="init")callbacks.push(fn);}};
const id="laplas-module-1";
const scene={name:"Viewed scene",flags:{[id]:{sky:{enabled:true,clouds:true,moon:true,shade:62,epoch:1000,moonColor:"#123456"}}},async setFlag(i,k,v){this.flags[i][k]=v;}};
globalThis.canvas={scene};globalThis.game={user:{isGM:true},time:{serverTime:10000},modules:new Map([[id,{}]]),scenes:{active:scene},settings:{registerMenu(i,k,v){menus.set(i,v.type);}},keybindings:{register(){}}};Math.clamp??=((x,min,max)=>Math.min(max,Math.max(min,x)));
globalThis.foundry={utils:{mergeObject:(a,b)=>({...a,...b})}};
const {groupSkyEffects}=await import("../modules/laplas-module-1/scripts/immersive-weather.mjs");for(const fn of callbacks)fn();
const panel=new (menus.get(id))(scene),ctx=panel.getData();
assert.equal(ctx.effects.length,2);assert.deepEqual(ctx.categories.map(c=>c.label),["NERO.Weather.CategoryAtmosphere","NERO.Weather.CategoryLights"]);
assert.deepEqual(ctx.effects[0].groups.map(g=>g.open??false),[true,false]);
assert.deepEqual(ctx.effects[1].groups.map(g=>g.open??false),[true,false]);
const fields=ctx.effects.flatMap(e=>e.groups.flatMap(g=>g.fields.map(f=>f.name)));assert.equal(fields.length,15);assert.equal(new Set(fields).size,fields.length);
const future=Array.from({length:36},(_,i)=>({id:"future"+i,category:i%2?"NERO.Weather.CategoryAtmosphere":"NERO.Weather.CategoryOther"}));const groups=groupSkyEffects([...ctx.effects,...future]);assert.equal(groups.length,3);assert.equal(groups.flatMap(g=>g.effects).length,38);
assert.equal(panel.constructor.defaultOptions.height,600);assert.equal(panel.constructor.defaultOptions.resizable,false);
await panel._updateObject(null,{...ctx.sky,shade:77,moonColor:"#fac123",moonDuration:42,direction:32});assert.equal(scene.flags[id].sky.shade,77);assert.equal(scene.flags[id].sky.moonColor,"#fac123");assert.equal(scene.flags[id].sky.moonDuration,42);assert.equal(scene.flags[id].sky.direction,32);
console.log("PASS: actual weather panel, all 15 existing fields preserved, grouped primary/secondary settings, arbitrary effect categories, fixed window, save to viewed scene.");

// Search switches off a hidden active effect; no matches hide details without discarding fields.
const {attachSkyCatalog}=await import("../modules/laplas-module-1/scripts/immersive-weather.mjs");
let activated="clouds";
function entry(id,label){return {dataset:{navEffect:id},textContent:label,hidden:false,handlers:{},classList:{contains:k=>k==="active"&&activated===id},querySelector(){return null},closest(){return null},addEventListener(e,fn){this.handlers[e]=fn;},click(){activated=id;this.handlers.click?.();}};}
const nodes=[entry("clouds","Clouds"),entry("moon","Moonlight")];
const search={value:"",handlers:{},addEventListener(e,f){this.handlers[e]=f;}},filter={...search,handlers:{}},detail={hidden:false},empty={hidden:true};
const checks=nodes.map(n=>({dataset:{effectEnabled:n.dataset.navEffect},checked:true,addEventListener(){}}));
const form={querySelector:s=>({"[data-sky-search]":search,"[data-sky-filter]":filter,"[data-sky-empty]":empty,".sky-effects":detail}[s]),querySelectorAll:s=>s==="[data-nav-effect]"?nodes:s==="[data-effect-enabled]"?checks:[]};
attachSkyCatalog(form);search.value="moonlight";search.handlers.input();assert.equal(activated,"moon");assert.equal(nodes[0].hidden,true);
search.value="unmatched";search.handlers.input();assert.equal(detail.hidden,true);assert.equal(empty.hidden,false);
search.value="cloud";search.handlers.input();assert.equal(detail.hidden,false);assert.equal(activated,"clouds");assert.equal(empty.hidden,true);
canvas.scene=null;game.scenes.active=null;
const emptyPanel=new (menus.get(id))();assert.equal(emptyPanel.getData().hasScene,false);await emptyPanel._updateObject(null,{enabled:true});
console.log("PASS: filtered-out weather detail cannot remain selected, no-results hides detail, and absent viewed scene is safe.");
