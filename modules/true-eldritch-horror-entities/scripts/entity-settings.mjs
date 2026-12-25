// One serialized mutation stream per placed entity; settings and its animation have separate paths.
const tails = new WeakMap();
export function withEntityOperation(token, operation) {
  if (!token) return Promise.resolve(false);
  const previous = tails.get(token) ?? Promise.resolve();
  const result = previous.catch(() => {}).then(operation);
  tails.set(token, result);
  const clean = () => { if (tails.get(token) === result) tails.delete(token); };
  result.then(clean, clean);
  return result;
}
export function waitForEntity(token) { return tails.get(token)?.catch(() => {}) ?? Promise.resolve(); }
export const SETTING_FIELDS = ["reach", "innerReach", "waitOutside", "visibleWhileWaiting", "showSpawnShadow", "screenEffects"];
export function readSettingsForm(element) {
  return Object.fromEntries(SETTING_FIELDS.map(name => {
    const input = element.querySelector(`[name="${name}"]`);
    return [name, input?.type === "checkbox" ? input.checked : input?.valueAsNumber];
  }));
}
export function writeSettingsForm(element, settings) {
  for (const name of SETTING_FIELDS) {
    const input = element?.querySelector(`[name="${name}"]`);
    if (!input) continue;
    if (input.type === "checkbox") input.checked = settings[name];
    else input.value = settings[name];
  }
}
export function writeEntityFields(token, scope, patch) {
  return token.update(Object.fromEntries(Object.entries(patch).map(([key,value]) => [`flags.${scope}.woodsFingers.${key}`,value])));
}
