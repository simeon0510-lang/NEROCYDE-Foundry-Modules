import assert from "node:assert/strict";
const hooks=new Map();globalThis.Hooks={on(name,fn){hooks.set(name,[...(hooks.get(name)??[]),fn]);},once(){}};
Math.clamp??=(n,a,b)=>Math.min(b,Math.max(a,n));
const root="../modules/laplas-map-motion/scripts/";
const shared=await import(root+"shared.mjs");
const motion=await import(root+"region-motion.mjs");
const haze=await import(root+"region-haze.mjs");
const merge=await import(root+"region-merge.mjs");
const region={flags:{"laplas-module-2":{motion:{type:"water",strength:80,autoWeather:true,keepFlow:true},haze:{enabled:true,density:50}},laplas:{motion:{type:"plants"}}}};
assert.equal(shared.ID,"laplas-map-motion");assert.equal(shared.ROOT,"modules/laplas-map-motion");
assert.deepEqual(shared.adaptiveEdgeMetrics(500,300,78,20),{lineWidth:78,blur:20});
assert.deepEqual(shared.adaptiveEdgeMetrics(35,200,78,20),{lineWidth:15.75,blur:3.5});
assert(shared.adaptiveEdgeMetrics(1,1,78,20).lineWidth<=0.45);
assert.equal(motion.readMotion(region).type,"water");assert.equal(motion.waterMode(motion.readMotion(region),{weather:"rain"}),"both");assert.equal(motion.waterMode(motion.readMotion(region),{weather:"snow"}),"flow");
assert.equal(haze.hazeSettings(region).enabled,true);assert.equal(haze.hazeSettings(region).density,50);
region.flags[shared.ID]={motion:{type:"off"},haze:{enabled:false}};
assert.equal(motion.readMotion(region).type,"off");assert.equal(haze.hazeSettings(region).enabled,false);
assert.equal(motion.readMotion({flags:{}}).type,"off");assert.equal(haze.hazeSettings({flags:{}}).enabled,false);
const shapes=[{type:"rectangle",x:0,y:0,width:10,height:10},{type:"rectangle",x:20,y:20,width:10,height:10}];
assert.deepEqual(merge.mergedShapes(shapes.map(shape=>({toObject:()=>({shapes:[shape]})}))),shapes);
assert(hooks.has("getRegionPlaceableContextOptions"));assert(hooks.has("canvasReady"));
console.log("PASS: independent Map Motion flag scope, legacy compatibility, off overrides, rain selection, haze and merge geometry");

