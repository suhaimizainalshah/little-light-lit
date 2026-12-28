/* Little Light Lit: AI background removal for Photo and Design. Runs on this device; the photo is never sent anywhere.
   U2-Netp (Apache 2.0) finds the subject and ONNX Runtime Web (MIT) runs it. Both are in vendor/ and load on first use.
   The model sees the photo at 320 x 320, so thin gaps such as bicycle spokes can stay filled in. */
const at = p => new URL(p, import.meta.url).href, N = 320;
let ready = null;

async function load(progress) {
  const total = 14848852 + 4574861; let got = 0; // file sizes: the server may compress them, so its own totals can't be used
  const get = async p => {
    const r = await fetch(at(p)); if (!r.ok) throw new Error(`${p}: ${r.status}`);
    const rd = r.body.getReader(), parts = [];
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; progress?.(Math.min(100, Math.round(got / total * 100))); }
    return new Uint8Array(await new Blob(parts).arrayBuffer());
  };
  const [ort, wasm, model] = await Promise.all([import(at("../vendor/onnxruntime/ort.wasm.min.mjs")), get("../vendor/onnxruntime/ort-wasm-simd-threaded.wasm"), get("../vendor/u2netp/u2netp.onnx")]);
  ort.env.wasm.numThreads = 1; ort.env.wasm.wasmBinary = wasm.buffer; ort.env.wasm.wasmPaths = { mjs: at("../vendor/onnxruntime/ort-wasm-simd-threaded.mjs") };
  return { ort, session: await ort.InferenceSession.create(model, { executionProviders: ["wasm"] }) };
}

const canvas = (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h });

/* Takes a canvas and returns a new one of the same size with the background see-through. progress(percent) is called while loading. */
export async function cutout(src, progress) {
  ready ||= load(progress).catch(e => { ready = null; throw e; }); // a failed download can be tried again
  const { ort, session } = await ready;
  progress?.(100); await new Promise(r => setTimeout(r, 30)); // lets the message show before the work starts
  const small = canvas(N, N), x = small.getContext("2d", { willReadFrequently: true });
  x.fillStyle = "#fff"; x.fillRect(0, 0, N, N); x.imageSmoothingQuality = "high"; x.drawImage(src, 0, 0, N, N);
  const im = x.getImageData(0, 0, N, N), d = im.data, n = N * N, t = new Float32Array(3 * n), mean = [.485, .456, .406], std = [.229, .224, .225];
  let top = 1; for (let i = 0; i < d.length; i++) if (i % 4 !== 3 && d[i] > top) top = d[i];
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) t[c * n + i] = (d[i * 4 + c] / top - mean[c]) / std[c];
  const out = await session.run({ [session.inputNames[0]]: new ort.Tensor("float32", t, [1, 3, N, N]) }), m = out[session.outputNames[0]].data;
  let lo = Infinity, hi = -Infinity; for (const v of m) { if (v < lo) lo = v; if (v > hi) hi = v; }
  for (let i = 0; i < n; i++) d[i * 4 + 3] = Math.max(0, Math.min(1, ((m[i] - lo) / (hi - lo || 1) - .1) / .8)) * 255; // trims faint haze around the subject
  x.putImageData(im, 0, 0);
  const res = canvas(src.width, src.height), y = res.getContext("2d"); y.drawImage(src, 0, 0);
  y.globalCompositeOperation = "destination-in"; y.imageSmoothingQuality = "high"; y.drawImage(small, 0, 0, res.width, res.height);
  return res;
}
