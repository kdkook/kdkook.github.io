// 옆자리 선배: 지난 봉사자들의 기억으로 말합니다.
const NS = "http://www.w3.org/2000/svg";
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

// 작은 회의장이 선배의 얼굴입니다. 기억 하나마다 의석 하나에 불이 켜집니다. fresh 는 방금 더해진 기억의 수입니다.
function chamber(n) {                                   // 의석이 n 개 이상 들어가는 반원. 안쪽 줄의 가운데부터 채웁니다
  for (let rows = 4; ; rows++) {
    const step = 36 / (rows - 1), out = [];
    for (let r = 0; r < rows; r++) {
      const rad = 18 + r * step, c = Math.round(Math.PI * rad / (step * 0.98));
      for (let j = 0; j < c; j++) { const a = Math.PI * (1 + (j + 0.5) / c); out.push({ x: Math.cos(a) * rad, y: 24 + Math.sin(a) * rad, turn: a * 180 / Math.PI + 90, r, off: Math.abs((j + 0.5) / c - 0.5) }); }
    }
    if (out.length >= n || rows > 14) return { step, seats: out.sort((p, q) => p.r - q.r || p.off - q.off) };
  }
}
function dots(box, n, fresh = 0, gather = false) {
  const svg = document.createElementNS(NS, "svg"), on = Math.max(1, Math.min(n, 220)), { step, seats } = chamber(on), w = step * 0.7, h = step * 0.4;
  svg.setAttribute("viewBox", "-60 -46 120 86"); svg.setAttribute("aria-hidden", "true");
  seats.forEach((s, i) => {
    const g = document.createElementNS(NS, "g"), c = document.createElementNS(NS, "rect"), last = i < on && i >= on - fresh;
    g.setAttribute("transform", `translate(${s.x.toFixed(1)} ${s.y.toFixed(1)}) rotate(${s.turn.toFixed(1)})`);
    for (const [k, v] of Object.entries({ x: -w / 2, y: -h / 2, width: w, height: h, rx: h * 0.42 })) c.setAttribute(k, v.toFixed(2));
    c.setAttribute("class", last ? "fresh" : i < on ? "lit" : "off");
    if (gather && !calm && i < on) c.animate([{ opacity: 0.12 }, { opacity: 1 }], { duration: last ? 1500 : 700, delay: last ? 1500 : 150 + (i % 60) * 22, easing: "ease-out", fill: "backwards" });
    g.append(c); svg.append(g);
  });
  box.replaceChildren(svg);
}

