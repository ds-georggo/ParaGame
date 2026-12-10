# ParaGame

Prehistoric real-time strategy browser game inspired by Age of Empires II — command dinosaur packs, capture territory camps, harvest Amber, and hold **80% of all camps (8/10)** for **15 seconds** to claim Domination Victory.

## Features
- **Singleplayer & Multiplayer**: Play solo vs 3 smart AI bots or host/join a real-time multiplayer room over **Supabase Realtime Broadcast & Presence** (`paragame-<ROOM_CODE>`) with automatic AI backfill up to 4 factions.
- **10 Dinosaur Camps & 80% Domination**: 4 corner starting camps + 6 neutral camps with 4-second radial capture rings, live Territory Control bar, and a 15-second Domination Victory Countdown.
- **3 Dinosaur Units (Hotkeys `1`, `2`, `3`)**:
  - **Velociraptor**: Fast pack hunter
  - **Triceratops**: Armored tank that shields nearby allied raptors
  - **T-Rex**: Apex predator with heavy bite & area stomp splash
- **Procedural Canvas Graphics & Web Audio**: Custom vector dinosaur silhouettes, dark jungle & volcanic terrain, animated bites/stomps, and synthesized Web Audio sound effects with mute toggle.

## Quick Start
```bash
npm install
npm run dev
```

Configure `.env` with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (excluded from Git via `.gitignore`).
S