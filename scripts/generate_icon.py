#!/usr/bin/env python3
"""Gera os ícones do Sora Editor (PNG, ICO e ICNS) usando apenas a stdlib.

Desenho: quadrado arredondado com gradiente teal→azul e botão "play"
branco no centro (identidade visual do app).

Uso:  python3 scripts/generate_icon.py
Saída: src-tauri/icons/{icon.png, 32x32.png, 128x128.png, icon.ico, icon.icns}
"""
import math
import os
import struct
import zlib

OUT_DIR = os.path.join(os.path.dirname(__file__), "..", "src-tauri", "icons")

# cores (r, g, b)
TEAL = (0, 213, 156)
CYAN = (41, 182, 246)
BLUE = (58, 107, 255)
WHITE = (255, 255, 255)
DARK = (20, 22, 26)


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def render(size):
    """Renderiza o ícone em RGBA (lista de linhas de pixels)."""
    s = size
    r = int(s * 0.18)  # raio dos cantos arredondados
    # triângulo "play" (coordenadas relativas)
    tri = [(0.36 * s, 0.30 * s), (0.36 * s, 0.70 * s), (0.70 * s, 0.50 * s)]
    rows = []
    for y in range(s):
        row = bytearray()
        for x in range(s):
            # máscara de cantos arredondados
            cx = min(x, s - 1 - x)
            cy = min(y, s - 1 - y)
            inside = True
            if cx < r and cy < r:
                dx = r - cx
                dy = r - cy
                if dx * dx + dy * dy > r * r:
                    inside = False
            if not inside:
                row += b"\x00\x00\x00\x00"
                continue
            # gradiente diagonal teal → azul
            t = (x + y) / (2 * s)
            if t < 0.5:
                col = lerp(TEAL, CYAN, t * 2)
            else:
                col = lerp(CYAN, BLUE, (t - 0.5) * 2)
            # sombra suave do triângulo
            if point_in_tri(x + s * 0.012, y + s * 0.016, tri):
                col = lerp(col, DARK, 0.35)
            if point_in_tri(x, y, tri):
                col = WHITE
            row += bytes(col) + b"\xff"
        rows.append(bytes(row))
    return rows


def point_in_tri(px, py, tri):
    (x1, y1), (x2, y2), (x3, y3) = tri

    def sign(ax, ay, bx, by, cx, cy):
        return (ax - cx) * (by - cy) - (bx - cx) * (ay - cy)

    d1 = sign(px, py, x1, y1, x2, y2)
    d2 = sign(px, py, x2, y2, x3, y3)
    d3 = sign(px, py, x3, y3, x1, y1)
    has_neg = (d1 < 0) or (d2 < 0) or (d3 < 0)
    has_pos = (d1 > 0) or (d2 > 0) or (d3 > 0)
    return not (has_neg and has_pos)


def png_bytes(size, rows):
    raw = b"".join(b"\x00" + row for row in rows)
    comp = zlib.compress(raw, 9)

    def chunk(tag, data):
        c = struct.pack(">I", len(data)) + tag + data
        return c + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", comp) + chunk(b"IEND", b"")


def write_ico(path, pngs):
    """ICO com entradas PNG (32, 128, 256)."""
    count = len(pngs)
    header = struct.pack("<HHH", 0, 1, count)
    offset = 6 + 16 * count
    entries = b""
    data = b""
    for size, blob in pngs:
        w = 0 if size == 256 else size
        entries += struct.pack("<BBBBHHII", w, w, 0, 0, 1, 32, len(blob), offset)
        data += blob
        offset += len(blob)
    with open(path, "wb") as f:
        f.write(header + entries + data)


def write_icns(path, pngs):
    """ICNS com chunks PNG (icp5=32, ic07=128, ic09=512, ic10=1024)."""
    type_map = {32: b"icp5", 128: b"ic07", 512: b"ic09", 1024: b"ic10"}
    body = b""
    for size, blob in pngs:
        body += type_map[size] + struct.pack(">I", len(blob) + 8) + blob
    with open(path, "wb") as f:
        f.write(b"icns" + struct.pack(">I", len(body) + 8) + body)


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    sizes = [32, 128, 256, 512, 1024]
    pngs = {}
    for size in sizes:
        print(f"renderizando {size}x{size}…")
        blob = png_bytes(size, render(size))
        pngs[size] = blob
        with open(os.path.join(OUT_DIR, f"{size}x{size}.png"), "wb") as f:
            f.write(blob)
    with open(os.path.join(OUT_DIR, "icon.png"), "wb") as f:
        f.write(pngs[1024])
    write_ico(os.path.join(OUT_DIR, "icon.ico"), [(s, pngs[s]) for s in (32, 128, 256)])
    write_icns(os.path.join(OUT_DIR, "icon.icns"), [(s, pngs[s]) for s in (32, 128, 512, 1024)])
    print("ícones gerados em", os.path.abspath(OUT_DIR))


if __name__ == "__main__":
    main()