const yearsOf = (m) => m.years.map((y) => y + "년").join(m.years.length === 2 ? "과 " : ", ");
const byWhom = (n) => `${n.year}년 봉사자${n.name ? ` ${n.name} 님이` : "가"} 남긴 말`;
const size = (m) => m.answers + m.notes + (m.checks || 0);
const counted = (m) => !m.answers && !m.notes && !m.checks ? "오늘 들은 말부터 기억합니다" : !m.answers && !m.notes ? `오늘 누른 체크 ${m.checks}개를 기억합니다` : `${yearsOf(m)} 국감의 답변 ${m.answers}개${m.notes ? `와 봉사자가 남긴 말 ${m.notes}개` : ""}${m.checks ? `, 체크 ${m.checks}개` : ""}를 기억합니다`;
function senior(line, quiet = false) {
  const s = $("#sline");
  if (!line || s.textContent === line) return;
  s.textContent = line;
  if (!quiet) { s.classList.remove("in"); void s.offsetWidth; s.classList.add("in"); $("#sface").classList.remove("beat"); void $("#sface").offsetWidth; $("#sface").classList.add("beat"); }
}
// 배운 눈으로 짚은 말. 다음에 짚을 때까지 남겨 둡니다.
function taught(line) {
  const s = $("#seye");
  s.textContent = line; s.hidden = false; s.classList.remove("in"); void s.offsetWidth; s.classList.add("in");
  $("#sface").classList.remove("beat"); void $("#sface").offsetWidth; $("#sface").classList.add("beat");
}
let glossTimer;
function gloss(g) {
  $("#sgloss").replaceChildren(el("b", {}, g.word), ` ${g.means}`); $("#sgloss").hidden = false;
  clearTimeout(glossTimer); glossTimer = setTimeout(() => { $("#sgloss").hidden = true; }, 14000);
}
function meet({ memory: m, past, me, thanks, eyes, year, kind, asked }) {
  $("#senior").hidden = !past.length && !year;
  $("#seye").hidden = $("#sgloss").hidden = true;
  if (!past.length && !year) return;
  dots($("#sface"), size(m));
  $("#smem").textContent = (asked && !past.length ? `작년 지적 ${asked}가지를 기억합니다` : counted(m)) + (eyes ? `. 봉사자에게 배운 눈은 ${eyes}개입니다` : "");
  $("#sreply").replaceChildren(); $("#sreply").hidden = true; $("#sq").value = "";
  const back = thanks?.used ? `${mine("name")} 님, 또 오셨네요. 남겨 주신 말을 제가 ${thanks.used}번 썼어요. ` : "";
  const hello = back ? (me?.hello || "").replace(/^(처음이시군요\. 어려운 말이 나오면 제가 바로 풀어 드릴게요\.|반가워요\.)\s*/, "") : me?.hello;
  senior(back + (hello && me.likes.length ? hello : back ? "올해도 같이 볼게요." : (me?.first ? "처음이시군요. 어려운 말은 제가 풀어 드릴게요. " : "같이 볼게요. ") + (past.length ? "작년에 들은 말이 나오면 바로 알려 드릴게요." : (asked ? `작년에 국회가 고치라고 한 ${asked}가지 가운데 또 나오는 것이 있으면 알려 드릴게요.` : kind && kind !== "국정감사" ? "오늘 들은 말은 제가 기억해 둘게요." : "이 기관의 작년 기록은 아직 없어요. 오늘 들은 말은 제가 기억해 둘게요."))), true);
}
function jumpTo(at, video) {               // 보는 중이면 그 자리로, 아니면 영상을 엽니다
  const t = Math.max(0, at - 3);
  if (video !== undefined) return live?.any?.video === video && live.seek ? live.seek(t) : video && open(`https://www.youtube.com/watch?v=${video}&t=${Math.floor(t)}`, "_blank", "noopener");
  if (live?.real && live.seek) live.seek(t); else run(() => playReal(t));
}
function replies(d) {
  return [...d.notes.map((n) => el("p", { className: "left" }, `${byWhom(n)}: “${n.text}”`)),
    ...(d.spots || []).map((s) => el("blockquote", { className: "spot" }, el("p", { className: "when" }, s.video === "" ? s.clock : el("button", { type: "button", className: "link", onclick: () => jumpTo(s.at, s.video) }, `${s.clock} 영상 보기`)), el("p", {}, `“${s.text}”`))),
    ...d.cites.map((c) => el("blockquote", {}, el("p", { className: "when" }, `${c.pair.year}년 ${c.pair.agency}, ${c.pair.topic}`), el("p", {}, `“${c.quote}”`)))];
}
$("#sask").onsubmit = async (e) => {
  e.preventDefault();
  const q = $("#sq").value.trim(), b = $("#sask button");
  if (!q || !live) return;
  b.disabled = true; senior("잠깐만요, 기록을 찾아볼게요.");
  try {
    const d = await post("senior/ask", { q, agency: live.agency, me: mine("me"), sid: live.sid });
    senior(d.answer); $("#sreply").replaceChildren(...replies(d)); $("#sreply").hidden = !(d.cites.length + d.notes.length + (d.spots || []).length); $("#sq").value = "";
  } catch (err) { senior("지금은 찾지 못했어요. 조금 뒤에 다시 물어봐 주세요."); fail(err); }
  b.disabled = false;
};

async function copy(text, btn) {
  const old = btn.textContent;
  try { await navigator.clipboard.writeText(text); btn.textContent = "복사했어요"; }
  catch { btn.textContent = "복사하지 못했어요"; }
  setTimeout(() => { btn.textContent = old; }, 1600);
}

