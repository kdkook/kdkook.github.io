// 저장된 기록: 두 해를 나란히 놓고, 사람이 최종 판정을 합니다.
const SAMPLE = "가상기상원";
let now = null;
const said = (text, quote, label) => markInto(el("p", { className: "said" }), text, quote, label);
const ask = (p) => el("p", { className: "said q" }, `${p.asker ? p.asker + ": " : ""}${p.question}`);

function side(p, quote) {
  return el("div", {},
    el("p", { className: "when" }, el("span", {}, `${p.year}년, ${p.speaker || "기관"}`), el("span", { className: "tag t-" + word(p.label) }, p.label)),
    said(p.answer, quote || p.quote, p.label), ask(p));
}

function editor(kind, id, options, value) {
  const sel = el("select", { ariaLabel: "판정" }, ...options.map((o) => el("option", { value: o, selected: o === value }, o)));
  const note = el("input", { placeholder: "고친 이유 (다음 분석에 참고합니다)", ariaLabel: "고친 이유" });
  const btn = el("button", { type: "button", onclick: async () => {
    btn.disabled = true;
    try { fail(); await post(`${kind}/${id}`, { value: sel.value, note: note.value }); await showRecord(now.agency, now.year, true); }
    catch (e) { fail(e); btn.disabled = false; }
  } }, "판정 저장하기");
  return el("div", { className: "edit" }, sel, note, btn);
}

function trackCard(t, clip, ready) {
  const silent = t.status === "올해 침묵", pct = Math.round(t.sim * 100);
  const right = t.now && !silent ? side(t.now, t.quote) : el("div", { className: "empty" },
    el("strong", {}, !silent ? "같은 문제인지 확인하지 못했습니다" : clip ? "이 영상에서는 나오지 않았습니다" : `${t.year}년 회의록에 나오지 않았습니다`),
    el("span", {}, silent ? "실제로 고쳐졌는지는 처리결과를 확인해야 합니다." : "직접 보고 판정해 주세요."));
  return el("article", { className: "ledger" },
    el("h3", {}, t.past.topic, el("span", { className: "status t-" + word(t.status) }, silent && clip ? "영상에 없음" : t.status)),
    el("div", { className: "sides" }, side(t.past), right), t.changed ? el("p", { className: "note" }, `${t.changed} 답변은 기관이 한 것이라 이어서 견줍니다.`) : "",
    el("p", { className: "toask" }, el("span", {}, "물어볼 말"), t.ask),
    t.status === "미확인" ? "" : el("p", { className: "tocard" }, cardButton({ agency: now.agency, prev: t.past.year, year: t.year, topic: t.past.topic, was: { label: t.past.label, text: t.past.quote }, now: silent ? null : { label: t.now?.label, text: t.quote }, clip, ready })),
    el("details", {}, el("summary", {}, "이유 보기, 판정 고치기"),
      el("p", {}, t.reason + (t.status_ai ? ` ${t.now ? "두 질의의 유사도는" : "가장 비슷한 질의의 유사도는"} ${pct}%입니다.` : "")),
      t.status_ai && t.status !== t.status_ai ? el("p", {}, `사람이 고친 판정입니다. AI의 처음 판정은 '${t.status_ai}'이었습니다.`) : null,
      el("ol", {}, ...t.log.map((l) => el("li", {}, `${l.who} 에이전트: ${l.text}`))),
      editor("track", t.id, state.statuses, t.status)));
}

function pairCard(p) {
  return el("article", { className: "ledger" },
    el("h3", {}, p.topic, el("span", { className: "tag t-" + word(p.label) }, p.label)),
    said(p.answer, p.quote, p.label), ask(p),
    el("dl", { className: "found" }, ...[["질의 근거", p.q_basis], ["질의 대안", p.q_alt], ["답변 기한", p.due]]
      .flatMap(([k, v]) => [el("dt", {}, k), el("dd", {}, v || "찾지 못함")])),
    el("details", {}, el("summary", {}, "이유 보기, 판정 고치기"),
      el("p", {}, p.reason + (p.label !== p.label_ai ? ` 사람이 고친 판정이며, AI의 처음 판정은 '${p.label_ai}'이었습니다.` : "")),
      editor("pair", p.id, state.labels, p.label)));
}

