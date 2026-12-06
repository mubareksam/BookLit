#!/usr/bin/env python3
"""Build the paper textures the native apps tile behind their surfaces.

The website gets its grain from an SVG turbulence filter. Android and WinUI have
no such filter, so the texture is baked here into small tiling PNGs:

    paper_grain.png   96×96   black alpha noise — multiplied over the paper colour
    paper_fibre.png  192×192  faint warm streaks and flecks, laid under the grain

Outputs:
    native/android/app/src/main/res/drawable-nodpi/
    native/windows/Booklit.Windows/Assets/Textures/
    public/textures/            (so the website can use the same fibre tile)

    python3 scripts/build-textures.py
"""

from __future__ import annotations

import math
import pathlib
import random
import struct
import zlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
ANDROID_TILES = ROOT / "native" / "android" / "app" / "src" / "main" / "res" / "drawable-nodpi"
WINDOWS_TILES = ROOT / "native" / "windows" / "Booklit.Windows" / "Assets" / "Textures"
WEB_TILES = ROOT / "public" / "textures"


def write_png(width: int, height: int, pixels: bytearray) -> bytes:
    raw = bytearray()
    stride = width * 4
    for y in range(height):
        raw.append(0)
        raw += pixels[y * stride : (y + 1) * stride]

    def chunk(tag: bytes, data: bytes) -> bytes:
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    header = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", header)
        + chunk(b"IDAT", zlib.compress(bytes(raw), 9))
        + chunk(b"IEND", b"")
    )


def grain(size: int = 96, seed: int = 7) -> bytes:
    """Value noise, two octaves, stored as black with an alpha channel.

    Drawing this with a Multiply blend darkens the paper unevenly, exactly the way
    a laid sheet catches light: fine tooth plus a slower cloudiness.
    """
    rng = random.Random(seed)
    lattice = 12
    field = [[rng.random() for _ in range(lattice + 1)] for _ in range(lattice + 1)]

    def smooth(t: float) -> float:
        return t * t * (3 - 2 * t)

    def sample(x: float, y: float) -> float:
        gx, gy = x * lattice, y * lattice
        x0, y0 = int(math.floor(gx)), int(math.floor(gy))
        tx, ty = smooth(gx - x0), smooth(gy - y0)
        a = field[y0][x0]
        b = field[y0][x0 + 1]
        c = field[y0 + 1][x0]
        d = field[y0 + 1][x0 + 1]
        return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty

    pixels = bytearray(size * size * 4)
    for y in range(size):
        for x in range(size):
            # Wrap the sample so the tile repeats without a visible seam.
            u, v = x / size, y / size
            coarse = sample(u, v)
            fine = sample((u * 3.7) % 1.0, (v * 3.7) % 1.0)
            tooth = rng.random()
            value = 0.55 * coarse + 0.3 * fine + 0.15 * tooth
            alpha = int(max(0.0, min(1.0, (value - 0.28) * 1.7)) * 110)
            i = (y * size + x) * 4
            pixels[i] = 24
            pixels[i + 1] = 20
            pixels[i + 2] = 16
            pixels[i + 3] = alpha
    return write_png(size, size, pixels)


def fibre(size: int = 192, seed: int = 11) -> bytes:
    """Long soft strands plus a few darker flecks — the 'laid' look of real stock.

    Kept extremely faint (alpha ≤ 26) so it reads as material, not as a pattern.
    """
    rng = random.Random(seed)
    pixels = bytearray(size * size * 4)

    # Base: nothing.
    strands = []
    for _ in range(46):
        x0 = rng.uniform(0, size)
        y0 = rng.uniform(0, size)
        length = rng.uniform(size * 0.25, size * 0.9)
        angle = rng.uniform(-0.06, 0.06) + (0 if rng.random() > 0.15 else rng.uniform(-0.3, 0.3))
        strands.append((x0, y0, length, angle, rng.randint(10, 26), rng.uniform(0.6, 1.6)))

    flecks = [(rng.uniform(0, size), rng.uniform(0, size), rng.uniform(0.6, 1.5), rng.randint(16, 40)) for _ in range(220)]

    for y in range(size):
        for x in range(size):
            alpha = 0.0
            for x0, y0, length, angle, strength, weight in strands:
                # Distance from the point to the strand's line segment, with wrap.
                dx, dy = math.cos(angle), math.sin(angle)
                for wrap_y in (-size, 0, size):
                    for wrap_x in (-size, 0, size):
                        px, py = x - (x0 + wrap_x), y - (y0 + wrap_y)
                        t = max(0.0, min(length, px * dx + py * dy))
                        qx, qy = px - t * dx, py - t * dy
                        dist = math.hypot(qx, qy)
                        if dist < weight:
                            alpha = max(alpha, strength * (1 - dist / weight))
            for fx, fy, radius, strength in flecks:
                dist = math.hypot(x - fx, y - fy)
                if dist < radius:
                    alpha = max(alpha, strength * (1 - dist / radius))
            i = (y * size + x) * 4
            pixels[i] = 58
            pixels[i + 1] = 48
            pixels[i + 2] = 36
            pixels[i + 3] = int(max(0.0, min(26.0, alpha)))
    return write_png(size, size, pixels)


def surface(size: int = 1024, seed: int = 23) -> bytes:
    """One composited sheet for WinUI, whose ImageBrush cannot tile.

    Fine tooth over long fibres, kept under alpha 22 so a stretched texture still
    reads as stock rather than as a picture of sandpaper.
    """
    rng = random.Random(seed)
    pixels = bytearray(size * size * 4)

    strands = []
    for _ in range(240):
        x0, y0 = rng.uniform(0, size), rng.uniform(0, size)
        angle = rng.uniform(-0.05, 0.05)
        length = rng.uniform(size * 0.3, size * 1.2)
        strands.append((x0, y0, length, angle, rng.uniform(6, 22), rng.uniform(0.8, 2.4)))

    for y in range(size):
        for x in range(size):
            alpha = 14 * rng.random()
            for x0, y0, length, angle, strength, weight in strands:
                dx, dy = math.cos(angle), math.sin(angle)
                for wrap_y in (-size, 0, size):
                    px, py = x - x0, y - (y0 + wrap_y)
                    t = max(0.0, min(length, px * dx + py * dy))
                    qx, qy = px - t * dx, py - t * dy
                    dist = math.hypot(qx, qy)
                    if dist < weight:
                        alpha = max(alpha, strength * (1 - dist / weight))
            i = (y * size + x) * 4
            pixels[i] = 60
            pixels[i + 1] = 50
            pixels[i + 2] = 38
            pixels[i + 3] = int(min(22.0, alpha))
    return write_png(size, size, pixels)


def main() -> None:
    assets = {
        "paper_grain.png": grain(),
        "paper_fibre.png": fibre(),
        "paper_surface.png": surface(),
    }
    # Android tiles the two small textures; WinUI cannot tile, so it gets one
    # composited sheet stretched behind the window.
    for folder, names in (
        (ANDROID_TILES, ["paper_grain.png", "paper_fibre.png"]),
        (WINDOWS_TILES, ["paper_grain.png", "paper_fibre.png", "paper_surface.png"]),
        (WEB_TILES, ["paper_grain.png", "paper_fibre.png", "paper_surface.png"]),
    ):
        folder.mkdir(parents=True, exist_ok=True)
        for name in names:
            (folder / name).write_bytes(assets[name])
        print(f"  {folder.relative_to(ROOT)}  ({', '.join(names)})")
    print("✓ paper textures written")


if __name__ == "__main__":
    main()
