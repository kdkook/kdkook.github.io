// 손메모: 사진 한 장(또는 직접 적은 글)을 선배의 기억으로 바꿉니다. 사람이 확인한 것만 저장합니다.
const isPhoto = (f) => f.type.startsWith("image/") || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name || "");
const merr = (e) => { $("#merr").textContent = e ? e.message : ""; $("#merr").hidden = !e; };
const mshow = (...kids) => { merr(); $("#mbody").replaceChildren(...kids.filter(Boolean)); if (!$("#memobox").open) $("#memobox").showModal(); };
const mclose = () => el("button", { type: "button", onclick: () => $("#memobox").close() }, "닫기");
const memoAgency = () => { const a = $("#base").value.split("|")[0]; return a && a !== SAMPLE ? a : "기상청"; };

async function send(btn, fill) {
  const old = btn.textContent, f = new FormData();
  f.append("agency", memoAgency()); fill(f);
  btn.disabled = true; btn.textContent = "읽는 중입니다";
  try { review(await api("memo", { method: "POST", body: f })); }
  catch (e) { merr(e); btn.disabled = false; btn.textContent = old; }
}
function openMemo(file) {
  const text = el("textarea", { rows: 5, ariaLabel: "메모 내용", placeholder: "한 줄에 하나씩 적어 주세요\n예: 강구하겠다고 하면 꼭 언제까지인지 물어보세요" });
  const read = el("button", { type: "button", className: "primary", onclick: () => send(read, (f) => (file && state.ai && !text.value.trim() ? f.append("file", file) : f.append("text", text.value))) }, file && state.ai ? "선배에게 보여 주기" : "다음");
  const pick = el("label", { className: "way link" }, el("input", { type: "file", accept: "image/*,.heic", onchange: (e) => e.target.files[0] && openMemo(e.target.files[0]) }), file ? "다른 사진 고르기" : "사진 고르기");
  let img = "";
  if (file) { img = el("img", { alt: "고른 메모 사진", src: URL.createObjectURL(file) }); img.onerror = () => img.replaceWith(el("p", {}, `${file.name} (이 브라우저에서는 미리 볼 수 없는 사진입니다)`)); }
  mshow(
    el("p", {}, file ? (state.ai ? "사진은 글자를 읽으려고 AI 회사로 보내고, 이 앱에는 저장하지 않습니다. 다른 사람의 이름이나 전화번호가 보이면 가리고 찍어 주세요." : "사진을 읽으려면 AI 키가 필요해요. 지금은 사진을 보면서 직접 적어 주세요.") : "국감장에서 적은 메모를 찍어 넣거나 직접 적어 주세요."),
    img, file && state.ai ? "" : text, el("div", { className: "row" }, pick, mclose(), read));
}
function review(d) {
  const rows = d.items.map((it) => {
    const on = el("input", { type: "checkbox", checked: true, ariaLabel: "이 메모 넣기" }), text = el("textarea", { rows: 2, maxLength: 200, value: it.text, ariaLabel: "메모 내용" });
    const topic = el("select", { ariaLabel: "어느 문제" }, el("option", { value: 0 }, "어느 국감에서나"), ...d.topics.map((t) => el("option", { value: t.id, selected: t.id === it.past_id }, t.topic)));
    return { on, text, topic, li: el("li", {}, on, el("div", {}, text, topic, it.sure ? "" : el("span", {}, "잘 안 보이는 글자가 있어요. 확인해 주세요."))) };
  });
  const name = el("input", { value: mine("name"), maxLength: 20, placeholder: "이름이나 별명", ariaLabel: "이름" }), year = el("input", { value: YEAR(), inputMode: "numeric", ariaLabel: "메모한 해" });
  const save = el("button", { type: "button", className: "primary", onclick: async () => {
    const chosen = rows.filter((r) => r.on.checked && r.text.value.trim());
    if (!chosen.length) return merr(new Error("넣을 메모를 하나 이상 골라 주세요."));
    save.disabled = true;
    try {
      const done = [];
      for (const r of chosen) { done.push(await post("note", { agency: d.agency, year: Number(year.value), past_id: Number(r.topic.value), name: name.value, text: r.text.value, anywhere: true, source: "손메모" })); r.on.checked = false; }
      mine("name", name.value.trim()); await grown(d.agency, done);
    } catch (e) { merr(e); save.disabled = false; }
  } }, "기억에 넣기");
  mshow(el("p", {}, "이렇게 읽었어요. 틀린 곳을 고친 다음 넣어 주세요."), el("ul", { className: "memos" }, ...rows.map((r) => r.li)),
    el("div", { className: "row" }, el("label", {}, year, "년에 적은 메모"), name, mclose(), save));
}
async function grown(agency, notes) {
  const h = await api(`handover?agency=${encodeURIComponent(agency)}&year=${Math.max(YEAR(), ...notes.map((n) => n.year))}`), face = el("div", { className: "face big" });
  mshow(face, el("p", { className: "sline" }, `기억 ${notes.length}개가 더해졌어요.`), ...notes.map(lesson), el("div", { className: "row" }, mclose()));
  dots(face, h.memory.answers + h.memory.notes, notes.length, true);
}
$("#memo").onclick = () => openMemo();
// 첫 화면에 사진을 끌어 놓거나 붙여 넣어도 됩니다
document.addEventListener("dragover", (e) => { if (document.body.dataset.view === "home") e.preventDefault(); });
document.addEventListener("drop", (e) => {
  const f = e.dataTransfer?.files[0];
  if (document.body.dataset.view !== "home" || !f) return;
  e.preventDefault(); isPhoto(f) ? openMemo(f) : fail(new Error("사진이 아닌 파일은 입력창의 + 를 눌러 넣어 주세요."));
});
document.addEventListener("paste", (e) => { const f = [...(e.clipboardData?.files || [])].find(isPhoto); if (f && document.body.dataset.view === "home") { e.preventDefault(); openMemo(f); } });

home();
refresh().catch(fail);
