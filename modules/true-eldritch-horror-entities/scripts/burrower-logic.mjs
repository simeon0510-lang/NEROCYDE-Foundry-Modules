import { isTargetExcluded } from "./target-filter.mjs";
import { radiusInPixels,insideCircle,clampVector,tokenCenter } from "./creature-ranges.mjs";
import { isHorror,controllerFor,soundPath,volumePercent } from "./braizer-logic.mjs";
export const BURROWER_ID="true-eldritch-horror-entities",BURROWER_TITLE="The Burrower";
export const BURROWER_ART=`modules/${BURROWER_ID}/assets/burrower-grip.png`;
export const BURROWER_AUDIO=`modules/${BURROWER_ID}/assets/burrower-move.ogg`;
export const burrowerState=token=>token?.flags?.[BURROWER_ID]?.burrower;
export const burrowerMatches=token=>Boolean(burrowerState(token));
const finite=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y);
const point=p=>({x:p.x,y:p.y});
const clamp=(v,min,max,fallback)=>v===undefined||v===null||v===""||!Number.isFinite(Number(v))?fallback:Math.max(min,Math.min(max,Number(v)));
export function burrowerSettings(state={}){return {reach:clamp(state.reach,.5,100,10),armed:state.armed!==false,screenEffects:state.screenEffects!==false,gripEnabled:state.gripEnabled!==false,gripScale:clamp(state.gripScale,.5,2.5,1.5),gripArt:imagePath(state.gripArt),moveEnabled:state.moveEnabled!==false,moveAudio:soundPath(state.moveAudio),moveVolume:volumePercent(state.moveVolume,55),soundRadius:clamp(state.soundRadius,.5,100,12)};}
function imagePath(value){const s=String(value??"").trim().replaceAll("\\","/");return s&&!/^(?:[a-z]+:|\/)/i.test(s)&&!s.split("/").includes("..")&&/\.(?:png|webp|jpg|jpeg)$/i.test(s)?s:"";}
export const burrowerCenter=token=>token?.getCenterPoint?.()??tokenCenter(token);
export function burrowerAnchor(source){const state=burrowerState(source);return finite(state?.anchor)?point(state.anchor):burrowerCenter(source);}
export function burrowerPosition(source){const state=burrowerState(source),anchor=burrowerAnchor(source),radius=radiusInPixels(source,burrowerSettings(state).reach),p=finite(state?.position)?state.position:anchor;if(!finite(anchor)||!finite(p))return null;const v=clampVector({x:p.x-anchor.x,y:p.y-anchor.y},radius);return {x:anchor.x+v.x,y:anchor.y+v.y};}
export const burrowerController=(state,users,activeGM)=>controllerFor(state,users,activeGM);
export function burrowerEligible(source,target){return Boolean(source&&target&&source!==target&&target.parent===source.parent&&target.level===source.level&&!target.hidden&&!isHorror(target)&&!burrowerMatches(target)&&!isTargetExcluded(source,target)&&finite(burrowerCenter(target)));}
export function burrowerHeld(source,target){const state=burrowerState(source);return Boolean(state&&state.heldId===target?.id&&!source.hidden&&burrowerSettings(state).armed&&burrowerEligible(source,target));}
const same=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)<1e-6;
// Exact clipped fraction of one accepted straight path segment inside the fixed zone.
export function clipBurrowerSegment(anchor,radius,a,b){
  if(!finite(anchor)||!finite(a)||!finite(b)||!(radius>0))return null;
  const dx=b.x-a.x,dy=b.y-a.y,px=a.x-anchor.x,py=a.y-anchor.y,aa=dx*dx+dy*dy;if(aa<=1e-12)return null;
  const bb=2*(px*dx+py*dy),cc=px*px+py*py-radius*radius,disc=bb*bb-4*aa*cc;if(disc<0)return null;
  const root=Math.sqrt(Math.max(0,disc)),lo=Math.max(0,(-bb-root)/(2*aa)),hi=Math.min(1,(-bb+root)/(2*aa));if(hi-lo<=1e-9)return null;
  return {a:{x:a.x+dx*lo,y:a.y+dy*lo},b:{x:a.x+dx*hi,y:a.y+dy*hi},length:Math.sqrt(aa)*(hi-lo)};
}
const lerp=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
function distanceToFootprint(position,target,hx,hy,grab){return Math.hypot(Math.max(0,Math.abs(position.x-target.x)-hx),Math.max(0,Math.abs(position.y-target.y)-hy))-grab;}
function constrain(anchor,radius,p){const v=clampVector({x:p.x-anchor.x,y:p.y-anchor.y},radius);return {x:anchor.x+v.x,y:anchor.y+v.y};}
function towards(position,target,distance){const len=Math.hypot(target.x-position.x,target.y-position.y);return len<=distance||len<1e-9?point(target):lerp(position,target,distance/len);}
// Integrate a moving target and the same geometric distance budget. Short
// substeps detect a moving footprint without overshooting; bisection locates
// exact first contact within a substep. No distance is banked after obstruction.
export function pursueBurrowerSegment(position,segment,anchor,radius,footprint,grid,clearPath=()=>true){
  const hx=Math.max(1,Number(footprint.width)||grid)/2,hy=Math.max(1,Number(footprint.height)||grid)/2,grab=grid*.12;
  let pos=point(position),travel=0;
  const count=Math.max(1,Math.min(4096,Math.ceil(segment.length/Math.max(1,grid*.04))));
  for(let i=0;i<count;i++){
    const from=lerp(segment.a,segment.b,i/count),to=lerp(segment.a,segment.b,(i+1)/count),budget=segment.length/count;
    if(distanceToFootprint(pos,from,hx,hy,grab)<=0&&clearPath(pos,from))return {position:pos,contact:from,travel};
    const candidate=constrain(anchor,radius,towards(pos,to,budget));
    if(!clearPath(pos,candidate)){if(distanceToFootprint(pos,to,hx,hy,grab)<=0&&clearPath(pos,to))return {position:pos,contact:to,travel};continue;}
    if(distanceToFootprint(candidate,to,hx,hy,grab)<=0&&clearPath(candidate,to)){
      let lo=0,hi=1;for(let j=0;j<20;j++){const mid=(lo+hi)/2;if(distanceToFootprint(lerp(pos,candidate,mid),lerp(from,to,mid),hx,hy,grab)<=0)hi=mid;else lo=mid;}
      const stopped=lerp(pos,candidate,hi);travel+=Math.hypot(stopped.x-pos.x,stopped.y-pos.y);return {position:stopped,contact:lerp(from,to,hi),travel};
    }
    travel+=Math.hypot(candidate.x-pos.x,candidate.y-pos.y);pos=candidate;
  }
  return {position:pos,contact:null,travel};
}
export function reconcileBurrower(source,candidates){
  const state=burrowerState(source);if(!state)return null;const settings=burrowerSettings(state),anchor=burrowerAnchor(source),radius=radiusInPixels(source,settings.reach),patch={};
  const valid=id=>(candidates??[]).find(t=>t.id===id&&burrowerEligible(source,t));
  if(!settings.armed||source.hidden||!valid(state.heldId)){if(state.heldId)Object.assign(patch,{heldId:null,heldAt:null});}
  if(state.targetId&&(!settings.armed||source.hidden||!valid(state.targetId)||!insideCircle(anchor,burrowerCenter(valid(state.targetId)),radius)))patch.targetId=null;
  if(state.motionTargetId&&(!settings.armed||!valid(state.motionTargetId)||source.hidden))Object.assign(patch,{motionUntil:0,motionTargetId:null});
  const spent=valid(state.spentId);if(state.spentId&&(!spent||!insideCircle(anchor,burrowerCenter(spent),radius)))patch.spentId=null;
  return Object.keys(patch).length?patch:null;
}
// Only accepted non-teleport displacement contributes distance. Incoming
// events are serialized per creature, so competing tokens cannot double it.
export function planBurrowerMove(source,target,segments,candidates,now,clearPath=()=>true){
  const state=burrowerState(source),settings=burrowerSettings(state);if(!state)return {patch:null,contact:null,travel:0};
  const anchor=burrowerAnchor(source),radius=radiusInPixels(source,settings.reach);let position=burrowerPosition(source),locked=state.targetId??null,spent=state.spentId??null;
  if(!settings.armed||source.hidden||state.heldId||!burrowerEligible(source,target)||!position||!radius)return {patch:reconcileBurrower(source,candidates),contact:null,travel:0};
  const other=(candidates??[]).find(t=>t.id===locked);if(locked&&locked!==target.id){if(other&&burrowerEligible(source,other)&&insideCircle(anchor,burrowerCenter(other),radius))return {patch:null,contact:null,travel:0};locked=null;}
  let travel=0,contact=null;const grid=source.parent.grid.size,footprint={width:(Number(target.width)||1)*grid,height:(Number(target.height)||1)*grid};
  for(const seg of segments??[]){
    if(!seg.accepted||(seg.level!==undefined&&seg.level!==source.level)){if(locked===target.id)locked=null;if(spent===target.id&&!insideCircle(anchor,seg.b,radius))spent=null;continue;}
    if(spent===target.id){if(!insideCircle(anchor,seg.a,radius))spent=null;else {if(!insideCircle(anchor,seg.b,radius))spent=null;continue;}}
    const clipped=clipBurrowerSegment(anchor,radius,seg.a,seg.b);
    if(!clipped){if(locked===target.id&&!insideCircle(anchor,seg.b,radius))locked=null;continue;}
    locked=target.id;
    const result=pursueBurrowerSegment(position,clipped,anchor,radius,footprint,grid,clearPath);position=result.position;travel+=result.travel;
    if(result.contact){contact=result.contact;break;}
    if(!insideCircle(anchor,seg.b,radius))locked=null;
  }
  const patch={};if(!same(position,burrowerPosition(source)))patch.position=position;
  if(locked!==state.targetId)patch.targetId=locked;
  if(spent!==state.spentId)patch.spentId=spent;
  if(contact)Object.assign(patch,{heldId:target.id,heldAt:now,targetId:target.id,motionUntil:0,motionTargetId:null});
  else if(travel>1e-6)Object.assign(patch,{motionStart:Number(state.motionUntil)>now?Number(state.motionStart??now):now,motionUntil:now+650,motionTargetId:target.id});
  return {patch:Object.keys(patch).length?patch:null,contact,travel};
}
// Foundry v14's moveToken hook reports operation._movement.passed.waypoints;
// pending/planned waypoints and raw updateToken positions are intentionally unused.
export function acceptedBurrowerSegments(target,movement,actions={}){
  const waypoints=[movement?.origin,...(movement?.passed?.waypoints??[])].filter(Boolean),result=[];
  for(let i=1;i<waypoints.length;i++){const a=waypoints[i-1],b=waypoints[i],p=target.getCenterPoint?.(a)??a,q=target.getCenterPoint?.(b)??b;if(!finite(p)||!finite(q))continue;
    const levelA=a.level??target.level,levelB=b.level??target.level;
    result.push({a:point(p),b:point(q),level:levelB,accepted:levelA===levelB&&b.action!=="displace"&&actions[b.action]?.teleport!==true&&!same(p,q)});
  }return result;
}