// Exercise the real mask builder with a deterministic Canvas2D stand-in. Its
// raster alpha vanishes whenever the simulated interior is thinner than the
// erosion width. This catches fixed-width regressions without browser deps.
let thickness=100;
class EdgeContext {
  strokes=[]; last=null;
  clearRect(){this.last=null;}
  fill(){this.last=null;}
  stroke(){
    this.last={width:this.lineWidth,blur:Number(this.filter.match(/[0-9.]+/)?.[0]||0)};
    this.strokes.push(this.last);
  }
  getImageData(){
    const retained=this.last===null||this.last.width+2*this.last.blur<thickness;
    const data=new Uint8ClampedArray(400);
    if(retained)for(let i=3;i<data.length;i+=4)data[i]=255;
    return {data};
  }
}
class FakePath {moveTo(){}lineTo(){}closePath(){}}
globalThis.Path2D=FakePath;
globalThis.document={createElement(){const context=new EdgeContext();return {width:0,height:0,context,getContext:()=>context};}};
class Container{
 constructor(){this.children=[];this.zIndex=0;}
 addChild(child){return this.addChildAt(child,this.children.length);}
 addChildAt(child,index){this.children.splice(index,0,child);child.parent=this;return child;}
 getChildIndex(child){return this.children.indexOf(child);}
 destroy(){this.parent?.children.splice(this.parent.children.indexOf(this),1);}
}
class Geometry {addAttribute(){return this;}addIndex(){return this;}}
class Mesh {constructor(geometry,shader){this.geometry=geometry;this.shader=shader;}destroy(){this.parent?.children.splice(this.parent.children.indexOf(this),1);}}
globalThis.PIXI={
 Texture:{from:surface=>({surface,destroy(){}})},Container,Geometry,Mesh,
 Shader:{from:(_v,_f,uniforms)=>({uniforms})},
 Color:{shared:{setValue(){return {toArray:()=>[1,1,1]};}}}
};
function fakeRegion(width,height){
 const points=[0,0,width,0,width,height,0,height];
 return {id:"r",bounds:{x:0,y:0,width,height},polygons:[{points}],triangulation:{vertices:new Float32Array(points),indices:new Uint16Array([0,1,2,0,2,3])},levels:new Set(),flags:{[shared.ID]:{haze:{enabled:true,density:100,softness:50}}}};
}
function mask(w,h,knownThickness,preserveInterior=true){
 thickness=knownThickness;const r=fakeRegion(w,h);return shared.regionEdgeTexture(r,r.bounds,78,20,{preserveInterior}).surface.context;
}
const wide=mask(270,230,230);
assert.equal(wide.strokes.length,1);assert.equal(wide.strokes[0].width,78);
const narrow=mask(35,230,35),tiny=mask(35,35,35);
assert.equal(narrow.strokes[0].width,15.75);assert.equal(tiny.strokes[0].width,15.75);
assert(narrow.getImageData().data[3]>0&&tiny.getImageData().data[3]>0);
const diagonal=mask(145,140,16);
assert(diagonal.strokes.length>1);assert(diagonal.getImageData().data[3]>0);
const sliver=mask(1,200,0.01);
assert.equal(sliver.last,null);assert(sliver.getImageData().data[3]>0);
const unchangedMotion=mask(35,230,35,false);
assert.equal(unchangedMotion.strokes[0].width,78); // independent water/foliage behavior unchanged
console.log("PASS: adaptive mist softness retains narrow, tiny, diagonal and sub-pixel regions, normal large regions and water mask unchanged.");

thickness=100;
const parent=new Container(),environment=parent.addChild(new Container()),visibility=parent.addChild(new Container()),interfaceLayer=parent.addChild(new Container());
const visibleRegion=fakeRegion(200,200),offRegion=fakeRegion(200,200),wrongLevel=fakeRegion(200,200);
visibleRegion.id="visible";offRegion.id="off";wrongLevel.id="other-level";
offRegion.flags[shared.ID].haze.enabled=false;wrongLevel.levels=new Set(["upper"]);
const scene={regions:{contents:[visibleRegion,offRegion,wrongLevel],has(id){return this.contents.some(r=>r.id===id);},forEach(fn){this.contents.forEach(fn);}}};
for(const r of scene.regions.contents)r.parent=scene;
globalThis.canvas={ready:true,scene,level:{id:"ground"},environment,visibility,primary:{},app:{ticker:{add(){},remove(){}}}};
globalThis.game={user:{isGM:false},time:{serverTime:1000}};
for(const fn of hooks.get("canvasReady"))fn();
const layer=parent.children.find(x=>x.name==="NEROCYDE regional haze");
assert(layer);assert.equal(layer.children.length,1);
assert(parent.children.indexOf(environment)<parent.children.indexOf(layer));assert(parent.children.indexOf(layer)<parent.children.indexOf(visibility));
assert(parent.children.indexOf(visibility)<parent.children.indexOf(interfaceLayer));
visibleRegion.flags[shared.ID].haze.enabled=false;
for(const fn of hooks.get("updateRegion"))fn(visibleRegion,{});
assert(!parent.children.includes(layer));
for(const fn of hooks.get("canvasTearDown"))fn();
console.log("PASS: mist is rendered for players, stays below native fog of war, excludes other levels and is removed when disabled.");

// Invalid imported legacy numeric strings must never propagate NaN/Infinity into GLSL uniforms.
const malformed={flags:{[shared.ID]:{haze:{enabled:true,density:"garbage",speed:"Infinity",direction:"bad",softness:"bad"},motion:{type:"water",direction:"Infinity"}}}};
const safe=haze.hazeSettings(malformed);assert.deepEqual([safe.density,safe.speed,safe.direction,safe.softness],[32,26,145,50]);
assert.equal(motion.readMotion(malformed).direction,145);
console.log("PASS: malformed legacy numeric flags fall back to finite visual settings.");
