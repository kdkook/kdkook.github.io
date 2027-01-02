// 국감장에서 쓰기: 의원들 뒤에 앉아, 소리는 듣지 않고 누르기만 합니다. 적은 시각은 이 기기의 시계입니다
class Seats {                                            // 누른 것은 화면에 먼저 나오고, 저장은 차례대로 뒤따릅니다
  constructor(agency, year, committee) { Object.assign(this, { agency, year, committee, rows: [], line: Promise.resolve(), undo: [] }); }
  async load() { const d = await api(`floor?agency=${encodeURIComponent(this.agency)}&year=${this.year}`); this.rows = d.rows.map((r) => ({ ...r })); this.agency = d.agency; this.rest(); return this; }
  rest() {                                               // 창을 닫고 십 분이 지나 다시 열면, 재던 질의는 닫은 때에 끝난 것으로 합니다. 날이 바뀌었으면 비운 자리도 그렇습니다
    const last = Math.max(0, ...this.rows.map((r) => Math.max(r.at, r.end || 0))), gap = Date.now() / 1000 - last, day = (t) => new Date(t * 1000).toDateString();
    for (const r of this.rows) if (!r.end && (r.kind === "ask" && gap > 600 && this.rows.at(-1).kind === "close" || (r.kind === "ask" || r.kind === "away") && gap > 4 * 3600)) this.set(r, { end: Math.max(r.at, ...this.rows.filter((x) => day(x.at) === day(r.at)).map((x) => Math.max(x.at, x.end || 0))) });
  }
  close() { if (this.rows.length && this.rows.at(-1).kind !== "close") this.add("close", ""); }
  async flush() { await this.line; for (const r of this.rows) if (!r.id || r.unsaved) this.keep(r); await this.line; if (this.rows.some((r) => !r.id || r.unsaved)) throw new Error("저장하지 못한 것이 있어요. 잠시 뒤에 다시 눌러 주세요."); }
  keep(r) { this.line = this.line.then(async () => { if (r.gone) { if (r.id) await api(`floor/${r.id}`, { method: "DELETE" }); return; } const d = await post("floor", { ...r, agency: this.agency, year: this.year, committee: this.committee }); r.id = d.id; r.unsaved = false; if (!this.rows.some((x) => x.unsaved)) this.bad?.(""); }).catch((e) => { r.unsaved = true; fail(e); this.bad?.("방금 것을 저장하지 못했어요. 화면에는 남아 있고, 끝낼 때 다시 저장합니다."); }); }
  add(kind, name, more = {}) { const r = { kind, name, at: Date.now() / 1000, end: null, sec: null, memo: "", marks: [], ...more }; this.rows.push(r); this.keep(r); return r; }
  set(r, more) { Object.assign(r, more); this.keep(r); }
  drop(r) { r.gone = true; this.rows = this.rows.filter((x) => x !== r); this.keep(r); }
  away(n) { return this.rows.findLast((r) => r.kind === "away" && r.name === n && !r.end); }
  seen(n) { return this.rows.some((r) => r.name === n && r.kind !== "reply"); }
  gone(n) { return this.rows.filter((r) => r.kind === "away" && r.name === n); }
  back(n) { const r = this.away(n); if (r) this.set(r, { end: Date.now() / 1000 }); return r; }
  tap(n, sec = null) {                                   // 처음 누르면 자리 비움, 한 번 더 누르면 돌아옴
    const r = this.away(n);
    if (r) { this.set(r, { end: Date.now() / 1000 }); this.undo.push(() => this.set(r, { end: null })); return "back"; }
    const a = this.add("away", n, { sec }); this.undo.push(() => this.drop(a)); return "away";
  }
  all(names) { const l = names.filter((n) => !this.seen(n)).map((n) => this.add("here", n)); if (l.length) this.undo.push(() => l.forEach((r) => this.drop(r))); }
}
const sinceNow = (at) => mins(Math.max(1, Date.now() / 1000 - at));

