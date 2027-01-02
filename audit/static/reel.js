// 국감 하루를 한 줄로. 막대 하나가 의원 한 사람의 질의 한 번입니다. 누르면 그 자리로 갑니다.
const short = (w) => (w || "").replace(/ 위원$|^위원장(대리)? /, "");
const TALK = new Set(["기자회견", "영상"]);                     // 묻고 답하는 회의가 아니면 '질의'라고 하지 않습니다
const SPEECH = new Set([...TALK, "본회의"]);                     // 무제한토론처럼 차례로 말하는 자리도 발언이라고 적습니다
const asking1 = (b, kind) => SPEECH.has(kind) ? (/모르는/.test(b.who) ? "이름을 모르는 사람의 발언" : `${short(b.who)} 발언`) : /모르는/.test(b.who) ? "이름을 모르는 의원의 질의" : `${short(b.who)} ${b.turn}차 질의`;
const spoke = (s) => `${Math.floor(s / 60)}분 ${String(Math.floor(s % 60)).padStart(2, "0")}초`;
const dayClock = (sec) => { const m = 607 + Math.floor((sec - 714) / 60), h = Math.floor(m / 60); return `${h < 12 ? "오전" : "오후"} ${((h + 11) % 12) + 1}:${String(m % 60).padStart(2, "0")}`; };

class Reel {
  constructor(box, data, seek) {
    Object.assign(this, { box, data, seek });
    const [a, z] = data.span, [r0, r1] = data.recess || [z, z], gap = data.recess ? (z - a - (r1 - r0)) * 0.016 : 0;          // 점심 정회는 좁게 접습니다
    this.clock = data.clock || dayClock;
    this.full = z - a - (r1 - r0) + gap;
    this.x = (t) => Math.max(0, Math.min(1, (t <= r0 ? t - a : t >= r1 ? t - a - (r1 - r0) + gap : r0 - a + gap / 2) / this.full)) * 100;
    this.t = (p) => { const v = p * this.full; return v <= r0 - a ? a + v : v < r0 - a + gap ? r1 : a + v + (r1 - r0) - gap; };
    this.track = el("div", { className: "track" });
    this.seen = el("div", { className: "seen" }); this.marks = el("div", { className: "marks" }); this.pins = el("div", { className: "pins" });
    this.head = el("div", { className: "playhead", hidden: true }); this.tip = el("div", { className: "tip", hidden: true });
    this.bars = data.blocks.map((b) => {
      const n = el("i", { className: "seg" }); n.style.left = this.x(b.at) + "%"; n.style.width = `calc(${this.x(b.end) - this.x(b.at)}% - 2px)`;
      return n;
    });
    this.ahead = (data.ahead || []).filter((b) => b.ask);      // 아직 듣지 않은 질의: 국회방송 시각표에 적힌 자리
    const ghosts = this.ahead.map((b) => { const n = el("i", { className: "seg ahead" }); n.style.left = this.x(b.at) + "%"; n.style.width = `calc(${this.x(b.end) - this.x(b.at)}% - 2px)`; return n; });
    const rest = el("span", { className: "rest", hidden: !data.recess }, "정회"); rest.style.left = this.x((r0 + r1) / 2) + "%";
    this.track.append(...ghosts, ...this.bars, rest, this.seen, this.marks, this.head);
    box.replaceChildren(this.pins, this.track, this.tip);
    const at = (e) => { const r = this.track.getBoundingClientRect(); return this.t(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width))); };
    this.track.onpointermove = (e) => { const t = at(e), b = this.block(t); this.hint(t, b ? asking1(b, live?.kind) : this.due(t) ? `${this.due(t).name} 위원 질의` : "진행"); };
    this.track.onpointerleave = () => { this.tip.hidden = true; };
    this.track.onclick = (e) => { const t = at(e), b = this.block(t), a = !b && this.due(t); this.seek(b ? Math.max(b.at, t - 4) : a ? Math.max(0, a.at - 3) : t); };
    // 글쇠로도 한 사람씩 옮깁니다
    Object.assign(this.track, { tabIndex: 0, role: "slider" }); this.track.setAttribute("aria-label", "국감 전체에서 자리 옮기기"); this.track.setAttribute("aria-valuenow", "0"); this.track.setAttribute("aria-valuemin", "0"); this.track.setAttribute("aria-valuemax", "100");
    this.track.onkeydown = (e) => {
      const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return;
      e.preventDefault(); const bs = this.ahead.length ? this.ahead : data.blocks, i = bs.findIndex((b) => b.end >= (this.now ?? a)), b = bs[Math.max(0, Math.min(bs.length - 1, i + d))]; if (b) this.seek(b.at);
    };
  }
  block(t) { return this.data.blocks.find((b) => t >= b.at - 1 && t <= b.end + 1); }
  due(t) { return this.ahead.find((b) => t >= b.at && t < b.end); }
  hint(t, text) { this.tip.replaceChildren(el("b", {}, text), " " + this.clock(t)); this.tip.hidden = false; this.tip.style.left = `clamp(70px, ${this.x(t)}%, calc(100% - 70px))`; }
  move(t) {
    this.now = t; this.head.hidden = false; this.head.style.left = this.x(t) + "%"; this.track.setAttribute("aria-valuenow", String(Math.round(this.x(t)))); this.track.setAttribute("aria-valuetext", this.clock(t));
    const b = this.block(t);
    if (b !== this.on) { this.bars.forEach((n, i) => n.classList.toggle("on", this.data.blocks[i] === b)); this.on = b; }
    return b;
  }
  watched(list) { this.seen.replaceChildren(...list.map(([a, z]) => { const n = el("i"); n.style.left = this.x(a) + "%"; n.style.width = Math.max(0.12, this.x(z) - this.x(a)) + "%"; return n; })); }
  dots(rows) { this.marks.replaceChildren(...rows.filter((r) => r.at !== null && r.at !== undefined).map((r) => { const n = el("i", { className: `t-${word(r.label)}` + (r.id ? " mine" : "") }); n.style.left = this.x(r.at) + "%"; return n; })); }
  pin(items) {                                         // 작년에 한 답변이 올해 다시 나오는 자리
    let last = -99, low = false;
    this.pins.replaceChildren(...items.sort((a, b) => a.at - b.at).map((p) => {
      const x = this.x(p.at); low = x - last < 13 ? !low : false; last = x;
      const n = el("button", { type: "button", className: `pin ${p.state || ""}${low ? " low" : ""}${x > 82 ? " left" : ""}`, onclick: () => this.seek(p.at) }, el("b", {}, p.topic), p.text ? el("span", {}, p.text) : "");
      n.style.left = x + "%"; return n;
    }));
  }
}

// 첫 화면의 보고서: 실제로 채운 값에서 질의한 차례대로 네 사람만
api("reel").then((d) => {
  const by = new Map();
  for (const b of d.blocks) by.set(b.who, (by.get(b.who) || 0) + b.end - b.at);
  const top = [...by].slice(0, 4), max = Math.max(...top.map(([, t]) => t));
  $("#sbars").replaceChildren(...top.map(([w, t], i) => { const bar = el("i"); bar.style.width = t / max * 100 + "%"; bar.style.setProperty("--n", i); return el("li", {}, el("b", {}, short(w)), el("span", {}, bar), el("small", {}, spoke(t))); }), el("li", { className: "rest2" }, `그 밖에 의원 ${by.size - 4}명`));
}).catch(() => {});
