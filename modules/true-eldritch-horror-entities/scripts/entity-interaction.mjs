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
