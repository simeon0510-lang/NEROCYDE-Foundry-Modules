export const ID = "laplas-map-motion";
export const ROOT = `modules/${ID}`;

export function regionFlag(document, key) {
  return document?.flags?.[ID]?.[key] ?? document?.flags?.["laplas-module-2"]?.[key] ?? document?.flags?.laplas?.[key];
}

// Mist needs a nonempty interior even if its region is very small or thin.
export function adaptiveEdgeMetrics(pixelWidth, pixelHeight, lineWidth, blur) {
  const narrow = Math.max(1, Math.min(pixelWidth, pixelHeight));
  return {
    lineWidth: Math.min(lineWidth, Math.max(0.35, narrow * 0.45)),
    blur: Math.min(blur, Math.max(0.25, narrow * 0.10))
  };
}
function alphaStats(context, pixels) {
  const data = context.getImageData(0, 0, pixels.width, pixels.height).data;
  let filled = 0, core = 0, maximum = 0;
  for (let i = 3; i < data.length; i += 4) {
    const a = data[i];
    if (a > 12) filled++;
    if (a >= 128) core++;
    if (a > maximum) maximum = a;
  }
  return { filled, core, maximum };
}

export function regionEdgeTexture(region, bounds, edgeWidth = 14, blur = 5, { preserveInterior = false } = {}) {
  const pixels = document.createElement("canvas");
  const scale = Math.min(1, 512 / Math.max(bounds.width, bounds.height));
  pixels.width = Math.max(1, Math.ceil(bounds.width * scale));
  pixels.height = Math.max(1, Math.ceil(bounds.height * scale));
  const context = pixels.getContext("2d", preserveInterior ? {willReadFrequently:true} : undefined);
  const path = new Path2D();
  for (const { points } of region.polygons) {
    path.moveTo((points[0] - bounds.x) * scale, (points[1] - bounds.y) * scale);
    for (let i = 2; i < points.length; i += 2) {
      path.lineTo((points[i] - bounds.x) * scale, (points[i + 1] - bounds.y) * scale);
    }
    path.closePath();
  }
  const baseWidth = Math.max(2, edgeWidth * scale), baseBlur = Math.max(1, blur * scale);
  const fill = () => {
    context.globalCompositeOperation = "source-over";
    context.filter = "none";
    context.clearRect(0, 0, pixels.width, pixels.height);
    context.fill(path, "evenodd");
  };
  const soften = (lineWidth, blurPixels) => {
    context.globalCompositeOperation = "destination-out";
    context.lineWidth = lineWidth;
    context.filter = `blur(${blurPixels}px)`;
    context.stroke(path);
  };
  fill();
  if (!preserveInterior) soften(baseWidth, baseBlur);
  else {
    const original = alphaStats(context, pixels);
    const minimumCore = Math.max(1, Math.ceil(original.filled * 0.04));
    let { lineWidth, blur: blurPixels } = adaptiveEdgeMetrics(pixels.width, pixels.height, baseWidth, baseBlur);
    let visible = false;
    // A narrow diagonal can have a large bounding box; progressively reduce
    // erosion on the actual polygon until its alpha core is usable.
    for (let attempt = 0; attempt < 5; attempt++) {
      if (attempt) fill();
      soften(lineWidth, blurPixels);
      const stats = alphaStats(context, pixels);
      if (stats.maximum >= 160 && stats.core >= minimumCore) { visible = true; break; }
      lineWidth *= 0.5;
      blurPixels *= 0.5;
    }
    // For a sub-pixel sliver, even a soft stroke may erase everything. The
    // original antialiased polygon remains the safest visible fallback.
    if (!visible) fill();
  }
  return PIXI.Texture.from(pixels);
}
