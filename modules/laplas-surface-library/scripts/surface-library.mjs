import { windowMenuActions, windowMenuControls } from "./window-controls.mjs";
const ID = "laplas-surface-library";
const ROOT = `modules/${ID}`;
const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
function integratedAPI() {
  const audio = game.modules.get("laplas-module-2");
  return audio?.active && typeof audio.api?.customSurfaces === "function" ? audio.api : null;
}
function customSurfaces() {
  const integrated = integratedAPI();
  if (integrated) return integrated.customSurfaces();
  const current = game.settings.get(ID, "surfaces");
  if (Array.isArray(current?.entries)) return current.entries;
  // Preserve previously authored entries; an empty new list is intentional.
  if (game.modules.get("laplas-module-2")?.active) return game.settings.get("laplas-module-2", "surfaces") ?? [];
  return [];
}
class SurfaceLibrary extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    window: { title: "NEROSurface.Title", controls: windowMenuControls() },
    position: { width: 460, height: "auto" },
    classes: ["standard-form", "nero-surface-chrome"],
    actions: { ...windowMenuActions, surfaceEdit: function (_event, target) { return this.edit(target.dataset.surfaceEdit); } }
  };
  static PARTS = { list: { template: `${ROOT}/templates/surface-library.hbs` } };

  async _prepareContext() {
    return { surfaces: customSurfaces() };
  }

  async edit(id) {
    if (!game.user.isGM) return;
    const integrated = integratedAPI();
    if (integrated) { if (await integrated.editSurface(id)) this.render(); return; }
    const surface = customSurfaces().find(entry => entry?.id === id);
    const content = await foundry.applications.handlebars.renderTemplate(`${ROOT}/templates/surface-editor.hbs`, {
      name: surface?.name,
      paths: surface?.paths?.join?.("\n")
    });
    const { DialogV2 } = foundry.applications.api;
    const data = await DialogV2.input({
      actions: { centerWindow: windowMenuActions.centerWindow },
      classes: ["dialog", "nero-surface-chrome"],
      window: { title: game.i18n.localize("NEROSurface.Title"), controls: windowMenuControls(false) },
      content,
      ok: { label: game.i18n.localize("NEROSurface.Save") },
      buttons: [{ action: "cancel", label: "COMMON.Cancel", type: "button", callback: () => null }],
      render: (_event, dialog) => {
        const form = dialog.element.querySelector("[name=paths]").form;
        form.querySelector("[data-pick-audio]").addEventListener("click", () => {
          new foundry.applications.apps.FilePicker.implementation({
            type: "audio",
            callback: path => {
              const field = form.elements.paths;
              field.value = [field.value.trim(), path].filter(Boolean).join("\n");
            }
          }).browse();
        });
      }
    });
    if (typeof data?.name !== "string") return;
    const name = data.name.trim();
    const paths = [...new Set(String(data.paths ?? "").split(/\r?\n/).map(path => path.trim()).filter(Boolean))];
    if (!name || !paths.length || paths.some(path => !foundry.audio.AudioHelper.hasAudioExtension(path))) {
      ui.notifications.warn(game.i18n.localize("NEROSurface.InvalidSurface"));
      return;
    }
    const surfaces = customSurfaces().slice();
    const index = surfaces.findIndex(entry => entry?.id === id);
    const entry = { id: id || `custom-${foundry.utils.randomID()}`, name, paths };
    if (index >= 0) surfaces[index] = entry;
    else surfaces.push(entry);
    await game.settings.set(ID, "surfaces", { entries: surfaces });
    this.render();
  }
}

function open() {
  if (!game.user.isGM) return false;
  const integrated = integratedAPI();
  if (integrated) return integrated.openLibrary();
  new SurfaceLibrary().render({ force: true });
  return true;
}
Hooks.once("init", () => {
  game.settings.register(ID, "surfaces", { scope: "world", config: false, type: Object, default: {},
    onChange: () => game.modules.get("laplas-module-2")?.api?.refreshAudioSurfaces?.() });
  game.settings.registerMenu(ID, "surfaceLibrary", { name: "NEROSurface.Title", label: "NEROSurface.Title", icon: "fa-solid fa-shoe-prints", type: SurfaceLibrary, restricted: true });
  game.keybindings.register(ID, "openLibrary", { name: "NEROSurface.Title", editable: [], restricted: true, onDown: open });
  game.modules.get(ID).api = { open, customSurfaces };
});

// Optional scoped window chrome; safe even without any other NEROCYDE module.
Hooks.once("init", () => {
  if (typeof document === "undefined" || document.querySelector('link[data-nero-chrome="laplas-surface-library"]')) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = "modules/laplas-surface-library/styles/window-chrome.css";
  link.dataset.neroChrome = "laplas-surface-library";
  document.head.append(link);
});