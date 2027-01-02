// 어떤 국감이든: 유튜브 링크(생중계 포함), 영상 파일, 다른 탭. 영상 소리를 몇 초씩 끊어 AI가 받아 적고, 화면의 이름표로 말한 사람을 적습니다.
const RATE = 16000;
class Ears {                                     // 소리를 말이 쉬는 곳에서 끊어 차례대로 넘깁니다
  constructor(track, now, picture, send) {
    Object.assign(this, { now, picture, send, buf: [], n: 0, still: 0, loud: 0.01, todo: [], fly: 0, bad: 0, line: Promise.resolve() });
    this.ctx = new AudioContext({ sampleRate: RATE });
    const src = this.ctx.createMediaStreamSource(new MediaStream([track])), node = this.ctx.createScriptProcessor(4096, 1, 1), mute = this.ctx.createGain();
    mute.gain.value = 0; src.connect(node); node.connect(mute); mute.connect(this.ctx.destination);
    node.onaudioprocess = (e) => this.take(new Float32Array(e.inputBuffer.getChannelData(0)));
    this.node = node;                            // 브라우저가 지우지 않게 붙들어 둡니다
  }
  take(x) {
    if (this.hush?.()) return this.drop();         // 유튜브 광고는 적지 않습니다
    let p = 0; for (const v of x) p += v * v;
    const rms = Math.sqrt(p / x.length), sec = x.length / RATE;
    if (!this.buf.length) { if (rms < 0.0015) return; this.at = this.now(); this.peak = 0; this.pic = null; }      // 멈춰 있을 때는 아무것도 보내지 않습니다
    this.loud = Math.max(this.loud * 0.997, rms); this.peak = Math.max(this.peak, rms);
    this.buf.push(x); this.n += x.length; this.still = rms < Math.max(0.002, this.loud * 0.16) ? this.still + sec : 0;
    const len = this.n / RATE;
    if (!this.pic && len > 2.5) this.pic = this.picture();
    if ((len >= 6 && this.still >= 0.3) || len >= 14 || this.still > 2.5) this.cut();
  }
  cut() {
    const len = this.n / RATE;
    if (this.buf.length && len > 0.8 && this.peak > 0.004) this.todo.push({ at: this.at, sec: len, buf: this.buf, pic: this.pic || this.picture() });
    this.buf = []; this.n = 0; this.still = 0;
    this.pump();
  }
  drop() { this.buf = []; this.n = 0; this.still = 0; }                                                            // 영상을 옮기면 걸쳐 있던 소리는 버립니다
  // 세 토막까지 한꺼번에 듣게 하고, 적는 것은 시각 차례대로 합니다. 하나씩 기다리면 영상보다 점점 늦어집니다
  pump() {
    while (this.todo.length && this.fly < 3) {
      const a = this.todo.shift();
      while (this.todo.length > 1 && a.sec + this.todo[0].sec < 20 && Math.abs(a.at + a.sec - this.todo[0].at) < 2) { const b = this.todo.shift(); a.buf = a.buf.concat(b.buf); a.sec += b.sec; a.pic = b.pic || a.pic; }      // 그래도 밀리면 붙여서 보냅니다
      this.fly += 1;
      const got = this.ask(a).finally(() => { this.fly -= 1; this.pump(); });
      this.line = this.line.then(async () => { for (const p of await got) await this.write(p); }).catch(() => {});
    }
  }
  // 한 토막을 AI에게. AI가 멀쩡한 말을 가끔 거절하면 가운데쯤 조용한 곳에서 나눠 한꺼번에 다시 보냅니다
  async ask(a, again = false) {
    const at = Math.round(a.at * 10) / 10, n = a.buf.length;
    try { return [{ at, sec: a.sec, ...await this.send({ at, sec: a.sec, audio: await packed(a.buf), image: a.pic || "", raw: true }) }]; }
    catch (e) {
      if (!/\(403/.test(e.message)) { if (again) return [{ at, sec: a.sec, err: e }]; await sleep(1200); return this.ask(a, true); }
      if (a.sec <= 5 || n < 6) return again ? [{ at, sec: a.sec, no: true }] : this.ask(a, true);
      let k = n >> 1, low = Infinity; for (let i = Math.ceil(n * 0.35); i < n * 0.65; i++) { let p = 0; for (const v of a.buf[i]) p += v * v; if (p < low) { low = p; k = i; } }
      const len = (b) => b.reduce((s, x) => s + x.length, 0) / RATE, x = a.buf.slice(0, k), y = a.buf.slice(k);
      return (await Promise.all([this.ask({ at: a.at, sec: len(x), buf: x, pic: a.pic }), this.ask({ at: a.at + len(x), sec: len(y), buf: y, pic: a.pic })])).flat();
    }
  }
  async write(p) {
    if (p.raw) { this.bad = 0; if (p.raw.length) await this.put(p); }
    else if (p.no) await this.rough?.(p.at, p.sec);          // 끝내 거절한 몇 초는 크롬이 받아 적은 글로 메웁니다
    else { await this.rough?.(p.at, p.sec); this.bad += 1; this.lost?.(p.err, this.bad); }
  }
  async end() {                                  // 끝낼 때 남은 소리까지 받아 적습니다
    this.node.onaudioprocess = null; this.cut();
    await Promise.race([(async () => { while (this.todo.length || this.fly) await sleep(150); await this.line; })(), sleep(40000)]);
    this.close();
  }
  close() { this.node.onaudioprocess = null; this.todo = []; if (this.ctx.state !== "closed") this.ctx.close().catch(() => {}); }
}
// 소리는 mp3로 줄여서 보냅니다. 열 배쯤 작아져서 느린 인터넷에서도 덜 밀립니다
let lame = null;
const lameOn = () => lame ||= new Promise((ok) => document.head.append(el("script", { src: "static/mp3/lame.js", onload: () => ok(true), onerror: () => { lame = null; ok(false); } })));
async function packed(bufs) {
  if (!await lameOn() || !window.lamejs) return wav(bufs);
  const e = new lamejs.Mp3Encoder(1, RATE, 48), out = [], part = (u) => { if (u.length) out.push(new Uint8Array(u.buffer, u.byteOffset, u.length).slice()); };
  for (const b of bufs) for (let i = 0; i < b.length; i += 11520) part(e.encodeBuffer(Int16Array.from(b.subarray(i, i + 11520), (v) => Math.max(-1, Math.min(1, v)) * 32767)));
  part(e.flush());
  let s = ""; for (const u of out) for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
  return btoa(s);
}
function wav(bufs) {
  const n = bufs.reduce((s, b) => s + b.length, 0), d = new DataView(new ArrayBuffer(44 + n * 2)), w = (o, s) => [...s].forEach((c, i) => d.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF"); d.setUint32(4, 36 + n * 2, true); w(8, "WAVEfmt "); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true);
  d.setUint32(24, RATE, true); d.setUint32(28, RATE * 2, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true); w(36, "data"); d.setUint32(40, n * 2, true);
  let o = 44; for (const b of bufs) for (const v of b) { d.setInt16(o, Math.max(-1, Math.min(1, v)) * 32767, true); o += 2; }
  const u = new Uint8Array(d.buffer); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
  return btoa(s);
}
// 화면 한 장. 이 탭을 들을 때는 영상이 있는 자리만 잘라 보냅니다
// 영상이 있는 자리: 화면의 어디부터 어디까지가 영상인지
function area(v, frame) {
  if (!v || !v.videoWidth) return null;
  if (!frame) return { v, x: 0, y: 0, w: v.videoWidth, h: v.videoHeight };
  const r = frame.getBoundingClientRect(), k = v.videoWidth / innerWidth;
  return r.top < 0 || r.bottom > innerHeight + 1 ? null : { v, x: r.left * k, y: r.top * k, w: r.width * k, h: r.height * k };
}
function snap(v, frame) {
  if (!v || !v.videoWidth) return "";
  let [x, y, w, h] = [0, 0, v.videoWidth, v.videoHeight];
  if (frame) {
    const r = frame.getBoundingClientRect(), k = v.videoWidth / innerWidth, top = Math.max(0, r.top), low = Math.min(innerHeight, r.bottom);
    if (low - top < r.height * 0.6) return "";                                       // 영상이 화면 밖으로 밀려 있으면 보내지 않습니다
    [x, y, w, h] = [r.left * k, top * k, r.width * k, (low - top) * k];
  }
  const c = el("canvas"), k = Math.min(1, 1024 / w); c.width = Math.round(w * k); c.height = Math.round(h * k);
  try { c.getContext("2d").drawImage(v, x, y, w, h, 0, 0, c.width, c.height); return c.toDataURL("image/jpeg", 0.7).split(",")[1] || ""; } catch { return ""; }
}

/* ---------- 시작하기 전에: 어느 기관의 몇 년 국감인지 ---------- */
const MINUTES = "https://record.assembly.go.kr/assembly/mnts/total/22.do?class_id_sch=5&cmit_chk=all";
let planned = null;
function pastOffer(agency, year, done) {              // 작년 회의록은 사람이 국회회의록에서 받아 넣습니다
  const f = el("input", { type: "file", accept: ".pdf,.docx,.txt,.md", className: "sr", onchange: async () => {
    const file = f.files[0]; f.value = ""; if (!file) return;
    const g = agency(), y = year(); fail();
    try {
      if (!g || !y) throw new Error("기관과 연도를 먼저 적어 주세요.");
      const d = new FormData(); d.append("file", file); d.append("agency", g);
      const r = await watch((await api("input", { method: "POST", body: d })).job);
      await refresh();
      if (r.year >= y) throw new Error(`넣으신 것은 ${r.year}년 회의록이에요. ${y}년보다 앞선 해의 회의록을 넣어 주세요.`);
      await done(r);
    } catch (e) { fail(e); }
  } });
  return el("span", { className: "offer" }, el("a", { href: MINUTES, target: "_blank", rel: "noopener" }, "국회회의록에서 찾기"), el("label", { className: "pick2", tabIndex: 0, onkeydown: (e) => { if (e.key === "Enter") f.click(); } }, f, "받은 회의록 넣기"));
}
/* ---------- '2026년 기재위 국감'이라고 적으면 영상 목록이 나옵니다 ---------- */
async function ask4(text) { const f = new FormData(); f.append("text", text); return api("input", { method: "POST", body: f }); }
function listVideos(d) {
  const box = $("#plan"), pick = (y, c) => run(async () => { const q = `${y}년 ${c ? c + "위" : ""} 국정감사`; $("#text").value = q; listVideos({ ...await ask4(q), q }); }), y = d.year || 2026;
  const chip = (text, on, go) => el("button", { type: "button", ariaPressed: String(on), onclick: go }, text);
  const open1 = (v) => run(() => (v.video === "NnqpPyK58Ik" ? (unplan(), playReal()) : plan({ video: v.video, title: v.title, back: () => listVideos(d), go: (h, at) => playYouTube(h, at) })));
  box.replaceChildren(tubeHead(d.q || "", "list"), el("p", { className: "ptitle" }, d.total ? `${d.what} 국감 영상 ${d.total}개` : `${d.what} 국감 영상은 목록에 없습니다`), d.note ? el("p", { className: "vnote" }, d.note) : "",
    el("div", { className: "chips" }, ...d.years.map((n) => chip(`${n}년`, d.year === n, () => pick(n, d.com)))), el("div", { className: "chips" }, ...d.coms.map((c) => chip(c + "위", d.com === c, () => pick(y, c)))),
    el("ul", { className: "videos" }, ...d.items.map((v) => el("li", {}, el("button", { type: "button", onclick: () => open1(v) }, el("span", {}, `${d.year ? "" : v.year + "년 "}${v.date}`), el("em", {}, v.com + "위"), el("b", {}, v.org), el("i", {}, v.part ? v.part + "부" : ""))))),
    el("p", { className: "vnote" }, ...(d.old ? [`${d.year}년 국감은 국회방송 유튜브에 ${d.total ? "일부만" : "거의"} ${d.total ? "있습니다" : "없습니다"}. `, el("a", { href: d.old, target: "_blank", rel: "noopener" }, "국회 영상회의록"), "에서 영상을 연 다음 이 앱의 ‘다른 방법’에서 ‘다른 탭의 영상 듣기’를 눌러 그 탭을 고르세요. "] : ["국회방송이 유튜브에 올린 2020~2026년 국감입니다. 여기 없는 영상은 ", el("a", { href: d.search, target: "_blank", rel: "noopener" }, "유튜브에서 찾아"), " 주소를 붙여 넣으세요. "]), el("button", { type: "button", className: "link", onclick: () => { $("#text").value = ""; unplan(); } }, "닫기")));
  openPanel();
}
// 주소만 붙여 넣으면 제목을 모릅니다. 유튜브가 누구에게나 알려 주는 제목과 채널 이름만 받아 옵니다
const titleOf = async (v) => { try { const r = await fetch("https://www.youtube.com/oembed?format=json&url=" + encodeURIComponent("https://www.youtube.com/watch?v=" + v), { signal: AbortSignal.timeout(4000) }), d = await r.json(); return d.title ? { title: d.title, channel: d.author_name || "" } : {}; } catch { return {}; } };
async function plan(src) {
  if (src.video && !src.title) src = { ...src, ...await titleOf(src.video) };
  const d = await post("hearing/look", { video: src.video || "", title: src.title || "", marks: src.marks || [] }), box = $("#plan"), first = src.from?.at ?? src.at ?? 0;      // first: 고른 의원의 질의나 링크에 적힌 시각
  planned = { ...src, ...d };
  const agency = el("input", { value: d.agency || (d.kind === "국정감사" ? "" : src.channel || ""), placeholder: "예: 법무부", maxLength: 40, ariaLabel: "기관이나 회의" }), year = el("input", { value: d.year || YEAR(), inputMode: "numeric", maxLength: 4, ariaLabel: "연도" }), past = el("p", { className: "ppast", ariaLive: "polite" });
  const opens = () => (d.start > 60 ? d.start - 3 : 0), skip = el("p", { className: "pskip" }), names = el("div", {});
  const show = async () => {
    const r = agency.value.trim() ? await post("hearing/look", { title: planned.title || "-", agency: agency.value, year: Number(year.value) || 0 }) : { past: null };
    past.replaceChildren(...(r.past ? [`${r.past.year}년 ${r.agency} 답변 ${r.past.n}개와 비교하면서 봅니다.`] : d.kind !== "국정감사" ? ["국정감사가 아니어도 똑같이 받아 적습니다. 보고서에는 위에 적은 이름으로 남습니다."] : ["작년 회의록이 있으면 넣어 주세요. 작년 답변과 비교해 드립니다. 없어도 시작할 수 있습니다.", pastOffer(() => agency.value.trim(), () => Number(year.value), show)]));
  };
  agency.onchange = year.onchange = () => show().catch(fail);
  const go = async (at) => {
    if (!agency.value.trim()) { agency.focus(); throw new Error(d.kind === "국정감사" ? "어느 기관의 국감인지 적어 주세요." : "무슨 회의나 방송인지 이름을 적어 주세요."); }
    const h = { ...planned, agency: agency.value.trim(), year: Number(year.value) || 0 };
    await src.go(h, at); box.hidden = true; box.replaceChildren();
  };
  box.replaceChildren(el("p", { className: "ptitle" }, planned.title || "제목을 읽지 못했습니다. 기관과 연도를 적어 주세요."),
    el("div", { className: "prow" }, el("label", {}, d.kind === "국정감사" ? "기관" : "이름", agency), el("label", {}, "연도", year), first ? el("button", { type: "button", className: "primary gold", onclick: () => run(() => go(Math.max(0, first - 3))) }, src.from ? `${src.from.name} 위원 질의부터 듣기` : `${clock(first)}부터 듣기`) : d.last ? el("button", { type: "button", className: "primary gold", onclick: () => run(() => go(Math.max(0, d.last - 5))) }, `${clock(d.last)}부터 이어 듣기`) : "", el("button", { type: "button", className: first || d.last ? "" : "primary gold", onclick: () => run(() => go(opens())) }, first || d.last ? "처음부터" : "시작하기"), el("button", { type: "button", onclick: () => (src.back ? run(src.back) : unplan()) }, src.back ? "목록으로" : "취소")), skip, names, past);
  const marked = () => { skip.hidden = !opens() || !!(first || d.last); skip.textContent = `회의가 열리기 전 ${hm(opens())}은 건너뛰고 시작합니다.`; names.replaceChildren(whoFirst(d, (at) => run(() => go(at)))); };
  marked();
  if (src.video && !src.marks && !d.turns.length && !d.listed) askTimes(src.video).then(async (marks) => {      // 목록에 없는 영상이면 시각표를 받아 와서 채웁니다
    if (planned?.video !== src.video || !marks.length || $("#plan").hidden) return;
    if (!planned.title && marks[0][0] === 0 && !agency.value.trim()) return plan({ ...src, title: marks[0][1], marks });      // 링크만 붙여 제목을 모를 때: 시각표의 첫 줄이 제목입니다
    if (marks.length < 2) return;
    const r = await post("hearing/look", { video: src.video, title: planned.title || "-", marks }); Object.assign(d, { turns: r.turns, start: r.start }); Object.assign(planned, { turns: r.turns, start: r.start, marks }); marked();
  }).catch(() => {});
  for (const i of [agency, year]) i.onkeydown = (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); run(() => go(first ? Math.max(0, first - 3) : d.last ? Math.max(0, d.last - 5) : opens())); } };
  if (src.video) box.prepend(el("img", { className: "shot", src: `https://i.ytimg.com/vi/${src.video}/mqdefault.jpg`, alt: "", onerror: (e) => e.target.remove() }));
  if (document.body.dataset.view === "home" && document.body.dataset.tab !== "find") goto1("find"); $("#box").classList.remove("finding"); $("#box").classList.add("planning"); scrollTo(0, 0); box.hidden = false; for (const n of [$("#hi"), $("#today"), $("#answer"), ...document.querySelectorAll("#box .ways")]) n.hidden = true;
  await show(); if (!agency.value) agency.focus(); else if (!PHONE) [...box.querySelectorAll("button.gold, button.primary")].find((b) => b.offsetParent)?.focus({ preventScroll: true });
}
function unplan() { planned = null; searching++; scrollTo(0, 0); $("#box").classList.remove("finding", "planning"); $("#plan").hidden = true; $("#box .ways").hidden = false; $("#hi").hidden = false; if (document.body.dataset.view === "home") $("#today").hidden = false; }

