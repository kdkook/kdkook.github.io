// 의원 골라 듣기: 국회방송이 영상 설명에 적어 둔 시각표로 그 의원의 질의부터 바로 듣습니다
const hm = (s) => { const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h ? `${h}시간 ${m}분` : m ? `${m}분` : `${Math.floor(s)}초`; };

// 넣어 둔 목록에 없는 영상은 유튜브 검색기에 시각표를 물어봅니다. 없으면 빈 목록입니다
async function askTimes(video) {
  if (!FINDER || !video) return [];
  try { const d = await (await fetch(`${FINDER}?times=${video}`, { signal: AbortSignal.timeout(8000) })).json(); return d.times?.[video] || []; } catch { return []; }
}
function whoFirst(d, go) {                            // 시작하기 전 화면의 의원 목록
  const asks = d.turns.filter((t) => t.ask); if (asks.length < 2) return d.listed ? el("p", { className: "vnote" }, "이 영상에는 의원별 시각이 적혀 있지 않습니다. 처음부터 들으면 앱이 말한 의원을 적습니다.") : "";
  const rounds = Math.min(3, Math.max(...asks.map((t) => t.turn)));
  const one = (t) => el("button", { type: "button", className: t.heard ? "heard" : "", title: `${t.name} 위원 ${t.what}`, onclick: () => go(Math.max(0, t.at - 3)) }, el("b", {}, t.name), el("i", {}, clock(t.at)), t.heard ? el("em", {}, "들음") : "");
  return el("div", { className: "turns" }, el("h3", {}, "누구의 질의부터 들을까요"), ...Array.from({ length: rounds }, (_, i) => {
    const list = asks.filter((t) => (i === rounds - 1 ? t.turn > i : t.turn === i + 1));
    return el("section", {}, rounds > 1 ? el("h4", {}, i === 2 ? "3차 질의부터" : `${i + 1}차 질의`) : "", el("div", {}, ...list.map(one)));
  }), el("p", { className: "vnote" }, "국회방송이 영상에 적어 둔 시각입니다."));
}
/* ---------- 입력창에 의원 이름을 적었을 때 ---------- */
function listTurns(d) {
  const box = $("#plan"), coms = [...new Set(d.items.map((v) => v.com))];
  box.replaceChildren(el("p", { className: "ptitle" }, `${d.name} 위원이 2026년 국정감사${d.what ? ` ${d.what}` : ""}에서 한 질의 ${d.total}번`), coms.length > 1 ? el("p", { className: "vnote" }, "오른쪽은 질의한 시간과 영상의 시각입니다. 위원회가 다르면 이름이 같은 다른 의원일 수 있습니다.") : "",
    el("ul", { className: "videos byname" }, ...d.items.map((v) => el("li", {}, el("button", { type: "button", onclick: () => run(() => plan({ video: v.video, title: v.title, from: v, back: () => listTurns(d), go: (h, at) => playYouTube(h, at) })) },
      el("span", {}, v.date), el("em", {}, v.com + "위"), el("b", {}, v.org + (v.part ? ` ${v.part}부` : "")), el("i", {}, v.long ? hm(v.long) : ""), el("i", {}, clock(v.at)))))),
    el("p", { className: "vnote" }, "누르면 그 질의부터 들을 수 있습니다. ", el("button", { type: "button", className: "link", onclick: () => run(() => tube(d.q)) }, "유튜브에서 찾기"), " ", el("button", { type: "button", className: "link", onclick: () => { $("#text").value = ""; unplan(); } }, "닫기")));
  openPanel();
}
/* ---------- 듣는 동안: 지금 누구 차례인지, 다음은 누구인지 ---------- */
function turnNow(me, t) {
  const list = me.turns || [], on = list.find((x) => t >= x.at && t < x.end), next = list.find((x) => x.ask && x.at > t + 2), b = $("#nextq");
  if (b && b.turn !== next) { b.turn = next; b.hidden = !next; if (next) { b.textContent = `다음 ${next.name} 위원`; b.title = `${clock(next.at)}로 건너뛰기`; b.onclick = () => me.seek?.(Math.max(0, next.at - 3)); } }
  return on;
}
