// 실시간 모드: 영상 소리를 글자로 바꾸고, 들리는 즉시 판정해 작년 답변과 대조합니다.
const Recog = window.SpeechRecognition || window.webkitSpeechRecognition;
const hall = new Hall($("#hall"));
const view = (v) => { document.body.dataset.view = v; hall.fit(); };
const TONE = { 약속: "158,212,180", 조건부: "232,205,150", 회피: "230,163,160", 진전: "166,200,236" };
let live = null;      // { sid, prev, past, results, rec, streams, ... }

/* ---------- 작년 답변: 영상 아래 한 줄 ---------- */
const PART = 100000;                                // 영상이 여러 개인 국감: 둘째 영상의 시각
const clock = (t) => t === null || t === undefined ? "" : t >= PART ? `${Math.floor(t / PART) + 1}번 영상 ${clock(t % PART)}` : [Math.floor(t / 3600), Math.floor(t / 60) % 60, Math.floor(t) % 60].map((n, i) => (i ? String(n).padStart(2, "0") : n)).join(":").replace(/^0:/, "");
function drawPast() {
  const me = live, likes = me.me?.likes || [], first = (p) => likes.includes(p.id), row = (p) => me.log.find((r) => r.past_id === p.id && r.status);
  const pins = me.reel && me.spots;
  $("#clips").hidden = (!me.past.length && (!me.any || me.kind !== "국정감사")) || me.over || !!pins;
  if (pins) return drawPins(me, first, row);
  if (!me.past.length) {
    if (me.any && !me.over) $("#clips").replaceChildren(el("p", {}, "작년 회의록을 넣으면 지금부터 작년 답변과 비교합니다."), pastOffer(() => me.agency, () => me.year, () => addPast(me)));
    return;
  }
  const hot = (p) => 4 * (me.cur === p.id) + 3 * !!me.results[p.id] + 2 * first(p) + !!me.spots?.[p.topic], list = [...me.past].sort((a, b) => hot(b) - hot(a));
  $("#clips").replaceChildren(el("p", {}, `${me.prev}년에 한 답변 ${me.past.length}개입니다. ${me.spots ? "시각이 있는 것을 누르면 올해 그 이야기가 나오는 자리로 갑니다." : "같은 이야기가 나오면 켜집니다."}`),
    ...list.slice(0, 14).map((p) => {
      const s = me.results[p.id], at = me.spots?.[p.topic], cls = s ? (s === "진전 있음" ? "moved" : "same") : me.cur === p.id ? "talking" : "";
      return el(at ? "button" : "span", { className: "past " + cls, ...(at ? { type: "button", onclick: () => me.seek(at) } : {}) },
        p.topic, el("i", {}, s ? (s === "진전 있음" ? "나아간 답변" : row(p) && row(p).label !== p.label ? `지금은 ${row(p).label}` : "올해도 비슷한 답변") : me.cur === p.id ? "지금 이야기하는 중" : first(p) ? "궁금한 문제" : at ? clock(at) : ""));
    }), list.length > 14 ? el("span", { className: "past" }, `그 밖에 ${list.length - 14}개`) : "");
}

// 실제 국감에서는 작년 답변을 타임라인 위에 꽂아 둡니다
function drawPins(me, first, row) {
  const at = (p) => me.spots[p.topic], here = me.past.filter(at), none = me.past.length - here.length;
  me.reel.pin(here.map((p) => { const s = me.results[p.id]; return { topic: p.topic, at: at(p), state: s ? (s === "진전 있음" ? "moved" : "same") : me.cur === p.id ? "talking" : "",
    text: s ? (s === "진전 있음" ? "나아간 답변" : row(p) && row(p).label !== p.label ? `지금은 ${row(p).label}` : "올해도 비슷한 답변") : first(p) ? "궁금한 문제" : "" }; }));
  me.reel.dots(me.log);
  $("#reelnone").textContent = `${me.prev}년 답변 ${me.past.length}개 가운데 ${here.length}개는 올해 다시 나옵니다. ${none}개는 나온 자리를 찾지 못했습니다.`;
}
// 지금 누가 몇 번째 질의를 얼마나 하고 있는지
function nowAsking(me, t) {
  const b = me.reel.move(t); seeNow(me, b, t);
  $("#reelwho").textContent = b ? asking1(b, me.kind) : "진행"; $("#reeltime").textContent = b ? spoke(Math.max(0, t - b.at)) : ""; $("#reelclock").textContent = dayClock(t);
}

/* ---------- 보면서 체크하기: 답변이 나올 때마다 한 줄, 사람은 한 번 누르기 ---------- */
const LABELS = ["약속", "조건부 검토", "회피", "진전 있음", "단순 설명"];
const YEAR = () => new Date().getFullYear();
const acted = (r) => r.id > 0;
function count(me = live) {
  const all = me.log.length, done = me.log.filter(acted).length;
  $("#ltitle").textContent = me.over ? `체크한 것 ${done}개` : "보면서 체크하기";
  const cp = el("button", { type: "button", className: "link", onclick: () => copy(sheet(me), cp) }, "체크한 것 복사하기");
  $("#lcount").replaceChildren(...(me.over ? [done ? cp : "누른 것이 없습니다."] : [all ? `나온 답변 ${me.log.filter((r) => r.label).length}개, 체크 ${done}개` : "질의와 답변이 나오면 여기에 한 줄씩 뜹니다. 맞는지 바로 눌러 주세요."]));
  $("#checks").classList.toggle("done", !!me.over);
}
const sheet = (me) => [`${me.year || YEAR()}년 ${me.agency || ""} ${me.kind || "국정감사"} 영상에서 체크한 것`.replace("  ", " "),
  ...me.log.filter(acted).sort((a, b) => (a.at ?? 0) - (b.at ?? 0)).map((r) => [clock(r.at), r.label ? `[${r.label}]` : "[직접 체크]", `“${r.text}”`, r.memo ? `메모: ${r.memo}` : ""].filter(Boolean).join(" "))].join("\n");
