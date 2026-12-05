# NYC Food Pantry Finder
Static page (Leaflet + OpenStreetMap). No API keys, no build step.

- **Live data:** NYC Food Help public ArcGIS layer (`Food_Help_Programs_PROD_view`), queried in the browser. Falls back to `pantries-fallback.json` (saved 2026-12-05).
- **Hand-verified overlay:** `overlay.json` adds or replaces entries (requirements, sources, last-verified date). Edit it to add pantries; set `uncertain:true` when sources disagree.
- **Transit:** `transit.json` is compiled from MTA GTFS static feeds (subway stations, all five boroughs' bus stops) by `tools/build_transit.py`. Re-run it after MTA schedule changes.
- **Geocoding:** Nominatim, falling back to NYC Planning Labs GeoSearch. Searches run only on submit.
- Hours change often. The page tells people to call ahead.
