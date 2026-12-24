import { installEntityDoubleClick } from "./entity-interaction.mjs";
import { radiusInPixels, tokenCenter, insideCircle, withinCreatureReach, clampVector, registerRangeProvider, toggleCreatureRadii, creatureRadiiVisible } from "./creature-ranges.mjs";

const ID = "true-eldritch-horror-entities";
const TITLE = "Woods Fingers";
const LABEL = "Eldritch.WoodsFingers";
const REACH = 4;
const WINDUP = 1450;
const IMPACT = WINDUP + 130;
const RECOVER = IMPACT + 90;
const STRIKE_DURATION = RECOVER + 510;
const RETRACT_DURATION = 420;
const AMBUSH_INTERVAL = 100;
const AUDIO_ROOT = `modules/${ID}/assets`;
const SOUNDS = {
  creak: { file: "woods-fingers-creak.wav", volume: 0.78, late: 550 },
  swish: { file: "woods-fingers-swish.wav", volume: 0.57, late: 130 },
  impact: { file: "woods-fingers-impact.mp3", volume: 0.78, late: 200 }
};
const ORIGIN = Object.freeze({ x: 0, y: 0 });
const instances = new Map();
const pendingAmbushes = new Set();
const pendingSevers = new Set();
let nextAmbushCheck = 0;
let visualScene;
let art;
let artRequest;
let panel;
let pointPicker;
let releasePicker;
let selectedPoint;

const now = () => game.time.serverTime ?? Date.now();
const stateOf = token => token?.flags?.[ID]?.woodsFingers;
const reachOf = state => Number.isFinite(Number(state?.reach)) && Number(state.reach) > 0 ? Math.min(50, Math.max(0.5, Number(state.reach))) : REACH;
registerRangeProvider("woods-fingers", token => { const state = stateOf(token); return state ? { reach: reachOf(state), color: 0xe79b73 } : null; });
const localize = key => game.i18n.localize(`${LABEL}.${key}`);
const interpolate = (from, to, p) => ({ x: from.x + (to.x - from.x) * p, y: from.y + (to.y - from.y) * p });
const ease = p => p * p * (3 - 2 * p);

function motionProgress(motion) {
  if (!motion?.duration || Date.now() >= motion.finishesAt) return 1;
  return Math.clamp((now() - motion.start) / motion.duration, 0, 1);
}

function currentVector(state, progress = motionProgress(state.motion)) {
  const { motion } = state;
  if (!motion) return ORIGIN;
  if (motion.mode !== "strike") return interpolate(motion.from, motion.to, ease(progress));
  const elapsed = progress * motion.duration;
  const windup = interpolate(ORIGIN, motion.to, 0.24);
  if (elapsed < WINDUP && progress < 1) return interpolate(motion.from, windup, ease(elapsed / WINDUP));
  if (elapsed < IMPACT && progress < 1) {
    return interpolate(windup, motion.to, 1 - (1 - (elapsed - WINDUP) / (IMPACT - WINDUP)) ** 3);
  }
  if (progress === 1) return ORIGIN;
  if (elapsed < RECOVER || motion.targetId) return motion.to;
  return interpolate(motion.to, ORIGIN, ease((elapsed - RECOVER) / (motion.duration - RECOVER)));
}

async function loadArt() {
  const root = `modules/${ID}/assets`;
  const response = await fetch(`${root}/woods-fingers.json`);
  if (!response.ok) return null;
  const paths = await response.json();
  const parts = ["shadow", "shaft", "tip"];
  if (!parts.every(part => typeof paths[part] === "string" && paths[part])) return null;
  const textures = await Promise.all(parts.map(part => PIXI.Assets.load(`${root}/${paths[part]}`)));
  return Object.fromEntries(parts.map((part, index) => [part, textures[index]]));
}

function shape(texture) {
  return texture ? new PIXI.Sprite(texture) : new PIXI.Graphics();
}

