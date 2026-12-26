import { ROOT } from "./shared.mjs";
import { windowMenuActions, windowMenuControls } from "./window-controls.mjs";

const LABEL = "NEROMotion.RegionMerge";
let merging = false;

function selectedRegions(entry) {
  const selected = canvas.regions.controlled.map(region => region.document);
  return selected.some(region => region.id === entry.dataset.entryId) ? selected : [];
}

export function mergedShapes(regions) {
  const shapes = regions.flatMap(region => region.toObject().shapes);
  if (!shapes.some(shape => shape.hole)) return shapes;

  // Union each region's finished contours so one region's cutouts cannot erase another region.
  const paths = regions.flatMap(region => region.clipperPaths);
  if (!paths.length) return [];
  const clipper = new ClipperLib.Clipper();
  clipper.AddPaths(paths, ClipperLib.PolyType.ptSubject, true);
  const union = new ClipperLib.PolyTree();
  const fill = ClipperLib.PolyFillType.pftNonZero;
  if (!clipper.Execute(ClipperLib.ClipType.ctUnion, union, fill, fill)) {
    throw new Error("Region polygon union failed");
  }
  const tree = regions[0].polygonTree.constructor.fromClipperPolyTree(union);
  return Array.from(tree, node => ({ type: "polygon", points: [...node.points], hole: node.isHole }));
}

async function mergeRegions(entry) {
  if (merging || !game.user.isGM || !canvas.ready) return;
  const selected = selectedRegions(entry);
  if (selected.length < 2) return;
  const scene = canvas.scene;
  merging = true;
  try {
    const render = foundry.applications.handlebars.renderTemplate;
    const content = await render(`${ROOT}/templates/region-merge.hbs`, {
      regions: selected.map((region, index) => ({
        id: region.id,
        name: selected.some(other => other !== region && other.name === region.name)
          ? `${region.name} (${index + 1})` : region.name,
        selected: region.id === entry.dataset.entryId
      }))
    });
    const choice = await foundry.applications.api.DialogV2.input({
      window: { title: game.i18n.localize(`${LABEL}.Title`), controls:windowMenuControls(false) },
      classes:["dialog","nero-motion-chrome"],
      actions:{centerWindow:windowMenuActions.centerWindow},
      content,
      ok: { label: game.i18n.localize(`${LABEL}.Action`) },
      buttons: [{ action: "cancel", label: "COMMON.Cancel", type: "button", callback: () => null }]
    });
    if (!choice?.target) return;
    const regions = selected.map(region => scene.regions.get(region.id));
    const target = regions.find(region => region?.id === choice.target);
    if (canvas.scene !== scene || !target || regions.some(region => !region || region.locked)) {
      ui.notifications.warn(game.i18n.localize(`${LABEL}.Unavailable`));
      return;
    }
    if (regions.some(region => region.attachment.token !== target.attachment.token)) {
      ui.notifications.warn(game.i18n.localize(`${LABEL}.Attachments`));
      return;
    }
    const sources = regions.filter(region => region !== target);
    const shapes = mergedShapes([target, ...sources]);
    const previous = target.toObject().shapes;
    if (!await target.update({ shapes })) throw new Error("The target region was not updated");
    const written = target.toObject().shapes;
    try {
      await scene.deleteEmbeddedDocuments("Region", sources.map(region => region.id));
      if (sources.some(region => scene.regions.has(region.id))) throw new Error("Some source regions still exist");
    } catch (error) {
      if (sources.every(region => scene.regions.has(region.id))
        && foundry.utils.equals(target.toObject().shapes, written)) {
        await target.update({ shapes: previous });
      }
      throw error;
    }
    if (canvas.scene === scene) target.object?.control({ releaseOthers: true });
    ui.notifications.info(game.i18n.format(`${LABEL}.Done`, { name: target.name }));
  } catch (error) {
    console.warn("NEROCYDE Map Motion | Region merge", error);
    ui.notifications.error(game.i18n.localize(`${LABEL}.Failed`));
  } finally {
    merging = false;
  }
}

Hooks.on("getRegionPlaceableContextOptions", (_tab, options) => {
  if (!game.user.isGM) return;
  const index = options.findIndex(option => option.label === "SIDEBAR.Delete");
  options.splice(index === -1 ? options.length : index, 0, {
    label: `${LABEL}.Action`,
    icon: "fa-solid fa-object-group",
    visible: entry => canvas.ready && selectedRegions(entry).length > 1,
    onClick: (_event, entry) => mergeRegions(entry)
  });
});
