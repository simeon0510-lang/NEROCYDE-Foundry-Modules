import assert from "node:assert/strict";
import { installEntityDoubleClick, installEntitySelectionGuard } from "../modules/true-eldritch-horror-entities/scripts/entity-interaction.mjs";
let native=0, stopped=0, isGM=true;const opened=[];
class Token { constructor(document){this.document=document;} _onClickLeft2(event, arg){native++;return arg;} }
assert.equal(installEntityDoubleClick(Token, d=>d.eldritch, id=>opened.push(id), ()=>isGM), true);
assert.equal(installEntityDoubleClick(Token, d=>d.eldritch, id=>opened.push(id), ()=>isGM), true);
const event={stopPropagation(){stopped++;}};
assert.equal(new Token({id:"player"})._onClickLeft2(event, 123),123);assert.equal(native,1);assert.equal(stopped,0);
new Token({id:"woods-1",eldritch:true})._onClickLeft2(event);assert.deepEqual(opened,["woods-1"]);assert.equal(native,1);assert.equal(stopped,1);
new Token({id:"woods-2",eldritch:true})._onClickLeft2(event);assert.deepEqual(opened,["woods-1","woods-2"]);
isGM=false;new Token({id:"woods-3",eldritch:true})._onClickLeft2(event);assert.equal(opened.length,2);assert.equal(native,1);
assert.equal(new Token({id:"other"})._onClickLeft2(event,"native"),"native");assert.equal(native,2);
console.log("PASS: GM double click routes only module entities to settings, players cannot open settings, regular token handling unchanged");

let controls=0;class SelectionToken {constructor(document){this.document=document;} _canControl(){return true;} _canHover(){return true;} _canView(){return true;} control(){controls++;return true;} setTarget(){return true;}}
class TokenLayer { constructor(list){this.list=list;} get(id){return this.list.find(t=>t.document.id===id);} setTargets(ids){return [...ids];}}
const entity=new SelectionToken({id:"entity",eldritch:true}), ordinary=new SelectionToken({id:"ordinary"});const layer=new TokenLayer([entity,ordinary]);
installEntitySelectionGuard(SelectionToken,TokenLayer,d=>d?.eldritch,()=>isGM);
isGM=false;const player={isGM:false};assert.equal(entity._canControl(player),false);assert.equal(entity._canHover(player),false);assert.equal(entity._canView(player),false);assert.equal(entity.control({force:true}),false);assert.equal(entity.setTarget(true),false);assert.deepEqual(layer.setTargets(["entity","ordinary"]),["ordinary"]);assert.equal(ordinary.control(),true);assert.equal(controls,1);
isGM=true;assert.equal(entity._canControl({isGM:true}),true);assert.equal(entity.control(),true);assert.deepEqual(layer.setTargets(["entity","ordinary"]),["entity","ordinary"]);
console.log("PASS: GM-only selection including forced, hover and rectangle targeting, ordinary tokens unchanged");
