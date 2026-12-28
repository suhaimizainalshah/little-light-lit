/* Little Light Lit: keeps the tools working without internet.
   With internet, you always get the newest version and a copy is kept. Without it, or if it is very slow, the kept copy is used.
   Only the site's own files and libraries are kept here, never your documents. tests/test_offline.py checks that both lists are complete. */
const CACHE = "lll-offline-1", SLOW = 5000;
const PAGES = [
  "./", "360.html", "3d.html", "animate.html", "assets/animate-art.js", "assets/animate-strokes.js", "assets/compact.js", "assets/course-player.js",
  "assets/darkroom.js", "assets/fonts.css", "assets/gifmaker.js", "assets/gifpanel.js", "assets/handoff360.js", "assets/labels.js",
  "assets/lesson-player.js", "assets/littlelightlit-ux.js", "assets/littlelightlit.css", "assets/logo.png", "assets/motion-player.js", "assets/nav.js",
  "assets/offline.js", "assets/photos-pdf.js", "assets/present-player.js", "assets/recut.js", "assets/schibsted-grotesk-latin-400-normal.woff2",
  "assets/schibsted-grotesk-latin-500-normal.woff2", "assets/schibsted-grotesk-latin-600-normal.woff2",
  "assets/schibsted-grotesk-latin-700-normal.woff2", "assets/schibsted-grotesk-latin-800-normal.woff2",
  "assets/schibsted-grotesk-latin-ext-400-normal.woff2", "assets/schibsted-grotesk-latin-ext-500-normal.woff2",
  "assets/schibsted-grotesk-latin-ext-600-normal.woff2", "assets/schibsted-grotesk-latin-ext-700-normal.woff2",
  "assets/schibsted-grotesk-latin-ext-800-normal.woff2", "assets/screen-gif.js", "assets/sounds.js", "audio.html", "course.html", "darkroom.html",
  "design.html", "gif.html", "index.html", "lesson.html", "manifest.webmanifest", "motion.html", "pdf.html", "photobooth.html", "present.html",
  "video.html"
];
/* larger libraries: kept when a tool first uses them, or all at once with "Keep everything for offline" */
const LARGE = [
  "assets/anton-latin-400-normal.woff2", "assets/anton-latin-ext-400-normal.woff2", "assets/bebas-neue-latin-400-normal.woff2",
  "assets/bebas-neue-latin-ext-400-normal.woff2", "assets/caveat-latin-400-normal.woff2", "assets/caveat-latin-600-normal.woff2",
  "assets/caveat-latin-700-normal.woff2", "assets/caveat-latin-ext-400-normal.woff2", "assets/caveat-latin-ext-600-normal.woff2",
  "assets/caveat-latin-ext-700-normal.woff2", "assets/dancing-script-latin-400-normal.woff2", "assets/dancing-script-latin-600-normal.woff2",
  "assets/dancing-script-latin-700-normal.woff2", "assets/dancing-script-latin-ext-400-normal.woff2",
  "assets/dancing-script-latin-ext-600-normal.woff2", "assets/dancing-script-latin-ext-700-normal.woff2", "assets/great-vibes-latin-400-normal.woff2",
  "assets/great-vibes-latin-ext-400-normal.woff2", "assets/inter-latin-400-italic.woff2", "assets/inter-latin-400-normal.woff2",
  "assets/inter-latin-700-italic.woff2", "assets/inter-latin-700-normal.woff2", "assets/inter-latin-800-normal.woff2",
  "assets/inter-latin-ext-400-italic.woff2", "assets/inter-latin-ext-400-normal.woff2", "assets/inter-latin-ext-700-italic.woff2",
  "assets/inter-latin-ext-700-normal.woff2", "assets/inter-latin-ext-800-normal.woff2", "assets/lato-latin-400-italic.woff2",
  "assets/lato-latin-400-normal.woff2", "assets/lato-latin-700-italic.woff2", "assets/lato-latin-700-normal.woff2",
  "assets/lato-latin-ext-400-italic.woff2", "assets/lato-latin-ext-400-normal.woff2", "assets/lato-latin-ext-700-italic.woff2",
  "assets/lato-latin-ext-700-normal.woff2", "assets/lobster-latin-400-normal.woff2", "assets/lobster-latin-ext-400-normal.woff2",
  "assets/lora-latin-400-italic.woff2", "assets/lora-latin-400-normal.woff2", "assets/lora-latin-700-italic.woff2",
  "assets/lora-latin-700-normal.woff2", "assets/lora-latin-ext-400-italic.woff2", "assets/lora-latin-ext-400-normal.woff2",
  "assets/lora-latin-ext-700-italic.woff2", "assets/lora-latin-ext-700-normal.woff2", "assets/luts/ektar100.png", "assets/luts/kodachrome64.png",
  "assets/luts/portra400.png", "assets/luts/pro400h.png", "assets/luts/trix400.png", "assets/luts/velvia100.png",
  "assets/merriweather-latin-400-italic.woff2", "assets/merriweather-latin-400-normal.woff2", "assets/merriweather-latin-700-italic.woff2",
  "assets/merriweather-latin-700-normal.woff2", "assets/merriweather-latin-ext-400-italic.woff2", "assets/merriweather-latin-ext-400-normal.woff2",
  "assets/merriweather-latin-ext-700-italic.woff2", "assets/merriweather-latin-ext-700-normal.woff2", "assets/montserrat-latin-400-italic.woff2",
  "assets/montserrat-latin-400-normal.woff2", "assets/montserrat-latin-700-italic.woff2", "assets/montserrat-latin-700-normal.woff2",
  "assets/montserrat-latin-ext-400-italic.woff2", "assets/montserrat-latin-ext-400-normal.woff2", "assets/montserrat-latin-ext-700-italic.woff2",
  "assets/montserrat-latin-ext-700-normal.woff2", "assets/open-sans-latin-400-italic.woff2", "assets/open-sans-latin-400-normal.woff2",
  "assets/open-sans-latin-700-italic.woff2", "assets/open-sans-latin-700-normal.woff2", "assets/open-sans-latin-ext-400-italic.woff2",
  "assets/open-sans-latin-ext-400-normal.woff2", "assets/open-sans-latin-ext-700-italic.woff2", "assets/open-sans-latin-ext-700-normal.woff2",
  "assets/oswald-latin-400-normal.woff2", "assets/oswald-latin-700-normal.woff2", "assets/oswald-latin-ext-400-normal.woff2",
  "assets/oswald-latin-ext-700-normal.woff2", "assets/pacifico-latin-400-normal.woff2", "assets/pacifico-latin-ext-400-normal.woff2",
  "assets/patrick-hand-latin-400-normal.woff2", "assets/patrick-hand-latin-ext-400-normal.woff2", "assets/permanent-marker-latin-400-normal.woff2",
  "assets/playfair-display-latin-400-italic.woff2", "assets/playfair-display-latin-400-normal.woff2", "assets/playfair-display-latin-700-italic.woff2",
  "assets/playfair-display-latin-700-normal.woff2", "assets/playfair-display-latin-ext-400-italic.woff2",
  "assets/playfair-display-latin-ext-400-normal.woff2", "assets/playfair-display-latin-ext-700-italic.woff2",
  "assets/playfair-display-latin-ext-700-normal.woff2", "assets/poppins-latin-400-italic.woff2", "assets/poppins-latin-400-normal.woff2",
  "assets/poppins-latin-700-italic.woff2", "assets/poppins-latin-700-normal.woff2", "assets/poppins-latin-ext-400-italic.woff2",
  "assets/poppins-latin-ext-400-normal.woff2", "assets/poppins-latin-ext-700-italic.woff2", "assets/poppins-latin-ext-700-normal.woff2",
  "assets/roboto-latin-400-italic.woff2", "assets/roboto-latin-400-normal.woff2", "assets/roboto-latin-700-italic.woff2",
  "assets/roboto-latin-700-normal.woff2", "assets/roboto-latin-ext-400-italic.woff2", "assets/roboto-latin-ext-400-normal.woff2",
  "assets/roboto-latin-ext-700-italic.woff2", "assets/roboto-latin-ext-700-normal.woff2", "vendor/faceapi/face-api.js",
  "vendor/faceapi/face_landmark_68_model-weights_manifest.json", "vendor/faceapi/face_landmark_68_model.bin",
  "vendor/faceapi/tiny_face_detector_model-weights_manifest.json", "vendor/faceapi/tiny_face_detector_model.bin", "vendor/gifenc/gifenc.esm.js",
  "vendor/jszip/jszip.min.js", "vendor/lamejs/lame.min.js", "vendor/qrcode/qrcode.js", "vendor/strokefonts/casual.js", "vendor/strokefonts/print.js",
  "vendor/strokefonts/script.js", "vendor/three/addons/controls/OrbitControls.js", "vendor/three/addons/controls/TransformControls.js",
  "vendor/three/addons/environments/RoomEnvironment.js", "vendor/three/addons/exporters/GLTFExporter.js",
  "vendor/three/addons/exporters/OBJExporter.js", "vendor/three/addons/exporters/STLExporter.js", "vendor/three/addons/exporters/USDZExporter.js",
  "vendor/three/addons/geometries/TextGeometry.js", "vendor/three/addons/libs/fflate.module.js", "vendor/three/addons/loaders/FontLoader.js",
  "vendor/three/addons/loaders/GLTFLoader.js", "vendor/three/addons/loaders/OBJLoader.js", "vendor/three/addons/loaders/PLYLoader.js",
  "vendor/three/addons/loaders/STLLoader.js", "vendor/three/addons/utils/BufferGeometryUtils.js", "vendor/three/addons/utils/TextureUtils.js",
  "vendor/three/build/three.module.js", "vendor/three/fonts/helvetiker_bold.typeface.json", "vendor/xapi/xapiwrapper.min.js"
];
/* The background remover comes from jsDelivr the first time it is used. Its address holds a version number, so a saved copy never goes stale. */
const LIB = /^https:\/\/cdn\.jsdelivr\.net\/npm\//;
const here = new URL("./", self.location).href, keep = async (req, res) => { if (res.ok && res.status === 200 || res.type === "opaque") await (await caches.open(CACHE)).put(req, res); };
self.addEventListener("install", e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => Promise.allSettled(PAGES.map(f => c.add(new Request(f, { cache: "no-cache" })))))); });
self.addEventListener("activate", e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith("lll-offline-") && k !== CACHE) await caches.delete(k); await self.clients.claim(); })()));
self.addEventListener("fetch", e => {
  const r = e.request; if (r.method !== "GET" || r.headers.has("range")) return;
  if (LIB.test(r.url)) return e.respondWith((async () => { const hit = await caches.match(r); if (hit) return hit; const res = await fetch(r); e.waitUntil(keep(r, res.clone()).catch(() => {})); return res; })());
  if (!r.url.startsWith(here)) return;
  e.respondWith((async () => {
    const old = () => caches.open(CACHE).then(c => c.match(r, { ignoreSearch: true }));
    const net = fetch(r).then(res => { if (res.ok && !new URL(r.url).search) e.waitUntil(keep(r, res.clone()).catch(() => {})); return res; });
    net.catch(() => {});
    try {
      const first = await Promise.race([net, new Promise(ok => setTimeout(ok, SLOW))]); if (first) return first;
      return await old() || await net;
    } catch (err) { const hit = await old(); if (hit) return hit; throw err; }
  })());
});
/* "keep": save the files a page loaded before this was running. "all": save everything, reporting progress. "status": is everything saved? */
self.addEventListener("message", e => e.waitUntil((async () => {
  const c = await caches.open(CACHE), port = e.ports[0], need = async l => { const out = []; for (const f of l) if (!await c.match(f)) out.push(f); return out; };
  if (e.data?.type === "keep") for (const u of e.data.urls) if (u.startsWith(here) && !await c.match(u)) await c.add(u).catch(() => {});
  if (e.data?.type === "status") port.postMessage({ left: (await need([...PAGES, ...LARGE])).length });
  if (e.data?.type === "all") { const list = await need([...PAGES, ...LARGE]); let done = 0, failed = 0;
    for (const f of list) { await c.add(f).catch(() => failed++); port.postMessage({ done: ++done, total: list.length }); }
    port.postMessage({ finished: true, failed }); }
})()));
