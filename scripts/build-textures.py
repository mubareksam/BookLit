#!/usr/bin/env python3
"""Build the paper textures the apps and the website sit on.

The first attempt drew per-pixel random noise, which reads as television static
rather than paper. This version builds material the way paper is actually made:

  1. long fibres are *stamped* along their length with a soft round brush, so a
     strand has a spine and a feathered edge instead of a hard 1-pixel line;
  2. fine tooth is smooth value noise (bilinear lattice), not white noise;
  3. the whole buffer is blurred once, so nothing lands on a single pixel;
  4. alpha is kept very low (peak ~16/255) and the clients multiply it over the
     paper colour, which is what makes it read as texture rather than dirt.

Outputs:
    native/android/app/src/main/res/drawable-nodpi/{paper_grain,paper_fibre}.png
    native/windows/Booklit.Windows/Assets/Textures/{...paper_surface}.png
    public/textures/{...paper_surface}.png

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


# --- tiny raster core -------------------------------------------------------


class Alpha:
    """Single-channel float buffer with soft stamping and a separable blur."""

    def __init__(self, width: int, height: int, wrap: bool = True) -> None:
        self.w = width
        self.h = height
        self.wrap = wrap
        self.data = [0.0] * (width * height)

    def _index(self, x: int, y: int) -> int:
        if self.wrap:
            x %= self.w
            y %= self.h
        elif not (0 <= x < self.w and 0 <= y < self.h):
            return -1
        return y * self.w + x

    def stamp(self, cx: float, cy: float, radius: float, value: float) -> None:
        """A soft disc: full strength at the centre, feathered to nothing."""
        r = max(0.6, radius)
        x0, x1 = int(math.floor(cx - r - 1)), int(math.ceil(cx + r + 1))
        y0, y1 = int(math.floor(cy - r - 1)), int(math.ceil(cy + r + 1))
        for py in range(y0, y1 + 1):
            for px in range(x0, x1 + 1):
                d = math.hypot(px - cx, py - cy)
                if d > r + 1:
                    continue
                falloff = max(0.0, 1.0 - (d / (r + 1)) ** 2)
                idx = self._index(px, py)
                if idx >= 0:
                    self.data[idx] = min(1.0, self.data[idx] + value * falloff * falloff)

    def grow(self, value: float) -> None:
        for i in range(len(self.data)):
            self.data[i] = min(1.0, self.data[i] + value)

    def blur(self, radius: int = 1) -> None:
        """Separable box blur, wrap-aware so the tile stays seamless."""
        if radius < 1:
            return
        span = radius * 2 + 1
        tmp = [0.0] * len(self.data)
        for y in range(self.h):
            row = y * self.w
            for x in range(self.w):
                total = 0.0
                for dx in range(-radius, radius + 1):
                    total += self.data[row + (x + dx) % self.w]
                tmp[row + x] = total / span
        for y in range(self.h):
            for x in range(self.w):
                total = 0.0
                for dy in range(-radius, radius + 1):
                    total += tmp[((y + dy) % self.h) * self.w + x]
                self.data[y * self.w + x] = total / span

    def peak(self) -> float:
        return max(self.data) if self.data else 0.0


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


def to_png(alpha: Alpha, tint: tuple[int, int, int], max_alpha: float) -> bytes:
    peak = max(0.0001, alpha.peak())
    scale = max_alpha / peak
    pixels = bytearray(alpha.w * alpha.h * 4)
    for i, value in enumerate(alpha.data):
        j = i * 4
        pixels[j] = tint[0]
        pixels[j + 1] = tint[1]
        pixels[j + 2] = tint[2]
        pixels[j + 3] = int(max(0.0, min(255.0, value * scale)))
    return write_png(alpha.w, alpha.h, pixels)


# --- material ---------------------------------------------------------------

WARM = (86, 72, 52)  # a warm grey-brown; multiplied over paper it reads as fibre


def value_noise(size: int, lattice: int, seed: int) -> list[float]:
    """Smoothly interpolated lattice noise — the tooth of the sheet."""
    rng = random.Random(seed)
    grid = [[rng.random() for _ in range(lattice + 1)] for _ in range(lattice + 1)]

    def smooth(t: float) -> float:
        return t * t * (3 - 2 * t)

    out = [0.0] * (size * size)
    step = lattice / size
    for y in range(size):
        gy = y * step
        y0 = int(gy)
        ty = smooth(gy - y0)
        for x in range(size):
            gx = x * step
            x0 = int(gx)
            tx = smooth(gx - x0)
            a = grid[y0][x0]
            b = grid[y0][x0 + 1]
            c = grid[y0 + 1][x0]
            d = grid[y0 + 1][x0 + 1]
            top = a * (1 - tx) + b * tx
            bottom = c * (1 - tx) + d * tx
            out[y * size + x] = top * (1 - ty) + bottom * ty
    return out


def grain(size: int = 192, seed: int = 5) -> bytes:
    """Fine tooth: two low octaves plus a breath of white noise, blurred once."""
    base = value_noise(size, 24, seed)
    detail = value_noise(size, 96, seed + 1)
    rng = random.Random(seed + 2)

    buf = Alpha(size, size)
    for i, (coarse, fine) in enumerate(zip(base, detail)):
        buf.data[i] = 0.55 * coarse + 0.35 * fine + 0.10 * rng.random()
    buf.blur(1)
    return to_png(buf, WARM, max_alpha=18)


def fibre(size: int = 256, seed: int = 11) -> bytes:
    """Long strands walked with a brush, so each has a soft spine and a halo."""
    rng = random.Random(seed)
    buf = Alpha(size, size)

    for _ in range(44):
        x = rng.uniform(0, size)
        y = rng.uniform(0, size)
        angle = rng.uniform(-0.10, 0.10)
        length = rng.uniform(size * 0.25, size * 0.85)
        strength = rng.uniform(0.05, 0.16)
        radius = rng.uniform(0.8, 1.9)

        steps = int(length)
        for step in range(steps):
            # Fibres drift: a small random walk keeps them from looking ruled.
            angle += rng.uniform(-0.004, 0.004)
            x += math.cos(angle)
            y += math.sin(angle)
            # Fade in and out at the ends.
            edge = min(1.0, min(step, steps - step) / max(1.0, steps * 0.25))
            buf.stamp(x, y, radius, strength * edge)

    # A handful of seeds — darker specks, the way an unbleached sheet has them.
    for _ in range(90):
        buf.stamp(
            rng.uniform(0, size),
            rng.uniform(0, size),
            rng.uniform(0.5, 1.1),
            rng.uniform(0.10, 0.30),
        )

    buf.blur(1)
    return to_png(buf, WARM, max_alpha=13)


def surface(size: int = 512, seed: int = 23) -> bytes:
    """One composited sheet for WinUI, whose ImageBrush cannot tile.

    Built at 512² and stretched over the window. Because the tooth was blurred
    before compositing, enlarging it still reads as paper instead of sand.
    """
    rng = random.Random(seed)
    base = value_noise(size, 40, seed)
    detail = value_noise(size, 140, seed + 1)
    buf = Alpha(size, size, wrap=False)

    for i, (coarse, fine) in enumerate(zip(base, detail)):
        buf.data[i] = 0.5 * coarse + 0.3 * fine + 0.2 * rng.random()

    for _ in range(160):
        x = rng.uniform(0, size)
        y = rng.uniform(0, size)
        angle = rng.uniform(-0.10, 0.10)
        length = rng.uniform(size * 0.2, size * 0.6)
        strength = rng.uniform(0.04, 0.12)
        radius = rng.uniform(0.9, 2.2)
        for step in range(int(length)):
            angle += rng.uniform(-0.004, 0.004)
            x += math.cos(angle)
            y += math.sin(angle)
            edge = min(1.0, min(step, int(length) - step) / max(1.0, length * 0.3))
            buf.stamp(x, y, radius, strength * edge)

    buf.blur(1)
    return to_png(buf, WARM, max_alpha=16)


def main() -> None:
    assets = {
        "paper_grain.png": grain(),
        "paper_fibre.png": fibre(),
        "paper_surface.png": surface(),
    }

    for folder, names in (
        (ANDROID_TILES, ["paper_grain.png", "paper_fibre.png"]),
        (WINDOWS_TILES, ["paper_grain.png", "paper_fibre.png", "paper_surface.png"]),
        (WEB_TILES, ["paper_grain.png", "paper_fibre.png", "paper_surface.png"]),
    ):
        folder.mkdir(parents=True, exist_ok=True)
        for name in names:
            (folder / name).write_bytes(assets[name])
        print(f"  {folder.relative_to(ROOT)}  ({', '.join(names)})")

    for name, data in assets.items():
        print(f"  {name:22s} {len(data) / 1024:6.1f} KB")
    print("✓ paper textures written")


if __name__ == "__main__":
    main()
