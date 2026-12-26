import { ID, regionFlag, regionEdgeTexture } from "./shared.mjs";

const TYPES = ["off", "water", "plants"];
const WATER_MODES = ["flow", "drops", "both"];
const LAYER_NAME = "NEROCYDE region motion";
const VERTEX = `
  attribute vec2 aVertexPosition;
  uniform mat3 translationMatrix;
  uniform mat3 projectionMatrix;
  varying vec2 world;
  void main() {
    world = aVertexPosition;
    gl_Position = vec4((projectionMatrix * translationMatrix * vec3(world, 1.0)).xy, 0.0, 1.0);
  }
`;

const FRAGMENT = `
  precision highp float;
  uniform sampler2D mapTexture;
  uniform sampler2D edgeTexture;
  uniform mat3 worldToMap;
  uniform mat3 mapUvs;
  uniform vec4 regionBounds;
  uniform vec2 direction;
  uniform vec3 tint;
  uniform float seconds;
  uniform float strength;
  uniform bool water;
  uniform bool showFlow;
  uniform bool showDrops;
  uniform float rippleSize;
  uniform float rippleDensity;
  varying vec2 world;

  vec2 hash2(vec2 cell) {
    vec3 hash = fract(cell.xyx * vec3(0.1031, 0.1030, 0.0973));
    hash += dot(hash, hash.yzx + 33.33);
    return fract((hash.xx + hash.yz) * hash.zy);
  }

  // Intersecting wave trains create short crests. The independent patch mask sets their density.
  vec3 flow(vec2 position) {
    vec2 p = position / (24.0 * rippleSize);
    float bend = sin(p.y * 1.7 + p.x * 0.52 - seconds * 0.8);
    float a = sin(p.x * 6.28 + p.y * 1.45 + bend * 0.8 - seconds * 3.2);
    float b = sin(p.x * 4.3 - p.y * 3.26 + bend * 1.1 - seconds * 2.4);
    float c = sin(p.x * 9.1 + p.y * 5.2 - seconds * 4.6);
    vec2 spacingPattern = position * (0.084 * sqrt(rippleDensity));
    float broken = sin(spacingPattern.x + sin(spacingPattern.y * 1.54) - seconds * 1.2)
      * cos(spacingPattern.y - spacingPattern.x * 0.21 + seconds * 0.8);
    float mask = smoothstep(0.52 - rippleDensity * 0.6, 0.88, broken);
    float crest = pow(max(a * 0.55 + b * 0.30 + c * 0.15, 0.0), 5.0) * mask;
    return vec3(vec2(a * 1.10 + b * 0.61, b * 0.75 + c * 0.32) * mask, crest * 0.7);
  }

  // Each cell has a staggered impact with a fading outer rim and a smaller follow-up ring.
  vec3 drops(vec2 position) {
    const float cellSize = 31.0;
    vec2 p = position / cellSize;
    vec2 cell = floor(p);
    vec3 result = vec3(0.0);
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec2 neighbor = cell + vec2(float(x), float(y));
        vec2 seed = hash2(neighbor + vec2(23.7, 9.3));
        float life = fract(seconds * (18.0 / 31.41592654) + seed.x);
        float age = life * (1.55 + seed.y * 0.95);
        if (age >= 1.0) continue;
        vec2 delta = p - neighbor - (0.16 + seed.yx * 0.68);
        float distance = length(delta);
        float radius = age * (0.40 + seed.y * 0.31);
        float width = mix(0.056, 0.026, age);
        float rim = 1.0 - smoothstep(0.0, width, abs(distance - radius));
        float inner = 1.0 - smoothstep(0.0, width, abs(distance - radius * 0.72));
        float fade = smoothstep(0.0, 0.12, age) * (1.0 - smoothstep(0.38, 1.0, age));
        float hit = (1.0 - smoothstep(0.0, 0.075, distance)) * (1.0 - smoothstep(0.03, 0.20, age));
        result.xy += delta / max(0.02, distance) * ((rim - inner * 0.65) * fade * 1.2);
        result.z += (rim * 0.78 + inner * 0.31) * fade + hit * 0.48;
      }
    }
    return result;
  }

  void main() {
    vec2 local = world - regionBounds.xy;
    float edge = texture2D(edgeTexture, local / regionBounds.zw).a;
    vec2 across = vec2(-direction.y, direction.x);
    float downstream = dot(local, direction);
    float lateral = dot(local, across);
    vec2 offset = vec2(0.0);
    float glint = 0.0;
    if (water) {
      if (showFlow) {
        vec3 wave = flow(vec2(downstream, lateral));
        offset += direction * wave.x + across * wave.y;
        glint += wave.z;
      }
      if (showDrops) {
        vec3 rain = drops(world);
        offset += rain.xy;
        glint += rain.z;
      }
    } else {
      float sway = sin(seconds * 1.6 + downstream * 0.012 + lateral * 0.016);
      float leaves = sin(seconds * 2.2 + lateral * 0.062) * 0.52;
      offset = direction * (sway * 5.2 + leaves) + across * (sway * 1.3);
    }

    vec2 uv = (worldToMap * vec3(world + offset * strength * edge, 1.0)).xy;
    if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) discard;
    vec4 color = texture2D(mapTexture, (mapUvs * vec3(uv, 1.0)).xy);
    color.rgb *= tint;
    color.rgb += vec3(0.11, 0.17, 0.18) * min(glint, 1.0) * strength * color.a;
    gl_FragColor = color * smoothstep(0.06, 0.9, edge);
  }
`;

