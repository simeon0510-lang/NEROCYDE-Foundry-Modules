import { getAudioSettings, previewSceneAudio, readSurface, stopSceneSound, surfaceLabel, surfaceOptions, tokenSurface, WEATHER } from "./scene-audio.mjs";
import { ID, ROOT } from "./shared.mjs";
import { openSurfaceLibrary } from "./surface-library.mjs";

// Keep every field mounted: switching pages or filtering regions never discards unsaved edits.
export function attachAudioLayout(form,{page="ambience",onPage=()=>{}}={}) {
  if(!form)return;
  const nav=[...form.querySelectorAll("[data-audio-page]")],sections=[...form.querySelectorAll("[data-audio-section]")];
  const rows=[...form.querySelectorAll("[data-region-row]")],search=form.querySelector("[data-region-search]"),filter=form.querySelector("[data-region-filter]"),count=form.querySelector("[data-region-count]"),empty=form.querySelector("[data-region-empty]");
  function select(id){
    if(!sections.some(section=>section.dataset.audioSection===id))id="ambience";
    for(const section of sections)section.hidden=section.dataset.audioSection!==id;
    for(const button of nav){const active=button.dataset.audioPage===id;button.classList.toggle("active",active);button.setAttribute("aria-current",active?"page":"false");}
    form.querySelector(".audio-detail")?.scrollTo?.(0,0);
    onPage(id);
  }
  function filterRegions(){
    const query=(search?.value??"").toLocaleLowerCase().trim(),mode=filter?.value??"all";let shown=0;
    for(const row of rows){
      const chosen=row.querySelector("select"),assigned=Boolean(chosen?.value),label=chosen?.selectedOptions?.[0]?.textContent??"";
      const haystack=(row.dataset.regionName+" "+label).toLocaleLowerCase();
      row.hidden=(mode==="assigned"&&!assigned)||(mode==="inherit"&&assigned)||!query.split(/\s+/).every(word=>haystack.includes(word));
      if(!row.hidden)shown++;
    }
    if(count)count.textContent=String(shown)+"/"+rows.length;
    if(empty)empty.hidden=shown!==0;
  }
  for(const button of nav)button.addEventListener("click",()=>select(button.dataset.audioPage));
  search?.addEventListener("input",filterRegions);
  search?.addEventListener("keydown",event=>{if(event.key==="Enter")event.preventDefault();});
  filter?.addEventListener("change",filterRegions);
  for(const row of rows)row.querySelector("select")?.addEventListener("change",filterRegions);
  select(page);filterRegions();
  return {select,filterRegions};
}

const AudioFormApplication = globalThis.foundry?.appv1?.api?.FormApplication ?? globalThis.FormApplication;
export class SceneAudioPanel extends AudioFormApplication {
  #preview;
  #previewRequest = 0;

  #menuAbort;
  #menu;

  _getHeaderButtons() {
    const buttons=super._getHeaderButtons();
    buttons.unshift({label:"LAPLAS.Audio.WindowMenu",class:"nero-audio-menu-trigger",icon:"fa-solid fa-ellipsis-vertical",onclick:event=>this.toggleWindowMenu(event)});
    return buttons;
  }

