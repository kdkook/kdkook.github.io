// 유튜브 검색기와 AI 중계소의 주소(web/finder.gs)
const FINDER = "https://script.google.com/macros/s/AKfycbwZ7TfwUq8isGGMD3-A87c9WmFBHIftQHlREYTj11UpT_il_D6CUqsDkQl0IITN6t6l/exec";
const $ = (s) => document.querySelector(s);
let state = { docs: [], signals: {} }, code = "";
try { code = sessionStorage.getItem("code") || ""; } catch {}

// 회의록과 음성 인식 글자는 모두 글자로만 넣습니다(그 안의 코드가 실행되지 않도록).
function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else if (k in n) n[k] = v;
    else n.setAttribute(k, v);
  }
  n.append(...kids.filter((k) => k !== null && k !== undefined && k !== ""));
  return n;
}

async function api(path, opt = {}) {
  let r;
  try { r = await (window.WEB ? WEB.fetch(path, opt) : fetch("/api/" + path, { ...opt, headers: { ...(opt.headers || {}), "X-Access-Code": code } })); }
  catch { throw new Error(window.WEB ? "잠시 문제가 생겼어요. 새로고침해 주세요." : "앱이 응답하지 않아요. 터미널에서 앱이 켜져 있는지 확인해 주세요."); }
  const d = await r.json().catch(() => ({}));
  if (r.status === 401 && d.code) {
    const c = prompt("입장 암호를 넣어 주세요.");
    if (c) { code = c.replace(/[^\x21-\x7e]/g, ""); try { sessionStorage.setItem("code", code); } catch {} return api(path, opt); }
  }
  if (!r.ok) throw Object.assign(new Error(d.error || "문제가 생겼어요. 다시 시도해 주세요."), { need: d.need });
  return d;
}
const post = (path, body = {}) => api(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
let failed = 0;
const fail = (e) => { const b = $("#error"); clearTimeout(failed); b.textContent = e ? e.message : ""; b.hidden = !e; if (e && document.body.dataset.view === "play") failed = setTimeout(() => { b.hidden = true; }, 12000); };      // 영상을 보는 동안에는 아래에 잠깐 떴다 사라집니다
// 이 브라우저에서 나를 기억하는 것: 이름과 한 줄 소개
const mine = (k, v) => { try { if (v !== undefined) localStorage.setItem(k, v); return localStorage.getItem(k) || ""; } catch { return v || ""; } };
const word = (label) => (label || "").split(" ")[0];
const flat = (s) => (s || "").replace(/\s+/g, "");
const josa = (w) => ((w.charCodeAt(w.length - 1) - 0xac00) % 28 ? "이" : "가");
const nextTo = async (now, go, id) => { go().catch(fail); for (let i = 0; i < 80 && !$(id).open; i++) await sleep(50); now.close(); };      // 다음 창이 뜬 뒤에 닫아야 첫 화면이 비치지 않습니다
const CAN_HEAR = !!navigator.mediaDevices?.getDisplayMedia && /Chrome\//.test(navigator.userAgent), PHONE = matchMedia("(pointer: coarse) and (hover: none)").matches;      // 탭의 소리를 넘겨주는 것은 컴퓨터의 크롬과 엣지뿐입니다. 사파리와 파이어폭스는 화면만 넘겨줍니다
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 띄어쓰기가 달라도 인용문을 찾아 형광펜을 긋습니다.
function markInto(node, text, quote, label) {
  const esc = [...flat(quote)].map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s*");
  const m = esc ? new RegExp(esc).exec(text) : null;
  node.replaceChildren(...(m ? [text.slice(0, m.index), el("mark", { className: "m-" + word(label) }, m[0]), text.slice(m.index + m[0].length)] : [text]));
  return node;
}

async function watch(id) {
  const box = $("#progress");
  box.hidden = false;
  try {
    for (;;) {
      const j = await api("job/" + id);
      box.textContent = j.log.at(-1) || "준비하는 중";
      if (j.state === "done") return j.result;
      if (j.state === "error") throw new Error(j.error);
      await sleep(500);
    }
  } finally { box.hidden = true; }
}

/* ---------- 판단 기준: 판정 기준, 용어 사전, 규칙, 시험 점수 ---------- */
let know = null;
const kerr = (e) => { $("#kerr").textContent = e ? e.message : ""; $("#kerr").hidden = !e; };
async function openKnow(name) {
  kerr();
  document.querySelectorAll("[data-know]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.know === name)));
  const test = name === "test", grow = name === "grow" || name === "history";
  $("#kedit").hidden = $("#kreset").hidden = $("#ksave").hidden = test || grow; $("#ktest").hidden = !test; $("#kgrow").hidden = !grow; $("#kwho").value ||= mine("name");
  if (test) return drawTest(await api("evaluate"));
  if (grow) return name === "grow" ? drawGrow() : drawHistory();
  know = { name, ...await api("knowledge/" + name) };
  $("#kbody").value = know.body; $("#kbody").scrollTop = 0;
}
function drawTest({ result, ai, human }) {
  const go = el("button", { type: "button", className: "primary", onclick: async () => {
    go.disabled = true; go.textContent = "재는 중입니다";
    try {
      const { job } = await post("evaluate");
      for (;;) { const j = await api("job/" + job); if (j.state === "error") throw new Error(j.error); if (j.state === "done") break; await sleep(500); }
      kerr(); drawTest(await api("evaluate"));
    } catch (e) { kerr(e); go.disabled = false; go.textContent = "다시 재기"; }
  } }, result ? "다시 재기" : "지금 재기");
  const cell = (n, total) => el("td", {}, n === null ? "아직 재지 않음" : `${total}개 중 ${n}개`);
  const wrong = (p) => p.rows.filter((r) => r.easy !== r.right || (r.ai !== null && r.ai !== r.right));
  $("#ktest").replaceChildren(
    el("p", {}, "같은 문제를 두 방식으로 풀어, AI가 더 단순한 방식보다 나은지 봅니다."),
    result ? el("table", {}, el("thead", {}, el("tr", {}, el("th", {}, ""), el("th", {}, "낱말만 보기"), el("th", {}, "AI"))),
      el("tbody", {}, ...result.parts.map((p) => el("tr", {}, el("th", {}, p.name), cell(p.easy, p.total), cell(p.ai, p.total))),
        result.fake === null ? "" : el("tr", {}, el("th", {}, "원문에 없는 인용"), el("td", {}, "해당 없음"), el("td", {}, `${result.fake}개`)))) : "",
    human?.total ? el("p", {}, `영상을 보면서 사람이 체크한 판정 ${human.total}개 가운데 ${human.ok}개가 맞았습니다.`) : "",
    ...(result ? result.parts.map((p) => el("details", {}, el("summary", {}, `${p.name}: 틀린 문제 보기`),
      ...wrong(p).map((r) => el("p", { className: "miss" }, `“${r.q}”`, el("span", {}, `정답 ${r.right}. 낱말만 보기 ${r.easy}${r.ai === null ? "" : `, AI ${r.ai}`}`))))) : []),
    el("div", { className: "row" }, ai ? "" : el("span", {}, "AI 칸은 AI가 연결되어 있을 때 잴 수 있습니다."), go),
    el("p", {}, "연습하면서 남긴 말, 배운 것, 체크, 고친 질문, 모니터 보고서에 적은 것, 직접 들은 국감의 받아 적은 글, 내 소개를 지우고 처음처럼 시작합니다. 회의록과 판정은 그대로 있습니다. ",
      el("button", { type: "button", className: "link", onclick: async () => {
        if (!confirm("연습 기록을 지울까요? 모니터 보고서에 적은 것도 지워지고 되돌릴 수 없습니다. 필요하면 먼저 엑셀로 받아 두세요.")) return;
        try { await post("forget"); ["name", "me", "hello"].forEach((k) => mine(k, "")); location.reload(); } catch (e) { kerr(e); }
      } }, "연습 기록 지우기")));
}
document.querySelectorAll("[data-know]").forEach((b) => b.onclick = () => openKnow(b.dataset.know).catch(kerr));
$("#toknow").onclick = () => { $("#know").showModal(); openKnow("criteria").catch(kerr); };
$("#kclose").onclick = () => $("#know").close();
$("#kreset").onclick = () => { $("#kbody").value = know.default; };
$("#ksave").onclick = async () => {
  try { await post("knowledge/" + know.name, { body: $("#kbody").value, who: kwho() }); $("#know").close(); state = { ...state, ...await api("state") }; }
  catch (e) { kerr(e); }
};
