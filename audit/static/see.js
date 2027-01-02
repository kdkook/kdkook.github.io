// 질의를 보는 눈: 모니터 위원이 질의에서 보는 다섯 가지를, 근거가 된 말과 함께 짚어 줍니다. 점수는 위원이 매깁니다.
let FIVE = null;
const same2 = (a, b) => a && b && a.who === b.who && a.turn === b.turn;
async function seeLoad(me, agency, year) {
  try { const d = await api(`eyes?agency=${encodeURIComponent(agency)}&year=${year}`); FIVE = d.kinds.map((k) => k.name); if (live === me) { me.see = d.items; me.seenIds = new Set(); } } catch { me.see = []; }
}
// 지금 질의하는 의원 아래에 다섯 가지를 놓고, 나온 것에 불을 켭니다
function drawFive(me, b) {
  const box = $("#five"), l = b ? (me.see || []).filter((e) => e.who === b.who && e.ok !== 0 && me.seenIds?.has(e.id) && e.sec >= b.at - 2 && e.sec <= b.end + 2) : [], read = b && me.any ? me.read?.[b.who + b.turn] : "", key = b ? b.who + b.turn + l.map((e) => e.id).join() + read : "";
  box.hidden = !b || !FIVE?.length || TALK.has(me.kind); if (me.fiveKey === key || !FIVE?.length) return; me.fiveKey = key;
  box.replaceChildren(el("span", {}, "이 질의에 들어 있는 것"), ...FIVE.map((k) => el("i", { className: l.some((e) => e.kind === k) ? "on" : "" }, k)), !l.length && read ? el("small", {}, read === "no" ? "읽어 봤지만 아직 또렷한 것이 없습니다" : "AI가 읽는 중입니다") : "");
}
function seeRow(me, e) {
  const li = el("li", { className: "own see" }), off = () => { li.classList.toggle("off", e.ok === 0); b.textContent = e.ok === 0 ? "되돌리기" : "아니에요"; me.fiveKey = null; };
  const b = el("button", { type: "button", className: "undo", onclick: async () => { const ok = e.ok === 0 ? null : false; try { await post(`eyes/${e.id}`, { ok }); e.ok = ok === false ? 0 : null; off(); } catch (x) { fail(x); } } });
  li.append(el("p", { className: "at" }, me.seek ? el("button", { type: "button", title: "이 자리 다시 보기", onclick: () => me.seek(Math.max(0, e.sec - 3)) }, stamp(me, e.sec)) : stamp(me, e.sec), el("span", {}, e.kind), `${short(e.who)} 질의`, b), el("b", {}, e.quote));
  e.node = li; off(); $("#log").prepend(li);
}
// 예시 국감: 그 말이 끝날 때쯤 한 줄 적습니다
function seeNow(me, b, t) {
  for (const e of me.see || []) { const z = e.sec + Math.min(20, e.quote.length * 0.165 + 0.6); if (!me.seenIds.has(e.id) && t >= z && t < z + 6) { me.seenIds.add(e.id); if (e.ok !== 0) seeRow(me, e); } }
  drawFive(me, b);
}
// 직접 듣는 국감: 질의를 1분쯤 들었을 때부터 나눠 읽고, 끝나면 한 번 더 읽습니다. 그래서 묻는 동안 불이 켜집니다
function seeAsk(me, b) {
  if (b.end - b.at <= 25 || /모르는/.test(b.who)) return;
  const key = b.who + b.turn; (me.read ||= {})[key] ||= "go";          // 불이 안 켜질 때, 아직 안 읽은 것인지 읽었는데 없는 것인지 알려 줍니다
  me.reads = (me.reads || Promise.resolve()).then(() => post("eyes", { agency: me.agency, year: me.year, who: b.who, from: b.at, to: b.end, part: me.part || 0 })).then((d) => { if (live !== me) return; me.read[key] = "no"; for (const e of d.items) if (!me.seenIds.has(e.id)) { me.see.push(e); me.seenIds.add(e.id); seeRow(me, e); } }).catch(() => { me.read[key] = ""; });
}
function seeHeard(me, b) {
  if (!me.see) {                                         // 전에 듣던 국감이면 그때 찾은 것부터 이어 갑니다
    me.see = []; me.seenIds = new Set();
    api(`eyes?agency=${encodeURIComponent(me.agency)}&year=${me.year || 0}`).then((d) => { FIVE = d.kinds.map((k) => k.name); for (const e of d.items) if (!me.seenIds.has(e.id) && Math.floor(e.sec / 100000) === (me.part || 0)) { me.seenIds.add(e.id); me.see.push({ ...e, sec: e.sec % 100000 }); } }).catch(() => {});
  }
  const was = me.seeOn, z = justSaid(me);          // 받아 적기는 영상보다 몇 초 늦으므로, 재생 자리가 아니라 마지막으로 적은 질의를 봅니다
  if (z) {
    if (!same2(was, z)) { if (was) { tidyUp(me, was); seeAsk(me, was); digestAsk(me, was); } me.seeNext = 40; whoNow(me, z); }
    me.seeOn = { who: z.who, turn: z.turn, at: z.at, end: z.end };
    if (me.now() - z.end > 45) digestAsk(me, me.seeOn);                                         // 정회나 진행 발언으로 조용해지면 다음 의원을 기다리지 않고 적습니다
    if (me.sameAt !== z.who + z.turn) { me.sameAt = z.who + z.turn; me.sameEnd = z.at; } if (z.end - me.sameEnd > 27) { const from = Math.max(z.at, me.sameEnd - 12); me.sameEnd = z.end; againAsk(me, me.seeOn, from); }      // 앞에서나 작년에 나온 문제인지는 반 분이면 견줍니다
    if (z.end - z.at >= me.seeNext) { me.seeNext = z.end - z.at + 50; seeAsk(me, me.seeOn); }
  }
  drawFive(me, b);
}
const seeLast = (me) => { if (me.any && me.seeOn) { tidyUp(me, me.seeOn); seeAsk(me, me.seeOn); digestAsk(me, me.seeOn); me.seeOn = null; } };      // 끝낼 때 마지막 질의까지

