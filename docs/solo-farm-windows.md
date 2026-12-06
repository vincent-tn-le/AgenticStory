# Solo farm loop on Windows (overnight)

One bot. Kill nearby mobs → loot drops → stay alive. Uses `@agenticstory/maple-sdk` against Mode A (`:8765`).

Prerequisites: Phase 1 Cosmic world + Mode A hooks applied — see [`cosmic-windows-setup.md`](./cosmic-windows-setup.md) and [`mode-a-windows.md`](./mode-a-windows.md).

## What you can run without the Maple client

| Mode | Needs Cosmic | Needs Cosmic-client | Command |
| --- | --- | --- | --- |
| **Mock dry-run** | No | No | `npm run farm -- --mock --ticks 40` |
| **Cosmic `session.demo`** | Yes (hooks on) | No | `npm run farm -- --url http://127.0.0.1:8765 --ticks 50` |
| **Live overnight** | Yes | Yes (char in map) | `npm run farm -- --url http://127.0.0.1:8765 --attach <Name> --duration 28800` |

Cloud / Mac agents should use **mock**. Vincent’s overnight grind needs **live attach**.

## Dry-run (any machine)

```powershell
cd C:\path\to\AgenticStory\packages\maple-sdk
npm install
npm test
npm run farm -- --mock --ticks 40
```

Mock plane respawns snails, soft-drains HP on swings, and regenerates so the stay-alive branch exercises without Cosmic.

## Live overnight (Windows + Cosmic + client)

1. Start MySQL + Cosmic with Mode A listening on `http://127.0.0.1:8765/health`.
2. Launch Cosmic-client, login (`admin` / `admin`, PIN `0000`, PIC `000000`).
3. Enter a **hunting map** (not town). Confirm snails/mobs on screen.
4. Attach and run for N seconds (example: 8 hours = `28800`):

```powershell
cd C:\path\to\AgenticStory\packages\maple-sdk
npm install
npm run farm -- --url http://127.0.0.1:8765 --attach Admin --duration 28800
```

Useful flags:

| Flag | Meaning |
| --- | --- |
| `--ticks N` | Stop after N loop iterations |
| `--duration SEC` | Wall-clock budget in seconds |
| `--tick-ms MS` | Pause between ticks (default 200) |
| `--damage N` | Damage per Mode A attack (default 1000) |
| `--quiet` | Less per-tick logging |
| `--no-knowledge` | Skip printing curated starter stub |

Leave the client window open and the character online. Detach happens when the CLI exits.

## Loop behavior

Priority each tick:

1. **Stay alive** — if HP &lt; ~35%, pause combat and prefer loot (no `useItem` RPC yet).
2. **Loot** nearest drop.
3. **Kill** nearest mob (`bot.killMob` → move + attack until dead).
4. Else **wander** slightly and wait for spawns.

Porcelain lives in `packages/maple-sdk/src/bot.ts`. Curated stubs: `packages/maple-sdk/knowledge/`.

## What still needs your live Cosmic / client

| Capability | Mock | Cosmic demo | Live attach |
| --- | --- | --- | --- |
| Protocol + farm CLI | Yes | Yes | Yes |
| Real map footholds / portals | No | No | Partial (move only; warp not forced) |
| Real mob aggro / player damage | Simulated lightly | Demo world | Real map — watch HP |
| Potion `useItem` | Soft regen instead | Soft / demo | Not wired — pause under low HP |
| Unattended 8h grind | Simulated ticks | Headless demo mobs | **Needs client online on hunting map** |

## Stop / recovery

- `Ctrl+C` the farm CLI (session detach best-effort).
- If Mode A dies with Cosmic, restart Cosmic and re-attach.
- Disable Mode A: `-Dagent.modea.enabled=false` or `AGENT_MODE_A_ENABLED=false`.
