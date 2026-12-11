# Canonical orrery integration

The canonical destination is `/orrery/`. Keep its scene and interaction model when adapting donor features.

## Completed: full eclipse catalog

The page now reads `../data/eclipses.json` directly (23,992 records), preserving the original 18 named presets from the repository's cosmogram snapshot. No duplicate large catalog or regenerated predictions are introduced. Filters select astronomical year, solar/lunar and type; pages contain at most 100 events. Selection sets the existing Julian Day and pauses playback.

The source is `tools/build_eclipses.js`, generated with Astronomy Engine. It is not NASA's Five Millennium Canon. Actual coverage begins December 11, astronomical year -2001 (2002 BCE), through 3000 CE. Catalog ISO dates are proleptic Gregorian, while the existing scene uses Julian calendar dates before October 15, 1582. Conversion goes directly from ISO epoch milliseconds to Julian Day, preserving the instant and avoiding the donor's Date.UTC years 0–99 behavior. Named historical presets retain their original Julian Days.

Place names identify individual historical events, not recurring city-specific totalities. Neither a peak coordinate nor a geocentric Sun/Moon overlap determines totality at a city. The proximity readout now says “possible alignment” rather than claiming a confirmed eclipse from a single angle threshold.

## Further donor map (not integrated in this change)

| Capability | Existing source | Integration requirement |
|---|---|---|
| Surface observer, Earth shadow and eclipse cameras | `orrery-lab/src/atlas-cosmogram/previews/orrery-sky-eclipse/` | Adapt observer coordinates and shadow renderer to the canonical scene; reconcile its ephemeris and clock before predicting city visibility |
| 620-event stored eclipse geometry | `orrery-lab/shared/eclipses/atlas-geometry-catalog.json` | Coverage is limited (years 0–207 and 1999–2050); do not imply full-catalog paths |
| Western and Chinese constellation figures | `space/cosmos.js`, `orrery-lab/shared/constellations/` | Align sky frame and observer rotation; preserve catalog credits |
| Surface textures and star data | `orrery-lab/shared/textures/`, `orrery-lab/shared/stars/` | Resolve file URLs and retain attribution |
| Broader React solar experience | `orrery-lab/src/solar-experience/` | Port individual features; do not replace the canonical plain-JavaScript framework |

## Validation and reproduction

No build step is required. From repository root:

```sh
node orrery/check-catalog.mjs
python3 -m http.server 8765
```

Open `http://localhost:8765/orrery/`. The original scene still loads its existing external Three.js and GrokBotPlayground modules; this is not an offline bundle.

Automated checks passed for all row timestamps and ordering, the 2024 total solar event, BCE/year zero/year 99, J2000 and filters. JavaScript syntax and git whitespace checks passed. Full browser verification was attempted but could not run because the environment's Chromium executable was missing behind its launcher. Visual behavior remains to be checked on desktop and Android before deployment.

Manual acceptance: expand the full catalog, clear year and paginate all events; select 2024/solar/total and verify April 8 with playback paused; select year 0; select an empty year; switch back to NYC's historical preset; confirm scene focus/scale controls still work and panel scrolls on a phone. Confirm missing catalog requests display an error rather than silently failing.
