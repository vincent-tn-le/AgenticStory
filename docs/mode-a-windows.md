# Mode A on Windows — Cosmic hooks + maple-sdk

Run the **Mode A agent control-plane** inside your local Cosmic server, then talk to it from the TypeScript SDK. This is **not** a packet client.

Prerequisites: Phase 1 world up — see [`cosmic-windows-setup.md`](./cosmic-windows-setup.md).

## Layout

```
C:\Repos\cosmic-world\
  Cosmic\                 ← P0nk/Cosmic @ pin in notes/vendor-pins.md
  Cosmic-client\          ← Windows client
AgenticStory\             ← this repo (git handoff)
  cosmic-hooks\           ← Java overlay + apply.ps1
  packages\maple-sdk\     ← TypeScript SDK
```

Cosmic is **not** vendored into AgenticStory (WZ / AGPL boundary). Apply the overlay onto your Cosmic clone.

## 1) Apply hooks

```powershell
cd C:\path\to\AgenticStory
.\cosmic-hooks\apply.ps1 -CosmicPath C:\Repos\cosmic-world\Cosmic
```

This copies `agent.modea.*` into Cosmic and patches `Server.java` to start the control-plane after **Cosmic is now online**.

## 2) Rebuild / restart Cosmic

```powershell
cd C:\Repos\cosmic-world\Cosmic
docker compose up --build
```

Or IDE / `.\mvnw.cmd clean package` + `launch.bat`.

Log line to expect:

```text
Mode A agent control-plane listening on http://127.0.0.1:8765/rpc
```

Quick check:

```powershell
curl http://127.0.0.1:8765/health
```

## 3) Headless smoke (no Maple client)

Protocol works with `session.demo` even when nobody is logged into Cosmic-client:

```powershell
cd C:\path\to\AgenticStory\packages\maple-sdk
npm install
npm run smoke -- --url http://127.0.0.1:8765
```

## 4) Live character (needs Cosmic-client)

1. Launch `HeavenMS-localhost-WINDOW.exe`, login `admin` / `admin` (PIN `0000`, PIC `000000`), enter a map.
2. Attach by character name:

```powershell
npm run smoke -- --url http://127.0.0.1:8765 --attach Admin
```

Or in code:

```ts
import { connect } from "@agenticstory/maple-sdk";
const sdk = await connect({ url: "http://127.0.0.1:8765" });
await sdk.attach("Admin");
console.log(await sdk.getState());
await sdk.move(200, -100);
```

## Ports

| Port | Role |
| --- | --- |
| 8484 | Maple login |
| 7575+ | Maple channels |
| **8765** | Mode A HTTP JSON-RPC (`/rpc`, `/health`) |

Keep 8765 off the game ports. Bind defaults to `127.0.0.1`.

## What still needs your Windows PC

| Capability | Cloud VM | Your Windows Cosmic |
| --- | --- | --- |
| SDK + mock plane protocol smoke | Yes | Optional |
| Patched Cosmic + `session.demo` | Needs full Cosmic+MySQL bring-up | Yes |
| `session.attach` + real map/mobs/loot | No (no client) | Yes — Cosmic-client logged in |
| Solo farm loop (`npm run farm`) | Mock dry-run | Live overnight with client attached |

Solo overnight steps: [`solo-farm-windows.md`](./solo-farm-windows.md).

## Disable Mode A

JVM: `-Dagent.modea.enabled=false`  
Env: `AGENT_MODE_A_ENABLED=false`
