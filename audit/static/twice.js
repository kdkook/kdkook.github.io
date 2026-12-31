// 두 해의 말: 작년 답변과 올해 답변을 마주 놓고, 그 말이 나온 순간을 틀고, 그림 한 장으로 남기고, 귓속말로 알려 줍니다.
const SAME = { "같은 답변 반복": "작년과 같은 답", "기한 미뤄짐": "기한이 미뤄짐", "진전 있음": "나아간 답" };
const same1 = (i) => (i.link === "다른 질문" && i.status === "같은 답변 반복" ? "앞으로 하겠다는 답" : SAME[i.status]);
let twice = null;
const playTwice = (item = twice?.items[0], skip = "") => playReal(item ? Math.max(0, item.at - 23) : 7990, skip);      // skip: 방금 나란히 들은 말이면 다시 가르지 않습니다

function drawTwice(d) {
  if (!d) return;
  twice = d;
  const said = d.items.filter((i) => i.now), rest = d.items.filter((i) => !i.now);
  const trace = el("ol", { className: "trace", hidden: true, ariaLive: "polite" });
  const look = el("div", { className: "chips" }, ...rest.map((i) => el("button", { type: "button", ariaPressed: "false", onclick: async () => {      // 에이전트가 회의록 전체를 다시 뒤지는 것을 그 자리에서 보여 줍니다
    const bs = [...look.children]; bs.forEach((b, k) => { b.disabled = true; b.ariaPressed = String(rest[k] === i); });
    trace.hidden = false; trace.replaceChildren(el("li", {}, "올해 회의록 전체를 다시 찾고 있습니다."));
    try {
      fail(); await post("real");
      const t = (await api(`result?agency=${encodeURIComponent(d.agency)}&year=${d.year}`)).tracks.find((t) => t.past.topic === i.topic);
      await search({ past_id: t.past.id }, trace, {});
    } catch (e) { trace.hidden = true; fail(e); }
    bs.forEach((b) => { b.disabled = false; });
  } }, i.topic)));
  $("#twice").replaceChildren(
    el("div", { className: "tw yrs" }, el("span"), ...[d.prev, d.year].map((y) => el("b", {}, String(y), el("a", { href: d.sources[y], target: "_blank", rel: "noopener", ariaLabel: `${y}년 회의록 원문` }, "회의록 원문"))), el("span")),
    ...said.map((i) => el("div", { className: "tw t-" + word(i.status === "진전 있음" ? "진전" : "조건부") },
      el("button", { type: "button", className: "hit", ariaLabel: `${i.topic}, ${clock(i.at)}부터 보기`, onclick: () => run(() => playTwice(i)) }),
      el("p", { className: "tp" }, el("b", {}, i.topic), el("span", {}, same1(i)), LINK[i.link] ? el("small", {}, LINK[i.link]) : ""),
      ...[[i.was, "was"], [i.now, ""]].map(([x, c]) => el("blockquote", { className: c }, x.q ? el("small", {}, x.q) : "", `“${x.text}”`)),
      el("p", { className: "act" }, el("span", {}, clock(i.at)), cardButton({ ...d, ...i, ready: true })))),
    el("p", { className: "twnote" }, "작은 글씨는 의원이 물은 것을 짧게 줄인 말입니다. 답변은 회의록 그대로입니다."), el("div", { className: "twrest" }, el("p", {}, el("b", {}, `나머지 ${rest.length}개는 올해 회의록에서 찾지 못했습니다`), "누르면 AI 에이전트가 7시간 회의록을 처음부터 다시 찾습니다."), look, trace, el("button", { type: "button", className: "link", onclick: () => run(async () => { await post("real"); await refresh(); await showRecord(d.agency, d.year); }) }, "기관에 물어볼 말 모두 보기")));
}

