// 화면 뒤에서 파이썬을 돌리는 일꾼. 보는 사람의 브라우저 안에서만 돕니다
import { loadPyodide } from "./py/pyodide.mjs";
let py, call, saving = 0;
const say = (text) => postMessage({ say: text });
const save = () => { clearTimeout(saving); saving = setTimeout(() => py.FS.syncfs(false, () => {}), 400); };
async function start({ key, version }) {
  const base = new URL("./py/", self.location), get = async (n) => new Uint8Array(await (await fetch(new URL(n + "?v=" + version, base))).arrayBuffer());
  const files = Promise.all(["lib.zip", "app.zip", "numpy.zip", "seed.db"].map(get));
  py = await loadPyodide({ indexURL: base.href, env: { STORAGE_DIR: "/keep", HOME: "/home/pyodide", ...(key ? { OPENROUTER_API_KEY: key } : {}) } });
  const [lib, app, num, seed] = await files, F = py.FS;
  F.mkdirTree("/keep"); F.mkdirTree("/srv"); F.mount(F.filesystems.IDBFS, {}, "/keep");
  await new Promise((ok) => F.syncfs(true, ok));
  F.writeFile("/srv/lib.zip", lib); py.unpackArchive(app, "zip", { extractDir: "/srv/app" }); py.unpackArchive(num, "zip", { extractDir: "/srv/site" });
  if (!F.analyzePath("/keep/tracker.db").exists) F.writeFile("/keep/tracker.db", seed);
  py.runPython("import sys; sys.path[:0] = ['/srv/app', '/srv/site', '/srv/lib.zip']; import os; os.chdir('/srv/app')");
  call = py.runPython("exec(open('/srv/app/boot.py', encoding='utf-8').read(), globals()); call");
}
const ready = new Promise((ok, no) => { self.first = async (m) => { try { await start(m); ok(); postMessage({ ready: true }); } catch (e) { no(e); postMessage({ dead: String(e).slice(-600) }); } }; });
let line = Promise.resolve();
onmessage = ({ data: m }) => {
  if (m.start) return self.first(m.start);
  line = line.then(() => ready).then(() => {
    const r = call(m.method, m.path, m.body ?? undefined, m.kind ?? undefined, m.form ?? undefined).toJs();
    postMessage({ id: m.id, status: r[0], type: r[1], body: r[2] });
    if (m.method !== "GET") save();
  }).catch((e) => postMessage({ id: m.id, status: 500, type: "application/json", body: new TextEncoder().encode(JSON.stringify({ error: "문제가 생겼어요. 새로고침해 주세요." })), why: String(e).slice(-800) }));
};
