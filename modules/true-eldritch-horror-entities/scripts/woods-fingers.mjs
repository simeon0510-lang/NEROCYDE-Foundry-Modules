import {windowMenuControls,windowMenuActions} from "./window-controls.mjs";
import { readEncounter,playmatePhase } from "./playmate-logic.mjs";
import { filterCompendium,paginateCompendium } from "./compendium-pagination.mjs";
import { PLAYMATE, playmateContext, showPlaymateTargets, savePlaymateDefaults, previewPlaymateAudio, stopPlaymatePreview, isPlaymateStunned, clearPlaymate } from "./playmate.mjs";
import { previewScreenEffect, stopScreenPreview, refreshScreenEffects } from "./screen-effects.mjs";
import { BURROWER, burrowerMatches, burrowerContext, spawnBurrower, applyBurrowerSettings, claimBurrowerController, resetBurrower, setBurrowerPosition, previewBurrowerCue, stopBurrowerPreview, syncBurrowerPreviewVolume, readBurrowerForm, writeBurrowerForm, BURROWER_FIELDS, isBurrowerStunned, isBurrowerStopping, releaseBurrower, burrowerReleaseButtons } from "./burrower.mjs";
import { buildCreatureReleaseButton } from "./release-button.mjs";
import { isTargetExcluded, targetFilterOptions, setExcludedTargets, highlightTarget, clearTargetHighlight, hasSceneTargetFilter, targetFilterChanged } from "./target-filter.mjs";
import { BRAIZER, braizerMatches, braizerContext, spawnBraizer, applyBraizerSettings, resetBraizer, readBraizerForm, writeBraizerForm, BRAIZER_FIELDS, previewBraizerCue, stopBraizerPreview, syncBraizerPreviewVolume, claimBraizerController, braizerDiagnostic, isBraizerStunned, isBraizerStopping } from "./braizer.mjs";
import { CARRION, carrionMatches, carrionContext, spawnCarrion, applyCarrionSettings, readCarrionForm, writeCarrionForm, CARRION_FIELDS, previewCarrionCue, stopCarrionPreview, syncCarrionPreviewVolume, claimCarrionController } from "./carrion-witness.mjs";
import { DROWNED, drownedMatches, drownedContext, spawnDrowned, applyDrownedSettings, readDrownedForm, writeDrownedForm, DROWNED_FIELDS, isDrownedStunned, isDrownedStopping, drownedReleaseButtons, releaseDrownedStun, previewDrownedCue, stopDrownedPreview, syncDrownedPreviewVolume, claimDrownedController } from "./drowned.mjs";
import { makeUnifiedFinger, continuousSpine, continuousSilhouette } from "./finger-mesh.mjs";
import { withEntityOperation, waitForEntity, SETTING_FIELDS, readSettingsForm, writeSettingsForm, writeEntityFields } from "./entity-settings.mjs";
import { waitingVector, fingerBend } from "./finger-pose.mjs";
import { contactSettings, movementContact, waitingArtworkVisible, spawnShadowVisible, WOODS_STRIKE, woodsImpactAt, woodsImpactOccurred, woodsCueAt } from "./contact-zones.mjs";
import { installEntityDoubleClick, installEntitySelectionGuard } from "./entity-interaction.mjs";
import { radiusInPixels, tokenCenter, insideCircle, withinCreatureReach, clampVector, registerRangeProvider, toggleCreatureRadii, creatureRadiiVisible } from "./creature-ranges.mjs";

const ID = "true-eldritch-horror-entities";
const TITLE = "Woods Fingers";
const LABEL = "Eldritch.WoodsFingers";
const REACH = 4;
const {windup:WINDUP,impact:IMPACT,recover:RECOVER,duration:STRIKE_DURATION}=WOODS_STRIKE;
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
const queuedContacts = new Map();
const captureStops = new Set();
const pendingCaptures = new Map();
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
const settingsOf = state => contactSettings(state, REACH);
const reachOf = state => settingsOf(state).reach;
registerRangeProvider("woods-fingers", token => {
  const state = stateOf(token); if (!state) return null;
  const { reach, contactReach, waitOutside } = settingsOf(state);
  return { zones: [...(waitOutside && contactReach < reach ? [{ reach, color: 0xe7b55a, kind: "warning" }] : []), { reach: contactReach, color: 0xe65a65, kind: "contact" }] };
});
const localize = key => game.i18n.localize(`${LABEL}.${key}`);
const interpolate = (from, to, p) => ({ x: from.x + (to.x - from.x) * p, y: from.y + (to.y - from.y) * p });
const ease = p => p * p * (3 - 2 * p);

function motionProgress(motion) {
  if (!motion?.duration) return 1;
  if (!Number.isFinite(motion.start)) return Date.now()>=motion.finishesAt?1:0;
  return Math.clamp((now() - motion.start) / motion.duration, 0, 1);
}

function currentVector(state, progress = motionProgress(state.motion)) {
  const { motion } = state;
  if (!motion) return ORIGIN;
  if (motion.mode !== "strike" && motion.mode !== "capture") return interpolate(motion.from, motion.to, ease(progress));
  const elapsed = progress * motion.duration;
  const windup = interpolate(ORIGIN, motion.to, 0.24);
  if (elapsed < WINDUP && progress < 1) return interpolate(motion.from, windup, ease(elapsed / WINDUP));
  if (elapsed < IMPACT && progress < 1) {
    return interpolate(windup, motion.to, 1 - (1 - (elapsed - WINDUP) / (IMPACT - WINDUP)) ** 3);
  }
  if (progress === 1) return motion.mode === "capture" ? motion.to : ORIGIN;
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
  const [shadow, shaft, tip] = textures;
  try { return { shadow, ...(makeUnifiedFinger(shaft, tip) ?? {}) }; }
  catch (error) { console.warn(`${TITLE} continuous artwork`, error); return { shadow }; }
}

function shape(texture) {
  return texture ? new PIXI.Sprite(texture) : new PIXI.Graphics();
}

