import {windowMenuControls,windowMenuActions} from "./window-controls.mjs";
const ID = "laplas-module-3";
const activeAPI = id => { const module = game.modules.get(id); return module?.active ? module.api : null; };
const weather = () => activeAPI("laplas-module-1");
const audio = () => activeAPI("laplas-module-2");
const surface = () => activeAPI("laplas-surface-library");
const motion = () => activeAPI("laplas-map-motion");
function creatureLibraries() {
  return [...game.modules.values()].filter(module => module.active).map(module => module.api?.creatureLibrary)
    .filter(library => library?.id && typeof library.list === "function" && typeof library.open === "function");
}
// Optional declarative launcher supplied by each enabled module. Old versions retain a generic fallback.
const legacyLaunchers = {
  "laplas-module-1": {label:"NERO.Weather.Title",order:10,open:({scene})=>scene?weather()?.open(scene):false},
  "laplas-module-2": {label:"LAPLAS.Audio.Title",order:20,open:({scene})=>scene?audio()?.openSceneAudio(scene):false},
  "laplas-map-motion": {label:"NEROMotion.Motion.Title",order:30,open:()=>motion()?.open()}
};
const hex = (value,fallback) => typeof value==="string" && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
function controlPorts() {
  const result=[];
  for(const [id,module] of game.modules.entries()) {
    if(!module.active || !module.api || id===ID || id==="laplas-surface-library") continue;
    const api=module.api, lib=api.creatureLibrary;
    const button=api.controlPanelButton ?? legacyLaunchers[id] ?? (lib?.id && typeof lib.open==="function" ? {label:lib.label,open:()=>lib.open(),order:100} : null);
    if(!button || typeof button.open!=="function" || typeof button.label!=="string") continue;
    const prefix="modules/"+id+"/";
    const art=typeof button.art==="string" && button.art.startsWith(prefix) && /^[a-z0-9_./-]+$/i.test(button.art) && !button.art.split("/").includes("..") ? button.art : "";
    result.push({id,label:button.label,description:typeof button.description==="string"?button.description:"",art,
      order:Number.isFinite(button.order)?button.order:100,seal:hex(button.theme?.seal,"#c3a16a"),
      tile:hex(button.theme?.tile,"#33261c"),glow:hex(button.theme?.glow,"#806840"),
      open:button.open.bind(button)});
  }
  return result.sort((a,b)=>a.order-b.order || a.id.localeCompare(b.id));
}

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
class ControlPanel extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "nero-arcane-control", window: { title: "NERO.Controls.Title", controls: windowMenuControls() }, position: { width: 620, height: "auto" },
    actions: {
      ...windowMenuActions,
      launch: function (_event,target) { if(!game.user.isGM)return false;const provider=controlPorts().find(port=>port.id===target.dataset.provider);return provider?.open({scene:this.selectedScene})??false; },
      weather: function () { const scene=this.selectedScene;return scene?weather()?.open(scene):false; },
      audio: function () { const scene=this.selectedScene;return scene?audio()?.openSceneAudio(scene):false; },
      library: function () { return surface()?.open(); },
      motion: function () { return motion()?.open(); },
      creatures: function () { return this.selectedLibrary?.open(); },
      entity: function (_event, target) { return this.selectedLibrary?.openEntity?.(target.dataset.entity); }
    }
  };
  static PARTS = { controls: { template: `modules/${ID}/templates/controls.hbs` } };
  get selectedLibrary() { const providers = creatureLibraries(); return providers.find(provider => provider.id === this.libraryId) ?? providers[0]; }
  get selectedScene() { return globalThis.canvas?.scene ?? game.scenes.viewed ?? null; }
  async _prepareContext() {
    const providers = creatureLibraries(); const library = this.selectedLibrary;
    const creatures = library?.list(canvas.scene) ?? [];
    return {
      ports: controlPorts().map(({open,...port})=>port),
      weather: Boolean(weather()), audio: Boolean(audio()), surface: Boolean(surface()), motion: Boolean(motion()),
      hasLibraries: Boolean(library), hasMultiple: providers.length > 1,
      libraries: providers.map(provider => ({ id: provider.id, label: provider.label, selected: provider.id === library?.id })),
      libraryLabel: library?.label, eldritchLibrary: library?.id === "true-eldritch-horror-entities", hasPorts: Boolean(weather() || audio() || surface() || motion() || library), creatures, viewedScene: canvas.scene?.name
    };
  }
  async _onRender(context, options) {
    await super._onRender(context, options);
    this.element.querySelector("[data-nero-library]")?.addEventListener("change", e => { this.libraryId = e.target.value; this.render(); });
  }
}
let panel;
function open() {
  if (!game.ready || !game.user.isGM) return false;
  panel ??= new ControlPanel(); panel.render({ force: true }); return true;
}
Hooks.once("init", () => {
  if(globalThis.document?.head && !document.querySelector("link[data-nero-arcane-console]")) {
    const link=document.createElement("link"); link.rel="stylesheet"; link.href="modules/"+ID+"/styles/arcane-console.css"; link.dataset.neroArcaneConsole="true"; document.head.append(link);
  }
  game.keybindings.register(ID, "openPanel", { name: "NERO.Controls.Title", editable: [{ key: "KeyG", modifiers: ["Shift"] }], restricted: true, onDown: open });
  game.settings.registerMenu(ID, "openPanel", { name: "NERO.Controls.Title", label: "NERO.Controls.Title", icon: "fa-solid fa-sliders", type: ControlPanel, restricted: true });
  game.modules.get(ID).api = { open };
});
for (const hook of ["createToken", "updateToken", "deleteToken", "canvasReady"]) Hooks.on(hook, () => { if (panel?.rendered) panel.render(); });
