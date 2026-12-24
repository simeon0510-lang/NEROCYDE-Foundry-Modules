import { ID, ROOT } from "./shared.mjs";
import { MOTION_TAB } from "./region-visuals.mjs";
const {ApplicationV2,HandlebarsApplicationMixin}=foundry.applications.api;
export async function openMotionRegion(region){
 if(!game.user.isGM||!region||region.parent!==canvas.scene)return false;
 const sheet=region.sheet; if(!sheet)return false;
 await sheet.render({force:true});
 if(sheet.element?.querySelector(`[data-tab="${MOTION_TAB}"]`))sheet.changeTab(MOTION_TAB,"sheet",{force:true});
 return true;
}
class MapMotionPanel extends HandlebarsApplicationMixin(ApplicationV2){
 static DEFAULT_OPTIONS={id:"nero-map-motion-panel",window:{title:"NEROMotion.Motion.Title"},position:{width:380,height:"auto"},actions:{region:function(_event,target){return openMotionRegion(canvas.scene?.regions.get(target.dataset.region));}}};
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
