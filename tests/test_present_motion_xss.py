"""Present/Motion/Course shared-JSON XSS regression (repo security audit, 27 Dec 2026).

A crafted shared .present.json / .motion.json must not break out of an image
src into onerror (or any other attribute), unsafe schemes must be dropped,
schema cleaning must run on import and before the autosaved draft is written,
and legitimate data:image / https images must survive. The same class in Course
(Import from Motion o.src, a crafted .course.json, and the course player) is covered too.

Run: pip install playwright && python -m playwright install chromium \
     && python tests/test_present_motion_xss.py
"""
import functools, http.server, json, pathlib, tempfile, threading
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
PNG = ("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=")
EVIL = 'x" onerror="window.__xss=1'
BAD_SRCS = [EVIL, "javascript:window.__xss=1", "data:text/html,<script>window.__xss=1</script>",
            'https://example.com/a.png" onerror="window.__xss=1', "//example.com/a.png",
            "http://example.com/a.png", "data:image/png;base64,not base64!!", 42, None]

present_doc = {"kind": "littlelightlit-present", "v": 1, "present": {
    "title": "Crafted", "canvasBg": "red;animation-name:x", "frames": [{
        "id": 'f" onmouseover="window.__xss=1', "name": "F", "x": "1;position:fixed", "y": 0, "w": 1600,
        "bg": "#fff}</style><script>window.__xss=1</script>", "items":
        [{"id": f"bad{i}", "kind": "image", "src": s, "alt": 'a" onerror="window.__xss=1',
          "x": 0, "y": 0, "w": 100, "h": 100} for i, s in enumerate(BAD_SRCS)] + [
         {"id": "good-data", "kind": "image", "src": PNG, "alt": "dot", "x": 0, "y": 0, "w": 100, "h": 100},
         {"id": "good-https", "kind": "image", "src": "https://example.com/a.png", "alt": "", "x": 0, "y": 0, "w": 100, "h": 100},
         {"id": "pop", "kind": "hotspot", "text": "+", "x": 400, "y": 400, "w": 60, "h": 60,  # clear of the items stacked at 0,0 so the click lands
          "action": {"do": "popup"}, "popup": {"title": "T", "body": "B", "src": EVIL, "alt": "x"}},
         {"id": "link", "kind": "button", "text": "Go", "x": 0, "y": 0, "w": 100, "h": 60,
          "action": {"do": "url", "value": "javascript:window.__xss=1"}},
         {"id": "junk", "kind": "script", "text": "<b>hi</b>", "color": "x;position:fixed", "x": 0, "y": 0, "w": 100, "h": 60},
        ]}], "path": ['f" onmouseover="window.__xss=1', "missing"]}}

motion_doc = {"kind": "littlelightlit-motion", "v": 1, "motion": {
    "title": "Crafted", "w": 1280, "h": 720, "bg": "#fff",
    "symbols": [{"id": "sym1", "name": "S", "w": 60, "h": 60, "duration": 2, "loop": True, "objects": [
        {"id": "sym-bad", "kind": "image", "src": EVIL, "w": 60, "h": 60,
         "keys": [{"t": 0, "x": 0, "y": 0, "scale": 1, "rotate": 0, "opacity": 1, "ease": "x;animation-name:y"}]}]}],
    "scenes": [{"id": "s1", "name": "Scene", "duration": 4, "bg": "#fff", "onEnd": "stop", "objects":
        [{"id": f"bad{i}", "kind": "image", "src": s, "w": 100, "h": 100,
          "keys": [{"t": 0, "x": 0, "y": 0, "scale": 1, "rotate": 0, "opacity": 1}]} for i, s in enumerate(BAD_SRCS)] + [
         {"id": "good-data", "kind": "image", "src": PNG, "w": 100, "h": 100,
          "keys": [{"t": 0, "x": 0, "y": 0, "scale": 1, "rotate": 0, "opacity": 1}]},
         {"id": "good-https", "kind": "image", "src": "https://example.com/a.png", "w": 100, "h": 100,
          "keys": [{"t": 0, "x": 0, "y": 0, "scale": 1, "rotate": 0, "opacity": 1}]},
         {"id": "sym", "kind": "symbol", "symbol": "sym1", "w": 60, "h": 60,
          "keys": [{"t": 0, "x": 0, "y": 0, "scale": 1, "rotate": 0, "opacity": 1}]},
         {"id": "link", "kind": "rect", "text": "Go", "w": 100, "h": 60,
          "keys": [{"t": 0, "x": 0, "y": 0, "scale": 1, "rotate": 0, "opacity": 1}],
          "actions": [{"on": "click", "do": "url", "value": "javascript:window.__xss=1"}]},
        ]}]}}

h = functools.partial(type("Q", (http.server.SimpleHTTPRequestHandler,), {"log_message": lambda *a: None}), directory=str(ROOT))
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), h)
threading.Thread(target=srv.serve_forever, daemon=True).start()
U = f"http://127.0.0.1:{srv.server_address[1]}"
tmp = pathlib.Path(tempfile.mkdtemp())
pf, mf = tmp / "crafted.present.json", tmp / "crafted.motion.json"
pf.write_text(json.dumps(present_doc)); mf.write_text(json.dumps(motion_doc))

