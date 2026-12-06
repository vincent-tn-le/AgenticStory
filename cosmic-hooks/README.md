# Mode A Cosmic hooks (overlay)

Minimal invasive **HTTP JSON-RPC** agent control-plane for [P0nk/Cosmic](https://github.com/P0nk/Cosmic) GMS v83.

Cosmic stays an **external clone** (do not vendor WZ/Nexon assets into AgenticStory). This folder is an overlay you apply onto a Cosmic checkout at the pin in `notes/vendor-pins.md`.

## Strategy

| Piece | Where |
| --- | --- |
| Hook sources | `cosmic-hooks/src/main/java/agent/modea/*` |
| One-line startup | Patch `net.server.Server` after “Cosmic is now online” |
| Protocol | JSON-RPC 2.0 over HTTP `POST /rpc` (default `127.0.0.1:8765`; Docker `0.0.0.0:8765`) |
| TS SDK | `packages/maple-sdk` |
| AGPL | Modified Cosmic distributions must ship corresponding source (see `LICENSE-AGPL-NOTE.md`) |

No new Maven dependencies (JDK `HttpServer` + hand-rolled JSON).

## Apply (Windows)

```powershell
cd C:\Repos\cosmic-world
# Cosmic already cloned next to AgenticStory, or:
# git clone https://github.com/P0nk/Cosmic.git
# git -C Cosmic checkout fec53bc7714dc0f1ae3f50b2986cdf2727e0912a

cd C:\path\to\AgenticStory
.\cosmic-hooks\apply.ps1 -CosmicPath C:\Repos\cosmic-world\Cosmic
cd C:\Repos\cosmic-world\Cosmic
docker compose up --build
```

Look for: `Mode A agent control-plane listening on http://0.0.0.0:8765/rpc` (Docker) or `…127.0.0.1:8765/rpc` (host JVM).
Ensure Cosmic’s `docker-compose.override.yml` publishes `8765:8765` (see AgenticStory `compose/`).

## Endpoints

- `GET /health` → `{ ok, service, port }`
- `POST /rpc` → JSON-RPC 2.0

### Methods

| Method | Params | Notes |
| --- | --- | --- |
| `ping` | — | Liveness |
| `session.list` | — | Online characters (needs real client sessions) |
| `session.demo` | — | Headless demo world (no Maple client) |
| `session.attach` | `characterName` | Bind to online char |
| `session.detach` | `token` | Drop agent session |
| `state.get` | `token` | Structured snapshot |
| `action.move` | `token`, `x`, `y` | Face + `movePlayer` + same-map SET_FIELD client sync |
| `action.attack` | `token`, optional `objectId`, `damage` | Ctrl/basic close-range or ranged packet + `damageMonster` (omit `damage` → WATK roll) |
| `action.loot` | `token`, optional `objectId` | Proximity-checked `pickupItem` (no vac) |
| `action.inventory` | `token` | Inventory tabs |
| `login.helpers` | — | Default GM creds + Mode A notes |

Aliases: `getState`, `move`, `attack`, `loot`, `inventory`.

## Env / JVM flags

| Flag | Default |
| --- | --- |
| `agent.modea.enabled` / `AGENT_MODE_A_ENABLED` | `true` |
| `agent.modea.port` / `AGENT_MODE_A_PORT` | `8765` |
| `agent.modea.host` / `AGENT_MODE_A_HOST` (alias `.bind` / `AGENT_MODE_A_BIND`) | `127.0.0.1` outside Docker; `0.0.0.0` in Docker |

Security: keep localhost-only when not publishing a Docker port. Compose override sets `AGENT_MODE_A_HOST=0.0.0.0` and `8765:8765` so the Windows host can `curl` Mode A.

## Smoke without Windows client

Inside a patched Cosmic that is online:

```bash
curl -s http://127.0.0.1:8765/health
curl -s -X POST http://127.0.0.1:8765/rpc -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"session.demo","params":{}}'
```

Use the returned `token` with `state.get` / `action.*`. Live `session.attach` still needs Cosmic-client logged in on Windows.
