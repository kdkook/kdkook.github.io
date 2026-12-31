// 증인석에 앉아 보기: 봉사자가 기관장 자리에 앉아 답합니다. 묻는 쪽은 AI이고, 답을 들을 때마다 판정하고 되물을지 받아들일지 스스로 고릅니다.
// 기관장 역할은 언제나 사람이 합니다. 실제 기관장이 하지 않은 말을 AI가 지어내지 않게 하기 위해서입니다.
async function stand() {
  const box = $("#stand"), cv = el("canvas", { ariaHidden: "true" }), g = cv.getContext("2d"), still = matchMedia("(prefers-reduced-motion: reduce)").matches, R = window.SpeechRecognition || window.webkitSpeechRecognition;
  const body = el("div", { className: "sbody" }), TIME = 20000;
  let W, H, on = true, heat = 0, lamp = 0, asking = 0, left = 1, run1 = 0, rec = null, hands = false, seat = 3, seats = [];
  box.replaceChildren(cv, body, el("div", { className: "splate", ariaHidden: "true" }, el("b", {}, "기상청장"), "연습"), el("button", { type: "button", className: "rx", onclick: () => box.close() }, "닫기"));
  box.onclose = () => { on = false; run1++; rec?.abort?.(); window.speechSynthesis?.cancel(); ro.disconnect(); box.replaceChildren(); if (document.body.dataset.view === "home" && !document.querySelector("dialog[open]")) tvPlay(); };
  box.showModal(); tvStop(); window.speechSynthesis?.cancel();

  /* 증인석에서 올려다본 국감장. 자리와 사람은 그림이고, 실제 의원이 아닙니다 */
  const fit = () => {
    const r = box.getBoundingClientRect(), k = Math.min(devicePixelRatio || 1, 2); W = r.width; H = r.height; cv.width = W * k; cv.height = H * k; g.setTransform(k, 0, 0, k, 0, 0); seats = [];
    const small = W < 700;
    [[small ? 7 : 13, 0.125, 0.5, 0.6], [small ? 6 : 11, 0.2, 0.56, 0.8], [small ? 5 : 9, 0.31, 0.64, 1.08]].forEach(([n, y, wide, z], row) => { for (let i = 0; i < n; i++) { const u = n > 1 ? i / (n - 1) * 2 - 1 : 0, k = (i * 7 + row * 5) % 11; seats.push({ bob: k % 4 === 1, tall: 0.94 + k * 0.014, wide: 0.44 + (k % 5) * 0.022, tilt: ((k % 3) - 1) * 0.02, row, i, n, x: W / 2 + u * W * wide * (small ? 0.94 : 0.8), y: H * (y + 0.05 * u * u * (row + 1)), z: z * (small ? Math.min(W / 7.4, 58) : Math.min(W / 17, H / 7.6)), on: 0 }); } });
  };
  fit(); const ro = new ResizeObserver(fit); ro.observe(box);
  const draw = (n) => {
    if (!on) return;
    g.clearRect(0, 0, W, H); lamp += ((asking ? 1 : 0.32) - lamp) * 0.06; const press = heat * 0.5 + (1 - left) * 0.5, front = seats.filter((s) => s.row === 2), who = front[seat % front.length];
    let w = g.createRadialGradient(W / 2, -H * 0.1, 0, W / 2, -H * 0.1, H * 0.95); w.addColorStop(0, `rgba(236,208,154,${0.2 + 0.08 * lamp})`); w.addColorStop(1, "rgba(236,208,154,0)"); g.fillStyle = w; g.fillRect(0, 0, W, H);
    for (const s of seats) {
      s.on += ((s === who ? 1 : 0) - s.on) * 0.08;
      const z = s.z, talk = s === who && asking && !still ? Math.sin(n / 90) * z * 0.012 + Math.sin(n / 37) * z * 0.008 : 0, y = s.y + talk, near = 0.34 + 0.22 * s.row, v = Math.min(1, near * (1 - press * 0.45) + s.on * lamp * 0.75);
      if (s.on > 0.05) { const h = g.createRadialGradient(s.x, y - z * 0.1, 0, s.x, y, z * 2.3); h.addColorStop(0, `rgba(236,208,154,${0.4 * s.on * lamp})`); h.addColorStop(1, "rgba(236,208,154,0)"); g.fillStyle = h; g.fillRect(s.x - z * 2.3, y - z * 2.3, z * 4.6, z * 4.6); }
      // 뒤에서 빛을 받는 사람들. 아래로 갈수록 어둠에 잠깁니다
      const h = z * s.tall, bw = z * s.wide, up = s.on * lamp, rim = g.createLinearGradient(0, y - h * 0.42, 0, y + z * 0.5), fill = g.createLinearGradient(0, y - h * 0.4, 0, y + z * 0.55);
      rim.addColorStop(0, `rgba(248,226,182,${0.95 * v})`); rim.addColorStop(0.55, `rgba(236,208,154,${0.42 * v})`); rim.addColorStop(1, "rgba(236,208,154,0)");
      fill.addColorStop(0, `rgb(${44 + 60 * up},${39 + 50 * up},${32 + 30 * up})`); fill.addColorStop(0.5, `rgb(${22 + 24 * up},${21 + 19 * up},${23 + 10 * up})`); fill.addColorStop(1, "#0b0c11");
      g.fillStyle = fill; g.strokeStyle = rim; g.lineWidth = Math.max(1, z * 0.022); g.lineJoin = "round";
      if (s.bob) { g.beginPath(); g.moveTo(s.x - z * 0.24, y + z * 0.1); g.bezierCurveTo(s.x - z * 0.3, y - h * 0.5, s.x + z * 0.3, y - h * 0.5, s.x + z * 0.24, y + z * 0.1); g.closePath(); g.fill(); g.stroke(); }
      g.beginPath(); g.moveTo(s.x - bw, y + z * 0.62); g.bezierCurveTo(s.x - bw * 0.98, y + z * 0.26, s.x - bw * 0.62, y + z * 0.2, s.x - z * 0.1, y + z * 0.1); g.lineTo(s.x + z * 0.1, y + z * 0.1); g.bezierCurveTo(s.x + bw * 0.62, y + z * 0.2, s.x + bw * 0.98, y + z * 0.26, s.x + bw, y + z * 0.62); g.fill(); g.stroke();
      if (!s.bob) { g.beginPath(); g.ellipse(s.x + z * s.tilt, y - h * 0.15, z * 0.165, h * 0.235, s.tilt * 2, 0, 7); g.fill(); g.stroke(); }
      const dy = s.y + z * 0.5, dw = z * 0.68; g.fillStyle = "#0c0d12"; g.beginPath(); g.roundRect(s.x - dw, dy, dw * 2, z * 0.4, z * 0.05); g.fill(); g.strokeStyle = `rgba(236,208,154,${0.3 + 0.4 * v})`; g.beginPath(); g.moveTo(s.x - dw, dy); g.lineTo(s.x + dw, dy); g.stroke();
      g.strokeStyle = `rgba(236,208,154,${0.35 + 0.4 * v})`; g.beginPath(); g.moveTo(s.x + z * 0.5, dy); g.quadraticCurveTo(s.x + z * 0.5, dy - z * 0.16, s.x + z * 0.36, dy - z * 0.2); g.stroke();
      if (s.on > 0.3 && asking) { g.fillStyle = "#ff5a48"; g.beginPath(); g.arc(s.x + z * 0.36, dy - z * 0.2, z * 0.04, 0, 7); g.fill(); }
    }
    w = g.createLinearGradient(0, H * 0.3, 0, H * 0.62); w.addColorStop(0, "rgba(7,8,11,0)"); w.addColorStop(1, "#07080b"); g.fillStyle = w; g.fillRect(0, H * 0.3, W, H);
    // 내 책상과 마이크. 남은 시간은 책상 모서리의 빛으로 줄어듭니다
    const ty = H - (W < 700 ? 58 : 74); g.fillStyle = "#101218"; g.fillRect(0, ty, W, H - ty); g.fillStyle = "rgba(243,241,236,.16)"; g.fillRect(0, ty, W, 2);
    const len = W * left; w = g.createLinearGradient(W / 2 - len / 2, 0, W / 2 + len / 2, 0); const hot = left < 0.25 && left > 0 ? "255,139,126" : "236,208,154"; w.addColorStop(0, `rgba(${hot},0)`); w.addColorStop(0.5, `rgba(${hot},1)`); w.addColorStop(1, `rgba(${hot},0)`); g.fillStyle = w; g.fillRect(W / 2 - len / 2, ty - 1, len, 4);
    if (press > 0.02) { w = g.createRadialGradient(W / 2, H * 0.62, H * 0.3, W / 2, H * 0.62, Math.max(W, H) * 0.75); w.addColorStop(0, "rgba(0,0,0,0)"); w.addColorStop(1, `rgba(0,0,0,${0.75 * press})`); g.fillStyle = w; g.fillRect(0, 0, W, H); }
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);

  const say = async (text, line) => {
    const id = run1; asking = 1; let done = false;
    if (voice) { const u = new SpeechSynthesisUtterance(text); Object.assign(u, { voice, lang: "ko-KR", rate: 1.06, onend: () => { done = true; } }); speechSynthesis.cancel(); speechSynthesis.speak(u); }
    const t0 = Date.now(), T = 500 + text.length * (voice ? 142 : 88); line.n = -1;
    while (on && id === run1 && !done && Date.now() - t0 < T * (voice && speechSynthesis.speaking ? 1.5 : 1)) { lit(line, text, (Date.now() - t0) / T); await sleep(70); }
    asking = 0; if (on && id === run1) lit(line, text, 1); return on && id === run1;
  };

  const { scenes, turns } = await api("stand"); if (!on) return;
  const pick = () => {
    run1++; rec?.abort?.(); window.speechSynthesis?.cancel(); left = 1; heat = 0; asking = 0; box.dataset.step = "pick";
    const own = el("input", { maxLength: 200, ariaLabel: "내 질문", placeholder: "국감에서 묻고 싶은 말을 적어 보세요" });
    body.replaceChildren(el("h2", {}, "기상청장 자리에 앉아 보세요"), el("p", { className: "slead" }, "내 질문이 통하는지 국감 전에 시험하는 연습입니다. 기관장이 되어 답하면, AI가 빠져나간 답인지 보고 되묻습니다. 무엇을 언제까지 할지 나오면 끝납니다."),
      el("ul", { className: "spick" }, ...scenes.map((s) => el("li", {}, el("button", { type: "button", onclick: () => go(s) }, el("b", {}, s.topic), el("span", {}, s.now ? `실제 답: “${s.now.text}”` : "올해 회의록에서 찾지 못한 문제"))))),
      el("form", { className: "sown", onsubmit: (e) => { e.preventDefault(); const q = own.value.trim(); if (q.length < 6) { own.focus(); return; } go({ topic: "", call: q }); } }, own, el("button", { type: "submit" }, "내 질문으로 해 보기")),
      el("p", { className: "snote" }, "묻는 사람은 AI이고 실제 의원이 아닙니다. 준비된 질문은 회의록과 처리결과보고서에서 가져왔습니다."));
  };

  // 답 하나를 듣습니다: 말, 글, 또는 보기
  const hear = (s, turn, live1) => new Promise((ok) => {
    const id = run1, inp = el("input", { maxLength: 300, ariaLabel: "내 답변", placeholder: R ? "말하거나 적어서 답하세요" : "기관장처럼 답하세요" }), mic = el("button", { type: "button", className: "smic", ariaLabel: "말로 답하기", hidden: !R });
    mic.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/></svg>';
    let over = false, busy = false, last = ""; const t0 = Date.now();
    const end = (text) => { if (over || !text.trim()) return; over = true; clearInterval(tick); rec?.abort?.(); rec = null; row.remove(); ok(text.trim()); };
    const tick = setInterval(() => { if (!on || id !== run1) { clearInterval(tick); over = true; rec?.abort?.(); return; } left = Math.max(0, 1 - (Date.now() - t0) / TIME); }, 60);
    const peek = async () => {                       // 말하는 동안에도 지금까지의 답을 봅니다
      const text = inp.value.trim(); if (busy || text === last || text.length < 4) return; busy = true; last = text;
      try { const r = await post("stand", { quick: 1, text }); if (!over) verdict(live1, r, true); } catch { /* 답을 마치면 다시 봅니다 */ }
      busy = false; if (!over && inp.value.trim() !== last) peek();
    };
    const listen = () => {
      if (rec) { rec.stop(); return; }
      const r = rec = new R(); Object.assign(r, { lang: "ko-KR", interimResults: true }); mic.classList.add("on"); inp.placeholder = "듣고 있습니다"; window.speechSynthesis?.cancel();
      const off = () => { if (rec === r) rec = null; mic.classList.remove("on"); inp.placeholder = "말하거나 적어서 답하세요"; };
      r.onresult = (e) => { if (over) return; hands = true; inp.value = [...e.results].map((x) => x[0].transcript).join(" ").replace(/\s+/g, " "); peek(); if (e.results[e.results.length - 1].isFinal) end(inp.value); };
      r.onerror = (e) => { off(); if (e.error === "not-allowed") { hands = false; inp.placeholder = "마이크가 꺼져 있습니다. 글로 답해 주세요"; } }; r.onend = off;
      try { r.start(); } catch { off(); }
    };
    mic.onclick = listen; inp.oninput = peek;
    const real = s.now || s.was, eg = turn === 1 ? ["종합적으로 검토하겠습니다", ...(real ? [real.text] : [])] : ["예산이 확보되는 대로 추진하겠습니다", "내년 6월까지 마치고 결과를 보고드리겠습니다"];
    const row = el("div", { className: "sans" }, el("form", { onsubmit: (e) => { e.preventDefault(); end(inp.value); } }, mic, inp, el("button", { type: "submit" }, "답변하기")),
      el("p", { className: "sayeg" }, ...eg.map((t, i) => el("button", { type: "button", onclick: () => end(t) }, turn === 1 && i ? el("i", {}, `${s.now ? 2026 : 2025}년 실제 답`) : "", t))));
    body.append(row); if (hands && R) listen(); else if (matchMedia("(pointer: fine)").matches) inp.focus({ preventScroll: true });
  });
  const due = (r) => (r.label === "약속" ? (r.due ? `기한 ${r.due}` : "했다고 답함") : "기한 없음");
  const verdict = (node, r, soft) => { node.className = `sver t-${word(r.label === "약속" ? "진전" : r.label)}${soft ? " soft" : ""}`; node.replaceChildren(el("b", {}, r.label), el("span", {}, due(r))); };

  const go = async (s) => {
    const id = ++run1, talk = [], log = []; window.speechSynthesis?.cancel(); heat = 0; left = 1; box.dataset.step = "ask"; seat = 1 + Math.floor(Math.random() * 3);
    let ask = s.call, r = null;
    for (let turn = 1; turn <= turns; turn++) {
      const line = el("blockquote", { className: "sq" }), v = el("p", { className: "sver", ariaLive: "polite" }), mineText = el("p", { className: "sme", hidden: true }), why = el("p", { className: "swhy" });
      if (turn > 1) seat += 1;
      body.replaceChildren(el("p", { className: "sturn" }, ["질의", "첫 번째 되물음", "두 번째 되물음"][turn - 1]), line, mineText, v, why);
      if (!await say(ask, line)) return;
      const text = await hear(s, turn, v); if (!on || id !== run1) return;
      mineText.hidden = false; mineText.textContent = text; why.textContent = "AI가 답변을 살피고 있습니다"; body.classList.add("think");
      const quick = await post("stand", { quick: 1, text }).catch(() => null); if (!on || id !== run1) return;
      if (quick) { markInto(mineText, text, quick.label === "단순 설명" ? "" : quick.quote, quick.label === "약속" ? "약속" : quick.label); verdict(v, quick); }
      try { r = await post("stand", { topic: s.topic, question: s.call, text, turn, talk }); } catch (e) { body.classList.remove("think"); if (on && id === run1) { why.textContent = e.message; await sleep(1800); turn--; continue; } return; }
      if (!on || id !== run1) return;
      body.classList.remove("think"); markInto(mineText, text, r.label === "단순 설명" ? "" : r.quote, r.label); verdict(v, r); sound.hit(r.label === "약속"); why.textContent = r.reason || ""; heat = r.label === "약속" ? 0 : Math.min(1, heat + 0.4);
      log.push({ ask, text, r }); talk.push(["a", text], ["q", r.say]); ask = r.say;
      await sleep(still ? 400 : r.reason ? 2300 : 1300); if (!on || id !== run1) return;
      if (r.done) break;
    }
    const line = el("blockquote", { className: "sq" }); body.replaceChildren(el("p", { className: "sturn" }, "질의를 마칩니다"), line); left = 0; if (!await say(ask, line)) return;
    await sleep(500); if (on && id === run1) close1(s, log);
  };

  const close1 = (s, log) => {
    const k = log.findIndex((x) => x.r.label === "약속" && (x.r.due || x.r.did)), got = k >= 0, best = got && k ? log[k].ask : log.length > 1 ? log[1].ask : "", full = [s.call, best].filter(Boolean).join(" ");
    box.dataset.step = "end"; heat = 0; left = 1; body.scrollTop = 0;
    const keep = s.topic ? el("button", { type: "button", className: "link", onclick: async () => {      // 통한 질문은 내년 질문지로 넘어갑니다
      keep.disabled = true;
      try { await post("real"); const y = twice?.year || 2026, t = (await api(`result?agency=${encodeURIComponent("기상청")}&year=${y}`)).tracks.find((t) => t.past.topic === s.topic); await post("ask/" + t.past.id, { year: y, text: full }); keep.textContent = "질문지에 담았습니다"; }
      catch { keep.disabled = false; keep.textContent = "다시 담기"; }
    } }, "이 질문을 질문지에 담기") : el("button", { type: "button", className: "link", onclick: (e) => copy(full, e.currentTarget) }, "질문 복사하기");
    const it = s.now && twice?.items.find((i) => i.topic === s.topic);
    body.replaceChildren(el("h2", {}, got ? (k ? `${["", "한", "두"][k]} 번 되물으니 기한이 나왔습니다` : "첫 답에서 기한이 나왔습니다") : "끝까지 기한이 나오지 않았습니다"),
      el("ol", { className: "slog" }, ...log.map((x) => el("li", {}, el("p", {}, x.ask), el("p", { className: "a" }, `“${x.text}”`), el("p", { className: "sver t-" + word(x.r.label === "약속" ? "진전" : x.r.label) }, el("b", {}, x.r.label), el("span", {}, due(x.r)))))),
      s.was ? el("div", { className: "sreal" }, el("p", {}, el("b", {}, "실제 국감에서는")), el("p", {}, el("b", {}, "2025"), `“${s.was.text}”`), el("p", {}, el("b", {}, "2026"), s.now ? `“${s.now.text}”` : "회의록에서 이 문제를 묻는 말을 찾지 못했습니다")) : "",
      el("p", { className: "row" }, el("button", { type: "button", className: "onward", onclick: () => { box.close(); const i = it || twice?.items[0]; run(() => playTwice(i, i?.topic)); } }, "앱이 이 말을 잡아내는 순간 보기"), el("button", { type: "button", className: "link", onclick: pick }, "다른 질문 받아 보기"), it ? el("button", { type: "button", className: "link", onclick: () => { box.close(); theater(it).catch(fail); } }, "두 해의 영상 나란히 듣기") : "", keep));
  };
  pick();
}
$("#tostand").onclick = () => run(stand);