async function keep(me, r, ok, other = false) {                   // 누르는 순간 저장합니다. 선배의 기억도 하나 늘어납니다
  const fresh = !acted(r), was = r.was || r.label;
  r.ok = ok; r.was = was; r.open = false;
  const d = await post(`live/${me.sid}/check`, { id: r.id, seg: r.seg, at: r.at ?? null, text: r.text, was, label: r.label || "", ok, other, memo: r.memo, year: me.year || YEAR() });
  r.id = d.id;
  if (other) { delete me.results[r.past_id]; r.past_id = r.status = null; me.cur = null; $("#verdict").hidden = true; senior("고쳐 주셔서 고마워요. 작년 답변과는 비교하지 않을게요."); }
  if (ok !== null && r.past_id) { r.status = d.status; if (d.status) me.results[r.past_id] = d.status; else delete me.results[r.past_id]; }
  me.reel?.dots(me.log);
  if (fresh && live === me && me.memory) { me.memory.checks += 1; dots($("#sface"), size(me.memory), 1); $("#smem").textContent = counted(me.memory); }
  if (live === me) { r.draw(); count(me); drawPast(); }
}
function addRow(r, me = live) {
  const li = el("li"), guard = (job) => () => job().catch(fail);
  r.draw = () => {
    const p = r.past_id && r.status && me.past.find((x) => x.id === r.past_id);
    li.className = (r.label ? `v-${word(r.label)} t-${word(r.label)}` : "own") + (acted(r) ? " acted" : "");
    const fix = (l) => guard(async () => {
      if (l === r.was) { r.label = l; return keep(me, r, true); }
      r.was = r.was || r.label; r.label = l;
      await keep(me, r, false);
      if (live === me) { $("#verdict").hidden = true; senior(`고쳐 주셔서 고마워요. 같은 말이 또 나오면 ‘${l}’${josa(l) === "이" ? "으" : ""}로 볼게요.`); }
    });
    const memo = !r.label && el("input", { value: r.memo || "", maxLength: 120, placeholder: "메모 적기", ariaLabel: "메모", oninput: () => { r.memo = memo.value; }, onchange: guard(() => keep(me, r, null)),
      onkeydown: (e) => { if (e.key === "Enter" && !e.isComposing) memo.blur(); } });
    li.replaceChildren(el("p", { className: "at" }, r.at !== null && r.at !== undefined ? (me.seek ? el("button", { type: "button", title: "이 자리 다시 보기", onclick: () => me.seek(Math.max(0, r.at - 3)) }, stamp(me, r.at)) : stamp(me, r.at)) : "",
        r.label ? el("span", {}, r.label) : "직접 체크", r.ok === false ? el("em", {}, "내가 고침") : ""),
      el("b", {}, r.text), p ? el("p", { className: "with" }, `${p.topic}. ${title(p, r)}`) : "",
      r.open ? el("div", { className: "pick" }, el("p", {}, "어떻게 들렸나요?"), ...LABELS.filter((l) => l !== r.label).map((l) => el("button", { type: "button", onclick: fix(l) }, l)),
        p ? el("button", { type: "button", onclick: guard(() => keep(me, r, false, true)) }, "작년과 다른 이야기") : "")
        : r.label ? el("div", { className: "tap" }, el("button", { type: "button", ariaPressed: String(r.ok === true), onclick: guard(() => keep(me, r, true)) }, "맞아요"),
          el("button", { type: "button", ariaPressed: String(r.ok === false), onclick: () => { r.open = true; r.draw(); } }, "달라요")) : memo);
  };
  r.node = li; r.draw(); me.log.unshift(r); $("#log").prepend(li); count(me);
  return r;
}
// 아무 때나 누르는 체크: 지금 나오는 말을 시각과 함께 적어 둡니다
async function mark() {
  const me = live, quickly = me?.roughNow && Date.now() - me.roughNow.when < 4000 ? me.roughNow : null, text = quickly?.text || me?.text;      // 방금 들린 말이면 그 자리를 잡아 두고, AI가 적은 글로 몇 초 뒤 바꿉니다
  if (!me || me.over) return;
  if (!text) throw new Error("아직 들은 말이 없어요. 말이 나오면 눌러 주세요.");
  const same = me.log.find((r) => flat(text).includes(flat(r.text)) && (r.at === null || r.at === undefined || Math.abs(r.at - me.now()) < 40));
  if (same) return same.label ? keep(me, same, true) : same.node.querySelector("input")?.focus();
  const r = addRow({ text, at: quickly?.at ?? me.textAt ?? me.now?.() ?? null, ok: null, memo: "" });
  if (quickly) r.rough = true;
  await keep(me, r, null);
  r.node.querySelector("input")?.focus({ preventScroll: true });
}

/* ---------- 현장 기록: 회의장에서 본 것을 한 번 눌러 적습니다 ---------- */
function drawScenes() {
  const me = live, box = $("#scenes"); box.hidden = !(me.year && me.agency && (me.any || me.agency !== SAMPLE)); if (box.hidden) return;
  box.replaceChildren(el("span", {}, "회의장에서 본 것"), ...Object.entries(state.scenes || {}).map(([k, name]) => el("button", { type: "button", onclick: () => scene(k).catch(fail) }, name)));
}
async function scene(kind) {
  const me = live; if (!me || me.over) return;
  const t = me.now?.() ?? null, near = me.blocks?.at(-1), who = me.reel?.on?.who || (near && t !== null && t - near.end < 90 ? near.who : ""), d = await post(`live/${me.sid}/scene`, { at: t, year: me.year, kind, who });
  if (live !== me) return;
  const memo = el("input", { maxLength: 200, placeholder: "메모 적기", ariaLabel: "메모", onchange: () => post(`scene/${d.id}`, { memo: memo.value }).catch(fail), onkeydown: (e) => { if (e.key === "Enter" && !e.isComposing) memo.blur(); } });
  const li = el("li", { className: "own acted scene" }, el("p", { className: "at" }, me.seek ? el("button", { type: "button", onclick: () => me.seek(Math.max(0, t - 3)) }, stamp(me, t)) : stamp(me, t), "회의장에서 본 것", el("button", { type: "button", className: "undo", onclick: async () => { try { await api(`scene/${d.id}`, { method: "DELETE" }); li.remove(); } catch (e) { fail(e); } } }, "지우기")), el("b", {}, d.name + (who ? `, ${short(who)} 질의 중` : "")), memo);
  $("#log").prepend(li);
}

/* ---------- 영상 위 판정 ---------- */
let hideTimer;
const title = (p, ev) => ev.status === "진전 있음" ? "작년보다 진전" : ev.same_q === false ? "질문은 다르지만 비슷한 답변" : p.label === ev.label ? (ev.same_q ? "작년에도 같은 답변" : "작년에도 비슷한 답변") : `작년엔 ${p.label}, 지금은 ${ev.label}`;
function pop(label, ev) {
  const p = ev && ev.status && live.past.find((x) => x.id === ev.past_id), box = $("#verdict");
  const key = label + (p ? p.id + ev.status + ev.same_q : "");
  if (live.shown === key && !box.hidden) return;
  const tone = p && ev.status === "진전 있음" ? "진전" : word(label);
  if (box.hidden || !p) hall.ring(TONE[tone] || TONE.조건부, 1);
  live.shown = key;
  box.className = "verdict t-" + tone + (p ? "" : " small");
  box.replaceChildren(el("strong", {}, p ? title(p, ev) : label), p ? el("dl", {},
    el("div", {}, el("dt", {}, `${live.prev}년, ${p.label}`), el("dd", {}, `“${p.quote || p.answer}”`)),
    el("div", {}, el("dt", {}, `지금, ${label}`), el("dd", {}, `“${ev.quote}”`))) : "", p && ev.changed ? el("p", { className: "vby" }, ev.changed) : "");
  box.hidden = true; void box.offsetWidth; box.hidden = false;
  clearTimeout(hideTimer); hideTimer = setTimeout(() => { box.hidden = true; }, p ? 10000 : 3500);
}
// 화면에서 먼저 낱말로 찾아 바로 표시합니다. 서버의 확인은 곧 뒤따라옵니다.
function quick(text) {
  const t = flat(text);
  for (const label of ["진전 있음", "약속", "조건부 검토", "회피"])
    for (const w of state.signals[label] || []) if (w && t.includes(flat(w))) return { label, w };
  return null;
}
function caption(text, who, all = text) {
  live.text = all;                                   // 체크를 누르면 이 말이 적힙니다
  const q = who === "member" || who === "chair" ? null : quick(text);
  if (!who && q) hall.target = 1;
  markInto($("#now"), text.length > 110 ? "… " + text.slice(-110) : text, q && q.w, q && q.label);
  return q;
}

