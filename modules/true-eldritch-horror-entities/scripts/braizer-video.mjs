// One shared video texture per viewed scene, silent and composited as light.
export function loopBlend(time,duration,transition=0.28){
 if(!Number.isFinite(time)||!Number.isFinite(duration)||duration<=0)return 0;
 const span=Math.min(transition,duration/3),x=Math.max(0,Math.min(1,(time-duration+span)/span));
 return x*x*(3-2*x);
}
export async function createBraizerVideo(src,{PIXI=globalThis.PIXI,document=globalThis.document}={}){
 const video=document.createElement("video");video.muted=true;video.defaultMuted=true;video.loop=true;video.playsInline=true;video.preload="auto";
 try{
  await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(new Error("Braizer video load timeout")),8000);
   video.addEventListener("loadeddata",()=>{clearTimeout(timer);resolve();},{once:true});
   video.addEventListener("error",()=>{clearTimeout(timer);reject(new Error("Braizer video unavailable"));},{once:true});
   video.src=src;video.load();
  });
  const first=document.createElement("canvas"),frame=document.createElement("canvas");
  first.width=frame.width=video.videoWidth;first.height=frame.height=video.videoHeight;
  const ctx=frame.getContext("2d"),firstCtx=first.getContext("2d");
  firstCtx.drawImage(video,0,0);ctx.drawImage(first,0,0);
  const texture=PIXI.Texture.from(frame);let dead=false,failed=false,starting=false,requested=false;
  const player={texture,video,get usable(){return !dead&&!failed;},
   update(active=true){
    if(dead||failed)return;
    requested=active;
    if(!active){video.pause();return;}
    if(video.paused&&!starting){starting=true;void video.play().then(()=>{if(!requested||dead)video.pause();}).catch(()=>{failed=true;}).finally(()=>starting=false);}
    if(video.readyState<2)return;
    ctx.globalAlpha=1;ctx.drawImage(video,0,0);
    const alpha=loopBlend(video.currentTime,video.duration);
    if(alpha>0){ctx.globalAlpha=alpha;ctx.drawImage(first,0,0);ctx.globalAlpha=1;}
    texture.baseTexture.update();
   },
   destroy(){if(dead)return;dead=true;requested=false;video.pause();video.removeAttribute("src");video.load();texture.destroy(true);}
  };
  return player;
 }catch(error){video.pause();video.removeAttribute("src");video.load();throw error;}
}
