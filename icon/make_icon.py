#!/usr/bin/env python3
"""QA Studio's app icon: two photos side by side with the comparison slider, drawn at icon size. A black card (no rim, no words); the reference photo on the left in white halftone dots,
ours on the right in 45-degree stripes, the slider's line ending just past the panels with its round knob.

Writes icon/QAStudio.png (1024 x 1024) and icon/QAStudio.icns (every size macOS asks for). build.sh copies the .icns
into the app. Run again only to change the icon:  python3 icon/make_icon.py
"""
import math, os, shutil, subprocess, sys, tempfile
from PIL import Image, ImageChops, ImageDraw, ImageFilter
ImageChopsMul = ImageChops.multiply

HERE = os.path.dirname(os.path.abspath(__file__))
SS = 2                          # drawn at 2x, then scaled down: smooth edges
N = 1024 * SS
WHITE = (255, 255, 255, 255)
BLACK = (10, 10, 12, 255)


def px(v):                      # icon units (0..1024) to drawing pixels
    return int(round(v * SS))


ASPECT = 2.0                    # the dot panel's height / width; set in main()
CARD_R = 260                    # the card's corner radius (macOS draws ~185)
DOT_MIN = 0.4                   # the smallest dot is 0.4 of the biggest: the person is soft, not stark
ART_R = 90                      # the picture's outer corners, as one square: the corners at the line stay square
LINE_OUT = 10                   # the slider line ends this far past the panels' top and bottom edges



def figure(u, v):               # head and shoulders in real proportions
    y = v * ASPECT              # vertical, in the same units as u (the panel's width = 1)
    def soft(d, w=0.05):        # 1 inside, 0 outside, a soft edge
        return 1 / (1 + math.exp(d / w))
    hx, hy, rx, ry = 0.5, 0.80, 0.27, 0.33          # head: about half the panel's width, a little taller than wide
    dh = math.hypot((u - hx) / rx, (y - hy) / ry)
    head = soft((dh - 1) * rx) * (1 - 0.25 * max(0.0, dh - 0.55))      # lit in the middle, darker at the edge
    neck = soft(max(abs(u - 0.5) - 0.13, abs(y - 1.17) - 0.08))
    top, sw, cr = 1.24, 0.58, 0.40                  # shoulders: top, half width, corner radius
    qx = max(0.0, abs(u - 0.5) - (sw - cr)); qy = max(0.0, (top + cr) - y)
    body = soft(math.hypot(qx, qy) - cr) * (0.95 - 0.30 * abs(u - 0.5)) if y > top - 0.05 else 0.0
    return 0.10 + 0.90 * max(head, neck, body)


def main():
    im = Image.new("RGBA", (N, N), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)

    # macOS icon grid: the card is 824 x 824 at 100,100; very round corners on the card only, the panels stay square
    x0, y0, s, r = 100, 100, 824, CARD_R
    shadow = Image.new("RGBA", (N, N), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle([px(x0), px(y0 + 12), px(x0 + s), px(y0 + s + 12)], px(r), fill=(0, 0, 0, 110))
    im.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(px(14))))
    d.rounded_rectangle([px(x0), px(y0), px(x0 + s), px(y0 + s)], px(r), fill=BLACK)

    # the photo area inside the card
    m = 120                                 # inset from the card's edge
    ax0, ay0, ax1, ay1 = x0 + m, y0 + m, x0 + s - m, y0 + s - m
    mid = (ax0 + ax1) / 2
    gap = 16                                # space either side of the slider line

    # left: halftone dots (the reference photo)
    global ASPECT
    pitch, rmax = 22.0, 10.0
    lx0, lx1 = ax0, mid - gap
    ASPECT = (ay1 - ay0) / (lx1 - lx0)
    n, k = int((lx1 - lx0) / pitch) + 1, int((ay1 - ay0) / pitch) + 1
    ox, oy = lx0 + ((lx1 - lx0) - (n - 1) * pitch) / 2, ay0 + ((ay1 - ay0) - (k - 1) * pitch) / 2
    for j in range(k):
        for i in range(n):
            cx, cy = ox + i * pitch, oy + j * pitch
            t = max(0.0, min(1.0, figure((cx - lx0) / (lx1 - lx0), (cy - ay0) / (ay1 - ay0))))
            rr = rmax * (DOT_MIN + (1 - DOT_MIN) * t)
            qx, qy = max(ax0 + ART_R - cx, 0), max(ay0 + ART_R - cy, 0, cy - (ay1 - ART_R))
            if qx > 0 and qy > 0 and math.hypot(qx, qy) > ART_R - rr * 0.5:
                continue                    # whole dots step around the round corner
            d.ellipse([px(cx - rr), px(cy - rr), px(cx + rr), px(cy + rr)], fill=WHITE)

    art = Image.new("L", (N, N), 0)          # the whole picture as one square with round outer corners
    ImageDraw.Draw(art).rounded_rectangle([px(ax0), px(ay0), px(ax1), px(ay1)], px(ART_R), fill=255)

    # right: 45-degree stripes (ours), clipped to the right half
    rx0, rx1 = mid + gap, ax1
    layer = Image.new("RGBA", (N, N), (0, 0, 0, 0))
    ld = ImageDraw.Draw(layer)
    h = ay1 - ay0
    step = 34
    kx = rx0 - h
    while kx < rx1:
        ld.line([(px(kx), px(ay1)), (px(kx + h), px(ay0))], fill=WHITE, width=px(11))
        kx += step
    mask = Image.new("L", (N, N), 0)
    ImageDraw.Draw(mask).rectangle([px(rx0), px(ay0), px(rx1), px(ay1)], fill=255)
    mask = ImageChopsMul(mask, art)
    im.paste(layer, (0, 0), Image.composite(layer, Image.new("RGBA", (N, N)), mask).getchannel("A"))

    # the slider: a line just past the panels' top and bottom edges (round ends), a black knob with a white ring
    lw = 10
    d.rounded_rectangle([px(mid - lw / 2), px(ay0 - LINE_OUT), px(mid + lw / 2), px(ay1 + LINE_OUT)], px(lw / 2), fill=WHITE)
    ky, kr = (ay0 + ay1) / 2, 62
    d.ellipse([px(mid - kr), px(ky - kr), px(mid + kr), px(ky + kr)], fill=BLACK, outline=WHITE, width=px(10))


    out = im.resize((1024, 1024), Image.LANCZOS)
    if len(sys.argv) > 1:                   # a draft: python3 icon/make_icon.py <file.png> writes only that picture
        out.save(sys.argv[1])
        print("draft", sys.argv[1])
        return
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
