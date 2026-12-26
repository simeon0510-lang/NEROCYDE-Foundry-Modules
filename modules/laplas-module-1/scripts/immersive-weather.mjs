const ID = "laplas-module-1";
const ROOT = `modules/${ID}`;
const DEFAULTS = {
  enabled: false, clouds: true, moon: true, shade: 46, softness: 50, cloudCount: 4,
  minCloudSize: 12, maxCloudSize: 64, light: 76, tokenLight: 76, moonCount: 3, moonSize: 35,
  moonInterval: 14, moonDuration: 37, moonColor: "#71b4e1", moonSoftness: 50, cycle: 70, direction: 0, epoch: 0
};
const MAX_SHADOW_OPACITY = 0.88;
const MAX_CLOUDS = 12;
const MAX_MOON_BEAMS = 8;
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
  varying vec2 world;
  uniform vec4 board;
  uniform vec2 direction;
  uniform float phase;
  uniform float cycleIndex;
  uniform float opacity;
  uniform float softness;
  uniform float cloudCount;
  uniform vec2 cloudSize;
  uniform float moonlight;
  uniform float tokenMoonlight;
  uniform sampler2D tokenMask;
  uniform float moonCount;
  uniform float moonSize;
  uniform vec3 moonColor;
  uniform float moonSoftness;
  uniform float moonInterval;
  uniform float moonDuration;
  uniform float moonPeriod;
  uniform float moonClock;
  uniform float moonSeed;
  uniform bool showClouds;
  uniform bool shadowPass;
  uniform vec4 lamps[8];

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float noise(vec2 p) {
    vec2 cell = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(cell), hash(cell + vec2(1.0, 0.0)), f.x),
      mix(hash(cell + vec2(0.0, 1.0)), hash(cell + vec2(1.0, 1.0)), f.x), f.y);
  }

  float cloudShape(vec2 mapPoint, float sizeWeight, float lane, float offset, float id) {
    float clock = phase + offset;
    float pass = mod(cycleIndex + floor(clock), 4096.0);
    vec2 seed = vec2(id, pass);
    float weight = clamp(sizeWeight + (hash(seed) - 0.5) * 0.22, 0.0, 1.0);
    float size = mix(cloudSize.x, cloudSize.y, weight);
    vec2 radius = vec2(size, size * 0.59);
    float span = radius.x * 2.0 + radius.y * 0.55;
    float x = mix(-span, 1.0 + span, fract(clock));
    float y = lane + (hash(seed + 13.3) - 0.5) * 0.13;
    vec2 p = mapPoint - vec2(x, y);
    if (abs(p.x) > span || abs(p.y) > radius.y * 2.1) return 0.0;
    float angle = mix(-0.49, 0.52, hash(seed + 7.4));
    float c = cos(angle);
    float s = sin(angle);
    p = vec2(c * p.x + s * p.y, c * p.y - s * p.x) / radius;
    vec2 warp = vec2(noise(p * 1.43 + seed), noise(p * 1.82 - seed)) - 0.5;
    p += warp * 0.54;
    float body = length(p + vec2(0.20, -0.02));
    float shoulder = length((p - vec2(0.50, 0.20)) / vec2(0.82, 0.64));
    float taper = length((p + vec2(0.74, 0.30)) / vec2(0.60, 0.57));
    float edge = min(body, min(shoulder, taper));
    edge += (noise(p * 4.1 + seed) - 0.5) * 0.23;
    float width = mix(0.06, 1.44, softness);
    return 1.0 - smoothstep(0.845 - width * 0.5, 0.845 + width * 0.5, edge);
  }

  float moonBeam(vec2 p, float id) {
    float clock = moonClock - id * moonInterval;
    float age = mod(clock, moonPeriod) / moonDuration;
    if (age >= 1.0) return 0.0;
    float fade = smoothstep(0.0, 0.18, age) * (1.0 - smoothstep(0.58, 1.0, age));
    if (fade <= 0.0) return 0.0;
    vec2 seed = vec2(moonSeed + id * 13.1, mod(floor(clock / moonPeriod), 4096.0));
    vec2 center = mix(vec2(0.14), vec2(0.86), vec2(hash(seed + 2.4), hash(seed + 29.7)));
    vec2 delta = p - center;
    float angle = mix(-0.74, 0.74, hash(seed + 5.3));
    float c = cos(angle);
    float s = sin(angle);
    vec2 ellipse = vec2(delta.x * c - delta.y * s, delta.x * s + delta.y * c);
    float shape = length(ellipse / (vec2(0.18, 0.31) * moonSize));
    float width = mix(0.10, 1.62, moonSoftness);
    return (1.0 - smoothstep(max(0.0, 0.57 - width * 0.5), 0.57 + width * 0.5, shape)) * fade;
  }

  void main() {
    vec2 p = (world - board.xy) / board.zw;
    float cloud = 0.0;
    if (showClouds) {
      vec2 across = vec2(-direction.y, direction.x);
      vec2 fromCenter = (p - 0.5) * board.zw;
      vec2 projected = vec2(dot(fromCenter, direction), dot(fromCenter, across));
      vec2 extent = vec2(dot(abs(direction), board.zw), dot(abs(across), board.zw));
      vec2 path = projected / extent + 0.5;
      if (cloudCount >= 1.0) cloud = cloudShape(path, 1.0, 0.29, 0.13, 11.0);
      if (cloudCount >= 2.0) cloud = max(cloud, cloudShape(path, 0.52, 0.83, 0.49, 23.0));
      if (cloudCount >= 3.0) cloud = max(cloud, cloudShape(path, 0.39, 0.53, 0.75, 37.0));
      if (cloudCount >= 4.0) cloud = max(cloud, cloudShape(path, 0.16, 0.12, 0.91, 47.0));
      for (int i = 4; i < ${MAX_CLOUDS}; i++) {
        float id = float(i);
        if (id >= cloudCount) break;
        float lane = mix(0.08, 0.92, fract(id * 0.61803399));
        float offset = fract(id * 0.38196601 + 0.17);
        float sizeWeight = hash(vec2(id, 17.0));
        cloud = max(cloud, cloudShape(path, sizeWeight, lane, offset, id + 58.0));
      }
    }

    if (shadowPass) {
      if (opacity <= 0.0 || cloud <= 0.0) discard;
      float protectedLight = 0.0;
      for (int i = 0; i < 8; i++) {
        vec4 lamp = lamps[i];
        float relative = distance(world, lamp.xy) / max(lamp.z, 1.0);
        protectedLight = max(protectedLight, lamp.w * (1.0 - smoothstep(0.58, 1.10, relative)));
      }
      vec2 border = min(p, 1.0 - p);
      float fade = smoothstep(0.0, 0.035, min(border.x, border.y));
      float mask = fade * (1.0 - protectedLight);
      float shadow = cloud * opacity * mask;
      gl_FragColor = vec4(0.0, 0.0, 0.0, shadow);
      return;
    }

    if (max(moonlight, tokenMoonlight) <= 0.0 || cloud >= 0.78) discard;
    float moon = 0.0;
    for (int i = 0; i < ${MAX_MOON_BEAMS}; i++) {
      if (float(i) >= moonCount) break;
      moon = max(moon, moonBeam(p, float(i)));
    }
    float intensity = moonlight;
    if (moonlight != tokenMoonlight) intensity = mix(moonlight, tokenMoonlight, texture2D(tokenMask, p).a);
    moon *= (1.0 - smoothstep(0.12, 0.78, cloud)) * intensity;
    float detail = sin(world.x * 0.013 + sin(world.y * 0.025)) * sin(world.y * 0.019 + world.x * 0.006);
    moon *= 0.90 + detail * 0.10;
    // The light pass adds this contribution to the rendered terrain and tokens.
    gl_FragColor = vec4(moonColor, 1.0) * (moon * 0.68);
  }
