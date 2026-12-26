import assert from "node:assert/strict";
import fs from "node:fs";
const ids = ["laplas-module-1", "laplas-module-2", "laplas-surface-library", "true-eldritch-horror-entities", "laplas-map-motion", "laplas-module-3"];
const init = [], menus = new Map(), bindings = new Map(), settings = new Map();
class App { constructor(object) { this.object = object; } render() { this.rendered = true; return this; } }
globalThis.FormApplication = App;
globalThis.foundry = { applications: { api: { ApplicationV2: App, HandlebarsApplicationMixin: Base => Base } } };
globalThis.Hooks = { once(name, fn) { if(name === "init") init.push(fn); }, on() {} };
const normal = { id: "unrelated", name: "Ordinary character", flags: {} };
const horror = { id: "horror", name: "Woods Fingers", flags: { "true-eldritch-horror-entities": { woodsFingers: { reach: 4 } } } };
const scene = { id: "scene", name: "Scene", tokens: { contents: [normal, horror], get(id) { return this.contents.find(t => t.id === id); } } };
globalThis.canvas = { scene, ready: false };
const scenes = [scene]; scenes.get = id => scenes.find(s => s.id === id); scenes.active = scene;
globalThis.game = { ready: true, system:{id:"foreign-v14-system"}, user: { isGM: true }, scenes, modules: new Map(ids.map(id => [id, { active: true }])),
 settings: { register(id,key,options) { settings.set(id+"."+key, options.default); }, get(id,key) { return settings.get(id+"."+key); }, registerMenu(id,key,options) { menus.set(id,options); }, set(id,key,value) { settings.set(id+"."+key,value); } },
 keybindings: { register(id,key,options) { bindings.set(id+"."+key,options); } } };
for (const id of ids) {
 const folder = new URL(`../modules/${id}/`, import.meta.url);
 const manifest = JSON.parse(fs.readFileSync(new URL("module.json",folder),"utf8"));
 assert.equal(manifest.id,id); assert.equal(manifest.compatibility.minimum,"14");assert(!manifest.relationships?.systems?.length);assert(!manifest.relationships?.requires?.length);
 for(const entry of manifest.esmodules) await import(new URL(entry,folder));
}
for (const fn of init) fn();
assert.equal(menus.size,6); assert.equal(bindings.size,7);
for(const id of ids) { assert.equal(menus.get(id).restricted,true); assert([...bindings].some(([key,b]) => key.startsWith(id+".") && b.restricted && Array.isArray(b.editable))); }
const panel = new (menus.get("laplas-module-3").type)();
let ctx = await panel._prepareContext();
assert.deepEqual(ctx.creatures.map(c=>c.id),["horror"]); assert.equal(ctx.hasLibraries,true); assert.equal(ctx.audio,true); assert.equal(ctx.surface,true);assert.equal(ctx.motion,true);
for(const id of ids.slice(0,5))game.modules.get(id).active=false;
ctx=await panel._prepareContext(); assert.equal(ctx.hasLibraries,false); assert.equal(ctx.weather,false); assert.equal(ctx.audio,false); assert.equal(ctx.surface,false);assert.equal(ctx.motion,false);
game.modules.get("true-eldritch-horror-entities").active=true;
game.modules.set("future-library",{active:true,api:{creatureLibrary:{id:"future",label:"Future",list:()=>[{id:"future-entity"}],open(){}}}});
panel.libraryId="future";ctx=await panel._prepareContext(); assert.equal(ctx.hasMultiple,true);assert.deepEqual(ctx.creatures.map(c=>c.id),["future-entity"]);
const lib=game.modules.get("laplas-surface-library").api;
game.modules.get("laplas-module-2").active=true;game.settings.set("laplas-module-2","surfaces",[{id:"legacy",paths:["a.ogg"]}]);assert.equal(lib.customSurfaces()[0].id,"legacy");
game.settings.set("laplas-surface-library","surfaces",{entries:[]});assert.deepEqual(lib.customSurfaces(),[]);
game.user.isGM=false;for(const binding of bindings.values())assert.equal(binding.onDown(),false);
console.log("PASS: six independent menus and editable shortcuts, GM-only access, optional providers, filtered entities, legacy surface settings and future library switching.");

// Foreign system has no Actor schema or character sheet accessible to any module.
game.user.isGM=true;canvas.ready=true;canvas.level={id:"any-level"};scene.grid={size:100,distance:1};
scene.createEmbeddedDocuments=async(type,rows)=>{assert.equal(type,"Token");assert.equal(rows[0].actorId,null);assert(!("system" in rows[0]));return rows;};
Object.defineProperty(game,"actors",{get(){throw Error("foreign Actor collection must not be used to spawn a monster");}});
Object.defineProperty(game,"documentTypes",{get(){throw Error("foreign actor types must not be needed");}});
globalThis.CONST={TOKEN_DISPLAY_MODES:{NONE:0}};
const woods=await import("../modules/true-eldritch-horror-entities/scripts/woods-fingers.mjs");
const braizer=await import("../modules/true-eldritch-horror-entities/scripts/braizer.mjs");
assert.equal((await woods.spawnAt({x:100,y:100})).actorId,null);
assert.equal((await braizer.spawnBraizer({x:100,y:100})).actorId,null);
const carrion=await import("../modules/true-eldritch-horror-entities/scripts/carrion-witness.mjs");
assert.equal((await carrion.spawnCarrion({x:100,y:100})).actorId,null);
const drowned=await import("../modules/true-eldritch-horror-entities/scripts/drowned.mjs");
assert.equal((await drowned.spawnDrowned({x:100,y:100})).actorId,null);
const burrower=await import("../modules/true-eldritch-horror-entities/scripts/burrower.mjs");
assert.equal((await burrower.spawnBurrower({x:100,y:100})).actorId,null);
console.log("PASS: foreign v14 game system, no Actor schema, all five creatures spawn as actorless tokens");

