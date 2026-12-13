"""Render PNG icons (same design as public/icons/icon.svg). Usage: python3 scripts/make-icons.py"""
from PIL import Image, ImageDraw

def render(size, out):
    S = 4096
    k = S / 512
    im = Image.new("RGB", (S, S), "#2f9e8f")
    d = ImageDraw.Draw(im)
    # open book
    white = "white"
    d.polygon([(256*k, 170*k), (256*k, 372*k), (130*k, 340*k), (130*k, 138*k)], fill=white)
    d.polygon([(256*k, 170*k), (256*k, 372*k), (382*k, 340*k), (382*k, 138*k)], fill="#e6f4f1")
    d.line([(256*k, 170*k), (256*k, 372*k)], fill="#2f9e8f", width=int(10*k))
    # star
    cx, cy, r = 256*k, 112*k, 34*k
    import math
    pts = []
    for i in range(10):
        a = -math.pi/2 + i*math.pi/5
        rr = r if i % 2 == 0 else r*0.45
        pts.append((cx + rr*math.cos(a), cy + rr*math.sin(a)))
    d.polygon(pts, fill="#f2c94c")
    im.resize((size, size), Image.LANCZOS).save(out)

for size, name in ((192, "icon-192.png"), (512, "icon-512.png"), (180, "apple-touch-icon.png")):
    render(size, "public/icons/" + name)
