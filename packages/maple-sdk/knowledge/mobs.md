# Curated early mobs

| mobId | Name | Typical map | Notes |
| --- | --- | --- | --- |
| 100100 | Snail | Henesys hunting grounds | Trivial; good Mode A smoke target |
| 100101 | Blue Snail | Same | Slightly tankier |
| 100002 | Stump | Near Ellinia / early forests | Confirm Cosmic spawn |
| 1210100 | Pig | Near Henesys fields | Common low-level meso |

Mode A `state.get` returns live `objectId` + `hp` for nearby monsters. Prefer attacking by `objectId` from state, not by static mobId alone.
