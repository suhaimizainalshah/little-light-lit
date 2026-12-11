"""Photo booth: upload photos, reorder them, choose each crop, mix camera shots with
uploaded photos, and keep the honest source label right in every mix.
Run: pip install playwright pillow && python -m playwright install chromium && python tests/test_photobooth.py"""
import binascii, functools, http.server, re, tempfile, threading
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright
ROOT = Path(__file__).resolve().parent.parent
tmp = Path(tempfile.mkdtemp())
Image.new("RGB", (1200, 900), (220, 30, 30)).save(tmp / "red.jpg")
Image.new("RGB", (1200, 900), (30, 160, 60)).save(tmp / "green.jpg")
wide = Image.new("RGB", (2400, 900), (30, 60, 200)); wide.paste((240, 200, 30), (1200, 0, 2400, 900)); wide.save(tmp / "wide.jpg")
Image.new("RGB", (1200, 900), (140, 60, 180)).save(tmp / "ai.png")
raw = (tmp / "ai.png").read_bytes()  # an "AI-generated" picture: IPTC source label in a tEXt chunk
data = b"XML:com.adobe.xmp\x00" + b'<rdf:Description Iptc4xmpExt:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia"/>'
chunk = len(data).to_bytes(4, "big") + b"tEXt" + data + (binascii.crc32(b"tEXt" + data) & 0xFFFFFFFF).to_bytes(4, "big")
(tmp / "ai.png").write_bytes(raw[:33] + chunk + raw[33:])
h = functools.partial(type("Q", (http.server.SimpleHTTPRequestHandler,), {"log_message": lambda *a: None}), directory=str(ROOT))
s = http.server.ThreadingHTTPServer(("127.0.0.1", 0), h); threading.Thread(target=s.serve_forever, daemon=True).start()
U = f"http://127.0.0.1:{s.server_address[1]}/photobooth.html"
FAKE_CAM = ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"]

def strip(p, name):
    with p.expect_download(timeout=30000) as dl: p.click("#dlBtn")
    out = tmp / name; dl.value.save_as(out); return out

def cell_colours(png, n):
    im = Image.open(png).convert("RGB")
    assert im.width == 1208, im.size  # pad 64 + photo 1080 + pad 64
    return [im.getpixel((604, 64 + i * 850 + 405)) for i in range(n)], im.height

def label_of(png):
    m = re.search(rb"digitalsourcetype/([A-Za-z]+)", Path(png).read_bytes())
    return m.group(1).decode() if m else None

def near(c, t): return all(abs(c[k] - t[k]) < 45 for k in range(3))
RED, GREEN, BLUE, YELLOW = (220, 30, 30), (30, 160, 60), (30, 60, 200), (240, 200, 30)

