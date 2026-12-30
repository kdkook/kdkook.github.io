// 주소로 여는 버전: 서버 대신 이 브라우저 안의 파이썬에게 묻습니다
window.WEB = (() => {
  let w, up = false, n = 0, first = {}; const wait = new Map(), v = document.currentScript.dataset.v;
  let key = ""; try { key = sessionStorage.getItem("aikey") || ""; } catch {}
  const boot = () => {
    up = false; w = new Worker("worker.js?v=" + v, { type: "module" });
    w.onmessage = ({ data: d }) => {
      if (d.ready) { up = true; document.body.classList.remove("warming"); return; }
      if (d.dead) { console.error(d.dead); const e = document.querySelector("#error"); e.hidden = false; e.textContent = "이 브라우저에서는 앱을 켜지 못했어요. 컴퓨터의 크롬에서 열어 주세요."; return; }
      if (d.why) console.error(d.why);
      wait.get(d.id)?.(d); wait.delete(d.id);
    };
    w.postMessage({ start: { key, version: v } });
  };
  const ask = async (path, opt = {}) => {
    const method = opt.method || "GET", m = { id: ++n, method, path, kind: null, body: null, form: null };
    if (opt.body instanceof FormData) m.form = await Promise.all([...opt.body.entries()].map(async ([k, x]) => (x instanceof File ? [k, x.name || "file", new Uint8Array(await x.arrayBuffer())] : [k, "", String(x)])));
    else if (opt.body) { m.body = opt.body; m.kind = "application/json"; }
    return new Promise((ok) => { wait.set(m.id, ok); w.postMessage(m); });
  };
  return {
    boot, tube: () => (first.tube ||= fetch("youtube-key.txt?v=" + v).then((r) => (r.ok ? r.text() : "")).then((t) => (/^[\w-]{30,60}$/.test(t.trim()) ? t.trim() : "")).catch(() => "")), get up() { return up; }, get key() { return key; },
    async fetch(path, opt = {}) {
      const p = path.replace(/^\/?api\//, "");
      if (!up && !opt.method && !key) { const f = { "state?name=": "state", reel: "reel" }[p]; if (f) { first[f] ||= fetch(`py/${f}.json?v=${v}`); return (await first[f]).clone(); } }       // 처음 화면은 기다리지 않고 바로 보여 줍니다
      const d = await ask(p, opt);
      return new Response(d.body, { status: d.status, headers: { "Content-Type": d.type } });
    },
    use(k) { key = k; try { k ? sessionStorage.setItem("aikey", k) : sessionStorage.removeItem("aikey"); } catch {} w.terminate(); wait.clear(); boot(); },
  };
})();
