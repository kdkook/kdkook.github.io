// 한 번 받은 파일을 이 브라우저에 두고 씁니다. 화면(index.html)은 늘 새것을 먼저 찾고, 인터넷이 없을 때만 받아 둔 것을 씁니다.
const BOX = "audit-1", here = new URL("./", self.location);
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
const keep = async (req, res) => {                                  // 이름이 같은 옛 파일은 지우고 새 번호만 남깁니다
  const box = await caches.open(BOX), u = new URL(req.url);
  for (const k of await box.keys()) { const o = new URL(k.url); if (o.pathname === u.pathname && o.search !== u.search) await box.delete(k); }
  await box.put(req, res);
};
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== here.origin || !u.pathname.startsWith(here.pathname) || e.request.headers.has("range") || u.pathname.endsWith("youtube-key.txt")) return;
  const page = e.request.mode === "navigate" || u.pathname === here.pathname, fixed = u.searchParams.has("v") || /\/py\/(pyodide|python_stdlib)/.test(u.pathname) || /\.woff2$/.test(u.pathname);
  if (page) {
    const home = new Request(here.href);
    e.respondWith((async () => { try { const r = await fetch(e.request, { signal: AbortSignal.timeout(8000) }); if (r.ok && u.pathname === here.pathname) { const c = r.clone(); e.waitUntil(caches.open(BOX).then((b) => b.put(home, c)).catch(() => {})); } return r; } catch (x) { const had = await caches.match(u.pathname === here.pathname ? home : e.request); if (had) return had; throw x; } })());
  } else if (fixed) e.respondWith((async () => { const had = await caches.match(e.request); if (had) return had; const r = await fetch(e.request); if (r.ok) e.waitUntil(keep(e.request, r.clone()).catch(() => {})); return r; })());
});