let layer;
const patches = new Map();

export function readMotion(region) {
  const flag = regionFlag(region, "motion") ?? {};
  return {
    type: TYPES.includes(flag.type) ? flag.type : "off",
    strength: Math.clamp(Number(flag.strength ?? 60) || 0, 0, 100),
    direction: Number.isFinite(Number(flag.direction ?? 145)) ? Math.clamp(Number(flag.direction ?? 145), 0, 360) : 145,
    waterMode: WATER_MODES.includes(flag.waterMode) ? flag.waterMode : "flow",
    autoWeather: flag.autoWeather === true,
    keepFlow: flag.keepFlow === true,
    rippleSize: Math.clamp(Number(flag.rippleSize) || 75, 25, 200),
    rippleDensity: Math.clamp(Number(flag.rippleDensity) || 110, 25, 200)
  };
}

export function waterMode(motion, scene) {
  if (!motion.autoWeather) return motion.waterMode;
  if (scene.weather !== "rain" && scene.weather !== "rainStorm") return "flow";
  return motion.keepFlow ? "both" : "drops";
}

function waterUniforms(motion, scene) {
  const mode = waterMode(motion, scene);
  return { showFlow: mode !== "drops", showDrops: mode !== "flow" };
}

function createPatch(region, motion, background) {
  const bounds = region.bounds;
  const { vertices, indices } = region.triangulation;
  if (!bounds.width || !bounds.height || !indices.length) return;
  const geometry = new PIXI.Geometry().addAttribute("aVertexPosition", vertices, 2).addIndex(indices);
  const edge = regionEdgeTexture(region, bounds);
  const { texture, anchor, scale, rotation, x, y } = background;
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  const width = texture.orig.width * scale.x;
  const height = texture.orig.height * scale.y;
  const mapTransform = new PIXI.Matrix(
    cos / width, -sin / height, sin / width, cos / height,
    anchor.x - (cos * x + sin * y) / width, anchor.y - (-sin * x + cos * y) / height
  );
  const uv = new PIXI.TextureMatrix(texture);
  uv.update();
  const angle = motion.direction * Math.PI / 180;
  const shader = PIXI.Shader.from(VERTEX, FRAGMENT, {
    mapTexture: texture, edgeTexture: edge, worldToMap: mapTransform, mapUvs: uv.mapCoord,
    regionBounds: [bounds.x, bounds.y, bounds.width, bounds.height],
    tint: PIXI.Color.shared.setValue(background.tint).toArray().slice(0, 3),
    direction: [Math.cos(angle), Math.sin(angle)],
    strength: motion.strength / 100, water: motion.type === "water", seconds: 0,
    rippleSize: motion.rippleSize / 100, rippleDensity: motion.rippleDensity / 100,
    ...waterUniforms(motion, region.parent)
  });
  const mesh = new PIXI.Mesh(geometry, shader);
  mesh.name = `${LAYER_NAME} · ${region.id}`;
  mesh.eventMode = "none";
  layer.addChild(mesh);
  patches.set(region.id, { mesh, edge, motion });
}

