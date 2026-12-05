# `@agenticstory/maple-sdk`

TypeScript **plumbing** for Mode A (Cosmic server control-plane). Structured state in; async action RPCs out. Not a packet client.

## Install (from this repo)

```bash
cd packages/maple-sdk
npm install
npm test          # mock control-plane smoke
npm run smoke -- --mock
```

Against a patched Cosmic on Windows:

```bash
npm run smoke -- --url http://127.0.0.1:8765
# or attach a live character after Cosmic-client login:
npm run smoke -- --url http://127.0.0.1:8765 --attach Admin
```

## Usage

```ts
import { connect } from "@agenticstory/maple-sdk";

const sdk = await connect({ url: "http://127.0.0.1:8765" });
await sdk.demo();                 // headless protocol smoke
// await sdk.attach("Admin");     // live Cosmic character

const state = await sdk.getState();
await sdk.move(state.player.x + 40, state.player.y);
await sdk.attack({ damage: 1000 });
await sdk.loot();
await sdk.inventory();
```

Porcelain (`bot.navigateTo`, etc.) is intentionally deferred.
