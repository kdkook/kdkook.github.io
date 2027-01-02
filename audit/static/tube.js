// 유튜브에서 찾기. 유튜브 공식 검색(YouTube Data API)을 씁니다. 키가 없어도 되게, 공개된 검색 결과만 돌려주는 작은 검색기(web/finder.gs)에 묻습니다. 검색 결과 화면을 긁어 오지 않습니다.
const YT_API = "https://www.googleapis.com/youtube/v3/", LIVE = /생중계|생방송|라이브|실시간|지금\s*방송|\blive\b/gi;
const ONAIR = [["국회방송", "UCL-WOj1FxKR8Hlzg5tvnWKg"], ["YTN", "UChlgI3UHCOnwUGzWzbJ3H5w", "ytnnews24"], ["연합뉴스TV", "UCTHCOPwqNfZ0uiKOvFyhGwg", "yonhapnewstv23"]];      // 국회방송은 키 없이 바로 틉니다. 이름이 붙은 두 곳은 채널로 찾는 것을 막아 두어서, 키가 없으면 유튜브에서 주소를 가져옵니다
const tubeKey = async () => state.tube || (window.WEB ? await WEB.tube() : "");
const canFind = async () => !!(FINDER || await tubeKey());
const plain = (s) => new DOMParser().parseFromString(s || "", "text/html").documentElement.textContent;       // 제목 속의 &quot; 같은 표시를 글자로
const long = (iso) => { const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso || ""); if (!m) return ""; const h = (+m[1] || 0) * 24 + (+m[2] || 0), n = +m[3] || 0, s = String(+m[4] || 0).padStart(2, "0"); return h ? `${h}:${String(n).padStart(2, "0")}:${s}` : `${n}:${s}`; };
const ago = (t) => { const d = (Date.now() - new Date(t)) / 864e5; return !(d >= 0) ? "" : d < 1 / 24 ? "방금" : d < 1 ? `${Math.floor(d * 24)}시간 전` : d < 31 ? `${Math.floor(d)}일 전` : d < 365 ? `${Math.floor(d / 30.4)}개월 전` : `${Math.floor(d / 365)}년 전`; };