function tick() {
  const seconds = (performance.now() / 1000) % (10 * Math.PI);
  for (const { mesh } of patches.values()) mesh.shader.uniforms.seconds = seconds;
}

function removePatch(id) {
  const patch = patches.get(id);
  if (!patch) return;
  patch.mesh.destroy();
  patch.edge.destroy(true);
  patches.delete(id);
}

function clear() {
  for (const id of patches.keys()) removePatch(id);
  canvas.app?.ticker.remove(tick);
  layer?.destroy();
  layer = null;
}

function refresh(region) {
  if (!canvas.ready || region.parent !== canvas.scene) return;
  removePatch(region.id);
  const motion = readMotion(region);
  const background = canvas.primary.background;
  if (canvas.scene.regions.has(region.id) && motion.type !== "off" && motion.strength
    && (!region.levels?.size || region.levels.has(canvas.level?.id)) && background?.visible && background.texture?.valid) {
    if (!layer) {
      layer = new PIXI.Container();
      layer.name = LAYER_NAME;
      layer.eventMode = "none";
      layer.elevation = background.elevation;
      layer.sortLayer = background.sortLayer;
      layer.sort = background.sort + 0.005;
      canvas.primary.addChild(layer);
      canvas.app.ticker.add(tick);
    }
    createPatch(region, motion, background);
  }
  if (layer && !patches.size) clear();
}

Hooks.on("canvasReady", () => canvas.scene.regions.forEach(refresh));
Hooks.on("canvasTearDown", clear);
for (const hook of ["createRegion", "updateRegion", "deleteRegion"]) Hooks.on(hook, refresh);
Hooks.on("updateScene", (scene, changes) => {
  if (scene !== canvas.scene || !Object.hasOwn(changes, "weather")) return;
  for (const { mesh, motion } of patches.values()) {
    if (motion.type === "water" && motion.autoWeather) Object.assign(mesh.shader.uniforms, waterUniforms(motion, scene));
  }
});

export function appendMotionFields(app, tab) {
  const motion = readMotion(app.document);
  const localize = key => game.i18n.localize(`NEROMotion.Motion.${key}`);
  const block = document.createElement("fieldset");
  block.dataset.laplasMotion = "";
  const legend = document.createElement("legend");
  legend.textContent = localize("SurfaceTitle");
  block.append(legend);

  const select = (key, values) => {
    const input = document.createElement("select");
    input.replaceChildren(...values.map(value => new Option(localize(value), value, false, value === motion[key])));
    return input;
  };
  const number = (key, min, max) => Object.assign(document.createElement("input"), {
    type: "number", min, max, value: motion[key]
  });
  const checkbox = key => Object.assign(document.createElement("input"), { type: "checkbox", checked: motion[key] });
  const effect = select("type", TYPES);
  const autoWeather = checkbox("autoWeather");
  const fields = {
    type: effect,
    strength: number("strength", 0, 100),
    direction: number("direction", 0, 360),
    rippleSize: number("rippleSize", 25, 200),
    rippleDensity: number("rippleDensity", 25, 200),
    autoWeather,
    waterMode: select("waterMode", WATER_MODES),
    keepFlow: checkbox("keepFlow")
  };
  const groups = {};
  for (const [key, input] of Object.entries(fields)) {
    const group = document.createElement("div");
    group.className = "form-group";
    const label = document.createElement("label");
    input.name = `flags.${ID}.motion.${key}`;
    input.id = `${app.id}-motion-${key}`;
    label.htmlFor = input.id;
    label.textContent = localize(key);
    group.append(label, input);
    block.append(group);
    groups[key] = group;
  }
  const hint = document.createElement("p");
  hint.className = "hint";
  hint.textContent = localize("Hint");
  block.append(hint);
  tab.append(block);
  const syncFields = () => {
    const water = effect.value === "water";
    const automatic = autoWeather.checked;
    groups.strength.style.display = groups.direction.style.display = effect.value === "off" ? "none" : "";
    for (const key of ["rippleSize", "rippleDensity", "autoWeather"]) groups[key].style.display = water ? "" : "none";
    groups.waterMode.style.display = water && !automatic ? "" : "none";
    groups.keepFlow.style.display = water && automatic ? "" : "none";
  };
  effect.addEventListener("change", syncFields);
  autoWeather.addEventListener("change", syncFields);
  syncFields();
}