function buildVisual(token) {
  const shadow = shape(art?.shadow);
  shadow.name = `${TITLE} shadow Р В Р’В Р вЂ™Р’В Р В РІР‚в„ўР вЂ™Р’В Р В Р’В Р Р†Р вЂљРІвЂћСћР В РІР‚в„ўР вЂ™Р’В Р В Р’В Р вЂ™Р’В Р В Р’В Р Р†Р вЂљР’В Р В Р’В Р вЂ™Р’В Р В Р вЂ Р В РІР‚С™Р РЋРІвЂћСћР В Р’В Р В РІР‚В Р В Р вЂ Р В РІР‚С™Р РЋРІР‚С”Р В Р Р‹Р РЋРІР‚С”Р В Р’В Р вЂ™Р’В Р В РІР‚в„ўР вЂ™Р’В Р В Р’В Р В РІР‚В Р В Р’В Р Р†Р вЂљРЎв„ўР В Р вЂ Р Р†Р вЂљРЎвЂєР РЋРЎвЂєР В Р’В Р вЂ™Р’В Р В Р вЂ Р В РІР‚С™Р Р†РІР‚С›РЎС›Р В Р’В Р Р†Р вЂљРІвЂћСћР В РІР‚в„ўР вЂ™Р’В· ${token.id}`;
  shadow.eventMode = "none";
  shadow.visible = false;
  shadow.sortLayer = canvas.primary.background?.sortLayer ?? 0;
  shadow.sort = (canvas.primary.background?.sort ?? 0) + 0.03;
  const arm = new PIXI.Container();
  arm.name = `${TITLE} Р В Р’В Р вЂ™Р’В Р В РІР‚в„ўР вЂ™Р’В Р В Р’В Р Р†Р вЂљРІвЂћСћР В РІР‚в„ўР вЂ™Р’В Р В Р’В Р вЂ™Р’В Р В Р’В Р Р†Р вЂљР’В Р В Р’В Р вЂ™Р’В Р В Р вЂ Р В РІР‚С™Р РЋРІвЂћСћР В Р’В Р В РІР‚В Р В Р вЂ Р В РІР‚С™Р РЋРІР‚С”Р В Р Р‹Р РЋРІР‚С”Р В Р’В Р вЂ™Р’В Р В РІР‚в„ўР вЂ™Р’В Р В Р’В Р В РІР‚В Р В Р’В Р Р†Р вЂљРЎв„ўР В Р вЂ Р Р†Р вЂљРЎвЂєР РЋРЎвЂєР В Р’В Р вЂ™Р’В Р В Р вЂ Р В РІР‚С™Р Р†РІР‚С›РЎС›Р В Р’В Р Р†Р вЂљРІвЂћСћР В РІР‚в„ўР вЂ™Р’В· ${token.id}`;
  arm.eventMode = "none";
  arm.sortLayer = canvas.primary.constructor.SORT_LAYERS.TOKENS + 1;
  const spine = Array.from({ length: 49 }, () => new PIXI.Point());
  const shaft = arm.addChild(art?.finger ? new PIXI.SimpleRope(art.finger, spine) : new PIXI.Graphics());
  const grid = token.parent.grid.size;
  const badge = PIXI.Sprite.from("icons/svg/daze.svg");
  badge.name = `${TITLE} stun Р В Р’В Р вЂ™Р’В Р В РІР‚в„ўР вЂ™Р’В Р В Р’В Р Р†Р вЂљРІвЂћСћР В РІР‚в„ўР вЂ™Р’В Р В Р’В Р вЂ™Р’В Р В Р’В Р Р†Р вЂљР’В Р В Р’В Р вЂ™Р’В Р В Р вЂ Р В РІР‚С™Р РЋРІвЂћСћР В Р’В Р В РІР‚В Р В Р вЂ Р В РІР‚С™Р РЋРІР‚С”Р В Р Р‹Р РЋРІР‚С”Р В Р’В Р вЂ™Р’В Р В РІР‚в„ўР вЂ™Р’В Р В Р’В Р В РІР‚В Р В Р’В Р Р†Р вЂљРЎв„ўР В Р вЂ Р Р†Р вЂљРЎвЂєР РЋРЎвЂєР В Р’В Р вЂ™Р’В Р В Р вЂ Р В РІР‚С™Р Р†РІР‚С›РЎС›Р В Р’В Р Р†Р вЂљРІвЂћСћР В РІР‚в„ўР вЂ™Р’В· ${token.id}`;
  badge.eventMode = "none";
  badge.visible = false;
  badge.anchor.set(0.5);
  badge.width = badge.height = grid * 0.29;
  badge.sortLayer = arm.sortLayer + 1;
  if (art?.shadow) {
    shadow.anchor.set(0.5);
    shadow.width = grid * 0.72;
    shadow.height = shadow.width * art.shadow.height / art.shadow.width;
  } else {
    for (const [radius, opacity] of [[0.35, 0.12], [0.29, 0.20], [0.22, 0.36]]) {
      shadow.beginFill(0x040608, opacity)
        .drawEllipse(-grid * 0.025, grid * 0.015, grid * radius, grid * radius * 0.57).endFill();
    }
  }
  canvas.primary.addChild(shadow, arm, badge);
  const releaseButton = game.user.isGM ? buildCreatureReleaseButton(token,TITLE,localize("Release")) : null;
  canvas.primary.sortDirty = true;
  return { arm, shadow, shaft, spine, badge, releaseButton };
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
  const { arm, shadow, shaft, spine, badge, releaseButton } = visual;
  const grid = token.parent.grid.size;
  const { x, y } = tokenCenter(token);
  syncStrikeImpact(token,state.motion,visual);
  const held = ["grip", "capture"].includes(state.motion?.mode) && token.parent.tokens.get(state.motion.targetId);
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
  const visibleDuringWatch = waitingArtworkVisible(state);
  shadow.visible = spawnShadowVisible(state,token.hidden);
  if (!visibleDuringWatch) { arm.visible = false; badge.visible = false; if (releaseButton) releaseButton.visible = false; return; }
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
  const tipWidth = Math.min(length * 0.65, grid * 0.37);
  const elapsed = progress * (state.motion?.duration ?? 0);
  const bend = fingerBend(state.motion?.mode, length, grid, elapsed, WINDUP, IMPACT);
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
  const scale = art?.finger ? thickness / art.finger.height : 1;
  const points = continuousSpine(length, bend, tipWidth, art?.seamU ?? 0.75, spine.length);
  for (const [i, point] of spine.entries()) point.set(points[i].x / scale, points[i].y / scale);
  if (art?.finger) { shaft.scale.set(scale); return; }
  shaft.clear().beginFill(0x292625).drawPolygon(continuousSilhouette(points, thickness)).endFill();
  shaft.lineStyle(Math.max(1, thickness * 0.18), 0x81796e, 0.55).moveTo(points[0].x, points[0].y-thickness*0.22);
  for (const point of points.slice(1)) shaft.lineTo(point.x,point.y-thickness*0.22);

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

export function syncStrikeImpact(token,motion,visual,at=now()){
  const target=motion?.targetId&&token?.parent?.tokens?.get(motion.targetId);
  const targetValid=target&&!target.hidden&&!isTargetExcluded(token,target);
  const ready=targetValid&&woodsImpactOccurred(motion,at);
  const stamp=woodsImpactAt(motion)??motion?.start;
  const impactKey=ready?String(stamp):null;
  if(visual.screenImpactKey!==impactKey){visual.screenImpactKey=impactKey;refreshScreenEffects();}
  if(game.audio.locked)return;
  const entry=woodsCueAt(motion,at);if(!entry||entry.cue==="impact"&&!targetValid)return;
  const {cue,stamp:cueStamp,offset}=entry,{file,volume,late}=SOUNDS[cue],key=cueStamp+"/"+cue;
  if(visual.audioCue===key||offset>late)return;
  visual.audioCue=key;
  void game.audio.play(AUDIO_ROOT+"/"+file,{context:game.audio.environment,volume,offset:offset/1000}).catch(error=>console.warn(TITLE+" audio",error));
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
  queuedContacts.clear(); pendingCaptures.clear(); captureStops.clear();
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
      void withEntityOperation(token, () => severGrip(token, grip)).catch(error => console.error(`${TITLE} release`, error));
      return;
    }
    for(const {source,target,button,enteredAt}of drownedReleaseButtons()){
      if(!button?.visible)continue;const local=button.toLocal(screen);if(!button.hitArea.contains(local.x,local.y))continue;
      event.preventDefault();event.stopImmediatePropagation();void releaseDrownedStun(source,target.id,enteredAt).catch(error=>console.error("The Drowned release",error));return;
    }
    for(const {source,target,button,heldAt}of burrowerReleaseButtons()){
      if(!button?.visible)continue;const local=button.toLocal(screen);if(!button.hitArea.contains(local.x,local.y))continue;
      event.preventDefault();event.stopImmediatePropagation();void releaseBurrower(source,target.id,heldAt).catch(error=>console.error("The Burrower release",error));return;
    }
  }, { capture: true, signal: releasePicker.signal });
}