/* ---------- 들은 말 처리 ---------- */
function apply(ev) {
  if (!live || !ev || live.over) return;
  if (ev.type === "topic") { live.cur = ev.past_id; live.moves = live.moves || 1; }
  if (ev.say) senior(ev.say);
  if (ev.taught) taught(ev.taught);
  if (ev.taught || ev.say) whisper(ev.taught || ev.say);
  if (ev.watch) watched(ev.watch, { at: ev.at ?? live.textAt, text: ev.text || live.text, name: ev.name ?? live.textWho });
  if (ev.gloss) gloss(ev.gloss);
  if (ev.type === "answer") {
    const before = live.segs[ev.seg] || {};
    live.segs[ev.seg] = ev;
    if (before.label !== ev.label || before.past_id !== ev.past_id || before.status !== ev.status || ev.past_id && (before.same_q ?? null) !== (ev.same_q ?? null)) pop(ev.label, ev);
    live.popped = null;
    live.cur = ev.past_id;
    if (before.past_id && before.past_id !== ev.past_id) delete live.results[before.past_id];
    if (ev.past_id && ev.status) live.results[ev.past_id] = ev.status;
    const got = { seg: ev.seg, text: ev.quote, label: ev.label, past_id: ev.past_id, status: ev.status, at: ev.at ?? live.log.find((r) => r.seg === ev.seg)?.at ?? null };
    const row = live.log.find((r) => r.seg === ev.seg) || live.log.find((r) => !r.label && flat(r.text) === flat(ev.quote));     // 먼저 눌러 둔 말이면 거기에 판정을 붙입니다
    if (!row) addRow(got); else if (row.ok !== false) { Object.assign(row, got); row.draw(); count(); }
  }
  drawPast();
}
function hear(text, who = null, at = live.now?.() ?? null, span = null) {
  const me = live, name = me.textWho || "", plates = me.eyes?.plates() || [];
  if (at !== null) at = Math.round(at * 10) / 10;
  caption(text, who);
  me.queue = me.queue.then(async () => {
    if (live !== me || me.over) return;
    if (me.any && !me.ears) {                                  // 어떤 영상이든, 키 없이: 말한 사람까지 적습니다
      const [from, sec] = span || [Math.max(0, at - 4), 4], d = await post(`live/${me.sid}/words`, { text, at: from, sec, plates, screen: me.eyes?.sign || "" });
      if (live === me) took(me, d);
      return;
    }
    const ev = await post(`live/${me.sid}/hear`, { text, who, at, year: me.year, name });
    if (live !== me) return;
    apply(ev);
    if (state.ai && who !== "member" && who !== "chair" && text.length >= 8 && ev.n !== undefined)
      post(`live/${me.sid}/think`, { n: ev.n }).then((d) => { if (live === me) apply(d.event); })
        .catch(() => { if (live === me && !me.rest) { me.rest = true; gloss({ word: "AI가 잠깐 쉬고 있어요.", means: "낱말로 계속 들을게요." }); } });     // 한도에 걸려도 시연은 멈추지 않습니다
  }).catch(fail);
  return me.queue;
}

/* ---------- 음성 인식 ---------- */
function recognize(track, only = false) {                // only: 화면에 글자만 먼저 보여 줍니다. 판정은 AI가 받아 적은 말로 합니다
  if (!Recog) throw new Error("이 브라우저는 음성 인식을 못 해요. 크롬이나 엣지에서 열어 주세요.");
  const me = live, r = new Recog();
  Object.assign(r, { lang: "ko-KR", continuous: true, interimResults: true });
  // 한 사람이 쉬지 않고 말하면 크롬이 일 분 넘게 말을 끝맺지 않습니다. 그래서 끝맺지 않은 낱말도 앞에서부터 적습니다. held.n 은 그중 이미 적은 낱말 수입니다
  let wait = 150, held = { n: 0, words: [] };
  const live2 = () => live === me && me.any && !me.ears && !only;
  const put = (words) => { const t = words.join(" ").trim(), z = me.now?.() ?? 0, a = Math.min(me.since ?? z, z); me.since = null; if (t) hear(t, null, undefined, me.now ? [a, Math.max(1, z - a)] : null); };
  const rest = () => { if (live2()) put(held.words.slice(held.n)); held = { n: 0, words: [] }; };      // 인식이 끊기면 듣던 말까지는 적습니다
  r.onresult = (e) => {
    wait = 150; if (me.ad || me.early) return;
    let interim = "";
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const t = e.results[i][0].transcript.trim(), z1 = me.now?.() ?? 0;
      if (only && e.results[i].isFinal) { if (t) { (me.rough ||= []).push({ a: Math.min(me.roughAt ?? z1 - 4, z1), z: z1, text: t }); if (me.rough.length > 40) me.rough.shift(); } me.roughAt = null; } else if (only) me.roughAt ??= Math.max(0, z1 - 1);      // AI가 놓친 몇 초를 메울 때 씁니다
      if (e.results[i].isFinal && !only) { const w = t.split(/\s+/); put(w.slice(held.n)); held.n = Math.max(0, held.n - w.length); held.words = []; } else if (!live2() && (!only || i >= e.results.length - 2)) interim += t + " ";
    }
    if (live2()) {                                         // 크롬은 끝맺지 않은 말을 여러 조각으로 나눠 주기도 합니다. 조각을 모두 이어 한 줄로 봅니다
      const w = [...e.results].filter((x) => !x.isFinal).map((x) => x[0].transcript.trim()).join(" ").split(/\s+/).filter(Boolean); held.words = w;
      if (w.length - held.n > 34) { let k = w.length - 8; for (let j = k; j > held.n + 14; j--) if (/(?:다|까|요|죠|고요)[.?]?$/.test(w[j - 1])) { k = j; break; } put(w.slice(held.n, k)); held.n = k; }
      interim = w.slice(held.n).join(" ");
    }
    if (interim.trim()) {
      if (!only) me.since ??= Math.max(0, (me.now?.() ?? 0) - 1);
      if (only) {                                          // 크롬이 들리는 대로 적은 글은 틀릴 수 있어 작게만 보여 줍니다. 큰 글은 AI가 뜻을 보고 적은 것입니다
        me.roughNow = { text: interim.trim(), at: me.now?.() ?? 0, when: Date.now() };
        $("#rough").replaceChildren(el("i", {}, "듣는 중"), interim.trim().slice(-60)); $("#rough").hidden = false; clearTimeout(me.hide1); me.hide1 = setTimeout(() => { $("#rough").hidden = true; }, 6000);
        return;
      }
      me.fresh = Date.now(); const q = caption(interim.trim());
      if (!hall.target) hall.speak("agency");
      clearTimeout(me.hush); me.hush = setTimeout(() => hall.speak(null), 1600);
      if (q && !me.popped && !me.over) { me.popped = q.label; pop(q.label); }      // 말이 끝나기 전에 먼저 띄웁니다
    }
  };
  r.onerror = (e) => {
    if (["no-speech", "aborted"].includes(e.error)) return;
    if (e.error === "network") { wait = navigator.onLine ? 300 : 3000; if (!only && !navigator.onLine) $("#now").textContent = "인터넷이 끊겼어요. 이어지면 저절로 다시 듣습니다."; return; }
    me.dead = true;
    if (only) return;
    fail(new Error({ "not-allowed": "마이크나 소리를 쓰도록 허용해 주세요.", network: "음성 인식에는 인터넷이 필요해요. 연결을 확인해 주세요.",
      "audio-capture": "소리를 가져오지 못했어요. 다시 시작해 주세요.", "language-not-supported": "이 브라우저는 한국어 음성 인식을 지원하지 않아요. 크롬에서 열어 주세요." }[e.error] || `음성 인식이 멈췄어요. (${e.error})`));
  };
  const go = () => { try { track ? r.start(track) : r.start(); } catch (e) { me.dead = true; if (!only) fail(new Error("이 브라우저는 영상 소리를 바로 듣지 못해요. 크롬을 최신으로 올리거나 '다른 방법'에서 '마이크로 듣기'를 눌러 주세요.")); } };
  // 브라우저가 한동안 듣고 나면 스스로 멈추므로 다시 켭니다
  r.onend = () => { rest(); if (me.rec === r && live === me && !me.over && !me.dead && (!track || track.readyState === "live")) setTimeout(() => { if (me.rec === r && live === me && !me.over) go(); }, wait); };
  me.rec = r;
  go();
}