// Control Panel actions must use the GM's viewed scene, never the active scene or old select value.
const viewed={id:"viewed-inactive",name:"Inactive viewed scene",tokens:{contents:[]}};
game.scenes.active=scene;game.scenes.viewed=viewed;canvas.scene=viewed;panel.sceneId=scene.id;
assert.equal(panel.selectedScene,viewed);
let weatherScene,audioScene;
const wm=game.modules.get("laplas-module-1"),am=game.modules.get("laplas-module-2");wm.active=true;am.active=true;
const wa=wm.api,aa=am.api;wm.api={open(value){weatherScene=value}};am.api={openSceneAudio(value){audioScene=value}};
panel.constructor.DEFAULT_OPTIONS.actions.weather.call(panel);panel.constructor.DEFAULT_OPTIONS.actions.audio.call(panel);
assert.equal(weatherScene,viewed);assert.equal(audioScene,viewed);wm.api=wa;am.api=aa;
const controlTemplate=fs.readFileSync(new URL("../modules/laplas-module-3/templates/controls.hbs",import.meta.url),"utf8");
assert(!controlTemplate.includes("data-nero-scene"));assert(!controlTemplate.includes("EmptyCreatures"));assert(!controlTemplate.includes("{{#each creatures}}"));
const placed={id:"drowned-viewed",name:"Drowned #2",flags:{"true-eldritch-horror-entities":{drowned:{armed:true}}}};
const victim={id:"victim-viewed",name:"Victim",actorLink:true,actor:{flags:{"true-eldritch-horror-entities":{playmateEncounter:{id:"event",outcome:"ball",at:1000,settings:{delay:4,roll:3,reveal:4}}}}},flags:{}};
viewed.tokens.contents=[placed,victim];game.time={serverTime:80000};const entries=woods.compendiumSceneEntities(viewed);
assert.deepEqual(entries.map(row=>row.kind).sort(),["the-drowned","the-playmate"]);assert(entries.every(row=>row.id.endsWith("viewed")));
assert(!woods.compendiumSceneEntities(viewed).some(row=>row.id==="horror"));
console.log("PASS: Control Panel uses currently viewed inactive scene, no old dropdown or active creature list, compendium sees only viewed scene including persistent Playmate.");

// The panel reads each module's own launch descriptor and never promotes the retired surface library.
const activePortIds=["laplas-module-1","laplas-module-2","laplas-map-motion","true-eldritch-horror-entities"];
for(const id of ids.slice(0,5))game.modules.get(id).active=true;
game.modules.get("future-library").active=false;
ctx=await panel._prepareContext();
assert.deepEqual(ctx.ports.map(p=>p.id),activePortIds);
assert(!ctx.ports.some(p=>p.id==="laplas-surface-library"));
for(const id of activePortIds.filter(id=>id!=="laplas-module-2")) {
 const p=ctx.ports.find(p=>p.id===id);assert(p.art.startsWith("modules/"+id+"/"));assert(p.description);assert.match(p.seal,/^#[a-f0-9]{6}$/i);
}
let payload;
game.modules.set("new-provider",{active:true,api:{controlPanelButton:{label:"Novel",description:"Own lore",art:"modules/new-provider/assets/icon.webp",theme:{seal:"#abcdef",tile:"#123456",glow:"#abcdef"},order:50,open(v){payload=v;return true;}}}});
ctx=await panel._prepareContext();assert.equal(ctx.ports.at(-1).id,"new-provider");assert.equal(ctx.ports.at(-1).art,"modules/new-provider/assets/icon.webp");
assert(panel.constructor.DEFAULT_OPTIONS.actions.launch.call(panel,null,{dataset:{provider:"new-provider"}}));
assert.equal(payload.scene,viewed);
game.modules.get("new-provider").active=false;assert(!(await panel._prepareContext()).ports.some(p=>p.id==="new-provider"));assert.equal(panel.constructor.DEFAULT_OPTIONS.actions.launch.call(panel,null,{dataset:{provider:"new-provider"}}),false);
game.modules.get("new-provider").active=true;game.modules.get("new-provider").api.controlPanelButton.art="https://example.com/image.png";game.modules.get("new-provider").api.controlPanelButton.theme.seal="red;display:none";
ctx=await panel._prepareContext();assert.equal(ctx.ports.at(-1).art,"");assert.equal(ctx.ports.at(-1).seal,"#c3a16a");
game.user.isGM=false;assert.equal(panel.constructor.DEFAULT_OPTIONS.actions.launch.call(panel,null,{dataset:{provider:"new-provider"}}),false);game.user.isGM=true;
console.log("PASS: module-owned art, theme and action, disabled modules hidden, new module appears without Control Panel changes, safe asset/color metadata, viewed scene and GM-only launch.");
