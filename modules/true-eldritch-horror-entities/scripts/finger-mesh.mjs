// Compose the existing artwork in the renderer, then bend it with one continuous rope.
// The claw and bark never move as independent display objects.
export function textureLayout(shaft, tip) {
  const tipScale = shaft.height / tip.height * 1.04;
  const tw = Math.max(1,Math.round(tip.width*tipScale)), th=Math.max(1,Math.round(tip.height*tipScale));
  const overlap = Math.max(1,Math.min(Math.round(tw*0.24),Math.round(shaft.width*0.28)));
  const width=shaft.width+tw-overlap, height=Math.max(shaft.height,th), seamX=shaft.width-overlap;
  return {width,height,tw,th,overlap,seamX,seamU:seamX/width,shaftY:(height-shaft.height)/2,tipY:(height-th)/2};
}
function source(texture) { return texture?.baseTexture?.resource?.source; }
export function makeUnifiedFinger(shaft, tip, createCanvas = () => document.createElement("canvas"), textureFrom = canvas => PIXI.Texture.from(canvas)) {
  const shaftSource=source(shaft), tipSource=source(tip);
  if (!shaftSource || !tipSource) return null;
  const layout=textureLayout(shaft,tip), board=createCanvas(), overlay=createCanvas();
  board.width=layout.width;board.height=layout.height;overlay.width=layout.tw;overlay.height=layout.height;
  const ctx=board.getContext("2d"), blend=overlay.getContext("2d");
  if (!ctx || !blend) return null;
  ctx.drawImage(shaftSource,0,layout.shaftY,shaft.width,shaft.height);
  blend.drawImage(tipSource,0,layout.tipY,layout.tw,layout.th);
  // Blend the artwork across a real overlap, not two touching edges. No blank pixels
  // can appear between the segments when the single rope deforms.
  blend.globalCompositeOperation="destination-in";
  const gradient=blend.createLinearGradient(0,0,layout.overlap,0);
  gradient.addColorStop(0,"rgba(0,0,0,0)");gradient.addColorStop(1,"rgba(0,0,0,1)");
  blend.fillStyle=gradient;blend.fillRect(0,0,overlay.width,overlay.height);
  ctx.drawImage(overlay,layout.seamX,0);
  return {finger:textureFrom(board),seamU:layout.seamU};
}
// Keep the claw's artwork at a consistent approximate size while the rest stretches.
export function continuousSpine(length,bend,tipLength,seamU,count=49) {
  const tip=Math.min(length*0.75,Math.max(0,tipLength));const body=length-tip;
  return Array.from({length:count},(_,index)=>{
    const u=index/(count-1);
    const x=u<=seamU ? body*u/seamU : body+tip*(u-seamU)/(1-seamU);
    const f=length>0?x/length:0;return {x,y:4*bend*f*(1-f)};
  });
}
// Texture-failure fallback also uses a single tapered silhouette, not a loose tip.
export function continuousSilhouette(points,thickness) {
  const left=[],right=[];for(let i=0;i<points.length;i++){
    const a=points[Math.max(0,i-1)],b=points[Math.min(points.length-1,i+1)],p=points[i];
    const dx=b.x-a.x,dy=b.y-a.y,n=Math.hypot(dx,dy)||1,f=i/(points.length-1);
    const half=thickness*0.5*(f<0.72?1:Math.max(0.025,(1-f)/0.28));
    left.push(p.x-dy/n*half,p.y+dx/n*half);right.unshift(p.x+dy/n*half,p.y-dx/n*half);
  }return [...left,...right];
}