function pickPoint(callback) {
  pointPicker?.abort();
  const scene=globalThis.canvas?.scene,board=canvas.app?.canvas??canvas.app?.view;
  if(!game.user.isGM||!canvas.ready||!scene||!board?.addEventListener)return false;
  pointPicker = new AbortController();
  const { signal } = pointPicker;
  panel?.setSaveStatus("ClickMap");
  const cancel = () => pointPicker.abort();
  document.addEventListener("keydown", event => { if (event.key === "Escape") cancel(); }, { signal });
  board.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;
    if(canvas.scene!==scene||!canvas.ready){cancel();return;}
    event.preventDefault();
    event.stopImmediatePropagation();
    const screen = new PIXI.Point();
    canvas.app.renderer.events.mapPositionToPoint(screen, event.clientX, event.clientY);
    const point = canvas.stage.worldTransform.applyInverse(screen);
    cancel();
    if (canvas.dimensions.sceneRect.contains(point.x, point.y)) void Promise.resolve().then(()=>callback({ x: point.x, y: point.y })).catch(error=>{console.warn("Eldritch Horror placement",error);panel?.setSaveStatus("SettingsFailed");});
  }, { signal, capture: true });
}

export async function spawnAt(point) {
  if (!game.user.isGM || !canvas.ready) return;
  const scene = canvas.scene;
  // Actorless tokens avoid assumptions about third-party game systems' Actor types or required fields.
  if (canvas.scene !== scene) return;
  const size = scene.grid.size;
  const [token] = await scene.createEmbeddedDocuments("Token", [{
    name: TITLE, actorId: null, texture: { src: "icons/svg/mystery-man.svg" }, x: Math.round(point.x - size / 2), y: Math.round(point.y - size / 2),
    width: 1, height: 1, level: canvas.level.id, alpha: 0, displayName: CONST.TOKEN_DISPLAY_MODES.NONE,
    displayBars: CONST.TOKEN_DISPLAY_MODES.NONE, sight: { enabled: false },
    flags: { [ID]: { woodsFingers: { reach: REACH, innerReach: REACH / 2, waitOutside: true, visibleWhileWaiting: true, showSpawnShadow: false, screenEffects: true } } }
  }]);
  return token;
}

function setMotion(token, reach, mode, from, to, duration, { armed = false, spent = [], targetId = null, capturePoint = null, settings = {}, impactAt = null } = {}) {
  // Animation never rewrites radius/visibility. Only a settings operation supplies those fields.
  const start=now(),hitAt=Number.isFinite(impactAt)?impactAt:["capture","strike"].includes(mode)?start+IMPACT:null;
  return writeEntityFields(token, ID, {
    ...settings, armed, spent, motion: { mode, from, to, duration, targetId, capturePoint, start, impactAt:hitAt, finishesAt: Date.now() + duration }
  });
}

function reachInPixels(token, reach) { return radiusInPixels(token, reach); }
function eligibleWithinReach(token, target, reach) {
  return isTarget(token, target) && withinCreatureReach(token, tokenCenter(target), reach);
}

function isTarget(token, doc) {
  return doc && doc !== token && !stateOf(doc) && !braizerMatches(doc) && !carrionMatches(doc) && !drownedMatches(doc) && !burrowerMatches(doc) && !doc.hidden && !isTargetExcluded(token,doc) && doc.level === token.level;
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
    if (!isTarget(token, doc) || spent.includes(doc.id) || isStunned(doc)) continue;
    const destination = tokenCenter(doc);
    const distance = distanceBetween(origin, destination);
    if (!insideCircle(origin, destination, reach) || distance > nearest || (chosen && distance === nearest) || !clearPath(token, origin, destination)) continue;
    nearest = distance;
    chosen = doc;
  }
  return chosen;
}

