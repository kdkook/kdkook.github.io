// 지켜보는 말: 한 번 적어 두면 어떤 국감에서든 그 말이 나올 때 앱이 먼저 알리고, 보고서에 모읍니다. 이 브라우저에만 남습니다
let watchOpen = 0, pingTimer;
const titleWas = document.title;
function drawWatch() {
  const box = $("#watch"), list = state.watches || [], view = document.body.dataset.view;
  const home = view !== "play"; (home ? $("#watchhome") : $("#watchlive")).append(box);
  const times = (w) => live?.pinged?.[w.word] || 0;
  const put = el("input", { maxLength: 20, placeholder: list.length ? "더 적기" : "예: 전세사기", ariaLabel: "지켜볼 말", autocomplete: "off", spellcheck: false });
  const form = el("form", { onsubmit: async (e) => {
    e.preventDefault(); const word = put.value.trim(); if (!word) return;
    put.disabled = true; $("#wnote").textContent = "같은 문제를 가리키는 다른 표현도 찾고 있습니다.";
    try { fail(); const d = await post("watch", { word }); state.watches = d.watches; watchOpen = d.new.id; } catch (err) { fail(err); }
    drawWatch(); $("#watch input").focus();
  } }, put, el("button", { type: "submit" }, "지켜보기"));
  const del = async (id, term = "") => { try { state.watches = (await api(`watch/${id}${term ? "?term=" + encodeURIComponent(term) : ""}`, { method: "DELETE" })).watches; drawWatch(); } catch (e) { fail(e); } };
  const open = list.find((w) => w.id === watchOpen);
  box.replaceChildren(el("p", { className: "wtitle" }, el("b", {}, "지켜볼 말"), home ? " 적어 두면 어느 방송에서든 나오는 순간 알려 드립니다" : ""),
    el("div", { className: "wrow" }, ...list.map((w) => el("span", { className: "wchip" + (times(w) ? " hot" : "") }, el("button", { type: "button", ariaExpanded: String(w.id === watchOpen), title: "함께 듣는 표현 보기", onclick: () => { watchOpen = w.id === watchOpen ? 0 : w.id; drawWatch(); } }, w.word, times(w) ? el("i", {}, `${times(w)}번`) : ""), el("button", { type: "button", className: "x", ariaLabel: `${w.word} 그만 지켜보기`, onclick: () => del(w.id) }, "×"))), form),
    el("p", { id: "wnote", className: "wnote", ariaLive: "polite" }, ...(open ? (open.terms.length > 1 ? ["이 말이 들려도 알립니다. ", ...open.terms.slice(1).map((t) => el("button", { type: "button", title: "빼기", ariaLabel: `${t} 빼기`, onclick: () => del(open.id, t) }, t, " ×"))] : [`‘${open.word}’라는 말이 들리면 알립니다.`]) : [])));
}
function watched(w, l) {                               // 지켜보던 말이 나왔을 때: 화면, 탭 이름, 기록에 한꺼번에
  const me = live; if (!me || me.over) return;
  me.pinged ||= {}; me.pinged[w.word] = (me.pinged[w.word] || 0) + 1;
  const at = l.at ?? me.now?.() ?? null, box = $("#ping");
  box.replaceChildren(el("b", {}, `‘${w.word}’ 이야기가 나왔습니다`), l.name ? el("span", {}, short(l.name)) : ""); box.hidden = true; void box.offsetWidth; box.hidden = false;
  clearTimeout(pingTimer); pingTimer = setTimeout(() => { box.hidden = true; }, 9000);
  whisper(`${w.word} 이야기가 나왔어요.`);
  if (document.hidden) document.title = `● ${w.word} 이야기가 나왔습니다`;
  $("#log").prepend(el("li", { className: "own acted hit" }, el("p", { className: "at" }, me.seek && at !== null ? el("button", { type: "button", onclick: () => me.seek(Math.max(0, at - 3)) }, clock(at)) : clock(at), el("span", {}, `지켜보던 말, ${w.word}`)), el("b", {}, l.text), l.name ? el("p", { className: "with" }, short(l.name)) : ""));
  drawWatch();
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) document.title = titleWas; });