/* ---------- 시작과 끝 ---------- */
async function begin(node, hint, real = !!node, h = null) {          // node 가 없으면 영상 대신 의석을 보여 줍니다
  let [agency, prev] = ($("#base").value || "|0").split("|");
  if (real && agency === SAMPLE) [agency, prev] = ["", 0];      // 실제 영상을 지어낸 예시와 비교하지 않습니다
  const d = await post("live/start", { ...(h ? { hearing: true, agency: h.agency, year: h.year, video: h.video, title: h.title, committee: h.committee, marks: h.marks } : { agency, prev: Number(prev) }), me: mine("me"), name: mine("name") });
  live = { ...d, eyes: null, results: {}, segs: [], cur: null, streams: [], queue: Promise.resolve(), popped: null, over: false, log: [], text: "", did: new Set() };
  $("#log").replaceChildren(); $("#says").textContent = ""; $("#rough").hidden = true;
  fail();
  for (const id of ["box", "today", "end", "verdict", "listen", "who", "mode", "records", "answer", "reelbox", "heardbox"]) $("#" + id).hidden = true;
  $("#listen").classList.remove("lead");
  $("#media").replaceChildren(node || ""); $("#media").hidden = !node; $("#hall").hidden = !!node;
  $("#words").hidden = !!node; (node ? $(".now") : $("#words")).append($("#now")); $(".now").append($("#rough"));
  $("#caption").hidden = false; $("#mark").hidden = false; $("#now").textContent = hint;
  tvStop(); view("play"); scrollTo(0, 0);
  drawScenes();
  meet(d); drawWhisper();
  watchOpen = 0; drawPast(); count(); drawWatch();
}
function quiet() {
  if (!live) return;
  duoOff();
  if (!live.over) live.keepSaw?.();
  live.over = true;
  clearInterval(live.timer);
  try { live.player?.pauseVideo(); } catch {}
  try { live.rec?.abort(); } catch {}
  live.ears?.close(); live.trial?.close(); live.eyes?.close();
  live.streams.forEach((s) => s.getTracks().forEach((t) => t.stop()));
  window.speechSynthesis?.cancel();
  clearTimeout(hideTimer); clearTimeout(live.hush); hall.speak(null);
}
async function finish() {
  if (!live || live.over) return;
  const me = live;
  if (me.ears) { $("#stop").disabled = true; $("#now").textContent = "마지막 말까지 받아 적는 중입니다."; try { me.player?.pauseVideo?.(); } catch {} document.querySelector("#media video")?.pause(); await me.ears.end(); me.ears = null; $("#stop").disabled = false; }
  seeLast(me); $("#stop").disabled = true; $("#now").textContent = "마무리하는 중입니다.";
  await Promise.race([Promise.all([me.queue, me.reads]), sleep(9000)]); $("#stop").disabled = false;      // AI가 느려도 오래 세워 두지 않습니다
  if (live !== me) return;
  quiet();
  me.cur = null; drawPast(); count(me);
  document.querySelector("#media video")?.pause();
  for (const id of ["verdict", "ping", "caption", "words", "who", "clips", "scenes", "rough"]) $("#" + id).hidden = true;
  if (me.real) return finishReal(me);
  if (me.any && me.year) post(`live/${me.sid}/keep`).then(refresh).catch(() => {});           // 내년에 비교할 수 있게 저절로 남깁니다
  const done = me.any && finishAny(me);
  if (me.any) $("#reelbox").hidden = true;
  if (me.past.length) {                    // 선배가 확인할 질문을 적어 주고, 봉사자는 한마디를 남깁니다
    const yr = me.year || YEAR(), d = await api(`live/${me.sid}/todo?year=${yr}`);
    if (live !== me) return;
    wrapUp(d, { agency: me.agency, year: yr, extra: [...(done?.any ? [done.report] : []), me.segs.length && !me.any ? saver(me) : "", me.any ? learnMore() : "", el("button", { type: "button", onclick: home }, "처음으로"), me.sampleNote ? el("span", {}, me.sampleNote) : ""] });
    $("#end").hidden = false; view("end");
    return;
  }
  const said = me.segs.filter(Boolean), weak = said.filter((s) => s.label === "조건부 검토" || s.label === "회피");
  $("#end").replaceChildren(
    el("h2", {}, said.length ? `답변 ${said.length}개 중 ${weak.length}개는 조건부 검토나 회피였습니다` : "기관의 답변이 아직 나오지 않았습니다"),
    el("ul", {}, ...weak.slice(0, 5).map((s) => el("li", {}, s.quote))),
    el("div", { className: "row" }, done?.any ? done.report : "", me.any ? learnMore() : me.segs.length ? saver(me) : el("span", {}, "저장할 답변이 없습니다."), el("button", { type: "button", onclick: home }, "처음으로")));
  $("#end").hidden = false; view("end");
  if (done?.any) await showReport(me.agency, me.year);      // 더 할 일이 없으니 보고서를 바로 펴 놓습니다
}
const learnMore = () => el("button", { type: "button", onclick: () => { $("#know").showModal(); openKnow("grow").catch(kerr); } }, "새로 배울 것 찾기");
// 영상 기록 저장. 저장하면 에이전트가 처음부터 다시 확인합니다.
function saver(me) {
  const year = el("input", { value: me.year || YEAR(), inputMode: "numeric", ariaLabel: "영상 연도" }), org = el("input", { className: "wide", placeholder: "예: 법무부", ariaLabel: "기관 이름" });
  const save = el("button", { type: "button", className: me.past.length ? "" : "primary", onclick: async () => {
    save.disabled = true;
    try { fail(); const j = await post(`live/${me.sid}/save`, { year: Number(year.value), agency: org.value }); const r = await watch(j.job); await refresh(); await showRecord(r.agency, r.year); }
    catch (e) { fail(e); }
    save.disabled = false;
  } }, "기록으로 저장하기");
  return el("span", { className: "saver" }, save, me.agency ? "" : el("label", {}, org, " 국감"), el("label", {}, year, "년 영상"));
}
// 첫 화면에서 나를 알아봅니다
function greet() {
  if (mine("hello") === "반가워요.") { mine("me", ""); mine("hello", ""); }          // 예전 버전이 인사만 하고 넘긴 말
  const used = state.thanks?.used, back = used ? `${mine("name")} 님, 또 오셨네요. 남겨 주신 말을 제가 ${used}번 썼어요. ` : "";
  const hello = back ? back + mine("hello").replace(/^(처음이시군요\. 어려운 말이 나오면 제가 바로 풀어 드릴게요\.|반가워요\.)\s*/, "") : mine("hello");
  const eg = (t) => el("button", { type: "button", onclick: () => { $("#text").value = t; $("#box").requestSubmit(); } }, t);
  $("#hi").replaceChildren(...(hello ? [hello, " ", el("button", { type: "button", onclick: () => { mine("me", ""); mine("hello", ""); greet(); $("#text").focus(); } }, "소개 다시 하기")] : ["이렇게 적어 보세요", eg("2026년 기재위 국감"), eg("국민연금공단 국감"), eg("처음 왔고 재난 문제가 궁금해요")]));
  $("#hi").classList.toggle("eg", !hello);
  $("#hi").hidden = false;
}
function home() {
  const was = live?.any; quiet(); live = null; if (was) refresh().catch(() => {});                  // 듣다가 나가도 하던 일에 바로 보입니다
  $("#media").replaceChildren(); $("#next").replaceChildren(); $("#log").replaceChildren();
  for (const id of ["scenes", "media", "end", "verdict", "ping", "caption", "words", "who", "clips", "reelbox", "heardbox", "report", "plan", "records", "answer", "nowcard"]) $("#" + id).hidden = true;
  $("#box").classList.remove("finding", "planning"); searching++;
  $("#box .ways").hidden = false;
  for (const id of ["box", "mode", "hall", "today"]) $("#" + id).hidden = false;
  view("home"); $("#text").value = "";
  greet(); drawWatch(); tvPlay();
}

