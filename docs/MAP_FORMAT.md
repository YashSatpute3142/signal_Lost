# Map format (v1)

One JSON file per facility. Real facilities: `apps/server/src/game/maps/`. Test map: `packages/game-core/maps/`.

| Key | Meaning |
|---|---|
| id, name, version | version goes up when the layout changes |
| tiles | rows of text: `#` wall, `.` floor, `o` obstacle (blocks movement, not sight) |
| spawn | `{x, y}` tile where the Explorer starts |
| rooms | `{id, name, x, y, w, h}` |
| doors | `{id, x, y, state, electronic}`; state is LOCKED, CLOSED or OPEN |
| objects | `{id, type, x, y}`; ACCESS_CARD, BATTERY, GENERATOR, TERMINAL, RESEARCH_DATA, EXTRACTION, HAZARD |
| cameras | `{id, name, x, y, radius}` |

Map coordinates are whole tiles. The Explorer's position is in tiles with decimals (pixels = tiles x 32).
`validateMap(map)` returns a list of problems; `loadMap(map)` throws if there are any.
