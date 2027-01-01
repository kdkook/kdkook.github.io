// 작업대: 맡은 위원회를 고르면 그 위원회의 국감 일정이 나오고, 누르면 바로 봅니다. 아래에는 하던 일이 이어집니다.
const RENAMED = { 기재: "재경", 재경: "기재", 환노: "기후노동", 기후노동: "환노", 여가: "성평등가족", 성평등가족: "여가" };      // 이름이 바뀐 위원회
const ORDER = ["법사", "정무", "재경", "기재", "교육", "과방", "외통", "국방", "행안", "문체", "농해수", "산자중기", "복지", "기후노동", "환노", "국토", "성평등가족", "여가", "운영", "정보"];
const EXAMPLE = "NnqpPyK58Ik";
let days = [], desk = { year: 2026, com: "법사" };
try { desk = { ...desk, ...JSON.parse(mine("desk") || "{}") }; } catch {}

const past4 = (d) => d.video === EXAMPLE || state.docs?.some((x) => x.year < d.year && x.kind !== "live" && x.agency !== SAMPLE && d.org.includes(x.agency));       // 비교할 작년 기록이 있는 국감
function openDay(d) {
  const title = `${d.part ? d.part + "부 - " : ""}${d.year}년 국정감사 ${d.com}위 - ${d.org} (${String(d.year).slice(2)}.${+d.md.slice(0, 2)}.${+d.md.slice(2)}.)`;
  run(() => (d.video === EXAMPLE ? playReal() : plan({ video: d.video, title, back: async () => unplan(), go: (h, at) => playYouTube(h, at) })));
}
function drawDesk(rows) {
  if (rows) days = rows.map(([year, video, com, part, org, md]) => ({ year, video, com, part, org, md }));
  const years = [...new Set(days.map((d) => d.year))].sort((a, b) => b - a), here = days.filter((d) => d.year === desk.year), count = (c) => here.filter((d) => d.com === c).length;
  const coms = [...new Set(here.map((d) => d.com))].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
  if (!coms.includes(desk.com)) desk.com = coms.includes(RENAMED[desk.com]) ? RENAMED[desk.com] : coms[0];
  const set = (k, v) => { desk[k] = v; mine("desk", JSON.stringify(desk)); drawDesk(); $(`#desk [data-k="${k}|${desk[k]}"]`)?.focus({ preventScroll: true }); };
  const tab = (k, v, ...kids) => el("button", { type: "button", ariaPressed: String(desk[k] === v), "data-k": `${k}|${v}`, onclick: () => set(k, v) }, ...kids);
  const list = here.filter((d) => d.com === desk.com).sort((a, b) => past4(b) - past4(a) || b.md - a.md || (a.part > b.part ? 1 : -1));
  let last = "";
  $("#desk").replaceChildren(
    el("div", { className: "dyears", role: "group", ariaLabel: "연도" }, ...years.map((y) => tab("year", y, `${y}년`))),
    el("div", { className: "dcoms", role: "group", ariaLabel: "위원회" }, ...coms.map((c) => tab("com", c, c + "위", el("small", {}, String(count(c)))))),
    el("ul", { className: "dlist" }, ...list.map((d) => {
      const day = `${+d.md.slice(0, 2)}월 ${+d.md.slice(2)}일`, same = day === last; last = day;
      return el("li", {}, el("button", { type: "button", onclick: () => openDay(d) }, el("time", { className: same ? "same" : "" }, day), el("b", {}, d.org, d.part ? el("small", {}, `${d.part}부`) : ""), past4(d) ? el("em", {}, "작년 답변과 비교") : "", el("span", {}, "보기")));
    })));
  const on = $('#desk .dcoms [aria-pressed="true"]'), box = on?.parentElement; if (box && box.scrollWidth > box.clientWidth) box.scrollLeft = on.offsetLeft - box.clientWidth / 2 + on.offsetWidth / 2;
}

