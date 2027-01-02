// 생중계를 보는 동안: 의원 명단판, 지나간 질의, 실제 시각. 시각표가 없는 생중계에서 그 자리에서 채워집니다
const dayTime = (ms) => { const d = new Date(ms), h = d.getHours(); return `${h < 12 ? "오전" : "오후"} ${((h + 11) % 12) + 1}:${String(d.getMinutes()).padStart(2, "0")}`; };
const stamp = (me, t) => (me.air && me.edge !== undefined ? dayTime((t + (me.base || 0) + me.edge) * 1000) : clock(t));      // 생중계는 영상의 몇 초가 아니라 지금 몇 시인지가 필요합니다
const mins = (s) => (s < 60 ? `${Math.max(1, Math.round(s))}초` : `${Math.floor(s / 60)}분${s % 60 >= 30 && s < 600 ? " 30초" : ""}`);

// 생중계인지, 방송보다 얼마나 늦게 보고 있는지. 멈췄다 틀면 늦어지므로 한 번에 지금으로 돌아갑니다
function airNow(me) {
  const p = me.player; if (!p?.getVideoData) return;
  if (!me.air) { if (!p.getVideoData()?.isLive || p.getPlayerState?.() !== 1) return; me.air = true; }
  const gap = Date.now() / 1000 - p.getCurrentTime(); if (p.getPlayerState?.() === 1) { if (me.edge === undefined && me.from1) { const d = p.getDuration?.() - p.getCurrentTime(); if (d > 30 && d < 43200) me.edge = gap - d; } me.edge = Math.min(me.edge ?? gap, gap); }      // 듣던 자리부터 이어 들으면 처음부터 늦은 것입니다
  if (me.edge === undefined) return;
  const late = Math.round(gap - me.edge), b = $("#onlive"); if (!b) return;
  b.hidden = false; b.disabled = late < 15; b.textContent = late < 15 ? "생중계" : `${mins(late)} 늦음, 지금으로`;
  b.onclick = () => { p.seekTo(Date.now() / 1000 - me.edge + 5, true); p.playVideo?.(); };
}
const justSaid = (me) => me.blocks?.findLast((b) => b.at <= me.now() + 2);      // 방금 적은 질의. 뒤쪽 의원을 먼저 들었을 수 있으므로, 맨 뒤가 아니라 지금 듣는 자리의 것을 봅니다
/* ---------- 의원 명단판 ---------- */
function rollDraw(me) {
  const box = $("#roll"); if (!box || !me.any) return;
  const by = new Map(); for (const b of me.blocks || []) if (!/모르는/.test(b.who)) { const n = short(b.who), o = by.get(n) || { n: 0, sec: 0, at: b.at }; o.n++; o.sec += b.end - b.at; o.last = b.at; by.set(n, o); }
  const due = new Map((me.turns || []).filter((t) => t.ask).map((t) => [t.name, t])), names = [...new Set([...(due.size ? [...due.keys()] : me.roster || []), ...by.keys()])];
  box.hidden = names.length < 2; if (box.hidden) return;
  if (!due.size) names.sort((a, b) => a.localeCompare(b, "ko"));
  const z = justSaid(me), now = z && !/모르는/.test(z.who) && me.now() - z.end < 60 ? short(z.who) : "", seat = me.seatOn, away = (n) => me.seats?.away(n), left = now && away(now); if (left && z.end > (left.sec ?? Infinity) + 5) me.seats.back(now);      // 비웠다고 적은 뒤에 다시 말하면 돌아온 것입니다
  const can = me.air || !me.player; const key = JSON.stringify([names, [...by], now, seat, can, me.seats?.rows.map((r) => [r.name, r.kind, Math.floor((Date.now() / 1000 - r.at) / 60), r.end])]); if (key === me.rollKey) return; me.rollKey = key;
  box.replaceChildren(el("h2", {}, "질의한 의원 ", el("b", {}, `${by.size}명`), el("small", {}, ` / ${names.length}명`), !can ? "" : el("button", { type: "button", className: "seat1", ariaPressed: String(!!seat), onclick: () => run(async () => { if (!me.seats) me.seats = await new Seats(me.agency, me.year, me.committee || "").load(); me.seatOn = !me.seatOn; me.rollKey = ""; rollDraw(me); }) }, seat ? "자리 적기 마침" : "자리 비움 적기"),
    seat ? el("span", { className: "seat2" }, "자리를 비운 의원을 누르고, 돌아오면 한 번 더 누르세요. ", names.some((n) => !me.seats.seen(n)) ? el("button", { type: "button", className: "link", onclick: () => { me.seats.all(names); rollDraw(me); } }, "모두 자리에 있음") : "", me.seats.undo.length ? el("button", { type: "button", className: "link", onclick: () => { me.seats.undo.pop()(); rollDraw(me); } }, "방금 것 취소") : "") : ""), el("div", {}, ...names.map((n) => {
    const g = away(n); if (seat || g) return el("button", { type: "button", className: (g ? "out" : me.seats.seen(n) || by.has(n) ? "done" : ""), disabled: !seat, title: g ? "자리를 비웠습니다" : "", onclick: () => { me.seats.tap(n, me.now()); rollDraw(me); } }, el("b", {}, n), el("i", {}, g ? `${sinceNow(g.at)}째 비움` : n === now ? "질의 중" : me.seats.gone(n).length ? `${me.seats.gone(n).length}번 비움` : me.seats.seen(n) ? "자리에 있음" : ""));
    const o = by.get(n), t = due.get(n), at = o ? o.last : t?.at;
    return el("button", { type: "button", className: n === now ? "now" : o ? "done" : "", disabled: at === undefined || !me.seek, title: n === now ? "지금 질의하고 있습니다" : o ? `${o.n}번, 모두 ${spoke(o.sec)}` : t ? `${clock(t.at)}로 가기` : "아직 질의하지 않았습니다", onclick: () => me.seek?.(Math.max(0, at - 3)) }, el("b", {}, n), el("i", {}, n === now ? "질의 중" : o ? `${mins(o.sec)}${o.n > 1 ? `, ${o.n}번` : ""}` : ""));
  })));
}
/* ---------- 지나간 질의: 자리를 비웠다 와도, 늦게 들어와도 여기서 봅니다 ---------- */
function digestAsk(me, z) {
  if (z.end - z.at <= 25 || /모르는/.test(z.who)) return;
  const l = (me.past2 ||= []), old = l.find((x) => x.who === z.who && x.at < z.end && x.end > z.at); if (old && z.end - old.end < 20) return;      // 이미 적은 질의가 더 이어졌을 때만 다시 적습니다
  const d = old || { who: z.who }; Object.assign(d, { at: z.at, end: z.end, wait: !old }); if (!old) l.push(d); pastDraw(me);
  me.reads = (me.reads || Promise.resolve()).then(() => post(`live/${me.sid}/digest`, { from: z.at, to: z.end })).then((r) => { Object.assign(d, r.item || {}, { wait: false }); }).catch(() => { d.wait = false; }).then(() => { if (live === me) pastDraw(me); });
}
const kindsOf = (me, d) => [...new Set((me.see || []).filter((e) => e.who === d.who && e.ok !== 0 && e.sec >= d.at - 2 && e.sec <= d.end + 2).map((e) => e.kind))];
function pastDraw(me) {
  const box = $("#gone"), l = (me.past2 || []).filter((d) => d.wait || d.text); if (!box) return;
  box.hidden = !l.length; if (box.hidden) return;
  const copy = el("button", { type: "button", className: "link", onclick: async () => { try { await navigator.clipboard.writeText(shareText(me, l)); copy.textContent = "복사했습니다"; } catch { copy.textContent = "복사하지 못했습니다"; } setTimeout(() => { copy.textContent = "단톡방에 보낼 글 복사"; }, 2500); } }, "단톡방에 보낼 글 복사");
  box.replaceChildren(el("h2", {}, "지나간 질의 ", copy), el("ol", {}, ...[...l].reverse().map((d) => el("li", {}, el("button", { type: "button", disabled: !me.seek, title: "이 질의 다시 보기", onclick: () => me.seek?.(Math.max(0, d.at - 3)) }, stamp(me, d.at)), el("b", {}, short(d.who), el("small", {}, mins(d.end - d.at))),
    el("p", {}, d.wait ? el("span", { className: "wait" }, "요지를 적는 중입니다") : d.said ? `“${d.text}”` : d.text, ...kindsOf(me, d).map((k) => el("i", {}, k)), d.label ? el("i", { className: "t-" + word(d.label) }, `답변: ${d.label}`) : "")))));
}
const shareText = (me, l) => [`[${me.year}년 ${me.agency}${me.kind === "영상" || me.agency.includes(me.kind || "국정감사") ? "" : " " + (me.kind || "국정감사")}] 지나간 질의 ${l.length}건`, ...l.filter((d) => d.text).map((d) => `${stamp(me, d.at)} ${short(d.who)} (${mins(d.end - d.at)})\n- ${d.said ? `"${d.text}"` : d.text}${kindsOf(me, d).length ? `\n- 들어 있는 것: ${kindsOf(me, d).join(", ")}` : ""}${d.label ? `\n- 답변: ${d.label}` : ""}`), "앱이 받아 적은 것이라 틀릴 수 있습니다. 국감 방청석"].join("\n");