export function burrowerMoveCue(state,available=true){const settings=burrowerSettings(state);return settings.moveEnabled?settings.moveAudio||(available?BURROWER_AUDIO:""):"";}
export function burrowerMoveGain(source,listeners,candidates=source?.parent?.tokens?.contents,at=globalThis.game?.time?.serverTime??Date.now()){
  const state=burrowerState(source),settings=burrowerSettings(state);if(!state||source.hidden||!settings.armed||!settings.moveEnabled||state.heldId||Number(state.motionUntil)<=at||!candidates?.some(t=>t.id===state.motionTargetId&&burrowerEligible(source,t)))return 0;
  const origin=burrowerPosition(source),radius=radiusInPixels(source,settings.soundRadius);if(!origin||!radius)return 0;
  const fadeIn=Math.min(1,Math.max(0,(at-Number(state.motionStart??at))/100)),fadeOut=Math.min(1,Math.max(0,(Number(state.motionUntil)-at)/225)),envelope=fadeIn*fadeOut;let gain=0;
  for(const listener of listeners??[]){if(listener.level!==source.level||!listener.point)continue;const d=Math.hypot(listener.point.x-origin.x,listener.point.y-origin.y);if(d<radius)gain=Math.max(gain,(1-d/radius)*settings.moveVolume/100*envelope);}
  return gain;
}
export function burrowerMoveTargets(tokens,listeners,available,at){const result=new Map();for(const t of tokens){const path=burrowerMoveCue(burrowerState(t),available),gain=burrowerMoveGain(t,listeners,undefined,at);if(path&&gain>0)result.set(path,Math.max(gain,result.get(path)??0));}return result;}