/* ---------- 듣기 ---------- */
function line(me, l) {
  const li = el("li", { className: l.who }, el("button", { type: "button", onclick: () => me.seek?.(Math.max(0, l.at - 2)), disabled: !me.seek }, stamp(me, l.at)), el("b", {}, l.name || { member: "의원", agency: "기관", chair: ["대정부질문", "본회의"].includes(me.kind) ? "의장" : "위원장", other: "진행" }[l.who]), el("span", {}, l.text));
  li.dataset.at = l.at; $("#heard").prepend(li); while ($("#heard").children.length > 40) $("#heard").lastChild.remove();
}
// 질의가 끝나면 AI가 처음부터 다시 읽고, 뒤에 나온 말을 보고서야 알 수 있는 낱말을 고칩니다. 고친 자리는 밑줄로 보이고 되돌릴 수 있습니다
function tidyUp(me, z) {
  if (!state.ai || z.end - z.at <= 15) return;
  me.reads = (me.reads || Promise.resolve()).then(() => post(`live/${me.sid}/tidy`, { from: z.at, to: z.end })).then((d) => { if (live === me) d.items.forEach((x) => fixed(me, x)); }).catch(() => {});
}
function fixed(me, x, back = false) {
  const swap = (t) => (back ? t.replaceAll(x.new, x.old) : t.replaceAll(x.old, x.new)), li = [...$("#heard").children].find((n) => +n.dataset.at === x.at);
  for (const r of me.log) if (r.text && r.at !== null && Math.abs(r.at - x.at) < 0.05 && !r.rough) { r.text = swap(r.text); const b = r.node.querySelector(":scope > b"); if (b) b.textContent = r.text; }
  for (const e of me.see || []) if (e.sec === x.at) { e.quote = swap(e.quote); const b = e.node?.querySelector(":scope > b"); if (b) b.textContent = e.quote; }
  if (!li) return;
  const span = li.querySelector(":scope > span"), [a, ...rest] = x.text.split(x.new);
  if (back) return span.replaceChildren(x.text);
  span.replaceChildren(a, ...rest.flatMap((t) => [el("u", { title: `‘${x.old}’로 들렸지만 앞뒤 말을 보고 고쳤습니다` }, x.new), t]), " ", el("button", { type: "button", className: "link", onclick: async () => { try { const d = await post(`live/${me.sid}/tidy`, { undo: true, at: x.at, old: x.old, new: x.new }); d.items.filter(Boolean).forEach((y) => fixed(me, { ...x, text: y.text }, true)); } catch (e) { fail(e); } } }, `‘${x.old}’로 되돌리기`));
}
function drawHeard(me, d) {
  if (d.committee) me.committee = d.committee; if (d.roster?.length) me.roster = d.roster;
  me.blocks = d.blocks;
  if (d.cost) $("#cost").textContent = `지금까지 AI 비용 ${d.cost < 0.01 ? "0.01달러 미만" : "약 " + d.cost.toFixed(2) + "달러"}, 만든 사람이 냅니다`;
  if (me.blocks.length || me.turns?.length) {
    const end = Math.max(me.air ? 0 : me.length?.() || 0, me.now(), me.blocks.at(-1)?.end || 0, me.turns?.at(-1)?.end || 0), long = me.air ? 0 : me.length?.() || me.turns?.length || 0;
    me.reel = new Reel($("#reel"), { blocks: me.blocks, ahead: me.turns, recess: null, span: [long ? 0 : Math.max(0, me.blocks[0].at - 30), end + 5], clock }, (t) => me.seek?.(t));
    me.reel.dots(me.log); me.reel.move(me.now());
  }
  const p = d.pace;                                    // 모니터단이 따지는 것: 위원장이 의원보다 얼마나 더 말하는지, 몇 번 멈췄는지
  if (p && me.kind === "국정감사" || p?.stops.length) $("#reelnone").textContent = [p.mean ? `의원 평균 ${spoke(p.mean)}` : "", p.chair ? `위원장 ${spoke(p.chair)}${p.times ? ` (${p.times}배)` : ""}` : "", p.stops.length ? `멈춘 횟수 ${p.stops.length}번` : ""].filter(Boolean).join(", ");
}
// 말이 나오는 순간 체크를 누르면 크롬이 들리는 대로 적은 글이 들어갑니다. AI가 적은 글이 오면 그것으로 바꿉니다
function settle(me, d) {
  for (const r of me.log.filter((x) => x.rough)) {
    const l = d.lines.filter((x) => x.at <= r.at + 1 && x.at > r.at - 15 && x.who !== "chair").at(-1); if (!l) continue;
    r.rough = false; r.text = l.text; r.at = l.at; r.node.querySelector(":scope > b").textContent = l.text;             // 메모를 적고 있을 수 있으니 글만 바꿉니다
    (async () => { for (let i = 0; i < 20 && !r.id; i++) await sleep(300); if (r.id) await post(`live/${me.sid}/check`, { id: r.id, at: r.at, text: r.text, was: "", label: "", ok: null, memo: r.memo, year: me.year || YEAR() }); })().catch(() => {});
  }
}
function took(me, d, mute) {                          // 새로 적은 말을 화면에: AI로 들었을 때나 키 없이 들었을 때나 같습니다
  settle(me, d);
  for (const l of d.lines) {
    line(me, l);
    if (!mute) { $("#says").textContent = l.name; if (me.ears || !(Date.now() - me.fresh < 3000)) caption(l.text, l.who); }      // 크롬이 그다음 말을 벌써 보여 주고 있으면 덮지 않습니다
    me.textAt = l.at; if (l.who !== "chair") me.text = l.text;
    apply(l);
    if (state.ai && l.who === "agency" && l.text.length >= 8) me.queue = me.queue.then(() => post(`live/${me.sid}/think`, { n: l.n })).then((r) => { if (live === me) apply(r.event); }).catch(() => {});
  }
  drawHeard(me, d); count(me);
}
function startEars(track, picture, where) {
  const me = live; me.started = true;
  $("#heardbox").hidden = $("#reelbox").hidden = false; if (me.blocks?.length) drawHeard(me, { blocks: me.blocks });      // 전에 듣던 국감이면 그때까지의 시간표부터 보여 줍니다
  if (where) { me.eyes = new Eyes(where); me.eyes.shown = (found) => plateCard(me, found).catch(() => {}); }      // 이름표는 이 컴퓨터 안에서 읽습니다
  if (!state.ears) return recognize(track);                                                    // 키가 없으면 말은 크롬이 받아 적고, 이름은 화면의 이름표에서 읽습니다
  lameOn(); try { recognize(track, true); } catch {}                                            // 화면의 글자는 크롬이 바로, 판정과 이름은 AI가 몇 초 뒤에
  listenAI(me, track, picture, where);
}
// AI로 듣기. 세 번 이어서 안 되면 크롬으로 넘어가고, 하루 몫을 다 쓴 것이 아니면 잠시 뒤 다시 AI로 들어 봅니다
function listenAI(me, track, picture, where, trial = false) {
  const ears = new Ears(track, () => me.now(), picture, (one) => post(`live/${me.sid}/listen`, one)); if (trial) me.trial = ears; else me.ears = ears;
  const later = () => setTimeout(() => { if (live === me && !me.over && !me.ears && track.readyState === "live") listenAI(me, track, picture, where, true); }, 60000);
  ears.hush = () => me.ad || me.early;
  ears.put = async (p) => {
    if (live !== me) return;
    if (trial) {                                            // 다시 됩니다. 이 토막은 크롬이 이미 적었으므로 다음 것부터 AI가 적습니다
      trial = false; me.trial = null; me.ears = ears; try { me.rec?.abort(); } catch {} me.since = null;
      fail(); try { recognize(track, true); } catch {} return gloss({ word: "다시 AI로 듣습니다.", means: "잠깐 끊겼던 연결이 이어졌어요." });
    }
    const d = await post(`live/${me.sid}/put`, { at: p.at, sec: p.sec, raw: p.raw }); if (live === me) took(me, d);
  };
  ears.rough = async (at, sec) => {
    if (trial) return;
    const text = (me.rough || []).filter((r) => r.z > at + 0.5 && r.a < at + sec - 0.5).map((r) => r.text).join(" ");
    if (live !== me || text.length < 6) return;
    try { const d = await post(`live/${me.sid}/words`, { text, at, sec, plates: [], screen: "" }); if (live === me) took(me, d, true); } catch { /* 몇 초를 비워 두고 이어 듣습니다 */ }
  };
  ears.lost = (e, n) => {
    if (trial) { if (me.trial === ears) { ears.close(); me.trial = null; later(); } return; }
    if (live !== me || me.over || me.ears !== ears) return;                                     // 이미 크롬으로 넘어갔으면, 뒤늦게 실패한 토막 때문에 또 켜지 않습니다
    const spent = /다 썼어요|연결된 AI는 소리를/.test(e?.message || "");
    if (!spent && (n < 3 || !navigator.onLine)) return gloss({ word: "잠깐 놓쳤어요.", means: "몇 초를 받아 적지 못했어요. 계속 듣고 있어요." });
    ears.close(); me.ears = null; try { me.rec?.abort(); } catch {}
    fail(new Error(spent ? "이 컴퓨터가 오늘 쓸 수 있는 AI 몫을 다 썼습니다. 지금부터는 크롬이 받아 적습니다. 하던 대로 보시면 됩니다." : "AI와 연결이 끊겨 크롬이 이어서 받아 적습니다. 하던 대로 보시면 됩니다. 이어지면 저절로 AI로 돌아옵니다.")); if (!spent) later(); recognize(track);
  };
}
function eachTick(me, playing) {                      // 영상을 옮기면 걸쳐 있던 말은 버리고, 그 자리부터 새로 듣습니다
  const whole = () => { $("#reelbox").hidden = false; drawHeard(me, { blocks: me.blocks || [] }); me.wide = me.length?.() || 0; };
  if (me.turns?.length || me.roster?.length) $("#reelbox").hidden = false;                      // 명단이 있으면 한 사람도 말하기 전부터 누가 남았는지 보입니다
  pastDraw(me); if (me.turns?.length) whole();                                                                // 시각표가 있으면 하루 전체가 처음부터 보입니다
  me.timer = setInterval(() => {
    if (live !== me || me.over) return;
    const t = me.now(); if (me.turns?.length && !me.wide && me.length?.()) whole();             // 영상 길이를 알게 되면 그 길이에 맞춰 다시 그립니다
    if (me.last !== null && me.last !== undefined && (t < me.last - 1.5 || t > me.last + 5)) {
      me.ears?.drop(); $("#verdict").hidden = true; me.shown = null; me.cur = null; drawPast();
      me.queue = me.queue.then(() => post(`live/${me.sid}/jump`, { at: t })).then((ev) => { if (live === me && ev.say) apply(ev); }).catch(() => {});
    }
    me.last = t;
    const z = me.blocks?.at(-1), b = me.reel?.move(t) || (z && t > z.end && t - z.end < 60 ? z : null); seeHeard(me, b); const due = turnNow(me, t); airNow(me); rollDraw(me); if (me.ad || me.early) $("#rough").hidden = true; $("#reelwho").textContent = me.ad ? "광고가 끝나면 이어 듣습니다" : me.early ? "듣기 시작하기 전 장면이라 적지 않습니다" : b ? asking1(b, me.kind) : due ? `${due.name} 위원 ${due.what}` : playing() ? "듣는 중" : ""; $("#reeltime").textContent = b && !me.early ? spoke(Math.max(0, t - b.at)) : ""; $("#reelclock").textContent = stamp(me, t);
  }, 500);
}
async function opening(node, hint, h) {
  await begin(node, hint, true, h);
  Object.assign(live, { any: h, year: live.year, last: null, turns: h.turns || [], past2: live.digests || [] }); $("#roll").hidden = $("#gone").hidden = $("#nowcard").hidden = true; $("#nowcard").replaceChildren();
  $("#heard").replaceChildren(); $("#cost").textContent = ""; $("#reel").replaceChildren(); $("#heardbox").hidden = true; $("#reelbox").hidden = true;
  $("#reelnow").replaceChildren(el("b", { id: "reelwho" }), el("span", { id: "reeltime" }), el("span", { id: "reelclock" }), el("button", { type: "button", id: "onlive", hidden: true }), el("span", { id: "reelnone" }, `${live.year}년 ${live.agency}${live.kind === "영상" || live.agency.includes(live.kind) ? "" : " " + live.kind}`), el("button", { type: "button", id: "nextq", hidden: true }));
  return live;
}
async function playYouTube(h, at = 0) {
  await youtubeApi();
  const frame = el("iframe", { allow: "autoplay; encrypted-media; fullscreen", referrerPolicy: "strict-origin-when-cross-origin", title: h.title || "유튜브 영상" });
  const me = await opening(frame, "‘듣기 시작’을 누르고, 뜨는 창에서 ‘허용’을 눌러 주세요. 이 탭의 소리만 듣습니다.", h);
  frame.src = `https://www.youtube.com/embed/${h.video}?enablejsapi=1&rel=0&playsinline=1&autoplay=1${at ? "&start=" + at : ""}&origin=${encodeURIComponent(location.origin)}`;
  me.from1 = at; me.base = 0;                            // 며칠째 이어지는 생중계는 시각이 너무 커서, 듣기 시작한 때를 0으로 셉니다
  let last = 0, from = 0;                                // 앞이나 중간에 광고가 나오면 재생기가 광고의 시각을 말합니다. 그동안은 시계를 멈추고, 본방송이 오면 그 뒤로 이어 셉니다
  me.now = () => {
    const t = me.player?.getCurrentTime?.() ?? at;
    if (me.started && me.player?.getPlayerState?.() === -1) { from ||= Date.now(); const w = (Date.now() - from) / 1000; me.ad = w < 180; return last + Math.max(0, w - 180); }
    if (from) { last += Math.max(0, (Date.now() - from) / 1000 - 180); from = 0; } me.ad = false;
    if (!me.base && t > 90000) me.base = Math.floor(t) - Math.ceil(last);
    me.early = !!me.base && t - me.base < -2;                                                    // 며칠째 이어지는 생중계에서 듣기 시작한 때보다 앞으로 돌려 본 것. 적어 둘 시각이 없어 받아 적지 않습니다
    return (last = Math.max(0, t - me.base));
  };
  me.length = () => Math.max(0, (me.player?.getDuration?.() || 0) - me.base);
  me.seek = (t) => { back(me); me.player?.seekTo?.(t + me.base, true); me.player?.playVideo?.(); };
  const playing = () => me.player?.getPlayerState?.() === 1;
  new YT.Player(frame, { events: { onReady: (e) => { if (live !== me) return; me.player = e.target; e.target.playVideo?.(); },
    onStateChange: (e) => { if (e.data === 0 && live === me && me.ears) finish(); },
    onError: () => { if (live !== me) return; $("#listen").textContent = "유튜브에서 열고 듣기"; $("#listen").onclick = () => { open(`https://www.youtube.com/watch?v=${h.video}${at ? "&t=" + at : ""}`, "_blank", "noopener"); run(() => playTab(h)); };
      $("#now").textContent = "이 영상은 다른 곳에서 틀지 못하게 막혀 있어요. ‘유튜브에서 열고 듣기’를 누른 다음, 뜨는 창에서 그 유튜브 탭을 고르세요."; } } });
  if (!CAN_HEAR) { $("#now").textContent = `${PHONE ? "휴대폰" : "이 브라우저"}에서는 영상을 보면서 회의장에서 본 것을 적을 수 있습니다. 받아 적기는 컴퓨터의 크롬이나 엣지에서 됩니다.`; $("#mark").hidden = true; eachTick(me, playing); drawPast(); return; }
  $("#listen").textContent = "듣기 시작"; $("#listen").hidden = false; $("#listen").classList.add("lead");
  $("#listen").onclick = async () => {
    const b = $("#listen"); if (b.disabled) return; b.disabled = true;
    try {
      fail(); const s = await tabSound({ preferCurrentTab: true, selfBrowserSurface: "include" }), v = el("video", { muted: true, playsInline: true, srcObject: s });
      if (live !== me || me.over) return s.getTracks().forEach((t) => t.stop());
      v.play().catch(() => {}); me.streams.push(s); s.getAudioTracks()[0].onended = () => { if (live === me) finish(); };
      $("#listen").hidden = true; $("#now").textContent = "듣고 있습니다. 화면이 멈춰 있으면 영상을 한 번 눌러 주세요."; me.player?.playVideo?.();
      startEars(s.getAudioTracks()[0], () => snap(v, frame), () => area(v, frame));
    } catch (e) { fail(e); } finally { b.disabled = false; }
  };
  eachTick(me, playing); drawPast();
  if (navigator.userActivation?.isActive && navigator.mediaDevices?.getDisplayMedia) $("#listen").click();      // 시작을 누른 김에 소리 허용까지 한 번에
}
async function playTab(h) {
  const s = await tabSound({}), v = el("video", { muted: true, autoplay: true, playsInline: true, srcObject: s });
  let me; try { me = await opening(v, "듣고 있습니다. 고른 탭에서 영상을 재생하세요.", { ...h, video: "" }); } catch (e) { s.getTracks().forEach((t) => t.stop()); throw e; }
  const t0 = Date.now(); me.now = () => (me.over ? me.stopped : (me.stopped = (Date.now() - t0) / 1000));
  me.streams.push(s); s.getAudioTracks()[0].onended = () => { if (live === me) finish(); };
  startEars(s.getAudioTracks()[0], () => snap(v), () => area(v)); eachTick(me, () => true); drawPast();
}
async function playFile(file, h) {
  const v = el("video", { controls: true, playsInline: true, src: URL.createObjectURL(file) }), me = await opening(v, "재생을 누르면 듣기 시작합니다.", { ...h, video: "" });
  me.now = () => v.currentTime; me.length = () => (Number.isFinite(v.duration) ? v.duration : 0); me.seek = (t) => { back(me); v.currentTime = t; v.play().catch(() => {}); };
  let on = false;
  v.onplaying = () => {
    if (on || live !== me) return;
    const s = (v.captureStream || v.mozCaptureStream)?.call(v), t = s?.getAudioTracks()[0];
    if (!t) return fail(new Error("이 영상에는 소리가 없거나 소리를 꺼낼 수 없어요."));
    on = true; me.streams.push(s); $("#now").textContent = "듣고 있습니다.";
    try { startEars(t, () => snap(v), () => area(v)); } catch (e) { fail(e); }
  };
  v.onended = () => setTimeout(() => { if (live === me) finish(); }, 1500);
  v.onerror = () => fail(new Error("이 영상은 재생할 수 없어요. mp4 파일로 바꿔서 넣어 주세요."));
  eachTick(me, () => !v.paused); drawPast(); v.play().catch(() => {});
}
function back(me) { if (me.over) { $("#end").hidden = true; $("#next").replaceChildren(); view("play"); $("#reelbox").hidden = false; $("#now").textContent = "다시 보는 중입니다. 새로 들으려면 처음 화면에서 링크를 다시 넣어 주세요."; $("#caption").hidden = false; } }
async function addPast(me) {                          // 영상을 보다가 작년 회의록을 넣으면 그때부터 견줍니다
  const d = await post(`live/${me.sid}/past`); if (live !== me) return;
  Object.assign(me, { prev: d.prev, past: d.past, memory: d.memory, me: d.me }); d.late.forEach(apply); drawPast();
  dots($("#sface"), size(d.memory), 1); $("#smem").textContent = counted(d.memory); senior(`${d.prev}년 답변 ${d.past.length}개를 읽었어요. 지금부터 같은 이야기가 나오면 알려 드릴게요.`);
}
function finishAny(me) {
  const said = me.log.filter((r) => r.label), weak = said.filter((r) => ["조건부 검토", "회피"].includes(r.label));
  const report = el("button", { type: "button", className: "primary gold", onclick: () => showReport(me.agency, me.year).catch(fail) }, "모니터 보고서 쓰기");
  return { report, said, weak, any: !!$("#heard").children.length };
}
