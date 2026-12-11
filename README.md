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

### First expedition

Choose **Play solo** for a skirmish, **Multiplayer** to join friends, or **Learn to play** for guided practice. The lesson advances when you select a Forager, deliver wood, hatch a Raptor and capture a nest. Rival clans wait during practice; the practice nest has no feral guards. Leave at any time or start a fresh solo match after the lesson.

The menu paints over an illustrated valley immediately. A small animated 3D herd loads behind it after the browser is idle, not as a prerequisite for playing. Scenery is capped at 24 FPS, pauses in hidden tabs and starts still for reduced-motion or data-saving preferences. **Pause scenery** keeps the current view. Commander settings and the field guide open on demand; invite links open straight into the room.

### Velociraptor field study

Select **Raptor study** in the lobby to compare **Classic** and **Feathered** at the same camera angle. Choose **Idle**, **Run**, or **Bite** to inspect the motion. During play, select a Raptor (or press **Space** with your starter army) and use the same switch in **Field notes** at normal game zoom. This choice is local: orders, hit radius, stats, and multiplayer snapshots do not change.

The feathered model, *Ochreplume*, is original ParaGame artwork. Its [game asset](./src/assets/models/ochre-raptor.glb) contains the weighted skeleton, painted flank atlas and three animation clips. Only the feather crest takes the clan colour. Other species still use their existing models. The asset loads on demand; the classic rig remains playable while loading or on a load error.

To edit or regenerate the asset, run `npm run art:raptor` with Node 20.17+ after modifying the [offline sculpt and animation source](./tools/sculpt-raptor.mjs). No external models or texture services are required.

### Visual design references

The fixed command grid and contextual details draw on [Kevin Hustler's Age of Empires IV UX retrospective](https://kevinhustler.me/aoe4). The charcoal, bone and ochre palette is inspired by the [pigments of Lascaux](https://archeologie.culture.gouv.fr/lascaux/fr/la-matiere-premiere). Opaque text panels, distinct silhouettes and lock symbols follow the legibility principles in [Xbox Accessibility Guideline 102](https://docs.xbox.com/build/game-principles/accessibility/xag-deep-dives/xag-102-contrast). The artwork is original; no reference-game assets are used.

## Quick Start
```bash
npm install
npm run dev
```

Configure `.env` with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (excluded from Git via `.gitignore`).
S