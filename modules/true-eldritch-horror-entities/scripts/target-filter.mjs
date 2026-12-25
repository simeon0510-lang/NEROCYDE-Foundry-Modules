import { withEntityOperation } from "./entity-settings.mjs";
import { tokenCenter } from "./creature-ranges.mjs";
const ID="true-eldritch-horror-entities";
const flags=token=>token?.flags?.[ID]??{};
const isCreature=token=>Boolean(flags(token).braizer||flags(token).woodsFingers||flags(token).carrionWitness||flags(token).drowned||flags(token).burrower);
const sceneOf=value=>value?.tokens?.contents?value:value?.parent;
const stringIds=value=>Array.isArray(value)?value.filter(id=>typeof id==="string"):[];
export function hasSceneTargetFilter(scene){return Array.isArray(flags(scene).excludedTargets);}
export function excludedTargetIds(source){
 const scene=sceneOf(source);
 if(!scene)return new Set();
 if(hasSceneTargetFilter(scene))return new Set(stringIds(flags(scene).excludedTargets));
 // Migrate previous per-instance choices by union only until the scene's own list is saved.
 return new Set((scene.tokens?.contents??[]).filter(isCreature).flatMap(token=>stringIds(flags(token).excludedTargets)));
}
export function isTargetExcluded(source,target){return Boolean(target&&target.parent===sceneOf(source)&&excludedTargetIds(source).has(target.id));}
export function targetFilterOptions(value){
 const scene=sceneOf(value);if(!scene)return [];
 const exclusions=excludedTargetIds(scene);
 return (scene.tokens?.contents??[]).filter(token=>!isCreature(token)).map(token=>({id:token.id,name:String(token.name??token.id),hidden:Boolean(token.hidden),excluded:exclusions.has(token.id)})).sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
}
export function setExcludedTargets(value,ids){
 const scene=sceneOf(value);
 if(!globalThis.game?.user?.isGM||!scene||scene!==globalThis.canvas?.scene)return Promise.resolve(false);
 return withEntityOperation(scene,async()=>{
  const permitted=new Set(targetFilterOptions(scene).map(row=>row.id));
  const selected=[...new Set(Array.from(ids??[]).filter(id=>permitted.has(id)))].sort();
  const prior=[...excludedTargetIds(scene)].sort();
  if(!hasSceneTargetFilter(scene)||JSON.stringify(selected)!==JSON.stringify(prior))await scene.update({[`flags.${ID}.excludedTargets`]:selected});
  return true;
 });
}
export function targetFilterChanged(changes){
 return Object.prototype.hasOwnProperty.call(changes??{},`flags.${ID}.excludedTargets`)||Object.prototype.hasOwnProperty.call(changes?.flags?.[ID]??{},"excludedTargets");
}
let highlight,hovered;
export function clearTargetHighlight(){if(highlight&&!highlight.destroyed)highlight.destroy();highlight=undefined;hovered=undefined;}
export function highlightTarget(token){
 clearTargetHighlight();
 if(!globalThis.game?.user?.isGM||!globalThis.canvas?.ready||!canvas.interface||!token?.object||token.parent!==canvas.scene||token.level!==canvas.level?.id)return;
 const center=tokenCenter(token);if(!center)return;
 const grid=token.parent.grid.size,hw=(token.object.w??token.width*grid)/2,hh=(token.object.h??token.height*grid)/2,pad=grid*0.08;
 highlight=new PIXI.Graphics();highlight.name="Eldritch Horror target filter hover";highlight.eventMode="none";highlight.interactiveChildren=false;
 const line=Math.max(2,3/(canvas.stage?.scale?.x||1));
 highlight.lineStyle(line,0x7debf3,1).beginFill(0x7debf3,0.13).drawRoundedRect(center.x-hw-pad,center.y-hh-pad,hw*2+pad*2,hh*2+pad*2,Math.min(12,pad)).endFill();
 canvas.interface.addChild(highlight);hovered=token;
}
export function refreshTargetHighlight(token){if(hovered?.id===token.id)highlightTarget(token);}
Hooks.on("canvasTearDown",clearTargetHighlight);
Hooks.on("refreshToken",token=>refreshTargetHighlight(token.document??token));
