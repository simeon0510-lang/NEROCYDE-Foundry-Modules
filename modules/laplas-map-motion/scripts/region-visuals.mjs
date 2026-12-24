import { appendMotionFields } from "./region-motion.mjs";
import { appendHazeFields } from "./region-haze.mjs";
import "./region-merge.mjs";

export const MOTION_TAB = "nerocyde-map-motion";

Hooks.on("renderRegionConfig", (app, html) => {
  if (!game.user.isGM) return;
  const nav = html.querySelector(".sheet-tabs.tabs");
  const appearance = html.querySelector('section[data-tab="appearance"]');
  if (!nav || !appearance) return;

  const active = app.tabGroups?.sheet === MOTION_TAB;
  if (!nav.querySelector(`[data-tab="${MOTION_TAB}"]`)) {
    const link = document.createElement("a");
    Object.assign(link.dataset, { action: "tab", group: "sheet", tab: MOTION_TAB });
    link.classList.toggle("active", active);
    const icon = document.createElement("i");
    icon.className = "fa-solid fa-water";
    icon.setAttribute("aria-hidden", "true");
    link.append(icon, document.createTextNode(` ${game.i18n.localize("NEROMotion.Motion.Title")}`));
    nav.append(link);
  }
  if (html.querySelector(`section[data-tab="${MOTION_TAB}"]`)) return;
  const section = document.createElement("section");
  section.className = "tab";
  Object.assign(section.dataset, { group: "sheet", tab: MOTION_TAB });
  section.classList.toggle("active", active);
  appendMotionFields(app, section);
  appendHazeFields(app, section);
  appearance.after(section);
});
