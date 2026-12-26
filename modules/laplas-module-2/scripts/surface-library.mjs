import { windowMenuActions, windowMenuControls } from "./window-controls.mjs";
import { ID, ROOT } from "./shared.mjs";
import { customSurfaces, rawSurfaceEntries, saveSurfaceLibrary } from "./surface-data.mjs";
const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export function attachSurfaceCatalog(root,query="",onQuery=()=>{}) {
  const search=root.querySelector("[data-surface-search]"),rows=[...root.querySelectorAll("[data-surface-row]")],count=root.querySelector("[data-surface-count]"),empty=root.querySelector("[data-surface-empty]");
  if(search)search.value=query;
  const refresh=()=>{
    const raw=search?.value??"",needle=raw.toLocaleLowerCase().trim();let visible=0;
    for(const row of rows){row.hidden=!needle.split(/\s+/).every(word=>row.dataset.surfaceName.toLocaleLowerCase().includes(word));if(!row.hidden)visible++;}
    if(count)count.textContent=visible+"/"+rows.length;
    if(empty)empty.hidden=visible!==0;
    onQuery(raw);
  };
  search?.addEventListener("input",refresh);search?.addEventListener("keydown",e=>{if(e.key==="Enter")e.preventDefault();});refresh();
}

export class SurfaceLibrary extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    window: { title: "LAPLAS.Audio.Library", controls: windowMenuControls() },
    position: { width: 520, height: 460 },
    classes: ["standard-form", "nero-audio-chrome", "nero-surface-catalog"],
    actions: { ...windowMenuActions, surfaceEdit: function (_event, target) { return this.edit(target.dataset.surfaceEdit); } }
  };
  static PARTS = { list: { template: `${ROOT}/templates/surface-library.hbs` } };

  async _prepareContext() { return { surfaces: customSurfaces().slice().sort((a,b)=>a.name.localeCompare(b.name)),query:this.query??"" }; }
  async _onRender(context,options){await super._onRender?.(context,options);if(this.element)attachSurfaceCatalog(this.element,this.query??"",query=>this.query=query);}

  async edit(id) {
    const saved = await editSurface(id);
    if (saved) {
      this.onSaved?.();
      this.render();
    }
  }
}

export async function editSurface(id) {
  if (!game.user.isGM) return false;
  const surface = customSurfaces().find(entry => entry.id === id);
  const content = await foundry.applications.handlebars.renderTemplate(`${ROOT}/templates/surface-editor.hbs`, {
    name: surface?.name,
    paths: surface?.paths?.join("\n")
  });
  const { DialogV2 } = foundry.applications.api;
  const data = await DialogV2.input({
      actions: { centerWindow: windowMenuActions.centerWindow },
    classes: ["dialog", "nero-audio-chrome"],
    window: { title: game.i18n.localize("LAPLAS.Audio.Library"), controls: windowMenuControls(false) },
    content,
    ok: { label: game.i18n.localize("LAPLAS.Audio.Save") },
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
  if (typeof data?.name !== "string") return false;
  const name = data.name.trim();
  const paths = [...new Set(String(data.paths ?? "").split(/\r?\n/).map(path => path.trim()).filter(Boolean))];
  if (!name || !paths.length || paths.some(path => !foundry.audio.AudioHelper.hasAudioExtension(path))) {
    ui.notifications.warn(game.i18n.localize("LAPLAS.Audio.InvalidSurface"));
    return false;
  }
  const entries = rawSurfaceEntries().slice();
  const index = entries.findIndex(entry => entry?.id === id);
  const entry = { id: id || `custom-${foundry.utils.randomID()}`, name, paths };
  if (index >= 0) entries[index] = entry;
  else entries.push(entry);
  return saveSurfaceLibrary(entries);
}

export function openSurfaceLibrary(onSaved) {
  if (!game.user.isGM) return false;
  const app = new SurfaceLibrary();
  app.onSaved = onSaved;
  app.render({ force: true });
  return true;
}
