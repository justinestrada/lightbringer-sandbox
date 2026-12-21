# Lightbringer — Phase 0

A clean, scalable foundation for a 3D MMORPG: **authoritative Rust game server** + **TypeScript / Three.js client**. Phase 0 is intentionally narrow — free player movement and a free orbit camera in a shared world — so the core feel is solid before combat, inventory, or quests.

## Tech stack

| Layer | Choice | Why |
| --- | --- | --- |
| Game server | **Rust** + `tokio` + `axum` WebSockets | Memory-safe, high concurrency, fixed-tick sim that can grow into sharded zones / ECS |
| Client | **TypeScript** + **Vite** + **Three.js** | Fast iteration, typed protocol, industry-standard WebGL rendering |
| Transport | JSON WebSocket messages | Simple to debug in Phase 0; swap to binary later without changing architecture |
| Delivery | Server serves `client/dist` + `/ws` | One process to run locally; Vite proxy for hot-reload during development |

## Architecture

```
Browser (Three.js)
  ├─ Input → client prediction (instant feel)
  ├─ Orbit camera (yaw/pitch clamp, zoom, ground clearance)
  └─ WebSocket ──► Rust authoritative server
                      ├─ Fixed 20 Hz sim tick
                      ├─ Zone world state (players + static obstacles)
                      └─ Snapshot broadcast to all peers
```

**Authoritative server** owns positions, jumps, gravity, and obstacle collision. Clients predict locally and reconcile against snapshots so controls feel instant under latency.

**Zone-shaped world state** (`Zone` → players + static geometry) is the future sharding boundary. Phase 0 runs a single zone (`sanctum_plaza`); later phases add more zones and move players between them without rewriting the net loop.

**Protocol** (`join` / `input` / `snapshot` / `welcome`) is versioned and small. Extending it for combat or inventory is additive.

## Controls

- **W A S D** / arrow keys — camera-relative move
- **Space** — jump
- **Shift** — sprint
- **Right-drag** — orbit look (or left-click for pointer lock)
- **Scroll** — zoom

## Run locally

### Prerequisites

- Rust (1.75+ / stable)
- Node.js 20+

### 1. Build the client

```bash
cd client
npm install
npm run build
cd ..
```

### 2. Run the server (serves client + WebSocket)

```bash
cd server
cargo run --release
```

Open **http://127.0.0.1:8080** — open two tabs to see each other move.

### Dev mode (hot reload)

Terminal A — game server:

```bash
cd server && cargo run
```

Terminal B — Vite (proxies `/ws` → `:8080`):

```bash
cd client && npm install && npm run dev
```

Open **http://127.0.0.1:5173**.

### Health check

```bash
curl http://127.0.0.1:8080/health
```

## Project layout

```
client/                 Vite + Three.js client
  src/
    main.ts             Bootstrap / game loop
    input.ts            Keyboard + orbit pointer
    camera.ts           Third-person orbit camera
    prediction.ts       Client-side movement prediction
    network.ts          WebSocket client
    sceneWorld.ts       Plaza, lights, landmarks
    avatar.ts           Player meshes
    protocol.ts         Shared message types
server/                 Authoritative Rust server
  src/
    main.rs             HTTP + WS + tick loop
    net.rs              Sessions / broadcast
    sim.rs              Fixed-tick movement & collision
    world.rs            Zone / world containers
    protocol.rs         Wire protocol
```

## Scaling into later phases

Phase 0 deliberately stops at locomotion + camera + multi-client presence. The same skeleton grows cleanly:

1. **Phase 1 — entities / ECS** — replace `HashMap<Uuid, Player>` guts with an ECS (e.g. `hecs` / `bevy_ecs`) while keeping zone boundaries and the tick loop.
2. **Phase 2 — sharding** — run multiple `Zone` sims (threads or processes); route sockets by zone; add handoff messages.
3. **Phase 3 — gameplay** — combat, inventory, quests as systems that read/write component data; protocol gains typed event channels.
4. **Phase 4 — persistence & auth** — login service, character DB, interest management / AOI before broad snapshots.

Binary protocols, interest culling, and dedicated zone workers are optimizations on top of this layout — not a rewrite.