function buildReleaseButton(token) {
  const button = new PIXI.Graphics();
  button.name = `${TITLE} release · ${token.id}`;
  button.visible = false;
  button.eventMode = "static";
  button.cursor = "pointer";
  const label = new PIXI.Text(localize("Release"), {
    fontFamily: "sans-serif", fontSize: 13, fontWeight: "600", fill: 0xf3ddad
  });
  label.anchor.set(0.5);
  label.eventMode = "none";
  const width = Math.ceil(label.width) + 22;
  button.hitArea = new PIXI.Rectangle(-width / 2, -13, width, 26);
  button.lineStyle(1, 0xb49765).beginFill(0x211c16, 0.96)
    .drawRoundedRect(-width / 2, -13, width, 26, 6).endFill();
  button.addChild(label);
  return canvas.interface.addChild(button);
}

function buildVisual(token) {
  const shadow = shape(art?.shadow);
  shadow.name = `${TITLE} shadow · ${token.id}`;
  shadow.eventMode = "none";
  shadow.sortLayer = canvas.primary.background?.sortLayer ?? 0;
  shadow.sort = (canvas.primary.background?.sort ?? 0) + 0.03;
  const arm = new PIXI.Container();
  arm.name = `${TITLE} · ${token.id}`;
  arm.eventMode = "none";
  arm.sortLayer = canvas.primary.constructor.SORT_LAYERS.TOKENS + 1;
  const spine = Array.from({ length: 10 }, () => new PIXI.Point());
  const shaft = arm.addChild(art ? new PIXI.SimpleRope(art.shaft, spine) : new PIXI.Graphics());
  const tip = arm.addChild(shape(art?.tip));
  const grid = token.parent.grid.size;
  const badge = PIXI.Sprite.from("icons/svg/daze.svg");
  badge.name = `${TITLE} stun · ${token.id}`;
  badge.eventMode = "none";
  badge.visible = false;
  badge.anchor.set(0.5);
  badge.width = badge.height = grid * 0.29;
  badge.sortLayer = arm.sortLayer + 1;
  if (art) {
    shadow.anchor.set(0.5);
    shadow.width = grid * 0.72;
    shadow.height = shadow.width * art.shadow.height / art.shadow.width;
    tip.anchor.set(1, 0.5);
  } else {
    for (const [radius, opacity] of [[0.35, 0.12], [0.29, 0.20], [0.22, 0.36]]) {
      shadow.beginFill(0x040608, opacity)
        .drawEllipse(-grid * 0.025, grid * 0.015, grid * radius, grid * radius * 0.57).endFill();
    }
  }
  canvas.primary.addChild(shadow, arm, badge);
  const releaseButton = game.user.isGM ? buildReleaseButton(token) : null;
  canvas.primary.sortDirty = true;
  return { arm, shadow, shaft, tip, spine, badge, releaseButton };
}

function armElevation(token, x, y, vector, margin) {
  let elevation = token.elevation;
  const left = Math.min(x, x + vector.x) - margin;
  const right = Math.max(x, x + vector.x) + margin;
  const top = Math.min(y, y + vector.y) - margin;
  const bottom = Math.max(y, y + vector.y) + margin;
  for (const target of canvas.tokens.placeables) {
    const mesh = target.mesh;
    if (!mesh?.visible || !(mesh.elevation > elevation) || target.document.level !== token.level) continue;
    const bounds = target.bounds;
    if (bounds.right >= left && bounds.left <= right && bounds.bottom >= top && bounds.top <= bottom) {
      elevation = mesh.elevation;
    }
  }
  return elevation;
}

