/* Little Light Lit: Photos to PDF.
   Photos are read, laid out and written into one PDF here in the browser. Nothing is uploaded.
   The PDF writer below is small and self-contained: each page holds one JPEG (PDF's DCTDecode filter), placed by a short drawing
   command, so no outside library is needed. */
const $ = id => document.getElementById(id);
const items = [];                       // { id, name, bmp (ImageBitmap or Image), w, h, rot (0, 90, 180, 270), url }
let nextId = 1;
const PAPER = { a4: [595.28, 841.89], letter: [612, 792] };

/* ---------- adding photos ---------- */
async function addFiles(files) {
  const imgs = [...files].filter(f => /^image\//.test(f.type) || /\.(jpe?g|png|webp|gif|bmp|avif)$/i.test(f.name));
  if (!imgs.length) return showErr("Those files aren’t photos. Choose JPG, PNG, WebP or GIF images.");
  showErr("");
  for (const f of imgs) {
    try {
      const bmp = await createImageBitmap(f, { imageOrientation: "from-image" });   // phone photos stand the right way up
      items.push({ id: nextId++, name: f.name, bmp, w: bmp.width, h: bmp.height, rot: 0, url: URL.createObjectURL(f) });
    } catch { showErr(`Couldn’t read “${f.name}”. HEIC photos from iPhones may need converting to JPG first.`); }
  }
  render();
}
$("file").addEventListener("change", e => { addFiles(e.target.files); e.target.value = ""; });
const drop = $("drop");
["dragenter", "dragover"].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add("over"); }));
["dragleave", "drop"].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove("over"); }));
drop.addEventListener("drop", e => addFiles(e.dataTransfer.files));

/* ---------- the pages: order, rotate, remove ---------- */
function render() {
  $("work").hidden = !items.length;
  $("count").textContent = items.length === 1 ? "1 photo" : `${items.length} photos`;
  $("drop").querySelector("strong").textContent = items.length ? "Add more photos, or drop them here" : "Choose photos, or drop them here";
  $("grid").innerHTML = items.map((it, i) => `<li class="ph" draggable="true" data-id="${it.id}">
      <div class="pic"><img src="${it.url}" alt="" style="transform:rotate(${it.rot}deg)"><span class="n">${i + 1}</span></div>
      <div class="nm" title="${esc(it.name)}">${esc(it.name)}</div>
      <div class="acts">
        <button type="button" data-a="up" aria-label="Move ${esc(it.name)} earlier"${i ? "" : " disabled"}>←</button>
        <button type="button" data-a="rot" aria-label="Rotate ${esc(it.name)} a quarter turn">↻</button>
        <button type="button" data-a="down" aria-label="Move ${esc(it.name)} later"${i < items.length - 1 ? "" : " disabled"}>→</button>
        <button type="button" data-a="del" aria-label="Remove ${esc(it.name)}">✕</button>
      </div></li>`).join("");
}
function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }
$("grid").addEventListener("click", e => {
  const b = e.target.closest("button[data-a]"); if (!b) return;
  const id = +b.closest(".ph").dataset.id, i = items.findIndex(x => x.id === id), a = b.dataset.a;
  if (a === "up" && i > 0) [items[i - 1], items[i]] = [items[i], items[i - 1]];
  if (a === "down" && i < items.length - 1) [items[i + 1], items[i]] = [items[i], items[i + 1]];
  if (a === "rot") items[i].rot = (items[i].rot + 90) % 360;
  if (a === "del") { URL.revokeObjectURL(items[i].url); items.splice(i, 1); }
  render();
  const again = document.querySelector(`.ph[data-id="${id}"] button[data-a="${a}"]`);   // keep keyboard focus on the same button
  if (again && !again.disabled) again.focus();
});
let dragId = null;
$("grid").addEventListener("dragstart", e => { const li = e.target.closest(".ph"); if (!li) return; dragId = +li.dataset.id; li.classList.add("drag"); e.dataTransfer.effectAllowed = "move"; });
$("grid").addEventListener("dragover", e => { const li = e.target.closest(".ph"); if (!li || dragId === null) return; e.preventDefault(); document.querySelectorAll(".ph.target").forEach(x => x.classList.remove("target")); li.classList.add("target"); });
$("grid").addEventListener("drop", e => {
  const li = e.target.closest(".ph"); if (!li || dragId === null) return; e.preventDefault();
  const from = items.findIndex(x => x.id === dragId), to = items.findIndex(x => x.id === +li.dataset.id);
  const [m] = items.splice(from, 1); items.splice(to, 0, m); dragId = null; render();
});
$("grid").addEventListener("dragend", () => { dragId = null; document.querySelectorAll(".ph").forEach(x => x.classList.remove("drag", "target")); });

$("size").addEventListener("change", () => { const fit = $("size").value === "fit"; ["orient", "margin", "fill"].forEach(id => $(id).disabled = fit); $("sizeNote").hidden = !fit; });
$("size").dispatchEvent(new Event("change"));

