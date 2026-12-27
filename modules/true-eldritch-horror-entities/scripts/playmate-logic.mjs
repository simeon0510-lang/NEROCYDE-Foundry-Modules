export const ID = "true-eldritch-horror-entities";
export const PLAYMATE_FLAG = "playmateEncounter";
const clamp=(n,min,max,fallback)=>n!==null&&n!==undefined&&!(typeof n==="string"&&!n.trim())&&Number.isFinite(Number(n))?Math.max(min,Math.min(max,Number(n))):fallback;
export const defaults=Object.freeze({delay:7,spin:8,roll:3,reveal:4,fade:1.5,radius:1.55,volume:.75,darkness:true,laugh:true,cry:true,laughPath:"",cryPath:"",heartbeatEnabled:true,heartbeatVolume:.38,heartFastBpm:124,heartSlowBpm:64});
export function normalizeSettings(v={}) {
 if(!v||typeof v!=="object")v={};
 return {delay:clamp(v.delay,0,60,defaults.delay),spin:clamp(v.spin,.25,60,defaults.spin),roll:clamp(v.roll,.25,60,defaults.roll),reveal:clamp(v.reveal,1,30,defaults.reveal),fade:clamp(v.fade,.1,30,defaults.fade),radius:clamp(v.radius,.75,5,defaults.radius),volume:clamp(v.volume,0,1,defaults.volume),darkness:v.darkness!==false,laugh:v.laugh!==false,cry:v.cry!==false,laughPath:String(v.laughPath??""),cryPath:String(v.cryPath??""),heartbeatEnabled:v.heartbeatEnabled!==false,heartbeatVolume:clamp(v.heartbeatVolume,0,1,defaults.heartbeatVolume),heartFastBpm:clamp(v.heartFastBpm,80,150,defaults.heartFastBpm),heartSlowBpm:clamp(v.heartSlowBpm,40,90,defaults.heartSlowBpm)};
}
export function flagHolder(token){return token?.actorLink&&token.actor?token.actor:token;}
export function readEncounter(token){const doc=flagHolder(token);return doc?.flags?.[ID]?.[PLAYMATE_FLAG]??null;}
export function makeEncounter(target,userId,settings,at=Date.now(),random=Math.random,id=globalThis.crypto?.randomUUID?.()??String(at)) {
 const outcome=random()<.5?"top":"ball";
 // Foundry merges nested flag objects. Explicitly reset the previous clear marker.
 return {id,outcome,userId:userId??null,tokenId:target.id,actorId:target.actorLink?target.actor?.id??null:null,at,clearedAt:null,settings:normalizeSettings(settings)};
}
const fraction=(n,d)=>Math.max(0,Math.min(1,d>0?n/d:1));
export function playmatePhase(encounter,now=Date.now()){
 if(!encounter||!["top","ball"].includes(encounter.outcome)||!Number.isFinite(encounter.at))return null;
 if(Number.isFinite(encounter.clearedAt)){
  const s=normalizeSettings(encounter.settings),prior=playmatePhase({...encounter,clearedAt:null},encounter.clearedAt);
  const t=fraction(now-encounter.clearedAt,s.fade*1000);
  if(!prior||t>=1)return null;
  return {...prior,stage:"clearing",hold:false,portrait:false,darkness:prior.darkness*(1-t),clearing:true};
 }
 const s=normalizeSettings(encounter.settings),elapsed=Math.max(0,now-encounter.at),delay=s.delay*1000,duration=(encounter.outcome==="top"?s.spin:s.roll)*1000,stop=delay+duration;
 const t=fraction(elapsed-delay,duration),revealElapsed=elapsed-stop;
 if(encounter.outcome==="top" && revealElapsed>=Math.max(s.reveal,s.fade)*1000)return null;
 const stage=elapsed<delay?"waiting":elapsed<stop?(encounter.outcome==="top"?"spinning":"rolling"):revealElapsed<s.reveal*1000?"reveal":encounter.outcome==="top"?"fading":"residual";
 return {stage,outcome:encounter.outcome,t,hold:elapsed<stop,darkness:s.darkness?(encounter.outcome==="top"&&elapsed>=stop?1-fraction(revealElapsed,s.fade*1000):1):0,red:encounter.outcome==="ball"&&elapsed>=stop,portrait:["waiting","spinning","rolling","reveal"].includes(stage),cueAt:encounter.at+stop,elapsed,revealElapsed,s};
}
export function isPlaymateStunned(token,now=globalThis.game?.time?.serverTime??Date.now()){return playmatePhase(readEncounter(token),now)?.hold===true;}
export function isEligibleViewer(encounter,token,user,preview=false){
 if(!encounter||!token||!user)return false;
 if(user.isGM)return preview;
 if(encounter.userId!==user.id||token.hidden)return false;
 try{return Boolean(token.actor?.testUserPermission?.(user,"OWNER")??token.testUserPermission?.(user,"OWNER")??false);}catch{return false;}
}
export function choosePlaymateTarget(tokens,user,controlled=[]){
 const selected=new Set(controlled.map(t=>t?.document?.id??t?.id)),active=tokens.filter(t=>{const e=readEncounter(t);return e&&isEligibleViewer(e,t,user,user.isGM&&selected.has(t.id));});
 return active.find(t=>selected.has(t.id))??active.find(t=>readEncounter(t)?.tokenId===t.id)??active[0]??null;
}

