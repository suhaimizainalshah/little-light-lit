/* Little Light Lit: works without internet once a tool has been opened. See sw.js. */
(() => {
  if (!("serviceWorker" in navigator) || !/^https?:$/.test(location.protocol)) return;
  const sw = new URL("../sw.js", document.currentScript.src);
  const ask = (type, on) => navigator.serviceWorker.ready.then(r => { const ch = new MessageChannel(); ch.port1.onmessage = e => on(e.data); r.active.postMessage({ type }, [ch.port2]); });
  addEventListener("load", async () => {
    try { await navigator.serviceWorker.register(sw); } catch { return; }
    const reg = await navigator.serviceWorker.ready; reg.active.postMessage({ type: "keep", urls: performance.getEntriesByType("resource").map(r => r.name).filter(u => u.startsWith(new URL("./", sw).href)) });
    const box = document.getElementById("offlineBox"); if (!box) return;
    const btn = box.querySelector("button"), say = box.querySelector("span"), ready = () => { btn.hidden = true; say.textContent = "Every tool is saved on this device and works without internet."; };
    box.hidden = false; ask("status", s => { if (!s.left) ready(); });
    btn.onclick = () => { btn.disabled = true; ask("all", m => { if (!m.finished) say.textContent = `Saving ${m.done} of ${m.total} files…`; else if (!m.failed) { navigator.storage?.persist?.(); ready(); } else { btn.disabled = false; say.textContent = `${m.failed} files couldn’t be saved. Check your connection and try again.`; } }); };
  });
})();
