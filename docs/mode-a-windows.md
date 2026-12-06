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

**Re-apply whenever Cosmic Java or AgenticStory hooks change** (pull Cosmic, edit `Server.java`, or pull new `cosmic-hooks/`). Full checklist: [`notes/MODE-A-HOOKS.md`](../notes/MODE-A-HOOKS.md) § Re-apply.

## 2) Compose override (Docker host access)

If Cosmic runs in Docker, copy (or re-copy) AgenticStory’s override into the Cosmic root so Mode A is published and reachable from Windows:

```powershell
Copy-Item C:\path\to\AgenticStory\compose\docker-compose.override.yml C:\Repos\cosmic-world\Cosmic\docker-compose.override.yml -Force
```

That override:

- publishes **`8765:8765`** on the `maplestory` service
- sets **`AGENT_MODE_A_HOST=0.0.0.0`** so the process is not stuck on container loopback

Without those two pieces, Cosmic logs can show Mode A “listening” while `curl http://127.0.0.1:8765/health` on the **host** still fails.

**Security:** Outside Docker, Mode A still defaults to **`127.0.0.1`** (localhost-only). Only bind `0.0.0.0` when you intentionally publish the port (Compose does this for you). Override anytime with `AGENT_MODE_A_HOST` / `AGENT_MODE_A_BIND` or `-Dagent.modea.host=…`.

## 3) Rebuild / restart Cosmic

```powershell
cd C:\Repos\cosmic-world\Cosmic
docker compose up --build
```

Or IDE / `.\mvnw.cmd clean package` + `launch.bat` (host process → localhost bind is fine; no port publish needed).

Log line to expect (Docker):

```text
Mode A agent control-plane listening on http://0.0.0.0:8765/rpc
```

Non-Docker / IDE:

```text
Mode A agent control-plane listening on http://127.0.0.1:8765/rpc
```

Quick check **from the Windows host** (not inside the container):

```powershell
curl http://127.0.0.1:8765/health
```

Expect JSON like `{"ok":true,"service":"mode-a","port":8765}`.

## 4) Headless smoke (no Maple client)

Protocol works with `session.demo` even when nobody is logged into Cosmic-client:

```powershell
cd C:\path\to\AgenticStory\packages\maple-sdk
npm install
npm run smoke -- --url http://127.0.0.1:8765
```

## 5) Live character (needs Cosmic-client)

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
await sdk.move(200, -100);          // relocates + syncs client sprite
await sdk.attack({ objectId });     // omit damage → Ctrl/basic WATK swing
```

Live farm (visible move + attack): [`solo-farm-windows.md`](./solo-farm-windows.md).

## Ports

| Port | Role |
| --- | --- |
| 8484 | Maple login |
| 7575+ | Maple channels |
| **8765** | Mode A HTTP JSON-RPC (`/rpc`, `/health`) |

Keep 8765 off the game ports. Bind defaults to `127.0.0.1` on the host JVM; Docker defaults to `0.0.0.0` plus published `8765:8765`.

## What still needs your Windows PC

| Capability | Cloud VM | Your Windows Cosmic |
| --- | --- | --- |
| SDK + mock plane protocol smoke | Yes | Optional |
| Patched Cosmic + `session.demo` | Needs full Cosmic+MySQL bring-up | Yes |
| `session.attach` + real map/mobs/loot | No (no client) | Yes — Cosmic-client logged in |
| Solo farm loop (`npm run farm`) | Mock dry-run | Live overnight with client attached |

Solo overnight steps: [`solo-farm-windows.md`](./solo-farm-windows.md).

## Bind / disable

| Flag | Default |
| --- | --- |
| `agent.modea.host` / `AGENT_MODE_A_HOST` (alias: `.bind` / `AGENT_MODE_A_BIND`) | `127.0.0.1` outside Docker; `0.0.0.0` in Docker |
| `agent.modea.port` / `AGENT_MODE_A_PORT` | `8765` |
| `agent.modea.enabled` / `AGENT_MODE_A_ENABLED` | `true` |

Disable: JVM `-Dagent.modea.enabled=false` or env `AGENT_MODE_A_ENABLED=false`.
