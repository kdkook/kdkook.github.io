// 화면의 이름표 읽기. 국회방송이 화면 아래에 띄우는 이름과 직함을 이 브라우저 안에서 글자로 읽습니다. 화면은 어디로도 보내지 않고 저장하지 않습니다.
// 얼굴은 보지 않습니다. 이름표가 없으면 이름을 적지 않고, 위원장이 부른 이름을 씁니다.
const PLATES = [                                       // [이름 자리], [직함 자리]. 영상 크기를 1로 봤을 때의 [왼쪽, 위, 오른쪽, 아래]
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
      for (const [i, [name, role]] of PLATES.entries()) {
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
