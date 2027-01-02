// 새로 배울 것과 고친 기록: 앱이 찾아 오고, 넣을지는 사람이 정합니다. 누가 언제 고쳤는지 남습니다
const kwho = () => { const v = $("#kwho").value.trim() || mine("name"); if (v) mine("name", v); return v; };
const KNAME = { 신호: "판정 신호", 문제: "지켜볼 문제", 말풀이: "어려운 말" };
function asking(i) {
  const q = (w) => `‘${w}’`;
  return i.kind === "신호" ? [q(i.word), `${josa(i.word) === "이" ? "이라는" : "라는"} 답변을 `, el("b", {}, i.under), " 신호로 넣을까요?"]
    : i.kind === "문제" ? [q(i.under), " 문제를 내년에도 지켜볼까요? ", el("b", {}, i.word), josa(i.word) === "이" ? "이라는 말이 나오면 알아봅니다." : "라는 말이 나오면 알아봅니다."]
      : [q(i.word), ` 뜻풀이를 넣을까요? `, el("b", {}, i.means)];
}
function drawGrow() {
  const box = $("#kgrow"), list = state.hearings || [], out = el("ul", { className: "finds", ariaLive: "polite" });
  const pick = el("select", { ariaLabel: "어느 국감에서 찾을지" }, ...list.map((h) => el("option", { value: `${h.agency}|${h.year}` }, `${h.year}년 ${h.agency}`)));
  if (live?.agency && live.year && list.some((h) => h.agency === live.agency && h.year === live.year)) pick.value = `${live.agency}|${live.year}`;
  const go = el("button", { type: "button", className: "primary", onclick: async () => {
    const [agency, year] = pick.value.split("|"); kerr(); go.disabled = true; go.textContent = "들은 말을 다시 읽는 중입니다"; out.replaceChildren();
    try {
      const d = await post("grow", { agency, year: Number(year) });
      out.replaceChildren(...(d.items.length ? d.items.map(card) : [el("li", { className: "none" }, "새로 넣을 만한 것을 찾지 못했습니다. 지금 기준으로 충분히 알아듣고 있습니다.")]));
    } catch (e) { kerr(e); }
    go.disabled = false; go.textContent = "다시 찾기";
  } }, "찾아보기");
  const card = (i) => {
    const li = el("li"), done = (t) => li.replaceChildren(el("p", { className: "took" }, t));
    li.append(el("small", {}, KNAME[i.kind]), el("p", { className: "q" }, ...asking(i)), el("p", { className: "ev" }, `“${i.quote}”`), i.why ? el("p", { className: "why" }, i.why) : "",
      el("div", { className: "row" }, el("button", { type: "button", onclick: () => done("넘겼습니다. 기준은 그대로입니다.") }, "넘기기"), el("button", { type: "button", className: "yes", onclick: async (e) => { e.currentTarget.disabled = true; try { const d = await post("grow/take", { item: i, who: kwho() }); done(`${d.note}. 다음 국감부터 씁니다.`); state = { ...state, ...await api("state?name=" + encodeURIComponent(mine("name"))) }; } catch (err) { kerr(err); } } }, "넣기")));
    return li;
  };
  box.replaceChildren(el("p", {}, "들은 국감에서 아직 기준에 없는 표현과 문제를 찾아 옵니다. 넣을지는 위원이 정합니다. 넣은 것은 다음 국감부터 바로 쓰이고, 기억 파일로 내년 위원에게 넘어갑니다."),
    list.length ? el("div", { className: "row left" }, pick, go) : el("p", {}, "먼저 국감을 하나 들어 주세요."), out);
}
async function drawHistory() {
  const { items } = await api("history"), box = $("#kgrow");
  box.replaceChildren(el("p", {}, items.length ? "기준과 사전을 누가 언제 어떻게 고쳤는지입니다. 되돌린 것도 기록에 남습니다." : "아직 고친 것이 없습니다. 판정 기준이나 용어 사전을 고치면 누가 언제 무엇을 고쳤는지 여기에 남습니다."),
    el("ul", { className: "finds" }, ...items.map((h) => el("li", {}, el("small", {}, `${h.at.replace(/^(\d+)-0?(\d+)-0?(\d+)/, "$1년 $2월 $3일")}, ${h.who || "이름을 적지 않은 위원"}, ${h.title}`), h.note ? el("p", { className: "q" }, h.note) : "",
      ...(/넣음$/.test(h.note) ? [] : [...h.plus.map((l) => el("p", { className: "plus" }, l)), ...h.minus.map((l) => el("p", { className: "minus" }, l))]),
      el("div", { className: "row" }, el("button", { type: "button", onclick: async () => { try { await post("history/" + h.id, { who: kwho() }); await drawHistory(); } catch (e) { kerr(e); } } }, "이때로 되돌리기"))))));
}

/* ---------- 기억 파일: 다음 위원에게 건네고, 받아서 이어 갑니다 ---------- */
async function handOver(btn) {
  const d = await api("memory?by=" + encodeURIComponent(mine("name"))), a = el("a", { href: URL.createObjectURL(new Blob([JSON.stringify(d)], { type: "application/json" })), download: `국감 기억 ${d.at}${d.by ? " " + d.by.replace(/[\\/:*?"<>|]/g, "") : ""}.json` });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  if (btn) btn.textContent = "파일로 받았습니다. 받은 위원은 국감 찾기 > 다른 방법 > 받은 기억 이어받기에서 넣습니다";
}
function inherited(g) {
  const got = [g.notes && `남긴 말 ${g.notes}개`, g.docs && `회의록과 영상 기록 ${g.docs}개`, g.hearings && `들은 국감 ${g.hearings}개`, g.checks && `체크 ${g.checks}개`, g.words && `배운 표현 ${g.words}개`].filter(Boolean);
  $("#hi").classList.remove("eg"); $("#hi").replaceChildren(el("b", {}, got.length ? `${g.by ? g.by + " 님의 " : "지난 위원의 "}기억을 이어받았어요. ${got.join(", ")}입니다. 이제 같은 말이 나오면 제가 알려 드릴게요.` : "이미 모두 알고 있는 기억이에요. 새로 더한 것은 없어요.")); $("#hi").hidden = false;
}
$("#inherit").onchange = (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) run(() => submit(f)); };
