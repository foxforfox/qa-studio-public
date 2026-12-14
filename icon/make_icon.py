#!/usr/bin/env python3
"""QA Studio's app icon: the "side by side" drawing from the 2026-11-30 deck,
redrawn at icon size. A black card with a white hairline; the reference photo on the left in white halftone dots,
ours on the right in 45-degree stripes, the slider's line between them with its round knob, REF / OURS under them.

Writes icon/QAStudio.png (1024 x 1024) and icon/QAStudio.icns (every size macOS asks for). build.sh copies the .icns
into the app. Run again only to change the icon:  python3 icon/make_icon.py
"""
import math, os, shutil, subprocess, tempfile
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
SS = 2                          # drawn at 2x, then scaled down: smooth edges
N = 1024 * SS
WHITE = (255, 255, 255, 255)
BLACK = (10, 10, 12, 255)
MONO = "/System/Library/Fonts/SFNSMono.ttf"


def px(v):                      # icon units (0..1024) to drawing pixels
    return int(round(v * SS))


def figure(u, v):               # head and shoulders, as in the deck
    head = math.exp(-(((u - 0.5) / 0.2) ** 2 + ((v - 0.34) / 0.15) ** 2))
    body = 1 / (1 + math.exp(-(v - 0.74) * 13)) * math.exp(-((u - 0.5) / 0.42) ** 4)
    return 0.12 + 0.88 * max(head, body)


def main():
    im = Image.new("RGBA", (N, N), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)

    # macOS icon grid: the card is 824 x 824 at 100,100 with ~185 corners; a soft shadow under it
    x0, y0, s, r = 100, 100, 824, 185
    shadow = Image.new("RGBA", (N, N), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle([px(x0), px(y0 + 12), px(x0 + s), px(y0 + s + 12)], px(r), fill=(0, 0, 0, 110))
    from PIL import ImageFilter
    im.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(px(14))))
    d.rounded_rectangle([px(x0), px(y0), px(x0 + s), px(y0 + s)], px(r), fill=BLACK, outline=WHITE, width=px(7))

    # the photo area inside the card, with room for the labels under it
    m = 92                                  # inset from the card's edge
    ax0, ay0, ax1, ay1 = x0 + m, y0 + m, x0 + s - m, y0 + s - m - 78
    mid = (ax0 + ax1) / 2
    gap = 14                                # space either side of the slider line

    # left: halftone dots (the reference photo)
    pitch, rmax = 28.0, 12.5
    lx0, lx1 = ax0, mid - gap
    n, k = int((lx1 - lx0) / pitch) + 1, int((ay1 - ay0) / pitch) + 1
    ox, oy = lx0 + ((lx1 - lx0) - (n - 1) * pitch) / 2, ay0 + ((ay1 - ay0) - (k - 1) * pitch) / 2
    for j in range(k):
        for i in range(n):
            cx, cy = ox + i * pitch, oy + j * pitch
            t = max(0.0, min(1.0, figure((cx - lx0) / (lx1 - lx0), (cy - ay0) / (ay1 - ay0))))
            if t > 0.04:
                rr = rmax * math.sqrt(t)
                d.ellipse([px(cx - rr), px(cy - rr), px(cx + rr), px(cy + rr)], fill=WHITE)

    # right: 45-degree stripes (ours), clipped to the right half
    rx0, rx1 = mid + gap, ax1
    layer = Image.new("RGBA", (N, N), (0, 0, 0, 0))
    ld = ImageDraw.Draw(layer)
    h = ay1 - ay0
    step = 30
    kx = rx0 - h
    while kx < rx1:
        ld.line([(px(kx), px(ay1)), (px(kx + h), px(ay0))], fill=WHITE, width=px(9))
        kx += step
    mask = Image.new("L", (N, N), 0)
    ImageDraw.Draw(mask).rectangle([px(rx0), px(ay0), px(rx1), px(ay1)], fill=255)
    im.paste(layer, (0, 0), Image.composite(layer, Image.new("RGBA", (N, N)), mask).getchannel("A"))

    # the slider: a line from the card's top edge to under the photos, a black knob with a white ring
    d.line([(px(mid), px(y0)), (px(mid), px(ay1 + 20))], fill=WHITE, width=px(8))
    ky, kr = (ay0 + ay1) / 2, 50
    d.ellipse([px(mid - kr), px(ky - kr), px(mid + kr), px(ky + kr)], fill=BLACK, outline=WHITE, width=px(8))

    # labels
    f = ImageFont.truetype(MONO, px(46))
    d.text((px(ax0), px(y0 + s - m + 8)), "REF", font=f, fill=WHITE, anchor="ls")
    d.text((px(ax1), px(y0 + s - m + 8)), "OURS", font=f, fill=WHITE, anchor="rs")

    out = im.resize((1024, 1024), Image.LANCZOS)
    png = os.path.join(HERE, "QAStudio.png")
    out.save(png)

    # every size macOS asks for, then one .icns
    tmp = tempfile.mkdtemp()
    iset = os.path.join(tmp, "QAStudio.iconset")
    os.mkdir(iset)
    for size in (16, 32, 128, 256, 512):
        out.resize((size, size), Image.LANCZOS).save(os.path.join(iset, f"icon_{size}x{size}.png"))
        out.resize((size * 2, size * 2), Image.LANCZOS).save(os.path.join(iset, f"icon_{size}x{size}@2x.png"))
    subprocess.run(["iconutil", "-c", "icns", iset, "-o", os.path.join(HERE, "QAStudio.icns")], check=True)
    shutil.rmtree(tmp)
    print("wrote", png, "and QAStudio.icns")


if __name__ == "__main__":
    main()
