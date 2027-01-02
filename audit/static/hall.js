// 국회 본회의장을 위에서 본 의석입니다. 말이 나오면 그 자리에서 빛이 번집니다.
class Hall {
  constructor(canvas) {
    this.c = canvas; this.g = canvas.getContext("2d");
    this.waves = []; this.level = 0; this.target = 0; this.from = null; this.t0 = performance.now();
    this.still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    canvas.parentElement.addEventListener("pointermove", (e) => { const r = canvas.getBoundingClientRect(); this.hand = { x: e.clientX - r.left, y: e.clientY - r.top, at: performance.now() }; });
    new ResizeObserver(() => this.fit()).observe(canvas);
    this.fit();
    const loop = (t) => { if (this.c.offsetParent) this.draw(t); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }
  fit() {
    const r = this.c.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2);
    if (!r.width) return;
    this.w = r.width; this.h = r.height;
    this.c.width = r.width * d; this.c.height = r.height * d;
    this.g.setTransform(d, 0, 0, d, 0, 0);
    this.seats = [];
    const cx = this.w / 2, cy = this.h * 1.04, R = Math.max(this.w * 0.56, this.h * 0.7), rows = 17;
    for (let i = 0; i < rows; i++) {
      const k = 0.3 + 0.7 * (i / (rows - 1)), rad = R * k, n = Math.round(18 + 72 * k);
      for (let j = 0; j < n; j++) {
        const a = Math.PI * (1.03 + 0.94 * (j / (n - 1)));
        if (Math.abs(((j / (n - 1)) * 6) % 1 - 0.5) > 0.465 && j > 1 && j < n - 2) continue;     // 의석 사이 통로
        const tx = -Math.sin(a), ty = Math.cos(a) * 0.66, len = Math.hypot(tx, ty);
        this.seats.push({ x: cx + Math.cos(a) * rad, y: cy + Math.sin(a) * rad * 0.66, s: 2.7 - 1.2 * k, k, tx: tx / len, ty: ty / len });
      }
    }
    this.podium = { x: cx, y: cy - this.h * 0.075 };
    if (this.w) this.draw(performance.now());
  }
  // who: "member" 는 의석 한 자리, "agency" 는 가운데 답변석
  speak(who, seed = 0) {
    if (!who || !this.seats) { this.target = 0; return; }                              // 영상을 보는 동안에는 의석을 그리지 않습니다
    const pool = this.seats.filter((s) => s.k > 0.5 && s.k < 0.9 && s.x > this.w * 0.2 && s.x < this.w * 0.8);
    this.from = who === "agency" ? this.podium : pool[Math.floor(((seed * 0.618) % 1) * pool.length)] || this.podium;
    this.target = 1;
    this.ring("232,205,150", 0.75);
  }
  ring(rgb, power = 1) { this.waves.push({ at: performance.now(), from: this.from || this.podium, rgb, power }); if (this.waves.length > 8) this.waves.shift(); }
  draw(t) {
    const g = this.g;
    g.clearRect(0, 0, this.w, this.h);
    this.level += (this.target - this.level) * 0.06;
    if (this.target && !this.still && t - (this.last || 0) > 900) { this.last = t; this.ring("232,205,150", 0.42); }
    this.waves = this.waves.filter((w) => t - w.at < 4200);
    const sweep = this.still ? 0.5 : (Math.sin((t - this.t0) / 5200) + 1) / 2, reach = Math.max(this.w, this.h);
    for (const s of this.seats) {
      let gold = 0, cr = 232, cg = 205, cb = 150;
      const near = Math.max(0, 1 - Math.abs(s.x / this.w - sweep) * 2.6);
      let a = 0.22 + 0.12 * (1 - s.k) + 0.34 * near * (1 - this.level * 0.7);
      if (!this.target) gold = near * 0.45 + 0.12 * (1 - s.k);
      for (const w of this.waves) {
        const age = (t - w.at) / 4200, d = Math.hypot(s.x - w.from.x, (s.y - w.from.y) * 1.4) / reach;
        const v = this.still ? 0 : Math.exp(-(((d - age * 0.95) / 0.055) ** 2)) * (1 - age) * w.power;
        if (v > gold) { gold = v; [cr, cg, cb] = w.rgb.split(",").map(Number); }
      }
      if (this.hand && !this.still) {
        const d = Math.hypot(s.x - this.hand.x, (s.y - this.hand.y) * 1.25) / reach, on = Math.max(0, 1 - (t - this.hand.at) / 2600);
        gold = Math.max(gold, Math.exp(-((d / 0.085) ** 2)) * on);
      }
      if (this.from && this.level > 0.02) {
        const d = Math.hypot(s.x - this.from.x, (s.y - this.from.y) * 1.3) / reach;
        gold = Math.max(gold, this.level * Math.exp(-((d / 0.06) ** 2)) * 0.85);
      }
      a = Math.min(1, a + gold * 0.8);
      const m = Math.min(1, gold * 1.5);
      // 의자 하나: 단상을 향해 놓인 짧은 등받이
      const half = s.s * 1.75 * (1 + gold * 0.25);
      g.strokeStyle = `rgba(${Math.round(226 + (cr - 226) * m)},${Math.round(228 + (cg - 228) * m)},${Math.round(236 + (cb - 236) * m)},${a})`;
      g.lineWidth = s.s * 1.25 * (1 + gold * 0.35); g.lineCap = "round";
      g.beginPath(); g.moveTo(s.x - s.tx * half, s.y - s.ty * half); g.lineTo(s.x + s.tx * half, s.y + s.ty * half); g.stroke();
    }
    if (this.from && this.level > 0.02) {
      const r = reach * 0.2, q = g.createRadialGradient(this.from.x, this.from.y, 0, this.from.x, this.from.y, r);
      for (let k = 0; k <= 8; k++) q.addColorStop(k / 8, `rgba(232,205,150,${0.3 * this.level * (1 - k / 8) ** 2.6})`);
      g.fillStyle = q; g.fillRect(this.from.x - r, this.from.y - r, r * 2, r * 2);
    }
  }
}
