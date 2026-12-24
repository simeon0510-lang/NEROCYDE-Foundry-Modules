import { SceneAudioPanel, openSceneAudio } from "./scene-audio-panel.mjs";
import { refreshAudioSurfaces } from "./scene-audio.mjs";
import { ID } from "./shared.mjs";
function open() {
  const scene = canvas.scene ?? game.scenes.active;
  if (!game.user.isGM || !scene) return false;
  openSceneAudio(scene);
  return true;
}
Hooks.once("init", () => {
  // Legacy world setting retained for existing scenes and library migration.
  game.settings.register(ID, "surfaces", { scope: "world", config: false, type: Array, default: [], onChange: refreshAudioSurfaces });
  game.settings.registerMenu(ID, "sceneAudio", { name: "LAPLAS.Audio.Title", label: "LAPLAS.Audio.Title", icon: "fa-solid fa-headphones", type: SceneAudioPanel, restricted: true });
  game.keybindings.register(ID, "openSceneAudio", { name: "LAPLAS.Audio.Title", editable: [], restricted: true, onDown: open });
  game.modules.get(ID).api = { openSceneAudio, refreshAudioSurfaces, openLibrary: () => game.modules.get("laplas-surface-library")?.api?.open?.() };
});
