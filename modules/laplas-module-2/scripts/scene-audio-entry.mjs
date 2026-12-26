import { SceneAudioPanel, openSceneAudio } from "./scene-audio-panel.mjs";
import { refreshAudioSurfaces } from "./scene-audio.mjs";
import { ID } from "./shared.mjs";
import { openSurfaceLibrary, editSurface } from "./surface-library.mjs";
import { LIBRARY_SETTING, customSurfaces, migrateSurfaceLibrary } from "./surface-data.mjs";
function open() {
  const scene = canvas.scene ?? game.scenes.viewed ?? game.scenes.active;
  if (!game.user.isGM || !scene) return false;
  openSceneAudio(scene);
  return true;
}
Hooks.once("init", () => {
  // Legacy world setting retained for existing scenes and library migration.
  game.settings.register(ID, "surfaces", { scope: "world", config: false, type: Array, default: [], onChange: refreshAudioSurfaces });
  game.settings.register(ID, LIBRARY_SETTING, { scope: "world", config: false, type: Object, default: {}, onChange: refreshAudioSurfaces });
  game.settings.registerMenu(ID, "sceneAudio", { name: "LAPLAS.Audio.Title", label: "LAPLAS.Audio.Title", icon: "fa-solid fa-headphones", type: SceneAudioPanel, restricted: true });
  game.keybindings.register(ID, "openSceneAudio", { name: "LAPLAS.Audio.Title", editable: [], restricted: true, onDown: open });
  game.modules.get(ID).api = {
    openSceneAudio, refreshAudioSurfaces, openLibrary: openSurfaceLibrary, editSurface, customSurfaces,
    controlPanelButton: { label: "LAPLAS.Audio.Title", description: "LAPLAS.Audio.ControlPanelHint",
      art: "modules/laplas-module-2/assets/control-panel-seal.webp",
      theme: { seal: "#ebc995", tile: "#49341f", glow: "#916641" },
      order: 20, open: ({ scene }) => scene ? openSceneAudio(scene) : false }
  };
});


Hooks.once("ready", () => migrateSurfaceLibrary().catch(error => console.warn("Scene Audio | Surface import", error)));
// Optional scoped window chrome; safe even without any other NEROCYDE module.
Hooks.once("init", () => {
  if (typeof document === "undefined" || document.querySelector('link[data-nero-chrome="laplas-module-2"]')) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = "modules/laplas-module-2/styles/window-chrome.css";
  link.dataset.neroChrome = "laplas-module-2";
  document.head.append(link);
});