/* ---------- 끝난 뒤: 확인할 질문과 한마디 ---------- */
const LOOK = { 기한: "언제까지인지", 담당: "누가 하는지", 숫자: "숫자", "": "따로 볼 것 없음" };
// 선배가 배운 것을 보여 주고 사람이 고칩니다. 고치면 바로 저장합니다.
function lesson(n) {
  const note = el("p", { className: "cap" });
  const words = el("input", { className: "wide", value: n.words, placeholder: "예: 강구, 노력", ariaLabel: "들을 말" });
  const look = el("select", { ariaLabel: "살펴볼 것" }, ...Object.entries(LOOK).map(([v, t]) => el("option", { value: v, selected: v === n.look }, t)));
  const draw = () => { note.textContent = n.words ? "이 말이 들리면 제가 먼저 짚을게요. 틀렸으면 고쳐 주세요." : "같은 문제가 다시 나오면 전할게요. 특정한 말에 반응하게 하려면 적어 주세요."; };
  const save = async () => { try { Object.assign(n, await post("note/" + n.id, { words: words.value, look: look.value })); words.value = n.words; draw(); } catch (e) { fail(e); } };
  words.onchange = look.onchange = save; draw();
  return el("div", { className: "lesson" }, el("b", {}, "선배가 새로 배운 것"), el("blockquote", {}, `“${n.text}”`),
    el("div", { className: "row" }, el("label", {}, "들을 말 ", words), el("label", {}, "답변에 있는지 볼 것 ", look)), note);
}

// d: { minutes, items: [{past_id, topic, status, ask}] }
function wrapUp(d, { agency, year, extra = [] }) {
  const likes = live?.me?.likes || [];
  d.items = [...d.items].sort((a, b) => likes.includes(b.past_id) - likes.includes(a.past_id));
  $("#seye").hidden = $("#sgloss").hidden = true;
  const box = $("#end"), n = d.items.length;
  let pick = d.items[0];
  $("#sreply").hidden = true;
  if (!n) {
    senior("작년에 들은 말을 모두 다시 확인했어요. 수고했어요.");
    box.replaceChildren(el("h2", {}, "다시 확인할 문제가 없습니다"), el("div", { className: "row" }, ...extra));
    return;
  }
  const askBox = el("textarea", { className: "ask", rows: 3, maxLength: 400, ariaLabel: "기관에 보낼 질문", onchange: () => {        // 고친 질문은 저장해서 다음 해로 넘깁니다
    pick.ask = askBox.value.trim() || pick.ask;
    if (d.minutes) post("ask/" + pick.past_id, { year, text: pick.ask }).catch(fail);
  } }), cp = el("button", { type: "button", className: "link", onclick: () => copy(askBox.value, cp) }, "질문 복사하기");
  const trace = el("ol", { className: "trace", hidden: true, ariaLive: "polite" });
  const again = el("button", { type: "button", className: "link", onclick: () => search(pick, trace, again) }, "정말 없는지 다시 찾기");
  const text = el("textarea", { rows: 2, maxLength: 200, ariaLabel: "내년 봉사자에게 남길 말", placeholder: "예: ‘강구하겠다’고 하면 꼭 언제까지인지 물어보세요" });
  const name = el("input", { value: mine("name"), maxLength: 20, ariaLabel: "이름", placeholder: "이름이나 별명" });
  const next = el("button", { type: "button", className: "primary", hidden: true, onclick: () => showNext(agency, year).catch(fail) }, `${year + 1}년으로 넘기기`);
  const got = el("div", { hidden: true });
  const leave = el("button", { type: "button", className: "primary", onclick: async () => {
    if (!got.hidden) { got.hidden = true; text.hidden = name.hidden = false; leave.textContent = "한마디 남기기"; text.focus(); return; }
    leave.disabled = true;
    try {
      fail();
      const n = await post("note", { agency, year, past_id: pick.past_id, name: name.value, text: text.value });
      mine("name", name.value.trim());
      got.replaceChildren(lesson(n)); got.hidden = false; text.hidden = name.hidden = true;
      text.value = ""; next.hidden = false; leave.className = "link"; leave.textContent = "하나 더 남기기";
      const h = await api(`handover?agency=${encodeURIComponent(agency)}&year=${year}`);
      dots($("#sface"), size(h.memory), 1, true); $("#smem").textContent = counted(h.memory);
      senior(n.words ? `배웠어요. 이제 ‘${n.words.split(", ")[0]}’${josa(n.words.split(", ")[0]) === "이" ? "이라는" : "라는"} 말이 들리면 제가 먼저 짚을게요.` : "잘 기억해 둘게요. 내년에 처음 오는 봉사자에게 꼭 전할게요.");
    } catch (e) { fail(e); }
    leave.disabled = false;
  } }, "한마디 남기기");
  const list = el("ul", { className: "todo" }), draw = () => {
    askBox.value = pick.ask; trace.hidden = true; trace.parentElement?.classList.remove("searching");
    again.hidden = !(d.minutes && agency === "기상청" && pick.status === "올해 침묵");
    list.replaceChildren(...d.items.map((t) => el("li", {}, el("button", { type: "button", ariaPressed: String(t === pick), onclick: () => { pick = t; draw(); } },
      el("b", {}, t.topic), el("span", { className: "t-" + word(t.status === "듣지 못함" ? "올해" : t.status) }, { "올해 침묵": "회의록에 없음", "같은 답변 반복": "같은 답변", "기한 미뤄짐": "미뤄짐" }[t.status] || t.status)))));
  };
  draw();
  box.replaceChildren(el("h2", {}, `다시 확인할 문제 ${n}개가 남았어요`),
    el("div", { className: "wrap" }, list, el("div", { className: "pad" }, el("p", { className: "cap" }, "기관에 이렇게 물어보면 어떨까요? 생각대로 고쳐 쓰세요"), askBox, el("div", { className: "row" }, cp, again), trace, text, got,
      el("div", { className: "row" }, name, leave, next))),
    el("div", { className: "row foot" }, ...extra));
  const done = live?.log.filter(acted).length, kept = done ? `체크한 ${done}개는 기억해 둘게요. ` : "";
  senior(kept + (d.minutes ? `올해 회의록과 미리 비교해 봤어요. ${n}개는 더 확인해야 해요. 물어볼 말을 적어 뒀으니 읽어 보고 고쳐 쓰세요.`
    : `오늘 들은 데까지는 ${n}개를 더 확인해야 해요. 물어볼 말을 적어 뒀으니 읽어 보고 고쳐 쓰세요.`));
}