function updateVisual(token, visual) {
  const state = stateOf(token);
  const progress = motionProgress(state.motion);
  const vector = clampVector(currentVector(state, progress), radiusInPixels(token, reachOf(state)));
  const { arm, shadow, shaft, tip, spine, badge, releaseButton } = visual;
  const grid = token.parent.grid.size;
  const { x, y } = tokenCenter(token);
  updateStrikeSound(state.motion, visual);
  const held = state.motion?.mode === "grip" && token.parent.tokens.get(state.motion.targetId);
  badge.visible = Boolean(held?.object?.isVisible);
  if (badge.visible) {
    const bounds = held.object.bounds;
    badge.position.set(bounds.x + bounds.width / 2, bounds.top - badge.height * 0.55);
    if (badge.elevation !== held.elevation) {
      badge.elevation = held.elevation;
      canvas.primary.sortDirty = true;
    }
  }
  if (releaseButton) {
    releaseButton.visible = Boolean(held?.object);
    if (releaseButton.visible) {
      const bounds = held.object.bounds;
      const scale = 1 / canvas.stage.scale.x;
      releaseButton.position.set(bounds.x + bounds.width / 2, bounds.bottom + 18 * scale);
      releaseButton.scale.set(scale);
    }
  }
  shadow.position.set(x, y);
  if (shadow.elevation !== token.elevation) {
    shadow.elevation = token.elevation;
    canvas.primary.sortDirty = true;
  }
  const length = Math.hypot(vector.x, vector.y);
  const emergence = ease(Math.min(length / (grid * 0.32), 1));
  shadow.alpha = 0.45 + emergence * 0.25;
  arm.visible = length > 0;
  if (!arm.visible) return;

  const thickness = grid * 0.115 * (0.45 + emergence * 0.55);
  const tipWidth = Math.min(length, grid * 0.37);
  const shaftLength = length - tipWidth * 0.79;
  const elapsed = progress * (state.motion?.duration ?? 0);
  const straightness = state.motion?.mode === "grip" ? 1 : state.motion?.mode === "strike"
    ? ease(Math.clamp((elapsed - WINDUP) / (IMPACT - WINDUP), 0, 1))
    : 0;
  const bend = Math.min(length * 0.34, grid * 0.30)
    * (1 - ease(Math.min(length / (grid * 2.4), 1))) * (1 - straightness);
  arm.position.set(x, y);
  const elevation = armElevation(token, x, y, vector, bend + thickness);
  if (arm.elevation !== elevation) {
    arm.elevation = elevation;
    canvas.primary.sortDirty = true;
  }
  arm.rotation = Math.atan2(vector.y, vector.x);
  arm.alpha = emergence * 0.94;
  if (visual.drawnLength === length && visual.bend === bend) return;
  visual.drawnLength = length;
  visual.bend = bend;
  tip.position.set(length, 0);
  tip.rotation = Math.atan2(-4 * bend, length);

  const scale = art ? thickness / art.shaft.height : 1;
  for (const [index, point] of spine.entries()) {
    const x = shaftLength * index / (spine.length - 1);
    const fraction = x / length;
    point.set(x / scale, 4 * bend * fraction * (1 - fraction) / scale);
  }

  if (art) {
    shaft.scale.set(scale);
    tip.width = tipWidth;
    tip.height = tipWidth * art.tip.height / art.tip.width;
    return;
  }
  shaft.clear().lineStyle(thickness, 0x201c1a).moveTo(0, 0);
  for (const point of spine) shaft.lineTo(point.x, point.y);
  shaft.lineStyle(thickness * 0.18, 0x6d5f55, 0.52).moveTo(0, -thickness * 0.22);
  for (const point of spine) shaft.lineTo(point.x, point.y - thickness * 0.22);
  tip.pivot.x = tipWidth * 0.88;
  tip.clear().beginFill(0x292625)
    .drawPolygon([-tipWidth*0.20,-thickness*0.42,tipWidth*0.21,-thickness*0.48,
      tipWidth*0.88,-thickness*0.02,tipWidth*0.27,thickness*0.31,-tipWidth*0.20,thickness*0.27]).endFill();
  tip.lineStyle(Math.max(1, grid*0.012), 0x81796e, 0.71)
    .moveTo(tipWidth*0.13,-thickness*0.34).lineTo(tipWidth*0.83,-thickness*0.05);
}

function tick() {
  const scene = canvas.scene;
  const time = performance.now();
  const checkAmbushes = time >= nextAmbushCheck && game.users.activeGM?.id === game.user.id;
  if (checkAmbushes) nextAmbushCheck = time + AMBUSH_INTERVAL;
  for (const [id, visual] of instances) {
    const token = scene?.tokens.get(id);
    if (!token) continue;
    updateVisual(token, visual);
    if (checkAmbushes) checkAmbush(token);
  }
}

