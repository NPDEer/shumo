#!/usr/bin/env python3
"""Draw the app icon and the sample Chebyshev figure. No third-party packages."""

import math
import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def chunk(tag: bytes, data: bytes) -> bytes:
    return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)


def write_png(path: Path, width: int, height: int, pixels: bytes) -> None:
    raw = bytearray()
    stride = width * 4
    for y in range(height):
        raw.append(0)
        raw.extend(pixels[y * stride : (y + 1) * stride])
    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(bytes(raw), 9))
    png += chunk(b"IEND", b"")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(png)


def lerp(a, b, t: float):
    return tuple(x + (y - x) * t for x, y in zip(a, b))


# Apple's continuous corner, from the top edge to the left edge, in units of
# the corner radius: a start point, then cubic curves (two controls, end).
CORNER_START = (1.52866483, 0)
CORNER_CURVES = [
    ((1.08849323, 0), (0.86840689, 0), (0.63149399, 0.07491100)),
    ((0.37282392, 0.16905899), (0.16905899, 0.37282401), (0.07491100, 0.63149399)),
    ((0, 0.86840701), (0, 1.08849299), (0, 1.52866483)),
]


def tile_outline(steps: int = 32) -> list:
    """
    The macOS icon shape: 824 wide, corner radius 185.4, centred on a 1024
    canvas. macOS 26 shrinks an icon onto a grey plate when its outline
    differs from this one, even slightly.
    """
    half, radius = 412, 185.4
    corner = [CORNER_START]
    for c1, c2, end in CORNER_CURVES:
        start = corner[-1]
        for i in range(1, steps + 1):
            t = i / steps
            a, b, c = lerp(start, c1, t), lerp(c1, c2, t), lerp(c2, end, t)
            corner.append(lerp(lerp(a, b, t), lerp(b, c, t), t))
    inset = [(half - x * radius, half - y * radius) for x, y in corner]
    top_left = [(512 - x, 512 - y) for x, y in inset]
    bottom_left = [(512 - x, 512 + y) for x, y in reversed(inset)]
    bottom_right = [(512 + x, 512 + y) for x, y in inset]
    top_right = [(512 + x, 512 - y) for x, y in reversed(inset)]
    return top_left + bottom_left + bottom_right + top_right


# The serif M. A 2-tuple is a corner, a 4-tuple a curve (control point, end).
LETTER_M = [
    (222, 300), (388, 300), (524, 606), (652, 300), (802, 300), (802, 328),
    (742, 332, 742, 362), (742, 662), (742, 692, 802, 696), (802, 724),
    (598, 724), (598, 696), (658, 692, 658, 662), (658, 412), (524, 724),
    (496, 724), (326, 384), (326, 662), (326, 692, 384, 696), (384, 724),
    (222, 724), (222, 696), (282, 692, 282, 662), (282, 362), (282, 332, 222, 328),
]


def flatten(path: list, steps: int = 16) -> list:
    points = []
    for item in path:
        if len(item) == 2:
            points.append(item)
            continue
        start, control, end = points[-1], item[:2], item[2:]
        for i in range(1, steps + 1):
            t = i / steps
            points.append(lerp(lerp(start, control, t), lerp(control, end, t), t))
    return points


def row_coverage(outline: list, y: int, size: int, samples: int = 8) -> list:
    """How much of each pixel in row y the outline covers, from 0 to 1."""
    row = [0.0] * size
    for k in range(samples):
        sy = y + (k + 0.5) / samples
        hits = sorted(
            x1 + (sy - y1) * (x2 - x1) / (y2 - y1)
            for (x1, y1), (x2, y2) in zip(outline, outline[1:] + outline[:1])
            if (y1 <= sy) != (y2 <= sy)
        )
        for left, right in zip(hits[::2], hits[1::2]):
            for x in range(int(left), min(math.ceil(right), size)):
                row[x] += (min(right, x + 1) - max(left, x)) / samples
    return row


def make_icon() -> None:
    """A serif M on graph paper: M for Markdown, the grid for mathematics."""
    size = 1024
    paper_top, paper_bottom = (255, 255, 255), (238, 242, 246)
    grid, ink = (211, 221, 232), (29, 36, 48)
    # Eight cells of 103 across the tile, with lines 7 wide.
    line = [any(abs(v + 0.5 - (100 + 103 * k)) <= 3.5 for k in range(1, 8)) for v in range(size)]
    tile, letter = tile_outline(), flatten(LETTER_M)
    buf = bytearray(size * size * 4)
    for y in range(size):
        paper = lerp(paper_top, paper_bottom, min(max((y - 100) / 824, 0), 1))
        tile_row, letter_row = row_coverage(tile, y, size), row_coverage(letter, y, size)
        for x in range(size):
            if tile_row[x] <= 0:
                continue
            color = lerp(grid if line[x] or line[y] else paper, ink, min(letter_row[x], 1))
            i = (y * size + x) * 4
            buf[i : i + 4] = bytes([*(round(c) for c in color), round(255 * min(tile_row[x], 1))])
    write_png(ROOT / "build" / "icon.png", size, size, bytes(buf))


def make_figure() -> None:
    n = 16
    nodes = [math.cos(math.pi * j / n) for j in range(n + 1)]
    width, height = 720, 240
    left, right = 56, 664
    axis_y = 168

    def map_x(x: float) -> float:
        return left + (x + 1) / 2 * (right - left)

    def runge(x: float) -> float:
        return 1 / (1 + 25 * x * x)

    pts = []
    for i in range(121):
        x = -1 + 2 * i / 120
        y = axis_y - runge(x) * 108
        pts.append(f"{map_x(x):.1f},{y:.1f}")
    circles = []
    for x in nodes:
        cx, cy = map_x(x), axis_y - runge(x) * 108
        circles.append(
            f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="5.5" fill="#8f3d2b" stroke="#f7f3ea" stroke-width="1.5"/>'
        )
    svg = f'''<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="0 0 {width} {height}">
  <rect width="{width}" height="{height}" rx="12" fill="#f7f3ea"/>
  <line x1="{left}" y1="{axis_y}" x2="{right}" y2="{axis_y}" stroke="#d9d0c2" stroke-width="1.5"/>
  <path d="M {' L '.join(pts)}" fill="none" stroke="#8f3d2b" stroke-width="2.2"/>
  {''.join(circles)}
  <text x="56" y="36" fill="#5c5348" font-family="Noto Sans CJK SC, sans-serif" font-size="16">Chebyshev 节点，N = 16</text>
  <text x="48" y="210" fill="#8a7f72" font-family="Noto Sans CJK SC, sans-serif" font-size="13">-1</text>
  <text x="676" y="210" fill="#8a7f72" font-family="Noto Sans CJK SC, sans-serif" font-size="13">1</text>
</svg>
'''
    out = ROOT / "samples" / "figures" / "nodes.svg"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(svg, encoding="utf-8")


if __name__ == "__main__":
    make_figure()
    make_icon()
    print("assets ok")
