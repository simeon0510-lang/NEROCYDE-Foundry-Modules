// Each flight phase has one unique cue; repeated ticks or boundary movement
// cannot restart it. All playback is local and distance-scaled.
export function createCarrionWingManager(createSound,{startWindow=450}={}){
  const entries=new Map();
  const halt=sound=>{if(sound)try{sound.volume=0;Promise.resolve(sound.stop({fade:0})).catch(()=>{});}catch{}};
  const stop=entry=>{entry.cancelled=true;halt(entry.sound);entry.sound=undefined;};
  const alive=(id,entry)=>entries.get(id)===entry&&!entry.cancelled;
  async function play(id,entry){
    let sound;
    try{
      sound=createSound(entry.path);entry.sound=sound;await sound.load();
      if(!alive(id,entry)){halt(sound);return;}
      if(typeof sound.on==="function")try{sound.on("end",()=>{if(entry.sound===sound)entry.sound=undefined;},{once:true});}catch{}
      await sound.play({volume:entry.gain,loop:false});
      if(!alive(id,entry))halt(sound);
    }catch{halt(sound);if(entry.sound===sound)entry.sound=undefined;}
  }
  function sync(desired){
    for(const [id,entry]of entries){const wanted=desired.get(id);if(!wanted||wanted.key!==entry.key){stop(entry);entries.delete(id);}}
    for(const [id,wanted]of desired){
      let entry=entries.get(id);
      if(!entry){entry={key:wanted.key,path:wanted.path,gain:wanted.gain,cancelled:false};entries.set(id,entry);
        if(wanted.path&&wanted.gain>0&&wanted.elapsed<=startWindow)void play(id,entry);
        else entry.cancelled=true;
      }else if(!entry.cancelled){
        if(!wanted.path||wanted.path!==entry.path||wanted.gain<=0){stop(entry);continue;}
        const changed=Math.abs(entry.gain-wanted.gain)>.01;entry.gain=wanted.gain;
        if(changed&&entry.sound?.playing)try{entry.sound.volume=entry.gain;}catch{}
      }
    }
  }
  function clear(){for(const entry of entries.values())stop(entry);entries.clear();}
  return {sync,clear};
}
