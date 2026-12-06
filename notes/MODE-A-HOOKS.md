# Mode A hook points (Cosmic control-plane)

Mode A is implemented as an **overlay** in this repo: `cosmic-hooks/`. Apply onto a Cosmic checkout with `cosmic-hooks/apply.ps1` (Windows) or `apply.sh`.

## Attachment surfaces (used)

1. **`net.server.Server`** — after “Cosmic is now online”, start `agent.modea.AgentControlPlane` (HTTP JSON-RPC on `127.0.0.1:8765` by default; `0.0.0.0` in Docker + published `8765`).
2. **`client.Character` / `server.maps.MapleMap`** — `state.get`, `action.move` (position + same-map SET_FIELD client sync), `action.attack` (Ctrl/basic close-range or ranged attack packet + `damageMonster`), `action.loot` (proximity-checked `pickupItem`), inventory tabs.
3. **Online player storage** — `session.list` / `session.attach` via world/channel `PlayerStorage`.
4. **`session.demo`** — in-process demo world for protocol smoke **without** Cosmic-client.

## Design notes

- Prefer driving an **in-process** player session (Mode A) over reverse-engineering the Windows client.
- Live combat must look like default Maple controls: **face mob → basic attack** (skill `0` / Ctrl path), not silent map-wide kill or vac loot.
- Keep the agent port off Maple login/channel ports (8484 / 7575+).
- No new Maven deps (JDK `HttpServer` + small JSON helper).
- AGPL: distributing a modified Cosmic server requires sharing corresponding source (`cosmic-hooks/LICENSE-AGPL-NOTE.md`).

## Protocol (MVP)

JSON-RPC 2.0 · `POST http://127.0.0.1:8765/rpc`

Methods: `ping`, `session.list|demo|attach|detach`, `state.get`, `action.move|attack|loot|inventory`, `login.helpers`.

TS client: `packages/maple-sdk` — `sdk.*` plumbing, `bot.*` porcelain, `npm run farm` solo loop.

Windows runbooks: `docs/mode-a-windows.md`, `docs/solo-farm-windows.md`.

## Re-apply hooks after Cosmic Java changes

Whenever you `git pull` Cosmic, change `Server.java`, or pull new AgenticStory hook sources, **re-apply the overlay** then rebuild. Apply is idempotent for the `Server.java` start line (skips if already patched) and always refreshes `agent/modea/*.java`.

```powershell
cd C:\path\to\AgenticStory
git pull

# Refresh Mode A Java into your Cosmic tree (pin in notes/vendor-pins.md)
.\cosmic-hooks\apply.ps1 -CosmicPath C:\Repos\cosmic-world\Cosmic

# Keep Docker host bind for :8765 if you use Compose
Copy-Item .\compose\docker-compose.override.yml C:\Repos\cosmic-world\Cosmic\docker-compose.override.yml -Force

cd C:\Repos\cosmic-world\Cosmic
docker compose up --build
# or: .\mvnw.cmd clean package  +  launch.bat / IDE Run

curl http://127.0.0.1:8765/health
```

Linux / cloud Cosmic checkout:

```bash
./cosmic-hooks/apply.sh /path/to/Cosmic
```

If `apply.ps1` cannot find the “Cosmic is now online” log line (upstream refactored `Server.java`), update `cosmic-hooks/patches/Server.java.snippet.txt` / the needle in `apply.ps1` to match the new init path, then re-run apply.

Confirm log: `Mode A agent control-plane listening on http://…:8765/rpc`.
