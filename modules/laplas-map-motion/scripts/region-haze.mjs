import { ID, regionFlag, regionEdgeTexture } from "./shared.mjs";

const TITLE = "NEROCYDE regional haze";
const DEFAULT_COLOR = "#788a94";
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
  uniform sampler2D edgeTexture;
  uniform vec4 bounds;
  uniform vec2 direction;
  uniform float phase;
  uniform float density;
  uniform vec3 tint;
  varying vec2 world;

  float random(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float noise(vec2 p) {
    vec2 cell = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(random(cell), random(cell + vec2(1.0, 0.0)), f.x),
      mix(random(cell + vec2(0.0, 1.0)), random(cell + vec2(1.0, 1.0)), f.x), f.y);
  }

  void main() {
    vec2 uv = (world - bounds.xy) / bounds.zw;
    float edge = smoothstep(0.12, 0.98, texture2D(edgeTexture, uv).a);
    if (edge <= 0.0) discard;
    vec2 across = vec2(-direction.y, direction.x);
    vec2 p = vec2(dot(world, direction) / 232.0, dot(world, across) / 78.0);
    vec2 drift = vec2(sin(phase) * 2.3, cos(phase) * 0.38);
    float broad = noise(p - drift) * 0.58;
    float wisps = noise(p * vec2(1.48, 1.78) - drift * 1.31 + vec2(11.0, 9.0)) * 0.30;
    float grain = noise(p * 3.2 + drift * 0.4) * 0.12;
    float amount = smoothstep(0.24, 0.82, broad + wisps + grain);
    float alpha = amount * edge * density * 0.43;
    gl_FragColor = vec4(tint * alpha, alpha);
  }
`;

let layer;
const patches = new Map();

function finiteSetting(value, fallback, min, max) {
  const number=Number(value ?? fallback);
  return Math.clamp(Number.isFinite(number)?number:fallback,min,max);
}

export function hazeSettings(region) {
  const data = regionFlag(region, "haze");
  return {
    enabled: data?.enabled === true,
    density: finiteSetting(data?.density, 32, 0, 100),
    speed: finiteSetting(data?.speed, 26, 0, 100),
    direction: finiteSetting(data?.direction, 145, 0, 359),
    color: /^#[0-9a-f]{6}$/i.test(data?.color) ? data.color : DEFAULT_COLOR,
    softness: finiteSetting(data?.softness, 50, 0, 100)
  };
}

function tick() {
  const seconds = (game.time?.serverTime ?? Date.now()) / 1000;
  for (const { mesh, speed } of patches.values()) {
    mesh.shader.uniforms.phase = (seconds * speed * 0.003) % (2 * Math.PI);
  }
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
  const { enabled, density, speed, direction, color, softness } = hazeSettings(region);
  if (canvas.scene.regions.has(region.id) && enabled && density
    && (!region.levels?.size || region.levels.has(canvas.level?.id))) {
    const bounds = region.bounds;
    const { vertices, indices } = region.triangulation;
    if (bounds.width && bounds.height && indices.length) {
      if (!layer) {
        layer = new PIXI.Container();
        layer.name = TITLE;
        layer.eventMode = "none";
        const parent = canvas.environment.parent;
        layer.zIndex = canvas.visibility.zIndex;
        // Composite over the terrain and token sprites, before sky effects and fog of war.
        parent.addChildAt(layer, parent.getChildIndex(canvas.environment) + 1);
        canvas.app.ticker.add(tick);
      }
      const geometry = new PIXI.Geometry().addAttribute("aVertexPosition", vertices, 2).addIndex(indices);
      const edge = regionEdgeTexture(region, bounds, 2 + softness * 1.52, 1 + softness * 0.38, { preserveInterior:true });
      const angle = direction * Math.PI / 180;
      const shader = PIXI.Shader.from(VERTEX, FRAGMENT, {
        edgeTexture: edge, bounds: [bounds.x, bounds.y, bounds.width, bounds.height],
        direction: [Math.cos(angle), Math.sin(angle)], phase: 0, density: density / 100,
        tint: PIXI.Color.shared.setValue(color).toArray().slice(0, 3)
      });
      const mesh = new PIXI.Mesh(geometry, shader);
      mesh.name = `${TITLE} · ${region.id}`;
      mesh.eventMode = "none";
      layer.addChild(mesh);
      patches.set(region.id, { mesh, edge, speed });
    }
  }
  if (layer && !patches.size) clear();
}

Hooks.on("canvasReady", () => canvas.scene.regions.forEach(refresh));
Hooks.on("canvasTearDown", clear);
for (const hook of ["createRegion", "updateRegion", "deleteRegion"]) Hooks.on(hook, refresh);

export function appendHazeFields(app, tab) {
  const localize = key => game.i18n.localize(`NEROMotion.Haze.${key}`);
  const section = document.createElement("fieldset");
  section.dataset.nerocydeHaze = "";
  const legend = document.createElement("legend");
  const icon = document.createElement("i");
  icon.className = "fa-solid fa-smog";
  icon.setAttribute("aria-hidden", "true");
  legend.append(icon, document.createTextNode(` ${localize("Title")}`));
  section.append(legend);
  const haze = hazeSettings(app.document);
  for (const [key, min, max] of [["enabled"], ["color"], ["density", 0, 100], ["softness", 0, 100],
    ["speed", 0, 100], ["direction", 0, 359]]) {
    const group = document.createElement("div");
    group.className = "form-group";
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.id = `${app.id}-haze-${key}`;
    input.name = `flags.${ID}.haze.${key}`;
    label.htmlFor = input.id;
    label.textContent = localize(key);
    if (key === "enabled") {
      input.type = "checkbox";
      input.checked = haze.enabled;
      group.append(label, input);
    } else if (key === "color") {
      input.type = "color";
      input.value = haze.color;
      group.append(label, input);
    } else {
      const fields = document.createElement("div");
      fields.className = "form-fields";
      const output = document.createElement("output");
      output.htmlFor = input.id;
      const suffix = key === "direction" ? "°" : "%";
      Object.assign(input, { type: "range", min, max, value: haze[key] });
      output.value = `${haze[key]}${suffix}`;
      input.addEventListener("input", () => { output.value = `${input.value}${suffix}`; });
      fields.append(input, output);
      group.append(label, fields);
    }
    section.append(group);
  }
  const hint = document.createElement("p");
  hint.className = "hint";
  hint.textContent = localize("Hint");
  section.append(hint);
  tab.append(section);
}
