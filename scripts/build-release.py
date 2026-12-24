import argparse, json, pathlib, zipfile
ROOT = pathlib.Path(__file__).resolve().parents[1]
IDS = ("laplas-module-1", "laplas-module-2", "laplas-surface-library", "true-eldritch-horror-entities", "laplas-module-3", "laplas-map-motion")
parser = argparse.ArgumentParser()
parser.add_argument("--tag", required=True)
parser.add_argument("--repository", default="simeon0510-lang/NEROCYDE-Foundry-Modules")
a = parser.parse_args()
base = f"https://github.com/{a.repository}/releases"
out = ROOT / "dist"; out.mkdir(exist_ok=True)
for id in IDS:
    source = ROOT / "modules" / id
    manifest = json.loads((source / "module.json").read_text(encoding="utf-8"))
    assert manifest["id"] == id
    manifest["manifest"] = f"{base}/latest/download/{id}.json"
    manifest["download"] = f"{base}/download/{a.tag}/{id}.zip"
    text = json.dumps(manifest, ensure_ascii=False, indent=2) + "\n"
    (out / f"{id}.json").write_text(text, encoding="utf-8")
    with zipfile.ZipFile(out / f"{id}.zip", "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("module.json", text)
        for path in sorted(source.rglob("*")):
            if path.is_file() and path.name != "module.json":
                z.write(path, path.relative_to(source).as_posix())
    with zipfile.ZipFile(out / f"{id}.zip") as z:
        assert z.testzip() is None and "module.json" in z.namelist()
