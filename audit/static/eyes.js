// 화면의 이름표 읽기. 국회방송이 화면 아래에 띄우는 이름과 직함을 이 브라우저 안에서 글자로 읽습니다. 화면은 어디로도 보내지 않고 저장하지 않습니다.
// 얼굴은 보지 않습니다. 이름표가 없으면 이름을 적지 않고, 위원장이 부른 이름을 씁니다.
const PLATES = [                                       // 띠를 찾지 못했을 때 보는 정해진 자리. [이름 자리], [직함 자리]. 영상 크기를 1로 봤을 때의 [왼쪽, 위, 오른쪽, 아래]
  [[0.140, 0.808, 0.318, 0.858], [0.140, 0.861, 0.366, 0.897]],              // 국감: 왼쪽 사람
  [[0.640, 0.808, 0.818, 0.858], [0.640, 0.861, 0.866, 0.897]],              // 국감: 오른쪽 사람
  [[0.095, 0.804, 0.168, 0.850], [0.170, 0.810, 0.330, 0.850]],              // 본회의: 혼자 연설
];
const SIGN = [0.026, 0.050, 0.197, 0.086];                                    // 왼쪽 위의 위원회 이름
const ROLE = /[가-힣]+당(?=$|[^가-힣])|무소속|국민의힘|국회의원|비례대표|[가-힣]{2,}(?:장|관|리|사|자|인|감|표|수|재)$/;
let reader = null;
const loadReader = () => reader ||= (async () => {
  if (!window.Tesseract) await new Promise((ok, no) => document.head.append(el("script", { src: "static/ocr/tesseract.min.js", onload: ok, onerror: no })));
  const at = new URL("static/ocr/", document.baseURI).href;
  const w = await Tesseract.createWorker("kor", 1, { workerPath: at + "worker.min.js", corePath: at, langPath: at, gzip: true, workerBlobURL: false });
  await w.setParameters({ tessedit_pageseg_mode: "7" });
  return w;
})().catch((e) => { reader = null; throw e; });

