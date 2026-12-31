// 주소로 여는 버전: 서버 대신 이 브라우저 안의 파이썬에게 묻습니다
window.WEB = (() => {
  let w, up = false, n = 0, first = {}, tries = 0; const wait = new Map(), v = document.currentScript.dataset.v;
  let ai = null, me = ""; try { me = localStorage.getItem("visitor") || ""; if (!me) localStorage.setItem("visitor", me = crypto.randomUUID().replaceAll("-", "").slice(0, 16)); } catch { me = String(Math.random()).slice(2, 18); }      // 하루 몫을 나누는 번호. 누구인지는 알 수 없습니다
  const boot = () => {
    up = false; w = new Worker("worker.js?v=" + v, { type: "module" });
    w.onmessage = ({ data: d }) => {
      if (d.ready) { up = true; document.body.classList.remove("warming"); dispatchEvent(new Event("webready")); return; }
      if (d.dead) { console.error(d.dead); w.terminate(); if (tries++ < 4) { setTimeout(boot, 2500); return; } const e = document.querySelector("#error"); e.hidden = false; e.textContent = "앱을 다 받지 못했어요. 인터넷을 확인하고 새로고침해 주세요. 그래도 안 되면 컴퓨터의 크롬에서 열어 주세요."; return; }
      if (d.why) console.error(d.why);
      wait.get(d.id)?.(d); wait.delete(d.id);
      if (d.ai !== undefined && d.ai !== ai) { const was = ai; ai = d.ai; if (was !== null) dispatchEvent(new Event("webready")); }      // 오늘 몫을 다 쓰면 화면도 AI 없이 듣는 방법으로 바뀝니다
    };
    w.postMessage({ start: { ai: typeof FINDER === "string" ? FINDER : "", visitor: me, version: v } });
    if (tries) for (const m of left.values()) w.postMessage(m);
  };
  // 인터넷이 느려 앱이 아직 다 받아지지 않았을 때: 기관장 자리의 판정과 되묻기만 먼저 합니다. 기준과 글은 core/stand.py 가 건넨 것이고, 규칙도 거기와 같습니다
  const flat1 = (s) => String(s || "").replace(/\s+/g, "");
  const early = async ({ early: E, turns }, b) => {
    const text = String(b.text || "").split(/\s+/).filter(Boolean).join(" ").slice(0, 400); if (flat1(text).length < 2) return null;
    let label = "", quote = text; const parts = text.split(/(?<=[.?!])\s+|(?<=니다)\s+/);
    for (const l of E.order) { const p = parts.find((x) => (E.signals[l] || []).some((w) => flat1(w) && flat1(x).includes(flat1(w)))); if (p) { label = l; quote = p; break; } }
    const m = new RegExp(E.when).exec(text), did = label === "진전 있음"; if (!label && new RegExp(E.will).test(text)) label = "조건부 검토";
    label = did || (label === "조건부 검토" && m) ? "약속" : label || "단순 설명";
    const base = { label, quote, due: m ? m[0].trim() : "", did }; if (b.quick) return base;
    const turn = b.turn || 1, talk = (b.talk || []).slice(-6), T = E.texts, ok = label === "약속" && (base.due || did), done = !!(ok || turn >= turns), say = (l, d) => (d && l === "약속" ? T.accept : d ? T.leave : turn > 1 && l !== "약속" ? T.again : T.press[l]);
    Object.assign(base, { done, say: ok ? T.accept : say(label, done && !ok), reason: "", ai: false }); if (done && !ok) base.say = T.leave;
    const rec = E.rec[b.topic] || [], told = `기록\n${rec.join("\n")}\n\n처음 질문: ${b.question}\n${talk.map(([w, x]) => `${w === "q" ? "질의자" : "기관장"}: ${x}`).join("\n")}\n기관장의 이번 답변: ${text}`;
    try {
      const messages = [{ role: "system", content: E.brief.replace("{turn}", turn) }, { role: "user", content: told }];
      const t = await (await fetch(FINDER, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ v: me, ask: { messages, response_format: { type: "json_object" } } }), signal: AbortSignal.timeout(15000) })).json();
      const r = JSON.parse(/\{[\s\S]*\}/.exec(t.choices[0].message.content)[0]); if (!E.labels.includes(r.label)) return base;
      const src = flat1([text, b.question, ...rec, ...talk.map((x) => x[1])].join(" ")), s = String(r.say || "").split(/\s+/).join(" ").trim(), end = turn >= turns || r.move === "받아들이기";
      const real = (s.match(/\d+/g) || []).every((n) => src.includes(n)) && [...s.matchAll(/[“‘"']([^”’"']{4,})[”’"']/g)].every((q) => src.includes(flat1(q[1])));
      return { label: r.label, quote: flat1(r.quote).length >= 4 && flat1(text).includes(flat1(r.quote)) ? r.quote : quote, due: r.label !== "약속" ? "" : flat1(r.due) && flat1(text).includes(flat1(r.due)) ? r.due : base.due, did, reason: String(r.reason || "").slice(0, 80), move: r.move || "", say: s.length >= 6 && s.length <= 180 && real ? s : say(r.label, end), done: end, ai: true };
    } catch { return base; }
  };
  const left = new Map();                                    // 켜지다가 끊겨 다시 켤 때, 기다리던 물음을 다시 보냅니다
  const ask = async (path, opt = {}) => {
    const method = opt.method || "GET", m = { id: ++n, method, path, kind: null, body: null, form: null };
    if (opt.body instanceof FormData) m.form = await Promise.all([...opt.body.entries()].map(async ([k, x]) => (x instanceof File ? [k, x.name || "file", new Uint8Array(await x.arrayBuffer())] : [k, "", String(x)])));
    else if (opt.body) { m.body = opt.body; m.kind = "application/json"; }
    return new Promise((ok) => { wait.set(m.id, (r) => { left.delete(m.id); ok(r); }); left.set(m.id, m); w.postMessage(m); });
  };
  return {
    boot, tube: () => (first.tube ||= fetch("youtube-key.txt?v=" + v).then((r) => (r.ok ? r.text() : "")).then((t) => (/^[\w-]{30,60}$/.test(t.trim()) ? t.trim() : "")).catch(() => "")), get up() { return up; },
    async fetch(path, opt = {}) {
      const p = path.replace(/^\/?api\//, "");
      if (!up && !opt.method) { const f = { "state?name=": "state", reel: "reel", "real/lines": "lines", stand: "stand" }[p]; if (f) { first[f] ||= fetch(`py/${f}.json?v=${v}`); return (await first[f]).clone(); } }       // 처음 화면은 기다리지 않고 바로 보여 줍니다
      if (!up && p === "stand" && first.stand) { const q = JSON.parse(opt.body), r = await early((await (await first.stand).clone().json()), q).catch(() => null); if (r) return new Response(JSON.stringify(r), { status: 200, headers: { "Content-Type": "application/json" } }); }
      const d = await ask(p, opt);
      return new Response(d.body, { status: d.status, headers: { "Content-Type": d.type } });
    },
  };
})();
