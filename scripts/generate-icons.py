#!/usr/bin/env python3
"""Generate every Booklit raster icon from one vector description.

Why a script instead of an art file: the brand is three colours and a single
mark (an open book under a flame), and it has to exist at 17 sizes across the
web manifest, iOS home screen, Windows package and Store listing. One source of
truth, no drift, no PIL dependency — the rasteriser below is ~80 lines of
supersampled polygon filling.

    python3 scripts/generate-icons.py

Writes:
  public/icons/icon-192.png, icon-512.png, icon-maskable-512.png,
  public/icons/apple-touch-icon.png
  public/splash/*.png                      (iOS startup images)
  native/windows/Booklit.Windows/Assets/*  (Windows tile + splash art)
  native/windows/Booklit.Windows/Assets/Booklit.ico
"""

from __future__ import annotations

import os
import struct
import zlib

# Folio palette: chalk stock, blue-black ink, one petrol accent.
PAPER = (0xF3, 0xEF, 0xE6, 255)
INK = (0x15, 0x18, 0x1D, 255)
PETROL = (0x1E, 0x4E, 0x63, 255)

SS = 4  # supersampling factor

# --- one mark, in a 64 x 64 coordinate space -------------------------------
# Open book (two pages) with a flame above the spine.
BOOK_LEFT = [(31.0, 26.5), (9.0, 31.5), (9.0, 49.0), (31.0, 45.0)]
BOOK_RIGHT = [(33.0, 26.5), (55.0, 31.5), (55.0, 49.0), (33.0, 45.0)]
FLAME = [
    (32.0, 5.0),
    (33.8, 11.0),
    (36.6, 14.4),
    (39.4, 18.6),
    (39.0, 23.2),
    (35.2, 26.6),
    (28.8, 26.6),
    (25.0, 23.2),
    (24.6, 18.6),
    (27.4, 14.4),
    (30.2, 11.0),
]
# Paper-coloured inner notch: at 24 px the flame still reads as a flame, not a leaf.
FLAME_INNER = [
    (32.0, 15.4),
    (33.0, 18.6),
    (34.0, 20.6),
    (34.0, 22.4),
    (32.0, 23.8),
    (30.0, 22.4),
    (30.0, 20.6),
    (31.0, 18.6),
]

RGB = tuple[int, int, int]


class Canvas:
    def __init__(self, width: int, height: int, background: tuple[int, int, int, int]):
        self.w = width
        self.h = height
        self.px = bytearray(background * (width * height))

    @property
    def size(self) -> tuple[int, int]:
        return (self.w, self.h)

    def _blend(self, x: int, y: int, color: tuple[int, int, int, int], coverage: float) -> None:
        if coverage <= 0:
            return
        i = (y * self.w + x) * 4
        px = self.px
        a = coverage * (color[3] / 255.0)
        for channel in range(3):
            base = px[i + channel]
            px[i + channel] = int(round(base + (color[channel] - base) * a))

    def _sample_fill(self, inside, box, color) -> None:
        """Fill the screen-space box, supersampling `inside(x, y)` in unit space."""
        (x0, y0, x1, y1) = box
        x0 = max(0, int(x0))
        y0 = max(0, int(y0))
        x1 = min(self.w, int(x1) + 1)
        y1 = min(self.h, int(y1) + 1)
        step = 1.0 / SS
        weight = 1.0 / (SS * SS)
        for y in range(y0, y1):
            for x in range(x0, x1):
                hits = 0
                for sy in range(SS):
                    py = y + (sy + 0.5) * step
                    for sx in range(SS):
                        px = x + (sx + 0.5) * step
                        if inside(px, py):
                            hits += 1
                if hits:
                    self._blend(x, y, color, hits * weight)

    def polygon(self, points, scale: float, offset: tuple[float, float], color) -> None:
        ox, oy = offset
        pts = [(p[0] * scale + ox, p[1] * scale + oy) for p in points]
        xs = [p[0] for p in pts]
        ys = [p[1] for p in pts]
        box = (min(xs), min(ys), max(xs), max(ys))

        def inside(px, py):
            inside_flag = False
            j = len(pts) - 1
            for i in range(len(pts)):
                xi, yi = pts[i]
                xj, yj = pts[j]
                if (yi > py) != (yj > py) and px < (xj - xi) * (py - yi) / (yj - yi) + xi:
                    inside_flag = not inside_flag
                j = i
            return inside_flag

        self._sample_fill(inside, box, color)

    def rounded_rect(self, x, y, w, h, r, scale, offset, color) -> None:
        ox, oy = offset
        X, Y, W, H, R = x * scale + ox, y * scale + oy, w * scale, h * scale, r * scale
        box = (X, Y, X + W, Y + H)

        def inside(px, py):
            if not (X <= px <= X + W and Y <= py <= Y + H):
                return False
            cx = min(max(px, X + R), X + W - R)
            cy = min(max(py, Y + R), Y + H - R)
            return (px - cx) ** 2 + (py - cy) ** 2 <= R * R

        self._sample_fill(inside, box, color)

    def png(self) -> bytes:
        raw = bytearray()
        stride = self.w * 4
        for y in range(self.h):
            raw.append(0)  # filter: none
            raw += self.px[y * stride : (y + 1) * stride]

        def chunk(tag: bytes, data: bytes) -> bytes:
            return (
                struct.pack('>I', len(data))
                + tag
                + data
                + struct.pack('>I', zlib.crc32(tag + data) & 0xFFFFFFFF)
            )

        header = struct.pack('>IIBBBBB', self.w, self.h, 8, 6, 0, 0, 0)
        return (
            b'\x89PNG\r\n\x1a\n'
            + chunk(b'IHDR', header)
            + chunk(b'IDAT', zlib.compress(bytes(raw), 9))
            + chunk(b'IEND', b'')
        )