async function ytGet(path, q) {
  let r, d;
  try { r = await fetch(YT_API + path + "?" + new URLSearchParams({ ...q, key: await tubeKey() })); d = await r.json(); } catch { throw new Error("유튜브에 연결하지 못했어요. 인터넷을 확인해 주세요."); }
  if (r.ok) return d;
  const why = JSON.stringify(d.error || {});
  throw new Error(/quota|rateLimit/i.test(why) ? "오늘 쓸 수 있는 유튜브 검색을 다 썼어요. 링크를 붙여 넣는 것은 계속 됩니다."
    : /SERVICE_DISABLED|accessNotConfigured/i.test(why) ? "유튜브 검색이 꺼져 있어요. 구글 클라우드에서 YouTube Data API v3을 켜 주세요."
    : /referer|referrer/i.test(why) ? `이 키는 다른 주소에서만 쓰게 되어 있어요. 구글 클라우드의 키 설정에 ${location.origin}/* 를 넣어 주세요.`
    : /API.?key|API_KEY/i.test(why) ? "유튜브 검색 키가 맞지 않아요. 키를 다시 넣어 주세요." : "유튜브 검색이 되지 않아요. 잠시 뒤에 다시 해 주세요.");
}
const ytItem = (v) => ({ ...v, title: plain(v.title), channel: plain(v.channel), live: v.state === "live", soon: v.state === "upcoming", long: long(v.duration) });
async function ytAsk(q, live, channel = "") {                          // 내 키가 있으면 유튜브에 직접, 없으면 검색기에 묻습니다
  if (!await tubeKey()) {
    let d; try { d = await (await fetch(FINDER + "?" + new URLSearchParams({ q, live: live ? 1 : 0, channel }))).json(); } catch { throw new Error("유튜브 검색기에 연결하지 못했어요. 잠시 뒤에 다시 해 주세요."); }
    if (d.error) throw new Error(d.error === "quota" ? "오늘 쓸 수 있는 유튜브 검색을 다 썼어요. 링크를 붙여 넣는 것은 계속 됩니다." : "유튜브 검색이 되지 않아요. 잠시 뒤에 다시 해 주세요.");
    return d.items.map(ytItem);
  }
  const d = await ytGet("search", { part: "snippet", type: "video", videoEmbeddable: "true", maxResults: channel ? 1 : 24, regionCode: "KR", relevanceLanguage: "ko", ...(q ? { q } : {}), ...(live ? { eventType: "live" } : {}), ...(channel ? { channelId: channel } : {}) });
  const items = (d.items || []).filter((v) => v.id?.videoId).map((v) => ({ video: v.id.videoId, title: v.snippet.title, channel: v.snippet.channelTitle, at: v.snippet.publishedAt, state: v.snippet.liveBroadcastContent, pic: v.snippet.thumbnails?.medium?.url || "" }));
  if (items.length) try { const m = await ytGet("videos", { part: "contentDetails", id: items.map((v) => v.video).join(",") }), by = Object.fromEntries(m.items.map((v) => [v.id, v.contentDetails.duration])); items.forEach((v) => { v.duration = by[v.video]; }); } catch {}
  return items.map(ytItem);
}
async function ytSearch(q, live) {                                     // 같은 말을 다시 찾으면 방금 결과를 씁니다. 하루에 찾을 수 있는 횟수를 아끼려고요
  const id = `yt2|${live ? 1 : 0}|${q}`;
  try { const c = JSON.parse(sessionStorage.getItem(id)); if (c && Date.now() - c.at < (live ? 5 : 60) * 6e4) return c.items; } catch {}
  const items = await ytAsk(q, live);
  try { sessionStorage.setItem(id, JSON.stringify({ at: Date.now(), items })); } catch {}
  return items;
}