/* ---------- 소리 듣기. 유튜브, 파일, 다른 탭은 ears.js 에 있습니다 ---------- */
async function tabSound(opt) {                             // 탭의 소리와 화면을 쓰도록 사람이 허용합니다
  if (!CAN_HEAR) throw new Error("이 브라우저는 영상 소리를 앱에 넘겨주지 못해요. 컴퓨터의 크롬이나 엣지에서 열어 주세요.");
  let s;
  try { s = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: { suppressLocalAudioPlayback: false }, ...opt }); }
  catch { throw new Error("소리를 들을 탭을 허용하지 않았어요. 다시 눌러서 허용해 주세요."); }
  if (!s.getAudioTracks()[0]) { s.getTracks().forEach((x) => x.stop()); throw new Error("소리가 빠졌어요. 창에서 '탭 오디오도 공유'를 켜 주세요."); }
  return s;
}
async function capture(opt) {
  const me = live, s = await tabSound(opt), t = s.getAudioTracks()[0];
  if (live !== me || !me) return s.getTracks().forEach((x) => x.stop());
  me.streams.push(s);
  t.onended = () => finish();
  recognize(t);
}
async function playMic() {
  if (!Recog) throw new Error("이 브라우저는 음성 인식을 못 해요. 크롬이나 엣지에서 열어 주세요.");
  await begin(null, "듣고 있습니다. 기관장이 되어 답변해 보세요.");
  live.bymic = true; drawWhisper();                    // 마이크로 들을 때 소리를 내면 그 소리를 다시 듣게 됩니다
  recognize();
}

