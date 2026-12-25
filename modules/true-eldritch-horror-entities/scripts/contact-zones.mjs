import { insideCircle } from "./creature-ranges.mjs";
export function contactSettings(state, fallback = 4) {
  const value = Number(state?.reach);
  const reach = Number.isFinite(value) && value > 0 ? Math.min(50, Math.max(0.5, value)) : fallback;
  const inner = Number(state?.innerReach);
  const innerReach = Number.isFinite(inner) && inner > 0 ? Math.min(reach, Math.max(0.5, inner)) : Math.max(0.5, reach / 2);
  const waitOutside = state?.waitOutside !== false;
  return { reach, innerReach, waitOutside, visibleWhileWaiting: state?.visibleWhileWaiting !== false, showSpawnShadow: state?.showSpawnShadow === true, contactReach: waitOutside ? innerReach : reach };
}
// Intersect a virtual token's traveled segment with the contact circle. A tiny inward
// offset keeps the rounded scene placement on the inside of the circle.
export function firstCircleEntry(origin, start, end, radius) {
  if (insideCircle(origin, start, radius)) return start;
  if (!origin || !start || !end || !(radius > 0)) return null;
  const dx=end.x-start.x, dy=end.y-start.y, ox=start.x-origin.x, oy=start.y-origin.y;
  const a=dx*dx+dy*dy, b=2*(ox*dx+oy*dy), c=ox*ox+oy*oy-radius*radius;
  if (!a) return null;
  const discriminant=b*b-4*a*c;
  if (discriminant < 0) return null;
  const t=(-b-Math.sqrt(discriminant))/(2*a), exit=(-b+Math.sqrt(discriminant))/(2*a);
  if (t < 0 || t > 1 || exit < t) return null;
  const inset=Math.min((exit-t)/2, 1/Math.sqrt(a), 1-t), q=t+Math.max(0,inset);
  return {x:start.x+dx*q,y:start.y+dy*q};
}
export function movementContact(origin, radius, positions) {
  for (let i=0;i<positions.length;i++) {
    const {point, teleport=false, sameLevel=true}=positions[i];
    if (!sameLevel) continue;
    const previous=positions[i-1];
    const contact=(!teleport && previous?.sameLevel) ? firstCircleEntry(origin,previous.point,point,radius)
      : insideCircle(origin,point,radius) ? point : null;
    if (contact) return contact;
  }
  return null;
}

// The visibility toggle controls the artwork for every viewer, including the GM.
// GM radius overlays are independent, and capture/strike/grip always reveal the entity.
export function waitingArtworkVisible(state) {
  const mode = state?.motion?.mode;
  return !["watch", "ambush"].includes(mode) || contactSettings(state).visibleWhileWaiting;
}

// Spawn shadow is an opt-in visual aid. It must not bypass hidden waiting art
// or the native hidden-token setting. Legacy entities have no explicit flag.
export function spawnShadowVisible(state,hidden=false){return !hidden&&state?.showSpawnShadow===true&&waitingArtworkVisible(state);}