/* ---------- 결과 화면: 유튜브 / 지금 생중계 / 국감 목록 ---------- */
let searching = 0;
function tubeHead(q, on) {
  const tab = (id, name) => el("button", { type: "button", ariaPressed: String(on === id), onclick: () => run(() => tube(q, id)) }, name);
  return el("div", { className: "chips tubetabs" }, tab("list", "국감 목록"), tab("all", "유튜브"), tab("live", "지금 생중계"));
}
function openPanel() { if (document.body.dataset.tab !== "find") goto1("find"); if ($("#plan").hidden) scrollTo(0, 0); $("#plan").hidden = false; $("#box").classList.remove("planning"); $("#box").classList.add("finding"); for (const n of [$("#hi"), $("#today"), $("#answer"), ...document.querySelectorAll("#box .ways")]) n.hidden = true; }
async function tube(text, tab = "", found = null, say = "") {
  const n = ++searching, key = await canFind(), said = (text || "").trim(), q = said.replace(LIVE, " ").replace(/\s+/g, " ").trim();
  tab ||= q !== said ? "live" : found?.total ? "list" : key ? "all" : found ? "list" : "all";
  if (tab === "list") {
    let d = found; if (!d) { d = said ? await ask4(said) : null; if (d?.kind !== "videos") d = await ask4("2026년 국정감사"); }
    if (n === searching) listVideos({ ...d, q: said });
    return;
  }
  const live = tab === "live", ask = q || (live ? "국회" : "국정감사"), box = $("#plan"), web = `https://www.youtube.com/results?search_query=${encodeURIComponent(ask + (live ? " 생중계" : ""))}`;
  const onair = el("div", { className: "chips onair" }, ...ONAIR.map(([name, id, at]) => at && !key ? el("a", { className: "out", href: `https://www.youtube.com/@${at}/live`, target: "_blank", rel: "noopener" }, el("i", {}), `${name} 유튜브에서 열기`) : el("button", { type: "button", onclick: () => run(() => tuneIn(name, id, () => tube(text, tab), at)) }, el("i", {}), `${name} 틀기`)));
  const body = el("ul", { className: "cards" }), note = el("p", { className: "vnote" }), foot = el("p", { className: "vnote" });
  const link = (t) => el("a", { href: web, target: "_blank", rel: "noopener" }, t), close = el("button", { type: "button", className: "link", onclick: () => { $("#text").value = ""; unplan(); } }, "닫기");
  box.replaceChildren(tubeHead(said, tab), ...(say ? [el("p", { className: "ptitle" }, say)] : []), ...(live ? [onair] : []), note, body, foot); openPanel();
  foot.append(close);
  if (!key) {
    note.append(live ? "국회방송은 바로 틀 수 있습니다. 다른 생중계는 아래에서 찾아 주소를 위 입력창에 붙여 넣으세요." : "검색 결과를 이 화면에 띄우려면 유튜브 검색 키가 필요합니다. 지금은 아래를 눌러 유튜브에서 고른 다음, 그 주소를 위 입력창에 붙여 넣으세요."); body.remove();
    const go = link(`유튜브에서 ‘${ask}${live ? " 생중계" : ""}’ 찾기`); go.className = "ytgo"; note.after(go);
    if (!live) box.insertBefore(el("p", { className: "vnote" }, "지금 나오는 방송으로 바로 해 볼 수도 있습니다."), foot), box.insertBefore(onair, foot);
    return;
  }
  note.textContent = `‘${ask}’ ${live ? "생중계를" : "영상을"} 유튜브에서 찾는 중입니다.`;
  let items; try { items = await ytSearch(ask, live); } catch (e) { if (n === searching && found && !live) return listVideos({ ...found, q: said });      // 유튜브 검색이 안 되면 넣어 둔 국감 목록에서 보여 줍니다
    if (n === searching) { note.replaceChildren(e.message + " ", link("유튜브에서 직접 찾기")); body.remove(); } return; }
  if (n !== searching) return;
  if (live && !q) { const near = (v) => (/국회방송|NATV/i.test(v.channel + v.title) ? 0 : /본회의|위원회|청문회|대정부|국정\s*감사|국감|국정\s*조사/.test(v.title) ? 1 : 2); items = [...items].sort((a, b) => near(a) - near(b)); }      // 회의를 내보내는 방송부터
  note.textContent = items.length ? `‘${ask}’ ${live ? "지금 생중계 중인 영상" : "유튜브 영상"} ${items.length}개` : `‘${ask}’ ${live ? "생중계는 지금 없습니다. 다른 말로 찾거나 위의 방송을 틀어 보세요." : "영상을 찾지 못했습니다. 기관이나 의원 이름으로 찾아 보세요."}`;
  const again = () => tube(text, tab);
  body.append(...items.map((v) => el("li", {}, el("button", { type: "button", onclick: () => run(() => (v.video === "NnqpPyK58Ik" ? (unplan(), playReal()) : plan({ video: v.video, title: v.title, channel: v.channel, back: again, go: (h, at) => playYouTube(h, at) }))) },
    el("span", { className: "pic" }, v.pic ? el("img", { src: v.pic, alt: "", loading: "lazy" }) : "", v.live ? el("em", { className: "on" }, "생중계") : v.soon ? el("em", {}, "예정") : v.long && el("em", {}, v.long)), el("b", {}, v.title), el("small", {}, [v.channel, v.live ? "지금 방송 중" : ago(v.at)].filter(Boolean).join(", "))))));
  foot.prepend(link("유튜브에서 더 보기"), " ", el("a", { href: "https://www.youtube.com/t/terms", target: "_blank", rel: "noopener" }, "유튜브 약관"), " ");
}
// 그 채널이 지금 내보내는 생중계를 찾습니다. 유튜브 재생기에게 물어보므로 키가 필요 없습니다
async function tuneIn(name, channel, back, at) {
  if (at && await canFind()) {                                        // 뉴스 채널은 검색으로 찾습니다
    const v = (await ytAsk("", true, channel))[0];
    if (!v) throw new Error(`${name}에는 지금 생중계가 없어요. 다른 방송을 틀거나 링크를 붙여 넣어 주세요.`);
    return plan({ video: v.video, title: v.title, channel: name, back, go: (h, at) => playYouTube(h, at) });
  }
  await youtubeApi();
  const frame = el("iframe", { className: "probe", allow: "autoplay; encrypted-media", referrerPolicy: "strict-origin-when-cross-origin", title: name + " 생중계 찾기", src: `https://www.youtube.com/embed/live_stream?channel=${channel}&enablejsapi=1&origin=${encodeURIComponent(location.origin)}` });
  $("#plan").append(frame);
  try {
    const d = await new Promise((ok, no) => {
      const none = () => no(new Error(`${name}에는 지금 생중계가 없어요. 다른 방송을 틀거나 링크를 붙여 넣어 주세요.`));
      const p = new YT.Player(frame, { events: { onReady: async () => { for (let i = 0; i < 25; i++) { const v = p.getVideoData?.(); if (/^[\w-]{11}$/.test(v?.video_id || "") && v.video_id !== "live_stream") return ok(v); await sleep(200); } none(); }, onError: none } });
      setTimeout(none, 12000);
    });
    await plan({ video: d.video_id, title: d.title || "", channel: name, back, go: (h, at) => playYouTube(h, at) });
  } finally { frame.remove(); }
}

