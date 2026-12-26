import assert from "node:assert/strict";
import fs from "node:fs";
const id="laplas-module-2", legacy="laplas-surface-library";
const scenes={};const menus=new Map(),settings=new Map(),raw=new Map(),hooks={},writes=[],rendered=[];
let input=null,warning=0;
class App { constructor(object){this.object=object;this.appId=1;} render(){rendered.push(this);return this;} activateListeners(){} }
globalThis.FormApplication=App;
globalThis.foundry={applications:{api:{ApplicationV2:App,HandlebarsApplicationMixin:B=>B,DialogV2:{input:async()=>input}},handlebars:{renderTemplate:async(p,data)=>({p,data})}},audio:{AudioHelper:{hasAudioExtension:p=>/\.(ogg|wav|mp3)$/i.test(p)}},utils:{randomID:()=>"new",mergeObject:(a,b)=>({...a,...b})}};
globalThis.Hooks={on(){},once(n,f){(hooks[n]??=[]).push(f)}};
const initial=[{id:"old-stone",name:"Stone",paths:["old-stone.ogg"]}];
raw.set(legacy+".surfaces",{value:JSON.stringify({entries:initial})});
globalThis.game={user:{id:"gm",isGM:true},users:{activeGM:{id:"gm"}},scenes,modules:new Map([[id,{active:true}],[legacy,{active:false}]]),settings:{
register(i,k,c){settings.set(i+"."+k,c.default)},registerMenu(i,k,o){menus.set(i+"."+k,o)},
get(i,k){if(!settings.has(i+"."+k))throw Error("Unregistered");return settings.get(i+"."+k)},
async set(i,k,v){settings.set(i+"."+k,v);writes.push([i,k,v]);return v;},storage:new Map([["world",{getSetting:k=>raw.get(k)}]])},
keybindings:{register(){}},i18n:{localize:k=>k}};
const region={id:"r",name:"Stone walkway",flags:{laplas:{footsteps:{surface:"old-stone",priority:4}}}};
const scene={id:"s",name:"Viewed",flags:{laplas:{sceneAudio:{weather:"off",ground:"old-stone"}}},regions:{contents:[region]}};
scenes.active=null;
globalThis.canvas={scene,ready:false};
globalThis.ui={windows:{},notifications:{warn(){warning++}}};
await import("../modules/laplas-module-2/scripts/scene-audio-entry.mjs");
for(const fn of hooks.init)fn();
const api=game.modules.get(id).api;
const data=await import("../modules/laplas-module-2/scripts/surface-data.mjs");
const audio=await import("../modules/laplas-module-2/scripts/scene-audio.mjs");
assert.deepEqual(api.customSurfaces(),initial);
assert.equal(audio.getAudioSettings(scene).ground,"old-stone");
assert.equal(audio.readSurface(region).surface,"old-stone");
assert.equal(audio.readSurface(region).priority,4);
assert(audio.surfaceOptions().includes("earth"));
await data.migrateSurfaceLibrary();
assert.deepEqual(settings.get(id+".surfaceLibrary"),{entries:initial});
assert.deepEqual(raw.get(legacy+".surfaces"),{value:JSON.stringify({entries:initial})});
assert.equal(await data.migrateSurfaceLibrary(),false);
assert.equal(writes.length,1);
assert.deepEqual(api.controlPanelButton.theme,{seal:"#ebc995",tile:"#49341f",glow:"#916641"});
api.controlPanelButton.open({scene});const panel=rendered.at(-1);
assert.equal(panel.object,scene);
assert(panel.getData().ground.some(v=>v.value==="old-stone"&&v.selected));
const formTemplate=fs.readFileSync(new URL("../modules/laplas-module-2/templates/scene-audio.hbs",import.meta.url),"utf8");
assert(formTemplate.includes("data-audio-library"));
const handlers=new Map();
const select={value:"old-stone",name:"ground",ownerDocument:{createElement:()=>({})},replaceChildren(...opts){this.children=opts}};
const form={isConnected:true,querySelectorAll:()=>[select]};
panel.activateListeners({find(selector){return {on(_event,handler){handlers.set(selector,handler)}}}});
handlers.get("[data-audio-library]")({currentTarget:{closest:()=>form}});
const library=rendered.at(-1);
assert.deepEqual((await library._prepareContext()).surfaces,initial);
input={name:"Marble",paths:"marble.ogg\nmarble.ogg"};
await library.edit("");
assert.equal(select.value,"old-stone");
assert(select.children.some(o=>o.value==="custom-new"&&o.textContent==="Marble"));
assert.equal(api.customSurfaces()[1].paths.length,1);
input={name:"Stone renamed",paths:"new-stone.ogg"};
await library.edit("old-stone");
assert.equal(audio.surfaceLabel("old-stone"),"Stone renamed");
assert.equal(audio.readSurface(region).surface,"old-stone");
input={name:"Not audio",paths:"a.txt"};assert.equal(await api.editSurface(""),false);assert.equal(warning,1);
game.user.isGM=false;assert.equal(api.openLibrary(),false);assert.equal(await api.editSurface("old-stone"),false);assert.equal(await data.migrateSurfaceLibrary(),false);
game.user.isGM=true;
settings.set(id+".surfaceLibrary",{});raw.set(legacy+".surfaces",{value:{entries:[]}});
settings.set(id+".surfaces",[{id:"older",name:"Older",paths:["older.ogg"]}]);assert.deepEqual(api.customSurfaces(),[]);
await data.migrateSurfaceLibrary();assert.deepEqual(settings.get(id+".surfaceLibrary"),{entries:[]});
raw.delete(legacy+".surfaces");settings.set(id+".surfaceLibrary",{});assert.equal(api.customSurfaces()[0].id,"older");
console.log("PASS: Scene Audio standalone launch, disabled legacy storage migration, scene/region ID preservation, explicitly empty library, add/edit/validation, immediate dropdown refresh, GM-only editing, module-owned panel seal.");