function updateStrikeSound(motion, visual) {
  if (game.audio.locked || (motion?.mode !== "strike" && motion?.mode !== "grip")) return;
  const elapsed = Math.max(0, now() - motion.start);
  const cue = motion.mode === "grip" ? "impact" : elapsed < WINDUP ? "creak" : "swish";
  const offset = elapsed - (cue === "swish" ? WINDUP : 0);
  const key = `${motion.start}/${cue}`;
  const { file, volume, late } = SOUNDS[cue];
  if (visual.audioCue === key || offset > late) return;
  visual.audioCue = key;
  void game.audio.play(`${AUDIO_ROOT}/${file}`, {
    context: game.audio.environment, volume, offset: offset / 1000
  }).catch(error => console.warn(`${TITLE} audio`, error));
}

function destroyVisual({ shadow, arm, badge, releaseButton }) {
  for (const object of [shadow, arm, badge, releaseButton]) {
    if (object && !object.destroyed) object.destroy({ children: true });
  }
}

function useVisualScene(scene) {
  if (visualScene === scene) return;
  for (const visual of instances.values()) destroyVisual(visual);
  instances.clear();
  canvas.app?.ticker.remove(tick);
  nextAmbushCheck = 0;
  visualScene = scene;
}

function syncToken(token) {
  if (!canvas.ready || token.parent !== canvas.scene) return;
  useVisualScene(token.parent);
  const wanted = canvas.scene.tokens.has(token.id) && stateOf(token)
    && canvas.level.id === token.level && (!token.hidden || game.user.isGM);
  const current = instances.get(token.id);
  if (wanted && !current) {
    if (!instances.size) canvas.app.ticker.add(tick);
    const visual = buildVisual(token);
    instances.set(token.id, visual);
    updateVisual(token, visual);
  } else if (current && !wanted) {
    destroyVisual(current);
    instances.delete(token.id);
    if (!instances.size) canvas.app.ticker.remove(tick);
  }
}

function clear() {
  pointPicker?.abort();
  releasePicker?.abort();
  selectedPoint = null;
  useVisualScene(null);
}

function bindReleasePicker() {
  if (!game.user.isGM) return;
  releasePicker?.abort();
  releasePicker = new AbortController();
  canvas.app.view.addEventListener("pointerdown", event => {
    if (event.button !== 0 || (pointPicker && !pointPicker.signal.aborted)) return;
    const screen = new PIXI.Point();
    canvas.app.renderer.events.mapPositionToPoint(screen, event.clientX, event.clientY);
    for (const [id, { releaseButton }] of instances) {
      if (!releaseButton?.visible) continue;
      const local = releaseButton.toLocal(screen);
      if (!releaseButton.hitArea.contains(local.x, local.y)) continue;
      const token = canvas.scene?.tokens.get(id);
      const grip = gripOf(token);
      if (!grip) continue;
      event.preventDefault();
      event.stopImmediatePropagation();
      void severGrip(token, grip).catch(error => console.error(`${TITLE} release`, error));
      break;
    }
  }, { capture: true, signal: releasePicker.signal });
}

function pickPoint(callback) {
  pointPicker?.abort();
  pointPicker = new AbortController();
  const { signal } = pointPicker;
  const board = canvas.app.view;
  ui.notifications.info(localize("ClickMap"));
  const cancel = () => pointPicker.abort();
  document.addEventListener("keydown", event => { if (event.key === "Escape") cancel(); }, { signal });
  board.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const screen = new PIXI.Point();
    canvas.app.renderer.events.mapPositionToPoint(screen, event.clientX, event.clientY);
    const point = canvas.stage.worldTransform.applyInverse(screen);
    cancel();
    if (canvas.dimensions.sceneRect.contains(point.x, point.y)) callback({ x: point.x, y: point.y });
  }, { signal, capture: true });
}