/* ---------- 모니터 연습: 실제 국감의 말을 듣고, 무엇이 들어 있는지 직접 고릅니다 ---------- */
async function learn() {
  const box = $("#learn"), d = await api("practice"), media = el("div", { className: "lmedia" }), body = el("div", { className: "lbody" }), bar = el("ol", { className: "lbar", ariaHidden: "true" }, ...d.rounds.map(() => el("li")));
  let on = true, p = null, bad = false, right = 0, tried = 0, turn = 0;
  box.replaceChildren(media, body, bar, el("button", { type: "button", className: "rx", onclick: () => box.close() }, "닫기"));
  box.onclose = () => { on = false; turn++; box.replaceChildren(); if (document.body.dataset.view === "home" && !document.querySelector("dialog[open]")) tvPlay(); };
  box.showModal(); tvStop(); window.speechSynthesis?.cancel();
  const still = () => { bad = true; media.classList.add("bad"); };
  const video = youtubeApi().then(() => new Promise((ok) => {
    if (!on) return ok();
    const f = el("iframe", { allow: "autoplay; encrypted-media", referrerPolicy: "strict-origin-when-cross-origin", title: "2026년 10월 8일 기상청 국정감사", src: `https://www.youtube.com/embed/${d.video}?start=${Math.floor(d.rounds[0].from) - 2}&autoplay=1&mute=1&controls=0&rel=0&playsinline=1&enablejsapi=1&origin=${encodeURIComponent(location.origin)}` });
    media.append(f); const y = new YT.Player(f, { events: { onReady: () => { p = y; y.mute?.(); y.playVideo?.(); ok(); }, onError: () => { still(); ok(); } } }); setTimeout(ok, 6000);
  })).catch(still);

  const hear = async (r, line, id) => {                  // 영상의 그 자리를 틀고, 말하는 데까지 글자를 밝힙니다
    const mine1 = () => on && id === turn, long = r.to - r.from; lit(line, r.text, 0);
    await Promise.race([video, sleep(5000)]); if (!mine1()) return;
    if (p && !bad) {
      p.seekTo(Math.max(0, r.from - 1.2), true); p.unMute?.(); p.setVolume?.(100); p.playVideo(); const t0 = Date.now(); let ok = false, hush = false;
      while (mine1()) {
        const t = p.getCurrentTime?.() || 0; if (t > r.from - 1 && t < r.to + 2) ok = ok || p.getPlayerState?.() === 1;
        if (!ok && !hush && Date.now() - t0 > 2200) { hush = true; p.mute?.(); p.playVideo(); }
        if (!ok && Date.now() - t0 > 7000) { still(); break; }
        if (ok) { lit(line, r.text, (t - r.from + .4) / (long - .6)); if (t >= r.to) { p.pauseVideo(); break; } }
        await sleep(90);
      }
    }
    if (mine1() && (bad || !p)) for (let i = 1; i <= 24 && mine1(); i++) { lit(line, r.text, i / 24); await sleep(120); }
    if (mine1()) lit(line, r.text, 1);
  };
  const round = (i) => {
    const r = d.rounds[i], id = ++turn, line = el("blockquote", { className: "lsay" }), why = el("div", { className: "lwhy", ariaLive: "polite" }), names = r.answer ? d.answers : d.kinds.map((k) => k.name);
    [...bar.children].forEach((x, k) => { if (k === i) x.className = "lnow"; });
    let done = false;
    const pick = el("div", { className: "lpick" }, ...names.map((n) => el("button", { type: "button", onclick: (ev) => {
      if (done) return; done = true; turn++; p?.pauseVideo?.(); const ok = n === r.right; right += ok; tried++; bar.children[i].className = ok ? "lok" : "lno"; sound.hit?.(ok);
      for (const b of pick.children) b.className = b.dataset.n === r.right ? "lright" : b === ev.currentTarget ? "lwrong" : "lrest";
      const [a, z] = r.text.split(r.mark); line.replaceChildren("“", el("b", {}, a, el("mark", {}, r.mark), z), "”");
      why.replaceChildren(el("p", {}, el("b", {}, ok ? "맞습니다. " : `${r.right}입니다. `), r.why), el("button", { type: "button", className: "onward", onclick: () => (i + 1 < d.rounds.length ? round(i + 1) : finish1()) }, i + 1 < d.rounds.length ? "다음" : "연습 마치기"), i && i + 1 < d.rounds.length ? el("button", { type: "button", className: "link", onclick: finish1 }, "여기까지 하기") : ""); why.querySelector("button").focus({ preventScroll: true });
    } }, n, r.answer ? "" : el("small", {}, d.kinds.find((k) => k.name === n).see))));
    for (const b of pick.children) b.dataset.n = b.firstChild.textContent;
    body.replaceChildren(el("p", { className: "lask" }, el("b", {}, r.answer ? "이 답변은 무엇인가요?" : "이 질의에는 무엇이 들어 있나요?"), `${r.who}, ${i + 1} / ${d.rounds.length}`), line, pick, why); body.scrollTop = 0;
    hear(r, line, id).catch(() => {});
  };
  const finish1 = () => {
    turn++; p?.pauseVideo?.(); box.classList.add("fin1"); sound.end?.();
    body.replaceChildren(el("h2", {}, `${tried}개 가운데 ${right}개를 맞혔습니다`), el("p", { className: "slead" }, "국감을 볼 때 질의마다 이 다섯 가지를 봅니다. 앱은 근거가 된 말을 찾아 놓고, 몇 점인지는 위원이 정합니다."),
      el("ul", { className: "lfive" }, ...d.kinds.map((k) => el("li", {}, el("b", {}, k.name), el("span", {}, k.see)))),
      el("p", { className: "row" }, el("button", { type: "button", className: "onward", onclick: () => { box.close(); goto1("find"); } }, "맡은 국감 고르기"), el("button", { type: "button", className: "link", onclick: () => nextTo(box, rush, "#rush") }, "7시간 국감, 30초로 보기"), el("button", { type: "button", className: "link", onclick: () => { box.close(); learn().catch(fail); } }, "다시 해 보기")));
  };
  box.classList.remove("fin1"); round(0);
}