/* ---------- 실제 기상청 국감: 누르면 영상이 바로 나옵니다 ---------- */
// 작년(2025) 답변은 회의록에서 미리 정리해 두었습니다. 올해(2026) 말은 국회 회의록 전체를 영상 시각에 맞춰 두어,
// 영상을 어디로 옮겨도 그 자리의 말을 듣습니다. 판정과 대조는 말이 나오는 그 자리에서 합니다.
// '소리로 직접 듣기'를 누르면 회의록 대신 실제 소리를 인식합니다.
let ytReady = null;
// 유튜브 자막은 늘 끕니다. 보는 사람의 유튜브에 자막이 켜져 있어도 이 앱의 글만 나오게, 모든 재생기에서 켜질 때마다 끄고 몇 초마다 한 번 더 확인합니다
function plainYT() {
  const Player = YT.Player; if (Player.plain) return;
  const off = (p) => { try { p.unloadModule?.("captions"); p.unloadModule?.("cc"); p.setOption?.("captions", "track", {}); } catch { /* 재생기가 아직 준비되지 않았습니다 */ } };
  YT.Player = function (frame, o = {}) {
    const e = o.events || {}; let t = 0; const soon = (p) => { clearTimeout(t); t = setTimeout(() => off(p), 120); };
    const p = new Player(frame, { ...o, events: { ...e, onReady: (x) => { off(x.target); e.onReady?.(x); }, onApiChange: (x) => { soon(x.target); e.onApiChange?.(x); }, onStateChange: (x) => { if (x.data === 1) { off(x.target); soon(x.target); } e.onStateChange?.(x); } } });
    const watch = setInterval(() => { const f = p.getIframe?.(); if (f && !f.isConnected) return clearInterval(watch); if (p.getPlayerState?.() === 1) off(p); }, 2500);
    return p;
  };
  YT.Player.plain = true;
}
const youtubeApi = () => window.YT?.Player ? Promise.resolve() : ytReady ||= new Promise((ok, no) => {
  const bad = () => no(new Error("유튜브에 연결하지 못했어요. 인터넷을 확인하거나 '다른 방법'에서 '연습용 대본'을 눌러 주세요."));
  window.onYouTubeIframeAPIReady = () => { plainYT(); ok(); };
  document.head.append(el("script", { src: "https://www.youtube.com/iframe_api", onerror: bad }));
  setTimeout(bad, 10000);
}).catch((e) => { ytReady = null; throw e; });
async function playReal(from = 0, skip = "") {
  const [d, lines, reel] = await Promise.all([post("real"), api("real/lines"), api("reel"), youtubeApi()]);
  await refresh(); twice ||= reel.twice;
  $("#base").value = `${d.agency}|${d.prev}`;
  const frame = el("iframe", { allow: "autoplay; encrypted-media; fullscreen", referrerPolicy: "strict-origin-when-cross-origin", title: "2026년 10월 8일 기상청 국정감사" });
  await begin(frame, "영상을 여는 중입니다.");
  const me = live, likes = me.me?.likes || [];
  const fav = me.past.find((p) => likes.includes(p.id) && d.spots[p.topic]);                     // 궁금하다고 한 문제가 올해 영상에 나오면 거기부터
  const first = Math.floor(from || d.spots[fav?.topic || d.start]);
  Object.assign(me, { skip, real: d, year: d.year, spots: d.spots, byCaption: true, moves: 0, fed: 0, last: null, goal: first, goalAt: Date.now() });
  frame.src = `https://www.youtube.com/embed/${d.video}?enablejsapi=1&autoplay=1&rel=0&playsinline=1&start=${first}&origin=${encodeURIComponent(location.origin)}`;
  const end = (i) => Math.min(lines[i + 1]?.[0] ?? Infinity, lines[i][0] + Math.max(1.2, lines[i][3].length * 0.165 + 0.3));      // 국감장의 말은 한 글자에 0.15초쯤입니다
  me.now = () => me.last ?? first;
  const endOf = (at) => end(lines.findIndex((l) => l[0] === at));
  me.seek = (t) => {
    me.duo?.(false);
    if (me.over) { me.over = false; $("#end").hidden = true; $("#next").replaceChildren(); $("#caption").hidden = $("#reelbox").hidden = false; view("play"); drawPast(); count(me); me.timer = setInterval(tick, 200); }     // 끝낸 뒤에도 다시 봅니다
    Object.assign(me, { goal: t, goalAt: Date.now() }); $("#says").textContent = $("#now").textContent = "";
    me.player?.seekTo?.(t, true); me.player?.playVideo?.();
  };
  $("#reelnow").replaceChildren(el("b", { id: "reelwho" }), el("span", { id: "reeltime" }), el("span", { id: "reelclock" }), el("span", { id: "reelnone" }));
  $("#reelbox").hidden = false; me.reel = new Reel($("#reel"), reel, me.seek);
  me.saw = [first, first]; me.seen = (await api(`report?agency=${encodeURIComponent(d.agency)}&year=${d.year}`)).mine.watched || []; me.reel.watched(me.seen);
  if (live !== me) return;
  me.keepSaw = () => { const [a, z] = me.saw; if (z - a < 2) return; me.seen.push([a, z]); me.reel.watched(me.seen); post("watched", { agency: d.agency, year: d.year, from: a, to: z }).catch(() => {}); me.saw = [z, z]; };
  const moved = (t) => {                              // 처음이거나, 사람이 영상을 옮겼을 때
    me.did.clear();
    me.fed = lines.findIndex((l) => l[0] > t - 2.5);
    if (me.fed < 0) me.fed = lines.length;
    $("#verdict").hidden = true; me.shown = null; me.cur = null; drawPast();
    if (!me.byCaption) return;
    const at = lines[me.fed]?.[0] ?? t;
    me.queue = me.queue.then(async () => { const ev = await post(`live/${me.sid}/jump`, { at }); if (live !== me) return; if (ev.say) apply(ev); else if (me.moves++) senior("여기부터 같이 들을게요."); }).catch(fail);
  };
  const tick = () => {
    if (live !== me || me.over || me.duo || !me.player?.getCurrentTime) return;
    const t = me.player.getCurrentTime();
    if (!t) return;
    if (me.goal !== null) {                           // 옮겨 가는 중
      if (Math.abs(t - me.goal) > 5 && Date.now() - me.goalAt < 9000) return;
      me.goal = null; me.last = me.hold ? t : null; if (me.hold) me.saw = [t, t]; me.hold = false;        // 나란히 보고 돌아온 자리는 옮긴 것이 아닙니다
    }
    if (me.last === null || t < me.last - 1.5 || t > me.last + 7) { me.keepSaw(); me.saw = [t, t]; moved(t); }
    me.last = t; me.saw[1] = t; nowAsking(me, t);
    if (t - me.saw[0] > 15) me.keepSaw();
    if (!me.byCaption) return;
    duoWatch(me, t, endOf);
    if (me.duo) return;
    while (me.fed < lines.length && t >= end(me.fed) - 0.3) { const [at, who, name, text] = lines[me.fed++]; me.textAt = at; me.textWho = name; hear(text, who, at); }
    const l = lines[me.fed];
    if (l && t >= l[0]) {                             // 문장을 통째로 띄우고, 말하는 데까지 한 낱말씩 밝힙니다
      const w = l[3].split(" "), part = (t - l[0] + 0.15) / (end(me.fed) - l[0]), k = Math.max(1, Math.ceil(w.length * Math.min(1, part)));
      $("#says").textContent = l[2]; me.textAt = l[0];
      caption(w.slice(0, k).join(" "), l[1], l[3]);
      if (k < w.length) $("#now").append(el("span", { className: "soon" }, " " + w.slice(k).join(" ").slice(0, 90)));          // 아직 안 한 말은 흐리게 먼저 보여, 문장을 한눈에 읽게 합니다
    }
  };
  new YT.Player(frame, { events: { onReady: (e) => { if (live === me) { me.player = e.target; e.target.playVideo(); $("#now").textContent = "화면이 멈춰 있으면 영상을 한 번 눌러 주세요."; } },
    onError: () => fail(new Error("이 영상을 재생하지 못했어요. 인터넷 연결을 확인해 주세요.")) } });
  $("#listen").textContent = "소리로 직접 듣기"; $("#listen").hidden = !Recog || !CAN_HEAR;
  $("#listen").title = "지금은 국회 회의록을 영상 시각에 맞춰 듣습니다. 누르면 영상 소리를 직접 듣습니다.";
  $("#listen").onclick = async () => {
    if ($("#listen").disabled) return; $("#listen").disabled = true;
    try { fail(); await capture({ preferCurrentTab: true }); me.byCaption = false; me.textAt = null; $("#listen").hidden = true; $("#says").textContent = "소리로 듣는 중"; $("#now").textContent = "듣고 있습니다."; }
    catch (e) { fail(e); } finally { $("#listen").disabled = false; }
  };
  seeLoad(me, d.agency, d.year); drawPast();
  me.timer = setInterval(tick, 200);
}
async function finishReal(me) {
  const d = me.real, t = await api(`live/${me.sid}/todo?year=${d.year}`);
  if (live !== me) return;
  $("#reelbox").hidden = true;
  wrapUp(t, { agency: d.agency, year: d.year, extra: [
    el("button", { type: "button", className: "primary gold", onclick: () => showReport(d.agency, d.year).catch(fail) }, "모니터 보고서 쓰기"),
    el("button", { type: "button", onclick: () => showRecord(d.agency, d.year).catch(fail) }, "두 해 회의록 비교 보기"), learnMore(), el("button", { type: "button", onclick: home }, "처음으로"),
    el("span", {}, "질문 초안과 비교는 회의록을 보고 미리 정리한 것입니다.")] });
  $("#end").hidden = false; view("end");
}