// The fog opacity rises monotonically while the muted crimson hue blooms and fades across a broad radius.
// Red pulses change colour, not opacity, so they never expose the obscured scene.
export function playmateGradient(x,y,r,phase,reduced=false){
 const raw=phase.red?fraction(phase.revealElapsed,phase.s.fade*1000):0;
 const blend=raw*raw*(3-2*raw),heart=playmateHeartbeat(phase),wave=reduced?.88:.78+.22*(heart?.pulse??0);
 const stops=[[0,0,0],[.52,0,0],[.68,.025,7],[.82,.095,19],[.98,.25,32],[1.16,.43,48],[1.38,.63,62],[1.66,.79,68],[2.0,.90,58],[2.4,.965,40],[2.85,.99,25],[3.4,1,13],[4.1,1,8]];
 const colors=stops.map(([distance,opacity,red])=>{const c=Math.round(red*blend*wave);return "rgba("+c+",0,"+Math.round(c*.20)+","+opacity+") "+(distance*r).toFixed(2)+"px";});
 return "radial-gradient(circle at "+x+"px "+y+"px, "+colors.join(", ")+")";
}

// An event clock drives both the economical local SFX playback and the screen.
// The fast rate stays stable at first; the last 55% of toy motion slows smoothly.
export function playmateHeartbeat(phase){
 if(!phase||phase.clearing)return null;
 const s=phase.s,fast=s.heartFastBpm/60000,slow=Math.min(s.heartSlowBpm,s.heartFastBpm)/60000;
 const delay=s.delay*1000,duration=(phase.outcome==="top"?s.spin:s.roll)*1000,stop=delay+duration,rampAt=delay+duration*.45,rampD=duration*.55;
 const elapsed=phase.elapsed,remaining=Math.max(0,elapsed-rampAt);let cycles,frequency,gain=1;
 const endCycles=fast*rampAt+(fast+slow)*rampD/2;
 if(elapsed<rampAt){cycles=elapsed*fast;frequency=fast;}
 else if(elapsed<stop){const f=remaining/rampD;frequency=fast+(slow-fast)*f;cycles=fast*rampAt+fast*remaining+(slow-fast)*remaining*f/2;}
 else {
  const end=elapsed-stop;
  if(phase.outcome==="top"){gain=Math.max(0,1-end/(s.fade*1000));if(gain<=0)return null;frequency=slow;cycles=endCycles+end*slow;}
  else {const reveal=s.reveal*1000;if(end<reveal){frequency=slow;cycles=endCycles+end*slow;}else {frequency=fast;cycles=endCycles+reveal*slow+(end-reveal)*fast;}}
 }
 const index=Math.floor(cycles),age=(cycles-index)/frequency;
 const skip=index%9===4||index%13===8;
 const lobe=Math.exp(-(((age-23)/64)**2)),second=.58*Math.exp(-(((age-155)/80)**2));
 const pulse=phase.stage==="residual"&&!skip?Math.min(1,lobe+second):0;
 return {index,age,bpm:frequency*60000,gain:s.heartbeatVolume*gain,pulse,skip,enabled:s.heartbeatEnabled};
}
