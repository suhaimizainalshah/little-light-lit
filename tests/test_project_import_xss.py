"""Lesson files, student answers, answer codes, Animate projects and Design files made by someone else must never run code when opened.
Every value in each file is swapped, one at a time, for a harmless piece of markup that would set a flag if it ran. Normal files must still open.
Run: pip install playwright && python -m playwright install chromium && python tests/test_project_import_xss.py"""
import base64, copy, functools, http.server, json, threading
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT = Path(__file__).resolve().parent.parent
EVIL = 'x"><img src=x onerror="window.__xss=1">'

h = functools.partial(type("Q", (http.server.SimpleHTTPRequestHandler,), {"log_message": lambda *a: None}), directory=str(ROOT))
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), h); threading.Thread(target=srv.serve_forever, daemon=True).start()
U = f"http://127.0.0.1:{srv.server_address[1]}/"


def as_json(o): return {"name": "shared.json", "mimeType": "application/json", "buffer": json.dumps(o).encode()}


def leaves(o, at=()):
    if isinstance(o, (dict, list)):
        for k, v in (o.items() if isinstance(o, dict) else enumerate(o)): yield from leaves(v, at + (k,))
    else: yield at


def swapped(o, at, value):
    o = copy.deepcopy(o); t = o
    for k in at[:-1]: t = t[k]
    t[at[-1]] = value; return o


def each(p, js, n):
    """Open every panel in turn. A damaged value may stop one panel, which is fine as long as it runs no code."""
    for i in range(n): p.evaluate("([js, i]) => { try { (0, eval)(js)(i); } catch (e) {} }", [js, i])


def lesson(p, o): p.set_input_files("#projIn", as_json(o)); p.wait_for_timeout(80); each(p, "i => { sel = L.items[i]?.id ?? null; renderPane(); }", len(o["lesson"]["items"])); each(p, "() => { sel = null; tab = 'lesson'; renderPane(); }", 1)
def answers(p, o): p.click("#openResults"); p.set_input_files("#resIn", as_json(o))
def code(p, o): p.click("#openResults"); p.fill("#codes", "BL1." + base64.urlsafe_b64encode(json.dumps(o).encode()).decode().rstrip("=")); p.click("#addCodes")
def animate(p, o): p.set_input_files("#projIn", as_json(o)); p.wait_for_timeout(120); each(p, "i => { sel = P.scenes[0].items[i]?.id ?? null; renderPane(); }", len(o["scenes"][0]["items"]))


def design(p, o):
    p.set_input_files("#projIn", as_json(o)); p.wait_for_timeout(80)
    each(p, "i => { sel = null; tab = ['add', 'layers', 'page', 'brand'][i]; renderPane(); }", 4); each(p, "i => { sel = D.layers[i].id; renderPane(); }", len(o["doc"]["layers"])); each(p, "() => { sel = null; tab = 'layers'; renderPane(); }", 1)


PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII="
box = {"x": 20, "y": 20, "w": 40, "h": 40, "rot": 0, "opacity": 1, "blend": "source-over", "shadow": {"on": True, "blur": 4, "y": 2, "color": "#000000"}, "outline": {"on": True, "w": 2, "color": "#000000"}, "glow": {"on": True, "blur": 9, "color": "#FFFFFF"}}
item = {"x": .5, "y": .5, "scale": 1, "start": 0, "animDur": 2, "anim": "draw", "color": "#1B1F24"}
RESPONSE = {"kind": "littlelightlit-lesson-response", "lesson": {"id": "l", "title": "Rivers"}, "student": {"name": "Ben", "cls": "4A"}, "score": {"correct": 1, "gradable": 1}, "watched": 50, "finishedAt": "2026-12-28T00:00:00Z", "ending": "Sea", "path": ["Hill"],
            "answers": [{"id": "q", "type": "mc", "prompt": "Where?", "t": 1, "answer": "Sea", "correct": True}, {"id": "o", "type": "open", "prompt": "Why?", "t": 2, "answer": "Gravity", "correct": None}, {"id": "b", "type": "branch", "prompt": "Go", "t": 3, "answer": "Left", "correct": None}, {"id": "p", "type": "poll", "prompt": "Vote", "t": 4, "answer": "Yes", "correct": None}]}
