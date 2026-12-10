# ParaGame

Prehistoric real-time strategy browser game inspired by Age of Empires II — command dinosaur packs, capture territory camps, harvest Amber, and hold **80% of all camps (8/10)** for **15 seconds** to claim Domination Victory.

## Features
- **Singleplayer & Multiplayer**: Play solo vs 3 smart AI bots or host/join a real-time room over **Supabase Realtime Broadcast & Presence** (`paragame-<ROOM_CODE>`); empty slots are filled with AI bots up to 4 factions.
- **Daylight prehistoric map with 3-stage Fog of War**: unexplored (dark), explored (dimmed, enemies hidden) and active vision, on both the main canvas and the minimap.
- **10 camps & 80% Domination**: 4 corner Great Nests + 6 neutral nests guarded by feral dinosaurs. Camps are captured in 4s and give passive Amber. Hold 8/10 camps for 15s to win.
- **Resources**: Food (berry bushes), Wood (trees), Stone (rock outcrops) gathered by **Foragers**, who auto-return loads to the nearest nest/building.
- **Tech tree**: Great Nest trains Forager `[Q]` and Velociraptor `[W]`. Herbivore Enclosure → Triceratops `[E]`, Sky Roost → Pteranodon `[F]` (flies over water, huge vision, ground shadow), Apex Arena → T-Rex `[T]`. Build with `Z` / `X` / `C`.
- **Controls**: left-drag select, right-click move/attack/gather/capture, `A` attack-move, `S` stop, `H` hold, `R` rally point, `Space` select army, `Ctrl+1/2/3` assign and `1/2/3` select control groups, arrow keys / screen edge / mouse wheel for the camera, minimap click-drag.
- **Procedural Canvas graphics & Web Audio**: no image files; synthesized sound effects with a mute toggle (`M`).

## Quick Start
```bash
npm install
npm run dev
```

Configure `.env` with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (excluded from Git via `.gitignore`).
S