import assert from "node:assert/strict";
import fs from "node:fs";
const base=new URL("../modules/true-eldritch-horror-entities/",import.meta.url);
const expected={
 "woods-fingers":{fields:7,groups:["Behavior","Appearance","Commands"]},
 "braizer":{fields:12,groups:["Behavior","Appearance","Audio","Tools"]},
 "carrion-witness":{fields:19,groups:["Behavior","Appearance","Timing","Audio","WingAudio"]},
 "drowned":{fields:20,groups:["Behavior","Appearance","Timing","Audio"]},
 "burrower":{fields:11,groups:["Behavior","Appearance","Audio","Commands"]},
 "playmate":{fields:16,groups:["Behavior","Appearance","Audio","Heartbeat"]}
};
for(const [id,config] of Object.entries(expected)){
 const template=fs.readFileSync(new URL("templates/"+id+".hbs",base),"utf8");
 const scroll=template.indexOf("eldritch-settings-scroll");
 assert(scroll>0,id);
 assert(template.indexOf('data-action="spawn"')<scroll,id);
 assert(template.indexOf(id==="playmate"?'data-action="savePlaymate"':'data-action="saveReach"')<scroll,id);
 assert.equal([...template.matchAll(/\bname="[^"]+"/g)].length,config.fields,id);
 const groups=[...template.matchAll(/data-settings-group="([^"]+)"( open)?>/g)];
 assert.deepEqual(groups.map(g=>g[1]),config.groups,id);
 assert.equal(groups[0][2]," open",id);
 assert(groups.some(g=>!g[2]),id);
 if(id!=="playmate"){
  assert(template.indexOf('name="entity"')<scroll,id);
  assert(template.includes('eldritch-settings-footer"><p class="hint" data-settings-status'),id);
 }
}
for(const lang of ["en","ru"]){
 const labels=JSON.parse(fs.readFileSync(new URL("lang/"+lang+".json",base),"utf8")).Eldritch.SettingsGroups;
 for(const {groups} of Object.values(expected))for(const group of groups)assert(labels[group],group);
}
const ID="true-eldritch-horror-entities",inits=[],menus=[],hooks=new Map();
globalThis.Hooks={once(name,fn){if(name==="init")inits.push(fn)},on(name,fn){const list=hooks.get(name)??[];list.push(fn);hooks.set(name,list);}};
class App{async _onRender(){} setPosition(p){this.position=p;} render(){this.rendered=true;this.renderCount=(this.renderCount??0)+1;return this;}}
globalThis.foundry={applications:{api:{ApplicationV2:App,HandlebarsApplicationMixin:x=>x}}};
globalThis.canvas={scene:{tokens:{contents:[]}},ready:false};
globalThis.game={user:{isGM:true},modules:new Map([[ID,{active:true}]]),settings:{register(){},registerMenu(i,k,o){menus.push(o.type)},get(){return{}}},keybindings:{register(){}}};
await import(new URL("scripts/woods-fingers.mjs",base));
for(const fn of inits)fn();
const panel=new menus[0]();
const makeGroup=(key,open)=>({dataset:{settingsGroup:key},open,handlers:{},addEventListener(e,fn){this.handlers[e]=fn;}});
const makeScroll=()=>({scrollTop:0,handlers:{},addEventListener(e,fn){this.handlers[e]=fn;}});
function renderFixture(){
 const groups=[makeGroup("Behavior",true),makeGroup("Appearance",false)],scroll=makeScroll();
 panel.element={querySelector(q){return q===".eldritch-settings-scroll"?scroll:null;},querySelectorAll(){return groups;}};
 return {groups,scroll};
}
async function foundryRenderCycle(){
 const options={position:{height:"auto"}}; // v14 default automatic repositioning is applied after _onRender.
 const context={monster:panel.monster};
 await panel._preRender(context,options);
 await panel._onRender(context,options);
 panel.setPosition(options.position);
}
panel.monster={id:"woods-fingers"};
let view=renderFixture();await foundryRenderCycle();assert.equal(panel.position.width,750);assert.equal(panel.position.height,720);assert.equal(view.groups[0].open,true);assert.equal(view.groups[1].open,false);
view.groups[1].open=true;view.groups[1].handlers.toggle();view.scroll.scrollTop=42;view.scroll.handlers.scroll();
view=renderFixture();await foundryRenderCycle();assert.equal(view.groups[1].open,true);assert.equal(view.scroll.scrollTop,42);
panel.monster={id:"the-drowned"};
view=renderFixture();await foundryRenderCycle();assert.equal(view.groups[1].open,false);assert.equal(view.scroll.scrollTop,0);
panel.monster=null;view=renderFixture();await foundryRenderCycle();assert.equal(panel.position.height,"auto");
console.log("PASS: six dossier templates retain all controls, fixed action positions, localized collapsible groups, isolated remembered expansion/scroll and fixed entry dimensions through the actual v14 late-position lifecycle.");

// The panel is scene-scoped while a dossier is open and updates an open filter on token changes.
const core=await import(new URL("scripts/woods-fingers.mjs",base));
const livePanel=game.modules.get(ID).api.open();
assert(livePanel.rendered);
const calls=[];
livePanel.renderTargetFilter=(scene,force)=>calls.push(["filter",scene?.id,force]);
livePanel.renderActiveScene=()=>calls.push(["active",canvas.scene?.id]);
const sceneA={id:"A",tokens:{contents:[]}},sceneB={id:"B",tokens:{contents:[]}};
canvas.scene=sceneA;livePanel.selected="old-token";
const onScene=hooks.get("canvasReady").at(-1);onScene();
assert.equal(livePanel.selected,null);assert.deepEqual(calls.splice(0),[["filter","A",true],["active","A"]]);
canvas.scene=sceneB;
onScene();assert.deepEqual(calls.splice(0),[["filter","B",true],["active","B"]]);
const onToken=hooks.get("createToken").at(-1);onToken({parent:sceneA});assert.equal(calls.length,0);
onToken({parent:sceneB});assert.deepEqual(calls.splice(0),[["filter","B",undefined],["active","B"]]);
const onExpire=hooks.get("eldritchPlaymateActiveChanged").at(-1);onExpire(sceneB);assert.deepEqual(calls.splice(0),[["active","B"]]);
livePanel.monster={id:"the-drowned",matches:t=>t.kind==="drowned"};livePanel.selected="old";const count=livePanel.renderCount;onScene();
assert.equal(livePanel.selected,null);assert.equal(livePanel.renderCount,count+1);
const old=livePanel.renderCount;onToken({parent:sceneB,kind:"drowned"});assert.equal(livePanel.renderCount,old+1);
const {makeEncounter}=await import(new URL("scripts/playmate-logic.mjs",base));
const actor={id:"shared",flags:{}},original={id:"original",name:"Original",actorLink:true,actor},copy={id:"copy",name:"Copy",actorLink:true,actor};
actor.flags[ID]={playmateEncounter:makeEncounter(original,"owner",{},1000,()=>.9,"single-encounter")};
game.time={serverTime:1001};
sceneA.tokens.contents=[copy,original];sceneB.tokens.contents=[copy];
assert.deepEqual(core.compendiumSceneEntities(sceneA).map(row=>row.id),["original"]);
assert.deepEqual(core.compendiumSceneEntities(sceneB).map(row=>row.id),["copy"]);
console.log("PASS: live scene switch refreshes open index/filter and dossiers, stale scene token hooks ignored, Playmate linked duplicates count once.");