def check(page, draft_key, label):
    page.wait_for_timeout(800)  # autosave debounce is 400 ms
    assert page.evaluate("window.__xss") is None, f"{label}: crafted JSON executed script"
    assert page.evaluate("document.querySelectorAll('[onerror],[onmouseover]').length") == 0, f"{label}: event-handler attribute injected"
    draft = page.evaluate(f"localStorage.getItem('{draft_key}')")
    assert draft, f"{label}: no autosaved draft"
    # Text-bearing fields (alt/text/title/...) are inert: they are only ever assigned as
    # DOM properties or escaped, so a crafted alt may legitimately still contain the word
    # "onerror". The payload must not persist in any executable context (src, action
    # values, ids, colours, ...), so scrub text fields before the substring check.
    def scrub(o):
        if isinstance(o, dict):
            return {k: scrub(v) for k, v in o.items()
                    if k not in ("alt", "text", "title", "body", "name", "caption", "label")}
        return [scrub(v) for v in o] if isinstance(o, list) else o
    executable = json.dumps(scrub(json.loads(draft)))
    for needle in ("onerror", "javascript:", "data:text/html", "<script"):
        assert needle not in executable, f"{label}: autosaved draft still contains {needle!r} outside text fields"
    assert PNG in draft and "https://example.com/a.png" in draft, f"{label}: legitimate images dropped"
    return json.loads(draft)

