// 모니터 보고서: 앱이 채운 것과 사람이 쓰는 것을 한 장에 놓습니다. 적는 대로 저장합니다.
let rep = null;
const PARTS = [["time", "질의 시간"], ["issue", "주요 이슈"], ["asks", "질의 내용"], ["flow", "회의 진행"], ["seat", "자리 비움"], ["watch", "지켜본 말"], ["reply", "기관의 답변"], ["last", "작년 지적"], ["rate", "의원별 평가"], ["feel", "추천과 소감"]];
const saveReport = () => { clearTimeout(rep.timer); $("#rsave").textContent = "저장하는 중"; rep.timer = setTimeout(async () => {
  try { await post("report", { agency: rep.agency, year: rep.year, body: rep.mine }); $("#rsave").textContent = "저장했습니다"; } catch (e) { $("#rsave").textContent = "저장하지 못했습니다"; fail(e); }
}, 500); progress(); };
const field = (o, k, props = {}, tag = "textarea") => {
  const n = el(tag, { value: o[k] || "", maxLength: 1000, ...(tag === "textarea" ? { rows: 2 } : {}), ...props, oninput: () => { o[k] = n.value; props.oninput?.(n); saveReport(); } });
  return n;
};
const when = (at) => (rep.floor ? (rep.date.includes(",") ? `${new Date((rep.t0 + at) * 1000).getMonth() + 1}/${new Date((rep.t0 + at) * 1000).getDate()} ` : "") + dayTime((rep.t0 + at) * 1000) : rep.real ? dayClock(at) : clock(rep.videos?.length === 1 ? at % PART : at)), video = (at) => rep.videos?.find((v) => v.part === Math.floor(at / PART))?.id;
const go = (at, text) => at === null || at === undefined ? "" : rep.floor || rep.heard && !video(at) && !here() ? el("span", { className: "jump" }, text || when(at)) : el("button", { type: "button", className: "jump", title: "영상에서 보기", onclick: () => openAt(at) }, text || when(at));
const here = () => live?.any && live.seek && live.agency === rep.agency && live.year === rep.year;
async function openAt(at) {                              // 보고서에서 누르면 영상의 그 자리로
  if (live?.real && live.seek) { $("#report").hidden = true; live.seek(Math.max(0, at - 3)); scrollTo(0, 0); return; }
  if (rep.heard) { const t = Math.max(0, Math.floor(at % PART) - 3), v = video(at); if (here() && live.part === Math.floor(at / PART)) { $("#report").hidden = true; live.seek(t); scrollTo(0, 0); } else if (v) open(`https://www.youtube.com/watch?v=${v}&t=${t}`, "_blank", "noopener"); return; }
  if (rep.real) { $("#report").hidden = true; await run(() => playReal(Math.max(0, at - 3))); }
}
function done() {
  const m = rep.mine, filled = (a, n) => (a || []).filter((x) => Object.values(x || {}).some(Boolean)).length >= n;
  return { time: !!m.name, issue: filled(m.issues, 5), asks: rep.lines?.length > 0 || Object.values(m.gist || {}).filter(Boolean).length >= rep.members.length && rep.members.length > 0, reply: !!(m.attitude || []).length && !!m.dodge,
    last: true, flow: true, seat: true, watch: true, rate: rep.lines?.length > 0 && !rep.members.length || rep.members.length > 0 && rep.members.every((x) => (m.scores?.[x.who] || []).filter(Boolean).length > 0), feel: (TALK.has(rep.kind) || filled(m.best, 1)) && (m.feel || "").length >= 200 };
}
function progress() {
  const d = done(), left = shown().filter(([k]) => !d[k]).length;
  $("#rleft").textContent = left ? `직접 쓸 칸이 ${left}개 남았습니다` : "다 채웠습니다";
  document.querySelectorAll("#rnav a").forEach((a) => a.classList.toggle("ok", d[a.dataset.k]));
}
const part = (k, title, note, ...kids) => el("section", { className: "part", id: "r-" + k }, el("h3", {}, title), note ? el("p", { className: "rnote" }, note) : "", ...kids);
const share = (b, spans) => spans.reduce((s, [a, z]) => s + Math.max(0, Math.min(z, b.end) - Math.max(a, b.at)), 0) / Math.max(1, b.end - b.at);