// v14 AudioHelper assigns its mixer in Sound's constructor. Unlock before calling it,
// and never start a stale pending weather track after a scene switch.
let resolveUnlock, audioCalls=[], stops=[], fades=[], failedOnce=false;
const ambient={name:"ambient"}, music={name:"playlist"};
game.audio={locked:true,unlock:new Promise(resolve=>resolveUnlock=resolve),music,environment:null,async play(src,options){
  audioCalls.push({src,options});if(failedOnce){failedOnce=false;throw Error("transient audio load failure");}
  return {async stop(options){stops.push({src,options});},async fade(volume,options){fades.push({src,volume,options});}};
}};
const weatherScene=kind=>({id:kind+"-scene",weather:kind,flags:{[id]:{sceneAudio:{weather:"auto",ground:"earth"}}}});
const first=weatherScene("rain"),second=weatherScene("snow");
canvas.scene=first;const pending=audio.syncWeather(first);await Promise.resolve();assert.equal(audioCalls.length,0);
canvas.scene=second;const current=audio.syncWeather(second);await Promise.resolve();assert.equal(audioCalls.length,0);
game.audio.locked=false;game.audio.environment=ambient;resolveUnlock();await Promise.all([pending,current]);
assert.equal(audioCalls.length,1);assert(audioCalls[0].src.endsWith("snow.ogg"));assert.equal(audioCalls[0].options.context,ambient);
failedOnce=true;canvas.scene=first;await assert.rejects(audio.syncWeather(first),/transient/);
await audio.syncWeather(first);assert.equal(audioCalls.length,3);assert.equal(fades.at(-1).volume,0.28);
const playerToken={document:{level:"upper"},actor:{isOwner:true}};
canvas.level={id:"ground"};canvas.tokens={controlled:[playerToken],placeables:[playerToken]};game.user.isGM=false;
assert.equal(audio.listenerVolume(playerToken,{x:0,y:0,elevation:0}),0);
playerToken.document.level="ground";assert.equal(audio.listenerVolume(playerToken,{x:0,y:0,elevation:0}),0.55);
game.user.isGM=true;canvas.scene=null;scenes.active=null;
const emptyPanel=new (menus.get(id+".sceneAudio").type)();const emptyCtx=emptyPanel.getData();
assert.equal(emptyCtx.hasScene,false);assert.deepEqual(emptyCtx.regions,[]);
await emptyPanel._updateObject(null,{weather:"rain",ground:"earth"});
console.log("PASS: unlock precedes mixer selection, stale pending weather discarded, retry after failed load, other-level footsteps excluded, no-scene module menu remains safe.");

// Preserve malformed legacy records in storage while keeping the UI usable.
settings.set(id+".surfaceLibrary",{entries:[null,{id:"incomplete"},{id:"valid",name:"Valid",paths:["ok.ogg",null]}]});
assert.deepEqual(api.customSurfaces().map(e=>[e.id,e.name,e.paths]),[["incomplete","incomplete",[]],["valid","Valid",["ok.ogg"]]]);
input={name:"Repaired",paths:"fixed.ogg"};await api.editSurface("incomplete");
assert.equal(settings.get(id+".surfaceLibrary").entries[0],null);
assert.equal(api.customSurfaces()[0].name,"Repaired");
settings.set(id+".surfaceLibrary",{});raw.set(legacy+".surfaces",{value:{entries:initial}});
let releaseImport;const oldSet=game.settings.set;let importStarted=false;
game.settings.set=async function(i,k,v){
 if(!importStarted){importStarted=true;await new Promise(resolve=>releaseImport=resolve);}
 return oldSet.call(this,i,k,v);
};
const importing=data.migrateSurfaceLibrary();
const editing=data.saveSurfaceLibrary([...initial,{id:"new-during-import",name:"New",paths:["new.ogg"]}]);
await Promise.resolve();assert.equal(settings.get(id+".surfaceLibrary").entries,undefined);
releaseImport();await Promise.all([importing,editing]);assert(settings.get(id+".surfaceLibrary").entries.some(e=>e.id==="new-during-import"));
game.settings.set=oldSet;
console.log("PASS: incomplete legacy entries do not crash the catalog and are preserved in storage; migration cannot overwrite a concurrent local edit.");
