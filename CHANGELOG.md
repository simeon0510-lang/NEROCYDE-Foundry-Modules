# Changelog

## v0.1.19

- **Eldritch Horror 0.8.2:** replaced Playmate heartbeat with a clear, softer two-thud sound with reduced sub-bass and peak headroom. The variable tempo, adjustable volume and synchronized residual screen pulse are unchanged.

## v0.1.18

- **Eldritch Horror 0.8.1:** fixed Playmate re-spawn after clearing an encounter (Foundry merges nested flags). Selecting a target in the Spawn picker now immediately selects that token for GM preview, and a GM-only test choice is available even for player-owned characters. The private recipient remains unchanged. Verified through the actual Foundry v14 Spawn UI.

## v0.1.17

- **Eldritch Horror:** added The Playmate, a GM-triggered private encounter with two random outcomes, isolated owner-only visuals and audio, linked-actor persistence and manual effect clearing. Added the illustrated searchable six-per-page compendium, current-scene entity list and expandable, balanced settings dossiers for every monster. Fixed late-render position handling so the dossier settings never collapse after opening.
- **Upper Weather:** celestial observatory theme, scalable categorized effect sidebar with search and enabled-only filter, fixed-size window, grouped appearance/motion/timing settings and pinned Save. Existing clouds and moonlight behavior and scene flags retained.
- **Scene Audio:** illustrated Resonance Chamber theme, integrated custom Surface Library, non-destructive migration preserving IDs and existing regions, scalable Ambience/Footsteps/Regions navigation, region search and assignment filter, searchable sound-set catalog, pinned Save and Stop preview.
- **Control Panel:** optional arcane console, module-owned art/theme/action API, current viewed scene routing, no separate legacy library button; each module remains installable independently.
- **Window chrome:** custom module windows retain native close/ellipsis actions in their own palettes, without an extra default Foundry frame. Region configuration and unrelated Foundry sheets are unchanged.
- Fixed audio-unlock and scene-transition races, recoverable audio loading, malformed saved values, stale creature lists and orphaned release/effect buttons. Added layout, migration and lifecycle regression suites. Tested on actual local Foundry v14.367 with a synthetic foreign-system world: inactive viewed scene routing, all six dossiers, five actorless spawns, map mist, Playmate linked-actor transfer and clear. Module versions: Eldritch Horror 0.8.0, Control Panel 0.4.0, Upper Weather 0.4.0, Scene Audio 0.4.0, Map Motion 0.1.2, legacy Surface Library 0.1.1.


## v0.1.16

### Eldritch Horror 0.7.0

- Added optional per-entity **Screen Effects**, default on, scoped to the affected player's owned token. Selecting a token lets the GM preview that token's local effect; deselecting closes only the GM preview. Overlays never capture pointer input, and reduced-motion preferences disable disruptive movement.
- Woods Fingers uses one red edge flash and a short damped map jolt synchronized with the original impact sound and actual contact on the shared server-clock timeline. The subtle held vignette disappears immediately on release. Reloading never replays an old impact.
- The Drowned uses gentle map-only animated refraction and soft haze, with a static accessibility/performance fallback. Carrion Witness uses a red panic vignette and small caw-linked map shake; the panic subsides gradually after Aggro and leaves a residual until cleared.
- The Burrower surrounds the game viewport with grasping hands, leaving clear windows around the actual affected token(s) as the camera pans or zooms. The effect disappears on release.
- The GM's separate **Clear Screen Effect** button appears above the affected token, never releases its movement hold, and clears only that token's visual effects. Drowned and Carrion residual effects remain until cleared; a genuinely new encounter may trigger a new effect.
- Braizer is single-use: its collision consumes only the source token, releases its movement lock, and creates a detached synchronized fire burst and explosion sound that survive source removal. Its heat vignette holds for two seconds and fades automatically over 1.8 seconds; it needs no manual screen clear.
- Added regression coverage for ownership, GM POV, screen-effect visibility and clearing, impact/audio synchronization, source deletion, bounded transient scene records, residual fade, and legacy states.

No other module versions changed.

## v0.1.15

### Eldritch Horror 0.6.0

