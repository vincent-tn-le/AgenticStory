# `@agenticstory/maple-sdk`

TypeScript SDK for Mode A (Cosmic server control-plane). Structured state in; async action RPCs out. Not a packet client.

- **`sdk.*`** — plumbing: `connect`, `getState`, move / attack / loot / inventory, `waitForCondition`
- **`bot.*`** — porcelain: `navigateTo`, `portalTo`, `killMob`, `lootItem`
- **`runFarmLoop`** — one solo overnight-style farm (loot → kill → stay alive)

## Install (from this repo)

```bash
cd packages/maple-sdk
npm install
npm test
npm run smoke -- --mock
npm run farm -- --mock --ticks 30
```

Against a patched Cosmic on Windows:

```bash
# headless demo world inside Cosmic (no Maple client)
npm run farm -- --url http://127.0.0.1:8765 --ticks 50

# live character after Cosmic-client login
npm run farm -- --url http://127.0.0.1:8765 --attach Admin --duration 3600
```

Overnight runbook: [`docs/solo-farm-windows.md`](../../docs/solo-farm-windows.md).

## Usage

```ts
import { connect, createBot, runFarmLoop } from "@agenticstory/maple-sdk";

const sdk = await connect({ url: "http://127.0.0.1:8765" });
await sdk.demo();                 // or sdk.attach("Admin")
const bot = createBot(sdk);
await bot.killMob({ damage: 1000 });
await bot.lootItem();

await runFarmLoop(sdk, { ticks: 40, onTick: console.log });
```

## Knowledge stubs

Curated markdown under `knowledge/` (maps, early mobs, Henesys starter). The farm CLI prints the starter stub unless `--no-knowledge`.

## Scope

One solo bot. No multi-agent. Navigation is best-effort same-map move (no foothold graph yet).
