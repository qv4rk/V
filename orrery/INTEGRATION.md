# Canonical orrery integration

The canonical destination is `/orrery/`. Keep its scene and interaction model when adapting donor features.

## Completed: full eclipse catalog

The page now reads `../data/eclipses.json` directly (23,992 records), preserving the original 18 named presets from the repository's cosmogram snapshot. No duplicate large catalog or regenerated predictions are introduced. Filters select astronomical year, solar/lunar and type; pages contain at most 100 events. Selection sets the existing Julian Day and pauses playback.

The source is `tools/build_eclipses.js`, generated with Astronomy Engine. It is not NASA's Five Millennium Canon. Actual coverage begins December 11, astronomical year -2001 (2002 BCE), through 3000 CE. Catalog ISO dates are proleptic Gregorian, while the existing scene uses Julian calendar dates before October 15, 1582. Conversion goes directly from ISO epoch milliseconds to Julian Day, preserving the instant and avoiding the donor's Date.UTC years 0–99 behavior. Named historical presets retain their original Julian Days.

Place names identify individual historical events, not recurring city-specific totalities. Neither a peak coordinate nor a geocentric Sun/Moon overlap determines totality at a city. The proximity readout now says “possible alignment” rather than claiming a confirmed eclipse from a single angle threshold.

## Donor map

| Capability | Existing source | Integration requirement |
|---|---|---|
| Surface observer, Earth shadow and eclipse cameras (now ported) | `orrery-lab/src/atlas-cosmogram/previews/orrery-sky-eclipse/` | Renderer ported into the canonical canvas as a selectable view, driven by the same Julian Day; original system scene retained |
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

## Completed: umbra renderer and OSM place search

Source found in GrokBotPlayground `atlas-cosmogram/previews/orrery-sky-eclipse/`, also vendored under `V/orrery-lab/src/atlas-cosmogram/previews/orrery-sky-eclipse/`. The source renderer blob SHA is `b92ce13116819fbe31edd1793d477e4ec863dd9f`; the V copy matches the upstream file. The adaptation changes Three.js import and local resource paths, retaining the original shader and cone geometry. Physics, Astronomy Engine and credited textures are reused directly from the existing V snapshot. No ephemeris or model weights are downloaded at runtime.

The canonical page switches scenes inside the same canvas and uses its existing Julian Day, selection and playback controls. The physical eclipse scene includes surface darkening, umbra/penumbra/antumbra cones, a footprint outline, and an observer marker. Three cameras are exposed. Minute-per-second playback is available. Returning to the solar system restores its framing and clipping range.

Photon OSM place search runs only on submit, filters for places, caches responses and permits cancellation. Its public endpoint is for occasional requests; configure `data-geocoder` for another Photon instance before high-volume use. Names are inserted as text. Attribution and request disclosure appear in the panel. A live `Londn` query returned London, UK and London, Canada; the service does not resolve every misspelling. `New Yrok` did not match with the place filter, so the UI asks for a different query on empty results.

A module worker searches local eclipses at the selected coordinates from the current real date, up to 100 years ahead, independently of the scene date. It reports the next solar eclipse and next above-horizon total phase at that point. It does not calculate the nearest path within a travel radius. Local circumstances use Astronomy Engine rather than distance to catalog peak coordinates. Sea level, model-dependent delta T and simple refraction are assumed; terrain, weather and lunar limb relief are not included. The globe readout uses geometric altitude and may differ near the horizon.

Validation:

- `node orrery/check-local-eclipses.mjs`: NYC April 2024 partial (~90%), NYC May 2079 total, Dallas April 2024 total (~236 seconds), limited horizon and invalid inputs.
- `node orrery-lab/src/atlas-cosmogram/previews/orrery-sky-eclipse/check.mjs`: all donor checks pass, maximum difference from its five stored NASA 1999 center-line samples 4.140 km.
- `node orrery/check-catalog.mjs`: existing 23,992-event checks pass.
- Scratch jsdom tests: pagination, filters, selection callback, place results, worker-result controls pass. Worker UI was mocked using the real calculation; no actual browser worker was launched.
- Scratch Three.js object checks: adapted scene construction, finite cone meshes, nonempty 2024 footprint, three camera frames at phone aspect ratio, and no shadow center a week later pass.
- Live Photon query returns CORS `Access-Control-Allow-Origin: *` for the site origin.
- GPU rendering remains unverified. Chromium was absent, and downloading it returned HTTP 403. No deployment performed.

Remaining acceptance: test actual WebGL rendering, browser worker loading and Photon search on Android; inspect Earth texture orientation and camera transitions; ensure smooth minute-speed playback. Future radius search must evaluate surface visibility/path geometry, not just catalog greatest-eclipse points.