with sync_playwright() as pw:
    b = pw.chromium.launch(args=FAKE_CAM)

    # --- upload three photos, reorder them, choose the wide photo's crop ---
    ctx = b.new_context(accept_downloads=True, viewport={"width": 1280, "height": 900}); p = ctx.new_page(); errs = []
    p.on("pageerror", lambda e: errs.append(str(e)))
    p.goto(U); p.set_input_files("#photoIn", [str(tmp / "red.jpg"), str(tmp / "green.jpg"), str(tmp / "wide.jpg")])
    p.wait_for_selector(".shot:nth-child(3)")
    assert p.eval_on_selector_all(".shot .meta span", "els => els.map(e => e.textContent)") == ["Your photo"] * 3
    p.click('.shot:nth-child(3) button[data-move="-1"]')   # wide before green
    p.click('.shot:nth-child(2) button[data-move="-1"]')   # wide first: wide, red, green
    p.click('button[data-crop="0"]'); p.wait_for_selector("#cropCv")
    p.evaluate("const e = document.querySelector('#cropX'); e.value = 0; e.dispatchEvent(new Event('input', {bubbles: true}))")
    cols, height = cell_colours(strip(p, "a.png"), 3)
    assert near(cols[0], BLUE) and near(cols[1], RED) and near(cols[2], GREEN), cols  # crop chose the blue left half
    assert height == 2788, height
    assert label_of(tmp / "a.png") == "composite", label_of(tmp / "a.png")
    p.evaluate("const e = document.querySelector('#cropX'); e.value = 100; e.dispatchEvent(new Event('input', {bubbles: true}))")
    cols, _ = cell_colours(strip(p, "b.png"), 3)
    assert near(cols[0], YELLOW), cols  # crop moved to the yellow right half
    print("upload, reorder, crop position: ok")
    p.click('.shot:nth-child(2) button[data-del]')  # remove red
    p.wait_for_selector(".shot:nth-child(2)"); assert p.locator(".shot").count() == 2
    _, height = cell_colours(strip(p, "c.png"), 2); assert height == 1938, height
    print("remove a photo: ok")
    assert not errs, errs
    ctx.close()

    # --- camera only, then mix in an AI-labelled upload: the label must stay honest ---
    ctx = b.new_context(accept_downloads=True, viewport={"width": 1280, "height": 900}); ctx.grant_permissions(["camera"])
    p = ctx.new_page(); errs = []; p.on("pageerror", lambda e: errs.append(str(e)))
    p.goto(U); p.click('button[data-n="1"]'); p.click("#startCam"); p.wait_for_selector("#camView:not([hidden])")
    p.click("#shoot"); p.wait_for_selector(".shot", timeout=30000)
    assert p.eval_on_selector_all(".shot .meta span", "els => els.map(e => e.textContent)") == ["Camera"]
    strip(p, "cam.png"); assert label_of(tmp / "cam.png") == "compositeCapture", label_of(tmp / "cam.png")
    p.set_input_files("#photoIn", [str(tmp / "ai.png")])  # Add photos appends, it does not replace
    p.wait_for_selector(".shot:nth-child(2)")
    assert p.eval_on_selector_all(".shot .meta span", "els => els.map(e => e.textContent)") == ["Camera", "Your photo"]
    _, height = cell_colours(strip(p, "mix.png"), 2); assert height == 1938, height
    assert label_of(tmp / "mix.png") == "compositeWithTrainedAlgorithmicMedia", label_of(tmp / "mix.png")
    print("camera shot mixed with an AI-labelled upload, label kept: ok")
    assert not errs, errs
    ctx.close()

    # --- the other way round: uploaded photo first, then add a camera shot ---
    ctx = b.new_context(accept_downloads=True, viewport={"width": 1280, "height": 900}); ctx.grant_permissions(["camera"])
    p = ctx.new_page(); errs = []; p.on("pageerror", lambda e: errs.append(str(e)))
    p.goto(U); p.set_input_files("#photoIn", [str(tmp / "red.jpg")]); p.wait_for_selector(".shot")
    p.click("#addCam"); p.wait_for_selector("#camView:not([hidden])"); p.click("#shoot")
    p.wait_for_selector(".shot:nth-child(2)", timeout=30000)
    assert p.eval_on_selector_all(".shot .meta span", "els => els.map(e => e.textContent)") == ["Your photo", "Camera"]
    strip(p, "mix2.png"); assert label_of(tmp / "mix2.png") == "composite", label_of(tmp / "mix2.png")
    print("uploaded photo mixed with a camera shot: ok")
    assert not errs, errs
    ctx.close()

    # --- phone: editor fits, no sideways scrolling ---
    ctx = b.new_context(viewport={"width": 390, "height": 844}); p = ctx.new_page()
    p.goto(U); p.set_input_files("#photoIn", [str(tmp / "red.jpg"), str(tmp / "wide.jpg")]); p.wait_for_selector(".shot:nth-child(2)")
    p.click('button[data-crop="1"]'); p.wait_for_selector("#cropCv")
    assert p.evaluate("document.documentElement.scrollWidth") <= 390, "sideways scrolling on a phone"
    print("phone layout: ok")
    ctx.close(); b.close()
print("all photobooth checks passed")