`;

let effect;
let shadowLayer;
let cycleMs;
let epoch;
let previewTiming;
let tokenMask;

function settings(scene) {
  const saved = scene?.flags?.[ID]?.sky;
  const sky = { ...DEFAULTS, ...saved };
  sky.tokenLight = saved?.tokenLight ?? sky.light;
  sky.moonColor = validMoonColor(sky.moonColor);
  return sky;
}

function validMoonColor(color) {
  return /^#[0-9a-f]{6}$/i.test(color) ? color : DEFAULTS.moonColor;
}

function shadowOpacity(shade) {
  return Math.clamp(shade, 0, 100) / 100 * MAX_SHADOW_OPACITY;
}

function directionVector(degrees) {
  const radians = degrees * Math.PI / 180;
  return [Math.cos(radians), Math.sin(radians)];
}

function cloudSizeRange(min, max) {
  return [min * 0.0045, max * 0.0045];
}

function now() {
  return game.time.serverTime ?? Date.now();
}

function moonUniforms({ light, tokenLight, moonCount, moonSize, moonInterval, moonDuration, moonColor, moonSoftness }) {
  const moonPeriod = Math.max(moonInterval * moonCount, moonDuration);
  const color = Number.parseInt(validMoonColor(moonColor).slice(1), 16);
  return {
    moonlight: light * 0.0025, tokenMoonlight: tokenLight * 0.0025,
    moonCount, moonSize: moonSize / 100, moonInterval, moonDuration, moonPeriod,
    moonColor: [(color >> 16) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255],
    moonSoftness: moonSoftness / 100
  };
}

function updateTokenMask(uniforms) {
  if (uniforms.moonlight === uniforms.tokenMoonlight) return;
  if (!tokenMask) {
    const rect = canvas.dimensions.sceneRect;
    const scale = Math.min(1, 1536 / Math.max(rect.width, rect.height));
    const texture = PIXI.RenderTexture.create({ width: Math.ceil(rect.width * scale), height: Math.ceil(rect.height * scale) });
    const sx = texture.width / rect.width;
    const sy = texture.height / rect.height;
    tokenMask = {
      texture, container: new PIXI.Container(), sprites: new Map(),
      transform: new PIXI.Matrix(sx, 0, 0, sy, -rect.x * sx, -rect.y * sy)
    };
  }
  const { texture, container, sprites, transform } = tokenMask;
  const visible = new Set();
  let changed = uniforms.tokenMask !== texture;
  for (const token of canvas.tokens.placeables) {
    const mesh = token.mesh;
    if (!mesh?.visible || !mesh.renderable || !mesh.texture?.valid || token.document.hidden || mesh.alpha <= 0) continue;
    visible.add(token.id);
    let sprite = sprites.get(token.id);
    if (!sprite) {
      sprite = container.addChild(new PIXI.Sprite(mesh.texture));
      sprites.set(token.id, sprite);
      changed = true;
    }
    if (sprite.texture === mesh.texture && sprite.x === mesh.x && sprite.y === mesh.y
      && sprite.scale.equals(mesh.scale) && sprite.anchor.equals(mesh.anchor)
      && sprite.rotation === mesh.rotation && sprite.alpha === mesh.alpha) continue;
    sprite.texture = mesh.texture;
    sprite.position.copyFrom(mesh.position);
    sprite.scale.copyFrom(mesh.scale);
    sprite.anchor.copyFrom(mesh.anchor);
    sprite.rotation = mesh.rotation;
    sprite.alpha = mesh.alpha;
    changed = true;
  }
  for (const [id, sprite] of sprites) {
    if (visible.has(id)) continue;
    sprite.destroy();
    sprites.delete(id);
    changed = true;
  }
  if (changed) {
    canvas.app.renderer.render(container, { renderTexture: texture, transform, clear: true });
    uniforms.tokenMask = texture;
  }
}

function previewSky(sky) {
  const { shade, softness, cloudCount, direction, cycle, minCloudSize, maxCloudSize } = sky;
  const vector = directionVector(direction);
  const activeTiming = previewTiming ?? { cycleMs, epoch };
  const nextDuration = cycle * 1000;
  if (effect && activeTiming.cycleMs !== nextDuration) {
    const time = now();
    const clock = (time - activeTiming.epoch) / activeTiming.cycleMs;
    previewTiming = { cycleMs: nextDuration, epoch: time - clock * nextDuration };
  }
  for (const mesh of [effect, shadowLayer]) {
    if (!mesh) continue;
    const uniforms = mesh.shader.uniforms;
    uniforms.softness = softness / 100;
    uniforms.cloudCount = cloudCount;
    uniforms.cloudSize = cloudSizeRange(minCloudSize, maxCloudSize);
    uniforms.direction = vector;
    if (uniforms.shadowPass) uniforms.opacity = shadowOpacity(shade);
  }
  if (effect && settings(canvas.scene).moon) {
    Object.assign(effect.shader.uniforms, moonUniforms(sky));
  }
}

function syncLamps() {
  if (!shadowLayer) return;
  const { size, distance } = canvas.scene.grid;
  const nativeLights = canvas.lighting.placeables
    .filter(light => !light.document.hidden && light.document.config.animation.type === "torch")
    .map(light => ({ x: light.document.x, y: light.document.y, size: light.document.config.dim }));
  const lamps = shadowLayer.shader.uniforms.lamps;
  lamps.fill(0);
  for (const [index, light] of nativeLights.slice(0, 8).entries()) {
    lamps.set([light.x, light.y, light.size * size / distance, 1], index * 4);
  }
}

function tick() {
  const timing = previewTiming ?? { cycleMs, epoch };
  const time = now();
  const clock = (time - timing.epoch) / timing.cycleMs;
  const cycle = Math.floor(clock);
  const phase = clock - cycle;
  const cycleIndex = ((cycle % 4096) + 4096) % 4096;
  const moonPeriod = effect.shader.uniforms.moonPeriod;
  Object.assign(effect.shader.uniforms, { phase, cycleIndex, moonClock: (time / 1000) % (moonPeriod * 4096) });
  updateTokenMask(effect.shader.uniforms);
  if (shadowLayer) Object.assign(shadowLayer.shader.uniforms, { phase, cycleIndex });
}

function clear() {
  canvas.app?.ticker.remove(tick);
  effect?.destroy();
  effect = null;
  shadowLayer?.destroy();
  shadowLayer = null;
  previewTiming = null;
  tokenMask?.container.destroy({ children: true });
  tokenMask?.texture.destroy(true);
  tokenMask = null;
}

function skyMesh(rect, sky, shadowPass) {
  const geometry = new PIXI.Geometry().addAttribute("aVertexPosition", [
    rect.x, rect.y, rect.right, rect.y, rect.right, rect.bottom, rect.x, rect.bottom
  ], 2).addIndex([0, 1, 2, 0, 2, 3]);
  const shader = PIXI.Shader.from(VERTEX, FRAGMENT, {
    board: [rect.x, rect.y, rect.width, rect.height],
    direction: directionVector(sky.direction),
    phase: 0,
    cycleIndex: 0,
    opacity: sky.clouds ? shadowOpacity(sky.shade) : 0,
    softness: sky.softness / 100,
    cloudCount: sky.cloudCount,
    cloudSize: cloudSizeRange(sky.minCloudSize, sky.maxCloudSize),
    ...moonUniforms(sky.moon ? sky : { ...sky, light: 0, tokenLight: 0 }),
    tokenMask: PIXI.Texture.EMPTY,
    moonClock: 0,
    moonSeed: Array.from(canvas.scene.id).reduce((seed, char) => (seed * 31 + char.charCodeAt(0)) % 997, 0),
    showClouds: sky.clouds,
    shadowPass,
    lamps: new Float32Array(32)
  });
  const mesh = new PIXI.Mesh(geometry, shader);
  mesh.eventMode = "none";
  return mesh;
}

function draw() {
  clear();
  const scene = canvas.scene;
  const sky = settings(scene);
  if (!canvas.ready || !scene || !sky.enabled || !(sky.clouds || sky.moon)) return;
  const rect = canvas.dimensions.sceneRect;
  const parent = canvas.visibility.parent;
  effect = skyMesh(rect, sky, false);
  effect.name = "NEROCYDE upper weather";
  effect.blendMode = PIXI.BLEND_MODES.ADD;
  effect.zIndex = canvas.visibility.zIndex;
  parent.addChildAt(effect, parent.getChildIndex(canvas.visibility));
  if (sky.clouds) {
    shadowLayer = skyMesh(rect, sky, true);
    shadowLayer.name = "NEROCYDE cloud shadows";
    shadowLayer.zIndex = canvas.visibility.zIndex;
    parent.addChildAt(shadowLayer, parent.getChildIndex(canvas.visibility));
  }
  epoch = sky.epoch || 0;
  cycleMs = sky.cycle * 1000;
  syncLamps();
  tick();
  canvas.app.ticker.add(tick);
}

// Declarative effect catalog: add a descriptor and its category; the sidebar grows vertically.
export function groupSkyEffects(effects) {
  const groups = new Map();
  for(const item of effects) {
    const category = item.category ?? "NERO.Weather.CategoryOther";
    if(!groups.has(category))groups.set(category,{label:category,effects:[]});
    groups.get(category).effects.push(item);
  }
  return [...groups.values()];
}

export function attachSkyCatalog(form) {
  const search=form.querySelector("[data-sky-search]"),filter=form.querySelector("[data-sky-filter]");
  const entries=[...form.querySelectorAll("[data-nav-effect]")],categories=[...form.querySelectorAll("[data-sky-category]")];
  const empty=form.querySelector("[data-sky-empty]");
  const toggles=new Map([...form.querySelectorAll("[data-effect-enabled]")].map(el=>[el.dataset.effectEnabled,el]));
  const localize=(key)=>globalThis.game?.i18n?.localize?.(key)??key;
  function refresh(){
    const query=(search?.value??"").toLocaleLowerCase().trim();
    const activeOnly=filter?.value==="active";
    let count=0;
    for(const entry of entries){
      const on=!!toggles.get(entry.dataset.navEffect)?.checked;
      const badge=entry.querySelector("[data-sky-status]");
      badge?.classList.toggle("is-on",on);
      if(badge)badge.title=localize(on?"NERO.Weather.On":"NERO.Weather.Off");
      const haystack=(entry.textContent+" "+(entry.closest("[data-sky-category]")?.querySelector("h3")?.textContent??"")).toLocaleLowerCase();
      entry.hidden=(activeOnly&&!on)||!query.split(/\s+/).every(word=>haystack.includes(word));
      if(!entry.hidden)count++;
    }
    for(const group of categories){group.hidden=![...group.querySelectorAll("[data-nav-effect]")].some(el=>!el.hidden);}
    if(empty)empty.hidden=count!==0;
    const detail=form.querySelector(".sky-effects");
    if(detail)detail.hidden=count===0;
    // Search and enabled-only filtering must not leave the excluded effect open.
    const active=entries.find(entry=>entry.classList.contains("active"));
    if(count && (!active || active.hidden))entries.find(entry=>!entry.hidden)?.click();
  }
  search?.addEventListener("input",refresh);
  search?.addEventListener("keydown",e=>{if(e.key==="Enter")e.preventDefault();});
  filter?.addEventListener("change",refresh);
  for(const entry of entries)entry.addEventListener("click",()=>{const detail=form.querySelector(".sky-effects");if(detail)detail.scrollTop=0;});
  for(const checkbox of toggles.values())checkbox.addEventListener("change",refresh);
  refresh();
}

const WeatherFormApplication = globalThis.foundry?.appv1?.api?.FormApplication ?? globalThis.FormApplication;
class WeatherPanel extends WeatherFormApplication {
  constructor(scene = canvas.scene ?? game.scenes.viewed ?? game.scenes.active) {
    super(scene);
  }

  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      title: "NERO.Weather.Title", template: `${ROOT}/templates/sky.hbs`, classes: ["nero-celestial-observatory"], width: 730, height: 600, resizable: false,
      tabs: [{ navSelector: ".sky-tabs", contentSelector: ".sky-effects", initial: "clouds" }]
    });
  }

  _getHeaderButtons() {
    const buttons=super._getHeaderButtons();
    buttons.unshift({label:"NERO.Weather.WindowMenu",class:"nero-observatory-menu",icon:"fa-solid fa-ellipsis-vertical",onclick:event=>this.toggleWindowMenu(event)});
    return buttons;
  }

  toggleWindowMenu(event) {
    const trigger=event.currentTarget,doc=trigger.ownerDocument;
    if(this._skyMenu?.isConnected){this.dismissWindowMenu();trigger.setAttribute("aria-expanded","false");return;}
    this.dismissWindowMenu();
    const view=doc.defaultView,abort=this._skyMenuAbort=new view.AbortController();
    const menu=this._skyMenu=doc.createElement("div");menu.className="nero-sky-window-menu";menu.setAttribute("role","menu");
    const dismiss=()=>{this.dismissWindowMenu();trigger.setAttribute("aria-expanded","false");};
    const options=[
      [this._minimized?"NERO.Weather.Restore":"NERO.Weather.Minimize",()=>this._minimized?this.maximize():this.minimize()],
      ["NERO.Weather.CenterWindow",()=>{
        const box=trigger.closest(".window-app").getBoundingClientRect();
        return this.setPosition({left:Math.max(0,(view.innerWidth-box.width)/2),top:Math.max(0,(view.innerHeight-box.height)/2)});
      }]
    ];
    for(const [label,action] of options){const button=doc.createElement("button");button.type="button";button.setAttribute("role","menuitem");button.textContent=game.i18n.localize(label);button.addEventListener("click",()=>{dismiss();action();},{signal:abort.signal});menu.append(button);}
    doc.body.append(menu);trigger.setAttribute("aria-expanded","true");
    const rect=trigger.getBoundingClientRect();
    menu.style.top=Math.max(8,Math.min(view.innerHeight-menu.offsetHeight-8,rect.bottom+3))+"px";
    menu.style.left=Math.max(8,Math.min(view.innerWidth-menu.offsetWidth-8,rect.right-menu.offsetWidth))+"px";
    doc.addEventListener("pointerdown",e=>{if(!menu.contains(e.target)&&!trigger.contains(e.target))dismiss();},{signal:abort.signal});
    doc.addEventListener("keydown",e=>{if(e.key==="Escape"){dismiss();trigger.focus();}},{signal:abort.signal});
    menu.querySelector("button")?.focus();
  }

  dismissWindowMenu() {
    this._skyMenuAbort?.abort();this._skyMenu?.remove();this._skyMenu=null;
  }

  getData() {
    const sky = settings(this.object);
    const cloudSliders = [
      ["shade", "Shade", 0, 100, "%"], ["softness", "Softness", 0, 100, "%"],
      ["cloudCount", "CloudCount", 1, MAX_CLOUDS], ["minCloudSize", "MinCloudSize", 3, 100, "%"],
      ["maxCloudSize", "MaxCloudSize", 3, 100, "%"], ["cycle", "Cycle", 20, 240],
      ["direction", "Direction", 0, 359, "°", "DirectionHint"]
    ].map(([name, label, min, max, unit, hint]) => ({
      name, label: `NERO.Weather.${label}`, min, max, unit, value: sky[name],
      hint: hint ? `NERO.Weather.${hint}` : null
    }));
    const moonSliders = [
      { name: "moonCount", label: "NERO.Weather.MoonCount", min: 1, max: MAX_MOON_BEAMS, value: sky.moonCount },
      { name: "moonSize", label: "NERO.Weather.MoonSize", min: 5, max: 100, value: sky.moonSize, unit: "%" },
      { name: "moonSoftness", label: "NERO.Weather.Softness", min: 0, max: 100, value: sky.moonSoftness, unit: "%" },
      { name: "light", label: "NERO.Weather.Light", min: 0, max: 100, value: sky.light, unit: "%" },
      { name: "tokenLight", label: "NERO.Weather.TokenLight", min: 0, max: 100, value: sky.tokenLight, unit: "%" },
      { name: "moonInterval", label: "NERO.Weather.MoonInterval", min: 1, max: 120, value: sky.moonInterval },
      { name: "moonDuration", label: "NERO.Weather.MoonDuration", min: 1, max: 120, value: sky.moonDuration }
    ];
    const appearance = "NERO.Weather.Appearance";
    const effects=[
      {id:"clouds",category:"NERO.Weather.CategoryAtmosphere",label:"NERO.Weather.CloudTab",icon:"fa-solid fa-cloud",description:"NERO.Weather.CloudDescription",toggle:"NERO.Weather.Clouds",enabled:sky.clouds,
        groups:[{label:appearance,open:true,fields:cloudSliders.filter(s=>!["cycle","direction"].includes(s.name))},{label:"NERO.Weather.Movement",fields:cloudSliders.filter(s=>["cycle","direction"].includes(s.name))}]},
      {id:"moon",category:"NERO.Weather.CategoryLights",label:"NERO.Weather.Moon",icon:"fa-solid fa-moon",description:"NERO.Weather.MoonDescription",toggle:"NERO.Weather.EnableMoon",enabled:sky.moon,
        groups:[{label:appearance,open:true,fields:[{name:"moonColor",label:"NERO.Weather.MoonColor",value:sky.moonColor,color:true},...moonSliders.filter(s=>!["moonInterval","moonDuration"].includes(s.name))]},{label:"NERO.Weather.Timing",fields:moonSliders.filter(s=>["moonInterval","moonDuration"].includes(s.name)),hint:"NERO.Weather.MoonTimingHint"}]}
    ];
    return { sky, cloudSliders, moonSliders, effects, categories:groupSkyEffects(effects), scene: this.object?.name ?? game.i18n?.localize?.("NERO.Weather.NoScene"), hasScene:Boolean(this.object) };
  }

  activateListeners(html) {
    super.activateListeners(html);
    // Search/filter only the vertical catalog; retain unsaved form values across effects.
    const formRoot=html[0]?.matches?.("form")?html[0]:html[0]?.querySelector?.("form");
    if(formRoot)attachSkyCatalog(formRoot);

    html.find("[data-sky-slider],[name=moonColor]").on("input", event => {
      const { name, form } = event.currentTarget;
      const { minCloudSize, maxCloudSize } = form.elements;
      if (minCloudSize.valueAsNumber > maxCloudSize.valueAsNumber) {
        if (name === "minCloudSize") maxCloudSize.value = minCloudSize.value;
        if (name === "maxCloudSize") minCloudSize.value = maxCloudSize.value;
      }
      const units = { shade: "%", softness: "%", minCloudSize: "%", maxCloudSize: "%", direction: "°",
        light: "%", tokenLight: "%", moonSize: "%", moonSoftness: "%" };
      const values = Object.fromEntries([...form.querySelectorAll("[data-sky-slider]")]
        .map(input => [input.name, input.valueAsNumber]));
      for (const [key, value] of Object.entries(values)) {
        html.find(`[data-sky-value="${key}"]`).text(`${value}${units[key] ?? ""}`);
      }
      if (this.object === canvas.scene) previewSky({ ...values, moonColor: form.elements.moonColor.value });
    });
  }

  async close(options) {
    this.dismissWindowMenu();
    if (this.object === canvas.scene) {
      previewTiming = null;
      previewSky(settings(this.object));
    }
    return super.close(options);
  }

  async _updateObject(_event, data) {
    if (!game.user.isGM || !this.object) return;
    const previous = settings(this.object);
    const sky = { enabled: data.enabled, clouds: data.clouds, moon: data.moon,
      moonColor: validMoonColor(data.moonColor), epoch: previous.epoch };
    for (const [key, min, max] of [["shade", 0, 100], ["softness", 0, 100], ["cloudCount", 1, MAX_CLOUDS],
      ["minCloudSize", 3, 100], ["maxCloudSize", 3, 100], ["light", 0, 100], ["tokenLight", 0, 100],
      ["moonCount", 1, MAX_MOON_BEAMS], ["moonSize", 5, 100], ["moonInterval", 1, 120],
      ["moonDuration", 1, 120], ["moonSoftness", 0, 100], ["cycle", 20, 240], ["direction", 0, 359]]) {
      const value = Number(data[key]);
      sky[key] = Number.isFinite(value) ? Math.clamp(value, min, max) : DEFAULTS[key];
    }
    sky.cloudCount = Math.round(sky.cloudCount);
    sky.moonCount = Math.round(sky.moonCount);
    if (sky.minCloudSize > sky.maxCloudSize) [sky.minCloudSize, sky.maxCloudSize] = [sky.maxCloudSize, sky.minCloudSize];
    if (!previous.enabled) sky.epoch = now();
    else if (previous.cycle !== sky.cycle) {
      const time = now();
      const clock = (time - previous.epoch) / (previous.cycle * 1000);
      sky.epoch = time - clock * sky.cycle * 1000;
    }
    await this.object.setFlag(ID, "sky", sky);
  }
}

Hooks.once("init", () => {
  if(globalThis.document?.head&&!document.querySelector("link[data-nero-observatory]")){
    const link=document.createElement("link");link.rel="stylesheet";link.href=ROOT+"/styles/observatory.css";link.dataset.neroObservatory="true";document.head.append(link);
  }
  game.settings.registerMenu(ID, "upperWeather", {
    name: "NERO.Weather.Title", label: "NERO.Weather.Title", icon: "fa-solid fa-cloud-moon", type: WeatherPanel, restricted: true
  });
  game.keybindings.register(ID, "openWeather", { name: "NERO.Weather.Title", editable: [], restricted: true, onDown: () => { const scene = canvas.scene ?? game.scenes.viewed ?? game.scenes.active; if (!game.user.isGM || !scene) return false; new WeatherPanel(scene).render(true); return true; } });
  game.modules.get(ID).api = {
    open: scene => game.user.isGM && scene && new WeatherPanel(scene).render(true)
  };
});

Hooks.on("canvasReady", draw);
Hooks.on("canvasTearDown", clear);
Hooks.on("lightingRefresh", syncLamps);
Hooks.on("updateScene", (scene, changes) => {
  if (scene === canvas.scene && foundry.utils.expandObject(changes).flags?.[ID]) draw();
});

// Optional independent launcher for a compatible control panel.
Hooks.once("init",()=>{const api=game.modules.get(ID)?.api;if(!api)return;api.controlPanelButton={label:"NERO.Weather.Title",description:"NERO.Weather.ControlPanelHint",art:"modules/"+ID+"/assets/control-panel-seal.webp",theme:{seal:"#b5cfe4",tile:"#263a54",glow:"#496e94"},order:10,open:({scene})=>api.open(scene)};});