- Added The Burrower, an actorless creature with a fixed detection circle, invisible to players before contact. The GM sees its fixed spawn point and current underground position and can reset or reposition it.
- Follows the first eligible moving target by the same accepted scene-path distance inside its zone, clipping boundary crossings and checking walls/contact footprint. Stationary, pending and teleport movement do not move it; duplicate movement events do not accumulate extra distance.
- Contact places the approved wraparound hands overlay around the target while preserving its visible center. Movement is blocked until the GM manually releases the target using **Release Burrower**, and re-arms after leaving and re-entering the zone. No character stats, damage, rolls or notifications.
- Underground movement audio tracks its real position, uses one short fading loop only during actual movement, and has independent radius, mute, volume, custom path and preview controls. Included CC0 source credits.
- The Drowned now uses a distinct eye-marked **Release Illusion** control. Multiple creature holds are released independently, with separately positioned controls. Woods Fingers retains **Release finger**.
- Added regression tests for exact motion, boundary clipping, path/contact stops, global exclusions, actorless menu, persistent release, movement audio and independent source holds.

No other module versions changed.

## v0.1.14

### Eldritch Horror 0.5.1

- Woods Fingers no longer reveal their spawn point through a ground shadow by default, including existing placed creatures.
- Added the per-entity **Show Spawn Shadow** setting to the finger's own settings. Changes apply immediately without respawning or interrupting its animation. Hidden waiting artwork and native hidden tokens remain hidden.
- GM radius overlays, tracking, strike artwork and movement/stun behavior are unchanged. Added focused visibility and settings regression tests.

No other module versions changed.

## v0.1.13

### Eldritch Horror 0.5.0

- Added The Drowned, an actorless creature usable with arbitrary Foundry v14 game systems. A bubbling patch reveals an empty hand in Presence; an eyeball grip emerges under Aggro, tracking the nearest eligible token with a soft directional glow.
- Added independent cyan Sound, amber Presence and red Aggro settings. The ambient bubbling sound attenuates from its outer radius and stops immediately on Presence entry. The separate gaze sound fades with the eye pose; both have independent mute, custom sound, volume and GM preview controls.
- Added persistent movement-only stun on red-zone entry, including a daze icon, contact-boundary movement stop, multiple simultaneous targets, the same GM Release button as Woods Fingers, target-filter/disarm release, and rearming on exit. No automated damage, rolls or character data.
- Added Carrion Witness landing and departure wing sounds. Each is played once per flight transition, with configurable spatial audio radius and independent sound controls. Rapid movement or filter changes cancel the prior sound without replaying it.
- Added Drowned assets, original/licensed audio credits and focused tests of the new movement, audio, settings, and actorless behavior. Existing shared target filter and GM-only controls apply.

No other module versions changed.

## v0.1.12

### Map Motion 0.1.1

- Fix ground mist disappearing from small, thin and diagonal regions when the edge softness exceeded the available interior.
- Adapt the mist feather width to each region and safely fall back to its original antialiased outline if erosion would erase the visible interior.
- Added regression tests for thin/tiny/diagonal geometry, disabled and different-level regions, and correct placement below Foundry's native fog of war.
- Standalone module behavior, old flag migration, and water/foliage animation are unchanged.

No other module versions changed.

## v0.1.11

### Eldritch Horror 0.4.1

- Added Carrion Witness, an actorless, system-independent cursed crow.
- GM chooses the perch. Orange Presence triggers arrival and observation; red Aggro opens the wings and sounds an alarm. No automated attack, damage, movement changes, creature summoning or rolls.
- Animated landing and departure; independent head tracking follows the nearest eligible token by the shortest arc. Both wing poses keep the wings on the stationary body layer.
- Two distinct original one-shot raven calls, with randomized 2-5 second pauses measured after each call finishes; immediate cancellation when Aggro is left, the scene filter changes, or sound is disabled.
- Both radii, sprite scale, arrival/departure timing, alarm volume, custom sound and GM sound preview are configurable. Existing scene target filter applies immediately.
- Added focused movement, target-filter, actorless-system, menu/selection and randomized-audio tests.

No other module versions changed.
