# NEROCYDE Foundry Modules

Six independent optional Foundry VTT v14 modules designed for arbitrary game systems. All six have no required game-system relationships; the compatibility contract is tested with an unrelated mocked v14 system. Live testing has been carried out in Laplas; other systems may introduce custom token behavior and have not been individually verified. No custom game system, character sheets, item catalogs, automated rolls, campaign data or world saves are included. The unified Control Panel is optional. Enable only the modules you need in Manage Modules. Each manifest installs only its own module; there are no required or recommended dependency downloads.

| Module | Manifest URL |
|---|---|
| NEROCYDE - Upper Weather | [Install manifest](https://github.com/simeon0510-lang/NEROCYDE-Foundry-Modules/releases/latest/download/laplas-module-1.json) |
| NEROCYDE - Scene Audio | [Install manifest](https://github.com/simeon0510-lang/NEROCYDE-Foundry-Modules/releases/latest/download/laplas-module-2.json) |
| NEROCYDE - Surface Library | [Install manifest](https://github.com/simeon0510-lang/NEROCYDE-Foundry-Modules/releases/latest/download/laplas-surface-library.json) |
| NEROCYDE - Eldritch Horror | [Install manifest](https://github.com/simeon0510-lang/NEROCYDE-Foundry-Modules/releases/latest/download/true-eldritch-horror-entities.json) |
| NEROCYDE - Map Motion | [Install manifest](https://github.com/simeon0510-lang/NEROCYDE-Foundry-Modules/releases/latest/download/laplas-map-motion.json) |
| NEROCYDE - Control Panel | [Install manifest](https://github.com/simeon0510-lang/NEROCYDE-Foundry-Modules/releases/latest/download/laplas-module-3.json) |

## Use

Open **Game Settings → Configure Settings → Module Settings**. Each module registers its own GM menu. Assign or change its shortcut under **Configure Controls**, independently of the unified panel. The Control Panel defaults to Shift+G and can be rebound; all other bindings are initially unassigned to avoid conflicts.

- **Upper Weather**: clouds and moving moonlight per scene.
- **Scene Audio**: weather ambience and region-specific footsteps; includes default surfaces and attributed sound effects.
- **Surface Library**: custom named sound sets; optional integration with Scene Audio. Existing world surface settings are read until the new library is edited.
- **Eldritch Horror**: Woods Fingers and Braizer, with GM-directed entity controls; new creatures are actorless scene tokens and require no actor type or character sheet. damage is adjudicated manually. No character system or rolls. GM-only range circles toggle with Shift+J (rebind in Configure Controls) or the library button. GM double-clicks a placed creature to open its settings instead of an actor sheet. The armed creature has configurable red immediate-contact and amber warning circles, with the warning zone optional per creature. The immediate zone stuns before the strike animation; a token route crossing the circle is detected even between animation frames. The per-entity **Is visible while waiting** option hides the tracking finger for all viewers, including the GM, without disabling tracking or GM radius circles. Players cannot select or area-target Eldritch entities, whether visible or hidden. Damage remains manual. Targets outside the maximum radius cannot be struck or held. Braizer is a moving animated supernatural light with independent trigger radius, illumination, a configurable 10 m flight-sound radius, automatic rush, short movement stun and fiery visual burst. The GM can rekindle it. Flight and explosion audio have independent toggles, volume, local preview and optional custom file paths. The main library's scene target filter applies immediately to both existing and new Eldritch creatures on the viewed scene; hover a token name to highlight it for the GM. Changing the filter releases an excluded target and cancels any pending attack. Attempts to move while stunned are blocked silently.
- **Map Motion**: adds a Map Motion tab to Foundry Region configuration for animated water and vegetation, rain-dependent ripples, regional haze color/density/speed/direction/softness and an optional confirmed region merge. Open directly from the region, the standalone GM menu, or a configurable hotkey. Reads legacy Laplas/Scene Audio motion flags until edited, then saves under its own module.
- **Control Panel**: shows only installed and enabled providers; creature section is hidden without a provider. Switching between creature libraries is supported through an optional `module.api.creatureLibrary` contract (`id`, `label`, `list(scene)`, `open()`, optional `openEntity(id)`). Only provider-listed entities from the viewed scene are displayed.

## Updating

Use Foundry Package Manager → Add-on Modules → Update. Stable manifests are release assets. When maintaining the repo, increment each changed module's own `version` in `modules/<id>/module.json`, then create a new bundle tag `vX.Y.Z`. CI produces a manifest and ZIP for each module and publishes them on the tagged release. IDs are kept stable for existing world flags.

## Credits

See `LICENSE.txt` for the original software notices and `modules/laplas-module-2/assets/audio/CREDITS.md` for attribution and per-file sound licenses. See also `modules/true-eldritch-horror-entities/assets/braizer-audio-credits.md` for the bundled Braizer sound-effect licenses. Custom sounds selected by a GM are never bundled or uploaded.