// Commit the immediate game stun first, then cancel the remaining token route at the contact point.
async function stopAmbushMovement(target, contact) {
  if (!target?.move) return;
  const docCenter = target.getCenterPoint();
  const position = { x: Math.round(target.x + contact.x - docCenter.x), y: Math.round(target.y + contact.y - docCenter.y), elevation: target.elevation };
  if (position.x === target.x && position.y === target.y && target.movement?.state !== "pending") return;
  captureStops.add(target);
  try { await target.move({ ...position, action: "displace" }, { animate: false }); }
  finally { captureStops.delete(target); }
}
function isArmed(state) { return Boolean(state?.armed ?? state?.motion?.mode === "ambush"); }
function canContact(source, target, point, state) {
  const { contactReach } = settingsOf(state);
  return isArmed(state) && !["grip", "capture"].includes(state?.motion?.mode) && isTarget(source, target)
    && !state.spent?.includes(target.id) && !isStunned(target)
    && withinCreatureReach(source, point, contactReach) && clearPath(source, tokenCenter(source), point);
}
async function beginCapture(source, target, contact, state, spent) {
  if (!canContact(source, target, contact, state)) return false;
  const { reach, contactReach } = settingsOf(state); const origin = tokenCenter(source);
  const radius = reachInPixels(source, contactReach);
  const vector = { x: contact.x-origin.x, y:contact.y-origin.y };
  const to = clampVector(vector, Math.max(radius * 0.99, radius - 1));
  contact = { x:origin.x+to.x, y:origin.y+to.y };
  pendingCaptures.set(target, source);
  try {
    await setMotion(source, reach, "capture", clampVector(currentVector(state), reachInPixels(source, reach)), to, STRIKE_DURATION, { armed: true, spent, targetId: target.id, capturePoint: contact });
    if (stateOf(source)?.motion?.mode === "capture" && stateOf(source)?.motion?.targetId === target.id && !isTargetExcluded(source,target)) await stopAmbushMovement(target, contact);
    return true;
  } finally { pendingCaptures.delete(target); }
}
async function advanceAmbush(token, state) {
  const { motion } = state; const armed = isArmed(state);
  const { reach, contactReach, waitOutside, visibleWhileWaiting } = settingsOf(state);
  const origin = tokenCenter(token), radius = reachInPixels(token, reach);
  const priorSpent = state.spent ?? [];
  const spent = priorSpent.filter(id => {
    const target = token.parent.tokens.get(id);
    return target && target.level === token.level && insideCircle(origin, tokenCenter(target), radius);
  });
  const progress = motionProgress(motion);
  const target = token.parent.tokens.get(motion.targetId);
  if(target&&isTargetExcluded(token,target)&&["capture","grip","strike"].includes(motion.mode)){
    return setMotion(token,reach,armed?"ambush":"hide",currentVector(state),ORIGIN,RETRACT_DURATION,{armed,spent,targetId:null});
  }
  if (motion.mode === "capture") {
    if (progress < 1) return;
    if (eligibleWithinReach(token, target, contactReach)) {
      const point = tokenCenter(target); const to = { x: point.x-origin.x, y: point.y-origin.y };
      return setMotion(token, reach, "grip", to, to, 0, { armed, spent: [...new Set([...spent, target.id])], targetId: target.id, impactAt:woodsImpactAt(motion) });
    }
    return setMotion(token, reach, armed ? "ambush" : "hide", motion.to, ORIGIN, RETRACT_DURATION, { armed, spent });
  }
  // Manual (not armed) strikes keep their prior natural impact behavior within the full outer radius.
  if (!armed && motion.mode === "strike" && motion.targetId && progress * motion.duration >= IMPACT) {
    const point = { x: origin.x + motion.to.x, y: origin.y + motion.to.y, elevation: target?.elevation };
    if (eligibleWithinReach(token, target, reach) && insideCircle(origin, point, radius) && target.object?.bounds.contains(point.x, point.y) && clearPath(token, origin, point)) {
      if (!spent.includes(target.id)) spent.push(target.id);
      return setMotion(token, reach, "grip", motion.to, motion.to, 0, { armed, spent, targetId: target.id, impactAt:woodsImpactAt(motion) });
    }
    return writeEntityFields(token, ID, { spent, "motion.targetId": null });
  }
  if (motion.mode === "grip") {
    if (!eligibleWithinReach(token, target, reach)) return setMotion(token, reach, armed ? "ambush" : "hide", motion.to, ORIGIN, RETRACT_DURATION, { armed, spent });
    return;
  }
  if (armed) {
    const queued = queuedContacts.get(token); queuedContacts.delete(token);
    const incoming = queued && token.parent.tokens.get(queued.id);
    if (incoming && canContact(token, incoming, queued.point, { ...state, spent })) {
      return beginCapture(token, incoming, queued.point, { ...state, spent }, spent);
    }
    const immediate = findAmbushTarget(token, origin, reachInPixels(token, contactReach), spent);
    if (immediate && canContact(token, immediate, tokenCenter(immediate), { ...state, spent })) {
      return beginCapture(token, immediate, tokenCenter(immediate), { ...state, spent }, spent);
    }
    const warning = waitOutside ? findAmbushTarget(token, origin, radius, spent) : null;
    if (warning) {
      const point = tokenCenter(warning), to = waitingVector({ x: point.x-origin.x, y: point.y-origin.y }, token.parent.grid.size);
      const following = distanceBetween(motion.to, to) > (visibleWhileWaiting ? Math.max(2, token.parent.grid.size * 0.04) : 2);
      if (motion.mode !== "watch" || (following && (!visibleWhileWaiting || progress === 1))) {
        return setMotion(token, reach, "watch", currentVector(state), to, visibleWhileWaiting ? 650 : 120, { armed, spent });
      }
    } else if (motion.mode !== "ambush" || (progress === 1 && (motion.to.x || motion.to.y))) {
      return setMotion(token, reach, "ambush", currentVector(state), ORIGIN, RETRACT_DURATION, { armed, spent });
    }
  }
  if (spent.length !== priorSpent.length) await writeEntityFields(token, ID, { spent });
}
function checkAmbush(token) {
  const state = stateOf(token);
  if (!state?.motion || !token.object || pendingAmbushes.has(token)) return;
  const { mode, targetId } = state.motion;
  if (!isArmed(state) && !state.spent?.length && mode !== "grip" && !targetId) return;
  pendingAmbushes.add(token);
  void withEntityOperation(token, () => { const fresh = stateOf(token); if (fresh?.motion && token.parent === canvas.scene) return advanceAmbush(token, fresh); }).catch(error => console.error(`${TITLE} ambush`, error)).finally(() => {
    pendingAmbushes.delete(token);
    if (queuedContacts.has(token) && isArmed(stateOf(token)) && !["capture","grip"].includes(stateOf(token)?.motion?.mode)) checkAmbush(token);
    else if (queuedContacts.has(token)) queuedContacts.delete(token);
  });
}
function queueMovementContact(target, movement) {
  if (game.users.activeGM?.id !== game.user.id || target.parent !== canvas.scene || captureStops.has(target) || isStunned(target)) return;
  const waypoints = [movement?.origin, ...(movement?.passed?.waypoints ?? [])].filter(Boolean);
  for (const source of canvas.scene.tokens.contents) {
    const state = stateOf(source);
    if (!source.object || !isArmed(state) || !isTarget(source, target) || ["capture", "grip"].includes(state.motion?.mode) || state.spent?.includes(target.id)) continue;
    const positions = waypoints.map(waypoint => ({ point: target.getCenterPoint(waypoint), sameLevel: (waypoint.level ?? target.level) === source.level,
      teleport: CONFIG.Token.movement.actions[waypoint.action]?.teleport === true }));
    const point = movementContact(tokenCenter(source), reachInPixels(source, settingsOf(state).contactReach), positions);
    if (point && canContact(source, target, point, state)) {
      if (!queuedContacts.has(source)) queuedContacts.set(source, { id: target.id, point });
      checkAmbush(source);
    }
  }
}
Hooks.on("moveToken", queueMovementContact);

async function command(token, mode, reach) {
  return withEntityOperation(token, () => runCommand(token, mode, reach));
}
async function runCommand(token, mode, reach) {
  const state = stateOf(token);
  if (!game.user.isGM || token?.parent !== canvas.scene || !state) return;
  if (mode === "sever" && !["grip", "capture"].includes(state.motion?.mode)) return panel?.setSaveStatus("NoGrip");
  if (mode === "sever") return severGrip(token, gripOf(token));
  if (["grip", "capture"].includes(state.motion?.mode) && mode !== "hide" && mode !== "sever") return panel?.setSaveStatus("AlreadyGripping");
  reach = readReachForCommand(state, reach);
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
    if (!target) return panel?.setSaveStatus("NeedTarget");
    const origin = tokenCenter(token);
    const vector = { x: target.x - origin.x, y: target.y - origin.y };
    const distance = Math.hypot(vector.x, vector.y);
    const grid = token.parent.grid;
    const limit = reachInPixels(token, reach);
    if (mode === "strike" && !insideCircle(origin, target, limit)) return panel?.setSaveStatus("OutOfReach");
    const scale = distance > limit ? limit / distance : 1;
    to = { x: vector.x * scale, y: vector.y * scale };
    if (mode === "extend") duration = Math.clamp(distance / grid.size * 450, 470, 3400);
    if (mode === "strike") {
      const victim = selectedPoint ? canvas.tokens.placeables.find(candidate =>
        isTarget(token, candidate.document) && candidate.bounds.contains(target.x, target.y)) : selected;
      if (isTarget(token, victim?.document)) {
        if (!eligibleWithinReach(token, victim.document, reach)) return panel?.setSaveStatus("OutOfReach");
        targetId = victim.id;
      }
      if (!clearPath(token, origin, target)) return panel?.setSaveStatus("Blocked");
    }
  }
  await setMotion(token, reach, mode, from, to, duration, { armed, spent, targetId, settings: reach === reachOf(state) ? {} : { reach, innerReach: settingsOf({ ...state, reach }).innerReach } });
}

