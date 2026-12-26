"""Package the built extension with a fixed file list and reproducible timestamps."""

import hashlib
import json
import zipfile
from pathlib import Path

root = Path(__file__).resolve().parents[1]
build = root / "extension" / "dist"
manifest = json.loads((build / "manifest.json").read_text(encoding="utf-8"))
allowed = [
    "LICENSE",
    "THIRD-PARTY.txt",
    "demo-worker.js",
    "manifest.json",
    "background.js",
    "content.js",
    "popup.js",
    "popup.html",
    "popup.css",
    "onboarding.js",
    "onboarding.html",
    "onboarding.css",
    "design.css",
    "dashboard.js",
    "dashboard.html",
    "dashboard.css",
] + [f"icons/icon{n}.png" for n in (16, 32, 48, 128)]
actual = {
    str(p.relative_to(build)).replace("\\", "/")
    for p in build.rglob("*")
    if p.is_file()
}
if actual != set(allowed):
    raise SystemExit(
        "Build contains unexpected or missing files: "
        + str(actual.symmetric_difference(allowed))
    )
folder = root / "release"
folder.mkdir(exist_ok=True)
output = folder / ("esplay-scout-" + manifest["version"] + ".zip")
with zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
    for name in sorted(allowed):
        info = zipfile.ZipInfo(name, date_time=(2026, 11, 7, 0, 0, 0))
        info.compress_type = zipfile.ZIP_DEFLATED
        archive.writestr(info, (build / name).read_bytes())
with zipfile.ZipFile(output) as archive:
    assert "manifest.json" in archive.namelist() and archive.testzip() is None
for config in (root / "data" / "cloud").glob("*.connection.json"):
    token = json.loads(config.read_text(encoding="utf-8")).get("token", "")
    if token and any(token.encode() in (build / name).read_bytes() for name in allowed):
        raise SystemExit("Private token found in build")
checksum = hashlib.sha256(output.read_bytes()).hexdigest()
output.with_suffix(".zip.sha256").write_text(
    checksum + "  " + output.name + "\n", encoding="utf-8"
)
print(
    json.dumps(
        {
            "package": str(output),
            "files": len(allowed),
            "bytes": output.stat().st_size,
            "sha256": checksum,
        }
    )
)
