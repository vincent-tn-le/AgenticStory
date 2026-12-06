# Solo farm starter — Henesys strip

**Goal:** one bot stays alive, kills nearby mobs, loots mesos/drops, overnight.

## Strategy (MVP)

1. Log Cosmic-client into a beginner/GM char on a hunting map (not town).
2. Attach Mode A: `npm run farm -- --url http://127.0.0.1:8765 --attach <CharName> --duration 28800`
3. Loop priority: **loot → kill nearest → heal-pause if HP low**.
4. Stay on one map; no multi-map navigation yet.

## Suggested first maps

- Hunting Ground I/II near Henesys (`104040000` / `104040001`) if your Cosmic spawn tables match GMS-ish defaults.
- Mock dry-run uses Henesys town id `100000000` with demo snails only.

## Stay alive

Mode A does not ship `useItem` yet. The farm loop **pauses combat** under ~35% HP and prefers looting while HP recovers (live: avoid standing in dense aggro; mock: soft regen).

## Dry-run without Windows client

```bash
cd packages/maple-sdk
npm run farm -- --mock --ticks 40
```