function readReachForCommand(state, value) { return Number.isFinite(value) ? reachOf({reach:value}) : reachOf(state); }
async function applyReach(token, value, innerReach, waitOutside, visibleWhileWaiting, showSpawnShadow, screenEffects) {
  return withEntityOperation(token, () => applyReachNow(token, value, innerReach, waitOutside, visibleWhileWaiting, showSpawnShadow, screenEffects));
}
async function applyReachNow(token, value, innerReach, waitOutside, visibleWhileWaiting, showSpawnShadow, screenEffects) {
  const state = stateOf(token);
  if (!game.user.isGM || token?.parent !== canvas.scene || !state) return false;
  const requested = { ...state };
  if (Number.isFinite(value)) requested.reach = value;
  if (Number.isFinite(innerReach)) requested.innerReach = innerReach;
  if (waitOutside !== undefined) requested.waitOutside = waitOutside;
  if (visibleWhileWaiting !== undefined) requested.visibleWhileWaiting = visibleWhileWaiting;
  if (showSpawnShadow !== undefined) requested.showSpawnShadow = showSpawnShadow;
  if (screenEffects !== undefined) requested.screenEffects = screenEffects;
  const { reach, innerReach: inner, waitOutside: wait, visibleWhileWaiting: visible, showSpawnShadow: shadow, screenEffects: screen, contactReach } = settingsOf(requested);
  const settings = { reach, innerReach: inner, waitOutside: wait, visibleWhileWaiting: visible, showSpawnShadow: shadow, screenEffects: screen };
  const motion = state.motion;
  const unchanged = Object.entries(settings).every(([key, val]) => state[key] === val);
  if (unchanged) return true;
  // Pure shadow/screen visual changes do not reset motion, queued contacts or the held target.
  const before=settingsOf(state);if(["reach","innerReach","waitOutside","visibleWhileWaiting"].every(key=>before[key]===settings[key])){await writeEntityFields(token,ID,settings);return true;}
  queuedContacts.delete(token);
  if (!motion) { await writeEntityFields(token, ID, settings); return true; }
  const target = token.parent.tokens.get(motion.targetId), radius = reachInPixels(token, reach);
  const limit = motion.mode === "capture" ? contactReach : reach;
  if (Math.hypot(motion.to?.x ?? 0, motion.to?.y ?? 0) > radius || (motion.targetId && !eligibleWithinReach(token, target, limit))) {
    const { spent = [] } = state; const armed = isArmed(state);
    await setMotion(token, reach, armed ? "ambush" : "hide", clampVector(currentVector(state), radius), ORIGIN, RETRACT_DURATION, { armed, spent, settings });
  } else await writeEntityFields(token, ID, settings);
  return true;
}
function isStunned(token) {
  if (!token) return false;
  const pendingSource=pendingCaptures.get(token);
  if ((pendingSource&&!isTargetExcluded(pendingSource,token)) || isBraizerStunned(token) || isDrownedStunned(token) || isBurrowerStunned(token) || isPlaymateStunned(token)) return true;
  const sources = token.parent?.tokens?.contents ?? [];
  return sources.some(source => {
    const state = stateOf(source), motion = state?.motion;
    if (motion?.targetId !== token.id || !isTarget(source, token)) return false;
    if (motion.mode === "capture") return withinCreatureReach(source, motion.capturePoint ?? tokenCenter(token), settingsOf(state).contactReach);
    return motion.mode === "grip" && eligibleWithinReach(source, token, reachOf(state));
  });
}

function gripOf(token) {
  const motion = stateOf(token)?.motion;
  return ["grip", "capture"].includes(motion?.mode) ? { start: motion.start, victim: motion.targetId } : null;
}

async function severGrip(token, expected) {
  if (!game.user.isGM || !token || !expected || pendingSevers.has(token)) return false;
  const grip = gripOf(token);
  if (!grip || grip.start !== expected.start || grip.victim !== expected.victim) return false;
  const { reach, armed = false, spent = [], motion } = stateOf(token);
  pendingSevers.add(token);
  try {
    await setMotion(token, reach, armed ? "ambush" : "hide", motion.to, ORIGIN, RETRACT_DURATION, { armed, spent: [...new Set([...spent, grip.victim])] });
    return true;
  } finally {
    pendingSevers.delete(token);
  }
}

