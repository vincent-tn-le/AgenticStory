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
| `compose/docker-compose.override.yml` | MySQL healthcheck, `MYSQL_ROOT_HOST=%`, password `cosmic` |
| `compose/env.example` | Port / DB notes |
| `notes/MODE-A-HOOKS.md` | Where Mode A control-plane hooks will plug in later |
| `notes/vendor-pins.md` | Cosmic / Cosmic-client commits verified with this handoff |

## Quick start (Windows)

1. Clone Cosmic + Cosmic-client (Git LFS) next to your play folder (e.g. `C:\Repos\cosmic-world\`).
2. Copy `compose/docker-compose.override.yml` into the Cosmic clone root.
3. In Cosmic `config.yaml` set `DB_PASS: "cosmic"`.
4. `docker compose up --build` until **Cosmic is now online**.
5. Install the client per Cosmic-client README; login `admin` / `admin` (PIN `0000`, PIC `000000`).

Full checklist: [`docs/cosmic-windows-setup.md`](docs/cosmic-windows-setup.md).

## Out of scope (this commit)

- TypeScript agent SDK
- Mode A WebSocket/JSON-RPC control plane (see `notes/MODE-A-HOOKS.md` only)
- Redistributing MapleStory installers or WZ binaries
