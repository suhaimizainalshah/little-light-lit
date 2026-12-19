/* Little Light Lit: Darkroom.
   Develops photos with film looks in the browser. Nothing is uploaded and
   developing makes no network calls: photos stay on this device.
   Colour looks use 33 point LUTs resampled from the RawTherapee Film
   Simulation Collection HaldCLUTs by Pat David, Pavlov Dmitry and Michael
   Ezra (CC BY-SA 4.0, see assets/luts/LICENSE.txt). CineStill 800T is a
   procedural look made for this studio. Grain, halation glow and vignette
   are procedural for every film. */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  const STOCKS = [
    { id: "neutral", label: "#EDEEF0", name: "Neutral", desc: "No film look. Grain, glow and vignette still work if you add them.", lut: null, grain: 0, halation: 0, vignette: 0, tint: [1, 0.9, 0.75], mono: false },
    { id: "trix400", label: "#D9D9D9", name: "Tri-X 400", desc: "Black and white with punchy contrast and honest grain.", lut: "assets/luts/trix400.png", grain: 55, halation: 10, vignette: 25, tint: [1, 1, 1], mono: true },
    { id: "portra400", label: "#F3E3C2", name: "Portra 400", desc: "Warm, gentle colour with kind skin tones and soft highlights.", lut: "assets/luts/portra400.png", grain: 18, halation: 12, vignette: 12, tint: [1, 0.86, 0.68], mono: false },
    { id: "ektar100", label: "#F6CFC4", name: "Ektar 100", desc: "Vivid, clean colour with fine grain. Landscapes love it.", lut: "assets/luts/ektar100.png", grain: 8, halation: 8, vignette: 10, tint: [1, 0.88, 0.72], mono: false },
    { id: "velvia100", label: "#CDE7C0", name: "Velvia 100", desc: "Bold slide film colour: deep blues, lush greens, strong contrast.", lut: "assets/luts/velvia100.png", grain: 10, halation: 10, vignette: 18, tint: [1, 0.9, 0.75], mono: false },
    { id: "kodachrome64", label: "#F7E08A", name: "Kodachrome 64", desc: "The classic slide look: rich reds and a warm, nostalgic glow.", lut: "assets/luts/kodachrome64.png", grain: 22, halation: 14, vignette: 20, tint: [1, 0.84, 0.64], mono: false },
    { id: "cinestill800t", label: "#BFE3DE", name: "CineStill 800T", desc: "Tungsten night film: cool shadows, warm lights and red halation. Procedural look.", lut: "cinestill", grain: 38, halation: 65, vignette: 22, tint: [1, 0.28, 0.14], mono: false },
    { id: "pro400h", label: "#F6D9E2", name: "Pro 400H", desc: "Soft pastel colour with lifted shadows. Gentle and airy.", lut: "assets/luts/pro400h.png", grain: 16, halation: 12, vignette: 12, tint: [1, 0.88, 0.72], mono: false }
  ];

  const items = []; // { id, name, bmp, w, h, url, srcLabel, gpano, seed }
  let nextId = 1, currentId = null;
  const params = { stock: "portra400", strength: 100, grain: 18, halation: 12, vignette: 12, compare: 0,
    leakType: "none", leakBlend: "screen", leakAmt: 60, leakX: 88, leakY: 12,
    heavyVig: 0, cross: 0, toy: 0, deBlend: "screen", deOpacity: 50,
    sprocket: false, edgeText: "", frameNumbers: true, dateStamp: false, dateText: "" };
  let second = null; // { name, bmp, w, h } for double exposure
  const LOMO_OFF = { leakType: "none", leakAmt: 0, heavyVig: 0, cross: 0, toy: 0, deOpacity: 0 };
  const stockById = id => STOCKS.find(s => s.id === id);
  const current = () => items.find(i => i.id === currentId) || null;
  const forceCpu = new URLSearchParams(location.search).get("cpu") === "1";

  /* ---------------- LUT data ---------------- */
  const LUT_SIZE = 33;
  const lutCache = new Map(); // id -> Promise<{img: HTMLImageElement|HTMLCanvasElement, data: Uint8ClampedArray}>
  function loadLut(stock) {
    if (!stock.lut) return Promise.resolve(null);
    if (lutCache.has(stock.id)) return lutCache.get(stock.id);
    const p = new Promise((resolve, reject) => {
      if (stock.lut === "cinestill") {
        const c = document.createElement("canvas"); c.width = LUT_SIZE * LUT_SIZE; c.height = LUT_SIZE;
        const x = c.getContext("2d"), img = x.createImageData(c.width, c.height);
        for (let b = 0; b < LUT_SIZE; b++) for (let g = 0; g < LUT_SIZE; g++) for (let r = 0; r < LUT_SIZE; r++) {
          const out = cinestillLook(r / (LUT_SIZE - 1), g / (LUT_SIZE - 1), b / (LUT_SIZE - 1));
          const o = (g * c.width + b * LUT_SIZE + r) * 4;
          img.data[o] = out[0] * 255; img.data[o + 1] = out[1] * 255; img.data[o + 2] = out[2] * 255; img.data[o + 3] = 255;
        }
        x.putImageData(img, 0, 0);
        resolve({ img: c, data: img.data });
        return;
      }
      const im = new Image();
      im.onload = () => {
        const c = document.createElement("canvas"); c.width = im.naturalWidth; c.height = im.naturalHeight;
        const x = c.getContext("2d"); x.drawImage(im, 0, 0);
        resolve({ img: im, data: x.getImageData(0, 0, c.width, c.height).data });
      };
      im.onerror = () => reject(new Error("Could not load the film table for " + stock.name));
      im.src = stock.lut;
    });
    lutCache.set(stock.id, p);
    return p;
  }
  /* CineStill 800T, procedurally: a tungsten balanced film shot in mixed
     light. Cool teal shadows, warm highlights, lifted blacks, a little
     extra saturation in reds. An interpretation, not a measurement. */
  function cinestillLook(r, g, b) {
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const sh = Math.pow(1 - y, 2), hi = y * y;
    r = r * (1 - 0.10 * sh + 0.07 * hi);
    g = g * (1 + 0.02 * sh + 0.01 * hi);
    b = b * (1 + 0.13 * sh - 0.08 * hi);
    const y2 = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const sat = 1.10;
    r = y2 + (r - y2) * sat; g = y2 + (g - y2) * sat; b = y2 + (b - y2) * sat;
    r += 0.05 * Math.max(0, r - Math.max(g, b)) * (0.4 + 0.6 * y); // reds glow a little
    const curve = v => { const s = v * v * (3 - 2 * v); return v * 0.82 + s * 0.18; }; // gentle S curve
    r = curve(clamp(r, 0, 1)); g = curve(clamp(g, 0, 1)); b = curve(clamp(b, 0, 1));
    return [clamp(r * 0.985 + 0.012, 0, 1), clamp(g * 0.985 + 0.014, 0, 1), clamp(b * 0.985 + 0.022, 0, 1)]; // lifted, slightly blue blacks
  }
  function lutSampleCpu(data, r, g, b) {
    const s = LUT_SIZE - 1, W = LUT_SIZE * LUT_SIZE;
    const pr = clamp(r, 0, 1) * s, pg = clamp(g, 0, 1) * s, pb = clamp(b, 0, 1) * s;
    const r0 = Math.floor(pr), g0 = Math.floor(pg), b0 = Math.floor(pb);
    const r1 = Math.min(r0 + 1, s), g1 = Math.min(g0 + 1, s), b1 = Math.min(b0 + 1, s);
    const fr = pr - r0, fg = pg - g0, fb = pb - b0, out = [0, 0, 0];
    const at = (rr, gg, bb) => (gg * W + bb * LUT_SIZE + rr) * 4;
    for (let c = 0; c < 3; c++) {
      const v000 = data[at(r0, g0, b0) + c], v100 = data[at(r1, g0, b0) + c], v010 = data[at(r0, g1, b0) + c], v110 = data[at(r1, g1, b0) + c];
      const v001 = data[at(r0, g0, b1) + c], v101 = data[at(r1, g0, b1) + c], v011 = data[at(r0, g1, b1) + c], v111 = data[at(r1, g1, b1) + c];
      const x00 = v000 + (v100 - v000) * fr, x10 = v010 + (v110 - v010) * fr, x01 = v001 + (v101 - v001) * fr, x11 = v011 + (v111 - v011) * fr;
      const y0 = x00 + (x10 - x00) * fg, y1 = x01 + (x11 - x01) * fg;
      out[c] = (y0 + (y1 - y0) * fb) / 255;
    }
    return out;
  }

  /* ---------------- WebGL engine ---------------- */
  const glCanvas = document.createElement("canvas");
  let gl = null, glOk = false;
  const VERT = "attribute vec2 p; varying vec2 uv; void main(){ uv = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }";
  const FRAG_LUT = `precision highp float; varying vec2 uv; uniform sampler2D uSrc; uniform sampler2D uLut; uniform float uStrength; uniform float uHasLut;
    uniform sampler2D uSecond; uniform float uDeMode; uniform float uDeOpacity;
    vec3 fetchLut(vec3 i){ return texture2D(uLut, vec2((i.z * 33.0 + i.x + 0.5) / 1089.0, (i.y + 0.5) / 33.0)).rgb; }
    vec3 applyLut(vec3 c){
      vec3 p = clamp(c, 0.0, 1.0) * 32.0; vec3 i = floor(p); vec3 f = p - i; i = min(i, vec3(31.0));
      vec3 c000 = fetchLut(i), c100 = fetchLut(i + vec3(1,0,0)), c010 = fetchLut(i + vec3(0,1,0)), c110 = fetchLut(i + vec3(1,1,0));
      vec3 c001 = fetchLut(i + vec3(0,0,1)), c101 = fetchLut(i + vec3(1,0,1)), c011 = fetchLut(i + vec3(0,1,1)), c111 = fetchLut(i + vec3(1,1,1));
      vec3 x00 = mix(c000, c100, f.x), x10 = mix(c010, c110, f.x), x01 = mix(c001, c101, f.x), x11 = mix(c011, c111, f.x);
      return mix(mix(x00, x10, f.y), mix(x01, x11, f.y), f.z);
    }
    vec3 blendDe(vec3 a, vec3 b, float mode){
      if (mode < 1.5) return 1.0 - (1.0 - a) * (1.0 - b);
      if (mode < 2.5) return max(a, b);
      return mix(2.0 * a * b, 1.0 - 2.0 * (1.0 - a) * (1.0 - b), step(0.5, a));
    }
    void main(){ vec3 c = texture2D(uSrc, uv).rgb; vec3 o = uHasLut > 0.5 ? applyLut(c) : c; vec3 base = mix(c, o, uStrength);
      if (uDeMode > 0.5 && uDeOpacity > 0.001) { vec3 s2 = texture2D(uSecond, uv).rgb; base = mix(base, blendDe(base, s2, uDeMode), uDeOpacity); }
      gl_FragColor = vec4(base, 1.0); }`;
  const FRAG_HI = `precision highp float; varying vec2 uv; uniform sampler2D uSrc; uniform vec3 uTint;
    void main(){ vec3 c = texture2D(uSrc, uv).rgb; float y = dot(c, vec3(0.2126, 0.7152, 0.0722));
      float h = smoothstep(0.48, 0.96, y); gl_FragColor = vec4(c * h * uTint * (0.55 + 0.45 * y), 1.0); }`;
  const FRAG_BLUR = `precision highp float; varying vec2 uv; uniform sampler2D uSrc; uniform vec2 uDir; uniform vec2 uTexel;
    void main(){ vec3 s = texture2D(uSrc, uv).rgb * 0.227027;
      vec2 o1 = uDir * uTexel * 1.3846154, o2 = uDir * uTexel * 3.2307692;
      s += (texture2D(uSrc, uv + o1).rgb + texture2D(uSrc, uv - o1).rgb) * 0.3162162;
      s += (texture2D(uSrc, uv + o2).rgb + texture2D(uSrc, uv - o2).rgb) * 0.0702703;
      gl_FragColor = vec4(s, 1.0); }`;
  const FRAG_FINAL = `precision highp float; varying vec2 uv; uniform sampler2D uBase; uniform sampler2D uGlow; uniform sampler2D uSrc; uniform sampler2D uBlurBase;
    uniform float uHal; uniform float uGrain; uniform float uVig; uniform float uCompare; uniform float uSeed; uniform float uCell; uniform float uMono;
    uniform float uCross; uniform float uHeavyVig; uniform float uToy; uniform float uLeakType; uniform float uLeakAmt; uniform float uLeakBlend; uniform vec2 uLeakPos;
    uniform vec2 uOffset; uniform vec2 uGlobal;
    float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
    void main(){
      vec2 gpx = gl_FragCoord.xy + uOffset; vec2 guv = gpx / uGlobal;
      if (guv.x < uCompare) { vec3 o = texture2D(uSrc, uv).rgb;
        float edge = step(abs(guv.x - uCompare), 1.5 / uGlobal.x); gl_FragColor = vec4(mix(o, vec3(1.0), edge * 0.85), 1.0); return; }
      vec2 cc0 = guv - 0.5; cc0.x *= uGlobal.x / uGlobal.y; float d0 = length(cc0);
      vec3 base = texture2D(uBase, uv).rgb;
      if (uToy > 0.001) { vec2 dir = d0 > 0.001 ? cc0 / d0 : vec2(0.0); vec2 off = dir * uToy * 0.006 * smoothstep(0.2, 0.9, d0 * 1.35);
        base = vec3(texture2D(uBase, uv + off).r, base.g, texture2D(uBase, uv - off).b); }
      vec3 glow = texture2D(uGlow, uv).rgb;
      vec3 c = 1.0 - (1.0 - base) * (1.0 - clamp(glow * uHal * 1.7, 0.0, 1.0));
      if (uToy > 0.001) { vec3 soft = texture2D(uBlurBase, uv).rgb; c = mix(c, soft, uToy * 0.9 * smoothstep(0.22, 0.95, d0 * 1.35)); }
      if (uCross > 0.001) {
        float yc = dot(c, vec3(0.2126, 0.7152, 0.0722)); float sh = (1.0 - yc) * (1.0 - yc); float hi = yc * yc;
        c += uCross * (sh * vec3(-0.07, 0.11, -0.03) + hi * vec3(0.09, -0.01, -0.10)) * 1.3;
        float y2 = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = y2 + (c - y2) * (1.0 + 0.3 * uCross);
        c = mix(c, c * c * (3.0 - 2.0 * c), 0.35 * uCross);
      }
      if (uLeakType > 0.5 && uLeakAmt > 0.001) {
        vec2 lp = vec2(guv.x, 1.0 - guv.y); vec2 dv = lp - uLeakPos; dv.x *= uGlobal.x / uGlobal.y;
        float dist = length(dv); vec3 leak = vec3(0.0);
        if (uLeakType < 1.5) { leak = vec3(1.0, 0.45, 0.12) * exp(-dist * dist * 7.0); }
        else if (uLeakType < 2.5) { leak = vec3(0.95, 0.16, 0.10) * exp(-abs(dv.y) * 5.5) * (0.55 + 0.45 * exp(-dist * dist * 3.0)); }
        else if (uLeakType < 3.5) { float band = exp(-pow((dv.x * 0.7 + dv.y) * 3.2, 2.0)); float t = fract((dv.x - dv.y) * 1.6 + 0.5);
          leak = (0.55 + 0.45 * cos(6.2831 * (t + vec3(0.0, 0.33, 0.67)))) * band; }
        else { leak = vec3(1.0, 0.98, 0.94) * (exp(-dist * dist * 26.0) + 0.55 * exp(-abs(dv.y) * 30.0) * exp(-abs(dv.x) * 1.6)); }
        vec3 li = clamp(leak, 0.0, 1.0) * uLeakAmt;
        if (uLeakBlend < 1.5) c = 1.0 - (1.0 - c) * (1.0 - li);
        else if (uLeakBlend < 2.5) c = c + li;
        else c = mix(2.0 * c * li, 1.0 - 2.0 * (1.0 - c) * (1.0 - li), step(0.5, c)) * 0.5 + c * 0.5 + li * 0.25;
      }
      float y = dot(c, vec3(0.2126, 0.7152, 0.0722));
      vec2 cell = floor(gpx / uCell) + uSeed * 17.31;
      float n = hash(cell) - 0.5;
      float w = 0.35 + 0.65 * (1.0 - y);
      vec3 grain = vec3(n);
      if (uMono < 0.5) grain = vec3(n, hash(cell + 19.7) - 0.5, hash(cell + 43.3) - 0.5) * 0.55 + vec3(n) * 0.45;
      c += grain * uGrain * 0.16 * w;
      c *= 1.0 - uVig * 0.62 * smoothstep(0.32, 1.02, d0 * 1.35);
      c *= 1.0 - uHeavyVig * 0.92 * smoothstep(0.08, 0.92, d0 * 1.3);
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }`;
  function makeProg(frag) {
    const vs = gl.createShader(gl.VERTEX_SHADER); gl.shaderSource(vs, VERT); gl.compileShader(vs);
    const fs = gl.createShader(gl.FRAGMENT_SHADER); gl.shaderSource(fs, frag); gl.compileShader(fs);
    if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(fs));
    const pr = gl.createProgram(); gl.attachShader(pr, vs); gl.attachShader(pr, fs); gl.linkProgram(pr);
    const locs = {}; const n = gl.getProgramParameter(pr, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(pr, i); locs[info.name] = gl.getUniformLocation(pr, info.name); }
    return { pr, locs };
  }
  let P = null, quadBuf = null;
  function initGl() {
    if (forceCpu) return false;
    try {
      gl = glCanvas.getContext("webgl", { preserveDrawingBuffer: true, antialias: false }) || glCanvas.getContext("experimental-webgl", { preserveDrawingBuffer: true });
      if (!gl) return false;
      P = { lut: makeProg(FRAG_LUT), hi: makeProg(FRAG_HI), blur: makeProg(FRAG_BLUR), fin: makeProg(FRAG_FINAL) };
      quadBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      glOk = true;
    } catch (e) { glOk = false; }
    return glOk;
  }
  function tex(w, h, filter) {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    return t;
  }
  function fbo(t) { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return f; }
  function draw(prog, target, w, h, setU) {
    gl.useProgram(prog.pr);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.viewport(0, 0, w, h);
    const loc = gl.getAttribLocation(prog.pr, "p");
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    setU(prog.locs);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  function bindTex(unit, t, loc) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(loc, unit); }
  const lutTexCache = new Map();
  async function lutTexture(stock) {
    if (!stock.lut) return null;
    if (lutTexCache.has(stock.id)) return lutTexCache.get(stock.id);
    const { img } = await loadLut(stock);
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    lutTexCache.set(stock.id, t);
    return t;
  }
  /* Render srcCanvas (w x h) with params p. offset/global describe where this
     render sits inside the full photo, so grain and vignette line up across
     export bands. Returns a fresh 2D canvas. */
  async function renderGl(srcCanvas, p, stock, offset, global, secondCanvas) {
    const w = srcCanvas.width, h = srcCanvas.height;
    const srcT = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, srcT);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, srcCanvas);
    const lutT = await lutTexture(stock);
    let secondT = null;
    if (secondCanvas && p.deOpacity > 0) {
      secondT = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, secondT);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, secondCanvas);
    }
    // Size the shared GL canvas only now, after every await: sizing it earlier
    // let a concurrent render (the stock thumbnails) shrink it mid-render, so
    // the final pass drew into a thumbnail-sized buffer and the preview showed
    // a small fragment in the corner of a grey frame.
    glCanvas.width = w; glCanvas.height = h;
    const baseT = tex(w, h, gl.LINEAR), baseF = fbo(baseT);
    const deMode = p.deBlend === "lighten" ? 2 : p.deBlend === "overlay" ? 3 : 1;
    draw(P.lut, baseF, w, h, L => { bindTex(0, srcT, L.uSrc); if (lutT) bindTex(1, lutT, L.uLut); if (secondT) bindTex(2, secondT, L.uSecond);
      gl.uniform1f(L.uStrength, p.strength / 100); gl.uniform1f(L.uHasLut, lutT ? 1 : 0);
      gl.uniform1f(L.uDeMode, secondT ? deMode : 0); gl.uniform1f(L.uDeOpacity, (p.deOpacity || 0) / 100); });
    const qw = Math.max(1, Math.ceil(w / 4)), qh = Math.max(1, Math.ceil(h / 4));
    let glowT = tex(qw, qh, gl.LINEAR); const glowF = fbo(glowT);
    draw(P.hi, glowF, qw, qh, L => { bindTex(0, baseT, L.uSrc); gl.uniform3f(L.uTint, stock.tint[0], stock.tint[1], stock.tint[2]); });
    let altT = tex(qw, qh, gl.LINEAR); const altF = fbo(altT);
    for (let i = 0; i < 2; i++) {
      draw(P.blur, altF, qw, qh, L => { bindTex(0, glowT, L.uSrc); gl.uniform2f(L.uDir, 1, 0); gl.uniform2f(L.uTexel, 1 / qw, 1 / qh); });
      draw(P.blur, glowF, qw, qh, L => { bindTex(0, altT, L.uSrc); gl.uniform2f(L.uDir, 0, 1); gl.uniform2f(L.uTexel, 1 / qw, 1 / qh); });
    }
    let blurBaseT = tex(qw, qh, gl.LINEAR); const blurBaseF = fbo(blurBaseT);
    draw(P.blur, blurBaseF, qw, qh, L => { bindTex(0, baseT, L.uSrc); gl.uniform2f(L.uDir, 1, 0); gl.uniform2f(L.uTexel, 1 / qw, 1 / qh); });
    draw(P.blur, altF, qw, qh, L => { bindTex(0, blurBaseT, L.uSrc); gl.uniform2f(L.uDir, 0, 1); gl.uniform2f(L.uTexel, 1 / qw, 1 / qh); });
    draw(P.blur, blurBaseF, qw, qh, L => { bindTex(0, altT, L.uSrc); gl.uniform2f(L.uDir, 1, 0); gl.uniform2f(L.uTexel, 1 / qw, 1 / qh); });
    const leakTypes = { none: 0, orange: 1, red: 2, rainbow: 3, flare: 4 };
    const leakBlends = { screen: 1, add: 2, overlay: 3 };
    draw(P.fin, null, w, h, L => {
      bindTex(0, baseT, L.uBase); bindTex(1, glowT, L.uGlow); bindTex(2, srcT, L.uSrc); bindTex(3, blurBaseT, L.uBlurBase);
      gl.uniform1f(L.uHal, p.halation / 100); gl.uniform1f(L.uGrain, p.grain / 100); gl.uniform1f(L.uVig, p.vignette / 100);
      gl.uniform1f(L.uCompare, p.compare / 100); gl.uniform1f(L.uSeed, p.seed || 1); gl.uniform1f(L.uMono, stock.mono ? 1 : 0);
      gl.uniform1f(L.uCell, Math.max(1, global.w / 1400));
      gl.uniform1f(L.uCross, (p.cross || 0) / 100); gl.uniform1f(L.uHeavyVig, (p.heavyVig || 0) / 100); gl.uniform1f(L.uToy, (p.toy || 0) / 100);
      gl.uniform1f(L.uLeakType, leakTypes[p.leakType] || 0); gl.uniform1f(L.uLeakAmt, (p.leakAmt || 0) / 100);
      gl.uniform1f(L.uLeakBlend, leakBlends[p.leakBlend] || 1); gl.uniform2f(L.uLeakPos, (p.leakX || 88) / 100, (p.leakY || 12) / 100);
      gl.uniform2f(L.uOffset, offset.x, offset.y); gl.uniform2f(L.uGlobal, global.w, global.h);
    });
    const out = document.createElement("canvas"); out.width = w; out.height = h;
    out.getContext("2d").drawImage(glCanvas, 0, 0, w, h);
    [srcT, baseT, glowT, altT, blurBaseT, secondT].forEach(t => { if (t) gl.deleteTexture(t); });
    [baseF, glowF, altF, blurBaseF].forEach(f => gl.deleteFramebuffer(f));
    return out;
  }

  /* ---------------- CPU fallback ---------------- */
  function mulberry(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  async function renderCpu(srcCanvas, p, stock, offset, global, secondCanvas) {
    const w = srcCanvas.width, h = srcCanvas.height;
    const out = document.createElement("canvas"); out.width = w; out.height = h;
    const x = out.getContext("2d"); x.drawImage(srcCanvas, 0, 0);
    const lut = stock.lut ? (await loadLut(stock)).data : null;
    const img = x.getImageData(0, 0, w, h), d = img.data;
    let sec = null;
    if (secondCanvas && p.deOpacity > 0) { const sc = document.createElement("canvas"); sc.width = w; sc.height = h; sc.getContext("2d").drawImage(secondCanvas, 0, 0, w, h); sec = sc.getContext("2d").getImageData(0, 0, w, h).data; }
    let soft = null;
    if (p.toy > 0) { const sm = document.createElement("canvas"); sm.width = Math.max(1, w >> 3); sm.height = Math.max(1, h >> 3); sm.getContext("2d").drawImage(srcCanvas, 0, 0, sm.width, sm.height);
      const up = document.createElement("canvas"); up.width = w; up.height = h; const ux = up.getContext("2d"); ux.imageSmoothingEnabled = true; ux.drawImage(sm, 0, 0, w, h); soft = ux.getImageData(0, 0, w, h).data; }
    const rnd = mulberry((p.seed || 1) * 1000003 + offset.y * 131);
    const strength = p.strength / 100, grainAmt = p.grain / 100 * 0.16, vig = p.vignette / 100, cmp = p.compare / 100;
    const cell = Math.max(1, Math.round(global.w / 1400));
    const grainCache = new Map();
    for (let yy = 0; yy < h; yy++) {
      const gy = yy + offset.y;
      for (let xx = 0; xx < w; xx++) {
        const gx = xx + offset.x, o = (yy * w + xx) * 4;
        if (gx / global.w < cmp) continue;
        let r = d[o] / 255, g = d[o + 1] / 255, b = d[o + 2] / 255;
        if (lut) { const l = lutSampleCpu(lut, r, g, b); r += (l[0] - r) * strength; g += (l[1] - g) * strength; b += (l[2] - b) * strength; }
        if (sec) { const sr = sec[o] / 255, sg = sec[o + 1] / 255, sb = sec[o + 2] / 255, op = p.deOpacity / 100;
          const bl = (a, bb) => p.deBlend === "lighten" ? Math.max(a, bb) : p.deBlend === "overlay" ? (a < 0.5 ? 2 * a * bb : 1 - 2 * (1 - a) * (1 - bb)) : 1 - (1 - a) * (1 - bb);
          r += (bl(r, sr) - r) * op; g += (bl(g, sg) - g) * op; b += (bl(b, sb) - b) * op; }
        let cx0 = gx / global.w - 0.5, cy0 = gy / global.h - 0.5; cx0 *= global.w / global.h;
        const d0 = Math.hypot(cx0, cy0);
        if (soft) { const m = clamp((d0 * 1.35 - 0.22) / 0.73, 0, 1) * (p.toy / 100) * 0.9;
          r += (soft[o] / 255 - r) * m; g += (soft[o + 1] / 255 - g) * m; b += (soft[o + 2] / 255 - b) * m; }
        if (p.cross > 0) { const amt = p.cross / 100, yc = 0.2126 * r + 0.7152 * g + 0.0722 * b, sh = (1 - yc) ** 2, hi = yc * yc;
          r += amt * (sh * -0.07 + hi * 0.09) * 1.3; g += amt * (sh * 0.11 + hi * -0.01) * 1.3; b += amt * (sh * -0.03 + hi * -0.10) * 1.3;
          const y2 = 0.2126 * r + 0.7152 * g + 0.0722 * b, sat = 1 + 0.3 * amt; r = y2 + (r - y2) * sat; g = y2 + (g - y2) * sat; b = y2 + (b - y2) * sat; }
        if (p.leakType && p.leakType !== "none" && p.leakAmt > 0) {
          const lx = p.leakX / 100, ly = p.leakY / 100; let dvx = gx / global.w - lx, dvy = gy / global.h - ly; dvx *= global.w / global.h;
          const dist = Math.hypot(dvx, dvy); let lr = 0, lg = 0, lb = 0;
          if (p.leakType === "orange") { const e = Math.exp(-dist * dist * 7); lr = e; lg = 0.45 * e; lb = 0.12 * e; }
          else if (p.leakType === "red") { const e = Math.exp(-Math.abs(dvy) * 5.5) * (0.55 + 0.45 * Math.exp(-dist * dist * 3)); lr = 0.95 * e; lg = 0.16 * e; lb = 0.10 * e; }
          else if (p.leakType === "rainbow") { const band = Math.exp(-(((dvx * 0.7 + dvy) * 3.2) ** 2)), t = ((dvx - dvy) * 1.6 + 0.5) % 1;
            lr = (0.55 + 0.45 * Math.cos(6.2831 * t)) * band; lg = (0.55 + 0.45 * Math.cos(6.2831 * (t + 0.33))) * band; lb = (0.55 + 0.45 * Math.cos(6.2831 * (t + 0.67))) * band; }
          else { const e = Math.exp(-dist * dist * 26) + 0.55 * Math.exp(-Math.abs(dvy) * 30) * Math.exp(-Math.abs(dvx) * 1.6); lr = e; lg = 0.98 * e; lb = 0.94 * e; }
          const amt = p.leakAmt / 100; lr *= amt; lg *= amt; lb *= amt;
          if (p.leakBlend === "add") { r += lr; g += lg; b += lb; }
          else if (p.leakBlend === "overlay") { const ov = (a, bb) => a < 0.5 ? 2 * a * bb : 1 - 2 * (1 - a) * (1 - bb); r = ov(r, lr) * 0.5 + r * 0.5 + lr * 0.25; g = ov(g, lg) * 0.5 + g * 0.5 + lg * 0.25; b = ov(b, lb) * 0.5 + b * 0.5 + lb * 0.25; }
          else { r = 1 - (1 - r) * (1 - lr); g = 1 - (1 - g) * (1 - lg); b = 1 - (1 - b) * (1 - lb); }
        }
        const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        const key = Math.floor(gx / cell) + "," + Math.floor(gy / cell);
        let n = grainCache.get(key); if (n === undefined) { n = rnd() - 0.5; grainCache.set(key, n); }
        const gw = grainAmt * (0.35 + 0.65 * (1 - y));
        if (stock.mono) { r += n * gw; g += n * gw; b += n * gw; }
        else { r += n * gw; g += (rnd() - 0.5) * gw * 0.6; b += (rnd() - 0.5) * gw * 0.6; }
        const dist = d0 * 1.35;
        const sm = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
        const vf = (1 - vig * 0.62 * sm((dist - 0.32) / 0.7)) * (1 - (p.heavyVig || 0) / 100 * 0.92 * sm((d0 * 1.3 - 0.08) / 0.84));
        d[o] = clamp(r * vf, 0, 1) * 255; d[o + 1] = clamp(g * vf, 0, 1) * 255; d[o + 2] = clamp(b * vf, 0, 1) * 255;
      }
    }
    x.putImageData(img, 0, 0);
    if (p.halation > 0) { // halation: blurred highlights, screened back on
      const hi = document.createElement("canvas"); hi.width = w; hi.height = h;
      const hx = hi.getContext("2d"); hx.drawImage(out, 0, 0);
      const hd = hx.getImageData(0, 0, w, h), dd = hd.data;
      for (let i = 0; i < dd.length; i += 4) {
        const y = (0.2126 * dd[i] + 0.7152 * dd[i + 1] + 0.0722 * dd[i + 2]) / 255;
        const hh = clamp((y - 0.48) / 0.48, 0, 1); const s = hh * hh * (3 - 2 * hh) * (0.55 + 0.45 * y);
        dd[i] *= s * stock.tint[0]; dd[i + 1] *= s * stock.tint[1]; dd[i + 2] *= s * stock.tint[2];
      }
      hx.putImageData(hd, 0, 0);
      const small = document.createElement("canvas"); small.width = Math.max(1, w >> 3); small.height = Math.max(1, h >> 3);
      small.getContext("2d").drawImage(hi, 0, 0, small.width, small.height);
      x.save(); x.globalCompositeOperation = "screen"; x.globalAlpha = clamp(p.halation / 100 * 1.2, 0, 1); x.imageSmoothingEnabled = true;
      x.drawImage(small, 0, 0, w, h); x.restore();
    }
    return out;
  }
  /* Every render shares the one glCanvas, and renderGl suspends at
     await lutTexture(). Running renders one at a time through this chain
     stops the preview and the stock thumbnails interleaving on that canvas:
     without it, a thumbnail render resized glCanvas to 160 by 120 while the
     preview was suspended, and the preview then drew into the small buffer,
     leaving most of the frame grey. */
  let renderChain = Promise.resolve();
  async function render(srcCanvas, p, stock, offset, global, secondCanvas) {
    const run = renderChain.then(() => glOk ? renderGl(srcCanvas, p, stock, offset, global, secondCanvas) : renderCpu(srcCanvas, p, stock, offset, global, secondCanvas));
    renderChain = run.catch(() => {});
    return run;
  }
  /* The second photo, cropped to fill a w by h frame (centre crop). */
  function coverCanvas(w, h) {
    if (!second) return null;
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const s = Math.max(w / second.w, h / second.h), dw = second.w * s, dh = second.h * s;
    c.getContext("2d").drawImage(second.bmp, (w - dw) / 2, (h - dh) / 2, dw, dh);
    return c;
  }

  /* ---------------- film frame and date stamp (drawn on the finished photo) ---------------- */
  function frameBandH(w) { return Math.max(18, Math.round(w * 0.055)); }
  function drawDateStamp(canvas) {
    const text = (params.dateText || "").trim(); if (!text) return canvas;
    const x = canvas.getContext("2d"), w = canvas.width, h = canvas.height;
    const size = Math.max(12, Math.round(w * 0.028));
    x.save();
    x.font = "700 " + size + "px 'Courier New', ui-monospace, monospace";
    x.textAlign = "right"; x.textBaseline = "bottom";
    x.shadowColor = "rgba(255,110,0,0.85)"; x.shadowBlur = size * 0.35;
    x.fillStyle = "#FF7B1C";
    x.fillText(text, w - size * 0.7, h - size * 0.55);
    x.shadowBlur = 0; x.fillStyle = "rgba(255,160,60,0.9)";
    x.fillText(text, w - size * 0.7, h - size * 0.55);
    x.restore();
    return canvas;
  }
  function drawFrame(canvas, frameIndex, stock) {
    const w = canvas.width, h = canvas.height, band = frameBandH(w);
    const out = document.createElement("canvas"); out.width = w; out.height = h + band * 2;
    const x = out.getContext("2d");
    x.fillStyle = "#101012"; x.fillRect(0, 0, w, out.height);
    x.drawImage(canvas, 0, band);
    const holeW = band * 0.52, holeH = band * 0.6, pitch = band * 1.45, rad = Math.min(4, band * 0.12);
    x.fillStyle = "#E9E9E9";
    for (const top of [0, h + band]) {
      for (let hx = pitch * 0.5; hx + holeW < w; hx += pitch) {
        x.beginPath(); x.roundRect(hx, top + (band - holeH) / 2, holeW, holeH, rad); x.fill();
      }
    }
    const label = ((params.edgeText || "").trim() || stock.name).toUpperCase();
    const num = params.frameNumbers ? "  " + String(frameIndex + 1).padStart(2, "0") + "A" : "";
    const text = label + num;
    const size = Math.max(10, Math.round(band * 0.4));
    x.font = "700 " + size + "px 'Courier New', ui-monospace, monospace";
    x.textBaseline = "middle"; x.textAlign = "left";
    const tw = x.measureText(text).width, tx = pitch * 0.6, ty = band / 2;
    x.fillStyle = "#101012"; x.fillRect(tx - 4, ty - size * 0.62, tw + 8, size * 1.24);
    x.fillStyle = "#E8A33C"; x.fillText(text, tx, ty + 1);
    x.textAlign = "right"; x.fillStyle = "#8A8F98";
    x.fillText("LITTLE LIGHT LIT", w - pitch * 0.6, h + band + band / 2 + 1);
    return out;
  }
  function finish(canvas, frameIndex, stock) {
    let out = canvas;
    if (params.dateStamp) out = drawDateStamp(out);
    if (params.sprocket) out = drawFrame(out, frameIndex, stock);
    return out;
  }

  /* ---------------- photos ---------------- */
  async function sniff(file) {
    try {
      const b = new Uint8Array(await file.slice(0, 12).arrayBuffer());
      if (b[0] === 0xFF && b[1] === 0xD8) return "jpeg";
      if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47) return "png";
      if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "webp";
    } catch {}
    return null;
  }
  function seedOf(name) { let s = 7; for (let i = 0; i < name.length; i++) s = (s * 31 + name.charCodeAt(i)) >>> 0; return (s % 997) + 1; }
  async function addFiles(files, note) {
    const list = [...files]; if (!list.length) return;
    showErr("");
    let added = 0;
    for (const f of list) {
      const kind = await sniff(f);
      if (!kind) { showErr("“" + f.name + "” is not a JPEG, PNG or WebP photo, so it was skipped. HEIC photos from iPhones open in Safari; elsewhere, export them as JPEG first."); continue; }
      try {
        const bmp = await createImageBitmap(f, { imageOrientation: "from-image" });
        const srcLabel = window.LightLitLabels ? await LightLitLabels.readSource(f).catch(() => null) : null;
        const gpano = window.LightLitLabels && LightLitLabels.readGpano ? await LightLitLabels.readGpano(f).catch(() => null) : null;
        items.push({ id: nextId++, name: f.name, bmp, w: bmp.width, h: bmp.height, url: URL.createObjectURL(f), srcLabel, gpano, seed: seedOf(f.name) });
        added++;
      } catch { showErr("Could not read “" + f.name + "”. It may be damaged or in a format this browser cannot open."); }
    }
    if (added && currentId === null) currentId = items[0].id;
    else if (added && note === "selectLast") currentId = items[items.length - 1].id;
    refresh();
    if (added) toast(added === 1 ? "Photo added to the roll" : added + " photos added to the roll");
  }
  function previewCanvasOf(it, maxSide) {
    const k = Math.min(1, maxSide / Math.max(it.w, it.h));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(it.w * k)); c.height = Math.max(1, Math.round(it.h * k));
    c.getContext("2d").drawImage(it.bmp, 0, 0, c.width, c.height);
    return c;
  }
  let previewSrc = null, renderQueued = false, previewGen = 0;
  async function renderPreview() {
    const gen = ++previewGen;
    const it = current(); if (!it || !previewSrc) return;
    const stock = stockById(params.stock);
    const p = { ...params, seed: it.seed };
    const rendered = await render(previewSrc, p, stock, { x: 0, y: 0 }, { w: previewSrc.width, h: previewSrc.height }, coverCanvas(previewSrc.width, previewSrc.height));
    if (gen !== previewGen) return; // a newer preview superseded this one; do not paint over it
    const out = finish(rendered, Math.max(0, items.indexOf(it)), stock);
    const view = $("view");
    view.width = out.width; view.height = out.height;
    view.getContext("2d").drawImage(out, 0, 0);
  }
  function queueRender() {
    if (renderQueued) return; renderQueued = true;
    requestAnimationFrame(async () => { renderQueued = false; await renderPreview(); });
  }
  let thumbsGen = 0;
  async function renderThumbs() {
    const gen = ++thumbsGen;
    const it = current(); if (!it) return;
    const src = (() => { // centre crop thumb source
      const c = document.createElement("canvas"); c.width = 160; c.height = 120;
      const s = Math.max(160 / it.w, 120 / it.h), dw = it.w * s, dh = it.h * s;
      c.getContext("2d").drawImage(it.bmp, (160 - dw) / 2, (120 - dh) / 2, dw, dh);
      return c;
    })();
    for (const stock of STOCKS) {
      const cv = document.querySelector(`canvas[data-thumb="${stock.id}"]`); if (!cv) continue;
      const p = { strength: 100, grain: stock.grain, halation: stock.halation, vignette: stock.vignette, compare: 0, seed: it.seed, ...LOMO_OFF };
      const out = await render(src, p, stock, { x: 0, y: 0 }, { w: 160, h: 120 }, null);
      if (gen !== thumbsGen) return; // the photo changed mid-loop; newer thumbnails are on their way
      cv.width = 160; cv.height = 120; cv.getContext("2d").drawImage(out, 0, 0);
    }
  }
  function refresh() {
    const has = items.length > 0;
    $("work").hidden = !has;
    $("dropTitle").textContent = has ? "Add more photos, or drop them here" : "Choose photos, or drop them here";
    const it = current();
    $("rollCount").textContent = items.length === 1 ? "1 photo on this roll" : items.length + " photos on this roll";
    $("roll").innerHTML = items.map(i => `<li><button type="button" class="thumb" data-id="${i.id}" aria-current="${i.id === currentId}" aria-label="Show ${esc(i.name)}"><img src="${i.url}" alt=""><span class="rn">${esc(i.name)}</span></button><button type="button" class="rm" data-del="${i.id}" aria-label="Remove ${esc(i.name)} from the roll">Remove</button></li>`).join("");
    if (it) {
      $("curName").textContent = it.name;
      $("curDim").textContent = it.w + " by " + it.h + " pixels. Downloads keep this full size.";
      $("panoNote").hidden = Math.abs(it.w / it.h - 2) > 0.06;
      previewSrc = previewCanvasOf(it, 1400);
      renderPreview(); renderThumbs();
    }
    syncStockUi();
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }

  /* ---------------- controls ---------------- */
  function buildStocks() {
    $("stocks").innerHTML = STOCKS.map(s => `<button type="button" class="stock" data-stock="${s.id}" aria-pressed="${s.id === params.stock}" style="--label:${s.label}"><span class="lid" aria-hidden="true"></span><canvas data-thumb="${s.id}" width="160" height="120" aria-hidden="true"></canvas><b>${s.name}</b><small>${s.desc}</small></button>`).join("");
  }
  function syncStockUi() {
    document.querySelectorAll("[data-stock]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.stock === params.stock)));
    const s = stockById(params.stock);
    $("stockNote").textContent = s.name + ": " + s.desc;
    for (const k of ["strength", "grain", "halation", "vignette"]) { $(k).value = params[k]; $(k + "Out").textContent = params[k] + "%"; }
  }
  function setStock(id, keepSliders) {
    const s = stockById(id); if (!s) return;
    params.stock = id;
    if (!keepSliders) { params.grain = s.grain; params.halation = s.halation; params.vignette = s.vignette; }
    syncStockUi(); queueRender();
  }
  $("stocks").addEventListener("click", e => { const b = e.target.closest("[data-stock]"); if (b) setStock(b.dataset.stock); });
  for (const k of ["strength", "grain", "halation", "vignette"]) {
    $(k).addEventListener("input", () => { params[k] = +$(k).value; $(k + "Out").textContent = params[k] + "%"; queueRender(); });
  }
  $("compare").addEventListener("input", () => { params.compare = +$("compare").value; queueRender(); });
  const hold = $("holdCompare");
  const holdOn = e => { e.preventDefault(); params.compare = 100; queueRender(); };
  const holdOff = () => { params.compare = +$("compare").value; queueRender(); };
  hold.addEventListener("pointerdown", holdOn);
  hold.addEventListener("pointerup", holdOff);
  hold.addEventListener("pointerleave", holdOff);
  hold.addEventListener("keydown", e => { if (e.key === " " || e.key === "Enter") holdOn(e); });
  hold.addEventListener("keyup", holdOff);
  $("roll").addEventListener("click", e => {
    const del = e.target.closest("[data-del]");
    if (del) {
      const id = +del.dataset.del, i = items.findIndex(x => x.id === id);
      if (i >= 0) { URL.revokeObjectURL(items[i].url); items.splice(i, 1); if (currentId === id) currentId = items.length ? items[Math.min(i, items.length - 1)].id : null; refresh(); }
      return;
    }
    const th = e.target.closest("[data-id]");
    if (th) { currentId = +th.dataset.id; refresh(); }
  });
  $("clearAll").addEventListener("click", () => { items.forEach(i => URL.revokeObjectURL(i.url)); items.length = 0; currentId = null; refresh(); toast("Roll cleared"); });

  /* ---------------- export ---------------- */
  /* A developed 360 keeps its panorama metadata. When the photo is a 2:1
     equirectangular (or arrived carrying GPano), the export re-attaches GPano
     so viewers open it as an interactive panorama instead of a flat photo.
     Headings and crop geometry from the original are carried over; the
     sprocket frame changes the shape, so framed exports get no GPano. */
  function panoFor(it, finished) {
    const near2 = (w, h) => h > 0 && Math.abs(w / h - 2) <= 0.06;
    if (!near2(finished.width, finished.height)) return null;
    if (!near2(it.w, it.h) && !it.gpano) return null;
    const g = { w: finished.width, h: finished.height, fullW: finished.width, fullH: finished.height, left: 0, top: 0, heading: 0, initialHeading: 0, pitch: 0, roll: 0 };
    const src = it.gpano;
    if (src) {
      if (Number.isFinite(src.heading)) g.heading = src.heading;
      g.initialHeading = Number.isFinite(src.initialHeading) ? src.initialHeading : g.heading;
      if (Number.isFinite(src.pitch)) g.pitch = src.pitch;
      if (Number.isFinite(src.roll)) g.roll = src.roll;
      if (src.cropW === finished.width && src.cropH === finished.height && src.fullW >= src.cropW && src.fullH >= src.cropH) {
        g.fullW = src.fullW; g.fullH = src.fullH; g.left = src.left || 0; g.top = src.top || 0;
      }
    }
    return g;
  }
  async function develop(it, frameIndex = 0) {
    const stock = stockById(params.stock);
    const p = { ...params, compare: 0, seed: it.seed };
    const out = document.createElement("canvas"); out.width = it.w; out.height = it.h;
    const x = out.getContext("2d");
    const cover = coverCanvas(it.w, it.h);
    if (glOk) {
      const BAND = 1024, OVER = 160;
      for (let y0 = 0; y0 < it.h; y0 += BAND) {
        const y1 = Math.min(it.h, y0 + BAND), sy0 = Math.max(0, y0 - OVER), sy1 = Math.min(it.h, y1 + OVER);
        const band = document.createElement("canvas"); band.width = it.w; band.height = sy1 - sy0;
        band.getContext("2d").drawImage(it.bmp, 0, sy0, it.w, sy1 - sy0, 0, 0, it.w, sy1 - sy0);
        let bandCover = null;
        if (cover) { bandCover = document.createElement("canvas"); bandCover.width = it.w; bandCover.height = sy1 - sy0; bandCover.getContext("2d").drawImage(cover, 0, sy0, it.w, sy1 - sy0, 0, 0, it.w, sy1 - sy0); }
        const done = await render(band, p, stock, { x: 0, y: sy0 }, { w: it.w, h: it.h }, bandCover);
        x.drawImage(done, 0, y0 - sy0, it.w, y1 - y0, 0, y0, it.w, y1 - y0);
      }
    } else {
      const full = document.createElement("canvas"); full.width = it.w; full.height = it.h;
      full.getContext("2d").drawImage(it.bmp, 0, 0);
      const done = await render(full, p, stock, { x: 0, y: 0 }, { w: it.w, h: it.h }, cover);
      x.drawImage(done, 0, 0);
    }
    const finished = finish(out, frameIndex, stock);
    const quality = parseFloat($("quality").value) || 0.92;
    let blob = await new Promise(r => finished.toBlob(r, "image/jpeg", quality));
    if (window.LightLitLabels && blob) {
      const sources = it.srcLabel ? [it.srcLabel] : [];
      blob = await LightLitLabels.label(blob, { label: LightLitLabels.decide({ mine: "algorithmicallyEnhanced", sources, composite: false }), sources, tool: "Little Light Lit Darkroom", gpano: panoFor(it, finished) });
    }
    return blob;
  }
  function outName(it) {
    const base = it.name.replace(/\.[^.]+$/, "").replace(/[\\/:*?"<>|]+/g, "-") || "photo";
    return base + "-" + params.stock + ".jpg";
  }
  function saveBlob(blob, name) {
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  function setBusy(on, done, total, msg) {
    $("bar").hidden = !on;
    if (on) $("fillBar").style.width = (total ? done / total * 100 : 0) + "%";
    $("status").textContent = msg || "";
    for (const id of ["downloadOne", "developRoll", "downloadEach"]) $(id).disabled = on;
  }
  $("downloadOne").addEventListener("click", async () => {
    const it = current(); if (!it) return;
    setBusy(true, 0, 1, "Developing " + it.name + " at full size...");
    try { const b = await develop(it, Math.max(0, items.indexOf(it))); saveBlob(b, outName(it)); setBusy(false, 1, 1, "Saved " + outName(it) + " (" + (b.size / 1048576).toFixed(1) + " MB) at " + it.w + " by " + it.h + " pixels" + (params.sprocket ? ", plus the film frame above and below" : "") + "."); }
    catch (e) { setBusy(false, 0, 1, ""); showErr("Could not develop that photo: " + (e.message || e)); }
  });
  $("developRoll").addEventListener("click", async () => {
    if (!items.length) return;
    if (!window.JSZip) { showErr("The ZIP maker did not load. Use Download each photo instead."); return; }
    setBusy(true, 0, items.length, "Developing the roll...");
    try {
      const zip = new JSZip(); const used = new Set();
      for (let i = 0; i < items.length; i++) {
        setBusy(true, i, items.length, "Developing " + (i + 1) + " of " + items.length + ": " + items[i].name);
        const b = await develop(items[i], i);
        let name = outName(items[i]); let n = 2;
        while (used.has(name)) name = outName(items[i]).replace(/\.jpg$/, "-" + n++ + ".jpg");
        used.add(name); zip.file(name, b);
      }
      const blob = await zip.generateAsync({ type: "blob" });
      saveBlob(blob, "darkroom-" + params.stock + "-roll.zip");
      setBusy(false, items.length, items.length, "Done: " + items.length + " photos developed with " + stockById(params.stock).name + ", saved as one ZIP.");
    } catch (e) { setBusy(false, 0, 1, ""); showErr("Could not develop the roll: " + (e.message || e)); }
  });
  $("downloadEach").addEventListener("click", async () => {
    if (!items.length) return;
    setBusy(true, 0, items.length, "Developing the roll...");
    try {
      for (let i = 0; i < items.length; i++) {
        setBusy(true, i, items.length, "Developing " + (i + 1) + " of " + items.length + ": " + items[i].name);
        saveBlob(await develop(items[i], i), outName(items[i]));
        await new Promise(r => setTimeout(r, 400)); // give the browser room between downloads
      }
      setBusy(false, items.length, items.length, "Done: " + items.length + " photos saved one by one. If your browser blocked some, use the ZIP instead.");
    } catch (e) { setBusy(false, 0, 1, ""); showErr("Could not develop the roll: " + (e.message || e)); }
  });

  /* ---------------- adding photos: picker, drop, paste, 360 handoff ---------------- */
  $("file").addEventListener("change", e => { addFiles(e.target.files); e.target.value = ""; });
  const drop = $("drop");
  ["dragenter", "dragover"].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", e => addFiles(e.dataTransfer.files));
  window.LightLitDrop = {
    accept: f => /image\/(jpeg|png|webp)/.test(f.type) || /\.(jpe?g|png|webp)$/i.test(f.name),
    acceptType: t => /image\/(jpeg|png|webp)/.test(t),
    open: files => addFiles(files),
    label: "Drop photos to develop them",
    hint: "JPEG, PNG or WebP. They stay on this device.",
    reject: "Darkroom opens JPEG, PNG and WebP photos."
  };
  addEventListener("paste", e => {
    const files = [...(e.clipboardData?.files || [])].filter(f => /^image\//.test(f.type));
    if (files.length) addFiles(files);
  });
  async function takeHandoff(select) {
    if (!window.Handoff360) return false;
    try {
      const rec = await Handoff360.get();
      if (!rec) return false;
      await Handoff360.clear().catch(() => {});
      $("handoff").hidden = true;
      await addFiles([new File([rec.blob], rec.name || "360-photo.jpg", { type: rec.blob.type || "image/jpeg" })], select ? "selectLast" : "");
      toast("360 photo loaded from the 360 studio");
      return true;
    } catch { return false; }
  }
  $("loadHandoff").addEventListener("click", () => takeHandoff(true));
  $("dismissHandoff").addEventListener("click", () => { $("handoff").hidden = true; });

  function toast(m, ms = 3000) { const t = $("toast"); t.textContent = m; t.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), ms); }
  function showErr(t) { $("err").hidden = !t; $("err").textContent = t; }

  /* ---------------- lomography controls ---------------- */
  const LOMO_SLIDERS = ["leakAmt", "leakX", "leakY", "heavyVig", "cross", "toy", "deOpacity"];
  for (const k of LOMO_SLIDERS) {
    $(k).addEventListener("input", () => { params[k] = +$(k).value; $(k + "Out").textContent = params[k] + "%"; queueRender(); });
  }
  const LEAK_DEFAULTS = { orange: [88, 12], red: [50, 6], rainbow: [50, 50], flare: [72, 30] };
  $("leakType").addEventListener("change", () => {
    params.leakType = $("leakType").value;
    const d = LEAK_DEFAULTS[params.leakType];
    if (d) { params.leakX = d[0]; params.leakY = d[1]; $("leakX").value = d[0]; $("leakY").value = d[1]; $("leakXOut").textContent = d[0] + "%"; $("leakYOut").textContent = d[1] + "%"; }
    queueRender();
  });
  $("leakBlend").addEventListener("change", () => { params.leakBlend = $("leakBlend").value; queueRender(); });
  $("deBlend").addEventListener("change", () => { params.deBlend = $("deBlend").value; queueRender(); });
  $("secondFile").addEventListener("change", async e => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    const kind = await sniff(f);
    if (!kind) { showErr("The second photo needs to be a JPEG, PNG or WebP photo."); return; }
    try {
      const bmp = await createImageBitmap(f, { imageOrientation: "from-image" });
      second = { name: f.name, bmp, w: bmp.width, h: bmp.height };
      $("secondNote").textContent = "Second photo: " + f.name + ". It is blended into every photo on the roll, cropped to fill each frame.";
      $("clearSecond").hidden = false;
      queueRender(); toast("Second photo ready for double exposure");
    } catch { showErr("Could not read the second photo."); }
  });
  $("clearSecond").addEventListener("click", () => {
    second = null; $("clearSecond").hidden = true;
    $("secondNote").textContent = "No second photo yet. A second photo is blended into every photo on the roll.";
    queueRender();
  });
  $("sprocket").addEventListener("change", () => { params.sprocket = $("sprocket").checked; queueRender(); });
  $("frameNumbers").addEventListener("change", () => { params.frameNumbers = $("frameNumbers").checked; queueRender(); });
  $("edgeText").addEventListener("input", () => { params.edgeText = $("edgeText").value; queueRender(); });
  $("dateStamp").addEventListener("change", () => { params.dateStamp = $("dateStamp").checked; queueRender(); });
  $("dateText").addEventListener("input", () => { params.dateText = $("dateText").value; queueRender(); });
  (() => { const d = new Date(); params.dateText = String(d.getDate()).padStart(2, "0") + " " + String(d.getMonth() + 1).padStart(2, "0") + " '" + String(d.getFullYear()).slice(2); $("dateText").value = params.dateText; })();

  /* ---------------- start ---------------- */
  initGl();
  buildStocks();
  syncStockUi();
  refresh();
  if (new URLSearchParams(location.search).get("from") === "360") takeHandoff(true);
  else if (window.Handoff360) Handoff360.get().then(rec => { if (rec) $("handoff").hidden = false; }).catch(() => {});
  window.__darkroom = { items, params, STOCKS, setStock, develop, addFiles, renderPreview, panoFor, glOk: () => glOk, current, takeHandoff, frameBandH, secondState: () => second };
})();
