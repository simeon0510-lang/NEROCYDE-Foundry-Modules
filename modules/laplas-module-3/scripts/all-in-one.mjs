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
const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
class ControlPanel extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    window: { title: "NERO.Controls.Title" }, position: { width: 390, height: "auto" },
    actions: {
      weather: function () { return weather()?.open(this.selectedScene); },
      audio: function () { return audio()?.openSceneAudio(this.selectedScene); },
      library: function () { return surface()?.open(); },
      motion: function () { return motion()?.open(); },
      creatures: function () { return this.selectedLibrary?.open(); },
      entity: function (_event, target) { return this.selectedLibrary?.openEntity?.(target.dataset.entity); }
    }
  };
  static PARTS = { controls: { template: `modules/${ID}/templates/controls.hbs` } };
  get selectedLibrary() { const providers = creatureLibraries(); return providers.find(provider => provider.id === this.libraryId) ?? providers[0]; }
  get selectedScene() { return game.scenes.get(this.sceneId) ?? canvas.scene ?? game.scenes.active; }
  async _prepareContext() {
    const providers = creatureLibraries(); const library = this.selectedLibrary;
    const creatures = library?.list(canvas.scene) ?? [];
    return {
      scenes: game.scenes.map(scene => ({ id: scene.id, name: scene.name, viewed: scene.id === this.selectedScene?.id })),
      weather: Boolean(weather()), audio: Boolean(audio()), surface: Boolean(surface()), motion: Boolean(motion()),
      hasLibraries: Boolean(library), hasMultiple: providers.length > 1,
      libraries: providers.map(provider => ({ id: provider.id, label: provider.label, selected: provider.id === library?.id })),
      libraryLabel: library?.label, creatures, viewedScene: canvas.scene?.name
    };
  }
  async _onRender(context, options) {
    await super._onRender(context, options);
    this.element.querySelector("[data-nero-scene]")?.addEventListener("change", e => { this.sceneId = e.target.value; });
    this.element.querySelector("[data-nero-library]")?.addEventListener("change", e => { this.libraryId = e.target.value; this.render(); });
  }
}
let panel;
function open() {
  if (!game.ready || !game.user.isGM) return false;
  panel ??= new ControlPanel(); panel.render({ force: true }); return true;
}
Hooks.once("init", () => {
  game.keybindings.register(ID, "openPanel", { name: "NERO.Controls.Title", editable: [{ key: "KeyG", modifiers: ["Shift"] }], restricted: true, onDown: open });
  game.settings.registerMenu(ID, "openPanel", { name: "NERO.Controls.Title", label: "NERO.Controls.Title", icon: "fa-solid fa-sliders", type: ControlPanel, restricted: true });
  game.modules.get(ID).api = { open };
});
for (const hook of ["createToken", "updateToken", "deleteToken", "canvasReady"]) Hooks.on(hook, () => { if (panel?.rendered) panel.render(); });