/* ---------- 첫 화면의 국회방송: 열자마자 지금 나오는 방송이 소리 없이 틀어져 있습니다. 검색을 쓰지 않습니다 ---------- */
let onNow = null, tvTurn = 0;
function tvStop() { tvTurn++; $("#tv iframe")?.remove(); }
async function tvPlay() {
  if (document.body.dataset.tab !== "find") return tvStop();          // 방송은 '국감 찾기'에서만 틉니다
  const n = ++tvTurn, [name, channel] = ONAIR[0]; $("#tv iframe")?.remove(); 
  const none = () => { if (n !== tvTurn) return; onNow = null; $("#tv iframe")?.remove(); $("#tvon").textContent = "국회방송"; $("#tvon").className = ""; $("#tvtitle").textContent = "국감, 본회의, 청문회가 열리면 여기에 바로 나옵니다"; document.body.classList.add("nolive"); };
  try {
    await youtubeApi(); if (n !== tvTurn || document.body.dataset.view !== "home") return;
    const frame = el("iframe", { allow: "autoplay; encrypted-media", referrerPolicy: "strict-origin-when-cross-origin", title: "지금 국회방송", src: `https://www.youtube.com/embed/live_stream?channel=${channel}&autoplay=1&mute=1&controls=0&playsinline=1&enablejsapi=1&origin=${encodeURIComponent(location.origin)}` });
    $("#tv").append(frame);
    const p = new YT.Player(frame, { events: { onReady: async () => {
      for (let i = 0; i < 40 && n === tvTurn; i++) { const v = p.getVideoData?.(); if (/^[\w-]{11}$/.test(v?.video_id || "") && v.video_id !== "live_stream" && v.title) { onNow = { video: v.video_id, title: v.title, channel: name }; document.body.classList.remove("nolive"); $("#tvon").textContent = "국회방송 생중계"; $("#tvon").className = "on"; $("#tvtitle").textContent = v.title.replace(/^\[[^\]]*\]\s*/, ""); p.playVideo?.(); return; } await sleep(300); }
      none();
    }, onError: none } });
  } catch { none(); }
}
async function joinLive() {                              // 지금 방송을 바로 같이 듣습니다. 제목에서 무슨 회의인지 알아냅니다
  if (!onNow) return tube("", "live");
  const d = await post("hearing/look", { video: onNow.video, title: onNow.title });
  await playYouTube({ ...onNow, ...d, agency: d.agency || "국회", year: d.year || YEAR() });
}
