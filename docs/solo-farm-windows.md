# Solo farm loop on Windows (overnight)

One bot. **Move toward mobs → face + Ctrl/basic attack → loot nearby drops → stay alive.** Uses `@agenticstory/maple-sdk` against Mode A (`:8765`).

Prerequisites: Phase 1 Cosmic world + Mode A hooks applied — see [`cosmic-windows-setup.md`](./cosmic-windows-setup.md) and [`mode-a-windows.md`](./mode-a-windows.md). Re-apply hooks after any Cosmic Java upgrade: see [`notes/MODE-A-HOOKS.md`](../notes/MODE-A-HOOKS.md).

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
3. Pick **Admin warrior or bowman**, enter a **hunting map** (not town). Confirm snails/mobs on screen. Bowman: carry arrows in USE.
4. Optional: `@hide` if GM hide is on so mobs aggro normally.
5. Attach and run (example: 8 hours = `28800`). **Do not pass `--damage` on live** — Mode A rolls Ctrl/basic WATK swings so the client shows face + attack:

```powershell
cd C:\path\to\AgenticStory\packages\maple-sdk
npm install
npm run farm -- --url http://127.0.0.1:8765 --attach Admin --duration 28800
```

Bowman stand-off (stay further back):

```powershell
npm run farm -- --url http://127.0.0.1:8765 --attach Admin --approach 120 --duration 28800
```

Useful flags:

| Flag | Meaning |
| --- | --- |
| `--ticks N` | Stop after N loop iterations |
| `--duration SEC` | Wall-clock budget in seconds |
| `--tick-ms MS` | Pause between ticks (default 200) |
| `--damage N` | Override damage (mock/demo; **omit on live**) |
| `--approach N` | Horizontal stand-off before swinging (default 40; bow ~120) |
| `--quiet` | Less per-tick logging |
| `--no-knowledge` | Skip printing curated starter stub |

Leave the client window open and the character online. Detach happens when the CLI exits.

## Loop behavior

Priority each tick:

1. **Stay alive** — if HP &lt; ~35%, pause combat and prefer loot (no `useItem` RPC yet).
2. **Loot** nearest drop that is not on a skip cooldown — must be in range (no vac).
3. On loot fail (`too_far` / `not_available` / …) → **skip that drop** (~8s) and **prefer kill**.
4. **Kill** nearest mob: move beside it → face → Ctrl/basic attack packet until dead.
5. Else **wander** slightly and wait for spawns.

Porcelain lives in `packages/maple-sdk/src/bot.ts`. Curated stubs: `packages/maple-sdk/knowledge/`.

## What you should see in Cosmic-client

| Before (broken) | After (this PR) |
| --- | --- |
| Mobs die with no swing | Character relocates toward mob, faces it, plays basic attack |
| Loot from across the map (vac) | Bot moves next to drop; far/locked drops are skipped |
| `--damage 1000` one-shots | Live omits damage → WATK-based swings |

## What still needs your live Cosmic / client

| Capability | Mock | Cosmic demo | Live attach |
| --- | --- | --- | --- |
| Protocol + farm CLI | Yes | Yes | Yes |
| Visible move (client sprite sync) | Simulated | Demo coords | Same-map SET_FIELD relocate |
| Visible Ctrl/basic attack | Simulated | Demo HP | close-range / ranged opcode + damage |
| Real footholds / ladders | No | No | Partial |
| Potion `useItem` | Soft regen instead | Soft / demo | Not wired — pause under low HP |
| Unattended 8h grind | Simulated ticks | Headless demo mobs | **Needs client online on hunting map** |

## Stop / recovery

- `Ctrl+C` the farm CLI (session detach best-effort).
- If Mode A dies with Cosmic, restart Cosmic and re-attach.
- After pulling AgenticStory hook changes: re-run `.\cosmic-hooks\apply.ps1` and rebuild Cosmic (see Mode A hooks note).
- Disable Mode A: `-Dagent.modea.enabled=false` or `AGENT_MODE_A_ENABLED=false`.