/* ---------- 예시 영상 ---------- */
let voice = null;
if (window.speechSynthesis) {
  const pick = () => { const ko = speechSynthesis.getVoices().filter((v) => v.lang.replace("_", "-") === "ko-KR"); voice = ko.find((v) => /Google|Premium|Enhanced/i.test(v.name)) || ko[0] || null; drawWhisper(); };
  pick(); speechSynthesis.addEventListener?.("voiceschanged", pick);
}
function speak(text, who) {
  const reading = sleep(700 + text.length * 82);
  if (!voice) return reading;
  return new Promise((done) => {
    const u = new SpeechSynthesisUtterance(text);
    Object.assign(u, { voice, lang: "ko-KR", rate: 1.15, pitch: who === "member" ? 1.15 : 0.8, onend: done, onerror: () => reading.then(done) });
    speechSynthesis.speak(u);
    sleep(4000 + text.length * 230).then(done);          // 소리가 멈춰도 다음으로 넘어갑니다
  });
}
async function playSample() {
  const d = await post("sample", { live: true });
  if (d.job) { await watch(d.job); }
  await refresh();
  $("#base").value = "가상기상원|2025";
  await begin(null, "");
  const me = live;
  me.year = 2026;
  me.sampleNote = "예시는 지어낸 기관과 대본입니다. 음성 인식 대신 대본을 읽습니다.";
  await sleep(900);
  let n = 0;
  for (const t of d.script) {
    if (live !== me || me.over) return;
    hall.speak(t.kind, ++n);
    $("#who").textContent = t.who; $("#who").hidden = false; $("#verdict").hidden = true;
    const spoken = speak(t.text, t.kind), words = t.text.split(" "), pace = t.text.length * 80 / words.length;
    for (let i = 1; i <= words.length; i++) {              // 말하는 속도에 맞춰 한 낱말씩 나타납니다
      if (live !== me || me.over) return;
      caption(words.slice(0, i).join(" "), t.kind);
      await sleep(pace);
    }
    await spoken;
    if (live !== me || me.over) return;
    await hear(t.text, t.kind);
    hall.speak(null);
    await sleep(t.kind === "agency" ? 4600 : 350);
  }
  if (live === me) finish();
}

