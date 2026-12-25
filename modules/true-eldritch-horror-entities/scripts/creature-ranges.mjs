// Scene-space distances and the GM-only range overlay share one geometry definition.
export function radiusInPixels(token, reach) {
  const grid = token?.parent?.grid;
  const radius = Number(reach) * Number(grid?.size) / Number(grid?.distance);
  return Number.isFinite(radius) && radius > 0 ? radius : 0;
}
export function tokenCenter(token) { return token?.object?.center ?? token?.getCenterPoint?.(); }
export function insideCircle(origin, point, radius) {
  return Boolean(origin && point && Number.isFinite(radius) && radius > 0
    && Math.hypot(point.x - origin.x, point.y - origin.y) <= radius);
}
export function withinCreatureReach(token, point, reach) {
  return insideCircle(tokenCenter(token), point, radiusInPixels(token, reach));
}
export function clampVector(vector, radius) {
  const length = Math.hypot(vector.x, vector.y);
  if (!radius || !Number.isFinite(length)) return { x: 0, y: 0 };
  if (length <= radius) return vector;
  const scale = radius / length;
  return { x: vector.x * scale, y: vector.y * scale };
}
const providers = new Map();
let enabled = false;
let graphic;
export function registerRangeProvider(id, getRange) {
  if (typeof id !== "string" || typeof getRange !== "function") throw new TypeError("Invalid creature range provider");
  providers.set(id, getRange);
  refreshCreatureRadii();
}
export function sceneRanges(scene, level) {
  const result = [];
  for (const token of scene?.tokens?.contents ?? []) {
    if (token.level !== level) continue;
    for (const getRange of providers.values()) {
      const entry = getRange(token);
      if (!entry) continue;
      const defaultCenter = tokenCenter(token);
      // Providers may describe multiple concentric game zones; single-zone providers still work.
      for (const zone of entry.zones ?? [entry]) {
        const radius = radiusInPixels(token, zone.reach),center=zone.center??defaultCenter;
        if (center && radius) result.push({ tokenId: token.id, center, radius, color: zone.color ?? 0xe79b73, kind: zone.kind });
      }
    }
  }
  return result;
}
function clearGraphic() {
  if (graphic && !graphic.destroyed) graphic.destroy();
  graphic = undefined;
}
export function refreshCreatureRadii() {
  if (!enabled || !globalThis.game?.user?.isGM || !globalThis.canvas?.ready || !canvas.interface) {
    clearGraphic(); return;
  }
  if (!graphic || graphic.destroyed) {
    graphic = new PIXI.Graphics();
    graphic.name = "Eldritch Horror | GM creature ranges";
    graphic.eventMode = "none";
    graphic.interactiveChildren = false;
    canvas.interface.addChild(graphic);
  }
  graphic.clear();
  const width = Math.max(1.5, 2 / (canvas.stage?.scale?.x || 1));
  for (const { center, radius, color, kind } of sceneRanges(canvas.scene, canvas.level?.id)) {
    // Sound-only zones use an outline, not the filled gameplay radii.
    graphic.lineStyle(width, color, 0.9).beginFill(color, kind==="sound"?0:0.075).drawCircle(center.x, center.y, radius).endFill();
  }
}
export function toggleCreatureRadii() {
  if (!globalThis.game?.user?.isGM || !globalThis.canvas?.ready) return false;
  enabled = !enabled;
  refreshCreatureRadii();
  return true;
}
export function creatureRadiiVisible() { return enabled && Boolean(globalThis.game?.user?.isGM); }
Hooks.on("canvasReady", refreshCreatureRadii);
Hooks.on("canvasTearDown", clearGraphic);
for (const hook of ["createToken", "updateToken", "deleteToken", "refreshToken", "canvasPan"]) Hooks.on(hook, refreshCreatureRadii);