/* ---------- 지금 질의하는 의원: 새 의원이 묻기 시작하면 누구인지 바로 뜨고, 앞에서나 작년에 나온 문제면 알려 줍니다 ---------- */
let PEOPLE = null;
const peopleAll = () => (PEOPLE ||= api("people").then((d) => { const m = new Map(); for (const p of d.people) m.set(p.name, [...(m.get(p.name) || []), p]); return m; }).catch(() => { PEOPLE = null; return new Map(); }));
async function whoNow(me, z) {
  const box = $("#nowcard"), name = short(z.who); if (!box || !name) return; if (me.plate && Date.now() - me.plate.at < 8000 && me.plate.up && me.plate.name !== name) return;      // 이름표로 먼저 띄운 이름을, 늦게 적힌 앞사람의 말이 되돌리지 않게 if (/모르는/.test(z.who)) return whoAsk(me, z, box);
  const key = z.who + z.turn; if (me.cardKey === key) return; me.cardKey = key; me.hints = [];
  const l = (await peopleAll()).get(name) || []; if (live !== me || me.cardKey !== key) return;
  const p = l.length > 1 ? l.find((x) => me.committee && x.coms.length === 1 && me.committee.startsWith(x.coms[0])) || null : l[0], n = l.length === 1 ? l[0].n : 0;
  box.replaceChildren(el("p", { className: "nwho" }, el("small", {}, SPEECH.has(me.kind) ? "지금 발언" : "지금 질의"), el("b", {}, name), p ? el("span", {}, [p.party, p.seat, p.times].filter(Boolean).join(", ")) : l.length > 1 ? el("span", {}, `이름이 같은 의원이 둘입니다. ${l.map((x) => `${x.party} ${x.seat}`).join(" / ")}`) : ""),
    n ? el("p", { className: "nold" }, `2026년 국감에서 ${n}번 질의했습니다.`, l[0].orgs.length ? ` ${l[0].orgs.join(", ")}` : "") : "", el("ul", { className: "nhint" }));
  box.hidden = false; box.classList.remove("in"); void box.offsetWidth; box.classList.add("in");
}
// 화면의 이름표가 바뀌면, 말이 글로 적히기를 기다리지 않고 바로 띄웁니다. 두 번 이어서 같은 이름이고 명단에 있을 때만 믿습니다
async function plateCard(me, found) {
  const l = found.filter((f) => /당$|당[^가-힣]|무소속|국민의힘|국회의원/.test(f.role)); if (live !== me || l.length !== 1) return;
  const name = l[0].name, twice = me.plate?.name === name; me.plate = { name, at: Date.now(), up: twice && me.plate.up }; if (!twice || me.plate.up || (me.year || 0) < 2026 || !(await peopleAll()).has(name) || live !== me || me.plate.name !== name) return;
  me.plate.up = true; const mineAll = (me.blocks || []).filter((b) => short(b.who) === name), last = justSaid(me);
  whoNow(me, { who: name + " 위원", turn: last && short(last.who) === name ? last.turn : mineAll.length + 1 });
}
// 이름표도 부르는 말도 없어 이름을 모를 때: 보는 사람이 적으면 그 발언과 이어지는 말에 이름이 붙습니다
function whoAsk(me, z, box) {
  const key = z.who + z.turn; if (me.cardKey === key) return; me.cardKey = key; me.hints = [];
  const i = el("input", { placeholder: "예: 홍길동", maxLength: 20, ariaLabel: "말하는 사람의 이름", autocomplete: "off" }), list = el("datalist", { id: "allnames" }); i.setAttribute("list", "allnames");
  peopleAll().then((m) => list.replaceChildren(...[...m.keys()].map((n) => el("option", { value: n }))));
  const save = async () => { const b = me.blocks?.findLast((x) => x.who === z.who && x.turn === z.turn) || z; if (!i.value.trim()) return i.focus(); const d = await post(`live/${me.sid}/who`, { from: b.at, to: b.end, name: i.value }); if (live !== me) return; me.seeOn = null; me.cardKey = ""; drawHeard(me, d); const last = me.blocks.at(-1); if (last) whoNow(me, last); };
  box.replaceChildren(el("p", { className: "nwho" }, el("small", {}, SPEECH.has(me.kind) ? "지금 발언" : "지금 질의"), el("span", {}, "누구인지 아직 모릅니다")), el("form", { className: "nask", onsubmit: (e) => { e.preventDefault(); save().catch(fail); } }, i, list, el("button", { type: "submit" }, "이름 적기")), el("ul", { className: "nhint" }));
  box.hidden = false; box.classList.remove("in"); void box.offsetWidth; box.classList.add("in");
}
function hint(me, key, title, text, go) {                // 같은 것을 두 번 알리지 않습니다
  const ul = $("#nowcard .nhint"); if (!ul || (me.hints ||= []).includes(key)) return; me.hints.push(key);
  ul.prepend(el("li", {}, el("b", {}, title), el("span", {}, text), go ? el("button", { type: "button", className: "link", onclick: go }, "그때 보기") : "")); while (ul.children.length > 3) ul.lastChild.remove();
}
function againAsk(me, b, from) {                         // 한 사람이 십 분 넘게 여러 문제를 묻기도 합니다. 그래서 새로 한 말만 반 분마다 견줍니다
  if (!me.sid || b.end - from <= 20) return; const key = b.who + b.turn, told = ((me.same2 ||= {})[key] ||= []);
  post(`live/${me.sid}/again`, { from, to: b.end }).then(({ item: d }) => {
    if (live !== me || !d || told.includes(d.text)) return; told.push(d.text); const old = (me.past2 || []).find((x) => x.who === b.who && Math.abs(x.at - b.at) < 3); if (old && !old.again) { old.again = d; pastDraw(me); }
    if (me.cardKey !== key) return; const who = short(d.who);
    hint(me, "same" + d.text, d.kind === "today" ? (d.who === b.who ? "앞에서도 물은 문제입니다" : `앞서 ${who} 의원도 물었습니다`) : d.kind === "demand" ? `${d.when.slice(0, 5)}에 국회가 고치라고 한 문제입니다` : d.kind === "year" ? `${d.when.slice(0, 5)}에도 나온 문제입니다` : `${d.when}에도 나온 문제입니다`, `${d.kind === "today" ? stamp(me, d.at) + " " : who && d.kind !== "today" ? who + " " : ""}“${d.text}”`, d.kind === "today" && me.seek ? () => me.seek(Math.max(0, d.at - 3)) : null);
  }).catch(() => {});
}