class Eyes {
  constructor(where) { Object.assign(this, { where, seen: [], sign: "", kept: new Map(), n: 0, bad: 0, off: false }); this.look(); }
  close() { this.off = true; }
  plates() { const last = this.seen.at(-1)?.at, fresh = this.seen.filter((s) => Date.now() - s.at < 9000 && s.at === last); return fresh.map(({ name, role }) => ({ name, role })); }
  bands() {                                             // 흰 띠 바로 아래에 파란 띠가 붙은 곳을 찾습니다. 회의마다, 방송마다 이름표가 서는 자리가 다릅니다
    const r = this.where(); if (!r) return [];
    const W = 640, H = 360, y0 = Math.round(H * 0.76), h = Math.round(H * 0.18), cv = this.scan ||= el("canvas"), g = cv.getContext("2d", { willReadFrequently: true }); cv.width = W; cv.height = h;
    g.drawImage(r.v, r.x, r.y + r.h * y0 / H, r.w, r.h * h / H, 0, 0, W, h);
    const t = g.getImageData(0, 0, W, h).data, out = [];
    const white = (i) => Math.min(t[i], t[i + 1], t[i + 2]) > 200 && Math.max(t[i], t[i + 1], t[i + 2]) - Math.min(t[i], t[i + 1], t[i + 2]) < 30, blue = (i) => t[i + 2] - t[i] > 35 && t[i + 2] > 90 && t[i + 2] >= t[i + 1];
    for (let y = 2; y < h - 2; y++) for (let x = 0; x < W; x++) {
      const ok = (q) => white(((y - 2) * W + q) * 4) && blue(((y + 2) * W + q) * 4); if (!ok(x)) continue;
      let e = x, miss = 0; for (let z = x + 1; z < W && miss < 4; z++) if (ok(z)) { e = z; miss = 0; } else miss++;
      if (e - x > W * 0.1 && e - x < W * 0.45) { const o = out.find((o) => o.a < e && o.b > x); if (o) { o.a = Math.min(o.a, x); o.b = Math.max(o.b, e); o.ys.push(y); } else out.push({ a: x, b: e, ys: [y] }); }
      x = e;
    }
    return out.filter((o) => o.b - o.a > W * 0.18 && o.b - o.a < W * 0.32).slice(0, 3).map((o) => { const a = o.a / W, b = o.b / W, y = (y0 + o.ys[o.ys.length >> 1]) / H; return [[a + 0.004, y - 0.049, b - (b - a) * 0.18, y - 0.003], [a + 0.004, y + 0.005, b - 0.004, y + 0.038]]; });
  }
  cut([a, b, c, d], flip) {                            // 이름표 한 칸을 크게 잘라 흰 바탕에 검은 글자로
    const r = this.where(); if (!r) return null;
    const w = r.w * (c - a), h = r.h * (d - b), k = Math.min(6, 64 / h), W = Math.round(w * k), H = Math.round(h * k), cv = el("canvas"), g = cv.getContext("2d", { willReadFrequently: true });
    cv.width = W + 40; cv.height = H + 40; g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(r.v, r.x + r.w * a, r.y + r.h * b, w, h, 20, 20, W, H);
    const px = g.getImageData(20, 20, W, H), t = px.data, y = new Uint8Array(W * H); let sum = 0, lo = 255, hi = 0;
    for (let i = 0; i < y.length; i++) { const v = (t[i * 4] * 3 + t[i * 4 + 1] * 6 + t[i * 4 + 2]) / 10; y[i] = flip ? 255 - v : v; sum += y[i]; lo = Math.min(lo, y[i]); hi = Math.max(hi, y[i]); }
    let id = 5381; for (let i = 0; i < y.length; i++) { const v = Math.max(0, Math.min(255, (y[i] - lo) * 255 / (hi - lo || 1))); t[i * 4] = t[i * 4 + 1] = t[i * 4 + 2] = v; if (i % 23 === 0) id = (id * 33 ^ (v >> 6)) >>> 0; }
    g.putImageData(px, 20, 20);
    return { cv, mean: sum / y.length, gap: hi - lo, id };
  }
  words(c) {                                            // 한 줄에 정당, 이름, 직함이 함께 적힌 이름표에서 가장 큰 글자인 이름만 떼어 냅니다
    const W = c.cv.width, H = c.cv.height, t = c.cv.getContext("2d").getImageData(0, 0, W, H).data, ink = (x, y) => t[(y * W + x) * 4] < 120;
    const col = Array.from({ length: W }, (_, x) => { let top = H, low = -1; for (let y = 0; y < H; y++) if (ink(x, y)) { if (y < top) top = y; low = y; } return { top, low }; });
    const on = col.map((c) => c.low >= 0), high = Math.min(...col.map((c) => c.top)), deep = Math.max(...col.map((c) => c.low)), tall = deep - high; if (tall < 20) return null;
    const runs = []; for (let x = 0; x < W; x++) if (on[x]) { const r = runs.at(-1); if (r && x - r.b <= tall * 0.17) r.b = x; else runs.push({ a: x, b: x }); }
    for (const r of runs) { r.top = Math.min(...col.slice(r.a, r.b + 1).map((c) => c.top)); r.h = Math.max(...col.slice(r.a, r.b + 1).map((c) => c.low)) - r.top; }
    const big = runs.filter((r) => r.h > tall * 0.8); if (!big.length) return null;
    const a = big[0].a, b = big.at(-1).b, part = (x, z) => { const cv = el("canvas"), g = cv.getContext("2d"); cv.width = z - x + 41; cv.height = H; g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, H); g.drawImage(c.cv, x, 0, z - x + 1, H, 20, 0, z - x + 1, H); return { cv, id: `${c.id}-${x}-${z}` }; };
    const left = runs.filter((r) => r.b < a && r.h > tall * 0.3), right = runs.filter((r) => r.a > b && r.h > tall * 0.3);
    return { name: part(a, b), party: left.length > 0 && a - left[0].a > tall * 1.2, rank: right.length ? part(right[0].a, right.at(-1).b) : null };
  }
  async read(c, least = 60) {                                       // 방금 읽은 것과 같은 그림이면 다시 읽지 않습니다
    if (this.kept.has(c.id)) return this.kept.get(c.id);
    const { data } = await (await loadReader()).recognize(c.cv), out = data.confidence >= least ? data.text.replace(/\s+/g, " ").trim() : "";
    if (this.kept.size > 300) this.kept.clear();
    this.kept.set(c.id, out); return out;
  }
  async look() {
    if (this.off) return;
    try {
      const found = [];
      const bands = this.bands();
      for (const [name, role] of bands) {
        const a = this.cut(name), w = a && a.gap >= 90 ? this.words(a) : null; if (!w) continue;
        const who = (await this.read(w.name, 50)).replace(/[^가-힣]/g, ""); if (who.length < 2 || who.length > 4) continue;
        if (w.party) { const rank = w.rank ? (await this.read(w.rank, 30)).replace(/[^가-힣]/g, "") : ""; found.push({ name: who, role: /[장징]$/.test(rank) ? "위원장" : "국회의원" }); continue; }      // 이름 앞에 정당이 작게 적힌 이름표
        const b = this.cut(role, true), what = b ? (await this.read(b, 30)).replace(/[^가-힣A-Za-z0-9 ]/g, " ").replace(/\s+/g, " ").trim() : "";
        if (ROLE.test(what)) found.push({ name: who, role: what });
      }
      if (!bands.length) for (const [i, [name, role]] of PLATES.entries()) {
        const a = this.cut(name); if (!a || a.mean < 170 || a.gap < 90) continue;        // 흰 띠가 없으면 이름표가 없는 화면
        const who = (await this.read(a)).replace(/[^가-힣]/g, ""); if (who.length < 2 || who.length > 4) continue;
        const b = this.cut(role, i < 2), what = b && b.gap > 60 ? (await this.read(b, 30)).replace(/[^가-힣A-Za-z0-9 ]/g, " ").replace(/\s+/g, " ").trim() : "";
        if (ROLE.test(what)) found.push({ name: who, role: what });
      }
      if (found.length) { const at = Date.now(); this.seen = [...this.seen.slice(-6), ...found.map((f) => ({ ...f, at }))]; this.shown?.(found); }
      if (!this.sign && this.n++ % 8 === 0) { const s = this.cut(SIGN); if (s && s.mean > 150) { const t = (await this.read(s)).replace(/[^가-힣]/g, ""); if (/위원[가-힣]$/.test(t) && t.length > 5) this.sign = t; } }
    } catch (e) { if (++this.bad > 3) return; }
    setTimeout(() => this.look(), 1300);
  }
}