async function spawnAt(point) {
  if (!game.user.isGM || !canvas.ready) return;
  const scene = canvas.scene;
  let actor = game.actors.find(actor => actor.flags[ID]?.woodsFingers === true);
  if (!actor) {
    const types = game.documentTypes.Actor;
    actor = await Actor.create({
      name: TITLE, type: types.includes("npc") ? "npc" : types[0],
      img: "icons/svg/mystery-man.svg", flags: { [ID]: { woodsFingers: true } }
    });
  }
  if (canvas.scene !== scene) return;
  const size = scene.grid.size;
  const [token] = await scene.createEmbeddedDocuments("Token", [{
    name: TITLE, actorId: actor.id, x: Math.round(point.x - size / 2), y: Math.round(point.y - size / 2),
    width: 1, height: 1, level: canvas.level.id, alpha: 0, displayName: CONST.TOKEN_DISPLAY_MODES.NONE,
    displayBars: CONST.TOKEN_DISPLAY_MODES.NONE, sight: { enabled: false },
    flags: { [ID]: { woodsFingers: { reach: REACH } } }
  }]);
  return token;
}

function setMotion(token, reach, mode, from, to, duration, { armed = false, spent = [], targetId = null } = {}) {
  return token.setFlag(ID, "woodsFingers", {
    reach, armed, spent, motion: { mode, from, to, duration, targetId, start: now(), finishesAt: Date.now() + duration }
  });
}

function reachInPixels(token, reach) { return radiusInPixels(token, reach); }
function eligibleWithinReach(token, target, reach) {
  return isTarget(token, target) && withinCreatureReach(token, tokenCenter(target), reach);
}

function isTarget(token, doc) {
  return doc && doc !== token && !doc.hidden && doc.level === token.level;
}

function distanceBetween(origin, point) {
  return Math.hypot(point.x - origin.x, point.y - origin.y);
}

function clearPath(token, origin, destination) {
  return distanceBetween(origin, destination) === 0 || !token.object.checkCollision(destination, { origin, type: "move" });
}

function findAmbushTarget(token, origin, reach, spent) {
  let nearest = reach;
  let chosen = null;
  for (const target of canvas.tokens.placeables) {
    const doc = target.document;
    if (!isTarget(token, doc) || spent.includes(doc.id)) continue;
    const destination = tokenCenter(doc);
    const distance = distanceBetween(origin, destination);
    if (!insideCircle(origin, destination, reach) || distance > nearest || (chosen && distance === nearest) || !clearPath(token, origin, destination)) continue;
    nearest = distance;
    chosen = doc;
  }
  return chosen;
}

async function stopAmbushMovement(target) {
  const { x, y, elevation } = target.toObject();
  const position = { x: Math.round(target.x), y: Math.round(target.y), elevation: target.elevation };
  if (position.x === x && position.y === y && position.elevation === elevation
    && target.movement?.state !== "pending") return;

  // Foundry stores a waypoint before its animation reaches it. A new move cancels the rest of that route.
  await target.move({ ...position, action: "displace" }, { animate: false });
}

