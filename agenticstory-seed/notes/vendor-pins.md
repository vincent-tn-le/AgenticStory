# Vendor pins

Pinned while bringing up Phase 1 (local Cosmic world). Re-check tags before upgrading.

| Repo | Ref | Full SHA |
| --- | --- | --- |
| [P0nk/Cosmic](https://github.com/P0nk/Cosmic) | `fec53bc7` | `fec53bc7714dc0f1ae3f50b2986cdf2727e0912a` |
| [P0nk/Cosmic-client](https://github.com/P0nk/Cosmic-client) | `6b7328b` | `6b7328b1593d34a4b134fe6b8a6d20119e526030` |

Notes:

- Cosmic-client release tags track Cosmic versions; prefer matching pairs.
- Client `.exe` / `.wz` require **Git LFS** (or GitHub Release assets).
- Handoff Compose override uses MySQL root password `cosmic` (must match `config.yaml` `DB_PASS`).
