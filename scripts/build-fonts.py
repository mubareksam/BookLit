#!/usr/bin/env python3
"""Build the static fonts both native apps ship.

The website loads Fraunces, Instrument Sans and Caveat as variable WOFF2 through
@fontsource. Android and Windows cannot use WOFF2, so this script reads the same
files from node_modules, pins the variable axes to the weights the UI actually
uses, and writes plain TTFs into:

    native/android/app/src/main/res/font/*.ttf
    native/windows/Booklit.Windows/Assets/Fonts/*.ttf

That is what stops the phone falling back to the system serif.

    python3 scripts/build-fonts.py

Requires: pip install fonttools brotli
"""

from __future__ import annotations

import pathlib
import sys

try:
    from fontTools import ttLib
    from fontTools.varLib import instancer
except ImportError:  # pragma: no cover - developer machine hint
    sys.exit("Install the tooling first: pip install fonttools brotli")

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "node_modules" / "@fontsource-variable"
ANDROID = ROOT / "native" / "android" / "app" / "src" / "main" / "res" / "font"
WINDOWS = ROOT / "native" / "windows" / "Booklit.Windows" / "Assets" / "Fonts"

# (source file, output name, axes to pin, friendly family, style)
JOBS = [
    # Fraunces: the display face. Optical size matters, so there are two cuts.
    ("fraunces/files/fraunces-latin-full-normal.woff2", "fraunces_display", {"wght": 400, "opsz": 96}, None),
    ("fraunces/files/fraunces-latin-full-normal.woff2", "fraunces_regular", {"wght": 400, "opsz": 14}, None),
    ("fraunces/files/fraunces-latin-full-normal.woff2", "fraunces_semibold", {"wght": 600, "opsz": 14}, None),
    ("fraunces/files/fraunces-latin-full-normal.woff2", "fraunces_italic", {"wght": 400, "opsz": 14}, None),
    # Instrument Sans: the interface face.
    ("instrument-sans/files/instrument-sans-latin-wght-normal.woff2", "instrument_regular", {"wght": 400}, None),
    ("instrument-sans/files/instrument-sans-latin-wght-normal.woff2", "instrument_medium", {"wght": 500}, None),
    ("instrument-sans/files/instrument-sans-latin-wght-normal.woff2", "instrument_semibold", {"wght": 600}, None),
    # Caveat: the margin note.
    ("caveat/files/caveat-latin-wght-normal.woff2", "caveat_regular", {"wght": 400}, None),
]

ITALIC_JOBS = {
    "fraunces_italic": "fraunces/files/fraunces-latin-full-italic.woff2",
}


def load(path: pathlib.Path):
    if not path.exists():
        sys.exit(f"missing font source: {path.relative_to(ROOT)} — run npm install first")
    font = ttLib.TTFont(str(path))
    return font


def pin(font, axes: dict[str, float]):
    available = {axis.axisTag for axis in font["fvar"].axes} if "fvar" in font else set()
    settings = {tag: value for tag, value in axes.items() if tag in available}
    if settings:
        font = instancer.instantiateVariableFont(font, settings, inplace=False, overlap=0)
    return font


def save(font, destination: pathlib.Path, name: str):
    font.flavor = None
    font["name"].setName(name, 1, 3, 1, 0x409)  # family
    font["name"].setName("Regular", 2, 3, 1, 0x409)  # subfamily
    font["name"].setName(f"{name} Regular", 4, 3, 1, 0x409)  # full name
    font["name"].setName(name.replace(" ", ""), 6, 3, 1, 0x409)  # postscript
    destination.parent.mkdir(parents=True, exist_ok=True)
    font.save(str(destination))
    return destination.stat().st_size


def main() -> None:
    total = 0
    for relative, stem, axes, _ in JOBS:
        family = {
            "fraunces_display": "Fraunces",
            "fraunces_regular": "Fraunces",
            "fraunces_semibold": "Fraunces",
            "fraunces_italic": "Fraunces",
            "instrument_regular": "Instrument Sans",
            "instrument_medium": "Instrument Sans",
            "instrument_semibold": "Instrument Sans",
            "caveat_regular": "Caveat",
        }[stem]

        source = SRC / relative
        if stem in ITALIC_JOBS:
            source = SRC / ITALIC_JOBS[stem]
        font = pin(load(source), axes)

        # Two names so each weight installs as its own family on Windows, where
        # WinUI resolves `ms-appx:///Assets/Fonts/#<family>`.
        suffix = {
            "fraunces_display": "Display",
            "fraunces_regular": "Text",
            "fraunces_semibold": "Text Semibold",
            "fraunces_italic": "Text Italic",
            "instrument_regular": "Text",
            "instrument_medium": "Text Medium",
            "instrument_semibold": "Text Semibold",
            "caveat_regular": "Hand",
        }[stem]
        name = f"Booklit {family} {suffix}"

        total += save(font, ANDROID / f"{stem}.ttf", name)
        total += save(font, WINDOWS / f"{stem}.ttf", name)
        print(f"  {stem}.ttf  →  {name}")

    print(f"\n✓ {len(JOBS)} static fonts, {total / 1024:.0f} KB per platform")
    print(f"  {ANDROID.relative_to(ROOT)}")
    print(f"  {WINDOWS.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