async function advanceAmbush(token, state) {
  const { motion, armed = motion.mode === "ambush" } = state;
  const reach = reachOf(state);
  const origin = tokenCenter(token);
  const radius = reachInPixels(token, reach);
  const priorSpent = state.spent ?? [];
  const spent = priorSpent.filter(id => {
    const target = token.parent.tokens.get(id);
    return target && target.level === token.level && insideCircle(origin, tokenCenter(target), radius);
  });
  const progress = motionProgress(motion);
  const target = token.parent.tokens.get(motion.targetId);
  if (motion.mode === "strike" && motion.targetId && progress * motion.duration >= IMPACT) {
    const point = { x: origin.x + motion.to.x, y: origin.y + motion.to.y, elevation: target?.elevation };
    if (eligibleWithinReach(token, target, reach) && insideCircle(origin, point, radius) && target.object?.bounds.contains(point.x, point.y) && clearPath(token, origin, point)) {
      if (!spent.includes(target.id)) spent.push(target.id);
      return setMotion(token, reach, "grip", motion.to, motion.to, 0, { armed, spent, targetId: target.id });
    }
    return token.setFlag(ID, "woodsFingers", { spent, motion: { targetId: null } });
  }

  if (motion.mode === "grip" && !eligibleWithinReach(token, target, reach)) {
    return setMotion(token, reach, armed ? "ambush" : "hide", motion.to, ORIGIN, RETRACT_DURATION, { armed, spent });
  }
  if (armed && progress === 1 && (motion.mode === "ambush" || motion.mode === "strike")) {
    const target = findAmbushTarget(token, origin, radius, spent);
    if (target && eligibleWithinReach(token, target, reach)) {
      await stopAmbushMovement(target);
      if (token.parent !== canvas.scene || !token.parent.tokens.has(token.id)
        || stateOf(token)?.motion?.start !== motion.start || stateOf(token)?.motion?.mode !== motion.mode || reachOf(stateOf(token)) !== reach) return;
      if (!token.parent.tokens.has(target.id) || !isTarget(token, target)) return;
      const destination = tokenCenter(target);
      const currentOrigin = tokenCenter(token);
      if (!eligibleWithinReach(token, target, reach) || !clearPath(token, currentOrigin, destination)) return;
      return setMotion(token, reach, "strike", ORIGIN, { x: destination.x - currentOrigin.x, y: destination.y - currentOrigin.y },
        STRIKE_DURATION, { armed, spent, targetId: target.id });
    }
    if (motion.mode === "strike") return setMotion(token, reach, "ambush", ORIGIN, ORIGIN, 0, { armed, spent });
  }
  if (spent.length !== priorSpent.length) await token.setFlag(ID, "woodsFingers", { spent });
}

function checkAmbush(token) {
  const state = stateOf(token);
  if (!state?.motion || !token.object || pendingAmbushes.has(token)) return;
  const { mode, targetId } = state.motion;
  if (!state.armed && !state.spent?.length && mode !== "ambush" && mode !== "grip" && !targetId) return;
  pendingAmbushes.add(token);
  void advanceAmbush(token, state)
    .catch(error => console.error(`${TITLE} ambush`, error))
    .finally(() => pendingAmbushes.delete(token));
}

async function command(token, mode, reach) {
  const state = stateOf(token);
  if (!game.user.isGM || token?.parent !== canvas.scene || !state) return;
  if (mode === "sever" && state.motion?.mode !== "grip") return ui.notifications.warn(localize("NoGrip"));
  if (mode === "sever") return severGrip(token, gripOf(token));
  if (state.motion?.mode === "grip" && mode !== "hide" && mode !== "sever") return ui.notifications.warn(localize("AlreadyGripping"));
  reach = reachOf({ reach });
  const from = clampVector(currentVector(state), reachInPixels(token, reach));
  const spent = state.spent ?? [];
  const armed = mode === "ambush";
  let to = ORIGIN;
  let targetId = null;
  let duration = { extend: 1550, strike: STRIKE_DURATION, hide: RETRACT_DURATION,
    ambush: from.x || from.y ? RETRACT_DURATION : 0 }[mode];
  if (mode === "extend" || mode === "strike") {
    const selected = game.user.targets.size === 1 ? [...game.user.targets][0] : null;
    const target = selectedPoint ?? selected?.center;
    if (!target) return ui.notifications.warn(localize("NeedTarget"));
    const origin = tokenCenter(token);
    const vector = { x: target.x - origin.x, y: target.y - origin.y };
    const distance = Math.hypot(vector.x, vector.y);
    const grid = token.parent.grid;
    const limit = reachInPixels(token, reach);
    if (mode === "strike" && !insideCircle(origin, target, limit)) return ui.notifications.warn(localize("OutOfReach"));
    const scale = distance > limit ? limit / distance : 1;
    to = { x: vector.x * scale, y: vector.y * scale };
    if (mode === "extend") duration = Math.clamp(distance / grid.size * 450, 470, 3400);
    if (mode === "strike") {
      const victim = selectedPoint ? canvas.tokens.placeables.find(candidate =>
        isTarget(token, candidate.document) && candidate.bounds.contains(target.x, target.y)) : selected;
      if (isTarget(token, victim?.document)) {
        if (!eligibleWithinReach(token, victim.document, reach)) return ui.notifications.warn(localize("OutOfReach"));
        targetId = victim.id;
      }
      if (!clearPath(token, origin, target)) return ui.notifications.warn(localize("Blocked"));
    }
  }
  await setMotion(token, reach, mode, from, to, duration, { armed, spent, targetId });
}

