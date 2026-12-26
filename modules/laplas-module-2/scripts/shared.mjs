export const ID = "laplas-module-2";
export const ROOT = `modules/${ID}`;

export function regionFlag(document, key) {
  return document?.flags?.[ID]?.[key] ?? document?.flags?.laplas?.[key];
}