// 아직 듣지 않은 의원. 생중계로 들은 국감은 방송이 끝나고 국회방송이 시각을 적으면 그때 나옵니다
function leftBox() {
  const box = el("div", { className: "leftwho" }), a = rep.agency, y = rep.year, draw = (l) => box.replaceChildren(el("h4", {}, `아직 듣지 않은 의원 ${l.length}명`), el("p", {}, ...l.map((t) => el("button", { type: "button", title: `${clock(t.at)}부터 듣기`, onclick: () => run(() => { $("#report").hidden = true; home(); return plan({ video: t.video, title: t.title, from: t, back: () => showReport(a, y), go: (h, at) => playYouTube(h, at) }); }) }, t.name))));
  if (!rep.heard) return "";
  if (rep.left?.length) draw(rep.left);
  else if (rep.left && rep.videos?.some((v) => v.id)) (async () => {
    const marks = {}; for (const v of rep.videos) if (v.id) { const m = await askTimes(v.id); if (m.length > 1) marks[v.id] = m; }
    if (Object.keys(marks).length) { const d = await post("report/left", { agency: a, year: y, marks }); if (d.left.length) draw(d.left); }
    else if (!rep.listed) box.replaceChildren(el("p", { className: "rnote" }, "생중계로 들었으면, 방송이 끝나고 국회방송이 영상에 시각을 적은 뒤에 놓친 의원이 여기에 나옵니다."));
  })().catch(() => {});
  return box;
}
const wipe = () => el("button", { type: "button", className: "link", onclick: async () => { if (!confirm(`${rep.year}년 ${rep.agency} 국감에서 적은 것을 모두 지울까요? 되돌릴 수 없습니다.`)) return; try { await api(`hearing?agency=${encodeURIComponent(rep.agency)}&year=${rep.year}`, { method: "DELETE" }); await refresh(); home(); } catch (e) { fail(e); } } }, rep.floor ? "적은 것 지우기" : "받아 적은 글 지우기");
function seatPart() {                                    // 결석이라고 단정하지 않습니다. 본 것과 못 본 것만 나눕니다
  const d = rep.seats, l = rep.notes || []; if (!d && !l.length) return "";
  const out = d?.rows.filter((r) => r.away.length) || [], stay = d?.rows.filter((r) => !r.away.length) || [];
  return part("seat", d ? "자리 비움" : "국감장에서 적은 것", d ? "위원이 보고 누른 시각입니다. 왜 비웠는지는 적지 않습니다." : "", d ? (out.length ? el("ul", { className: "replies seats" }, ...out.map((r) => el("li", {}, el("b", {}, r.name), el("span", {}, r.total ? `${r.away.length}번, ${mins(r.total)}` : `${r.away.length}번`), el("p", {}, ...r.away.map((a) => el("span", { className: "gone1" }, a.back ? `${a.out}~${a.back}` : `${a.out}에 나가고, 돌아온 것은 못 봄`, el("button", { type: "button", className: "link", ariaLabel: "지우기", onclick: async (e) => { const n = e.currentTarget.parentNode; try { await api(`floor/${a.id}`, { method: "DELETE" }); n.remove(); } catch (x) { fail(x); } } }, "지우기"))))))) : el("p", { className: "rnote" }, "자리를 비운 것을 적은 의원이 없습니다.")) : "",
    stay.length ? el("p", { className: "rnote" }, `비운 것을 보지 못한 의원 ${stay.length}명: ${stay.map((r) => r.name).join(", ")}`) : "", d?.unseen.length ? el("p", { className: "rnote" }, `확인하지 못한 의원 ${d.unseen.length}명: ${d.unseen.join(", ")}`) : "",
    l.length ? el("h4", {}, "국감장에서 적은 질의") : "", l.length ? el("ul", { className: "replies" }, ...l.map((r) => el("li", {}, el("span", { className: "jump" }, r.clock), el("span", {}, r.name), el("p", {}, [r.end ? spoke(r.end - r.at) : "", r.marks.join(", "), r.memo].filter(Boolean).join(". "))))) : "");
}
function timePart() {
  const spans = rep.mine.watched || [], max = Math.max(1, ...rep.members.map((m) => m.total || 0));
  if (!rep.real && !rep.heard && !rep.floor) return part("time", "의원별 질의 시간", "이 기록에는 말한 사람과 시각이 함께 있지 않아 비워 두었습니다.");
  const all = rep.blocks.reduce((s, b) => s + b.end - b.at, 0), saw = rep.blocks.reduce((s, b) => s + share(b, spans) * (b.end - b.at), 0);
  if (rep.heard && !rep.members.length) return part("time", "의원별 질의 시간", "누가 말했는지 알 수 있는 말을 아직 듣지 못했습니다. 화면에 이름표가 나오거나 위원장이 이름을 부르면 채워집니다.");
  return part("time", "의원별 질의 시간", rep.floor ? "국감장에서 이름을 누른 때부터 다음 의원을 누른 때까지입니다. 답변 시간을 포함합니다." : rep.heard ? "앱이 직접 들은 부분만 계산한 것입니다. 답변 시간을 포함한 길이이고, 진한 부분은 의원이 말한 시간입니다. 이름은 화면의 이름표, 부른 말, 국회방송 시각표를 보고 적어 틀릴 수 있습니다." : "답변 시간을 포함한 길이입니다. 진한 부분은 의원이 말한 시간입니다. 회의록과 영상 시각으로 계산해 몇 초 차이가 날 수 있습니다.",
    rep.floor ? el("p", { className: "sawline" }, el("b", {}, `적은 질의 ${all < 60 ? Math.round(all) + "초" : Math.round(all / 60) + "분"}`), `, 의원 ${rep.members.length}명입니다. `, wipe()) : rep.heard ? el("p", { className: "sawline" }, el("b", {}, `들은 질의 ${all < 60 ? Math.round(all) + "초" : Math.round(all / 60) + "분"}`), `, 의원 ${rep.members.length}명입니다. 내기 전에 이름과 시각을 영상으로 확인하세요. `, wipe()) : el("p", { className: "sawline" }, el("b", {}, `내가 본 질의 ${Math.round(saw / 60)}분`), ` / 전체 ${Math.round(all / 60)}분. 본 의원에는 금색 점이 붙습니다. 점이 없는 의원은 내기 전에 영상으로 확인하세요.`),
    el("div", { className: "times" }, ...rep.members.map((m) => {
      const bar = el("div", { className: "tbar" }, ...m.turns.map((b) => { const n = el("button", { type: "button", title: `${b.turn}차 ${spoke(b.end - b.at)}, ${b.clock}부터`, onclick: () => openAt(b.at + 3) }), i = el("i"); n.style.width = (b.end - b.at) / max * 100 + "%"; i.style.width = b.ask / (b.end - b.at) * 100 + "%"; n.append(i); return n; }));
      return el("div", { className: "trow" }, el("b", { className: rep.real && m.turns.some((b) => share(b, spans) >= 0.5) ? "saw" : "" }, short(m.who)), bar, el("span", {}, spoke(m.total)), el("small", {}, m.turns.map((b) => spoke(b.end - b.at).replace(/ 0/, " ")).join(" + ")));
    })), leftBox());
}
function issuePart() {
  rep.mine.issues = [...(rep.mine.issues || []), {}, {}, {}, {}, {}].slice(0, 5);
  const rows = rep.mine.issues.map((o, i) => el("div", { className: "irow" }, el("em", {}, String(i + 1)), field(o, "word", { placeholder: "이슈", ariaLabel: `이슈 ${i + 1}` }, "input"), field(o, "text", { placeholder: "무엇이 쟁점이었는지", ariaLabel: `이슈 ${i + 1} 내용`, rows: 1 })));
  return part("issue", "주요 이슈 다섯 가지", rep.issues.length ? "아래 낱말은 여러 의원이 함께 꺼낸 말입니다. 누르면 빈칸에 들어갑니다. 고르고 쓰는 것은 사람이 합니다." : "",
    el("div", { className: "cands" }, ...rep.issues.map((w) => el("button", { type: "button", onclick: () => { const i = rep.mine.issues.findIndex((o) => !o.word); if (i < 0) return; rep.mine.issues[i].word = w.word; rows[i].querySelector("input").value = w.word; rows[i].querySelector("textarea").focus(); saveReport(); } }, w.word, el("small", {}, `의원 ${w.members}명`)))),
    ...rows);
}
// 질의에 들어 있는 것: 앱은 근거가 된 말을 찾아 주고, 맞는지는 위원이 봅니다
const found = (m) => (rep.eyes || []).filter((e) => e.who === m.who);
function seenBox(m) {
  const box = el("div", { className: "seenbox" }), draw = () => {
    const l = found(m); rep.redraw?.();
    box.replaceChildren(l.length ? el("p", { className: "seent" }, "질의에 들어 있는 것") : "", ...l.map((e) => el("p", { className: "seen1" + (e.ok === 0 ? " off" : "") }, el("b", {}, e.kind), el("span", {}, go(e.sec), ` “${e.quote}”`),
      el("button", { type: "button", className: "link", onclick: async () => { const ok = e.ok === 0 ? null : false; try { await post(`eyes/${e.id}`, { ok }); e.ok = ok === false ? 0 : null; draw(); } catch (x) { fail(x); } } }, e.ok === 0 ? "되돌리기" : "아니에요"))),
      !l.length && (rep.heard || rep.real) ? el("button", { type: "button", className: "link", onclick: async (ev) => { const b = ev.currentTarget; b.disabled = true; b.textContent = "질의를 읽는 중입니다"; try { const d = await post("eyes", { agency: rep.agency, year: rep.year, who: m.who }); rep.eyes = [...rep.eyes.filter((e) => e.who !== m.who), ...d.items]; if (d.items.length) draw(); else b.textContent = "뚜렷한 것을 찾지 못했습니다"; } catch (x) { fail(x); b.disabled = false; b.textContent = "질의에 들어 있는 것 찾기"; } } }, "질의에 들어 있는 것 찾기") : "");
  };
  draw(); return box;
}
function kept(m) {                                       // 보는 동안 적힌 요지를 빈칸에 넣습니다
  const l = (rep.digests || []).filter((d) => d.who === m.who && !d.said); if (!l.length) return "";
  return el("button", { type: "button", className: "link", onclick: (e) => { const t = e.currentTarget.parentNode.querySelector("textarea"); t.value = rep.mine.gist[m.who] = [rep.mine.gist[m.who], ...l.map((d) => d.text)].filter(Boolean).join("\n"); saveReport(); e.currentTarget.remove(); } }, "보는 동안 적힌 요지 넣기");
}
// 기자회견이나 뉴스에는 질의와 평가 칸이 없습니다
const shown = () => PARTS.filter(([k]) => !TALK.has(rep.kind) || ["issue", "asks", "watch", "feel"].includes(k) || k === "time" && rep.members.length).map(([k, t]) => [k, k === "asks" && rep.lines?.length ? "받아 적은 말" : k === "feel" && TALK.has(rep.kind) ? "소감" : t]);
// 이름을 모르는 말도 버리지 않습니다. 이어진 말은 한 덩이로 묶어 그대로 보여 줍니다
function saidPart() {
  const l = []; for (const x of rep.lines) { const p = l.at(-1); if (p && p.who === x.who && x.at - p.to < 30 && p.text.length < 260) { p.text += " " + x.text; p.to = x.at; } else l.push({ ...x, to: x.at }); }
  const row = (x) => el("p", { className: "quote" }, go(x.at), " ", x.who ? el("b", {}, short(x.who) + " ") : "", x.text), list = el("div", { className: "saidall" }, ...l.slice(0, 12).map(row)), left = l.slice(12), more = el("button", { type: "button", className: "moreline", onclick: () => { list.append(...left.map(row)); more.remove(); } }, `나머지 ${left.length}개 보기`);
  return part("asks", "받아 적은 말", rep.members.length ? "시각을 누르면 영상이 그 자리로 갑니다." : "누가 한 말인지는 알 수 없었습니다. 들은 말은 그대로 남겼습니다. 시각을 누르면 영상이 그 자리로 갑니다.", list, left.length ? more : "");
}
function askPart() {
  rep.mine.gist ||= {};
  const row = (m) => {
    const box = field(rep.mine.gist, m.who, { placeholder: "질의 요지를 내 말로 적으세요", ariaLabel: `${m.who} 질의 요지`, rows: 3 });
    const ai = rep.ai ? el("button", { type: "button", className: "link", onclick: async () => { ai.disabled = true; ai.textContent = "원문을 읽는 중입니다"; try { box.value = rep.mine.gist[m.who] = (await post("report/gist", { agency: rep.agency, year: rep.year, who: m.who })).text; saveReport(); ai.textContent = "초안입니다. 고쳐 쓰세요"; } catch (e) { ai.textContent = e.message; } ai.disabled = false; } }, "AI 초안 받기") : "";
    return el("article", { className: "arow" }, el("div", {}, el("h4", {}, short(m.who)), el("p", { className: "terms" }, m.words.join(", "))),
      el("div", {}, ...m.says.filter((x) => !found(m).some((e) => flat(e.quote).includes(flat(x.text).slice(0, 20)))).slice(0, found(m).length ? 2 : 9).map((s) => el("p", { className: "quote" }, go(s.at), ` ${s.text}`)), seenBox(m)), el("div", {}, box, kept(m), ai));
  };
  const list = el("div", {}, ...rep.members.slice(0, 5).map(row)), more = el("button", { type: "button", className: "moreline", onclick: () => { list.append(...rep.members.slice(5).map(row)); more.remove(); } }, `나머지 의원 ${rep.members.length - 5}명 보기`);
  const all = rep.ai && rep.members.length ? el("button", { type: "button", className: "moreline", onclick: async () => {       // 빈칸만 채웁니다. 이미 적은 것은 건드리지 않습니다
    all.disabled = true; let n = 0; const left = rep.members.filter((m) => !rep.mine.gist[m.who]);
    for (const m of left) { all.textContent = `초안을 쓰는 중입니다. ${++n} / ${left.length}`; try { rep.mine.gist[m.who] = (await post("report/gist", { agency: rep.agency, year: rep.year, who: m.who })).text; const b = list.querySelector(`textarea[aria-label="${m.who} 질의 요지"]`); if (b) b.value = rep.mine.gist[m.who]; } catch {} }
    saveReport(); all.textContent = "초안을 다 썼습니다. 읽고 고쳐 쓰세요";
  } }, "빈칸에 요지 초안 받기") : "";
  return part("asks", "의원별 질의 내용", "가운데는 의원이 실제로 한 말과, 그 안에 들어 있는 것을 앱이 찾은 것입니다. 틀렸으면 ‘아니에요’를 누르세요. 시각을 누르면 영상이 그 자리로 갑니다. 요지는 오른쪽에 씁니다.", all, list, rep.members.length > 5 ? more : "");
}
function flowPart() {
  const p = rep.pace, num = (k, v) => el("div", {}, el("dt", {}, k), el("dd", {}, v)), rows = rep.scenes || [];
  if (!p && !rows.length) return "";
  const list = el("ul", { className: "replies" }, ...rows.map((s) => { const memo = el("input", { value: s.memo, maxLength: 200, placeholder: "메모", ariaLabel: "메모", onchange: () => post(`scene/${s.id}`, { memo: memo.value }).catch(fail) }), li = el("li", {}, go(s.sec), el("span", {}, s.name), el("p", {}, s.who ? el("small", {}, `${short(s.who)} 질의 중`) : "", memo), el("button", { type: "button", className: "link", onclick: async () => { try { await api(`scene/${s.id}`, { method: "DELETE" }); li.remove(); } catch (e) { fail(e); } } }, "지우기")); return li; }));
  return part("flow", "회의 진행", "세어 보기만 한 것입니다. 많고 적은 까닭은 위원이 판단합니다.",
    p ? el("dl", { className: "sums" }, num("의원 한 사람이 말한 평균", spoke(p.mean)), num("위원장이 말한 시간", spoke(p.chair)), num("위원장은 평균의", p.times === null ? "-" : `${p.times}배`), num("멈춘 횟수", `${p.stops.length}번`)) : "",
    p?.stops.length ? el("ul", { className: "replies" }, ...p.stops.map((s) => el("li", {}, go(s.at), el("span", {}, "멈춤"), el("p", {}, s.text)))) : "",
    el("h4", {}, "회의장에서 본 것"), rows.length ? list : el("p", { className: "rnote" }, "영상을 보면서 누른 것이 없습니다. 고성, 자리 비움, 시간 넘김 같은 것은 영상 아래 버튼으로 적습니다."));
}
function watchPart() {
  const rows = rep.watched || []; if (!rows.length) return "";
  const by = [...new Set(rows.map((h) => h.word))];
  return part("watch", "내가 지켜본 말", "적어 둔 말이 나온 자리입니다. 시각을 누르면 영상이 그 자리로 갑니다.", ...by.flatMap((w) => [el("h4", {}, w, " ", el("small", {}, `${rows.filter((h) => h.word === w).length}번`)),
    el("ul", { className: "replies" }, ...rows.filter((h) => h.word === w).map((h) => el("li", {}, go(h.sec), el("span", {}, h.name ? short(h.name) : ""), el("p", {}, h.text))))]));
}
function replyPart() {
  const m = rep.mine; m.attitude ||= [];
  const by = Object.fromEntries(["약속", "조건부 검토", "회피", "진전 있음"].map((l) => [l, rep.answers.filter((a) => a.label === l).length])), all = rep.answers.length || 1;
  const box = field(m, "dodge", { placeholder: "아래에서 고르거나 직접 적으세요", ariaLabel: "답을 피한 대표적인 예", rows: 2 });
  const ok = (a) => rep.checks.find((c) => c.text === a.quote && c.sec === a.at), soft = rep.answers.filter((a) => ["조건부 검토", "회피"].includes(a.label) && (a.quote.length > 16 || ok(a))).sort((a, b) => !!ok(b) - !!ok(a));
  const line = (a) => el("li", { className: "t-" + word(a.label) }, go(a.at), el("span", {}, a.label), el("p", {}, a.quote, el("small", {}, [short(a.who), ok(a) ? (ok(a).ok === 0 ? "내가 고침" : "내가 확인") : ""].filter(Boolean).join(", "))),
    el("button", { type: "button", className: "link", onclick: () => { box.value = m.dodge = [m.dodge, `“${a.quote}”${a.at !== null ? ` (${when(a.at)}, ${short(a.who)} 질의)` : ""}`].filter(Boolean).join("\n"); saveReport(); box.scrollIntoView({ block: "center", behavior: "smooth" }); } }, "예로 쓰기"));
  const list = el("ul", { className: "replies" }, ...soft.slice(0, 8).map(line)), more = el("button", { type: "button", className: "moreline", onclick: () => { list.append(...soft.slice(8).map(line)); more.remove(); } }, `나머지 ${soft.length - 8}개 보기`);
  const own = rep.checks.filter((c) => !c.label);
  return part("reply", "기관장의 답변", "앱이 낱말과 기준으로 나눈 것이라 틀릴 수 있습니다. 직접 체크한 답변이 맨 앞에 옵니다.",
    el("div", { className: "split" }, ...Object.entries(by).filter(([, n]) => n).map(([l, n]) => { const x = el("div", { className: "t-" + word(l) }, el("b", {}, String(n)), el("span", {}, l)); x.style.flexGrow = n / all; return x; })),
    el("h4", {}, "답변 태도"), el("div", { className: "opts" }, ...Object.entries(rep.attitudes).map(([k, v]) => { const c = el("input", { type: "checkbox", checked: m.attitude.includes(k), onchange: () => { m.attitude = c.checked ? [...m.attitude, k] : m.attitude.filter((x) => x !== k); saveReport(); } }); return el("label", {}, c, v); })),
    el("h4", {}, "‘검토하겠다’처럼 답을 피한 대표적인 예"), box, list, soft.length > 8 ? more : "",
    own.length ? el("h4", {}, "직접 체크한 말") : "", own.length ? el("ul", { className: "replies" }, ...own.map((c) => el("li", {}, go(c.sec), el("span", {}, "체크"), el("p", {}, c.text, c.memo ? el("small", {}, `메모: ${c.memo}`) : "")))) : "");
}
function toldPart(only) {                       // 작년 결과보고서에서 그 기관에 고치라고 한 것. 올해 다시 나온 것이 앞에 옵니다
  const l = rep.told || [], out = l.filter((d) => d.now); if (!l.length) return [];
  const row = (d) => el("li", { className: d.now ? "hit" : "" }, el("p", {}, d.text, d.org && !flatSame(d.org, rep.agency) ? el("small", {}, d.org) : ""), d.now ? el("span", {}, go(d.now.at), d.now.who ? ` ${short(d.now.who)} 질의` : "") : "");
  const n = Math.max(6, out.length), list = el("ul", { className: "told" }, ...l.slice(0, n).map(row)), left = l.slice(n), more = el("button", { type: "button", className: "moreline", onclick: () => { list.append(...left.map(row)); more.remove(); } }, `나머지 ${left.length}개 보기`);
  return [only ? "" : el("h4", {}, "작년에 국회가 고치라고 한 것"), el("p", { className: "sawline" }, el("b", {}, `${l.length}개`), rep.floor ? "입니다." : " 가운데 ", rep.floor ? "" : el("b", {}, `${out.length}개`), rep.floor ? "" : "가 올해 들은 부분에서 다시 나왔습니다."), list, left.length ? more : "", el("p", { className: "rnote" }, "2025년 국정감사 뒤 국회가 기관에 보낸 시정·처리 요구사항입니다(정무위·국토위·행안위·농해수위·성평등가족위는 결과보고서, 그 밖의 위원회는 뉴탐사 공개 데이터). 같은 문제인지는 직접 확인하세요.")];
}
const flatSame = (a, b) => a.replace(/\s/g, "").includes(String(b || "").replace(/\s/g, ""));
function lastPart() {
  if (rep.past?.length) {
    const out = rep.past.filter((p) => p.now), row = (p) => el("article", { className: "drow" }, el("div", {}, el("h4", {}, p.topic), el("p", {}, p.asker ? short(p.asker) + " 질의" : "")), el("div", {}, el("small", {}, `${p.year}년, ${p.label}`), el("p", {}, `“${p.quote}”`)),
      el("div", {}, el("small", {}, p.now ? `올해, ${p.now.label}` : "올해"), p.now ? el("p", {}, go(p.now.at), ` “${p.now.quote}”`) : el("p", { className: "none" }, "들은 부분에서는 나오지 않았습니다")));
    const list = el("div", {}, ...rep.past.slice(0, Math.max(8, out.length)).map(row)), left = rep.past.slice(Math.max(8, out.length)), more = el("button", { type: "button", className: "moreline", onclick: () => { list.append(...left.map(row)); more.remove(); } }, `나머지 ${left.length}개 보기`);
    return part("last", "작년에 한 답변", "작년 답변은 넣어 준 회의록에서, 올해 답변은 앱이 들은 말에서 옮겼습니다. 같은 문제인지는 직접 확인하세요.", el("p", { className: "sawline" }, el("b", {}, `${rep.past.length}개`), " 가운데 ", el("b", {}, `${out.length}개`), "가 올해 들은 부분에서 다시 나왔습니다."), list, left.length ? more : "", ...toldPart());
  }
  if (!rep.demands.length && rep.told?.length) return part("last", "작년에 국회가 고치라고 한 것", "", ...toldPart(true));
  if (!rep.demands.length) return part("last", "작년에 한 답변", rep.heard ? "작년 회의록을 넣지 않아 비워 두었습니다. 국회회의록에서 받은 작년 회의록을 첫 화면에 넣고 보고서를 다시 열면 채워집니다." : "이 기관은 시정요구 자료가 아직 없습니다.");
  const quiet = rep.demands.filter((d) => !d.hits).length, late = rep.demands.filter((d) => d.due.length);
  return part("last", "작년에 국회가 고치라고 한 15가지", "", el("p", { className: "sawline" }, el("b", {}, `${late.length}가지`), "는 올해 국감 전에 끝냈어야 하는 일이 적혀 있습니다. ", el("b", {}, `${quiet}가지`), "는 올해 관련된 말을 찾지 못했습니다."),
    ...rep.demands.map((d) => el("article", { className: "drow" + (d.due.length ? " due" : "") }, el("div", {}, el("small", {}, d.group), el("h4", {}, d.title), el("p", {}, d.demand)),
      el("div", {}, el("small", {}, "기관이 2026년 4월에 낸 처리결과"), el("ul", {}, ...d.result.map((r) => el("li", { className: d.due.includes(r) ? "mark" : "" }, r)))),
      el("div", {}, el("small", {}, "올해 국감에서"), d.hits ? el("p", {}, go(d.at), ` ${d.who.map(short).join(", ")}${d.who.length === 1 ? " 위원이" : " 위원 등이"} 관련된 말을 ${d.hits}번 했습니다`) : el("p", { className: "none" }, "관련된 말을 찾지 못했습니다")))),
    el("p", { className: "rnote" }, "‘관련된 말’은 정해 둔 낱말로 찾은 것이라 같은 문제인지는 영상에서 확인해야 합니다. 원문: ", el("a", { href: rep.source, target: "_blank", rel: "noopener" }, "국회 의안정보시스템 2217771")));
}
function ratePart() {
  rep.mine.scores ||= {}; const marks1 = []; rep.redraw = () => marks1.forEach((f) => f());
  return part("rate", "의원별 평가", "앱은 점수를 매기지 않습니다. 칸 아래에는 앱이 찾은 근거가 있는지만 적었습니다. 직접 1점에서 5점으로 적고, 해당 없으면 비워 두세요.",
    el("details", {}, el("summary", {}, `점수표 펴기 (${rep.members.length}명)`), el("div", { className: "scroll" }, el("table", { className: "scores" }, el("thead", {}, el("tr", {}, el("th", {}, "의원"), ...rep.scores.map((s) => el("th", {}, s)))),
      el("tbody", {}, ...rep.members.map((m) => { const v = rep.mine.scores[m.who] ||= []; return el("tr", {}, el("th", {}, short(m.who)), ...rep.scores.map((s, i) => { const n = el("input", { inputMode: "numeric", maxLength: 1, value: v[i] || "", ariaLabel: `${short(m.who)}, ${s}`, oninput: () => { n.value = n.value.replace(/[^1-5]/g, ""); v[i] = n.value; saveReport(); } }); const near = el("small"), kind = rep.kinds?.[i]?.name, put = () => { near.textContent = found(m).some((e) => e.kind === kind && e.ok !== 0) ? "근거 있음" : ""; }; put(); marks1.push(put); return el("td", {}, n, near); })); }))))));
}
function feelPart() {
  const m = rep.mine, three = (k) => (m[k] = [...(m[k] || []), {}, {}, {}].slice(0, 3)).map((o, i) => el("div", { className: "irow" }, el("em", {}, String(i + 1)), field(o, "who", { placeholder: "의원 이름", ariaLabel: "의원" }, "input"), field(o, "why", { placeholder: "이유를 구체적으로", ariaLabel: "이유", rows: 1 })));
  const n = el("small", {}, ""), count = (x) => { const c = x.value.length; n.textContent = c >= 200 ? `${c}자` : `${c}자, 200자까지 ${200 - c}자 남음`; };
  const feel = field(m, "feel", { rows: 7, maxLength: 3000, placeholder: TALK.has(rep.kind) ? "보고 느낀 점" : "하루 국감을 보고 느낀 점", ariaLabel: "소감", oninput: count }); count(feel);
  if (TALK.has(rep.kind)) return part("feel", "소감", "이 부분은 AI가 쓰지 않습니다.", n, feel);
  return part("feel", "추천과 소감", "이 부분은 AI가 쓰지 않습니다.", el("h4", {}, "잘한 의원"), ...three("best"), el("h4", {}, "아쉬운 의원"), ...three("worst"), el("h4", {}, "파행이나 문제가 있었나요"), field(m, "trouble", { placeholder: "없었으면 비워 두세요", rows: 1, ariaLabel: "파행" }), el("h4", {}, "소감 ", n), feel);
}
async function showReport(agency, year) {
  const d = await api(`report?agency=${encodeURIComponent(agency)}&year=${year}`);
  rep = { ...d, mine: d.mine || {} }; rep.mine.name ||= mine("name");
  const at = document.body.dataset.view; quietPlayer();
  const others = (state.hearings || []).filter((h) => h.agency !== agency || h.year !== year), pick = others.length ? el("select", { ariaLabel: "다른 국감 보고서", onchange: () => { const [a, y] = pick.value.split("|"); if (a) showReport(a, Number(y)).catch(fail); } }, el("option", { value: "" }, `${year}년 ${agency}`), ...others.map((h) => el("option", { value: `${h.agency}|${h.year}` }, `${h.year}년 ${h.agency}`))) : "";
  const meta = [["위원회", d.committee], [TALK.has(rep.kind) ? "방송" : rep.kind === "국정감사" ? "피감기관" : "회의", agency], ["날짜", d.date], ["진행", d.hours.length ? `${d.hours[0]} 시작, ${d.hours[1]} 정회, ${d.hours[2]} 속개, ${d.hours[3]} 종료` : ""], ["출석", d.present ? `감사위원 ${d.present}명` : ""]].filter(([, v]) => v);
  $("#report").replaceChildren(
    el("div", { className: "rbar" }, el("button", { type: "button", onclick: () => { $("#report").hidden = true; if (at === "home" || !live) home(); else view(live.over ? "end" : "play"); scrollTo(0, 0); } }, "돌아가기"), el("p", {}, el("b", { id: "rleft" }), el("span", { id: "rsave", role: "status" }, "")), pick,
      el("button", { type: "button", onclick: () => { document.querySelectorAll("#report details").forEach((x) => { x.open = true; }); document.querySelectorAll("#report .moreline").forEach((b) => b.click()); setTimeout(print, 60); } }, "인쇄하기"),
      el("a", { className: "primary gold", href: `/api/report.xlsx?agency=${encodeURIComponent(agency)}&year=${year}`, onclick: async (e) => { e.preventDefault(); await download(e.currentTarget.href); } }, "엑셀로 받기")),
    el("nav", { id: "rnav", ariaLabel: "보고서 차례" }, ...shown().filter(([k]) => (k !== "watch" || rep.watched?.length) && (k !== "seat" || rep.seats || rep.notes?.length)).map(([k, t]) => { const a = el("a", { href: "#r-" + k, onclick: (e) => { e.preventDefault(); document.getElementById("r-" + k).scrollIntoView({ behavior: calm ? "auto" : "smooth" }); } }, t); a.dataset.k = k; return a; })),
    el("div", { className: "paper" }, el("header", {}, el("p", {}, rep.kind === "국정감사" ? `${year}년도 국정감사` : `${year}년 ${rep.kind || ""}`), el("h2", {}, `${agency} 모니터 보고서`),
      el("dl", {}, ...meta.map(([k, v]) => el("div", {}, el("dt", {}, k), el("dd", {}, v))), el("div", {}, el("dt", {}, "모니터 위원"), el("dd", {}, field(rep.mine, "name", { placeholder: "이름", ariaLabel: "이름", maxLength: 20 }, "input"))), el("div", {}, el("dt", {}, "소속"), el("dd", {}, field(rep.mine, "org", { placeholder: "학교나 단체", ariaLabel: "소속", maxLength: 40 }, "input"))))),
      ...(TALK.has(rep.kind) ? [rep.members.length ? timePart() : "", issuePart(), saidPart(), watchPart(), feelPart()] : [timePart(), issuePart(), rep.lines?.length ? saidPart() : askPart(), flowPart(), seatPart(), watchPart(), replyPart(), lastPart(), ratePart(), feelPart()])));
  $("#records").hidden = $("#answer").hidden = true; $("#report").hidden = false; view("report"); progress(); scrollTo(0, 0);
}
// 입장 암호가 있을 때도 내려받을 수 있게 직접 받아서 저장합니다
async function download(href) {
  try {
    clearTimeout(rep.timer); await post("report", { agency: rep.agency, year: rep.year, body: rep.mine });
    const r = await (window.WEB ? WEB.fetch(new URL(href).pathname.split("/api/")[1] + new URL(href).search) : fetch(href, { headers: { "X-Access-Code": code } })); if (!r.ok) throw new Error("보고서를 만들지 못했어요.");
    const a = el("a", { href: URL.createObjectURL(await r.blob()), download: `${rep.short}${rep.mine.name || ""}.xlsx` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    $("#rsave").textContent = "엑셀로 내려받았습니다";
  } catch (e) { fail(e); $("#rsave").textContent = e.message; }
}
const quietPlayer = () => { try { live?.player?.pauseVideo(); } catch {} };
