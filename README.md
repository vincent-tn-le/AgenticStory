# MapleStory agent world (Cosmic GMS v83)

Local-first Cosmic handoff for **MMOs for agents**. You host the world; no official Nexon servers.

Repo: https://github.com/vincent-tn-le/AgenticStory

Upstream (do not vendor Nexon assets here):

- Server: [P0nk/Cosmic](https://github.com/P0nk/Cosmic) (AGPL-3.0)
- Client: [P0nk/Cosmic-client](https://github.com/P0nk/Cosmic-client) — use Git LFS

## What’s in this repo

| Path | Purpose |
| --- | --- |
| `docs/cosmic-windows-setup.md` | Windows PC: Docker server + Cosmic-client install + first login |
| `docs/mode-a-windows.md` | Apply Mode A hooks, rebuild Cosmic, run SDK against `:8765` |
| `docs/solo-farm-windows.md` | One solo overnight farm loop (mock dry-run + live attach) |
| `compose/docker-compose.override.yml` | MySQL healthcheck, `MYSQL_ROOT_HOST=%`, password `cosmic`, Mode A `8765:8765` + `AGENT_MODE_A_HOST=0.0.0.0` |
| `compose/env.example` | Port / DB notes |
| `cosmic-hooks/` | Mode A Java overlay + `apply.ps1` / `apply.sh` (not a full Cosmic fork) |
| `packages/maple-sdk/` | TypeScript `sdk.*` + `bot.*` + `npm run farm` solo loop |
| `notes/MODE-A-HOOKS.md` | Hook surfaces + protocol |
| `notes/vendor-pins.md` | Cosmic / Cosmic-client commits verified with this handoff |

## Quick start (Windows world)

1. Clone Cosmic + Cosmic-client (Git LFS) next to your play folder (e.g. `C:\Repos\cosmic-world\`).
2. Copy `compose/docker-compose.override.yml` into the Cosmic clone root.
3. In Cosmic `config.yaml` set `DB_PASS: "cosmic"`.
4. `docker compose up --build` until **Cosmic is now online**.
5. Install the client per Cosmic-client README; login `admin` / `admin` (PIN `0000`, PIC `000000`).

Full checklist: [`docs/cosmic-windows-setup.md`](docs/cosmic-windows-setup.md).

## Mode A (agent control-plane)

```powershell
.\cosmic-hooks\apply.ps1 -CosmicPath C:\Repos\cosmic-world\Cosmic
# rebuild Cosmic, then:
cd packages\maple-sdk
npm install
npm run smoke -- --url http://127.0.0.1:8765
npm run farm -- --mock --ticks 30          # any machine
npm run farm -- --url http://127.0.0.1:8765 --attach Admin --duration 3600
```

Details: [`docs/mode-a-windows.md`](docs/mode-a-windows.md), overnight: [`docs/solo-farm-windows.md`](docs/solo-farm-windows.md). Cloud agents can run `npm test` / `npm run farm -- --mock` (no Windows client).

## Vendor strategy

- **Do not** submodule the full Cosmic tree here (huge WZ; AGPL distribution boundary).
- Keep Cosmic as a **sibling clone** at the pin in `notes/vendor-pins.md`.
- Mode A ships as a **copy + one Server.java patch** overlay (`cosmic-hooks/`).
- Optional later: publish a thin Cosmic fork that already contains the overlay for easier pulls.

## Out of scope (still)

- TypeScript Maple packet client
- Official Nexon botting
- Multi-agent / shared shard (after one solo bot is solid)
- Redistributing MapleStory installers or WZ binaries