with sync_playwright() as pw:
    b = pw.chromium.launch()
    # Present: import the crafted shared file through the real Open flow.
    p = b.new_page(); p.goto(f"{U}/present.html"); p.click("[data-s='blank']")
    p.set_input_files("#openIn", str(pf))
    draft = check(p, "littlelightlit-present-draft", "present import")
    items = {i["id"]: i for i in draft["frames"][0]["items"]}
    assert all(items[f"bad{i}"]["src"] == "" for i in range(len(BAD_SRCS))), "present: bad src kept"
    assert items["pop"]["popup"]["src"] == "" and items["link"]["action"]["value"] == ""
    assert items["junk"]["kind"] == "text" and draft["path"] == []  # crafted path entries dropped
    # Present player alone (exported HTML embeds it): render + open the pop-up.
    p.evaluate("""doc => { const d = document.createElement('div'); d.id = 'probe';
      d.style.cssText = 'position:fixed;inset:0'; document.body.append(d);
      LLLPresent.render(d, doc.present, {}); }""", present_doc)
    p.wait_for_timeout(300)
    assert p.evaluate("window.__xss") is None and p.evaluate("document.querySelectorAll('#probe [onerror]').length") == 0
    assert p.evaluate("document.querySelectorAll('#probe img').length") == 2, "present player: only safe images render"
    p.click("#probe .pp-hot"); p.wait_for_timeout(200)  # pop-up image src is crafted too
    assert p.evaluate("window.__xss") is None and p.evaluate("document.querySelectorAll('#probe img').length") == 2
    p.close()
    # Motion: same, through its Open flow (editor canvas + symbol objects).
    p = b.new_page(); p.goto(f"{U}/motion.html"); p.click("[data-s='blank']")
    p.set_input_files("#openIn", str(mf))
    draft = check(p, "littlelightlit-motion-draft", "motion import")
    objs = {o["id"]: o for o in draft["scenes"][0]["objects"]}
    assert all(objs[f"bad{i}"]["src"] == "" for i in range(len(BAD_SRCS))), "motion: bad src kept"
    assert draft["symbols"][0]["objects"][0]["src"] == "" and objs["link"]["actions"][0]["value"] == ""
    p.evaluate("""doc => { const d = document.createElement('div'); d.id = 'probe';
      d.style.cssText = 'position:fixed;inset:0'; document.body.append(d);
      LLLMotion.render(d, doc.motion, {}); }""", motion_doc)
    p.wait_for_timeout(300)
    assert p.evaluate("window.__xss") is None and p.evaluate("document.querySelectorAll('#probe [onerror]').length") == 0
    assert p.evaluate("document.querySelectorAll('#probe img').length") == 2, "motion player: only safe images render"
    p.close()

    # Course, adjacent same class: Import from Motion copied o.src raw into an
    # animation object that the editor interpolated into <img src="...">.
    course_motion = {"kind": "littlelightlit-motion", "v": 1, "motion": {
        "title": "Crafted", "w": 1280, "h": 720, "bg": "#fff", "scenes": [{
            "id": "s1", "name": "Scene", "duration": 3, "bg": "#fff", "objects": [
                {"id": "bad", "kind": "image", "src": EVIL, "alt": "", "w": 200, "h": 200,
                 "keys": [{"t": 0, "x": 10, "y": 10, "scale": 1, "rotate": 0, "opacity": 1}]},
                {"id": "good-data", "kind": "image", "src": PNG, "alt": "dot", "w": 100, "h": 100,
                 "keys": [{"t": 0, "x": 10, "y": 10, "scale": 1, "rotate": 0, "opacity": 1}]},
                {"id": "good-https", "kind": "image", "src": "https://example.com/a.png", "alt": "", "w": 100, "h": 100,
                 "keys": [{"t": 0, "x": 10, "y": 10, "scale": 1, "rotate": 0, "opacity": 1}]},
                {"id": "js", "kind": "image", "src": "javascript:window.__xss=1", "alt": "", "w": 100, "h": 100,
                 "keys": [{"t": 0, "x": 10, "y": 10, "scale": 1, "rotate": 0, "opacity": 1}]},
            ]}]}}
    cmf = tmp / "crafted-course.motion.json"; cmf.write_text(json.dumps(course_motion))
    p = b.new_page(); p.goto(f"{U}/course.html"); p.click("#sBlank")
    p.get_by_role("button", name="Animation", exact=True).click(); p.wait_for_timeout(300)
    with p.expect_file_chooser() as fc:
        p.get_by_role("button", name="Import from Motion").click()
    fc.value.set_files(str(cmf)); p.wait_for_timeout(900)  # autosave debounce is 400 ms
    assert p.evaluate("window.__xss") is None, "course motion import: crafted JSON executed script"
    assert p.evaluate("document.querySelectorAll('[onerror]').length") == 0, "course motion import: handler injected"
    draft = json.loads(p.evaluate("localStorage.getItem('littlelightlit-course-draft')"))
    srcs = [o["src"] for o in draft["blocks"][0]["objects"]]
    assert srcs == ["", PNG, "https://example.com/a.png", ""], f"course motion import: srcs not cleaned: {srcs!r}"

    # Course: a crafted shared .course.json through the real Open flow (labelled
    # graphic + pins, image, animation, simulation and hotspot editors).
    key = [{"t": 0, "x": 10, "y": 10, "scale": 1, "rotate": 0, "opacity": 1}]
    course_doc = {"kind": "littlelightlit-course", "v": 1, "course": {
        "title": "Crafted", "intro": "", "accent": "#c23a22", "passMark": 60, "vars": [], "blocks": [
            {"id": "b1", "type": "labelled", "title": "", "src": EVIL, "alt": "",
             "pins": [{"x": EVIL, "y": 50, "title": "L", "body": "B"}]},
            {"id": "b2", "type": "image", "src": EVIL, "alt": "", "caption": ""},
            {"id": "b3", "type": "image", "src": PNG, "alt": "dot", "caption": ""},
            {"id": "b4", "type": "animation", "title": "", "bg": "#f6f5f2", "duration": 3, "objects": [
                {"id": "o1", "kind": "image", "src": EVIL, "w": 20, "h": 14, "size": 20, "keys": key}]},
            {"id": "b5", "type": "simulation", "title": "", "modes": ["try"], "scored": True, "points": 1,
             "steps": [{"src": EVIL, "instruction": "Click", "kind": "click",
                        "target": {"x": 40, "y": 40, "w": 20, "h": 10}}]},
            {"id": "b6", "type": "question", "qtype": "hotspot", "prompt": "Click", "src": EVIL,
             "alt": "", "target": {"x": 40, "y": 40, "w": 20, "h": 20}, "points": 1},
        ]}}
    cf = tmp / "crafted.course.json"; cf.write_text(json.dumps(course_doc))
    p.set_input_files("#openIn", str(cf)); p.wait_for_timeout(900)
    assert p.evaluate("window.__xss") is None, "course open: crafted JSON executed script"
    assert p.evaluate("document.querySelectorAll('[onerror]').length") == 0, "course open: handler injected"
    draft = json.loads(p.evaluate("localStorage.getItem('littlelightlit-course-draft')"))
    blocks = {bl["id"]: bl for bl in draft["blocks"]}
    assert blocks["b1"]["src"] == blocks["b2"]["src"] == blocks["b6"]["src"] == ""
    assert blocks["b3"]["src"] == PNG, "course open: legitimate image dropped"
    assert blocks["b4"]["objects"][0]["src"] == "" and blocks["b5"]["steps"][0]["src"] == ""

    # Course player alone (exported HTML/SCORM embeds it): every image-bearing block.
    p.evaluate("""doc => { const d = document.createElement('div'); d.id = 'probe';
      d.style.cssText = 'position:fixed;inset:0;overflow:auto;background:#fff'; document.body.append(d);
      LLLCourse.render(d, doc, { scorm: false }); }""", course_doc["course"])
    p.wait_for_timeout(400)
    assert p.evaluate("window.__xss") is None and p.evaluate("document.querySelectorAll('#probe [onerror]').length") == 0
    rendered = p.evaluate("[...document.querySelectorAll('#probe img')].map(i => i.getAttribute('src'))")
    assert all(not src or src == PNG or src.startswith("https://") for src in rendered), f"course player: unsafe img src rendered: {rendered!r}"
    assert PNG in rendered, "course player: legitimate image dropped"
    b.close()
print("present/motion/course shared-JSON XSS: OK")
