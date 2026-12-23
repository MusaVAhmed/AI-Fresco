# AI-Fresco — 1561 Nuremberg Celestial Broadsheet (Level 1 Tech Demo)

A playable first-person WebGL exploration tech demo set inside **Hans Glaser’s 1561 Nuremberg celestial broadsheet** (inspired by [`remorses/castle-valley`](https://github.com/remorses/castle-valley)).

## Highlights
- **Authentic Archival Opening:** Displays the original 1561 woodcut broadsheet (`public/broadsheet-1561.jpg`) and zooms smoothly from the left edge of the print directly into the playable 3D woodcut world.
- **Hand-Tinted 1561 Woodcut Aesthetic:** Flat watercolor washes sampled from the original broadsheet, crisp iron-gall ink outlines, hand-carved UV edge wobble, burin cross-hatching, laid-paper grain, and authentic sprite cutouts from the 1561 print (`sun-1561.png`, `nuremberg-skyline-1561.png`, `smoke-1561.png`).
- **5-Zone, ~255 m Journey Across the Entire Broadsheet:**
  1. **Old Nuremberg Market Street** — half-timbered burgher houses, market stalls, square fountain, twin gothic spires, and Kaiserburg crag.
  2. **Fortified East Gatehouse & Rampart Bridge** — walk through the arched twin-turret gatehouse and across the crenellated ramparts.
  3. **Country Road & Furrowed Meadows** — split-rail fences, abandoned hay cart, and plowed fields directly beneath the engraved 1561 Sun Face and clashing spheres.
  4. **Witness Ridge** — pointing townsfolk overlooking the sky battle beneath the vast black spear.
  5. **Burning Eastern Fields & Country Hamlet** — three burning spheres crash into the fields, raising twin blue-grey woodcut smoke plumes beside the shimmering **Parchment Rift** (Level 2 hook).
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