/* ---------- 입력창 하나 ---------- */
async function run(job) {
  fail(); $("#answer").hidden = true;
  const btns = document.querySelectorAll("#box button, #box input[type=file], #full, #now2, #real");
  btns.forEach((b) => { b.disabled = true; });
  const slow = setTimeout(() => { if (document.body.classList.contains("warming")) { $("#progress").textContent = "앱을 켜는 중입니다. 처음 한 번만 조금 걸립니다."; $("#progress").hidden = false; } }, 600);
  try { await job(); } catch (e) { fail(e); if (e.need) $("#need").hidden = false; }
  clearTimeout(slow); if (/^앱을 켜는/.test($("#progress").textContent)) $("#progress").hidden = true;
  btns.forEach((b) => { b.disabled = false; });
}
async function submit(file) {
  const f = new FormData();
  if (file) f.append("file", file); else f.append("text", $("#text").value);
  f.append("agency", $("#agency").value); f.append("year", $("#year").value);
  f.append("scope", $("#base").value.split("|")[0]); f.append("base", $("#base").value); f.append("me", mine("me"));
  const d = await api("input", { method: "POST", body: f });
  if (d.kind === "hello") {                  // 한 줄 소개를 기억해 두고, 다음에 와도 이어 갑니다
    mine("me", d.me.line); mine("hello", d.me.hello); $("#text").value = ""; await refresh();
    greet();
    return;
  }
  if (d.kind === "memory") { await refresh(); home(); inherited(d.got); return; }
  if (d.kind === "turns") return listTurns(d);
  if (d.kind === "videos") return tube(d.q || $("#text").value.trim(), "", d);
  if (d.kind === "search") return tube(d.q, "", null, d.say);
  if (d.kind === "answer") {
    $("#text").value = "";
    const more = d.cites.length + d.notes.length + (d.spots || []).length;
    $("#hi").classList.remove("eg"); $("#hi").replaceChildren(el("b", {}, d.answer), d.q ? el("button", { type: "button", onclick: () => run(() => tube(d.q)) }, "유튜브에서 찾기") : ""); $("#hi").hidden = false;                // 선배의 대답은 입력창 바로 아래에
    $("#answer").replaceChildren(el("div", { className: "reply" }, el("p", {}, d.answer), ...replies(d)));
    $("#answer").hidden = !more; if (more) $("#answer").scrollIntoView({ block: "center" });
    return;
  }
  const r = await watch(d.job);
  $("#text").value = $("#agency").value = $("#year").value = ""; $("#need").hidden = true; waiting = null;
  await refresh(); await showRecord(r.agency, r.year);
}
let waiting = null;        // 기관이나 연도를 물어본 회의록 파일
$("#box").onsubmit = (e) => {
  e.preventDefault();
  if (/(^|\s)(AIza|AQ\.|sk-)[\w.-]{16,}/.test($("#text").value)) {          // 키를 잘못 붙여 넣었을 때: 어디로도 보내지 않고 지웁니다
    $("#text").value = "";
    return fail(new Error("비밀 키처럼 보여서 보내지 않고 지웠어요. 여기에는 찾을 국감이나 하고 싶은 말을 적어 주세요."));
  }
  const t = $("#text").value.trim(), y = /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|live\/|embed\/|shorts\/))([\w-]{11})/.exec(t);
  run(() => {
    if (y) {                                   // 링크에 시각이 있으면 거기서 시작합니다 (t=3735 또는 1h2m15s)
      const m = /[?&#](?:t|start)=(?:(\d+)h)?(?:(\d+)m)?(\d+)?s?/.exec(t) || [];
      const at = (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0);
      return y[1] === "NnqpPyK58Ik" ? playReal(at) : plan({ video: y[1], at, go: (h, to) => playYouTube(h, to) });      // 회의록을 맞춰 둔 영상이면 바로 봅니다
    }
    if (/^https?:\/\/\S+$/.test(t)) throw new Error("유튜브가 아닌 사이트는 그 사이트에서 영상을 연 다음 '다른 방법'에서 '다른 탭의 영상 듣기'를 눌러 주세요.");
    if (!t && planned && !$("#plan").hidden) return;
    return submit(t ? null : waiting);
  });
};
$("#text").onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing && !$("#text").value.includes("\n")) { e.preventDefault(); $("#box").requestSubmit(); } };
$("#file").onchange = (e) => {
  const f = e.target.files[0];
  e.target.value = "";
  if (!f) return;
  if (isPhoto(f)) return openMemo(f);
  const video = f.type.startsWith("video/") || /\.(mp4|webm|mov|m4v)$/i.test(f.name);
  if (!video) waiting = f;
  run(() => (video ? plan({ title: f.name.replace(/\.\w+$/, ""), go: (h) => playFile(f, h) }) : submit(f)));
};
$("#real").onclick = () => run(() => playReal());
$("#same").onclick = () => theater().catch(fail);
$("#full").onclick = () => run(async () => { await post("real"); await refresh(); await showReport("기상청", 2026); });
function noReport() {                                  // 아직 본 국감이 없을 때
  quietPlayer(); $("#records").hidden = $("#answer").hidden = true;
  $("#report").replaceChildren(el("div", { className: "nope" }, el("h2", {}, "아직 쓸 보고서가 없습니다"), el("p", {}, "맡은 국감을 하나 보면 질의 시간, 질의 내용, 답변이 여기에 채워집니다."),
    el("p", { className: "row" }, el("button", { type: "button", className: "primary gold", onclick: () => { $("#report").hidden = true; home(); goto1("find"); } }, "맡은 국감 고르기"), el("button", { type: "button", onclick: () => $("#full").click() }, "예시 보고서 보기"))));
  $("#report").hidden = false; view("report"); scrollTo(0, 0);
}
$("#mark").onclick = () => mark().catch(fail);
$("#toreport").onclick = async () => {                 // 보고 있던 국감, 없으면 마지막에 들은 국감
  try { const me = live; if (me && !me.over && (me.real || me.any)) await finish(); await refresh(); const h = me?.any ? me : me?.real ? me.real : mineOnly()[0]; if (h) await showReport(h.agency, h.year); else noReport(); } catch (e) { fail(e); }
};
$("#sample").onclick = () => run(playSample);
$("#tab").onclick = () => run(() => plan({ title: "다른 탭의 영상", go: playTab }));
$("#now2").onclick = () => run(joinLive);
if (!CAN_HEAR) { [["영상 틀기", "받아 적기는 컴퓨터의 크롬이나 엣지에서 됩니다"], ["보이는 대로 누르기", "고성, 자리 비움을 누르면 시각이 같이 적힙니다"], ["보고서 쓰기", "누른 것과 적은 것이 보고서에 들어갑니다"]].forEach(([a, b], i) => $(`.how4 li:nth-child(${i + 2})`).replaceChildren(el("b", {}, a), el("span", {}, b)));
  $("#now2").textContent = "지금 생중계 보기"; $("#tab").hidden = true; if (!PHONE) $("#other").hidden = false; }
$("#copyurl").onclick = async (e) => { const b = e.currentTarget; try { await navigator.clipboard.writeText(location.origin + location.pathname); b.textContent = "복사했습니다"; } catch { b.textContent = location.host + location.pathname; } };
$("#onair").onclick = $("#live1").onclick = $("#tolive").onclick = () => { if (document.body.dataset.view !== "home") home(); run(() => tube("", "live")); };
$("#mic").onclick = () => run(playMic);
$("#more").onclick = () => { const m = $("#moreways"); m.hidden = !m.hidden; $("#more").ariaExpanded = String(!m.hidden); };
$("#stop").onclick = () => finish();
$("#seerule").onclick = () => $("#toknow").click();
$("#seeagent").onclick = () => {                        // 첫 화면으로 가서 에이전트를 실제로 돌립니다
  goto1("twice"); const b = $("#twice .chips button"); if (!b) return;
  $("#twice .twrest").scrollIntoView({ block: "center" }); b.click();
};
$("#toabout").onclick = () => { home(); tvStop(); view("about"); scrollTo(0, 0); };

if (window.WEB) {
  WEB.boot(); document.body.classList.add("warming");
  addEventListener("webready", () => refresh().catch(() => {}));
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").then(() => addEventListener("webready", async () => {
    try {
      const b = await caches.open("audit-1"), home = new URL("./", location).href, all = performance.getEntriesByType("resource").map((r) => r.name).filter((u) => u.startsWith(home) && (/\?v=/.test(u) || /\.woff2$/.test(u)));
      if (!await b.match(home)) await b.add(home);
      for (const u of new Set(all)) if (!await b.match(u)) { const r = await fetch(u, { cache: "force-cache" }); if (r.ok) await b.put(u, r); }
    } catch { /* 저장 공간이 없으면 그냥 씁니다 */ }
  }, { once: true })).catch(() => {});             // 한 번 연 컴퓨터에서는 인터넷이 느리거나 끊겨도 앱이 바로 열립니다
} else setTimeout(() => { if (!state.ai && document.body.dataset.view === "home") refresh().catch(() => {}); }, 6000);      // 앱을 켠 뒤에 AI가 연결되면 화면에도 알립니다
// 첫 화면 바닥의 타임라인. 누르면 그 자리부터 바로 재생합니다
api("reel").then((d) => { drawTwice(d.twice); drawDesk(d.days); new Reel($("#todayreel"), d, (t) => run(() => playReal(t))); $("#today").hidden = document.body.dataset.view !== "home"; }).catch(() => {});
async function refresh() {
  state = await api("state?name=" + encodeURIComponent(mine("name")));
  if (document.body.dataset.view === "home" && $("#answer").hidden && !$("#hi b")) greet();
  $("#mode").textContent = state.ears ? "AI가 방송의 소리와 화면을 직접 듣고 보며 적습니다. 소리와 화면은 적는 동안만 AI에 보내고 저장하지 않습니다." : "말은 크롬의 음성 인식이, 이름은 화면의 이름표를 읽는 AI가 적습니다.";
  drawMine(); drawSenior(); if (days.length) drawDesk();
  if (document.body.dataset.view !== "report") drawWatch();
  drawDocs();
}
