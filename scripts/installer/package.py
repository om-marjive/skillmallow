"""Build a read-only Finder installer and verify the mounted result before export."""
import hashlib
import json
import os
import plistlib
import subprocess
import tempfile
from pathlib import Path

from dmgbuild import build_dmg
from ds_store import DSStore
from mac_alias import Alias

ROOT = Path(__file__).resolve().parents[2]
ART = ROOT / "src-tauri/gen/installer"
TARGET = Path(os.environ.get("CARGO_TARGET_DIR", ROOT / "src-tauri/target")).resolve()
BUNDLES = TARGET / "release/bundle"
APP = BUNDLES / "macos/SkillMallow.app"
VOLUME = "SkillMallow"
DISK = "/usr/sbin/diskutil"


def run(*args):
    return subprocess.check_output(args)


def require(condition, detail):
    if not condition:
        raise ValueError(detail)


def check_app(app, version):
    info = plistlib.loads((app / "Contents/Info.plist").read_bytes())
    require(info["CFBundleShortVersionString"] == version == info["CFBundleVersion"],
            "Rebuild the app with the current release version")
    binary = app / "Contents/MacOS" / info["CFBundleExecutable"]
    require(run("/usr/bin/lipo", "-archs", binary).strip() == b"arm64", "Expected Apple silicon")
    run("/usr/bin/codesign", "--verify", "--deep", "--strict", app)
    resources = app / "Contents/Resources"
    for source in [ROOT / "LICENSE", *(ROOT / "public").glob("*LICENSE*.txt")]:
        copy = resources / "_up_" / source.relative_to(ROOT)
        require(copy.read_bytes() == source.read_bytes(), "Missing or changed license")
    require((resources / "gen/Third-Party-Notices.txt").is_file(), "Missing notices")


def check_files(volume):
    expected = {APP.name, "Applications", ".DS_Store", ".VolumeIcon.icns", ".background.tiff"}
    names = {entry.name for entry in volume.iterdir()}
    require(expected <= names, "Incomplete disk image")
    require(not (names - expected - {".fseventsd", ".Trashes", ".Spotlight-V100", ".DS_Store.lock"}),
            "Unexpected files on disk image")
    require(os.readlink(volume / "Applications") == "/Applications", "Invalid Applications link")
    prefixes = (str(Path.home()) + "/", str(ROOT), "/var/folders/", "/private/tmp/")
    patterns = [s.encode(enc) for s in prefixes for enc in ("utf-8", "utf-16le", "utf-16be")]
    for entry in volume.rglob("*"):
        if entry == volume / "Applications":
            continue
        require(not entry.is_symlink(), "Unexpected link in release")
        if entry.is_file():
            data = entry.read_bytes()
            require(not any(p in data for p in patterns), "Private build path detected on disk")


def verify(image, layout, version, work):
    run("/usr/bin/hdiutil", "verify", "-quiet", image)
    mounted = plistlib.loads(run(DISK, "image", "attach", "--plist", "--readOnly", "--nobrowse", image))
    entities = mounted["system-entities"]
    try:
        volume, = [Path(info["mount-point"]) for info in entities if "mount-point" in info]
        check_files(volume)
        with DSStore.open(str(volume / ".DS_Store"), "r") as store:
            window = store["."]["bwsp"]
            (x, y), (width, height) = layout["window_rect"]
            require(window["WindowBounds"] == "{{%d, %d}, {%d, %d}}" % (x, y, width, height),
                    "Finder window size mismatch")
            view = store["."]["icvp"]
            require(view["arrangeBy"] == "none" and view["iconSize"] == layout["icon_size"],
                    "Finder layout mismatch")
            alias = Alias.from_bytes(view["backgroundImageAlias"])
            require(alias.target.filename == ".background.tiff", "Invalid background alias")
            tiff = subprocess.check_output(
                ["/usr/bin/tiffutil", "-info", volume / alias.target.filename], stderr=subprocess.STDOUT
            )
            for scale in (1, 2):
                dimensions = f"Image Width: {width*scale} Image Length: {height*scale}"
                require(dimensions.encode() in tiff, "Missing background resolution")
            for name, location in layout["icon_locations"].items():
                require(list(store[name]["Iloc"]) == location, "Misplaced Finder icon")
        # Test the exact copy a drag install produces, without touching /Applications.
        installed = work / "installed" / APP.name
        run("/usr/bin/ditto", volume / APP.name, installed)
        check_app(installed, version)
        run("/usr/bin/diff", "-qr", APP, installed)
    finally:
        run(DISK, "eject", entities[0]["dev-entry"])


def main():
    version = json.loads((ROOT / "package.json").read_text())["version"]
    check_app(APP, version)
    layout = json.loads((ART / "layout.json").read_text())
    output = BUNDLES / "dmg"
    output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output) as directory:
        work = Path(directory)
        staged = work / APP.name
        run("/usr/bin/ditto", "--noextattr", "--noacl", "--norsrc", APP, staged)
        image = work / f"SkillMallow-{version}-arm64.dmg"
        build_dmg(str(image), VOLUME, settings={
            **layout, "format": "UDZO", "files": [str(staged)],
            "symlinks": {"Applications": "/Applications"},
            "icon": str(ROOT / "src-tauri/icons/icon.icns"),
            "background": str(ART / "sky.png"),
        })
        verify(image, layout, version, work)
        digest = hashlib.sha256(image.read_bytes()).hexdigest()
        checksum = image.with_suffix(".dmg.sha256")
        checksum.write_text(f"{digest}  {image.name}\n")
        for file in (image, checksum):
            file.replace(output / file.name)
            print((output / file.name).relative_to(BUNDLES.parent))


if __name__ == "__main__":
    main()