async function applyReach(token, value) {
  const state = stateOf(token);
  if (!game.user.isGM || token?.parent !== canvas.scene || !state) return false;
  const reach = reachOf({ reach: value });
  const motion = state.motion;
  if (!motion) { await token.setFlag(ID, "woodsFingers", { reach }); return true; }
  const target = token.parent.tokens.get(motion.targetId);
  const radius = reachInPixels(token, reach);
  if (Math.hypot(motion.to?.x ?? 0, motion.to?.y ?? 0) > radius || (motion.targetId && !eligibleWithinReach(token, target, reach))) {
    const { armed = false, spent = [] } = state;
    await setMotion(token, reach, armed ? "ambush" : "hide", clampVector(currentVector(state), radius), ORIGIN, RETRACT_DURATION, { armed, spent });
  } else await token.setFlag(ID, "woodsFingers", { reach });
  return true;
}
function isStunned(token) {
  return token?.parent?.tokens?.some(source => {
    const motion = stateOf(source)?.motion;
    return motion?.mode === "grip" && motion.targetId === token.id && eligibleWithinReach(source, token, reachOf(stateOf(source)));
  }) ?? false;
}

function gripOf(token) {
  const motion = stateOf(token)?.motion;
  return motion?.mode === "grip" ? { start: motion.start, victim: motion.targetId } : null;
}

async function severGrip(token, expected) {
  if (!game.user.isGM || !token || !expected || pendingSevers.has(token)) return false;
  const grip = gripOf(token);
  if (!grip || grip.start !== expected.start || grip.victim !== expected.victim) return false;
  const { reach, armed = false, spent = [], motion } = stateOf(token);
  pendingSevers.add(token);
  try {
    await setMotion(token, reach, armed ? "ambush" : "hide", motion.to, ORIGIN, RETRACT_DURATION, { armed, spent });
    return true;
  } finally {
    pendingSevers.delete(token);
  }
}

Hooks.on("preMoveToken", token => {
  if (!isStunned(token)) return;
  ui.notifications.warn(localize("Stunned"));
  return false;
});

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const LIBRARY_TITLE = "Eldritch.Library.Title";
const WOODS_FINGERS = {
  id: "woods-fingers",
  name: TITLE,
  description: `${LABEL}.Description`,
  template: `modules/${ID}/templates/woods-fingers.hbs`,
  matches: token => Boolean(stateOf(token))
};
const monsters = [WOODS_FINGERS];
const creatureFor = token => monsters.find(monster => monster.matches(token));

class MonsterLibrary extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "eldritch-monster-library", window: { title: LIBRARY_TITLE }, position: { width: 385, height: "auto" },
    actions: {
      selectMonster: function (_event, target) {
        this.monster = monsters.find(monster => monster.id === target.dataset.monster);
        return this.render();
      },
      browse: function () {
        pointPicker?.abort();
        this.monster = null;
        return this.render();
      },
      toggleRanges: function () { toggleCreatureRadii(); return this.render(); },
      saveReach: async function () { const entity = canvas.scene?.tokens.get(this.element.querySelector("[name=entity]")?.value); const reach = this.element.querySelector("[name=reach]")?.valueAsNumber; await applyReach(entity, reach); return this.render(); },
      spawn: function () { pickPoint(async point => { this.selected = (await spawnAt(point))?.id; this.render(); }); },
      point: function () { pickPoint(point => { selectedPoint = point; ui.notifications.info(localize("PointSet")); }); },
      command: function (_event, target) {
        const current = this.element.querySelector("[name=entity]")?.value;
        const reach = this.element.querySelector("[name=reach]")?.valueAsNumber;
        this.selected = current;
        return command(canvas.scene?.tokens.get(current), target.dataset.mode, Math.clamp(reach || REACH, 0.5, 50));
      }
    }
  };
  static PARTS = {
    library: {
      template: `modules/${ID}/templates/monster-library.hbs`,
      templates: monsters.map(monster => monster.template)
    }
  };

  async _prepareContext() {
    if (!this.monster) return { monsters, rangesVisible: creatureRadiiVisible() };
    const entities = (canvas.scene?.tokens.contents ?? []).filter(token => this.monster.matches(token));
    const selected = entities.find(token => token.id === this.selected) ?? entities[0];
    return {
      monster: this.monster,
      entities: entities.map(token => ({ id: token.id, name: token.name, selected: token === selected })),
      reach: reachOf(stateOf(selected)), rangesVisible: creatureRadiiVisible(),
      units: canvas.scene?.grid.units
    };
  }

  async _onRender(context, options) {
    await super._onRender(context, options);
    this.element.querySelector("[name=entity]")?.addEventListener("change", event => {
      this.selected = event.currentTarget.value;
      this.element.querySelector("[name=reach]").value = reachOf(stateOf(canvas.scene.tokens.get(this.selected)));
    });
  }

  async _onClose(options) {
    pointPicker?.abort();
    this.monster = null;
    return super._onClose(options);
  }
}

