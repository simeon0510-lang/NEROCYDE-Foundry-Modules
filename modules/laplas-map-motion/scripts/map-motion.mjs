import { ID, ROOT } from "./shared.mjs";
import { MOTION_TAB } from "./region-visuals.mjs";
import { windowMenuActions, windowMenuControls } from "./window-controls.mjs";
const {ApplicationV2,HandlebarsApplicationMixin}=foundry.applications.api;
export async function openMotionRegion(region){
 if(!game.user.isGM||!region||region.parent!==canvas.scene)return false;
 const sheet=region.sheet; if(!sheet)return false;
 await sheet.render({force:true});
 if(sheet.element?.querySelector(`[data-tab="${MOTION_TAB}"]`))sheet.changeTab(MOTION_TAB,"sheet",{force:true});
 return true;
}
class MapMotionPanel extends HandlebarsApplicationMixin(ApplicationV2){
 static DEFAULT_OPTIONS={id:"nero-map-motion-panel",classes:["nero-motion-chrome"],window:{title:"NEROMotion.Motion.Title",controls:windowMenuControls()},position:{width:380,height:"auto"},actions:{...windowMenuActions,region:function(_event,target){return openMotionRegion(canvas.scene?.regions.get(target.dataset.region));}}};
 static PARTS={main:{template:`${ROOT}/templates/map-motion-panel.hbs`}};
 async _prepareContext(){return {regions:(canvas.scene?.regions?.contents??[]).map(region=>({id:region.id,name:region.name}))};}
}
let panel;
export function open(){
 if(!game.user.isGM)return false;
 panel??=new MapMotionPanel();panel.render({force:true});return true;
}
Hooks.once("init",()=>{
 game.settings.registerMenu(ID,"openMotion",{name:"NEROMotion.Motion.Title",label:"NEROMotion.Motion.Title",icon:"fa-solid fa-water",type:MapMotionPanel,restricted:true});
 game.keybindings.register(ID,"openMotion",{name:"NEROMotion.Motion.Title",editable:[],restricted:true,onDown:open});
 const module=game.modules.get(ID);if(module)module.api={open,openMotionRegion};
});
for(const hook of ["createRegion","updateRegion","deleteRegion","canvasReady"])Hooks.on(hook,()=>{if(panel?.rendered)panel.render();});

// Optional independent launcher for a compatible control panel.
Hooks.once("init",()=>{const api=game.modules.get(ID)?.api;if(!api)return;api.controlPanelButton={label:"NEROMotion.Motion.Title",description:"NEROMotion.Motion.ControlPanelHint",art:"modules/"+ID+"/assets/control-panel-seal.webp",theme:{seal:"#a3d8b3",tile:"#193b32",glow:"#356c5e"},order:30,open:()=>api.open()};});

// Optional scoped window chrome; safe even without any other NEROCYDE module.
Hooks.once("init", () => {
  if (typeof document === "undefined" || document.querySelector('link[data-nero-chrome="laplas-map-motion"]')) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = "modules/laplas-map-motion/styles/window-chrome.css";
  link.dataset.neroChrome = "laplas-map-motion";
  document.head.append(link);
});