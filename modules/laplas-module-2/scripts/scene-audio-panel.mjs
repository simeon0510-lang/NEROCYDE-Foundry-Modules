import { getAudioSettings, previewSceneAudio, readSurface, stopSceneSound, surfaceLabel, surfaceOptions, tokenSurface, WEATHER } from "./scene-audio.mjs";
import { ID, ROOT } from "./shared.mjs";

export class SceneAudioPanel extends FormApplication {
  #preview;
  #previewRequest = 0;

  constructor(scene = canvas.scene ?? game.scenes.active) {
    super(scene);
  }

  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      classes: ["standard-form"],
      template: `${ROOT}/templates/scene-audio.hbs`,
      width: 580,
      height: "auto",
      resizable: true,
      closeOnSubmit: false
    });
  }

  get title() {
    return `${game.i18n.localize("LAPLAS.Audio.Title")} · ${this.object.name}`;
  }

  getData() {
    const scene = this.object;
    const { weather, ground } = getAudioSettings(scene);
    const options = (values, selected) => values.map(value => ({
      value, selected: value === selected, label: surfaceLabel(value)
    }));
    return {
      appId: this.appId,
      weather: options(WEATHER, weather),
      ground: options(surfaceOptions(), ground),
      regions: scene.regions.contents.map(region => {
        const { surface, priority } = readSurface(region);
        return { id: region.id, name: region.name, priority, surfaces: options(["", ...surfaceOptions()], surface) };
      })
    };
  }

  activateListeners(html) {
    super.activateListeners(html);
    html.find("[data-audio-preview]").on("click", async event => {
      this.#stopPreview();
      const request = this.#previewRequest;
      const button = event.currentTarget;
      const form = button.closest("form");
      const select = form.elements.namedItem(button.dataset.audioPreview);
      const kind = select.name === "weather" ? "weather" : "ground";
      const value = select.value || form.elements.ground.value;
      try {
        const sound = await previewSceneAudio(kind, value, this.object);
        if (request !== this.#previewRequest) return stopSceneSound(sound, 0);
        this.#preview = sound;
        if (kind === "weather" && sound) {
          setTimeout(() => {
            if (request === this.#previewRequest) this.#stopPreview();
          }, 6000);
        }
      } catch (error) {
        console.warn("Laplas | Audio preview", error);
        ui.notifications.error(game.i18n.localize("LAPLAS.Audio.PreviewError"));
      }
    });
    html.find("[data-audio-stop]").on("click", () => this.#stopPreview());
    html.find("[data-audio-inspect]").on("click", () => {
      const token = canvas.scene === this.object ? canvas.tokens.controlled[0] : null;
      const surface = tokenSurface(token);
      html.find("[data-audio-current]").text(surface
        ? `${token.name} · ${surfaceLabel(surface)}`
        : game.i18n.localize("LAPLAS.Audio.SelectToken"));
    });
  }

  #stopPreview() {
    this.#previewRequest++;
    stopSceneSound(this.#preview);
    this.#preview = null;
  }

  async _updateObject(_event, data) {
    if (!game.user.isGM) return;
    const scene = this.object;
    const { weather, ground } = data;
    const surfaces = surfaceOptions();
    if (!WEATHER.includes(weather) || !surfaces.includes(ground)) return;
    const updates = scene.regions.contents.flatMap(region => {
      const surface = data[`surface.${region.id}`];
      if (surface === undefined || (surface && !surfaces.includes(surface))) return [];
      const priority = Number(data[`priority.${region.id}`]) || 0;
      const original = readSurface(region);
      if (surface === original.surface && priority === original.priority) return [];
      return [{ _id: region.id, [`flags.${ID}.footsteps`]: { surface, priority } }];
    });
    if (updates.length) await scene.updateEmbeddedDocuments("Region", updates);
    await scene.setFlag(ID, "sceneAudio", { weather, ground });
    this.#stopPreview();
    ui.notifications.info(game.i18n.localize("LAPLAS.Audio.Saved"));
  }

  async close(options) {
    this.#stopPreview();
    return super.close(options);
  }
}

export function openSceneAudio(scene) {
  if (!scene || !game.user.isGM) return;
  const existing = Object.values(ui.windows).find(app => app instanceof SceneAudioPanel && app.object === scene);
  if (existing) return existing.bringToTop();
  return new SceneAudioPanel(scene).render(true);
}
