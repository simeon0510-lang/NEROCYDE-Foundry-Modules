// Visual-only windup pose, independent from the creature's contact radius.
const clamp = (v,min,max) => Math.min(max,Math.max(min,v));
const ease = x => x*x*(3-2*x);
export function waitingVector(vector, grid) {
  const length = Math.hypot(vector.x,vector.y);
  if (!length || !Number.isFinite(length)) return {x:0,y:0};
  const visibleLength = Math.min(length*0.53, grid*1.15);
  return { x:vector.x*visibleLength/length, y:vector.y*visibleLength/length };
}
export function fingerBend(mode, length, grid, elapsed, windup, impact) {
  if (mode === "grip") return 0;
  if (mode === "watch") return Math.min(length*0.57, grid*0.62);
  const attacking = mode === "strike" || mode === "capture";
  const straightness = mode === "grip" ? 1 : attacking ? ease(clamp((elapsed-windup)/(impact-windup),0,1)) : 0;
  // Preserve the curled pose into the windup. It straightens only during the strike.
  if (attacking) return Math.min(length*0.57, grid*0.62)*(1-straightness);
  return Math.min(length*0.34,grid*0.30)*(1-ease(clamp(length/(grid*2.4),0,1)));
}
