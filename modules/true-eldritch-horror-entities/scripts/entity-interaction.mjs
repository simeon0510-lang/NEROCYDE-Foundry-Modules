// Preserve the native Foundry click handler for every non-Eldritch token.
const WRAPPED = Symbol.for("nerocyde.eldritch.entityDoubleClick");
export function installEntityDoubleClick(TokenClass, creatureFor, openSettings, isGM) {
  const prototype = TokenClass?.prototype;
  const original = prototype?._onClickLeft2;
  if (typeof original !== "function") return false;
  if (original[WRAPPED]) return true;
  function entityDoubleClick(event, ...args) {
    if (!creatureFor(this.document)) return original.call(this, event, ...args);
    event?.stopPropagation?.();
    // The entity settings are a GM tool, never a player's character sheet.
    if (isGM()) openSettings(this.document.id);
    return false;
  }
  Object.defineProperty(entityDoubleClick, WRAPPED, { value: true });
  prototype._onClickLeft2 = entityDoubleClick;
  return true;
}

const GUARDED = Symbol.for("nerocyde.eldritch.selectionGuard");
function guard(prototype, method, wrapper) {
  const original = prototype?.[method];
  if (typeof original !== "function" || original[GUARDED]) return;
  const patched = wrapper(original);
  Object.defineProperty(patched, GUARDED, { value: true });
  prototype[method] = patched;
}
export function installEntitySelectionGuard(TokenClass, TokenLayerClass, creatureFor, isGM) {
  const prototype=TokenClass?.prototype;
  // Reject direct clicks, hover outlines, HUD/config permissions, forced control and group selection.
  for (const method of ["_canControl", "_canHover", "_canView", "_canHUD", "_canConfigure"]) {
    guard(prototype, method, original => function(user, ...args) {
      if (creatureFor(this.document)) { if (!(user?.isGM ?? isGM())) return false; if (method === "_canView" && !this.actor) return Boolean(this.layer?.active ?? true); }
      return original.call(this, user, ...args);
    });
  }
  guard(prototype, "control", original => function(...args) {
    if (creatureFor(this.document) && !isGM()) return false;
    return original.apply(this,args);
  });
  guard(prototype, "setTarget", original => function(targeted=true, ...args) {
    if (targeted && creatureFor(this.document) && !isGM()) return false;
    return original.call(this,targeted,...args);
  });
  guard(TokenLayerClass?.prototype, "setTargets", original => function(ids, options) {
    if (!isGM() && options?.mode !== "release") ids=Array.from(ids).filter(id=>!creatureFor(this.get(id)?.document));
    return original.call(this,ids,options);
  });
}
