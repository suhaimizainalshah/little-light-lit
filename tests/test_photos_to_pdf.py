"""Photos to PDF: reorder, rotate, A4 and fit-to-photo pages, the page order and colours in the PDF, phone fit and accessibility.
Run: pip install playwright pillow && python -m playwright install chromium && python tests/test_photos_to_pdf.py"""
import functools, http.server, subprocess, tempfile, threading
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright
ROOT = Path(__file__).resolve().parent.parent
tmp = Path(tempfile.mkdtemp()); photos = []
for n, (w, h), c in (("blue", (600, 1000), (31, 119, 180)), ("orange", (1200, 600), (255, 127, 14)), ("green", (800, 800), (44, 160, 44))):
    Image.new("RGB", (w, h), c).save(tmp / f"{n}.jpg"); photos.append(str(tmp / f"{n}.jpg"))
h = functools.partial(type("Q", (http.server.SimpleHTTPRequestHandler,), {"log_message": lambda *a: None}), directory=str(ROOT))
s = http.server.ThreadingHTTPServer(("127.0.0.1", 0), h); threading.Thread(target=s.serve_forever, daemon=True).start()
U = f"http://127.0.0.1:{s.server_address[1]}/pdf.html"
AXE = next((p for p in (Path("/tmp/axe.js"), ROOT / "node_modules" / "axe-core" / "axe.min.js") if p.exists()), None)

def make(p, size, out):
    p.select_option("#size", size)
    with p.expect_download(timeout=30000) as dl: p.click("#make")
    dl.value.save_as(out)
    info = subprocess.run(["pdfinfo", "-f", "1", "-l", "9", str(out)], capture_output=True, text=True).stdout
    return [l.split(":", 1)[1].split(" pts")[0].strip() for l in info.splitlines() if l.startswith("Page") and "size" in l]

def centre_colour(pdf, page):
    png = tmp / f"pg{page}"; subprocess.run(["pdftoppm", "-r", "20", "-f", str(page), "-l", str(page), "-png", str(pdf), str(png)], check=True)
    im = Image.open(next(tmp.glob(f"pg{page}*.png"))).convert("RGB"); return im.getpixel((im.width // 2, im.height // 2))

with sync_playwright() as pw:
    b = pw.chromium.launch(); ctx = b.new_context(accept_downloads=True, viewport={"width": 1100, "height": 900}); p = ctx.new_page(); errs = []
    p.on("pageerror", lambda e: errs.append(str(e)))
    p.goto(U); p.set_input_files("#file", photos); p.wait_for_selector(".ph:nth-child(3)")
    assert p.inner_text("#count") == "3 photos"
    p.click(".ph:nth-child(3) button[data-a=up]")              # green moves before orange: blue, green, orange
    p.click(".ph:nth-child(1) button[data-a=rot]")             # blue turned a quarter: now wider than tall
    order = p.evaluate("window.__photosPdf.items.map(i => i.name)")
    assert order == ["blue.jpg", "green.jpg", "orange.jpg"], order
    a4 = make(p, "a4", tmp / "a4.pdf")
    print("A4 pages:", a4)
    assert a4 == ["841.89 x 595.28", "595.28 x 841.89", "841.89 x 595.28"], a4   # the rotated blue and the wide orange get landscape pages
    cols = [centre_colour(tmp / "a4.pdf", i) for i in (1, 2, 3)]
    near = lambda c, t: all(abs(c[k] - t[k]) < 40 for k in range(3))
    assert near(cols[0], (31, 119, 180)) and near(cols[1], (44, 160, 44)) and near(cols[2], (255, 127, 14)), cols
    print("page order by colour: blue, green, orange: ok")
    fit = make(p, "fit", tmp / "fit.pdf")
    print("Fit-to-photo pages:", fit)
    assert fit == ["750 x 450", "600 x 600", "842 x 421"], fit
    assert not errs, errs
    ctx.close()
    for scheme in ("light", "dark"):
        c = b.new_context(viewport={"width": 390, "height": 844}, color_scheme=scheme); q = c.new_page(); q.goto(U); q.set_input_files("#file", photos); q.wait_for_selector(".ph:nth-child(3)")
        assert q.evaluate("document.documentElement.scrollWidth") <= 390, "sideways scrolling on a phone"
        spill = q.evaluate("[...document.querySelectorAll('.ph')].filter(c => { const r = c.getBoundingClientRect(); return [...c.querySelectorAll('button, .pic')].some(e => e.getBoundingClientRect().right > r.right + 1); }).length")
        assert spill == 0, f"{spill} photo cards spill past their column"
        if AXE:
            q.add_script_tag(content=AXE.read_text())
            v = q.evaluate("axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa']}}).then(r=>r.violations.map(v=>v.id+': '+v.nodes.slice(0,2).map(n=>n.target.join(' ')).join(' | ')))")
            assert v == [], (scheme, v)
        if scheme == "light": q.screenshot(path=str(tmp / "phone.png"), full_page=True)
        print(f"phone, {scheme}: fits, accessible"); c.close()
    b.close()
print("passed", tmp)