function open() {
  if (!game.user.isGM) return;
  panel ??= new MonsterLibrary();
  return panel.render({ force: true });
}

function openEntity(id) {
  if (!game.user.isGM) return false;
  const monster = creatureFor(canvas.scene?.tokens.get(id));
  if (!monster) return false;
  pointPicker?.abort();
  panel ??= new MonsterLibrary();
  panel.monster = monster;
  panel.selected = id;
  panel.render({ force: true });
  return true;
}
// Setup runs after system token-class registration but before the scene builds its click callbacks.
Hooks.once("setup", () => {
  if (!installEntityDoubleClick(CONFIG.Token.objectClass, creatureFor, openEntity, () => game.user.isGM)) {
    console.warn("Eldritch Horror | Token double-click handler unavailable");
  }
});

Hooks.once("init", () => {
  game.settings.registerMenu(ID, "monsterLibrary", {
    name: LIBRARY_TITLE, label: LIBRARY_TITLE, icon: "fa-solid fa-book", type: MonsterLibrary, restricted: true
  });
  const module = game.modules.get(ID);
  game.keybindings.register(ID, "openLibrary", { name: LIBRARY_TITLE, editable: [], restricted: true, onDown: () => { if (!game.user.isGM) return false; open(); return true; } });
  game.keybindings.register(ID, "toggleRanges", { name: "Eldritch.Library.ToggleRanges", editable: [{ key: "KeyJ", modifiers: ["Shift"] }], restricted: true, onDown: toggleCreatureRadii });
  if (module) module.api = { open, isStunned, registerRangeProvider, toggleCreatureRadii, creatureLibrary: {
    id: ID, label: LIBRARY_TITLE,
    list: scene => (scene?.tokens.contents ?? []).filter(creatureFor).map(token => ({ id: token.id, name: token.name, img: token.texture?.src })),
    open,
    openEntity
  } };
});

Hooks.once("ready", () => {
  for (const { file } of Object.values(SOUNDS)) {
    const sound = game.audio.create({ src: `${AUDIO_ROOT}/${file}`, context: game.audio.environment });
    void sound.load().catch(error => console.warn(`${TITLE} audio`, error));
  }
});

Hooks.on("canvasReady", async () => {
  const scene = canvas.scene;
  artRequest ??= loadArt().catch(error => {
    console.warn("Woods Fingers artwork", error);
    return null;
  });
  art = await artRequest;
  if (scene === canvas.scene && canvas.ready) {
    useVisualScene(scene);
    bindReleasePicker();
    scene.tokens.forEach(syncToken);
  }
});
Hooks.on("canvasTearDown", clear);
for (const hook of ["createToken", "updateToken", "deleteToken"]) Hooks.on(hook, syncToken);
Hooks.on("targetToken", user => { if (user === game.user) selectedPoint = null; });

export { applyReach, command, advanceAmbush, eligibleWithinReach };
