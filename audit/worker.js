// 화면 뒤에서 파이썬을 돌리는 일꾼. 보는 사람의 브라우저 안에서만 돕니다
import { loadPyodide } from "./py/pyodide.mjs";
const FILES = {"lib.zip": "ad480b00f1", "app.zip": "a736542272", "numpy.zip": "1c036d2fc2", "seed.db": "f32cdc3df4"};           // 만들 때 채웁니다: 파일마다 제 번호를 붙여, 앱을 고쳐도 바뀐 것만 다시 받습니다
let py, call, turn, saving = 0;
const say = (text) => postMessage({ say: text });
const save = () => { clearTimeout(saving); saving = setTimeout(() => py.FS.syncfs(false, () => {}), 400); };
// 파이썬이 부르는 것들: AI에게 묻고 기다리기, 잠깐 쉬기, 나중에 하기
self.carry = async (url, body, wait) => {
  for (let n = 0; ; n++) {
    try { const t = await (await fetch(url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body, signal: AbortSignal.timeout(wait * 1000) })).text(); if (t[0] === "{") return t; throw new Error("not json"); }
    catch (e) { if (n || e.name === "TimeoutError") throw e; await self.rest(700); }                  // 한 번 끊기면 한 번 더
  }
};
self.carryAll = async (url, bodies, wait) => {               // 네 묶음씩 한꺼번에
  const out = new Array(bodies.length); let n = 0;
  await Promise.all([1, 2, 3, 4].map(async () => { while (n < bodies.length) { const i = n++; out[i] = await self.carry(url, bodies[i], wait); } }));
  return out;
};
self.rest = (ms) => new Promise((ok) => setTimeout(ok, ms));
self.later = (f) => setTimeout(async () => { try { await f.callPromising(); } catch (e) { console.error(e); } f.destroy(); save(); }, 0);
const promising = typeof WebAssembly.Suspending === "function";
async function start({ ai, visitor, version }) {
  const base = new URL("./py/", self.location), get = async (n) => {                  // 받다가 끊기면 다시 받습니다
    for (let k = 0; ; k++) { try { const r = await fetch(new URL(n + "?v=" + (FILES[n] || version), base)); if (!r.ok) throw new Error(n + " " + r.status); return new Uint8Array(await r.arrayBuffer()); } catch (e) { if (k > 3) throw e; await self.rest(1500 * (k + 1)); } }
  };
  const open_ = ai_(ai), files = Promise.all(["lib.zip", "app.zip", "numpy.zip", "seed.db"].map(get));
  py = await loadPyodide({ indexURL: base.href, env: { STORAGE_DIR: "/keep", HOME: "/home/pyodide" } });
  const [lib, app, num, seed] = await files, F = py.FS;
  F.mkdirTree("/keep"); F.mkdirTree("/srv"); F.mount(F.filesystems.IDBFS, {}, "/keep");
  await new Promise((ok) => F.syncfs(true, ok));
  F.writeFile("/srv/lib.zip", lib); py.unpackArchive(app, "zip", { extractDir: "/srv/app" }); py.unpackArchive(num, "zip", { extractDir: "/srv/site" });
  if (!F.analyzePath("/keep/tracker.db").exists) F.writeFile("/keep/tracker.db", seed);
  py.runPython("import sys; sys.path[:0] = ['/srv/app', '/srv/site', '/srv/lib.zip']; import os; os.chdir('/srv/app')");
  call = py.runPython("exec(open('/srv/app/boot.py', encoding='utf-8').read(), globals()); call");
  turn = py.globals.get("turn"); turn(false, visitor);
  open_.then((on) => { if (on) { turn(true, visitor); postMessage({ ai: true }); } });          // 앱은 먼저 켜고, 중계소가 열려 있으면 그때부터 AI를 씁니다
}
async function ai_(url) {                                  // 가끔 첫 연결이 끊겨서, 답을 들을 때까지 몇 번 물어봅니다
  for (const rest of url ? [500, 2000, 6000, 0] : []) { try { return !!(await (await fetch(url + "?ai=1", { signal: AbortSignal.timeout(12000) })).json()).ai; } catch { await self.rest(rest); } }
  return false;
}
async function stash() {                                    // 다음에는 인터넷이 끊겨도 켜지게 이 브라우저에 둡니다
  const names = ["./py/pyodide.mjs", "./py/pyodide.asm.mjs", "./py/pyodide.asm.wasm", "./py/python_stdlib.zip", "./py/pyodide-lock.json", ...Object.entries(FILES).map(([n, v]) => `./py/${n}?v=${v}`), self.location.href];
  try { const b = await caches.open("audit-1"); for (const n of names) { const u = new URL(n, self.location).href; if (!await b.match(u)) { const r = await fetch(u, { cache: "force-cache" }); if (r.ok) await b.put(u, r); } } } catch { /* 자리가 없으면 그만둡니다 */ }
}
const ready = new Promise((ok, no) => { self.first = async (m) => { try { await start(m); ok(); postMessage({ ready: true }); stash(); } catch (e) { no(e); postMessage({ dead: String(e).slice(-600) }); } }; });
onmessage = ({ data: m }) => {
  if (m.start) return self.first(m.start);
  ready.then(async () => {                                // AI를 기다리는 동안에도 다음 요청을 받습니다
    const p = promising ? await call.callPromising(m.method, m.path, m.body ?? undefined, m.kind ?? undefined, m.form ?? undefined) : call(m.method, m.path, m.body ?? undefined, m.kind ?? undefined, m.form ?? undefined), r = p.toJs(); p.destroy();
    postMessage({ id: m.id, status: r[0], type: r[1], body: r[2], ai: r[3] });
    if (m.method !== "GET") save();
  }).catch((e) => postMessage({ id: m.id, status: 500, type: "application/json", body: new TextEncoder().encode(JSON.stringify({ error: "문제가 생겼어요. 새로고침해 주세요." })), why: String(e).slice(-800) }));
};
