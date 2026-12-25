import assert from "node:assert/strict";
const hooks = new Map(); globalThis.Hooks = { once() {}, on(name,fn) { hooks.set(name, [...hooks.get(name) ?? [],fn]); } };
Math.clamp ??= (v,a,b) => Math.min(b,Math.max(a,v));
const scene = { grid: { size: 100, distance: 2 }, tokens: { contents: [], get(id) { return this.contents.find(t=>t.id === id); } } };
const id = "true-eldritch-horror-entities";
const token = (id,x,y,flag={}) => ({ id, parent: scene, level: "one", hidden: false, flags: flag, object: { center: {x,y}, bounds: {contains:()=>true}, checkCollision:()=>false }, getCenterPoint(){return this.object.center;}, async update(patch) { for(const [key,value] of Object.entries(patch)){const keys=key.split(".");let here=this;for(const k of keys.slice(0,-1))here=here[k]??={};here[keys.at(-1)]=value;}return this;},async setFlag(ns,key,value){const prev=this.flags[ns]?.[key]??{};this.flags[ns]??={}; this.flags[ns][key]={...prev,...value,motion:value.motion?{...prev.motion,...value.motion}:prev.motion};return this;}});
const source = token("source",100,100,{[id]:{woodsFingers:{reach:4}}});
const boundary = token("edge",300,100), outside = token("outside",300.01,100), anotherLevel = token("upstairs",100,100,{[id]:{woodsFingers:{reach:10}}});anotherLevel.level="two";
scene.tokens.contents=[source,boundary,outside,anotherLevel];
const drawn=[]; let destroyed=0;
class Graphics { clear(){drawn.length=0;return this;} lineStyle(){return this;} beginFill(){return this;} drawCircle(x,y,r){drawn.push({x,y,r});return this;} endFill(){return this;} destroy(){this.destroyed=true;destroyed++;}}
globalThis.PIXI={Graphics};
globalThis.canvas={ready:true,scene,level:{id:"one"},stage:{scale:{x:1}},interface:{addChild(){}},tokens:{placeables:[]}};
globalThis.game={user:{isGM:true,targets:new Set()},time:{serverTime:Date.now()}};
globalThis.foundry={applications:{api:{ApplicationV2:class {},HandlebarsApplicationMixin: Base=>Base}}};
const warnings=[];globalThis.ui={notifications:{warn:m=>warnings.push(m)}};game.i18n={localize:m=>m};
const ranges=await import("../modules/true-eldritch-horror-entities/scripts/creature-ranges.mjs");
const horror=await import("../modules/true-eldritch-horror-entities/scripts/woods-fingers.mjs");
assert.equal(ranges.radiusInPixels(source,4),200);assert.equal(horror.eligibleWithinReach(source,boundary,4),true);assert.equal(horror.eligibleWithinReach(source,outside,4),false);
assert.equal(ranges.sceneRanges(scene,"one").length,2);
assert.equal(ranges.toggleCreatureRadii(),true);assert.deepEqual(drawn,[{x:100,y:100,r:200},{x:100,y:100,r:100}]);
source.object.center={x:110,y:100};ranges.refreshCreatureRadii();assert.deepEqual(drawn,[{x:110,y:100,r:200},{x:110,y:100,r:100}]);source.object.center={x:100,y:100};
ranges.registerRangeProvider("future",t=>t.id==="edge"?{reach:2}:null);assert.equal(ranges.sceneRanges(scene,"one").length,3);
game.user.isGM=false;assert.equal(ranges.toggleCreatureRadii(),false);ranges.refreshCreatureRadii();assert.equal(destroyed,1);game.user.isGM=true;
const selected = doc=>({ id:doc.id, document:doc, center:doc.object.center });
game.user.targets=new Set([selected(outside)]);await horror.command(source,"strike",4);assert.equal(warnings.length,0,"out-of-range attempts do not display a toast");assert.equal(source.flags[id].woodsFingers.motion,undefined);
game.user.targets=new Set([selected(boundary)]);await horror.command(source,"strike",4);assert.equal(source.flags[id].woodsFingers.motion.targetId,"edge");
// A target leaves the circle after the virtual strike starts. It must not become gripped at impact.
const state=source.flags[id].woodsFingers;game.time.serverTime=state.motion.start+state.motion.duration;boundary.object.center={x:301,y:100};await horror.advanceAmbush(source,state);assert.equal(source.flags[id].woodsFingers.motion.targetId,null);
// A previously held token outside the current radius must be released rather than obstruct movement.
source.flags[id].woodsFingers={reach:4,motion:{mode:"grip",targetId:"edge",to:{x:200,y:0},from:{x:200,y:0},duration:0}};await horror.advanceAmbush(source,source.flags[id].woodsFingers);assert.equal(source.flags[id].woodsFingers.motion.mode,"hide");
await horror.applyReach(source,2);assert.equal(source.flags[id].woodsFingers.reach,2);assert.equal(ranges.sceneRanges(scene,"one").find(r=>r.tokenId==="source" && r.kind==="warning").radius,100);
console.log("PASS: exact fantasy range boundary, GM-only overlays, future providers, moving target, held target leaving range, independent radius changes");

const filter=await import("../modules/true-eldritch-horror-entities/scripts/target-filter.mjs");
scene.flags={};scene.update=async patch=>{for(const [key,value] of Object.entries(patch)){const keys=key.split(".");let obj=scene;for(const k of keys.slice(0,-1))obj=obj[k]??={};obj[keys.at(-1)]=value;}return scene;};
boundary.object.center={x:180,y:100};await filter.setExcludedTargets(source,[boundary.id]);assert.equal(horror.eligibleWithinReach(source,boundary,2),false);assert.equal(filter.isTargetExcluded(anotherLevel,boundary),true);
await filter.setExcludedTargets(source,[]);assert.equal(horror.eligibleWithinReach(source,boundary,2),true);
source.flags[id].woodsFingers={reach:4,motion:{mode:"grip",targetId:"edge",to:{x:80,y:0},from:{x:80,y:0},duration:0}};
assert(horror.isStunned(boundary));const movementResults=(hooks.get("preMoveToken")??[]).map(fn=>fn(boundary));assert(movementResults.includes(false));assert.equal(warnings.length,0,"stunned token blocks movement silently");
await filter.setExcludedTargets(source,[boundary.id]);assert(!horror.isStunned(boundary));
console.log("PASS: Woods Fingers respects shared scene exclusions and movement is silently blocked");

let hoverBox=null,hoverDestroyed=0;
class HoverGraphics{lineStyle(){return this;}beginFill(){return this;}drawRoundedRect(...r){hoverBox=r;return this;}endFill(){return this;}destroy(){this.destroyed=true;hoverDestroyed++;}}
PIXI.Graphics=HoverGraphics;boundary.width=boundary.height=1;
filter.highlightTarget(boundary);assert(hoverBox&&hoverBox[2]>100);filter.clearTargetHighlight();assert(hoverDestroyed>0);
hoverBox=null;game.user.isGM=false;filter.highlightTarget(boundary);assert.equal(hoverBox,null);game.user.isGM=true;
console.log("PASS: hover highlights the actual target footprint for GM only and clears without selecting the token");
