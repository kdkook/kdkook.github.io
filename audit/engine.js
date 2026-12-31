// 주소로 여는 버전: 서버 대신 이 브라우저 안의 파이썬에게 묻습니다
window.WEB = (() => {
  let w, up = false, n = 0, first = {}; const wait = new Map(), v = document.currentScript.dataset.v;
  let ai = null, me = ""; try { me = localStorage.getItem("visitor") || ""; if (!me) localStorage.setItem("visitor", me = crypto.randomUUID().replaceAll("-", "").slice(0, 16)); } catch { me = String(Math.random()).slice(2, 18); }      // 하루 몫을 나누는 번호. 누구인지는 알 수 없습니다
  const boot = () => {
    up = false; w = new Worker("worker.js?v=" + v, { type: "module" });
    w.onmessage = ({ data: d }) => {
      if (d.ready) { up = true; document.body.classList.remove("warming"); dispatchEvent(new Event("webready")); return; }
      if (d.dead) { console.error(d.dead); const e = document.querySelector("#error"); e.hidden = false; e.textContent = "이 브라우저에서는 앱을 켜지 못했어요. 컴퓨터의 크롬에서 열어 주세요."; return; }
      if (d.why) console.error(d.why);
      wait.get(d.id)?.(d); wait.delete(d.id);
      if (d.ai !== undefined && d.ai !== ai) { const was = ai; ai = d.ai; if (was !== null) dispatchEvent(new Event("webready")); }      // 오늘 몫을 다 쓰면 화면도 AI 없이 듣는 방법으로 바뀝니다
    };
    w.postMessage({ start: { ai: typeof FINDER === "string" ? FINDER : "", visitor: me, version: v } });
  };
  const ask = async (path, opt = {}) => {
    const method = opt.method || "GET", m = { id: ++n, method, path, kind: null, body: null, form: null };
    if (opt.body instanceof FormData) m.form = await Promise.all([...opt.body.entries()].map(async ([k, x]) => (x instanceof File ? [k, x.name || "file", new Uint8Array(await x.arrayBuffer())] : [k, "", String(x)])));
    else if (opt.body) { m.body = opt.body; m.kind = "application/json"; }
    return new Promise((ok) => { wait.set(m.id, ok); w.postMessage(m); });
  };
  return {
    boot, tube: () => (first.tube ||= fetch("youtube-key.txt?v=" + v).then((r) => (r.ok ? r.text() : "")).then((t) => (/^[\w-]{30,60}$/.test(t.trim()) ? t.trim() : "")).catch(() => "")), get up() { return up; },
    async fetch(path, opt = {}) {
      const p = path.replace(/^\/?api\//, "");
      if (!up && !opt.method) { const f = { "state?name=": "state", reel: "reel", "real/lines": "lines", stand: "stand" }[p]; if (f) { first[f] ||= fetch(`py/${f}.json?v=${v}`); return (await first[f]).clone(); } }       // 처음 화면은 기다리지 않고 바로 보여 줍니다
      const d = await ask(p, opt);
      return new Response(d.body, { status: d.status, headers: { "Content-Type": d.type } });
    },
  };
})();
