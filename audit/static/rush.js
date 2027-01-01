// 7시간을 30초로: 기상청 국감 하루를 의석 위에서 빠르게 돌립니다. 영상 없이 회의록의 말과 시각만으로 그립니다.
async function rush() {
  const [d, lines] = await Promise.all([api("reel"), api("real/lines")]); twice ||= d.twice;
  const box = $("#rush"), cv = el("canvas", { ariaHidden: "true" }), g = cv.getContext("2d"), still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const when = el("b"), who = el("span"), said = el("p", { className: "rsaid" }), card = el("div", { className: "rcard", hidden: true }), fin = el("div", { className: "rfin", hidden: true });
  const num = (name) => { const b = el("dd", {}, "0"); return [b, el("div", {}, el("dt", {}, name), b)]; }, [nMem, a] = num("질의한 의원"), [nTurn, b] = num("질의"), [nAsk, c] = num("질의 시간"), [nWill, e] = num("‘하겠습니다’");
  box.replaceChildren(cv, el("header", {}, el("p", { className: "rwhen" }, when, who), el("dl", {}, a, b, c, e)), said, card, fin, sound.button(), el("button", { type: "button", className: "rx", onclick: () => box.close() }, "닫기"));
  box.showModal(); tvStop(); sound.start();
  const [t0, t1] = d.span, [r0, r1] = d.recess || [t1, t1], names = [...new Set(d.blocks.map((x) => x.who))], moments = d.twice.items.filter((i) => i.now).sort((x, y) => x.at - y.at);
  const will = (x) => (x.match(/하겠습니다/g) || []).length, RUN = 21000, HOLD = 2600;
  let W, H, seats, own, pod, waves = [], sparks = [];
  const fit = () => {
    const r = box.getBoundingClientRect(), k = Math.min(devicePixelRatio || 1, 2); W = r.width; H = r.height; cv.width = W * k; cv.height = H * k; g.setTransform(k, 0, 0, k, 0, 0);
    const cx = W / 2, cy = H * (W < 700 ? 0.8 : 0.9), R = W < 700 ? W * 0.47 : Math.min(Math.max(W * 0.47, H * 0.5), H * 0.98), flat1 = Math.min(W < 700 ? 1.9 : 0.72, (cy - H * (W < 700 ? 0.27 : 0.2)) / R); seats = [];
    for (let i = 0; i < 13; i++) { const q = 0.36 + 0.64 * i / 12, n = Math.round((W < 700 ? 15 : 24) + (W < 700 ? 26 : 62) * q); for (let j = 0; j < n; j++) { const u = j / (n - 1), an = Math.PI * (1.03 + 0.94 * u), tx = -Math.sin(an), ty = Math.cos(an) * flat1, l = Math.hypot(tx, ty); if (Math.abs((u * 6) % 1 - 0.5) > 0.465 && j > 1 && j < n - 2) continue; seats.push({ x: cx + Math.cos(an) * R * q, y: cy + Math.sin(an) * R * q * flat1, q, u, tx: tx / l, ty: ty / l, on: 0, own: null }); } }
    pod = { x: cx, y: cy - H * 0.02 }; own = new Map();
    names.forEach((n, i) => {                          // 의원마다 한 자리. 실제 자리 배치는 아닙니다
      const row = [0.52, 0.84, 0.68][i % 3], u = (i + 0.5) / names.length, s = seats.filter((x) => !x.own).sort((x, y) => Math.abs(x.q - row) * 3 + Math.abs(x.u - u) * 4 - Math.abs(y.q - row) * 3 - Math.abs(y.u - u) * 4)[0]; s.own = n; own.set(n, s);
    });
  };
  fit(); const ro = new ResizeObserver(fit); ro.observe(box);
  let real = 0, last = performance.now(), hold = 0, li = 0, mi = 0, ended = false, block = null, says = 0, turns = 0, asked = 0, wills = 0, seen = new Set(), shown = 0, agencyOn = 0;
  const total = t1 - t0 - (r1 - r0), at = (p) => { const t = t0 + p * total; return t < r0 ? t : t + r1 - r0; }, X = (t) => (Math.min(t, r0) - t0 + Math.max(0, t - r1)) / total;
  const flash = (it) => {
    hold = HOLD; sound.hit(it.status === "진전 있음"); waves.push({ x: pod.x, y: pod.y, at: performance.now(), big: true });
    card.className = "rcard t-" + word(it.status === "진전 있음" ? "진전" : "조건부"); card.hidden = true; void card.offsetWidth; card.hidden = false;
    card.replaceChildren(el("strong", {}, verdict(it)), el("p", {}, el("b", {}, String(d.twice.prev)), `“${it.was.text}”`), el("p", { className: "n" }, el("b", {}, String(d.twice.year)), `“${it.now.text}”`));
  };
  const finish1 = () => {
    ended = true; sound.end(); real = RUN; said.hidden = true; card.hidden = true; fin.hidden = false; who.textContent = "";
    for (; li < lines.length; li++) { says++; if (lines[li][1] === "agency") wills += will(lines[li][3]); } names.forEach((n) => seen.add(n)); turns = d.blocks.length; asked = d.blocks.reduce((s, v) => s + v.end - v.at, 0); count1();
    fin.replaceChildren(el("h2", {}, `의원 ${names.length}명이 ${turns}번, ${hours(asked)} 동안 물었습니다`), el("p", {}, "손으로는 시계를 보며 하나씩 적던 것입니다. 질의에 무엇이 들어 있었는지도 근거와 함께 찾아 두었습니다."),
      el("ul", { className: "rfive" }, ...d.front.five.map((k) => el("li", {}, el("button", { type: "button", onclick: () => { box.close(); $("#full").click(); } }, el("b", {}, k.name), el("span", {}, `의원 ${k.members}명`))))),
      el("p", { className: "row" }, el("button", { type: "button", className: "onward", onclick: () => { box.close(); goto1("find"); } }, "맡은 국감 고르기"), el("button", { type: "button", className: "link", onclick: () => { box.close(); run(() => playReal(d.front.scenes[1].at - 30)); } }, "예시 국감 같이 보기"), el("button", { type: "button", className: "link", onclick: () => { box.close(); $("#full").click(); } }, "채워진 보고서 보기"), el("button", { type: "button", className: "link", onclick: () => { box.close(); goto1("twice"); } }, `지난 지적과 이어진 답 ${moments.length}군데`), el("button", { type: "button", className: "link", onclick: () => { box.close(); rush().catch(fail); } }, "다시 돌리기")));
  };
  const count1 = () => { nMem.textContent = `${seen.size}명`; nTurn.textContent = `${turns}번`; nAsk.textContent = hours(asked); nWill.textContent = `${wills}번`; };
  box.onclick = (ev) => { if (!ended && ev.target.tagName !== "BUTTON") hold = Math.min(hold, 1); };      // 누르면 멈춘 자리에서 바로 넘어갑니다
  const draw = (n) => {
    if (!box.open) { ro.disconnect(); return; }
    const dt = Math.min(60, n - last); last = n;
    if (!ended) { if (hold > 0) { hold -= dt; if (hold <= 0) card.hidden = true; } else real += dt; }
    const t = at(Math.min(1, real / RUN));
    if (!ended) {
      while (li < lines.length && lines[li][0] <= t) { const [, k, , x] = lines[li++]; says++; if (k === "agency") { agencyOn = 1; const w = will(x); wills += w; for (let i = 0; i < w; i++) sound.drop(i, X(t) * 1.4 - 0.7), sparks.push({ x: pod.x, y: pod.y, to: X(t), at: n, dx: (Math.random() - 0.5) * 60 }); } }
      const now = d.blocks.find((v) => t >= v.at && t <= v.end) || null;
      asked = d.blocks.reduce((s, v) => s + Math.max(0, Math.min(t, v.end) - v.at), 0);
      if (now && now !== block) { turns++; seen.add(now.who); const s = own.get(now.who); s.lit = 1; waves.push({ x: s.x, y: s.y, at: n }); }
      block = now; if (n - shown > 110 && hold <= 0 && li) { shown = n; const l = lines[li - 1]; said.replaceChildren(el("b", {}, short(l[2]).replace(/^기상청장 .*/, "기상청장")), l[3].length > 58 ? l[3].slice(0, 58) + "…" : l[3]); }
      when.textContent = dayClock(t); who.textContent = now ? `${short(now.who)} ${now.turn}차 질의` : "진행"; count1();
      if (mi < moments.length && t >= moments[mi].at) flash(moments[mi++]);
      if (real >= RUN && hold <= 0) finish1();
    }
    g.clearRect(0, 0, W, H); waves = waves.filter((w) => n - w.at < 1900); agencyOn *= 0.93;
    const far = Math.max(W, H), dim = hold > 0 || ended ? 0.4 : 1;
    const glow = g.createRadialGradient(pod.x, pod.y, 0, pod.x, pod.y, H * 0.42); glow.addColorStop(0, `rgba(236,208,154,${0.1 + 0.2 * agencyOn})`); glow.addColorStop(1, "rgba(236,208,154,0)"); g.fillStyle = glow; g.fillRect(0, 0, W, H);
    g.lineCap = "round";
    for (const s of seats) {
      const me = s.own && block?.who === s.own && !ended; s.on += ((me ? 1 : 0) - s.on) * 0.2;
      let v = s.own && s.lit ? 0.78 : 0.14; v = Math.max(v, s.on);
      if (!still) for (const w of waves) { const age = (n - w.at) / 1900, r = Math.hypot(s.x - w.x, (s.y - w.y) * 1.4) / far; v = Math.max(v, Math.exp(-(((r - age * 0.9) / 0.05) ** 2)) * (1 - age) * (w.big ? 1 : 0.6)); }
      const z = (W < 700 ? 2.8 : 5.4) * (1.12 - 0.4 * s.q) * (1 + s.on * 0.7), al = (0.22 + 0.78 * v) * (s.on > 0.3 ? 1 : dim);
      g.strokeStyle = `rgba(${Math.round(216 + 20 * v)},${Math.round(218 - 10 * v)},${Math.round(228 - 74 * v)},${al})`; g.lineWidth = z * 0.78;
      g.beginPath(); g.moveTo(s.x - s.tx * z, s.y - s.ty * z); g.lineTo(s.x + s.tx * z, s.y + s.ty * z); g.stroke();
      if (s.on > 0.15 && hold <= 0) { g.strokeStyle = `rgba(236,208,154,${0.5 * s.on})`; g.lineWidth = 1.4; g.beginPath(); g.moveTo(s.x, s.y); g.quadraticCurveTo((s.x + pod.x) / 2, Math.min(s.y, pod.y) - H * 0.05, pod.x, pod.y); g.stroke(); }
    }
    g.textAlign = "center"; g.font = `600 ${W < 700 ? 12 : 15}px Pretendard, sans-serif`;
    for (const [w, s] of own) if (s.lit && (W >= 700 || s.on > 0.2)) { g.fillStyle = s.on > 0.2 ? "#fff6e0" : `rgba(243,241,236,${0.62 * dim})`; g.fillText(short(w), s.x, s.y - (W < 700 ? 10 : 14)); }
    // 하루 한 줄: 의원의 질의는 막대, ‘하겠습니다’는 떨어져 쌓이는 불빛, 작년과 이어진 답변은 금색 기둥
    const L = W * 0.05, Z = W * 0.9, y = H - (W < 700 ? 30 : 40), nowx = ended ? 1 : X(t);
    for (const v of d.blocks) { const x = L + X(v.at) * Z, w = Math.max(1.5, (X(v.end) - X(v.at)) * Z - 2); g.fillStyle = X(v.at) <= nowx ? "rgba(236,208,154,.34)" : "rgba(243,241,236,.1)"; g.fillRect(x, y, w, 12); }
    for (const s of sparks) { const p = still ? 1 : Math.min(1, (n - s.at) / 700), ee = p * p, gx = L + s.to * Z; g.fillStyle = `rgba(255,236,196,${p < 1 ? 1 : 0.72})`; g.beginPath(); g.arc(s.x + (gx - s.x) * p + s.dx * Math.sin(p * Math.PI), s.y + (y - 7 - s.y) * ee, p < 1 ? 3 : 1.7, 0, 7); g.fill(); }
    for (const m of moments.slice(0, ended ? 9 : mi)) { const x = L + X(m.at) * Z; g.fillStyle = "#ecd09a"; g.fillRect(x - 1.5, y - 26, 3, 38); }
    if (!ended) { g.fillStyle = "#fff"; g.fillRect(L + nowx * Z - 1, y - 6, 2, 24); }
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
}
$("#rush").addEventListener("close", () => { sound.stop(); $("#rush").replaceChildren(); if (document.body.dataset.view === "home" && !document.querySelector("dialog[open]")) tvPlay(); });
$("#torush").onclick = () => run(rush);