async function showRecord(agency, year, stay) {
  const at = scrollY, d = await api(`result?agency=${encodeURIComponent(agency)}&year=${year}`);
  now = { agency, year };
  if (["end", "next", "report", "about"].includes(document.body.dataset.view)) home();
  const n = (s) => d.tracks.filter((t) => t.status === s).length, silent = n("올해 침묵"), box = $("#result");
  box.replaceChildren();
  if (d.tracks.length) {
    const rest = [`같은 답변 반복 ${n("같은 답변 반복")}건`, `진전 있음 ${n("진전 있음")}건`];
    if (n("기한 미뤄짐")) rest.splice(1, 0, `기한 미뤄짐 ${n("기한 미뤄짐")}건`);
    if (n("미확인")) rest.push(`직접 확인할 것 ${n("미확인")}건`);
    box.append(
      el("p", { className: "headline" }, silent
        ? `${d.prev}년에 답한 문제 ${d.tracks.length}건 가운데 ${silent}건은 ${d.clip ? "이 영상에 나오지 않았습니다" : year + "년 회의록에 나오지 않았습니다"}`
        : `${d.prev}년에 답한 문제가 ${year}년에 모두 다시 나왔습니다`),
      el("p", { className: "note" }, rest.join(", ") + "입니다. 최종 판정은 사람이 합니다."),
      ...(d.ready ? [el("p", { className: "note" }, "국회회의록에서 문제 8개를 골라 미리 정리한 자료입니다. 앱이 이 자리에서 낸 판정이 아니며, 2026년 회의록은 임시본입니다.")] : []),
      ...d.tracks.map((t) => trackCard(t, d.clip, d.ready)));
  } else {
    box.append(el("p", { className: "headline" }, `${year}년 ${agency}${josa(agency)} 한 답변 ${d.pairs.length}건을 저장했습니다`),
      el("p", { className: "note" }, "이제 올해 국감 영상을 틀면 이 답변과 비교합니다."));
  }
  if (d.notes.length) box.append(el("section", { className: "ledger" }, el("h3", {}, "내년 봉사자에게 남긴 말"),
    ...d.notes.map((n) => el("p", { className: "leftnote" }, `“${n.text}” ${[n.name, n.topic, n.source, n.used ? `선배가 ${n.used}번 씀` : ""].filter(Boolean).join(", ")}`,
      el("button", { type: "button", onclick: async () => { try { fail(); await api("note/" + n.id, { method: "DELETE" }); await showRecord(agency, year, true); } catch (e) { fail(e); } } }, "지우기")))));
  if (d.checks.length) box.append(el("section", { className: "ledger" }, el("h3", {}, "영상을 보며 체크한 것"),
    ...d.checks.map((c) => el("p", { className: "leftnote" }, [clock(c.sec), c.label || "직접 체크"].filter(Boolean).join(" "), ` “${c.text}”${c.memo ? ` 메모: ${c.memo}` : ""}${c.ok === 0 ? " (사람이 고친 판정)" : ""}`,
      el("button", { type: "button", onclick: async () => { try { fail(); await api("check/" + c.id, { method: "DELETE" }); await showRecord(agency, year, true); } catch (e) { fail(e); } } }, "지우기")))));
  box.append(el("details", { className: "pairs", open: !d.tracks.length }, el("summary", {}, `${year}년 질의와 답변 ${d.pairs.length}건 모두 보기`), ...d.pairs.map(pairCard)));
  drawDocs();
  $("#records").hidden = false;
  if (stay) scrollTo(0, at);
  else $("#records").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

function drawDocs() {
  const seen = [...new Map(state.docs.map((d) => [d.agency + d.year, d])).values()];
  $("#torecords").hidden = !seen.length;
  $("#docs").replaceChildren(...seen.map((d) => el("li", {}, el("button", { type: "button",
    ariaCurrent: String(!!now && now.agency === d.agency && now.year === d.year),
    onclick: () => showRecord(d.agency, d.year).catch(fail) }, `${d.agency} ${d.year}년`))));
  // 영상과 비교할 지난 국감 (회의록으로 넣은 것만)
  const base = $("#base"), old = base.value;
  const opts = seen.filter((d) => state.docs.some((x) => x.agency === d.agency && x.year === d.year && x.kind !== "live"));
  base.replaceChildren(...opts.map((d) => el("option", { value: d.agency + "|" + d.year }, `${d.agency} ${d.year}년${d.agency === SAMPLE ? " (예시)" : ""}`)), el("option", { value: "|0" }, "없음, 지금 영상만"));
  const real = opts.filter((d) => d.agency !== SAMPLE).at(0);
  if (real) base.value = real.agency + "|" + real.year;
  if (old && old !== SAMPLE + "|2025" && [...base.options].some((o) => o.value === old)) base.value = old;
  $("#basebox").hidden = opts.length < 2 && !opts.length;
}
$("#torecords").onclick = () => { const d = now || state.docs[0]; showRecord(d.agency, d.year).catch(fail); };