/* ---------- 두 해의 답을 그림 한 장으로 ---------- */
const cardButton = (p) => { const b = el("button", { type: "button", className: "link", onclick: async () => { b.disabled = true; try { fail(); await saveCard(p); } catch (e) { fail(e); } b.disabled = false; } }, "그림으로 저장"); return b; };
function lay(g, text, width) {                          // 낱말 단위로 줄을 나눕니다
  const out = []; let line = "";
  for (const w of text.split(/\s+/)) { const t = line ? line + " " + w : w; if (line && g.measureText(t).width > width) { out.push(line); line = w; } else line = t; }
  return line ? [...out, line] : out;
}
async function drawCard(p) {
  await Promise.all([500, 600, 700].map((w) => document.fonts.load(`${w} 40px Pretendard`, "가")));
  const c = el("canvas", { width: 1080, height: 1350 }), g = c.getContext("2d"), font = (w, s) => { g.font = `${w} ${s}px Pretendard, sans-serif`; g.letterSpacing = `${-0.03 * s}px`; }, X = 88, W = 904;
  g.fillStyle = "#0b0d12"; g.fillRect(0, 0, 1080, 1350);
  const glow = g.createRadialGradient(540, 1350, 0, 540, 1350, 760); glow.addColorStop(0, "rgba(236,208,154,.17)"); glow.addColorStop(1, "rgba(236,208,154,0)"); g.fillStyle = glow; g.fillRect(0, 500, 1080, 850);
  for (let r = 0; r < 9; r++) for (let j = 0, n = 26 + r * 7, rad = 330 + r * 38; j < n; j++) {     // 바닥에 의석
    const a = Math.PI * (1.02 + 0.96 * j / (n - 1)), x = 540 + Math.cos(a) * rad * 1.12, y = 1330 + Math.sin(a) * rad * 0.52, t = Math.atan2(Math.cos(a) * 0.52, -Math.sin(a) * 1.12);
    g.strokeStyle = `rgba(236,208,154,${0.3 - r * 0.026})`; g.lineWidth = 6; g.lineCap = "round"; g.beginPath(); g.moveTo(x - Math.cos(t) * 8, y - Math.sin(t) * 8); g.lineTo(x + Math.cos(t) * 8, y + Math.sin(t) * 8); g.stroke();
  }
  g.fillStyle = "#abaeb9"; font(500, 30); g.fillText(`${p.agency} 국정감사`, X, 124);
  g.fillStyle = "#f5f3ee"; font(600, 58); let y = 202; for (const l of lay(g, p.topic, W)) { g.fillText(l, X, y); y += 72; }
  const parts = [[p.prev, p.was, "#abaeb9"], [p.year, p.now || { text: p.clip ? "이 영상에서는 나오지 않았습니다" : "회의록에서 찾지 못했습니다", none: true }, "#ecd09a"]];
  let size = 60; const tall = () => parts.reduce((s, [, q]) => { font(600, size); return s + lay(g, q.none ? q.text : `“${q.text}”`, W - 44).length * size * 1.42 + 150; }, 0);
  while (y + tall() > 1080 && size > 26) size -= 2;
  y += 34;
  parts.forEach(([yr, q, color], i) => {
    const top = y; font(700, 40); g.fillStyle = color; g.fillText(`${yr}년`, X + 44, y + 34); const w = g.measureText(`${yr}년`).width;
    if (q.label) { font(500, 28); g.fillStyle = "#abaeb9"; g.fillText(q.label, X + 44 + w + 22, y + 32); }
    font(600, size); g.fillStyle = q.none ? "#e6a3a0" : i ? "#f5f3ee" : "#c3c6ce"; y += 34 + size * 1.5;
    for (const l of lay(g, q.none ? q.text : `“${q.text}”`, W - 44)) { g.fillText(l, X + 44, y); y += size * 1.42; }
    g.fillStyle = color; g.globalAlpha = i ? 1 : 0.45; g.fillRect(X, top + 2, 5, y - top - size * 0.95); g.globalAlpha = 1; y += 44;
  });
  const foot = g.createLinearGradient(0, 1150, 0, 1350); foot.addColorStop(0, "rgba(11,13,18,0)"); foot.addColorStop(0.5, "rgba(11,13,18,.86)"); foot.addColorStop(1, "rgba(11,13,18,.94)"); g.fillStyle = foot; g.fillRect(0, 1150, 1080, 200);
  g.fillStyle = "#c3c6ce"; font(500, 25);
  g.fillText(p.ready ? "국회회의록에서 옮겼습니다. 2026년 회의록은 임시본입니다." : "회의록과 영상에서 옮긴 말입니다. 원문을 함께 확인하세요.", X, 1262);
  g.fillText("“검토하겠습니다” 추적기  kdkook.github.io/audit", X, 1298);
  return c;
}
async function saveCard(p) {
  const c = await drawCard(p), blob = await new Promise((ok) => c.toBlob(ok, "image/png")), name = `${p.agency} ${p.topic} ${p.prev} ${p.year}.png`;
  const file = new File([blob], name, { type: "image/png" });
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === "AbortError") return; } }
  const a = el("a", { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/* ---------- 귓속말: 화면을 보느라 글을 못 읽어도 되게, 선배가 소리로 알려 줍니다 ---------- */
const hushed = () => mine("whisper") !== "1";
function drawWhisper() {
  const b = $("#whisper"); b.hidden = !voice || !!live?.bymic;
  b.ariaPressed = String(!hushed()); b.textContent = hushed() ? "귓속말 켜기" : "귓속말 끄기";
}
$("#whisper").onclick = () => { mine("whisper", hushed() ? "1" : "0"); drawWhisper(); speechSynthesis.cancel(); if (!hushed()) whisper("작년에 들은 말이 나오면 이렇게 알려 드릴게요."); };
function whisper(text) {
  const me = live;
  if (hushed() || !voice || !me || me.over || me.bymic || me.duo) return;
  const p = me.byCaption && me.player?.setVolume ? me.player : null, u = new SpeechSynthesisUtterance(text), id = me.said = (me.said || 0) + 1;
  if (p && me.loud === undefined) { me.loud = p.getVolume(); p.setVolume(Math.min(me.loud, 28)); }                   // 말하는 동안만 방송 소리를 줄입니다
  const back = () => { if (p && me.said === id && me.loud !== undefined) { p.setVolume(me.loud); me.loud = undefined; } };
  Object.assign(u, { voice, lang: "ko-KR", rate: 1.08, onend: back, onerror: back });
  speechSynthesis.cancel(); speechSynthesis.speak(u); sleep(3000 + text.length * 230).then(back);
}
