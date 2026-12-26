// Native ApplicationV2 header controls, available without Control Panel.
export function centerWindow() {
  const box=this.element?.getBoundingClientRect?.();
  const view=this.element?.ownerDocument?.defaultView;
  if (!box || !view) return;
  return this.setPosition({left:Math.max(0,(view.innerWidth-box.width)/2),top:Math.max(0,(view.innerHeight-box.height)/2)});
}
export const windowMenuActions={
  centerWindow,
  minimizeWindow:function(){return this.minimize()},
  restoreWindow:function(){return this.maximize()}
};
export function windowMenuControls(minimizable=true) {
  const center={label:"NEROMotion.Motion.CenterWindow",icon:"fa-solid fa-crosshairs",action:"centerWindow"};
  if (!minimizable) return [center];
  return [
    {label:"NEROMotion.Motion.MinimizeWindow",icon:"fa-solid fa-window-minimize",action:"minimizeWindow",visible:function(){return !this.minimized}},
    {label:"NEROMotion.Motion.RestoreWindow",icon:"fa-solid fa-window-maximize",action:"restoreWindow",visible:function(){return this.minimized}},
    center
  ];
}
