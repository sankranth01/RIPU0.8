# SkyBed Wars

A 3D voxel Bed Wars arena game featuring four floating team islands, diamond shrine islands, a central emerald citadel, low-poly mech units, soft shadows, selective emissive bloom, procedural noise textures, an item shop, team upgrades, AI squad/solo bots, and synthesized Web Audio sound effects.

## Game Modes

- **4v4v4v4 Squad**: 16 players across Red, Blue, Yellow, and Green teams.
- **1v1v1v1 Solo**: 4-team free-for-all duel.

## Quick Start

### Prerequisites

- Node.js 20 or newer
- npm

### Run Locally

1. Install dependencies:

   ```bash
   npm install
   ```

2. Start the development server:

   ```bash
   npm run dev
   ```

3. Open the printed local URL in your browser (defaults to port `3000`).

### Run Unit Tests

```bash
npx tsx --test src/game/rules.test.ts
```

### Type-Check & Production Build

```bash
npm run lint
npm run build
```

## Controls

- **Move**: `WASD` (or on-screen D-pad on touch / compact horizontal screens)
- **Aim / Look**: Drag screen, move mouse, optional **Lock Aim** button (desktop), or `Q` / `J` / `L` / `I` / `K`
- **Jump**: `Space`
- **Attack / Mine**: Left-click (or **Hit** button)
- **Place Block / Use Item**: Right-click or `V` (or **Place** button)
- **Item Shop & Team Upgrades**: `B` (or `E` near Shop NPC, `F` near Upgrades NPC)
- **Hotbar Slots**: `1`–`8`
- **Scoreboard**: `Tab`
- **Mute Audio**: `M`
- **Pause**: `P` or `Esc`
- **Fullscreen**: Corner fullscreen button on the title screen and top-right HUD bar

## Project Structure

- `src/App.tsx`: Top-level app shell, fullscreen handler, and engine lifecycle wrapper
- `src/components/TitleScreen.tsx`: Live flyover title screen, mode selector, download button, and fullscreen toggle
- `src/components/HudOverlay.tsx`: Team bed strip, resources, reactive crosshair, hotbar, touch controls, scoreboard, pause/gameover modals
- `src/components/ShopModal.tsx`: Item shop and team upgrades modal
- `src/components/GameIcons.tsx`: Crisp custom SVG icons for items, beds, and resources
- `src/game/engine.ts`: Three.js WebGL renderer, soft shadows, selective bloom composer, physics, combat, generators, and bot AI
- `src/game/world.ts`: Procedural floating island generator with fBM sculpted undersides and mech structures
- `src/game/models.ts`: Low-poly mech rigs, bed pods, NPCs, pickups, sky dome, and first-person weapons
- `src/game/textures.ts`: Procedural 32×32 fBM canvas textures and emissive material bank
- `src/game/rules.ts`: Pure game rules, ray-AABB intersection, shop/upgrade economics, and win conditions
- `src/game/rules.test.ts`: Automated `node:test` suite covering core mechanics
- `src/game/types.ts`: Shared constants, team definitions, block types, and state interfaces
- `src/game/audio.ts`: Procedural Web Audio API sound effects
