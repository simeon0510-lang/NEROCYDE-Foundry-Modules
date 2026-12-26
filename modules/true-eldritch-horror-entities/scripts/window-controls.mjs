// Native ApplicationV2 window controls; provider modules remain independent.
export function centerWindow() {
  const box=this.element?.getBoundingClientRect?.(),view=this.element?.ownerDocument?.defaultView;
  if(!box||!view)return;
  return this.setPosition({left:Math.max(0,(view.innerWidth-box.width)/2),top:Math.max(0,(view.innerHeight-box.height)/2)});
}
export const windowMenuActions={centerWindow,minimizeWindow:function(){return this.minimize()},restoreWindow:function(){return this.maximize()}};
export function windowMenuControls(){
  return [{label:"Eldritch.Library.MinimizeWindow",icon:"fa-solid fa-window-minimize",action:"minimizeWindow",visible:function(){return !this.minimized}},
          {label:"Eldritch.Library.RestoreWindow",icon:"fa-solid fa-window-maximize",action:"restoreWindow",visible:function(){return this.minimized}},
          {label:"Eldritch.Library.CenterWindow",icon:"fa-solid fa-crosshairs",action:"centerWindow"}];
}
