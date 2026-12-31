// 두 해를 한 화면에: 작년과 이어지는 답변이 나오면 화면이 갈라지고, 같은 사람이 작년에 한 말이 소리로 이어집니다.
// 작년 영상의 시각은 data/real/kma.json 에 있습니다. 유튜브 스크립트에서 그 말이 나온 자리를 찾아 적었습니다.
const VERDICT = { "같은 답변 반복": "작년에도 같은 답변", "기한 미뤄짐": "작년에 말한 기한이 미뤄졌습니다", "진전 있음": "작년보다 나아간 답변" };
const apart = (d) => Math.round((new Date(d.days[d.year]) - new Date(d.days[d.prev])) / 864e5);
const md = (s) => { const [, m, d] = s.split("-").map(Number); return `${m}월 ${d}일`; };
const lit = (box, text, p) => { const w = text.split(" "), n = Math.ceil(w.length * Math.max(0, Math.min(1, p))); if (box.n !== n) { box.n = n; box.replaceChildren("“", el("b", {}, w.slice(0, n).join(" ")), n && n < w.length ? " " : "", w.slice(n).join(" "), "”"); } };

function duoOff(me = live) { me?.duo?.(false); me?.old?.drop(); if (me) me.old = null; }
// 그 말이 나오기 전에 작년 영상을 소리 없이 받아 두어, 갈라지는 순간 바로 나오게 합니다
function duoReady(me, it) {
  if (me.old?.it === it) return me.old;
  me.old?.drop();
  const [from] = it.was.at, box = el("div", { className: "old", ariaHidden: "true" });
  const frame = el("iframe", { tabIndex: -1, allow: "autoplay; encrypted-media", referrerPolicy: "strict-origin-when-cross-origin", title: `${twice.prev}년 ${twice.agency} 국정감사`, src: `https://www.youtube.com/embed/${twice.prev_video}?start=${from}&autoplay=1&mute=1&controls=0&rel=0&playsinline=1&enablejsapi=1&origin=${encodeURIComponent(location.origin)}` });
  box.append(frame); $("#media").before(box);
  const old = me.old = { it, box, p: null, bad: false, drop() { this.gone = true; box.remove(); } };
  const p = new YT.Player(frame, { events: { onError: () => { old.bad = true; }, onReady: async () => {
    old.p = p; p.mute?.(); p.playVideo?.();
    for (let i = 0; i < 40 && !old.gone && !me.duo; i++) { if (p.getPlayerState?.() === 1) { p.pauseVideo(); p.seekTo(from, true); return; } await sleep(200); }
  } } });
  return old;
}
// 재생하는 동안 0.2초마다 봅니다: 곧 나올 말이면 받아 두고, 그 말이 끝나면 화면을 가릅니다
function duoWatch(me, t, endOf) {
  for (const it of twice?.items || []) {
    if (!it.was.at || !it.now) continue;
    if (t > it.at - 18 && t < it.at + 1) duoReady(me, it);
    const z = endOf(it.at);
    if (t >= z + 1.4 && t < z + 5 && !me.did.has(it.topic)) { me.did.add(it.topic); duo(me, it, z).catch(() => me.duo?.()); return; }
  }
}
async function duo(me, it, z) {
  const d = twice, old = duoReady(me, it), [from, to] = it.was.at, p = me.player, stage = $("#stage"), quiet = !!p.isMuted?.();
  let on = true;
  const was = el("blockquote"), now = el("blockquote"), end = el("div", { className: "dend" }), back = el("button", { type: "button", className: "link", onclick: () => me.duo?.() }, "올해 영상 이어 보기");
  const box = el("section", { id: "duo", className: "duobox t-" + word(it.status === "진전 있음" ? "진전" : "조건부"), ariaLabel: `${d.prev}년과 ${d.year}년 나란히 보기` },
    el("div", { className: "dyrs" }, el("p", {}, el("b", {}, String(d.prev)), `${md(d.days[d.prev])}, ${it.was.who}`), el("p", {}, el("b", {}, String(d.year)), `${md(d.days[d.year])}, ${it.now.who}`)),
    el("div", { className: "dsay" }, was, now), end, el("div", { className: "dback" }, back));
  lit(was, it.was.text, 0); lit(now, it.now.text, 0);
  const live1 = () => on && live === me && !me.over;
  me.duo = (resume = true) => {
    if (!on) return; on = false; me.duo = null;
    box.remove(); document.body.classList.remove("duo", "first1", "last1"); old.drop(); me.old = null; hall.fit();
    if (!quiet) p.unMute?.();
    if (resume && live === me && !me.over) { Object.assign(me, { goal: z, goalAt: Date.now(), hold: true }); p.seekTo(z, true); p.playVideo(); sleep(1800).then(() => { if (live === me && !me.over && !me.duo && !quiet && [2, 5, -1].includes(p.getPlayerState?.())) { p.mute?.(); p.playVideo(); } }); }
  };
  window.speechSynthesis?.cancel(); $("#verdict").hidden = true; stage.append(box); document.body.classList.add("duo"); scrollTo({ top: 0 }); back.focus({ preventScroll: true });
  // 하나씩 소리로 듣습니다. 다른 쪽은 소리 없이 같은 말을 되풀이합니다
  const turn = async (one, a, b, text, line, wait) => {
    one.p.seekTo(a, true); one.p.playVideo(); if (!quiet) one.p.unMute?.(); one.p.setVolume?.(100);
    const t0 = Date.now(); let ok = false, hush = false;
    while (live1()) {
      const t = one.p.getCurrentTime?.() || 0, moving = t > a + 0.15 && t < b + 2;
      ok ||= moving;
      if (!ok && !hush && Date.now() - t0 > 2200 && one.p.getPlayerState?.() !== 1) { hush = true; one.p.mute?.(); one.p.playVideo(); }      // 소리를 저절로 켜지 못하게 하는 휴대폰에서는 소리 없이 글자와 함께 보여 줍니다
      if (!ok && Date.now() - t0 > wait) return false;                 // 영상이 나오지 않으면 글로만 보여 줍니다
      if (ok) lit(line, text, (t - a + 0.4) / (b - a - 0.6));
      if (ok && t >= b - 0.15) break;
      await sleep(80);
    }
    one.p.mute?.(); return live1();
  };
  const loop = async (one, a, b, busy) => { while (live1()) { if (!busy() && (one.p.getCurrentTime?.() || 0) >= b - 0.2) one.p.seekTo(a, true); await sleep(200); } };
  const read = async (text, line) => { for (let i = 1; i <= 20 && live1(); i++) { lit(line, text, i / 20); await sleep(110); } };
  for (;;) {
    let act = "old"; end.replaceChildren(el("p", { className: "gap" }, it.was.who === it.now.who ? `같은 사람에게 ${apart(d)}일 뒤 다시 들은 답입니다` : `${apart(d)}일 뒤 다시 들은 답입니다`)); box.classList.remove("done"); document.body.classList.add("first1"); document.body.classList.remove("last1"); was.n = now.n = -1; lit(was, it.was.text, 0); lit(now, it.now.text, 0);
    p.mute?.(); p.seekTo(it.at, true); p.playVideo(); if (!on) return;
    loop({ p }, it.at, z, () => act !== "old");
    for (let i = 0; i < 25 && !old.p && !old.bad && live1(); i++) await sleep(200);
    const heard = old.p && !old.bad && await turn(old, from, to, it.was.text, was, 6000);
    if (!live1()) return;
    if (!heard) { old.box.classList.add("bad"); old.box.replaceChildren(el("p", {}, `${d.prev}년 영상을 불러오지 못했습니다. `, el("a", { href: `https://www.youtube.com/watch?v=${d.prev_video}&t=${from}s`, target: "_blank", rel: "noopener" }, "유튜브에서 보기"))); await read(it.was.text, was); }
    else loop(old, from, to, () => act === "old");
    act = "now"; document.body.classList.replace("first1", "last1"); await sleep(350);
    if (!await turn({ p }, it.at, z, it.now.text, now, 6000) && live1()) await read(it.now.text, now);
    if (!live1()) return;
    lit(was, it.was.text, 1); lit(now, it.now.text, 1); act = "end"; document.body.classList.remove("last1"); box.classList.add("done");
    let more = null; const left = el("i");
    const again = new Promise((go) => { more = go; });
    end.replaceChildren(el("strong", {}, VERDICT[it.status]), el("p", {}, el("button", { type: "button", onclick: () => more("again") }, "다시 듣기"), cardButton({ ...d, ...it, ready: true }), left));
    loop({ p }, it.at, z, () => act !== "end");
    const next = await Promise.race([again, (async () => { for (let s = 0; s < 120 && live1(); s++) { if (box.matches(":hover")) s = Math.min(s, 40); left.style.width = `${100 - s / 1.2}%`; await sleep(100); } return "back"; })()]);
    if (!live1()) return;
    if (next === "back") return me.duo?.();
  }
}
