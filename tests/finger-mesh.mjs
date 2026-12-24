import assert from "node:assert/strict";
import {textureLayout,makeUnifiedFinger,continuousSpine,continuousSilhouette} from "../modules/true-eldritch-horror-entities/scripts/finger-mesh.mjs";
const shaft={width:768,height:99,baseTexture:{resource:{source:"shaft"}}},tip={width:384,height:153,baseTexture:{resource:{source:"tip"}}};
const geometry=textureLayout(shaft,tip);assert(geometry.seamX<shaft.width);assert(geometry.width===geometry.seamX+geometry.tw);assert(geometry.overlap>0);
const canvases=[];const create=()=>{const calls=[];const ctx={drawImage(...args){calls.push(["draw",...args]);},createLinearGradient(){return {addColorStop(){}};},fillRect(){calls.push(["fade"]);}};const canvas={calls,getContext:()=>ctx};canvases.push(canvas);return canvas;};
const unified=makeUnifiedFinger(shaft,tip,create,canvas=>({canvas}));assert.equal(unified.finger.canvas,canvases[0]);assert.equal(canvases[0].calls.length,2);assert.equal(canvases[0].calls[1][2],geometry.seamX);assert(canvases[1].calls.some(call=>call[0]==="fade"));
for(const len of [4,20,80,115,200,400])for(const bend of [0,15,40,65]){const points=continuousSpine(len,bend,37,geometry.seamU);assert.equal(points.length,49);assert.deepEqual(points[0],{x:0,y:0});assert(Math.abs(points.at(-1).x-len)<1e-9);assert(Math.abs(points.at(-1).y)<1e-9);assert(points.slice(1).every((point,i)=>point.x>=points[i].x && Number.isFinite(point.y)));assert(continuousSilhouette(points,10).every(Number.isFinite));}
console.log("PASS: overlapping unified texture, a single continuous spine and taper for short, curled and straight poses");
