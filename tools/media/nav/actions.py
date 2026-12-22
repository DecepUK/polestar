"""Rebuild the tintable route symbols with Python 3 and Pillow."""
from pathlib import Path
from struct import pack

from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parents[3] / "addon/Polestar/Media/Nav"
S = 8


def glyph(name, *shapes):
    mask = Image.new("L", (32 * S, 32 * S))
    draw = ImageDraw.Draw(mask)
    draw.ellipse((S, S, 31*S-1, 31*S-1), outline=255, width=2*S)
    for shape in shapes:
        draw.polygon([(x*S, y*S) for x, y in shape], fill=255)
    # Uncompressed BGRA, top left origin, straight alpha for vertex tinting.
    alpha = mask.resize((32, 32), Image.Resampling.LANCZOS)
    header = pack("<BBB9xHHBB", 0, 0, 2, 32, 32, 32, 0x28)
    pixels = b"".join(bytes((255, 255, 255, a)) for a in alpha.tobytes())
    (OUT / f"action-{name}.tga").write_bytes(header + pixels)


def chevron(y):
    return [(7, y), (16, y+6), (25, y), (25, y+5), (16, y+11), (7, y+5)]


glyph("drop", chevron(11))
glyph("fall", chevron(6), chevron(15))
glyph("jump", [(6, 23), (7, 17), (10, 12), (15, 9), (19, 9), (19, 5),
               (27, 12), (19, 19), (19, 14), (15, 14), (11, 17), (8, 24)])
up = [(5, 14), (11, 6), (17, 14), (13, 14), (13, 23), (9, 23), (9, 14)]
glyph("lift", up, [(32-x, 32-y) for x, y in up])
glyph("cave", [(5, 23), (7, 15), (12, 8), (18, 7), (24, 13), (27, 23),
               (20, 23), (20, 18), (18, 14), (15, 14), (12, 19), (12, 23)])
