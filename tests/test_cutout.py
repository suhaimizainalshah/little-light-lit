"""AI background removal in Photo and Design: keeps the subject, clears the background, keeps the photo's size, contacts no other site and works offline.
Run: pip install playwright pillow && python -m playwright install chromium && python tests/test_cutout.py"""
import base64, functools, http.server, io, threading
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter
from playwright.sync_api import sync_playwright
REPO = Path(__file__).resolve().parent.parent
im = Image.new("RGB", (900, 700), (190, 205, 215)); d = ImageDraw.Draw(im)  # a red mug on a plain table
d.rectangle((0, 480, 900, 700), fill=(170, 150, 125)); d.ellipse((520, 270, 660, 450), outline=(170, 30, 25), width=32); d.rounded_rectangle((300, 200, 570, 540), 40, fill=(200, 40, 30)); d.ellipse((300, 170, 570, 240), fill=(120, 20, 15))
buf = io.BytesIO(); im.filter(ImageFilter.GaussianBlur(1)).save(buf, "PNG"); photo = {"name": "mug.png", "mimeType": "image/png", "buffer": buf.getvalue()}
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
s = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Q, directory=str(REPO))); threading.Thread(target=s.serve_forever, daemon=True).start()
U = f"http://127.0.0.1:{s.server_address[1]}/"
IN, OUT = ((430, 380), (350, 300), (520, 480)), ((40, 40), (860, 60), (60, 650), (850, 650), (150, 350))
def shot(p, sel): return Image.open(io.BytesIO(base64.b64decode(p.evaluate("s => document.querySelector(s).toDataURL()", sel).split(",")[1]))).convert("RGBA")
def check(where, r, x0, y0, k, gone):
    at = lambda q: r.getpixel((round(x0 + q[0] * k), round(y0 + q[1] * k)))
    for q in IN: assert all(abs(a - b) < 14 for a, b in zip(at(q), (200, 40, 30, 255))), (where, q, at(q))
    for q in OUT: assert gone(at(q)), (where, q, at(q))
    print(f"{where}: subject kept, background cleared")
with sync_playwright() as pw:
    b = pw.chromium.launch(); c = b.new_context(); other = set(); c.on("request", lambda r: other.add(r.url) if not r.url.startswith((U, "data:", "blob:")) and "abacus" not in r.url else None)
    c.route("**/abacus*/**", lambda r: r.abort())
    def photo_page(where):
        p.set_input_files("#file", photo); p.wait_for_selector("#wrap:not([hidden])"); p.click("[data-tool=background]"); p.click("#bgRemove")
        p.wait_for_function("/^(Background removed|Couldn)/.test(document.querySelector('#bgMsg').textContent)", timeout=60000); assert "removed" in p.inner_text("#bgMsg"), p.inner_text("#bgMsg"); p.wait_for_timeout(300)
        r = shot(p, "#view"); assert abs(r.width / r.height - 900 / 700) < .01, r.size; check(where, r, 0, 0, r.width / 900, lambda c: c[3] < 15)
    p = c.new_page(); p.goto(U + "index.html"); p.evaluate("navigator.serviceWorker.ready"); photo_page("Photo")
    g = c.new_page(); g.goto(U + "design.html"); g.locator("[data-preset]").first.click(); g.set_input_files("#imgIn", photo); g.click("[data-act=removeBg]")
    g.wait_for_function("document.querySelector('#busy').hidden && /Background removed/.test(document.body.textContent)", timeout=60000); g.wait_for_timeout(300)
    r = shot(g, "#cv"); k = min(r.width * .7 / 900, r.height * .7 / 700); check("Design", r, r.width / 2 - 450 * k, r.height / 2 - 350 * k, k, lambda c: min(c) > 240)
    p.reload(); photo_page("Photo again"); s.shutdown(); s.server_close(); c.set_offline(True); p.reload(); photo_page("Photo, offline")
    assert not other, other; b.close()
print("passed")
