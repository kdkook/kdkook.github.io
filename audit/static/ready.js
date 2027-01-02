// 소리와 영상 점검: 발표나 국감 듣기 바로 전에, 쓰는 것들이 이 컴퓨터에서 되는지 하나씩 해 봅니다.
async function ready() {
  const box = $("#ready"), rows = {}, list = el("ul"), tubes = el("div", { className: "tubes" }), sum = el("p", { className: "sum", ariaLive: "polite" }), R = window.SpeechRecognition || window.webkitSpeechRecognition;
  let on = true, rec = null; const left = new Set(["net", "ai", "ear", "voice", "mic", "now", "was"]);
  const row = (k, name, text) => { const b = el("b", {}, name), s = el("span", {}, text), side = el("div"), li = el("li", {}, el("div", {}, b, s), side); rows[k] = { li, s, side }; list.append(li); };
  const set = (k, state, text, ...btn) => { if (!on) return; const r = rows[k]; r.li.className = state; r.s.textContent = text; r.side.replaceChildren(...btn); if (state === "ok") left.delete(k); else if (state === "no") left.add(k); const bad = Object.values(rows).filter((x) => x.li.className === "no").length;
    sum.textContent = !left.size ? "모두 됩니다. 이대로 시작하세요." : bad ? `${bad}가지를 확인해 주세요. 안 되는 것은 옆의 글대로 하면 됩니다.` : ""; };
  const btn = (t, f) => el("button", { type: "button", onclick: f }, t);
  row("net", "앱", ""); row("ai", "AI", ""); row("ear", "듣고 적기", ""); row("voice", "읽어 주는 소리", ""); row("mic", "마이크", ""); row("tab", "생중계 소리", ""); row("now", "2026년 영상", ""); row("was", "2025년 영상", "");
  box.replaceChildren(el("h2", { id: "readyt" }, "소리와 영상 점검"), el("p", {}, "발표하거나 국감을 듣기 바로 전에, 그때 쓸 컴퓨터와 인터넷으로 해 보세요. 1분이면 됩니다."), list, tubes, sum,
    el("div", { className: "row" }, btn("연습 기록 지우러 가기", () => { box.close(); $("#know").showModal(); openKnow("test").then(() => $("#ktest").scrollTo({ top: 1e6 })).catch(kerr); }), el("button", { type: "button", className: "primary", onclick: () => box.close() }, "닫기")));
  box.onclose = () => { on = false; rec?.abort?.(); window.speechSynthesis?.cancel(); box.replaceChildren(); if (document.body.dataset.view === "home") tvPlay(); };
  box.showModal(); tvStop();
  const net = async () => {
    const t = Date.now(), sec = () => Math.round((Date.now() - t) / 1000);
    while (on && window.WEB && !WEB.up) { set("net", "go", `받고 있습니다. ${sec()}초째입니다. 이 컴퓨터에서 처음이면 1분 넘게 걸릴 수 있습니다`); await sleep(500); }
    try { await post("hint", { text: "검토하겠습니다", agency: "기상청" }); set("net", "ok", window.WEB ? "켜졌습니다. 이제 이 컴퓨터에서는 인터넷이 끊겨도 열립니다" : "켜졌습니다"); } catch { set("net", "no", "켜지지 않았습니다. 인터넷을 확인하고 새로고침하세요", btn("다시", net)); }
  };
  const ai = async (d) => { set("ai", "go", "질문에 답을 하나 받아 봅니다"); const t = Date.now(), s = d.scenes[0]; try { const r = await post("stand", { topic: s.topic, question: s.call, text: "종합적으로 검토하겠습니다", turn: 1 }); const sec = Math.max(1, Math.round((Date.now() - t) / 1000)); if (r.ai) set("ai", "ok", `${sec}초 만에 답했습니다`); else set("ai", "no", "지금은 AI 답을 받지 못했습니다. 다시 눌러 보세요. 그래도 안 되면 미리 적어 둔 말로 이어집니다", btn("다시", () => ai(d))); } catch { set("ai", "no", "답을 받지 못했습니다", btn("다시", () => ai(d))); } };
  // 컴퓨터 목소리로 만든 질의 한 토막을, 실제 국감을 들을 때와 똑같이 AI에게 들려줍니다. 끝나면 지웁니다
  const ear = async () => {
    const who = { agency: "점검용 기관", year: 2026 }, t = Date.now(), again = btn("다시", ear); let made = false;
    if (!state.ears) return set("ear", "no", "지금은 AI가 듣지 못합니다. 국감을 들으면 크롬이 대신 받아 적습니다", again);
    set("ear", "go", "짧은 질의 하나를 AI에게 들려줍니다. 20초쯤 걸립니다");
    try {
      const ctx = new OfflineAudioContext(1, RATE, RATE), a = await ctx.decodeAudioData(await (await fetch("static/check.mp3")).arrayBuffer());
      const s = await post("live/start", { ...who, hearing: true, title: "소리 점검 국정감사" }); made = true;
      const x = a.getChannelData(0), buf = [], e1 = Object.create(Ears.prototype), d = { lines: [] }; for (let k = 0; k < x.length; k += 4096) buf.push(x.slice(k, k + 4096));
      e1.send = (one) => post(`live/${s.sid}/listen`, one);                    // 실제로 들을 때와 같은 길로 보냅니다. 거절되면 나눠서 다시 보내는 것까지
      for (const p of await e1.ask({ at: 0, sec: a.duration, buf, pic: "" })) { if (p.err) throw p.err; if (p.raw?.length) d.lines.push(...(await post(`live/${s.sid}/put`, p)).lines); }
      const m = d.lines.filter((l) => l.who === "member");
      if (!m.length) throw new Error(d.lines.length ? `들은 말: ${d.lines.map((l) => l.text).join(" ").slice(0, 60)}` : "적힌 말이 없습니다.");
      const e = (await post("eyes", { ...who, who: m[0].name })).items, sec = Math.round((Date.now() - t) / 1000);
      set("ear", e.length ? "ok" : "no", e.length ? `${sec}초 만에 ${d.lines.length}줄을 적었습니다. 질의에서 찾은 것: ${e.map((x) => x.kind).join(", ")}` : `받아 적기는 됩니다. 질의에 들어 있는 것은 찾지 못했습니다`, again);
    } catch (e) { set("ear", "no", `AI가 듣지 못했습니다. ${e?.message || ""} 잠시 뒤 다시 해 보세요. 그래도 안 되면 크롬이 대신 받아 적습니다`, again); }
    if (made) await api(`hearing?agency=${encodeURIComponent(who.agency)}&year=${who.year}`, { method: "DELETE" }).then(refresh).catch(() => {});
  };
  const speak1 = () => { if (!voice) { set("voice", "no", "이 브라우저에는 한국어 목소리가 없습니다. 글로만 나옵니다"); return; } const u = new SpeechSynthesisUtterance("소리가 들리시나요?"); Object.assign(u, { voice, lang: "ko-KR" }); speechSynthesis.cancel(); speechSynthesis.speak(u); set("voice", "go", "방금 “소리가 들리시나요?”라고 말했습니다", btn("들려요", () => set("voice", "ok", "들립니다")), btn("안 들려요", () => set("voice", "no", "컴퓨터 소리를 켜고, 스피커 선을 확인하세요", btn("다시", speak1)))); };
  const mic = () => {
    if (!R) { set("mic", "no", "이 브라우저는 말로 답하기를 지원하지 않습니다. 컴퓨터의 크롬에서 여세요"); return; }
    const r = rec = new R(); let got = ""; Object.assign(r, { lang: "ko-KR", interimResults: true }); set("mic", "go", "“검토하겠습니다”라고 말해 보세요");
    r.onresult = (e) => { got = [...e.results].map((x) => x[0].transcript).join(" "); rows.mic.s.textContent = `“${got}”`; };
    r.onerror = (e) => { got = ""; set("mic", "no", e.error === "not-allowed" ? "막혀 있습니다. 주소 왼쪽 단추를 눌러 마이크를 허용하세요" : e.error === "network" ? "음성 인식에 연결하지 못했습니다. 다른 인터넷으로 해 보세요" : "듣지 못했습니다. 가까이에서 조금 크게 말하세요", btn("다시", mic)); };
    r.onend = () => { if (got) set("mic", "ok", `“${got}”라고 들었습니다`, btn("다시", mic)); else if (rows.mic.li.className === "go") set("mic", "no", "듣지 못했습니다. 가까이에서 조금 크게 말하세요", btn("다시", mic)); };
    try { r.start(); } catch { set("mic", "no", "마이크를 켜지 못했습니다", btn("다시", mic)); }
  };
  const tube = async (k, id, at) => {
    set(k, "go", "틀어 봅니다"); let state = "";
    try {
      await youtubeApi(); if (!on) return;
      const f = el("iframe", { allow: "autoplay; encrypted-media", referrerPolicy: "strict-origin-when-cross-origin", title: k === "now" ? "2026년 영상" : "2025년 영상", src: `https://www.youtube.com/embed/${id}?start=${Math.floor(at)}&autoplay=1&mute=1&controls=0&rel=0&playsinline=1&enablejsapi=1&origin=${encodeURIComponent(location.origin)}` }); tubes.append(f);
      const p = new YT.Player(f, { events: { onReady: () => { p.mute?.(); p.playVideo?.(); }, onError: () => { state = "bad"; } } });
      for (let i = 0; i < 125 && on && !state; i++) { await sleep(200); if ((p.getCurrentTime?.() || 0) > at + 0.4) state = "ok"; }
      if (on) p.pauseVideo?.();
    } catch { state = "bad"; }
    if (state === "ok") set(k, "ok", "나옵니다"); else set(k, "no", "나오지 않습니다. 시연에서는 글로 이어집니다. 광고 차단을 끄거나 다른 인터넷으로 해 보세요", btn("다시", () => tube(k, id, at)));
  };
  set("voice", "", "한마디를 읽어 드립니다", btn("들어 보기", speak1)); set("mic", "", "말로 답하기에 씁니다", btn("말해 보기", mic));
  if (CAN_HEAR) set("tab", "ok", "이 브라우저에서 들을 수 있습니다. 처음 들을 때 뜨는 창에서 허용을 누르세요"); else set("tab", "no", "앱이 직접 듣지 못합니다. 컴퓨터의 크롬이나 엣지에서 여세요");
  twice ||= (await api("reel")).twice; if (!on) return;
  for (const k of ["ai", "ear", "now", "was"]) set(k, "", "앞의 점검이 끝나면 해 봅니다");
  await net(); if (!on) return;                                     // 한꺼번에 받으면 서로 느려져서 하나씩 합니다
  await ai(await api("stand")); if (!on) return;
  await ear(); if (!on) return;
  tube("now", twice.video, twice.items[0].at); tube("was", twice.prev_video, twice.items[0].was.at[0]);
}
$("#toready").onclick = () => run(ready);
// 주소 뒤에 #v=영상번호,초 를 붙이면 그 국감의 시작 화면으로 바로 갑니다. 다른 위원에게 들을 자리를 보낼 때 씁니다
const jump2 = location.hash.match(/^#v=([\w-]{11})(?:,(\d+))?$/);
if (jump2) addEventListener("load", () => run(() => { goto1("find"); return plan({ video: jump2[1], at: Number(jump2[2]) || 0, go: (h, to) => playYouTube(h, to) }); }));
if (location.hash === "#check") addEventListener("load", () => ready().catch(fail));