/* ---------- laying out one page ---------- */
// Returns the page size in points, and a JPEG of the page's photo already placed (rotated, fitted or filled, with margins).
async function page(it, opt) {
  const turned = it.rot % 180 !== 0, W = turned ? it.h : it.w, H = turned ? it.w : it.h;
  let pw, ph, m = 0;
  if (opt.size === "fit") { const k = Math.min(1, 842 / Math.max(W, H) / .75); pw = W * .75 * k; ph = H * .75 * k; }
  else {
    const [a, b] = PAPER[opt.size], land = opt.orient === "landscape" || (opt.orient === "auto" && W > H);
    pw = land ? b : a; ph = land ? a : b; m = opt.margin;
  }
  // the page's long side gets the chosen number of pixels (the "file size" setting); a page shaped to its photo is never enlarged beyond the photo
  let scale = opt.quality / Math.max(pw, ph);
  if (opt.size === "fit") scale = Math.min(scale, Math.max(W, H) / Math.max(pw, ph));
  const c = document.createElement("canvas"); c.width = Math.round(pw * scale); c.height = Math.round(ph * scale);
  const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
  const bw = pw - 2 * m, bh = ph - 2 * m;
  const k = opt.size === "fit" ? pw / W : (opt.fill === "cover" ? Math.max(bw / W, bh / H) : Math.min(bw / W, bh / H));
  const dw = W * k, dh = H * k;
  x.save();
  x.beginPath(); x.rect(m * scale, m * scale, bw * scale, bh * scale); x.clip();            // "fill the page" trims at the margins
  x.translate((m + bw / 2) * scale, (m + bh / 2) * scale); x.rotate(it.rot * Math.PI / 180);
  const iw = (turned ? dh : dw) * scale, ih = (turned ? dw : dh) * scale;
  x.drawImage(it.bmp, -iw / 2, -ih / 2, iw, ih);
  x.restore();
  const blob = await new Promise(r => c.toBlob(r, "image/jpeg", .9));
  return { pw, ph, jpg: new Uint8Array(await blob.arrayBuffer()), iw: c.width, ih: c.height };
}

/* ---------- the PDF writer ---------- */
function pdf(pages, title) {
  const enc = new TextEncoder(), parts = [], off = []; let len = 0;
  const push = v => { const u = typeof v === "string" ? enc.encode(v) : v; parts.push(u); len += u.length; };
  const objs = [[1, "<< /Type /Catalog /Pages 2 0 R >>"], [3, `<< /Title (${title.replace(/[()\\]/g, "")}) /Producer (Little Light Lit) >>`]], kids = [];
  pages.forEach((p, i) => {
    const o = 4 + i * 3, cs = enc.encode(`q ${p.pw.toFixed(2)} 0 0 ${p.ph.toFixed(2)} 0 0 cm /Im0 Do Q`);
    kids.push(`${o} 0 R`);
    objs.push([o, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${p.pw.toFixed(2)} ${p.ph.toFixed(2)}] /Resources << /XObject << /Im0 ${o + 1} 0 R >> >> /Contents ${o + 2} 0 R >>`]);
    objs.push([o + 1, `<< /Type /XObject /Subtype /Image /Width ${p.iw} /Height ${p.ih} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpg.length} >>`, p.jpg]);
    objs.push([o + 2, `<< /Length ${cs.length} >>`, cs]);
  });
  objs.push([2, `<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${pages.length} >>`]);
  objs.sort((a, b) => a[0] - b[0]);
  push("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  for (const [n, head, stream] of objs) { off[n] = len; push(`${n} 0 obj\n${head}\n`); if (stream) { push("stream\n"); push(stream); push("\nendstream\n"); } push("endobj\n"); }
  const xref = len, size = objs.length + 1;
  push(`xref\n0 ${size}\n0000000000 65535 f \n`);
  for (let i = 1; i < size; i++) push(String(off[i]).padStart(10, "0") + " 00000 n \n");
  push(`trailer\n<< /Size ${size} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: "application/pdf" });
}

/* ---------- making it ---------- */
$("make").addEventListener("click", async () => {
  if (!items.length) return;
  const opt = { size: $("size").value, orient: $("orient").value, margin: +$("margin").value, fill: $("fill").value, quality: +$("quality").value };
  const name = ($("name").value.trim() || "photos").replace(/[\\/:*?"<>|]+/g, "-").replace(/\.pdf$/i, "");
  $("make").disabled = true; $("bar").hidden = false; showErr("");
  try {
    const pages = [];
    for (let i = 0; i < items.length; i++) {
      $("status").textContent = `Laying out page ${i + 1} of ${items.length}…`; $("fillBar").style.width = (i / items.length * 100) + "%";
      pages.push(await page(items[i], opt));
    }
    const blob = pdf(pages, name);
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name + ".pdf"; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    $("fillBar").style.width = "100%";
    $("status").textContent = `Done: ${pages.length} page${pages.length > 1 ? "s" : ""}, ${(blob.size / 1048576).toFixed(1)} MB, saved to your downloads.`;
  } catch (e) { showErr("Couldn’t make the PDF: " + (e.message || e)); }
  $("make").disabled = false;
});
function showErr(t) { $("err").hidden = !t; $("err").textContent = t; }
window.__photosPdf = { items, pdf, page };