CASES = {
    "lesson": ("lesson.html", lesson, {"kind": "littlelightlit-lesson", "v": 1, "lesson": {"id": "l", "title": "Rivers", "intro": "Hello", "lang": "en", "skip": "rewind", "maxSpeed": 2, "pass": 60, "handIn": "Hand in", "sheet": "", "email": "", "yt": "", "story": {"look": "Blue coat"},
        "clips": [{"id": "c1", "name": "Hill", "file": "a.mp4", "end": "next", "scene": "A hill"}, {"id": "c2", "name": "Sea", "file": "b.mp4", "end": "end", "scene": "The sea"}],
        "items": [{"id": "i1", "type": "mc", "clip": "c1", "t": 1, "prompt": "Where?", "fbOk": "Yes", "fbNo": "No", "choices": [{"text": "Sea", "ok": True}, {"text": "Hill", "ok": False}]}, {"id": "i2", "type": "note", "clip": "c1", "t": 2, "prompt": "Note", "text": "Text", "link": "https://example.com/", "auto": 3},
                  {"id": "i3", "type": "branch", "clip": "c1", "t": 3, "prompt": "Go", "choices": [{"text": "Time", "to": "__time", "at": 9}, {"text": "Sea", "to": "c2"}]}, {"id": "i4", "type": "jump", "clip": "c1", "t": 4, "to": "__time", "at": 9}, {"id": "i5", "type": "open", "clip": "c1", "t": 5, "prompt": "Why?"}]}}, "document.querySelectorAll('#pane [data-pick]').length === 5"),
    "answers file": ("lesson.html", answers, RESPONSE, "document.querySelector('#results').innerText.includes('Ben')"),
    "answer code": ("lesson.html", code, RESPONSE, "document.querySelector('#results').innerText.includes('Ben')"),
    "Animate project": ("animate.html", animate, {"v": 1, "aspect": "16:9", "quality": "fhd", "hand": True, "handStyle": "custom", "customHand": {"src": PNG, "tx": .1, "ty": .1, "size": 1}, "handSkin": 1, "musicVol": 35, "voiceVol": 100, "images": {"m": PNG}, "scenes": [{"dur": 4, "style": "whiteboard", "bg": "plain", "color": "#FFFFFF", "trans": "fade", "items": [
        {**item, "id": "t", "type": "text", "text": "Hello", "font": "Pen: neat", "size": 64}, {**item, "id": "p", "type": "prop", "prop": "star"}, {**item, "id": "i", "type": "image", "mid": "m"}]}]}, "document.querySelectorAll('#pane').length === 1 && P.scenes[0].items.length === 3"),
    "Design file": ("design.html", design, {"kind": "littlelightlit-design", "images": {"m": {"work": PNG, "orig": PNG}}, "doc": {"w": 200, "h": 100, "name": "Card", "preset": "insta", "bg": {"type": "gradient", "c1": "#FFFFFF", "c2": "#F7E7CE", "angle": 135}, "layers": [
        {**box, "id": "t", "type": "text", "text": "Hello", "font": "Inter", "size": 20, "color": "#000000", "align": "left", "weight": 400, "spacing": 0, "lh": 1.2, "curve": 0}, {**box, "id": "s", "type": "shape", "shape": "rect", "fill": "#FF0000", "fill2": "#00FF00", "radius": .1, "strokeW": 1},
        {**box, "id": "q", "type": "qr", "text": "https://example.com", "color": "#000000", "bg": "#FFFFFF"}, {**box, "id": "i", "type": "image", "mid": "m", "frame": "rounded", "radius": .1, "adj": {"bri": 0, "con": 0, "sat": 0, "hue": 0, "blur": 0, "gray": 0, "sepia": 0}}]}}, "document.querySelectorAll('#pane .lyr').length === 4"),
}
SKIP = {"kind", "type"}  # these choose what is shown, and another value shows nothing
with sync_playwright() as pw:
    def run(page, act, o, shows="true"):
        c = b.new_context(service_workers="block"); c.route("**/abacus.jasoncameron.dev/**", lambda r: r.abort()); p = c.new_page(); p.set_default_timeout(8000); p.on("dialog", lambda d: d.accept())
        p.goto(U + page); act(p, o); p.wait_for_timeout(100); ran, ok = p.evaluate("window.__xss === 1"), p.evaluate(shows); c.close(); return ran, ok
    for name, (page, act, good, shows) in CASES.items():
        b = pw.chromium.launch()  # a new browser each time, as one browser can stall after hundreds of windows
        assert run(page, act, good, shows)[1], f"{name}: a normal file no longer opens"
        tried = [at for at in leaves(good) if at[-1] not in SKIP]; bad = [".".join(map(str, at)) for at in tried if run(page, act, swapped(good, at, EVIL))[0]]
        assert not bad, f"{name}: these values ran code: {bad}"
        print(f"{name}: opens, and {len(tried)} values stay harmless", flush=True); b.close()
print("passed")
