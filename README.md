# AI-Fresco — 1561 Nuremberg Celestial Broadsheet (Level 1 Tech Demo)

A playable first-person WebGL exploration tech demo set inside **Hans Glaser’s 1561 Nuremberg celestial broadsheet** (inspired by [`remorses/castle-valley`](https://github.com/remorses/castle-valley)).

## Highlights
- **Authentic Archival Opening:** The original 1561 sheet, picture and text (`public/broadsheet-1561.jpg`). It zooms into Glaser’s own Nuremberg until only bare paper is left, and the playable world prints itself on that paper: black first, then the colours.
- **Rendered as a hand-coloured woodcut:** Every frame is printed rather than lit. Contours are grown from the edges of things and swell like knife cuts, shadows are hatching, and flat watercolour is laid over the ink a little out of register, on the actual paper of the 1561 sheet.
- **A sky that tells the story in order:** It begins in the dark. The sun rises over the roofs, then each station adds what the broadsheet describes next: the arcs and spheres, the crosses, streaks and tubes, the battle, the burning fall, and last the black spear.
- **Glaser’s own art in the sky:** The sun, crescents, tubes, crosses, spheres, black spear, smoke, distant town and pointing townsfolk are cut from a high-resolution scan of the print. The buildings and country around them are modelled in 3D to match.
- **5-Zone, ~255 m Journey Across the Entire Broadsheet:**
  1. **Old Nuremberg Market** — half-timbered burgher houses, market stalls, a fountain, twin Gothic spires, and the castle on its rock.
  2. **Fortified East Gatehouse & Causeway** — through the arched gate and over the ditch between crenellated walls.
  3. **Country Road & Furrowed Meadows** — fences, a hay cart, and ploughed fields directly beneath the sun and the clashing spheres.
  4. **Witness Ridge** — townsfolk pointing up at the battle and the vast black spear.
  5. **Burning Eastern Fields & Country Hamlet** — burning spheres crash into the fields under great plumes of smoke, and the picture itself tears open: the **Parchment Rift** (Level 2 hook), with the broadsheet’s text showing through from behind.
- **Words where a broadsheet has them:** Captions and status are set in type on bare paper under the picture (above it on touch screens). The picture’s frame moves to make room.
- **Desktop & Mobile Ready:** WASD + Mouse / Pointer Lock on desktop; virtual left thumbstick + multi-touch look drag + tap-to-inspect on mobile.
- **Procedural Web Audio Soundscape:** Dawn wind, parchment transition sweep, church bells, station chimes, falling-orb whistle & impact boom, and rift shimmer.

## Run Locally
```bash
npm install
npm run dev
```

For LAN / mobile testing:
```bash
npx vite --host 0.0.0.0 --port 5173
```

## Build
```bash
npm run typecheck
npm run build
```

## How it is put together

| File | What it does |
| --- | --- |
| `src/main.ts` | Opening, controls, stations, captions, frame loop |
| `src/press.ts` | The renderer: washes, hatching, contours, paper |
| `src/carve.ts` | Tools for building things out of faces and knife strokes |
| `src/sheet.ts` | Loads the scans of the print as textures |
| `src/cutouts.ts` | Pieces of the original print, placed in the world |
| `src/route.ts` | The path, its width, and the lie of the land |
| `src/world.ts` | Puts it all together |
| `src/city.ts`, `town.ts`, `walls.ts` | Market, houses, churches, gate, city wall, hamlet |
| `src/land.ts`, `folk.ts`, `stations.ts` | Road, fields, trees, hills, townsfolk, wayside shrines |
| `src/sky.ts`, `omens.ts`, `rift.ts` | The battle in the sky, the falling spheres, the tear |

Colours are stored as what they take away from the paper: 1 is blank, anything less is pigment. They go to the screen as they are, so leave colour-space conversion off for anything new.

## The print

Hans Glaser’s broadsheet on the celestial phenomenon over Nuremberg, 14 April 1561. Zentralbibliothek Zürich, PAS II 12/60, [doi.org/10.7891/e-manuscripta-91896](https://doi.org/10.7891/e-manuscripta-91896), Public Domain Mark 1.0.

Everything in `public/` and `src/print-atlas.json` is cut from the library’s two full-size scans by `tools/cut_print.py`. You only need it to change how something is cut:

```bash
curl -L -o picture.jpg https://www.e-manuscripta.ch/i3f/v21/2723853/full/full/0/default.jpg
curl -L -o text.jpg    https://www.e-manuscripta.ch/i3f/v21/2723854/full/full/0/default.jpg
python3 -m pip install numpy opencv-python pillow
python3 tools/cut_print.py picture.jpg text.jpg
```