// "없다"고 말하기 전에: 추적 에이전트가 회의록 전체를 다시 뒤지고, 검증 에이전트가 확인하는 과정을 그대로 보여 줍니다.
async function search(item, box, btn) {
  const line = (who, text) => el("li", { className: who === "검증" ? "check" : "" }, el("b", {}, who === "준비" ? "준비" : who + " 에이전트"), " " + text);
  const pad = box.parentElement, show = (li) => { box.querySelector(".wait")?.remove(); box.append(li); li.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" }); };
  let n = 0;
  btn.disabled = true; pad.classList.add("searching"); box.hidden = false; box.replaceChildren(el("li", { className: "wait" }, "올해 회의록 전체를 다시 찾고 있습니다."));          // 한 줄씩 보여 줘야 따라 읽을 수 있습니다
  try {
    const { job } = await post("agent/" + item.past_id);
    for (;;) {
      const j = await api("job/" + job);
      if (j.state === "error") throw new Error(j.error);
      if (n < j.log.length) { show(line(j.log[n].who, j.log[n].text)); n++; await sleep(calm ? 0 : 1100); continue; }
      if (j.state === "done") {
        const r = j.result;
        show(el("li", { className: "sum" }, r.status === "올해 침묵" ? "두 에이전트 모두 2026년 10월 8일 회의록에는 없다고 봤어요. 정말 고쳤는지는 사람이 확인해야 해요."
          : r.status === "미확인" ? (r.ai ? "세 번까지 찾아도 확실하지 않아요. 사람이 확인해 주세요." : "이번에는 낱말로만 찾았어요. 확실하지 않아서 사람에게 넘겨요.")
          : `비슷한 답변을 찾았어요. 정리해 둔 결과와 다르니 직접 확인해 주세요. “${r.quote}”`));
        break;
      }
      await sleep(400);
    }
  } catch (e) { box.hidden = true; fail(e); }
  pad.classList.remove("searching"); btn.disabled = false;      // 다 찾으면 한마디 칸이 다시 나옵니다
}

/* ---------- 다음 해로 넘기기 ---------- */
// 아무 답변이나 넣어, 배우기 전의 선배와 배운 뒤의 선배를 견줍니다.
function trial(n, d) {
  const w = (n.words || "").split(", ")[0], real = n.now?.quote;
  const first = w && real && flat(real).includes(flat(w)) ? real : w ? `그 문제는 ${w}${/[보기]$/.test(w) ? "도록 하겠습니다" : "하도록 하겠습니다"}` : `${n.topic} 문제는 종합적으로 검토하겠습니다`;
  const box = el("input", { value: first, maxLength: 300, ariaLabel: "기관의 답변" }), out = el("div", { className: "versus", ariaLive: "polite" });
  const go = async () => {
    try {
      fail();
      const r = await post("hint", { text: box.value, agency: d.agency });
      out.replaceChildren(el("div", {}, el("p", { className: "when" }, `${d.year}년의 선배`), el("p", {}, r.before)),
        el("div", { className: r.taught ? "new" : "" }, el("p", { className: "when" }, `${d.next}년의 선배`), el("p", {}, r.after)));
    } catch (e) { fail(e); }
  };
  const mic = Recog ? el("button", { type: "button", className: "link", onclick: () => {
    const r = new Recog(); Object.assign(r, { lang: "ko-KR", interimResults: true });
    mic.textContent = "듣고 있어요"; mic.disabled = true;
    r.onresult = (e) => { box.value = [...e.results].map((x) => x[0].transcript).join(" "); if (e.results[e.results.length - 1].isFinal) go(); };
    r.onerror = (e) => { if (e.error !== "no-speech") fail(new Error(e.error === "not-allowed" ? "마이크를 쓰도록 허용해 주세요." : "음성 인식이 되지 않았어요. 글로 적어 주세요.")); };
    r.onend = () => { mic.textContent = "말로 하기"; mic.disabled = false; };
    try { r.start(); } catch { r.onend(); }
  } }, "말로 하기") : "";
  return el("div", { className: "trial" }, el("p", { className: "when" }, "기관장이 되어 답해 보세요"),
    el("form", { onsubmit: (e) => { e.preventDefault(); go(); } }, box, mic, el("button", { type: "submit", className: "primary" }, "들려주기")), out);
}
async function showNext(agency, year) {
  const d = await api(`handover?agency=${encodeURIComponent(agency)}&year=${year}`), n = d.notes[0];
  if (!n) throw new Error("먼저 한마디를 남겨 주세요.");
  const me = live, face = el("div", { className: "face" }), num = el("p", { className: "bigyear" }, String(year)), body = el("div", { className: "scene" });
  const steps = [
    el("p", { className: "hello" }, `처음 오셨군요. 저는 ${yearsOf(d.memory)} 국감을 기억하는 선배예요.`),
    el("p", { className: "from" }, `${byWhom(n)}이 있어요.`),
    el("blockquote", {}, `“${n.text}”`),
    trial(n, d),
    n.past ? el("div", { className: "facts" },
      el("div", {}, el("p", { className: "when" }, `${n.past.year}년 답변`), el("p", {}, `“${n.past.quote || n.past.answer}”`)),
      el("div", {}, el("p", { className: "when" }, `${n.year}년 답변`), el("p", {}, n.status === "올해 침묵" ? "회의록에 나오지 않았어요." : n.now ? `“${n.now.quote}”` : "들은 영상에서는 확인하지 못했어요.")),
      el("div", {}, el("p", { className: "when" }, `${d.next}년에 물어볼 말`), el("p", {}, n.ask))) : "",
    el("div", { className: "row" },
      el("button", { type: "button", className: "primary gold", onclick: (e) => handOver(e.currentTarget).catch(fail) }, "기억 파일로 건네기"),
      voice ? el("button", { type: "button", onclick: () => { speechSynthesis.cancel(); speak(`${byWhom(n)}이 있어요. ${n.text}`, "member"); } }, "소리로 듣기") : "",
      el("button", { type: "button", onclick: home }, "처음으로"),
      d.notes.length > 1 ? el("span", {}, `남긴 말이 ${d.notes.length - 1}개 더 있어요`) : ""),
  ].filter(Boolean);
  $("#next").replaceChildren(el("div", { className: "years" }, face, num, el("p", { className: "sub" }, `${d.next}년 국정감사, 처음 온 봉사자의 화면을 미리 본 것입니다`)), body);
  view("next"); scrollTo(0, 0);
  dots(face, size(d.memory), 1, true);
  const here = () => document.body.dataset.view === "next" && live === me;
  await sleep(calm ? 0 : 1300);
  if (!here()) return;
  num.classList.add("turn"); await sleep(calm ? 0 : 420); num.textContent = d.next; num.classList.remove("turn");
  await sleep(calm ? 0 : 1300);
  for (const s of steps) {
    if (!here()) return;
    body.append(s);
    await sleep(calm ? 0 : s.tagName === "BLOCKQUOTE" ? 2200 : 1300);
  }
}
