# Mode A hook points (Cosmic control-plane)

Mode A is implemented as an **overlay** in this repo: `cosmic-hooks/`. Apply onto a Cosmic checkout with `cosmic-hooks/apply.ps1` (Windows) or `apply.sh`.

## Attachment surfaces (used)

1. **`net.server.Server`** — after “Cosmic is now online”, start `agent.modea.AgentControlPlane` (HTTP JSON-RPC on `127.0.0.1:8765` by default; `0.0.0.0` in Docker + published `8765`).
2. **`client.Character` / `server.maps.MapleMap`** — `state.get`, `action.move` (`movePlayer`), `action.attack` (`damageMonster`), `action.loot` (`pickupItem`), inventory tabs.
3. **Online player storage** — `session.list` / `session.attach` via world/channel `PlayerStorage`.
4. **`session.demo`** — in-process demo world for protocol smoke **without** Cosmic-client.

## Design notes

- Prefer driving an **in-process** player session (Mode A) over reverse-engineering the Windows client.
- Keep the agent port off Maple login/channel ports (8484 / 7575+).
- No new Maven deps (JDK `HttpServer` + small JSON helper).
- AGPL: distributing a modified Cosmic server requires sharing corresponding source (`cosmic-hooks/LICENSE-AGPL-NOTE.md`).

## Protocol (MVP)

JSON-RPC 2.0 · `POST http://127.0.0.1:8765/rpc`

Methods: `ping`, `session.list|demo|attach|detach`, `state.get`, `action.move|attack|loot|inventory`, `login.helpers`.

TS client: `packages/maple-sdk` — `sdk.*` plumbing, `bot.*` porcelain, `npm run farm` solo loop.

Windows runbooks: `docs/mode-a-windows.md`, `docs/solo-farm-windows.md`.
