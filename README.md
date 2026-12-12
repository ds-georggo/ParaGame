# ParaGame

Prehistoric real-time strategy browser game inspired by Age of Empires II — command dinosaur packs, capture territory camps, harvest Amber, and hold **80% of all camps (8/10)** for **15 seconds** to claim Domination Victory.

## Features
- **Singleplayer & Multiplayer**: Play solo vs 3 smart AI bots or host/join a real-time room over **Supabase Realtime Broadcast & Presence** (`paragame-<ROOM_CODE>`); empty slots are filled with AI bots up to 4 factions.
- **Daylight prehistoric map with 3-stage Fog of War**: unexplored (dark), explored (dimmed, enemies hidden) and active vision, on both the main canvas and the minimap.
- **10 camps & 80% Domination**: 4 corner Great Nests + 6 neutral nests guarded by feral dinosaurs. Camps are captured in 4s and give passive Amber. Hold 8/10 camps for 15s to win.
- **Resources**: Food (berry bushes), Wood (trees), Stone (rock outcrops) gathered by **Foragers**, who auto-return loads to the nearest nest/building.
- **Command deck**: The Valley Map moves the camera; Field Notes shows the selection, health and hatchery queue. The twelve Clan Commands keep their positions. Hover or focus a tile to see its cost, prerequisite or reason it is locked.
- **Tech tree**: Great Nest trains Forager `[Q]` and Velociraptor `[E]`. Herbivore Enclosure → Triceratops `[R]`, Sky Roost → Pteranodon `[F]` (flies over water, huge vision, ground shadow), Apex Arena → T-Rex `[T]`. Build with `Z` / `X` / `C`.
- **Controls**: left-drag to select, right-click to move/attack/gather/capture. `V` attack-move, `B` stop, `N` hold, `G` rally, `Space` select army. `Ctrl+1/2/3` assigns groups; `1/2/3` recalls them. Pan with WASD, arrows, screen edges or middle-drag; zoom with the wheel.
- **Procedural 3D graphics & Web Audio**: The match renders woven reed nests, speckled eggs, cycad fronds and trackways. Sound can be toggled with `M`.

### Match options

- Choose Easy, Standard or Hard for solo play. Graphics quality can be changed in the lobby or match menu.
- `Esc` cancels placement or toggles the menu. Solo and campaign games pause; multiplayer stays live. **Save game** replaces one local save. Use **Continue** in the lobby to resume it.
- Right-click the Valley Map to issue orders. Click a queued egg to cancel it and recover the resources.
- In the six-stage campaign, medals persist independently across replays. In the lagoon, finish the flight objectives and claim victory at five nests or keep playing for all seven.
- Guests must ready up before the host launches. Leaving as host ends the match; guests who explicitly leave are replaced by AI.
- Run `npm test` for simulation and campaign regression tests.

### First expedition

Choose **Play solo** for a skirmish, **Multiplayer** to join friends, or **Learn to play** for guided practice. The lesson advances when you select a Forager, deliver wood, hatch a Raptor and capture a nest. Rival clans wait during practice; the practice nest has no feral guards. Leave at any time or start a fresh solo match after the lesson.

The menu paints over an illustrated valley immediately. The animated herd loads after the browser is idle, not as a prerequisite for playing. Scenery is capped at 24 FPS, pauses in hidden tabs and starts still for reduced-motion or data-saving preferences. **Pause scenery** keeps the current view. The four ground animals roam in staggered, non-overlapping territories sized for their entire silhouettes, not just their feet. The flyer's wing envelope clears even the tallest ground animal. These are lobby-only bounds; combat and pathfinding use their original rules.

### Dinosaur field study

The scenery controls sit below the lobby's play buttons, outside the herd view. Open **Dinosaur study**, choose a species, then compare its original and sculpted models with the same camera and light. The motion selector previews each species' three clips:

| Species | Field model | Motions |
| --- | --- | --- |
| Forager (Compy) | Reedrunner · pack saddle and three cargo props | Idle, Scurry, Forage |
| Velociraptor | Ochreplume · feather fans and sickle claws | Idle, Run, Bite |
| Triceratops | Copperfrill · painted frill and curved brow horns | Idle, March, Charge |
| Pteranodon | Windcrest · jointed wing membranes and a toothless beak | Glide, Flap, Dive |
| T-Rex | Basaltjaw · broad skull, heavy jaw and three-toed feet | Idle, Stride, Stomp |

In a match, select one species and use the same switch in **Field notes** at normal zoom. Choices are local and independent per species. The five original [GLB assets](./src/assets/models) load on demand; each instance has its own skeleton and mixer. The classic rig remains playable during loading or on an asset error.

Run `npm run art:herd` on Node 20.17+ to reproduce all assets from the [offline exporter](./tools/sculpt-dinos.mjs) and [species sculpts](./tools/herd-sculpts.mjs). Pass a species ID after `--` to bake just one. The exporter checks posed mesh extents against the [lobby envelopes](./src/game/specimens.js); no external models or texture services are required.

### Visual design references

The fixed command grid and contextual details draw on [Kevin Hustler's Age of Empires IV UX retrospective](https://kevinhustler.me/aoe4). The charcoal, bone and ochre palette is inspired by the [pigments of Lascaux](https://archeologie.culture.gouv.fr/lascaux/fr/la-matiere-premiere). Opaque text panels, distinct silhouettes and lock symbols follow the legibility principles in [Xbox Accessibility Guideline 102](https://docs.xbox.com/build/game-principles/accessibility/xag-deep-dives/xag-102-contrast). The artwork is original; no reference-game assets are used.

## Quick Start
```bash
npm install
npm run dev
```

Configure `.env` with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (excluded from Git via `.gitignore`).
S