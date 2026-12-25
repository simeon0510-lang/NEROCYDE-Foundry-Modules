// Randomized Carrion alarm; independent one-shot sound per bird, never a loop.
export function createCarrionCawManager(createSound, {
  random=Math.random, schedule=setTimeout, cancel=clearTimeout,
  minimumGap=2000, maximumGap=5000, onCaw=()=>{}
} = {}) {
  const active = new Map();
  const unit = () => Math.max(0, Math.min(0.999999999, Number(random()) || 0));
  const gap = () => Math.round(minimumGap+(maximumGap-minimumGap)*unit());
  const samePaths = (a,b) => a.length===b.length && a.every((path,i)=>path===b[i]);
  const alive = (id,entry) => !entry.cancelled && active.get(id)===entry;
  function clearTimer(entry) {
    if(entry.timer!==undefined) { cancel(entry.timer); entry.timer=undefined; }
    if(entry.endTimer!==undefined) { cancel(entry.endTimer);entry.endTimer=undefined; }
  }
  function halt(sound) {
    if(!sound)return;
    try { sound.volume=0; Promise.resolve(sound.stop({fade:0})).catch(()=>{}); } catch {}
  }
  function stop(entry) {
    entry.cancelled=true;clearTimer(entry);halt(entry.sound);entry.sound=undefined;
  }
  function next(id,entry) {
    if(!alive(id,entry))return;
    entry.timer=schedule(()=>{
      entry.timer=undefined;
      if(alive(id,entry))void play(id,entry);
    },gap());
  }
  async function play(id,entry) {
    if(!alive(id,entry))return;
    const alternatives=entry.paths.filter(path=>path!==entry.lastPath);
    const choices=alternatives.length?alternatives:entry.paths;
    const path=choices[Math.floor(unit()*choices.length)];
    entry.lastPath=path;
    let sound;
    try{
      sound=createSound(path);entry.sound=sound;
      await sound.load();
      if(!alive(id,entry)||entry.sound!==sound){halt(sound);return;}
      let finished=false;
      const ended=()=>{
        if(finished)return;finished=true;
        if(entry.endTimer!==undefined){cancel(entry.endTimer);entry.endTimer=undefined;}
        if(!alive(id,entry)||entry.sound!==sound)return;
        entry.sound=undefined;
        next(id,entry);
      };
      // Foundry Sound fires "end" when the buffer naturally completes. Only
      // this callback schedules the next caw; the duration watchdog below is
      // a compatibility fallback for sound backends that omit this event.
      if(typeof sound.on==="function")try{sound.on("end",ended,{once:true});}catch{/* duration watchdog remains active */}
      await sound.play({volume:entry.gain,loop:false});
      if(!alive(id,entry)||entry.sound!==sound){halt(sound);return;}
      if(finished)return;
      try{onCaw(id);}catch{}
      const duration=Number(sound.duration);
      const finishWatch=()=>{
        entry.endTimer=undefined;
        if(!alive(id,entry)||entry.sound!==sound||finished)return;
        if(sound.playing===true){entry.endTimer=schedule(finishWatch,150);return;}
        ended();
      };
      entry.endTimer=schedule(finishWatch,Math.max(100,Number.isFinite(duration)&&duration>0?Math.ceil(duration*1000)+60:250));
    }catch(error){
      if(!alive(id,entry))return;
      if(entry.sound===sound)entry.sound=undefined;
      halt(sound);
      console.warn("Carrion Witness alarm",error);
      next(id,entry);
    }
  }
  function clear() {for(const entry of active.values())stop(entry);active.clear();}
  function sync(targets) {
    for(const [id,entry] of active){
      const wanted=targets.get(id);
      if(!wanted||!samePaths(entry.paths,wanted.paths)||!(wanted.gain>0)){stop(entry);active.delete(id);}
    }
    for(const [id,wanted] of targets){
      if(!wanted.paths?.length||!(wanted.gain>0))continue;
      let entry=active.get(id);
      if(entry){
        const before=entry.gain;entry.gain=wanted.gain;
        if(entry.sound?.playing&&Math.abs(before-entry.gain)>0.01){
          try{entry.sound.volume=entry.gain;}catch{}
        }
        continue;
      }
      entry={paths:[...wanted.paths],gain:wanted.gain,lastPath:null,cancelled:false};
      active.set(id,entry);
      void play(id,entry);
    }
  }
  return {sync,clear};
}
