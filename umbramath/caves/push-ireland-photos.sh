#!/usr/bin/env bash
set -euo pipefail

if (( $# != 1 )); then
  echo "Usage: bash push-ireland-photos.sh /path/to/images" >&2
  exit 2
fi
photo_dir=$(cd -- "$1" && pwd)
checkout=$(mktemp -d)
trap 'rm -rf -- "$checkout"' EXIT

git clone --quiet --depth 1 --filter=blob:none --no-checkout --branch main https://github.com/qv4rk/V.git "$checkout"
cd -- "$checkout"
git sparse-checkout set --no-cone '/orrery/caves/'
git checkout --quiet main

python3 - "$photo_dir" <<'PY'
import json
from pathlib import Path
import re
import shutil
import sys

source = Path(sys.argv[1])
target = Path("orrery/caves/images")
data = json.loads(Path("orrery/caves/ireland_caves_enriched.geojson").read_text())
names = sorted({
    image["local_path"].split("/")[-1]
    for cave in data["features"]
    for image in cave["properties"].get("images", [])
})
for name in names:
    if not re.fullmatch(r"[a-z0-9_]+\.jpg", name):
        raise SystemExit(f"Invalid photo name in GeoJSON: {name}")

ready = []
for name in names:
    file = source / name
    if not file.is_file():
        print(f"Missing, skipped: {name}")
        continue
    with file.open("rb") as image:
        if image.read(3) != b"\xff\xd8\xff":
            raise SystemExit(f"Expected a JPEG: {file}")
    ready.append(file)
if not ready:
    raise SystemExit("No matching cave JPEGs were found.")

target.mkdir(exist_ok=True)
for file in ready:
    shutil.copyfile(file, target / file.name)
print(f"Prepared {len(ready)} of {len(names)} expected photos.")
PY

git add -- orrery/caves/images
if git diff --cached --quiet; then
  echo "The matching photos are already on GitHub."
  exit 0
fi
git -c user.name="$(git config user.name || echo FeistTech)" \
  -c user.email="$(git config user.email || echo 223748002+qv4rk@users.noreply.github.com)" \
  commit -m 'Add Ireland cave photography'
if command -v gh >/dev/null && gh auth status --hostname github.com >/dev/null 2>&1; then
  git -c credential.helper= -c 'credential.helper=!gh auth git-credential' push origin HEAD:main
else
  git push origin HEAD:main
fi
