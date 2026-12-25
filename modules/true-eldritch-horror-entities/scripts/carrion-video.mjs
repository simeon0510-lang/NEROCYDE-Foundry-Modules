// A separate alpha-preserving player for each in-flight bird. Each clip is
// time-normalized to its phase duration and never loops. Static PNG is used
// while a clip is unavailable or still loading.
export async function createCarrionClip(src, { PIXI=globalThis.PIXI, document=globalThis.document } = {}) {
  const video = document.createElement("video");
  video.muted = video.defaultMuted = true;
  video.loop = false; video.playsInline = true; video.preload = "auto";
  const release = () => { video.pause(); video.removeAttribute("src"); video.load(); };
  try {
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("Carrion clip load timeout")), 8000);
      video.addEventListener("loadeddata", () => { clearTimeout(timeout); resolve(); }, { once:true });
      video.addEventListener("error", () => { clearTimeout(timeout); reject(new Error("Carrion clip unavailable")); }, { once:true });
      video.src = src; video.load();
    });
    if (!Number.isFinite(video.duration) || video.duration <= 0 || !video.videoWidth || !video.videoHeight) throw new Error("Invalid Carrion clip");
    const frame = document.createElement("canvas");
    frame.width = video.videoWidth; frame.height = video.videoHeight;
    const ctx = frame.getContext("2d");
    ctx.drawImage(video,0,0);
    const texture = PIXI.Texture.from(frame);
    let started=false, dead=false, failed=false;
    return {
      texture,
      get usable() { return !dead && !failed; },
      update(progress, phaseMilliseconds) {
        if (dead || failed) return;
        const wanted = Math.max(0, Math.min(video.duration - 0.025, progress * video.duration));
        const rate = Math.max(0.25,Math.min(4,video.duration/(phaseMilliseconds/1000)));
        if (!started) {
          started=true; video.playbackRate=rate; video.currentTime=wanted;
          void video.play().catch(()=>{failed=true;});
        } else if (Math.abs(video.currentTime - wanted) > 0.55 && !video.seeking) {
          video.currentTime=wanted;
        }
        if (video.readyState < 2 || video.seeking) return;
        ctx.clearRect(0,0,frame.width,frame.height);
        ctx.drawImage(video,0,0);
        texture.baseTexture.update();
      },
      destroy() { if (dead) return; dead=true; release(); texture.destroy(true); }
    };
  } catch(error) { release(); throw error; }
}
