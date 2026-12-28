# UmbraMath

Experimental clone of the live Orrery, preserving its existing Three.js scene, Earth mesh,
textures, timeline and local modules. The original /orrery/ is untouched.

The historical overlay reads the repository's generated eclipse inventory and selects solar
total and hybrid events. A worker calculates ephemerides within four hours of greatest
eclipse in 90-second steps. Physical Moon-to-umbra-vertex rays intersect the WGS84
ellipsoid; rays beyond the vertex and night-side intersections are discarded. Limb-clipped
footprints are sampled internally. Geographic convex hulls of adjacent footprints form
approximate swept swaths. These are translucent, Earth-fixed equirectangular textures
that rotate with the existing globe. Periods use astronomical years (0 = 1 BCE);
fixed 500-year blocks contain 100-year group toggles and independent 50-year opacity
controls. Results are generated on demand and retained during the current block.

Each path is a visualization of modeled sea-level totality, not a survey-grade boundary.
The time steps, smooth lunar limb, limb sampling, longitudinal hull approximation and
Earth rotation uncertainty limit precision, especially near the poles and far in the past.
Annular-only events have no total umbra and are excluded. Hybrid events show only
their total portions. The existing instantaneous eclipse shader remains unchanged.
No historical swath overlays are added to the separate street/satellite map.

Run from repository root:
    node umbramath/check-umbra.mjs
    python3 -m http.server 8765

Open /umbramath/. Check WebGL, touch navigation, 50/100/500-year toggles,
search and eclipse replay in the browser.

## Display controls and eclipse families

Version 2 retains instantaneous footprints in the worker result and redraws their swept
envelopes at a user-selected display width (30% by default, 100% for the modeled
footprint). The mathematical shadow and its replay are independent of display width.
Peak center dots are optional; the selected event shows its greatest-eclipse UTC time
and its modeled geographic coordinates. At peak or Replay temporarily dims the selected
path and hides the other historical overlays so the physical shadow remains legible.

Saros mode links adjacent catalog events approximately 6585.3223 days apart.
Seven members (three cycles before and after the anchor) are displayed, colored by
their position modulo three. The three phases show the approximately 8-hour longitude
shift per Saros and the geographic recurrence after three Saros periods (Exeligmos).
Partial and annular members are listed with their own classification; only total/hybrid
members contribute umbral swaths. The matching uses modeled dates rather than official
Saros series identifiers, and ancient geographic positions have additional uncertainty.

References:
- https://eclipse.gsfc.nasa.gov/SEsaros/SEsaros.html
- https://www.nature.com/articles/nature07130