def draw_mark(canvas: Canvas, box_px: float, inset: float = 0.0) -> None:
    """Draws the mark centred, filling `box_px` logical units of the canvas."""
    side = min(canvas.w, canvas.h)
    scale = (box_px * (1 - inset)) / 64.0
    offset = ((canvas.w - 64 * scale) / 2, (canvas.h - 64 * scale) / 2)
    canvas.polygon(BOOK_LEFT, scale, offset, INK)
    canvas.polygon(BOOK_RIGHT, scale, offset, INK)
    canvas.polygon(FLAME, scale, offset, PETROL)
    canvas.polygon(FLAME_INNER, scale, offset, PAPER)


def icon(size: int, rounded: bool, background, mark_ratio: float = 1.0) -> bytes:
    canvas = Canvas(size, size, background)
    if rounded:
        # Rounded-square ground, then the mark; corners stay transparent.
        canvas = Canvas(size, size, (0, 0, 0, 0))
        canvas.rounded_rect(0, 0, size, size, size * 0.235, 1.0, (0, 0), background)
    draw_mark(canvas, size * 0.74 * mark_ratio)
    return canvas.png()


def splash(width: int, height: int) -> bytes:
    canvas = Canvas(width, height, PAPER)
    draw_mark(canvas, min(width, height) * 0.34)
    return canvas.png()


def write(path: str, data: bytes) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'wb') as handle:
        handle.write(data)
    print(f'  {path}  ({len(data) / 1024:.1f} KB)')


def ico(pngs: list[tuple[int, bytes]]) -> bytes:
    header = struct.pack('<HHH', 0, 1, len(pngs))
    directory = b''
    offset = 6 + 16 * len(pngs)
    blobs = b''
    for size, data in pngs:
        directory += struct.pack(
            '<BBBBHHII', size if size < 256 else 0, size if size < 256 else 0, 0, 0, 1, 32, len(data), offset
        )
        offset += len(data)
        blobs += data
    return header + directory + blobs


IPHONE_SPLASH = [
    (1170, 2532),  # iPhone 12/13/14
    (1179, 2556),  # iPhone 14 Pro/15
    (1284, 2778),  # iPhone 12/13 Pro Max
    (1290, 2796),  # iPhone 14/15 Pro Max
    (1125, 2436),  # iPhone X/XS/11 Pro
    (828, 1792),  # iPhone XR/11
    (750, 1334),  # iPhone SE
]
IPAD_SPLASH = [(2048, 2732), (1668, 2388), (1640, 2360)]


def main() -> None:
    print('Booklit icons')

    write('public/icons/icon-192.png', icon(192, rounded=True, background=PAPER))
    write('public/icons/icon-512.png', icon(512, rounded=True, background=PAPER))
    # Maskable icons are cropped to a circle: keep the mark inside the safe zone.
    write('public/icons/icon-maskable-512.png', icon(512, rounded=False, background=PAPER, mark_ratio=0.66))
    # iOS masks the artwork itself, so no rounding and no transparency.
    write('public/icons/apple-touch-icon.png', icon(180, rounded=False, background=PAPER, mark_ratio=0.82))

    for width, height in IPHONE_SPLASH + IPAD_SPLASH:
        write(f'public/splash/apple-splash-{width}x{height}.png', splash(width, height))

    assets = 'native/windows/Booklit.Windows/Assets'
    for name, size, rounded in [
        ('Square44x44Logo.png', 44, False),
        ('Square150x150Logo.png', 150, False),
        ('StoreLogo.png', 50, False),
        ('LockScreenLogo.png', 24, False),
    ]:
        write(os.path.join(assets, name), icon(size, rounded=rounded, background=PAPER, mark_ratio=0.78))
    write(os.path.join(assets, 'SplashScreen.png'), splash(620, 300))
    write(os.path.join(assets, 'Wide310x150Logo.png'), icon(300, rounded=False, background=PAPER, mark_ratio=0.34))

    write(
        os.path.join(assets, 'Booklit.ico'),
        ico([(s, icon(s, rounded=False, background=PAPER, mark_ratio=0.86)) for s in (16, 24, 32, 48, 64, 128, 256)]),
    )


if __name__ == '__main__':
    main()
