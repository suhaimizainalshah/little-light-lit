"""Offline: every page reopens without internet after the tools have been saved, the saved list is complete, and an update still arrives.
Run: pip install playwright && python -m playwright install chromium && python tests/test_offline.py"""
import functools, http.server, json, re, shutil, subprocess, tempfile, threading
from pathlib import Path
from playwright.sync_api import sync_playwright
REPO = Path(__file__).resolve().parent.parent
files = [f for f in subprocess.check_output(["git", "ls-files", "-co", "--exclude-standard"], cwd=REPO, text=True).splitlines() if (REPO / f).is_file()]
sw = (REPO / "sw.js").read_text(); listed = {f for n in ("PAGES", "LARGE") for f in json.loads(re.search(rf"const {n} = (\[.*?\]);", sw, re.S)[1])} - {"./"}
served = {f for f in files if not f.startswith(("tests/", ".")) and not f.endswith((".md", ".txt", "LICENSE", ".pyc")) and f != "sw.js"}
assert listed == served, ("sw.js lists are out of date", "missing", sorted(served - listed), "extra", sorted(listed - served))
ROOT = Path(tempfile.mkdtemp()) / "site"; [((ROOT / f).parent.mkdir(parents=True, exist_ok=True), shutil.copy(REPO / f, ROOT / f)) for f in files]
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self): self.send_header("Cache-Control", "no-store"); super().end_headers()  # so only the saved copy can answer
s = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Q, directory=str(ROOT))); threading.Thread(target=s.serve_forever, daemon=True).start()
U = f"http://127.0.0.1:{s.server_address[1]}/"; HOME = ""; pages = sorted(f for f in served if f.endswith(".html"))
with sync_playwright() as pw:
    b = pw.chromium.launch(args=["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"])
    # one page opened once, then no internet
    c = b.new_context(); p = c.new_page(); p.goto(U + "3d.html"); p.evaluate("navigator.serviceWorker.ready"); p.wait_for_timeout(2500); c.set_offline(True)
    miss = []; p.on("requestfailed", lambda r: miss.append(r.url) if r.url.startswith(U) and r.method == "GET" else None); p.reload(); p.wait_for_timeout(1000)
    assert not miss, miss; print("3d.html: reopens offline after one visit"); c.close()
    # everything saved with the button
    c = b.new_context(); p = c.new_page(); p.goto(U + HOME); p.evaluate("navigator.serviceWorker.ready"); p.wait_for_selector("#offlineBox:not([hidden])", state="attached")
    p.evaluate("document.querySelector('#offlineBox button').click()"); p.wait_for_function("document.querySelector('#offlineBox span').textContent.includes('Every')", timeout=60000)
    c.set_offline(True)
    for f in pages:
        g = c.new_page(); bad = []; g.on("requestfailed", lambda r: bad.append(r.url) if r.url.startswith(U) and r.method == "GET" else None); g.on("pageerror", lambda e: bad.append(str(e)))
        g.goto(U + f); g.wait_for_timeout(500); assert not bad and g.title(), (f, bad); g.close()
    print(f"all {len(pages)} pages open offline")
    c.set_offline(False); f = ROOT / HOME if HOME else ROOT / "index.html"; f.write_text(f.read_text().replace("<title>", "<title>NEW ")); p.goto(U + HOME); assert p.title().startswith("NEW "), p.title(); print("an update arrives on the next visit")
    b.close()
print("passed")