async function floorOpen(pre = {}) {
  const box = $("#floor"), { teams } = await api("floor"), last = JSON.parse(mine("floor") || "null") || {};
  const com = el("select", { ariaLabel: "위원회" }, ...teams.map((t) => el("option", { value: t.com, selected: t.com === (pre.com || last.com) }, t.com + "위"))), org = el("input", { value: pre.agency || last.agency || "", placeholder: "예: 보건복지부", maxLength: 40, ariaLabel: "기관" });
  const start = el("button", { type: "submit", className: "primary gold" }, "시작하기"), told = el("details", { className: "ftold", hidden: true });
  const look = () => api(`demands?year=${YEAR()}&agency=${encodeURIComponent(org.value.trim())}`).then(({ items, year, committee }) => { const t = teams.find((x) => committee && committee.startsWith(x.com.slice(0, 2))); if (t && !com.hand) com.value = t.com; told.hidden = !items.length; told.replaceChildren(el("summary", {}, `${year}년에 국회가 고치라고 한 것 ${items.length}가지`), el("ol", {}, ...items.map((t) => el("li", {}, t)))); }).catch(() => {});
  com.onchange = () => { com.hand = true; };
  org.addEventListener("input", () => { clearTimeout(org.t); org.t = setTimeout(look, 350); }); look();
  box.replaceChildren(el("button", { type: "button", className: "rx", onclick: () => box.close() }, "닫기"), el("form", { className: "fstart", onsubmit: (e) => { e.preventDefault(); if (!org.value.trim()) return org.focus(); start.disabled = true; const t = teams.find((x) => x.com === com.value); mine("floor", JSON.stringify({ com: t.com, agency: org.value.trim() })); floorRun(box, org.value.trim(), YEAR(), t).catch((x) => { start.disabled = false; fail(x); box.close(); }); } },
    el("h2", {}, "국감장에서 쓰기"), el("p", {}, "회의장에 앉아 누르기만 하면 됩니다. 소리는 듣지 않고, 화면도 어둡게 두었습니다."),
    el("label", {}, "위원회", com), el("label", {}, "기관", org), told, start,
    el("ul", {}, el("li", {}, el("b", {}, "질의"), "의원 이름을 누르면 시간을 잽니다. 다음 의원을 누르면 저절로 넘어갑니다."), el("li", {}, el("b", {}, "자리"), "비운 의원을 누르고, 돌아오면 한 번 더 누릅니다."), el("li", {}, el("b", {}, "보고서"), "끝내면 질의 시간과 자리 비움이 채워져 있습니다."))));
  box.onclose = () => { box.pad?.close(); box.pad = null; clearInterval(box.timer); box.lock?.release?.().catch(() => {}); box.lock = null; box.replaceChildren(); refresh().catch(() => {}); };
  tvStop(); box.showModal();
}
async function floorRun(box, agency, year, team) {
  const s = await new Seats(agency, year, team.com + "위").load(); let mode = "ask"; const bad = el("p", { className: "fbad", role: "alert", hidden: true }); s.bad = (t) => { bad.textContent = t; bad.hidden = !t; }; box.pad = s;
  const names = () => [...new Set([...team.names, ...s.rows.filter((r) => r.name).map((r) => r.name)])].sort((a, b) => a.localeCompare(b, "ko"));
  const cur = () => s.rows.findLast((r) => r.kind === "ask" && !r.end), asks = (n) => s.rows.filter((r) => r.kind === "ask" && r.name === n);
  const clockNow = el("b", {}), seg = el("div", { className: "fseg", role: "group", ariaLabel: "무엇을 적을지" }), head = el("section", { className: "fnow", ariaLive: "polite" }), grid = el("div", { className: "fgrid" }), foot = el("footer", { className: "ffoot" });
  const KINDS5 = (await api("practice")).kinds.map((k) => k.name);
  const stopAsk = () => { const c = cur(); if (c) s.set(c, { end: Date.now() / 1000 }); return c; };
  const tapAsk = (n) => { const c = cur(); if (c?.name === n) return; const was = stopAsk(); const b = s.away(n); if (b) s.set(b, { end: Date.now() / 1000 }); const r = s.add("ask", n); s.undo.push(() => { s.drop(r); if (was) s.set(was, { end: null }); if (b) s.set(b, { end: null }); }); };
  const other = () => { const i = el("input", { placeholder: "명단에 없는 의원", maxLength: 20, ariaLabel: "명단에 없는 의원 이름" }), f = el("form", { className: "fadd", onsubmit: (e) => { e.preventDefault(); const n = i.value.replace(/\s|위원|의원/g, ""); if (n.length < 2) return; mode === "ask" ? tapAsk(n) : s.tap(n); draw(); } }, i, el("button", { type: "submit" }, "의원 추가")); return f; };
  const tick = () => {
    clockNow.textContent = dayTime(Date.now()); const c = cur(), t = head.querySelector(".ftime"); if (c && t) t.textContent = spoke(Date.now() / 1000 - c.at);
    for (const b of grid.querySelectorAll(".out i")) { const r = s.away(b.parentNode.dataset.n); if (r) b.textContent = `${sinceNow(r.at)}째 비움`; }
  };
  const draw = () => {
    const c = cur();
    seg.replaceChildren(...[["ask", "질의"], ["seat", "자리"]].map(([k, t]) => el("button", { type: "button", ariaPressed: String(mode === k), onclick: () => { mode = k; draw(); } }, t)));
    if (mode === "ask") {
      const memo = c && el("input", { value: c.memo, maxLength: 300, placeholder: "무엇을 물었는지 짧게", ariaLabel: "메모", onchange: () => s.set(c, { memo: memo.value }) });
      head.replaceChildren(...(c ? [el("p", { className: "fwho" }, el("b", {}, c.name), el("span", { className: "ftime" }), el("button", { type: "button", onclick: () => { stopAsk(); s.undo.push(() => s.set(c, { end: null })); draw(); } }, "질의 끝")),
        el("div", { className: "fchips" }, ...KINDS5.map((k) => el("button", { type: "button", ariaPressed: String(c.marks.includes(k)), onclick: () => { s.set(c, { marks: c.marks.includes(k) ? c.marks.filter((x) => x !== k) : [...c.marks, k] }); draw(); } }, k))),
        el("div", { className: "fchips" }, el("span", {}, "답변"), ...["약속", "조건부 검토", "회피"].map((k) => el("button", { type: "button", className: "t-" + word(k), onclick: (e) => { const r = s.add("reply", c.name, { marks: [k] }); s.undo.push(() => s.drop(r)); const b = e.currentTarget; b.textContent = `${k} 적음`; setTimeout(() => { b.textContent = k; }, 1200); drawFoot(); } }, k))), memo]
        : [el("p", { className: "fhint" }, s.rows.some((r) => r.kind === "ask") ? "다음에 질의하는 의원을 누르세요" : "질의를 시작하는 의원을 누르세요")]));
    } else {
      const out = names().filter((n) => s.away(n)), rest = names().filter((n) => !s.seen(n));
      head.replaceChildren(el("p", { className: "fwho" }, el("b", {}, out.length ? `비운 자리 ${out.length}` : "자리를 비운 의원을 누르세요"), rest.length ? el("button", { type: "button", onclick: () => { s.all(rest); draw(); } }, `나머지 ${rest.length}명은 자리에 있음`) : ""));
    }
    grid.className = "fgrid " + mode;
    grid.replaceChildren(...names().map((n) => {
      const a = s.away(n), l = asks(n), sum = l.reduce((x, r) => x + (r.end || Date.now() / 1000) - r.at, 0), now = mode === "ask" && c?.name === n, g = s.gone(n).filter((r) => r.end).length;
      const b = el("button", { type: "button", className: a ? "out" : now ? "now" : mode === "ask" ? (l.length ? "done" : "") : s.seen(n) ? "done" : "", onclick: () => { navigator.vibrate?.(12); mode === "ask" ? tapAsk(n) : s.tap(n); draw(); } }, el("b", {}, n), el("i", {}, a ? `${sinceNow(a.at)}째 비움` : now ? "질의 중" : mode === "ask" ? (l.length ? `${mins(sum)}${l.length > 1 ? `, ${l.length}번` : ""}` : "") : g ? `${g}번 비움` : s.seen(n) ? "자리에 있음" : "")); b.dataset.n = n; return b;
    }), other());
    drawFoot(); tick();
  };
  const drawFoot = () => foot.replaceChildren(el("button", { type: "button", disabled: !s.undo.length, onclick: () => { s.undo.pop()?.(); draw(); } }, "되돌리기"), el("span", {}, `질의 ${s.rows.filter((r) => r.kind === "ask").length}, 답변 ${s.rows.filter((r) => r.kind === "reply").length}`),
    el("button", { type: "button", className: "primary gold", onclick: async () => { const any = s.rows.length; stopAsk(); s.close(); try { await s.flush(); } catch (e) { return s.bad(e.message); } box.close(); if (any) { await refresh(); await showReport(s.agency, year); } } }, s.rows.length ? "끝내고 보고서 보기" : "닫기"));
  box.replaceChildren(el("header", { className: "ftop" }, clockNow, el("span", {}, `${team.com}위, ${s.agency}`), seg), bad, head, grid, foot);
  draw(); box.scrollTop = 0; clearInterval(box.timer); box.timer = setInterval(tick, 1000);
  const lock = async () => { try { box.lock = await navigator.wakeLock?.request("screen"); } catch { /* 화면이 꺼져도 적은 것은 남습니다 */ } }; lock();
  document.addEventListener("visibilitychange", function again() { if (!box.open) return document.removeEventListener("visibilitychange", again); if (!document.hidden) lock(); });
}
$("#mfloor").onclick = $("#floor1").onclick = () => run(() => floorOpen());