/* ---------- 하던 일 ---------- */
const touched = (h) => h.min || h.checks || h.wrote;
const mineOnly = () => (state.hearings || []).filter((h) => touched(h) || !(h.agency === twice?.agency && h.year === twice?.year));      // 예시 국감은 손을 댔을 때만 내 것으로 칩니다
const again1 = (h) => run(() => playYouTube({ video: h.video, title: h.title, committee: h.committee, agency: h.agency, year: h.year }, Math.max(0, h.to - 5)));
function drawMine() {
  const b = $("#go1"), last = mineOnly().find((h) => h.video);                 // 듣던 국감이 있으면 첫 화면에서 바로 이어 듣습니다
  b.hidden = !last; $("#learn1").hidden = !!last; if (last) { b.textContent = `${last.agency} 이어 듣기`; b.onclick = () => again1(last); }
  const list = mineOnly().slice(0, 4), real = (h) => h.agency === twice?.agency && h.year === twice?.year;
  $("#mine").hidden = !list.length;
  $("#mine ul").replaceChildren(...list.map((h) => {
    const fresh = !h.min && !h.checks && !h.wrote, fill = el("i"); fill.style.width = `${(h.wrote || 0) / 6 * 100}%`;
    return el("li", {}, el("div", { className: "mname" }, el("b", {}, `${h.year}년 ${h.agency}`), el("span", {}, fresh ? "보고서에 질의 시간과 답변이 채워져 있습니다" : [h.min ? `${h.min}분 봄` : "", h.checks ? `체크 ${h.checks}개` : ""].filter(Boolean).join(", ") || "보고서를 쓰는 중")),
      el("div", { className: "mbar", role: "img", ariaLabel: `직접 쓰는 칸 여섯 가지 가운데 ${h.wrote || 0}가지를 썼습니다` }, el("span", {}, fill), el("small", {}, `직접 쓰는 칸 ${h.wrote || 0}/6`)),
      el("div", { className: "mact" }, real(h) ? el("button", { type: "button", onclick: () => run(() => playReal(h.last || 0)) }, h.last ? "이어서 보기" : "처음부터 보기") : h.video ? el("button", { type: "button", onclick: () => again1(h) }, `${clock(h.to)}부터 이어 듣기`) : "", el("button", { type: "button", className: "go", onclick: () => run(() => showReport(h.agency, h.year)) }, "보고서 쓰기")));
  }));
}

/* ---------- 첫 화면의 선배: 영상을 틀지 않아도 작년 일을 물어볼 수 있습니다 ---------- */
function drawSenior() {
  const m = state.memory; if (!m) return;
  dots($("#hface"), size(m)); $("#hmem").textContent = m.answers ? `예시로 기상청 국감의 답변 ${m.answers}개를 기억합니다` : "아직 기억하는 국감이 없습니다";
}
let asked1 = false;
$("#hask").onsubmit = async (e) => {
  e.preventDefault();
  const q = $("#hq").value.trim(), spoken = asked1; asked1 = false; const b = $("#hask [type=submit]"), box = $("#hsay"); if (!q) return;
  b.disabled = true; box.hidden = false; box.replaceChildren(el("p", {}, "기록을 찾아볼게요."));
  try {
    const d = await post("senior/ask", { q, agency: mineOnly().find((h) => h.agency !== twice?.agency && state.docs?.some((x) => x.agency === h.agency))?.agency || "기상청", me: mine("me") });
    box.replaceChildren(el("p", {}, d.answer), ...replies(d)); $("#hq").value = "";
    if (spoken && voice) { const u = new SpeechSynthesisUtterance(d.answer); Object.assign(u, { voice, lang: "ko-KR", rate: 1.08 }); speechSynthesis.cancel(); speechSynthesis.speak(u); }      // 말로 물으면 말로도 답합니다
  } catch { box.replaceChildren(el("p", {}, "지금은 찾지 못했어요. 조금 뒤에 다시 물어봐 주세요.")); }
  b.disabled = false;
};
{ // 메모하느라 손이 바쁠 때: 말로 묻습니다
  const R = window.SpeechRecognition || window.webkitSpeechRecognition, mic = $("#hmic");
  if (R) mic.hidden = false;
  mic.onclick = () => {
    const r = new R(); Object.assign(r, { lang: "ko-KR", interimResults: true }); mic.classList.add("on"); $("#hq").placeholder = "듣고 있습니다"; window.speechSynthesis?.cancel();
    const off = () => { mic.classList.remove("on"); $("#hq").placeholder = "예: 작년에 하겠다고 한 것은 무엇인가요?"; };
    r.onresult = (e) => { $("#hq").value = [...e.results].map((x) => x[0].transcript).join(""); if (e.results[e.results.length - 1].isFinal) { off(); r.stop(); asked1 = true; $("#hask").requestSubmit(); } };
    r.onerror = (e) => { off(); if (e.error === "not-allowed") fail(new Error("마이크를 쓰도록 허용해 주세요.")); }; r.onend = off;
    try { r.start(); } catch { off(); }
  };
}