  #dismissWindowMenu() {
    this.#menuAbort?.abort();
    this.#menu?.remove();
    this.#menu=null;
  }

  toggleWindowMenu(event) {
    const trigger=event.currentTarget,doc=trigger.ownerDocument;
    if(this.#menu?.isConnected){this.#dismissWindowMenu();trigger.setAttribute("aria-expanded","false");return;}
    this.#dismissWindowMenu();
    const view=doc.defaultView,menu=doc.createElement("div"),abort=new view.AbortController();
    this.#menu=menu;this.#menuAbort=abort;
    menu.className="nero-audio-window-menu";menu.setAttribute("role","menu");
    const dismiss=()=>{this.#dismissWindowMenu();trigger.setAttribute("aria-expanded","false");};
    const options=[
      [this._minimized?"LAPLAS.Audio.RestoreWindow":"LAPLAS.Audio.MinimizeWindow",()=>this._minimized?this.maximize():this.minimize()],
      ["LAPLAS.Audio.CenterWindow",()=>{
        const box=trigger.closest(".window-app").getBoundingClientRect();
        return this.setPosition({left:Math.max(0,(view.innerWidth-box.width)/2),top:Math.max(0,(view.innerHeight-box.height)/2)});
      }]
    ];
    for(const [label,action] of options){
      const button=doc.createElement("button");button.type="button";button.setAttribute("role","menuitem");
      button.textContent=game.i18n.localize(label);
      button.addEventListener("click",()=>{dismiss();action();},{signal:abort.signal});menu.append(button);
    }
    doc.body.append(menu);trigger.setAttribute("aria-expanded","true");
    const rect=trigger.getBoundingClientRect();
    menu.style.top=Math.max(8,Math.min(view.innerHeight-menu.offsetHeight-8,rect.bottom+3))+"px";
    menu.style.left=Math.max(8,Math.min(view.innerWidth-menu.offsetWidth-8,rect.right-menu.offsetWidth))+"px";
    doc.addEventListener("pointerdown",e=>{if(!menu.contains(e.target)&&!trigger.contains(e.target))dismiss();},{signal:abort.signal});
    doc.addEventListener("keydown",e=>{if(e.key==="Escape"){dismiss();trigger.focus();}},{signal:abort.signal});
    menu.querySelector("button")?.focus();
  }



  constructor(scene = canvas.scene ?? game.scenes.viewed ?? game.scenes.active) {
    super(scene);
  }

  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      classes: ["standard-form", "nero-audio-chrome", "nero-audio-scene"],
      template: `${ROOT}/templates/scene-audio.hbs`,
      width: 700,
      height: 600,
      resizable: false,
      closeOnSubmit: false
    });
  }

  get title() {
    return `${game.i18n.localize("LAPLAS.Audio.Title")} · ${this.object?.name ?? game.i18n.localize("LAPLAS.Audio.NoScene")}`;
  }

  getData() {
    const scene = this.object;
    const { weather, ground } = getAudioSettings(scene);
    const options = (values, selected) => values.map(value => ({
      value, selected: value === selected, label: surfaceLabel(value)
    }));
    return {
      appId: this.appId, sceneName: scene?.name ?? game.i18n.localize("LAPLAS.Audio.NoScene"), hasScene: Boolean(scene),
      weather: options(WEATHER, weather),
      ground: options(surfaceOptions(), ground),
      regions: (scene?.regions?.contents ?? []).map(region => {
        const { surface, priority } = readSurface(region);
        return { id: region.id, name: region.name, priority, surfaces: options(["", ...surfaceOptions()], surface) };
      })
    };
  }

  activateListeners(html) {
    super.activateListeners(html);
    const formRoot=html[0]?.matches?.("form")?html[0]:html[0]?.querySelector?.("form");
    if(formRoot)this.audioLayout=attachAudioLayout(formRoot,{page:this.audioPage,onPage:page=>this.audioPage=page});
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
    html.find("[data-audio-library]").on("click", event => {
      const form = event.currentTarget.closest("form");
      openSurfaceLibrary(() => this.#refreshSurfaceOptions(form));
    });
    html.find("[data-audio-stop]").on("click", () => this.#stopPreview());
    html.find("[data-audio-inspect]").on("click", () => {
      const token = this.object && canvas.scene === this.object ? canvas.tokens?.controlled?.[0] : null;
      const surface = tokenSurface(token);
      html.find("[data-audio-current]").text(surface
        ? `${token.name} · ${surfaceLabel(surface)}`
        : game.i18n.localize("LAPLAS.Audio.SelectToken"));
    });
  }

  #refreshSurfaceOptions(form) {
    if (!form?.isConnected) return;
    for (const select of form.querySelectorAll('select[name="ground"], select[name^="surface."]')) {
      const selected = select.value;
      const options = select.name === "ground" ? surfaceOptions() : ["", ...surfaceOptions()];
      select.replaceChildren(...options.map(value => {
        const option = select.ownerDocument.createElement("option");
        option.value = value;
        option.textContent = surfaceLabel(value);
        option.selected = value === selected;
        return option;
      }));
      if (options.includes(selected)) select.value = selected;
    }
    this.audioLayout?.filterRegions();
  }

  #stopPreview() {
    this.#previewRequest++;
    stopSceneSound(this.#preview);
    this.#preview = null;
  }

  async _updateObject(_event, data) {
    if (!game.user.isGM || !this.object) return;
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
    this.#dismissWindowMenu();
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
