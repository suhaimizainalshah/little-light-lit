/* Little Light Lit: shared helpers for passing a 360 photo between studios.
   Everything stays on this device: the photo is kept in IndexedDB under one
   shared key until the other studio picks it up. Also holds a tiny EXIF
   reader (Make and Model only) used to spot Samsung Gear 360 originals. */
(function () {
  "use strict";
  var DB = "littlelightlit-handoff", STORE = "files", KEY = "pano360";
  function db() {
    return new Promise(function (resolve, reject) {
      var rq = indexedDB.open(DB, 1);
      rq.onupgradeneeded = function () { rq.result.createObjectStore(STORE); };
      rq.onsuccess = function () { resolve(rq.result); };
      rq.onerror = function () { reject(rq.error); };
    });
  }
  function tx(mode, run) {
    return db().then(function (d) {
      return new Promise(function (resolve, reject) {
        var t = d.transaction(STORE, mode), store = t.objectStore(STORE), out;
        var rq = run(store);
        if (rq) rq.onsuccess = function () { out = rq.result; };
        t.oncomplete = function () { d.close(); resolve(out); };
        t.onerror = function () { d.close(); reject(t.error); };
      });
    });
  }
  /* Store a stitched 360 photo (Blob) with a little metadata. Meta may carry
     nadir patch settings ({ mode, size, feather, colour }) so the receiving
     studio can hide the same bottom patch. */
  function put(blob, meta) {
    return tx("readwrite", function (s) { return s.put({ blob: blob, name: (meta && meta.name) || "360-photo.jpg", nadir: (meta && meta.nadir) || null, at: Date.now() }, KEY); });
  }
  /* Fetch the stored photo, or null when there is none. */
  function get() {
    return tx("readonly", function (s) { return s.get(KEY); }).then(function (r) { return r && r.blob ? r : null; });
  }
  function clear() {
    return tx("readwrite", function (s) { return s.delete(KEY); });
  }
  /* Minimal JPEG EXIF reader: returns { make, model } or null.
     Reads only the start of the file and only IFD0 ASCII tags. */
  function readExif(file) {
    return file.slice(0, 262144).arrayBuffer().then(function (buf) {
      var b = new Uint8Array(buf), v = new DataView(buf);
      if (b.length < 4 || b[0] !== 0xFF || b[1] !== 0xD8) return null; // not a JPEG
      var p = 2;
      while (p + 4 <= b.length) {
        if (b[p] !== 0xFF) return null;
        var marker = b[p + 1], len = v.getUint16(p + 2);
        if (marker === 0xE1 && p + 10 <= b.length && b[p + 4] === 0x45 && b[p + 5] === 0x78 && b[p + 6] === 0x69 && b[p + 7] === 0x66) {
          return parseTiff(v, p + 10);
        }
        if (marker === 0xDA) return null; // start of image data
        p += 2 + len;
      }
      return null;
    }).catch(function () { return null; });
  }
  function parseTiff(v, t0) {
    try {
      var le = v.getUint16(t0) === 0x4949; // "II" little endian, "MM" big endian
      if (!le && v.getUint16(t0) !== 0x4D4D) return null;
      if (v.getUint16(t0 + 2, le) !== 42) return null;
      var ifd = t0 + v.getUint32(t0 + 4, le);
      var n = v.getUint16(ifd, le), out = { make: "", model: "" };
      for (var i = 0; i < n; i++) {
        var e = ifd + 2 + i * 12, tag = v.getUint16(e, le), type = v.getUint16(e + 2, le), count = v.getUint32(e + 4, le);
        if (type !== 2 || (tag !== 0x010F && tag !== 0x0110)) continue; // ASCII Make / Model only
        var at = count <= 4 ? e + 8 : t0 + v.getUint32(e + 8, le), s = "";
        for (var j = 0; j < count && at + j < v.byteLength; j++) { var c = v.getUint8(at + j); if (!c) break; s += String.fromCharCode(c); }
        if (tag === 0x010F) out.make = s.trim(); else out.model = s.trim();
      }
      return out.make || out.model ? out : null;
    } catch (err) { return null; }
  }
  /* Which Gear 360 preset an EXIF pair points to, or null. */
  function gearPreset(ex) {
    if (!ex) return null;
    var m = (ex.model || "").toUpperCase(), mk = (ex.make || "").toUpperCase();
    if (m.indexOf("SM-C200") >= 0) return "gear2016";
    if (m.indexOf("SM-R210") >= 0) return "gear2017";
    if (mk.indexOf("SAMSUNG") >= 0 && m.indexOf("GEAR 360") >= 0) return "gear2016";
    return null;
  }
  window.Handoff360 = { put: put, get: get, clear: clear, readExif: readExif, gearPreset: gearPreset };
})();
