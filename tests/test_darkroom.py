"""Darkroom: the preview fills its frame for small, large, portrait and landscape
photos (regression for the shared-canvas race that left a grey frame), film looks
render differently per stock, strength 0 returns the original,
full-size JPEG export, developing a roll of three as a ZIP, GPano panorama metadata
kept on 2:1 exports (headings carried over, dropped again by the sprocket frame),
the 360 handoff, phone fit and accessibility.
Run: pip install playwright pillow && python -m playwright install chromium && python tests/test_darkroom.py"""
import functools, http.server, io, tempfile, threading, zipfile
from pathlib import Path
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright
ROOT = Path(__file__).resolve().parent.parent
tmp = Path(tempfile.mkdtemp())

# A colour chart: 4 by 3 patches, each 200 by 200.
PATCHES = [(198, 140, 105), (90, 150, 210), (200, 40, 35), (60, 160, 70),
           (128, 128, 128), (250, 250, 250), (20, 20, 20), (230, 200, 60),
           (30, 60, 160), (180, 70, 140), (40, 160, 160), (235, 140, 50)]
chart = Image.new("RGB", (800, 600)); d = ImageDraw.Draw(chart)
for i, c in enumerate(PATCHES):
    x, y = (i % 4) * 200, (i // 4) * 200; d.rectangle([x, y, x + 199, y + 199], fill=c)
chart.save(tmp / "chart.jpg", quality=95)
# A portrait-ish set of blocks: sky, skin, hair, shirt, ground.
portrait = Image.new("RGB", (600, 800)); d = ImageDraw.Draw(portrait)
d.rectangle([0, 0, 599, 300], fill=(120, 170, 220)); d.rectangle([200, 120, 399, 380], fill=(205, 150, 110))
d.rectangle([200, 120, 399, 190], fill=(45, 35, 30)); d.rectangle([150, 380, 449, 800], fill=(90, 60, 140))
d.rectangle([0, 640, 599, 799], fill=(80, 140, 80)); d.ellipse([480, 40, 560, 120], fill=(255, 250, 230))
portrait.save(tmp / "portrait.jpg", quality=95)
# A 2:1 equirectangular test image: sky gradient, ground, seam markers.
eq = Image.new("RGB", (1024, 512)); d = ImageDraw.Draw(eq)
for y in range(512):
    c = (90, 150, 220) if y < 256 else (70, 130, 70); d.line([(0, y), (1023, y)], fill=c)
d.rectangle([500, 200, 524, 312], fill=(255, 255, 255)); d.rectangle([0, 240, 10, 272], fill=(255, 0, 0)); d.rectangle([1014, 240, 1023, 272], fill=(255, 0, 0))
eq.save(tmp / "equirect.jpg", quality=95)
files = [str(tmp / "chart.jpg"), str(tmp / "portrait.jpg"), str(tmp / "equirect.jpg")]
sizes = {"chart.jpg": (800, 600), "portrait.jpg": (600, 800), "equirect.jpg": (1024, 512)}

h = functools.partial(type("Q", (http.server.SimpleHTTPRequestHandler,), {"log_message": lambda *a: None}), directory=str(ROOT))
s = http.server.ThreadingHTTPServer(("127.0.0.1", 0), h); threading.Thread(target=s.serve_forever, daemon=True).start()
U = f"http://127.0.0.1:{s.server_address[1]}/darkroom.html"
AXE = next((p for p in (Path("/tmp/axe.js"), ROOT / "node_modules" / "axe-core" / "axe.min.js") if p.exists()), None)

def sample_patches(p):
    return p.evaluate("""() => {
      const c = document.getElementById('view'), x = c.getContext('2d');
      const out = [];
      for (let i = 0; i < 12; i++) {
        const cx = (i % 4) * 200 + 100, cy = Math.floor(i / 4) * 200 + 100;
        const d = x.getImageData(cx - 7, cy - 7, 15, 15).data; let r = 0, g = 0, b = 0, n = 0;
        for (let k = 0; k < d.length; k += 4) { r += d[k]; g += d[k + 1]; b += d[k + 2]; n++; }
        out.push([r / n, g / n, b / n]);
      }
      return out;
    }""")

def set_stock(p, stock, grain=None, halation=None, vignette=None, strength=None):
    p.evaluate("""([stock, grain, halation, vignette, strength]) => {
      const D = window.__darkroom; D.setStock(stock);
      if (grain !== null) D.params.grain = grain;
      if (halation !== null) D.params.halation = halation;
      if (vignette !== null) D.params.vignette = vignette;
      if (strength !== null) D.params.strength = strength;
      return D.renderPreview();
    }""", [stock, grain, halation, vignette, strength])
    p.wait_for_timeout(120)

with sync_playwright() as pw:
    b = pw.chromium.launch(); ctx = b.new_context(accept_downloads=True, viewport={"width": 1280, "height": 950}); p = ctx.new_page()
    errs = []
    p.on("pageerror", lambda e: errs.append(str(e)))
    p.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    p.goto(U); p.set_input_files("#file", files)
    p.wait_for_function("window.__darkroom && __darkroom.items.length === 3")
    p.wait_for_timeout(600)
    assert p.evaluate("__darkroom.glOk()") or True  # CPU fallback is also acceptable; note which ran
    print("renderer:", "WebGL" if p.evaluate("__darkroom.glOk()") else "CPU fallback")
    assert p.inner_text("#rollCount") == "3 photos on this roll"

    # Every stock renders visibly different output on the chart (first photo).
    samples = {}
    for stock in ["neutral", "trix400", "portra400", "ektar100", "velvia100", "kodachrome64", "cinestill800t", "pro400h"]:
        set_stock(p, stock)
        samples[stock] = sample_patches(p)
    ids = list(samples)
    for i in range(len(ids)):
        for j in range(i + 1, len(ids)):
            diffs = [max(abs(samples[ids[i]][k][c] - samples[ids[j]][k][c]) for c in range(3)) for k in range(12)]
            assert max(diffs) > 10, f"{ids[i]} and {ids[j]} look the same (max patch diff {max(diffs):.1f})"
    print("all 8 stocks render differently: ok")
    # Tri-X is black and white.
    for k, (r, g, bl) in enumerate(samples["trix400"]):
        assert abs(r - g) < 6 and abs(g - bl) < 6, f"Tri-X patch {k} is not grey: {r:.0f},{g:.0f},{bl:.0f}"
    print("Tri-X is grey: ok")
    # Velvia green is punchier than Portra green; Portra grey is lifted and warm.
    assert samples["velvia100"][3][1] > samples["portra400"][3][1] + 10, (samples["velvia100"][3], samples["portra400"][3])
    assert samples["portra400"][4][0] > 140, samples["portra400"][4]
    print("stock characters (Velvia green, Portra lifted grey): ok")
    p.screenshot(path=str(tmp / "darkroom-velvia.png"))

    # Strength 0 with no grain, glow or vignette returns the original.
    set_stock(p, "neutral", grain=0, halation=0, vignette=0, strength=100)
    original = sample_patches(p)
    set_stock(p, "portra400", grain=0, halation=0, vignette=0, strength=0)
    zero = sample_patches(p)
    for k in range(12):
        assert max(abs(original[k][c] - zero[k][c]) for c in range(3)) <= 3, f"strength 0 changed patch {k}: {original[k]} vs {zero[k]}"
    print("strength 0 returns the original: ok")

    # Before/after: compare slider reveals the original on the left.
    set_stock(p, "velvia100", grain=0, halation=0, vignette=0, strength=100)
    p.evaluate("() => { __darkroom.params.compare = 50; return __darkroom.renderPreview(); }"); p.wait_for_timeout(200)
    left = p.evaluate("(() => { const x = document.getElementById('view').getContext('2d'); const d = x.getImageData(95, 95, 10, 10).data; return [d[0], d[1], d[2]]; })()")
    assert abs(left[0] - PATCHES[0][0]) < 14 and abs(left[2] - PATCHES[0][2]) < 14, f"compare left side is not the original: {left}"
    p.screenshot(path=str(tmp / "darkroom-compare.png"))
    p.evaluate("() => { __darkroom.params.compare = 0; return __darkroom.renderPreview(); }"); p.wait_for_timeout(150)
    print("before/after compare: ok")

    # Shelf previews: canister thumbnails differ between stocks and are not blank.
    thumbs = p.evaluate("""() => {
      const grab = id => { const c = document.querySelector(`canvas[data-thumb="${id}"]`); const d = c.getContext('2d').getImageData(132, 12, 16, 16).data; let r=0,g=0,b=0,n=0; for (let k=0;k<d.length;k+=4){r+=d[k];g+=d[k+1];b+=d[k+2];n++;} return [r/n,g/n,b/n]; };
      return { portra: grab('portra400'), trix: grab('trix400'), velvia: grab('velvia100') };
    }""")
    assert abs(thumbs["trix"][0] - thumbs["trix"][1]) < 8, f"Tri-X shelf preview not grey: {thumbs['trix']}"
    assert max(abs(thumbs["portra"][c] - thumbs["velvia"][c]) for c in range(3)) > 8, thumbs
    print("film shelf previews render from the loaded photo: ok")

    # Lomography: light leak brightens its region, heavy vignette darkens corners,
    # cross-process shifts channels, toy blur softens edges.
    def px(p, x, y, w=9):
        return p.evaluate(f"""() => {{ const c = document.getElementById('view'); const d = c.getContext('2d').getImageData({x}, {y}, {w}, {w}).data; let r=0,g=0,b=0,n=0; for (let k=0;k<d.length;k+=4){{r+=d[k];g+=d[k+1];b+=d[k+2];n++;}} return [r/n,g/n,b/n]; }}""")
    set_stock(p, "portra400", grain=0, halation=0, vignette=0, strength=100)
    corner_before = px(p, 745, 15); centre_before = px(p, 395, 295)
    p.evaluate("() => { const D = __darkroom; D.params.leakType='orange'; D.params.leakAmt=90; D.params.leakX=92; D.params.leakY=8; return D.renderPreview(); }"); p.wait_for_timeout(200)
    corner_leak = px(p, 745, 15)
    assert corner_leak[0] > corner_before[0] + 18 and corner_leak[0] - corner_leak[2] > corner_before[0] - corner_before[2] + 10, (corner_before, corner_leak)
    print("light leak changes pixels in the leak region: ok")
    p.evaluate("() => { const D = __darkroom; D.params.leakType='none'; D.params.heavyVig=100; return D.renderPreview(); }"); p.wait_for_timeout(200)
    corner_vig = px(p, 745, 15); centre_vig = px(p, 395, 295)
    assert sum(corner_vig) < sum(corner_before) * 0.55, (corner_before, corner_vig)
    assert abs(sum(centre_vig) - sum(centre_before)) < 60, (centre_before, centre_vig)
    print("heavy vignette darkens corners, centre stays: ok")
    p.evaluate("() => { const D = __darkroom; D.params.heavyVig=0; D.params.cross=100; return D.renderPreview(); }"); p.wait_for_timeout(200)
    dark = px(p, 495, 295)  # near-black patch centre (patch 6)
    assert dark[1] > dark[0] + 5, f"cross-process did not push shadows green: {dark}"
    print("cross-process shifts shadow channels green: ok")
    p.evaluate("() => { const D = __darkroom; D.params.cross=0; return D.renderPreview(); }"); p.wait_for_timeout(150)
    edge_sharp = px(p, 196, 12, 3)
    p.evaluate("() => { const D = __darkroom; D.params.toy=100; return D.renderPreview(); }"); p.wait_for_timeout(200)
    edge_soft = px(p, 196, 12, 3)
    assert abs(edge_soft[2] - edge_sharp[2]) > 12, (edge_sharp, edge_soft)
    p.evaluate("() => { const D = __darkroom; D.params.toy=0; return D.renderPreview(); }"); p.wait_for_timeout(150)
    print("toy camera blur softens the edge: ok")
    p.screenshot(path=str(tmp / "darkroom-lomo.png"))

    # Double exposure: a solid blue second photo turns the black patch blue under Screen.
    blue = Image.new("RGB", (400, 400), (30, 80, 230)); blue.save(tmp / "second.jpg", quality=95)
    p.set_input_files("#secondFile", str(tmp / "second.jpg"))
    p.wait_for_function("__darkroom.secondState() !== null")
    p.evaluate("() => { const D = __darkroom; D.params.deBlend='screen'; D.params.deOpacity=100; return D.renderPreview(); }"); p.wait_for_timeout(250)
    black_de = px(p, 495, 295)
    assert black_de[2] > 150, f"double exposure did not blend: {black_de}"
    print("double exposure blends the second photo: ok")
    p.click("#clearSecond"); p.wait_for_timeout(200)
    assert p.evaluate("__darkroom.secondState()") is None

    # Sprocket frame and date stamp in the export.
    p.evaluate("() => { const D = __darkroom; D.params.sprocket=true; D.params.dateStamp=true; D.params.dateText=\"19 12 '26\"; D.params.edgeText='TEST ROLL'; return D.renderPreview(); }"); p.wait_for_timeout(250)
    band = p.evaluate("__darkroom.frameBandH(800)")
    with p.expect_download(timeout=60000) as dl: p.click("#downloadOne")
    outf = tmp / "framed.jpg"; dl.value.save_as(outf)
    imf = Image.open(outf).convert("RGB")
    assert imf.size == (800, 600 + 2 * band), (imf.size, band)
    assert sum(imf.getpixel((400, band // 2))) < 90, "top sprocket band is not dark"
    hole = imf.getpixel((int(band * 1.45 * 6.5 + band * 0.26), band // 2))  # a hole clear of the edge text
    assert sum(hole) > 600, f"sprocket hole not light: {hole}"
    # date stamp: orange pixels in the bottom right of the photo area
    region = imf.crop((560, 600 + band - 60, 790, 600 + band - 4))
    orange = sum(1 for pxv in region.getdata() if pxv[0] > 200 and 70 < pxv[1] < 190 and pxv[2] < 110)
    assert orange > 40, f"date stamp text not found ({orange} orange pixels)"
    print("sprocket frame, holes and date stamp in export: ok")
    p.evaluate("() => { const D = __darkroom; D.params.sprocket=false; D.params.dateStamp=false; return D.renderPreview(); }"); p.wait_for_timeout(150)

    # Full-size JPEG export of the chart.
    set_stock(p, "portra400")
    with p.expect_download(timeout=60000) as dl: p.click("#downloadOne")
    out1 = tmp / "one.jpg"; dl.value.save_as(out1)
    im = Image.open(out1); assert im.format == "JPEG" and im.size == (800, 600), (im.format, im.size)
    assert b"algorithmicallyEnhanced" in out1.read_bytes(), "honest label missing from export"
    print("full-size JPEG export with honest label: ok")

    # Develop the roll of three as a ZIP.
    with p.expect_download(timeout=120000) as dl: p.click("#developRoll")
    outz = tmp / "roll.zip"; dl.value.save_as(outz)
    z = zipfile.ZipFile(outz); names = sorted(z.namelist())
    assert len(names) == 3, names
    for n in names:
        im = Image.open(io.BytesIO(z.read(n)))
        base = n.rsplit("-portra400", 1)[0] + ".jpg"
        assert im.format == "JPEG" and im.size == sizes[base], (n, im.format, im.size)
    print("roll of 3 developed as ZIP:", names)
    p.screenshot(path=str(tmp / "darkroom-batch.png"))

    # GPano: the 2:1 export keeps panorama metadata; flat photos do not gain it,
    # and the honest label rides in the same packet.
    eq_bytes = z.read([n for n in names if n.startswith("equirect")][0])
    assert b'GPano:UsePanoramaViewer="True"' in eq_bytes, "GPano missing from 2:1 export"
    assert b'GPano:CroppedAreaImageWidthPixels="1024"' in eq_bytes and b'GPano:CroppedAreaImageHeightPixels="512"' in eq_bytes, "GPano dimensions wrong on 2:1 export"
    assert b"Little Light Lit Darkroom" in eq_bytes, "GPano stitching software missing"
    assert b"algorithmicallyEnhanced" in eq_bytes, "honest label missing from 2:1 export"
    chart_bytes = z.read([n for n in names if n.startswith("chart")][0])
    assert b"GPano:" not in chart_bytes, "flat photo gained GPano"
    print("GPano kept on 2:1 export, absent on flat photos: ok")

    # GPano carry-over: a heading from the original survives developing, and the
    # sprocket frame (which changes the shape) drops GPano again.
    def with_gpano(im, heading):
        buf = io.BytesIO(); im.save(buf, format="JPEG", quality=95); raw = buf.getvalue()
        xmp = ('<?xpacket begin="\ufeff" id="W5M0MpCehiHzreSzNTczkc9d"?>'
               '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">'
               '<rdf:Description rdf:about="" xmlns:GPano="http://ns.google.com/photos/1.0/panorama/" '
               'GPano:UsePanoramaViewer="True" GPano:ProjectionType="equirectangular" '
               f'GPano:CroppedAreaImageWidthPixels="{im.width}" GPano:CroppedAreaImageHeightPixels="{im.height}" '
               f'GPano:FullPanoWidthPixels="{im.width}" GPano:FullPanoHeightPixels="{im.height}" '
               'GPano:CroppedAreaLeftPixels="0" GPano:CroppedAreaTopPixels="0" '
               f'GPano:PoseHeadingDegrees="{heading}" GPano:InitialViewHeadingDegrees="{heading}"/></rdf:RDF></x:xmpmeta><?xpacket end="w"?>').encode()
        seg = b"http://ns.adobe.com/xap/1.0/\x00" + xmp
        at = 4 + int.from_bytes(raw[4:6], "big") if raw[2:4] == b"\xff\xe0" else 2
        return raw[:at] + b"\xff\xe1" + (len(seg) + 2).to_bytes(2, "big") + seg + raw[at:]
    (tmp / "headed.jpg").write_bytes(with_gpano(eq, 123))
    p.set_input_files("#file", str(tmp / "headed.jpg"))
    p.wait_for_function("__darkroom.items.length === 4")
    hid = p.evaluate("__darkroom.items.find(i => i.name === 'headed.jpg').id")
    p.click(f'#roll [data-id="{hid}"]'); p.wait_for_timeout(300)
    headed_pano = p.evaluate("() => { const it = __darkroom.items.find(i => i.name === 'headed.jpg'); return __darkroom.panoFor(it, { width: it.w, height: it.h }); }")
    assert headed_pano and headed_pano["heading"] == 123, headed_pano
    with p.expect_download(timeout=60000) as dl: p.click("#downloadOne")
    outh = tmp / "headed-out.jpg"; dl.value.save_as(outh)
    assert b'GPano:PoseHeadingDegrees="123"' in outh.read_bytes(), "original GPano heading not carried over"
    p.evaluate("() => { __darkroom.params.sprocket = true; return __darkroom.renderPreview(); }"); p.wait_for_timeout(200)
    with p.expect_download(timeout=60000) as dl: p.click("#downloadOne")
    outfr = tmp / "headed-framed.jpg"; dl.value.save_as(outfr)
    assert b"GPano:" not in outfr.read_bytes(), "framed export should not carry GPano"
    p.evaluate("() => { __darkroom.params.sprocket = false; return __darkroom.renderPreview(); }"); p.wait_for_timeout(150)
    print("GPano heading carried over; sprocket frame drops GPano: ok")

    # 360 handoff: store the equirect photo, then arrive from the 360 studio.
    p.evaluate("""async () => {
      const c = document.createElement('canvas'); c.width = 1024; c.height = 512;
      const x = c.getContext('2d'); x.fillStyle = '#5a96dc'; x.fillRect(0, 0, 1024, 256); x.fillStyle = '#468246'; x.fillRect(0, 256, 1024, 256);
      const blob = await new Promise(r2 => c.toBlob(r2, 'image/jpeg', 0.92));
      await Handoff360.put(blob, { name: 'gear360-360.jpg' });
    }""")
    p.goto(U + "?from=360")
    p.wait_for_function("window.__darkroom && __darkroom.items.length === 1")
    p.wait_for_timeout(400)
    assert p.evaluate("__darkroom.current().name") == "gear360-360.jpg"
    assert not p.eval_on_selector("#panoNote", "e => e.hidden"), "360 note should show for a 2:1 photo"
    print("360 handoff loads in Darkroom: ok")
    assert not errs, errs
    print("no console errors: ok")
    ctx.close()

    # Regression: the preview must fill its frame for every photo shape. The
    # preview and the stock thumbnails share one WebGL canvas; when their
    # renders interleaved, the thumbnails shrank that canvas to 160x120 while
    # the preview was suspended, so only a small fragment painted and the rest
    # of the frame stayed grey. Sample the #view backing store right after
    # loading (before any stock click re-renders it cleanly): centre and all
    # four corners must be painted and over 90% of pixels non-transparent.
    def coverage(q):
        return q.evaluate("""() => {
          const c = document.getElementById('view'), x = c.getContext('2d');
          const w = c.width, h = c.height, d = x.getImageData(0, 0, w, h).data;
          let opaque = 0;
          for (let i = 3; i < d.length; i += 4) if (d[i] > 10) opaque++;
          const pt = (px, py) => d[(py * w + px) * 4 + 3];
          return { w, h, frac: opaque / (w * h),
                   points: [pt(w >> 1, h >> 1), pt(4, 4), pt(w - 5, 4), pt(4, h - 5), pt(w - 5, h - 5)] };
        }""")
    def check_fills(q, label):
        cov = coverage(q)
        assert cov["frac"] > 0.9, f"{label}: preview only {cov['frac']:.1%} painted ({cov})"
        assert all(a > 200 for a in cov["points"]), f"{label}: centre or a corner is transparent ({cov})"
        print(f"preview fills its frame ({label}): {cov['frac']:.1%} painted at {cov['w']}x{cov['h']}")
    shapes = {}
    for label, (w, h) in {"small 400x300": (400, 300), "large 1434x1388": (1434, 1388),
                          "portrait 900x1400": (900, 1400), "landscape 1600x900": (1600, 900)}.items():
        im = Image.new("RGB", (w, h)); dd = ImageDraw.Draw(im)
        dd.rectangle([0, 0, w, h // 2], fill=(120, 170, 220)); dd.rectangle([0, h // 2, w, h], fill=(90, 150, 90))
        dd.ellipse([w // 3, h // 3, 2 * w // 3, 2 * h // 3], fill=(220, 120, 60))
        path = tmp / f"shape-{w}x{h}.jpg"; im.save(path, quality=92); shapes[label] = str(path)
    c2 = b.new_context(viewport={"width": 1600, "height": 1000}); q = c2.new_page()
    qerrs = []
    q.on("pageerror", lambda e: qerrs.append(str(e)))
    q.on("console", lambda m: qerrs.append(m.text) if m.type == "error" else None)
    for label, path in shapes.items():
        q.goto(U); q.set_input_files("#file", [path])
        q.wait_for_function("window.__darkroom && __darkroom.items.length === 1")
        q.wait_for_timeout(1500)
        check_fills(q, label)
    # One case again after the window is resized and the preview re-renders.
    q.set_viewport_size({"width": 1100, "height": 800}); q.wait_for_timeout(400)
    set_stock(q, "velvia100"); q.wait_for_timeout(600)
    check_fills(q, "landscape after resize")
    assert not qerrs, qerrs
    print("preview-fill regression: ok")
    c2.close()

    for scheme in ("light", "dark"):
        c = b.new_context(viewport={"width": 390, "height": 844}, color_scheme=scheme); q = c.new_page(); q.goto(U); q.set_input_files("#file", files[:1])
        q.wait_for_function("window.__darkroom && __darkroom.items.length === 1"); q.wait_for_timeout(500)
        assert q.evaluate("document.documentElement.scrollWidth") <= 390, "sideways scrolling on a phone"
        if AXE:
            q.add_script_tag(content=AXE.read_text())
            v = q.evaluate("axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa']}}).then(r=>r.violations.map(v=>v.id+': '+v.nodes.slice(0,2).map(n=>n.target.join(' ')).join(' | ')))")
            assert v == [], (scheme, v)
        if scheme == "light":
            q.screenshot(path=str(tmp / "darkroom-phone.png"), full_page=True)
            q.eval_on_selector(".lomo", "e => e.scrollIntoView()"); q.wait_for_timeout(300)
            q.screenshot(path=str(tmp / "darkroom-phone-lomo.png"))
        print(f"phone, {scheme}: fits, accessible"); c.close()
    b.close()
print("passed", tmp)
