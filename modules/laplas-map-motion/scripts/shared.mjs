export const ID = "laplas-map-motion";
export const ROOT = `modules/${ID}`;

export function regionFlag(document, key) {
  return document?.flags?.[ID]?.[key] ?? document?.flags?.["laplas-module-2"]?.[key] ?? document?.flags?.laplas?.[key];
}

export function regionEdgeTexture(region, bounds, edgeWidth = 14, blur = 5) {
  const pixels = document.createElement("canvas");
  const scale = Math.min(1, 512 / Math.max(bounds.width, bounds.height));
  pixels.width = Math.max(1, Math.ceil(bounds.width * scale));
  pixels.height = Math.max(1, Math.ceil(bounds.height * scale));
  const context = pixels.getContext("2d");
  const path = new Path2D();
  for (const { points } of region.polygons) {
    path.moveTo((points[0] - bounds.x) * scale, (points[1] - bounds.y) * scale);
    for (let i = 2; i < points.length; i += 2) {
      path.lineTo((points[i] - bounds.x) * scale, (points[i + 1] - bounds.y) * scale);
    }
    path.closePath();
  }
  context.fill(path, "evenodd");
  context.globalCompositeOperation = "destination-out";
  context.lineWidth = Math.max(2, edgeWidth * scale);
  context.filter = `blur(${Math.max(1, blur * scale)}px)`;
  context.stroke(path);
  return PIXI.Texture.from(pixels);
}
