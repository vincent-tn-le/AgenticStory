# Mode A hook points (future — not Phase 1)

Phase 1 only boots a playable local world. Mode A (server control-plane for agents) comes later on a Cosmic fork.

## Recommended attachment surfaces

1. **`net.server.Server`** (`src/main/java/net/server/Server.java`)
   - `main` / `init` — start a WS or JSON-RPC agent listener after worlds/channels bind (after the “Cosmic is now online” path ~line 942).
2. **`client.Client`** — Netty channel handler for a real Maple session; useful to mirror or attach an agent-backed session.
3. **`client.Character`** — in-process player state (map, inventory, combat); primary `getState` source for Mode A.
4. **`net.server.channel.handlers.*`** — packet handlers for move/attack/NPC/inventory; prefer calling existing server methods over inventing parallel game rules.

## Design notes

- Prefer driving an **in-process** player session (Mode A) over reverse-engineering the Windows client for MVP.
- Keep the agent port off the Maple login/channel ports (8484 / 7575+).
- AGPL: distributing a modified Cosmic server requires sharing corresponding source.