Hooks.on("updateScene",(scene,changes,_options,userId)=>{
 if(!targetFilterChanged(changes)||scene!==canvas.scene||!canvas.ready)return;
 if(game.user.isGM&&(!userId||game.user.id===userId)){
   for(const source of scene.tokens.contents)if(stateOf(source))checkAmbush(source);
 }
 if(panel?.rendered&&!panel.monster&&userId!==game.user.id)panel.renderTargetFilter(scene);
});
Hooks.on("preMoveToken", token => {
  if (captureStops.has(token) || isBraizerStopping(token) || isDrownedStopping(token) || isBurrowerStopping(token) || !isStunned(token)) return;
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
const cardMeta={
  "woods-fingers":["woods-fingers-tip.webp","Woods"],
  braizer:["braizer.png","Braizer"],
  "carrion-witness":["carrion-witness.png","Carrion"],
  "the-drowned":["drowned-hand.png","Drowned"],
  "the-burrower":["burrower-grip.png","Burrower"],
  "the-playmate":["playmate-girl.png","Playmate"]
};
const monsters=[WOODS_FINGERS,BRAIZER,CARRION,DROWNED,BURROWER,PLAYMATE].map((m,i)=>{
 const [art,tag]=cardMeta[m.id]??[null,null];return {...m,cardArt:m.cardArt??(art?"modules/"+ID+"/assets/"+art:null),cardIndex:String(i+1).padStart(2,"0"),cardTag:m.cardTag??(tag?"Eldritch.Library."+tag+"Tag":"Eldritch.Library.UnknownTag"),cardBlurb:m.cardBlurb??(tag?"Eldritch.Library."+tag+"Blurb":m.description)};
});
const stopEntityPreviews = () => { stopBraizerPreview(); stopCarrionPreview(); stopDrownedPreview(); stopBurrowerPreview(); stopPlaymatePreview(); stopScreenPreview(); };
function writeSelectedForm(element, token) {
  if (braizerMatches(token)) writeBraizerForm(element, braizerContext(token));
  else if (carrionMatches(token)) writeCarrionForm(element, carrionContext(token));
  else if (drownedMatches(token)) writeDrownedForm(element, drownedContext(token));
  else if (burrowerMatches(token)) writeBurrowerForm(element,burrowerContext(token));
  else writeSettingsForm(element, settingsOf(stateOf(token)));
}
const creatureFor = token => monsters.find(monster => monster.matches(token));
export function compendiumSceneEntities(scene=globalThis.canvas?.scene){
 const rows=[],encounters=new Map(),time=globalThis.game?.time?.serverTime??Date.now();
 for(const token of scene?.tokens?.contents??[]){
  const creature=creatureFor(token);
  if(creature){rows.push({id:token.id,name:String(token.name??creature.name),kind:creature.id,art:creature.cardArt,playmate:false});continue;}
  const encounter=readEncounter(token),phase=playmatePhase(encounter,time);
  // One linked Actor can have several Token documents; list its one encounter once.
  if(phase&&!phase.clearing){
    const key=encounter.id??token.id,prior=encounters.get(key);
    if(!prior||encounter.tokenId===token.id)encounters.set(key,{id:token.id,name:"The Playmate: "+String(token.name??token.id),kind:PLAYMATE.id,art:"modules/"+ID+"/assets/playmate-girl.png",playmate:true});
  }
 }
 return [...rows,...encounters.values()].sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
}


class MonsterLibrary extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "eldritch-monster-library", window: { title: LIBRARY_TITLE, controls: windowMenuControls() }, position: { width: 740, height: "auto" },
    actions: {
      ...windowMenuActions,
      selectMonster: function (_event, target) {
        clearTargetHighlight();
        stopEntityPreviews();
        this.monster = monsters.find(monster => monster.id === target.dataset.monster);
        return this.render();
      },
      browse: function () {
        clearTargetHighlight();
        stopEntityPreviews();
        pointPicker?.abort();
        this.monster = null;
        return this.render();
      },
      toggleRanges: function () { toggleCreatureRadii(); return this.render(); },
      previousPage: function () { return this.turnCompendiumPage(-1); },
      nextPage: function () { return this.turnCompendiumPage(1); },
      saveReach: function () { return this.saveFormSettings(); },
      previewScreen: function () { const map={"woods-fingers":"woodsFingers","braizer":"braizer","the-drowned":"drowned","the-burrower":"burrower","carrion-witness":"carrionWitness"};if(game.user.isGM)return previewScreenEffect(map[this.monster?.id]); },
      spawn: function () { if(this.monster?.id===PLAYMATE.id)return showPlaymateTargets(this.element); const scene=canvas.scene,monster=this.monster;const spawn = monster?.id === "braizer" ? spawnBraizer : monster?.id === "carrion-witness" ? spawnCarrion : monster?.id === "the-drowned" ? spawnDrowned : monster?.id === "the-burrower" ? spawnBurrower : spawnAt; return pickPoint(async point => { if(canvas.scene!==scene||this.monster!==monster)return;const placed=await spawn(point);if(canvas.scene!==scene||this.monster!==monster||!this.rendered)return;this.selected=placed?.id;this.render(); }); },
      savePlaymate: function () { if(this.monster?.id===PLAYMATE.id)return savePlaymateDefaults(this.element); },
      previewPlaymate: function (_event,target) { if(this.monster?.id===PLAYMATE.id)return previewPlaymateAudio(this.element,target.dataset.kind); },
      stopPlaymate: function () { stopPlaymatePreview(); },
      previewBraizer: function (_event,target) { if(this.monster?.id==="braizer"&&game.user.isGM) return previewBraizerCue(this.element,target.dataset.cue); },
      stopBraizerPreview: function () { stopBraizerPreview(); },
      previewCarrion: function () { if(this.monster?.id==="carrion-witness"&&game.user.isGM) return previewCarrionCue(this.element); },
      previewCarrionLanding: function () { if(this.monster?.id==="carrion-witness"&&game.user.isGM)return previewCarrionCue(this.element,"landing"); },
      previewCarrionTakeoff: function () { if(this.monster?.id==="carrion-witness"&&game.user.isGM)return previewCarrionCue(this.element,"departing"); },
      stopCarrionPreview: function () { stopCarrionPreview(); },
      previewDrowned: function () { if(this.monster?.id==="the-drowned"&&game.user.isGM) return previewDrownedCue(this.element); },
      previewDrownedGaze: function () { if(this.monster?.id==="the-drowned"&&game.user.isGM)return previewDrownedCue(this.element,"gaze"); },
      stopDrownedPreview: function () { stopDrownedPreview(); },
      braizerDiagnostic: async function () {
        const token=canvas.scene?.tokens.get(this.element.querySelector("[name=entity]")?.value);
        if(!braizerMatches(token)||!game.user.isGM)return;
        await claimBraizerController(token);
        const status=this.element.querySelector("[data-braizer-diagnostic]");
        if(status)status.textContent=braizerDiagnostic(token);
      },
      previewBurrower: function () { if(this.monster?.id==="the-burrower"&&game.user.isGM)return previewBurrowerCue(this.element); },
      stopBurrowerPreview: function () { stopBurrowerPreview(); },
      moveBurrower: function () { const token=canvas.scene?.tokens.get(this.element.querySelector("[name=entity]")?.value);if(!burrowerMatches(token)||!game.user.isGM)return;pickPoint(async point=>{await setBurrowerPosition(token,point);this.render();}); },
      resetBurrower: async function () { const token=canvas.scene?.tokens.get(this.element.querySelector("[name=entity]")?.value);await this.saveFormSettings(token);await resetBurrower(token);return this.render(); },
      resetBraizer: async function () { const token=canvas.scene?.tokens.get(this.element.querySelector("[name=entity]")?.value); await this.saveFormSettings(token); await resetBraizer(token); return this.render(); },
      point: function () { pickPoint(point => { selectedPoint = point; this.setSaveStatus("PointSet"); }); },
      command: async function (_event, target) {
        const token = canvas.scene?.tokens.get(this.element.querySelector("[name=entity]")?.value);
        if (!token || !await this.saveFormSettings(token)) return false;
        return command(token, target.dataset.mode, reachOf(stateOf(token)));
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
    if(!this.monster){
      const filtered=filterCompendium(monsters,this.searchQuery??"",k=>game.i18n?.localize?.(k)??k);
      const page=paginateCompendium(filtered,this.indexPage??0);this.indexPage=page.indexPage;
      const pageTurn=this.pageTurn;this.pageTurn=null;
      return {...page,searchQuery:this.searchQuery??"",pageTurn,sceneName:canvas.scene?.name??"",sceneEntities:compendiumSceneEntities(),rangesVisible:creatureRadiiVisible()};
    }
    if(this.monster.id===PLAYMATE.id)return {monster:this.monster,...playmateContext(),rangesVisible:creatureRadiiVisible()};
    const scene=canvas.scene,monster=this.monster;
    const entities = (scene?.tokens.contents ?? []).filter(token => monster.matches(token));
    const selected = entities.find(token => token.id === this.selected) ?? entities[0];
    this.selected = selected?.id;
    await waitForEntity(selected);
    if(canvas.scene!==scene||this.monster!==monster)return this._prepareContext();
    return {
      monster,
      entities: entities.map(token => ({ id: token.id, name: token.name, selected: token === selected })),
      ...(this.monster?.id === "braizer" ? braizerContext(selected) : this.monster?.id === "carrion-witness" ? carrionContext(selected) : this.monster?.id === "the-drowned" ? drownedContext(selected) : this.monster?.id === "the-burrower" ? burrowerContext(selected) : settingsOf(stateOf(selected))), rangesVisible: creatureRadiiVisible(),
      units: canvas.scene?.grid.units
    };
  }

  indexPage=0;
  searchQuery="";
  pageTurn=null;
  searchTimer=null;
  searchSelection=null;
  turnCompendiumPage(delta){
    if(this.monster)return;
    const filtered=filterCompendium(monsters,this.searchQuery,k=>game.i18n?.localize?.(k)??k);
    const next=paginateCompendium(filtered,this.indexPage+delta).indexPage;
    if(next===this.indexPage)return;
    this.indexPage=next;this.pageTurn=delta>0?"next":"previous";return this.render();
  }
  settingsRevision = 0;
  setSaveStatus(key) {
    const status = this.element?.querySelector("[data-settings-status]");
    if (status) status.textContent = localize(key);
  }
  async saveFormSettings(token = canvas.scene?.tokens.get(this.element?.querySelector("[name=entity]")?.value)) {
    if (!game.user.isGM || !token || (this.dossierScene&&this.dossierScene!==canvas.scene) || (!stateOf(token) && !braizerMatches(token) && !carrionMatches(token) && !drownedMatches(token) && !burrowerMatches(token))) return false;
    const revision = ++this.settingsRevision;
    const braizer = braizerMatches(token);
    const carrion = carrionMatches(token), drowned = drownedMatches(token),burrower=burrowerMatches(token);
    const values = braizer ? readBraizerForm(this.element) : carrion ? readCarrionForm(this.element) : drowned ? readDrownedForm(this.element) : burrower ? readBurrowerForm(this.element) : readSettingsForm(this.element);
    this.setSaveStatus("SavingSettings");
    try {
      const saved = braizer ? await applyBraizerSettings(token, values) : carrion ? await applyCarrionSettings(token, values) : drowned ? await applyDrownedSettings(token, values) : burrower ? await applyBurrowerSettings(token,values) : await applyReach(token, values.reach, values.innerReach, values.waitOutside, values.visibleWhileWaiting, values.showSpawnShadow, values.screenEffects);
      if (revision === this.settingsRevision && this.element?.querySelector("[name=entity]")?.value === token.id) {
        writeSelectedForm(this.element, token);
        this.setSaveStatus(saved ? "SettingsSaved" : "SettingsFailed");
      }
      return saved;
    } catch (error) {
      console.error(`${TITLE} settings`, error);
      if (revision === this.settingsRevision) this.setSaveStatus("SettingsFailed");
      return false;
    }
  }
  renderTargetFilter(scene,force=false) {
    const wrapper=this.element?.querySelector("[data-target-filter]");
    const list=wrapper?.querySelector("[data-target-filter-list]");
    if(!wrapper||!list)return;
    const rows=targetFilterOptions(scene),signature=JSON.stringify([scene?.id,rows]);
    if(!force&&list.dataset.filterSignature===signature)return;
    list.dataset.filterSignature=signature;
    clearTargetHighlight();
    list.replaceChildren();
    const title=wrapper.querySelector("[data-target-filter-count]");
    const updateCount=()=>{if(title)title.textContent=String(list.querySelectorAll("input:checked").length);};
    if(!rows.length){const text=document.createElement("p");text.className="hint";text.textContent=localize("FilterEmpty");list.append(text);}
    for(const row of rows){
      const label=document.createElement("label");label.style.display="flex";label.style.alignItems="center";label.style.gap="6px";
      const checkbox=document.createElement("input");checkbox.type="checkbox";checkbox.value=row.id;checkbox.checked=row.excluded;
      const name=document.createElement("span");name.textContent=row.name+(row.hidden?" ("+localize("FilterHidden")+")":"");
      label.append(checkbox,name);list.append(label);
      const show=()=>{const target=scene?.tokens.get(row.id);if(target)highlightTarget(target);};
      label.addEventListener("pointerenter",show);label.addEventListener("pointerleave",clearTargetHighlight);
      checkbox.addEventListener("focus",show);checkbox.addEventListener("blur",clearTargetHighlight);
      checkbox.addEventListener("change",()=>{
        if(canvas.scene!==scene){this.renderTargetFilter(canvas.scene,true);return;}
        updateCount();const ids=[...list.querySelectorAll("input:checked")].map(input=>input.value);
        void setExcludedTargets(scene,ids).then(ok=>{if(!ok)this.renderTargetFilter(canvas.scene,true);}).catch(error=>{console.warn("Eldritch filter",error);if(canvas.scene===scene){this.renderTargetFilter(scene,true);const status=this.element?.querySelector("[data-target-filter-status]");if(status)status.textContent=localize("SettingsFailed");}});
      });
    }
    updateCount();
    if(scene&&!hasSceneTargetFilter(scene)&&rows.some(row=>row.excluded))void setExcludedTargets(scene,rows.filter(row=>row.excluded).map(row=>row.id)).catch(console.warn);
  }
  renderActiveScene(){
    const list=this.element?.querySelector("[data-compendium-active-list]"),label=this.element?.querySelector("[data-compendium-active-name]"),count=this.element?.querySelector("[data-compendium-active-count]");
    if(!list||!game.user.isGM)return;
    const scene=canvas.scene,rows=compendiumSceneEntities(scene),signature=JSON.stringify([scene?.id,rows]);
    if(label)label.textContent=scene?.name??"";
    if(count)count.textContent=String(rows.length);
    if(list.dataset.signature===signature)return;
    list.dataset.signature=signature;list.replaceChildren();
    if(!rows.length){const p=document.createElement("p");p.className="hint";p.textContent=game.i18n.localize("Eldritch.Library.SceneEmpty");list.append(p);return;}
    for(const row of rows){
      const token=scene?.tokens.get(row.id);if(!token)continue;
      const item=document.createElement("div");item.className="eldritch-active-row";
      if(row.art){const img=document.createElement("img");img.src=row.art;img.alt="";item.append(img);}
      const button=document.createElement("button");button.type="button";button.textContent=row.name;item.append(button);
      button.addEventListener("pointerenter",()=>highlightTarget(token));button.addEventListener("pointerleave",clearTargetHighlight);button.addEventListener("focus",()=>highlightTarget(token));button.addEventListener("blur",clearTargetHighlight);
      button.addEventListener("click",()=>{clearTargetHighlight();if(canvas.scene!==scene||scene.tokens.get(row.id)!==token){this.renderActiveScene();return;}if(row.playmate){this.monster=monsters.find(m=>m.id===PLAYMATE.id);this.selected=null;this.render();}else openEntity(row.id);});
      if(row.playmate){const clear=document.createElement("button");clear.type="button";clear.textContent="\u00d7";clear.title=game.i18n.localize("Eldritch.Library.ClearEncounter");clear.setAttribute("aria-label",clear.title);clear.addEventListener("click",()=>{if(canvas.scene!==scene||scene.tokens.get(row.id)!==token){this.renderActiveScene();return;}void clearPlaymate(token).then(()=>this.renderActiveScene()).catch(console.warn);});item.append(clear);}
      list.append(item);
    }
  }
  // Foundry v14 applies options.position AFTER _onRender. With the default auto height,
  // assigning size only inside _onRender is overwritten, collapsing the flex scroll body.
  async _preRender(context, options) {
    await super._preRender?.(context, options);
    const view=this.element?.ownerDocument?.defaultView??globalThis;
    const entry=Boolean(context.monster);
    const width=Math.min(entry?750:740,Math.max(300,(view.innerWidth??800)-28));
    const height=entry?Math.min(720,Math.max(220,(view.innerHeight??900)-48)):"auto";
    options.position={...(options.position??{}),width,height};
  }


  async _onRender(context, options) {
    await super._onRender(context, options);
    // Keep expanded sections and their own scroll position through live renders.
    const dossier=this.monster?.id;
    this.dossierScene=dossier?canvas.scene:null;
    const groups=this.element.querySelectorAll?.("[data-settings-group]")??[];
    if(dossier){
      this.dossierState??=new Map();
      const state=this.dossierState.get(dossier)??{open:new Map(),scroll:0};
      this.dossierState.set(dossier,state);
      for(const group of groups){
        const id=group.dataset.settingsGroup;
        if(state.open.has(id))group.open=state.open.get(id);
        else state.open.set(id,group.open);
        group.addEventListener("toggle",()=>state.open.set(id,group.open));
      }
      const scroll=this.element.querySelector(".eldritch-settings-scroll");
      if(scroll){
        scroll.scrollTop=state.scroll;
        scroll.addEventListener("scroll",()=>{state.scroll=scroll.scrollTop;},{passive:true});
      }
    }
    const search=this.element.querySelector("[data-compendium-search]");
    if(search){
      if(this.searchSelection){const [start,end]=this.searchSelection;this.searchSelection=null;search.focus({preventScroll:true});try{search.setSelectionRange(start,end);}catch{}}
      search.addEventListener("input",event=>{
        this.searchQuery=event.currentTarget.value;this.indexPage=0;this.pageTurn=null;clearTimeout(this.searchTimer);
        const input=event.currentTarget;this.searchTimer=setTimeout(()=>{if(this.monster||!this.rendered)return;this.searchSelection=[input.selectionStart??input.value.length,input.selectionEnd??input.value.length];void this.render();},120);
      });
    }
    const wrapper=this.element.querySelector("[data-target-filter]");
    wrapper?.addEventListener("toggle",()=>{if(wrapper.open)this.renderTargetFilter(canvas.scene);else clearTargetHighlight();});
    this.renderTargetFilter(canvas.scene);
    this.renderActiveScene();
    const active=this.element.querySelector("[data-compendium-active]");active?.addEventListener("toggle",()=>{if(active.open)this.renderActiveScene();else clearTargetHighlight();});
    this.element.querySelector("[name=entity]")?.addEventListener("change", async event => {
      stopEntityPreviews();
      this.selected = event.currentTarget.value;
      const revision = ++this.settingsRevision;
      const token = canvas.scene?.tokens.get(this.selected);
      writeSelectedForm(this.element, token);
      await waitForEntity(token);
      if (revision === this.settingsRevision && this.element?.querySelector("[name=entity]")?.value === token?.id) {
        writeSelectedForm(this.element, token);
        this.setSaveStatus("SettingsSaved");
      }
    });
    if(this.monster?.id==="braizer"){
      for(const [kind,field] of [["flight","braizerFlightVolume"],["impact","braizerImpactVolume"]]){
        this.element.querySelector(`[name="${field}"]`)?.addEventListener("input",()=>syncBraizerPreviewVolume(this.element,kind));
      }
    }
    if(this.monster?.id==="carrion-witness") for(const field of ["carrionVolume","carrionWingLandingVolume","carrionWingTakeoffVolume"])this.element.querySelector(`[name=${field}]`)?.addEventListener("input",()=>syncCarrionPreviewVolume(this.element));
    if(this.monster?.id==="the-drowned")for(const field of ["drownedVolume","drownedGazeVolume"])this.element.querySelector(`[name=${field}]`)?.addEventListener("input",()=>syncDrownedPreviewVolume(this.element));
    if(this.monster?.id==="the-burrower")this.element.querySelector("[name=burrowerMoveVolume]")?.addEventListener("input",()=>syncBurrowerPreviewVolume(this.element));
    for (const field of [...SETTING_FIELDS, ...BRAIZER_FIELDS, ...CARRION_FIELDS, ...DROWNED_FIELDS, ...BURROWER_FIELDS]) {
      this.element.querySelector(`[name="${field}"]`)?.addEventListener("change", () => { void this.saveFormSettings(); });
    }
  }

  async _onClose(options) {
    clearTargetHighlight();
    stopEntityPreviews();
    pointPicker?.abort();
    ++this.settingsRevision;
    clearTimeout(this.searchTimer);this.searchTimer=null;this.searchSelection=null;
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
  ++panel.settingsRevision;
  stopEntityPreviews();
  if(monster.id==="braizer")void claimBraizerController(canvas.scene?.tokens.get(id)).catch(console.warn);
  if(monster.id==="carrion-witness")void claimCarrionController(canvas.scene?.tokens.get(id)).catch(console.warn);
  if(monster.id==="the-drowned")void claimDrownedController(canvas.scene?.tokens.get(id)).catch(console.warn);
  if(monster.id==="the-burrower")void claimBurrowerController(canvas.scene?.tokens.get(id)).catch(console.warn);
  panel.monster = monster;
  panel.selected = id;
  panel.render({ force: true });
  return true;
}
// Setup runs after system token-class registration but before the scene builds its click callbacks.
Hooks.once("setup", () => {
  installEntitySelectionGuard(CONFIG.Token.objectClass, CONFIG.Canvas.layers.tokens.layerClass, creatureFor, () => game.user.isGM);
  if (!installEntityDoubleClick(CONFIG.Token.objectClass, creatureFor, openEntity, () => game.user.isGM)) {
    console.warn("Eldritch Horror | Token double-click handler unavailable");
  }
});

Hooks.once("init", () => {
  if(globalThis.document?.head&&!document.querySelector("link[data-eldritch-compendium]")){
    const link=document.createElement("link");link.rel="stylesheet";link.href="modules/"+ID+"/styles/compendium.css";link.dataset.eldritchCompendium="true";document.head.append(link);
  }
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

export { applyReach, command, advanceAmbush, eligibleWithinReach, canContact, isStunned, queueMovementContact, beginCapture };

// Every open compendium follows the viewed scene. Its filter rows and controls must
// never retain callbacks/IDs from a previous scene, even when the popup stays open.
Hooks.on("canvasReady",()=>{
  if(!panel?.rendered)return;
  stopEntityPreviews();panel.selected=null;++panel.settingsRevision;
  if(panel.monster)void panel.render();
  else{panel.renderTargetFilter(canvas.scene,true);panel.renderActiveScene();}
});
for(const hook of ["createToken","updateToken","deleteToken"])Hooks.on(hook,token=>{
  if(!panel?.rendered||token?.parent!==canvas.scene)return;
  if(!panel.monster){panel.renderTargetFilter(canvas.scene);panel.renderActiveScene();}
  else if(hook!=="updateToken"&&panel.monster.matches(token)){++panel.settingsRevision;void panel.render();}
});
for(const hook of ["updateActor","eldritchPlaymateActiveChanged"])Hooks.on(hook,()=>{if(panel?.rendered&&!panel.monster)panel.renderActiveScene();});

// Optional independent launcher for a compatible control panel.
Hooks.once("init",()=>{const api=game.modules.get(ID)?.api;if(!api)return;api.controlPanelButton={label:"Eldritch.Library.Title",description:"Eldritch.Library.ControlPanelHint",art:"modules/"+ID+"/assets/control-panel-seal.webp",theme:{seal:"#d3a66f",tile:"#3b171f",glow:"#794037"},order:40,open:()=>api.open()};});
