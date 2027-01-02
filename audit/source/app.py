"""국감 방청석: 국정감사 시민 모니터 위원을 위한 AI 에이전트"""
import hmac
import json
import os
import re
import threading
from flask import Flask, jsonify, render_template, request, send_file
from core import agent, classify, config, db, demands, digest, evaluate, eyes, floor, tidy, grow, hearing, knowledge, learn, live, llm, me, pack, parse, people, photo, relay, report, senior, service, sheet, speaker, stand, turns, videos, watch

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 20 * 1024 * 1024
app.json.ensure_ascii = False
app.json.sort_keys = False
app.config["TEMPLATES_AUTO_RELOAD"] = True
db.init()
hearing.apart()
hearing.once()
threading.Thread(target=relay.join, daemon=True).start()       # 내 키가 없으면 함께 쓰는 AI에 연결합니다. 앱은 기다리지 않고 켭니다


@app.before_request
def guard():
    """ACCESS_CODE 를 정해 두면, 그 암호를 아는 사람만 AI를 쓸 수 있습니다(인터넷에 올렸을 때 비용 보호)."""
    if request.path.startswith("/api/") and config.ACCESS_CODE:
        if not hmac.compare_digest(request.headers.get("X-Access-Code", "").encode(), config.ACCESS_CODE.encode()):
            return jsonify(error="입장 암호를 넣어 주세요.", code=True), 401


@app.after_request
def headers(r):
    """기본 보안 조치: 다른 사이트가 이 화면을 끼워 넣거나 파일 종류를 속이지 못하게 합니다."""
    r.headers["X-Content-Type-Options"] = "nosniff"
    r.headers["X-Frame-Options"] = "SAMEORIGIN"
    r.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return r


@app.errorhandler(ValueError)
@app.errorhandler(llm.LLMError)
def known(e):
    return jsonify(error=str(e), need=getattr(e, "need", None)), 422


@app.errorhandler(413)
def too_big(_):
    return jsonify(error="파일이 너무 커요. 20MB보다 작은 파일을 넣어 주세요."), 413


@app.get("/")
def home():
    return render_template("index.html")


@app.get("/api/state")
def state():
    return jsonify(tube=config.YOUTUBE_KEY, ai=bool(config.PROVIDER), ears=hearing.can_hear(), hearings=report.hearings(), scenes=report.SCENES, model=config.LLM_MODEL, labels=classify.LABELS + [classify.UNKNOWN],
                   statuses=agent.STATUSES, watches=watch.all_(), signals=knowledge.signals(), docs=db.rows("SELECT id, agency, year, title, kind, created FROM docs WHERE kind<>'full' ORDER BY agency, year DESC, id"),
                   thanks=learn.thanks(request.args.get("name", "").strip()[:20]), memory=senior.memory("기상청"))


VIDEO = re.compile(r"청문회|회의|토론|뉴스|회견|브리핑|연설|생중계|라이브|생방송|실시간|영상|방송|유튜브|감사|국감|live", re.I)


ASKING = re.compile(r"에 대해서?|(은|는|이|가)?\s*(뭐라고|어떻게\s*됐)\S*(\s*(했|말했)\S*)?|(이|가|은|는)?\s*(너무 |정말 |제일 )?(궁금\S*|알고\s*싶\S*|보고\s*싶\S*|알려\s*(줘|주세요)\S*|보여\s*(줘|주세요)\S*|찾아\s*(줘|주세요|봐)\S*|틀어\s*(줘|주세요)\S*)|[?!.]+$")


def search(text, say=""):
    """기억에 없는 것은 유튜브에서 찾게 넘깁니다. 찾는 말에서 '궁금해요', '알려 줘' 같은 말은 뺍니다."""
    q = " ".join(ASKING.sub(" ", text).split()) or text.strip()
    return dict(kind="search", q=q, say=say)


def talk(text, agency, year):
    """소개면 기억하고, 질문이면 기록에서 찾아 답합니다. 못 알아들었으면 무엇을 할 수 있는지 말해 줍니다."""
    who = turns.find(text)                         # 의원 이름만 적으면 올해 국정감사에서 질의한 자리를 모두 보여 줍니다
    if who:
        return dict(kind="turns", q=text, **who)
    seen = videos.find(text)                       # "2026년 기재위 국감"처럼 적으면 영상 목록을 보여 줍니다
    if seen:
        return dict(kind="videos", q=text, **seen)
    if agency in ("", "기상청") or not year.isdigit() or year == "0":      # 고른 것이 없으면 기상청 국감(2025년 답변)을 기준으로 봅니다
        d = service.load_real()
        agency, year = d["agency"], d["prev"]
    past = live.past_of(agency, int(year))
    who = report.about(text)                       # 의원 이름을 물었으면 그 의원의 질의를 보여 줍니다
    if who and who.get("miss"):                    # 기억하는 국감에 없는 의원이면 올해 질의한 자리를, 그것도 없으면 유튜브에서 찾습니다
        seen = turns.find(who["miss"])
        if seen:
            return dict(kind="turns", q=search(text)["q"], **seen)
        return search(text, f"{who['miss']} 의원이 나오는 영상을 유튜브에서 찾았습니다.")
    if who:
        return dict(kind="answer", **{**who, "q": search(text)["q"]})
    asked = parse.is_question(text) or me.WONDER.search(text)
    label, _ = live.rule(text)
    if not asked and not label and VIDEO.search(text) and not me.INTRO.search(text):      # "경제부총리 청문회", "국회 생중계"처럼 볼 것을 적었을 때
        return search(text)
    if not asked:
        who = me.read(text, past)
        if who["likes"] or who["first"] or me.INTRO.search(text) and not re.search(r"궁금|관심", text):      # 모르는 문제가 궁금하다고 하면 인사로 넘기지 않고 답합니다
            return dict(kind="hello", agency=agency, prev=int(year), me=who)
    if me.HELLO.search(text):
        return dict(kind="answer", answer=f"안녕하세요. {agency} 국감의 답변과 봉사자가 남긴 말을 기억하는 옆자리 선배예요. 궁금한 문제를 말해 주시면 거기부터 같이 볼게요.", cites=[], notes=[])
    if label and not asked:                        # "검토하겠습니다"처럼 답변을 그대로 적었을 때
        n = sum(p["label"] == label for p in past)
        return dict(kind="answer", answer=f"‘{label}’로 들리는 답이에요. 제가 기억하는 {agency} {year}년 답변 {len(past)}개 가운데 {n}개가 이런 답이었어요.", cites=[], notes=[])
    if not asked and not re.search(r"궁금|관심", text) and not any(parse.flat(text) in parse.flat(p["topic"] + p["quote"]) for p in past) and not knowledge.linked(text):
        return search(text)                        # 묻는 말도 아니고 기억에도 없는 말이면 유튜브에서 찾습니다
    d = senior.ask(text, request.form.get("scope", ""), request.form.get("me", ""))
    if not d["cites"] and not d["notes"]:
        return search(text, f"받아 둔 {agency} 국감에는 없는 이야기라 유튜브에서 찾았습니다.")
    return dict(kind="answer", **d)


@app.post("/api/input")
def take():
    f = request.files.get("file")
    text, name = request.form.get("text", ""), ""
    agency, year = request.form.get("agency", "").strip(), request.form.get("year", "").strip()
    if f and f.filename:
        name = f.filename
        if name.lower().endswith(".json"):         # 지난 위원에게 받은 기억 파일
            try:
                return jsonify(kind="memory", got=pack.load(json.loads(f.read().decode("utf-8"))))
            except (UnicodeDecodeError, json.JSONDecodeError):
                raise ValueError("파일을 읽지 못했어요. ‘기억 파일로 건네기’로 만든 파일인지 확인해 주세요.") from None
        text = parse.read_file(name, f.read())
    elif not text.strip():
        raise ValueError("회의록이나 질문을 넣어 주세요.")
    elif parse.is_short(text):                     # 짧은 말은 무엇이든 선배에게 건넨 말로 봅니다
        return jsonify(talk(text, *request.form.get("base", "").partition("|")[::2]))
    if year and not (year.isdigit() and 1988 <= int(year) <= 2100):
        raise ValueError("연도는 2026처럼 네 자리 숫자로 적어 주세요.")
    return jsonify(kind="job", job=service.start([service.prepare(text, name, agency, int(year) if year else None)]))


@app.post("/api/sample")
def sample():
    """예시. live 면 지난해 회의록만 저장하고, 올해 것은 영상 대본으로 돌려줍니다."""
    live_mode = bool((request.get_json(silent=True) or {}).get("live"))
    text = {y: (config.DATA / "sample" / f"sample_{y}.txt").read_text(encoding="utf-8") for y in (2025, 2026)}
    script = [t for t in parse.turns(text[2026]) if t["kind"] in ("member", "agency")] if live_mode else None
    if live_mode and db.one("SELECT 1 AS x FROM docs WHERE text=?", text[2025].strip()):
        return jsonify(kind="ready", script=script)
    items = [service.prepare(text[y], f"예시 {y}년 회의록") for y in ((2025,) if live_mode else (2025, 2026))]
    return jsonify(kind="job", job=service.start(items), script=script)


@app.post("/api/real")
def real():
    return jsonify(service.load_real())


@app.post("/api/hearing/look")
def hearing_look():
    """유튜브 링크를 받으면 제목을 보고 어느 국감인지 어림합니다. 맞는지는 사람이 확인합니다."""
    b = request.get_json(force=True)
    return jsonify(hearing.look(str(b.get("video") or ""), str(b.get("title") or "")[:200], str(b.get("agency") or ""), int(b.get("year") or 0), marks(b)))


def marks(b):
    """화면이 유튜브에서 받아 넘겨준 시각표. 넣어 둔 목록에 없는 영상일 때만 씁니다."""
    return [x for x in (b.get("marks") or [])[:200] if isinstance(x, list) and len(x) == 2 and isinstance(x[0], (int, float)) and isinstance(x[1], str)]


def opened(s):
    return dict(sid=s.id, agency=s.agency, year=s.year, prev=s.prev, past=s.past, memory=senior.memory(s.agency, s.prev), me=s.me, kind=s.kind, committee=s.committee, part=s.part, eyes=len(learn.eyes()), asked=len(demands.of("", "", s.year or 0, s.kind) if s.kind in demands.WIDE else demands.mine(s.agency, s.year or 0)))


@app.post("/api/live/start")
def live_start():
    b = request.get_json(force=True)
    agency, year, prev = str(b.get("agency", "")).strip()[:40], int(b.get("year") or 0), int(b.get("prev") or 0)
    if b.get("hearing"):                           # 예시가 아닌 국감: 기관과 연도를 알면 받아 적은 글을 저장하고 보고서를 만듭니다
        agency = knowledge.canonical(hearing.ALIAS.get(agency, agency))
        if not agency or not 1988 <= year <= 2100:
            raise ValueError("어느 기관의 몇 년 국감인지 적어 주세요.")
        if report.is_real(agency, year):
            raise ValueError("이 국감은 예시로 이미 들어 있어요. 메뉴의 '예시 국감 같이 보기'를 눌러 주세요.")
        prev = (hearing.past_year(agency, year) or {}).get("year", 0)
    s = live.start(agency, prev, str(b.get("me") or ""), year)
    if b.get("hearing"):
        h = hearing.open_(agency, year, str(b.get("video") or "")[:20], str(b.get("title") or ""), str(b.get("committee") or ""))
        s.hid, s.part, s.committee, s.title, s.kind = h["id"], h["part"], h["committee"], h["title"], hearing.kind_of(h["title"])
        s.turns = turns.of(h["video"], marks(b))["turns"]
        s.rows = [[r["sec"], r["who"], r["name"], r["text"]] for r in db.rows("SELECT * FROM lines WHERE hearing_id=? ORDER BY sec, id", h["id"])]
        s.old = {id(r): r for r in s.rows}
    return jsonify(dict(opened(s), blocks=report.heard_blocks(s.rows) if s.rows else [], roster=turns.roster(s.committee), digests=digest.all_(s.hid), thanks=learn.thanks(str(b.get("name") or "").strip())))


@app.post("/api/report/left")
def report_left():
    """생중계로 들은 국감: 방송이 끝나고 국회방송이 적은 시각표를 받아 놓친 의원을 알려 줍니다."""
    b = request.get_json(force=True)
    agency, year, got = str(b.get("agency") or ""), int(b.get("year") or 0), b.get("marks") if isinstance(b.get("marks"), dict) else {}
    hs = [dict(h, marks=marks(dict(marks=got.get(h["video"]) or []))) for h in hearing.parts(agency, year)]
    return jsonify(left=turns.left(hs, {m["who"] for m in report.build(agency, year)["members"]}))


@app.post("/api/live/<sid>/past")
def live_past(sid):
    """영상을 보다가 지난 회의록을 넣었을 때. 그때부터 그 답변과 견줍니다."""
    s = live.get(sid)
    old = hearing.past_year(s.agency, s.year)
    if not old:
        raise ValueError(f"{s.year}년보다 앞선 {s.agency} 국감의 답변이 아직 없어요.")
    with s.lock:
        s.recall(old["year"])
        late = s.catch_up()
    for ev in late:
        hearing.keep_answer(s.hid, s.segs[ev["seg"]])
    return jsonify(dict(opened(s), late=late))


@app.post("/api/live/<sid>/listen")
def live_listen(sid):
    """영상 소리 몇 초와 그때의 화면 한 장. 받아 적은 말을 한 줄씩 보통 때와 똑같이 판정합니다."""
    b, s = request.get_json(force=True), live.get(sid)
    at, sec = float(b.get("at") or 0), min(60.0, max(0.5, float(b.get("sec") or 0)))
    if b.get("raw"):                               # 여러 토막을 한꺼번에 듣고, 적는 것은 /put 이 차례대로 합니다
        return jsonify(raw=hearing.listen_raw(s, str(b.get("audio") or ""), str(b.get("image") or ""), sec, at))
    return heard(s, hearing.listen(s, str(b.get("audio") or ""), str(b.get("image") or ""), at, sec))


@app.post("/api/live/<sid>/put")
def live_put(sid):
    """들은 토막을 시각 차례대로 적습니다."""
    b, s = request.get_json(force=True), live.get(sid)
    rows = [x for x in (b.get("raw") or [])[:60] if isinstance(x, dict) and x.get("who") in ("member", "agency", "chair", "other") and str(x.get("text") or "").strip()]
    return heard(s, hearing.put(s, rows, float(b.get("at") or 0), min(60.0, max(0.5, float(b.get("sec") or 0)))))


@app.post("/api/live/<sid>/words")
def live_words(sid):
    """AI 없이: 브라우저가 알아들은 글과, 화면에서 읽은 이름표. 말한 사람과 질의 시간까지 적습니다."""
    b, s = request.get_json(force=True), live.get(sid)
    at, sec, text = float(b.get("at") or 0), min(120.0, max(0.5, float(b.get("sec") or 0))), str(b.get("text") or "").strip()[:3000]
    plates = [p for p in (b.get("plates") or [])[:4] if isinstance(p, dict)]
    com = hearing.committee_in(str(b.get("screen") or "")[:80])
    if com and not s.committee and s.hid:
        s.committee = com
        db.run("UPDATE hearings SET committee=? WHERE id=?", com, s.hid)
    return heard(s, hearing.words(s, text, plates, at, sec) if text else [])


def heard(s, rows):
    """새로 적은 말을 한 줄씩 판정하고, 의원별 시간과 회의 진행을 다시 셉니다."""
    out = []
    for t, who, name, text in rows:
        ev = s.hear(text, who, t, name)
        if ev["type"] == "answer":
            hearing.keep_answer(s.hid, s.segs[ev["seg"]])
        out.append(dict(ev, text=text, who=who, name=name, at=t, say=senior.say(ev, s.by, s.left), taught=learn.tell(learn.spot(text, who)),
                        gloss=me.explain(text, s.told) if s.me["first"] else None, watch=watch.spot(s, text, who, name, t)))
    now = hearing.fresh(s)
    bs = report.heard_blocks(now)
    return jsonify(lines=out, committee=s.committee, roster=turns.roster(s.committee), blocks=bs, pace=report.pace(now, bs), cost=round(llm.spent - s.paid, 3))


@app.post("/api/live/<sid>/hear")
def live_hear(sid):
    b = request.get_json(force=True)
    text = str(b.get("text", "")).strip()[:2000]
    if not text:
        return jsonify(type="talk")
    s = live.get(sid)
    at = b.get("at") if isinstance(b.get("at"), (int, float)) else None
    ev = s.hear(text, b.get("who"), at, str(b.get("name") or "")[:30])
    if s.hid and at is not None:                   # AI 없이 낱말로 들을 때도 들은 말과 판정은 남깁니다. 말한 사람은 알 수 없습니다
        hearing.keep(s, [[at, "agency" if ev["type"] == "answer" else "member", "", text]], at, 0.2)
        if ev["type"] == "answer":
            hearing.keep_answer(s.hid, s.segs[ev["seg"]])
    return jsonify(dict(ev, say=senior.say(ev, s.by, s.left), taught=learn.tell(learn.spot(text, b.get("who"))),
                        gloss=me.explain(text, s.told) if s.me["first"] else None, watch=watch.spot(s, text, b.get("who"), str(b.get("name") or "")[:30], at, b.get("year"))))


@app.post("/api/watch")
def watch_add():
    """지켜볼 말을 적으면 같은 문제를 가리키는 표현까지 함께 지켜봅니다."""
    return jsonify(new=watch.add(str(request.get_json(force=True).get("word") or "")), watches=watch.all_())


@app.delete("/api/watch/<int:watch_id>")
def watch_drop(watch_id):
    watch.drop(watch_id, request.args.get("term", ""))
    return jsonify(watches=watch.all_())


@app.get("/api/real/lines")
def real_lines():
    return jsonify(service.lines())


@app.post("/api/live/<sid>/jump")
def live_jump(sid):
    """실제 영상을 다른 자리로 옮겼을 때: 그 자리의 질의가 작년 어느 문제인지 바로 알려 줍니다."""
    s = live.get(sid)
    at = float(request.get_json(force=True).get("at") or 0)
    s.ear = speaker.Listener()                     # 옮기기 전에 묻던 의원의 이름이 옮긴 자리에 붙지 않게
    if s.year:                                     # 직접 듣는 국감은 지금까지 들은 말에서 찾습니다
        ev = s.jump(hearing.before(s, at))
        return jsonify(dict(ev, say=senior.say(ev, s.by, s.left)))
    ev = s.jump(service.before(at), asked=any(who == "member" and t < at for t, who, *_ in service.lines()))      # 질의가 시작되기 전 업무보고는 견주지 않습니다
    return jsonify(dict(ev, say=senior.say(ev, s.by, s.left)))


@app.post("/api/live/<sid>/check")
def live_check(sid):
    """영상을 보면서 누른 체크. '달라요'면 이 자리의 판정을 바로 고치고, 같은 말에 다시 틀리지 않게 배웁니다."""
    b, s = request.get_json(force=True), live.get(sid)
    ok = {True: 1, False: 0}.get(b.get("ok"))
    label, seg = str(b.get("label") or ""), b.get("seg")
    was = b.get("was") if b.get("was") in live.ORDER else ""
    if ok is not None and label not in live.ORDER + ["단순 설명"]:
        raise ValueError("판정을 골라 주세요.")
    g = s.fix(seg, label, bool(b.get("other"))) if ok is not None and isinstance(seg, int) else None
    sec = b.get("at") if isinstance(b.get("at"), (int, float)) else None
    if g:
        hearing.keep_answer(s.hid, g)
    sec = sec + s.part * hearing.STEP if sec is not None else None
    c = learn.check(s.agency, int(b.get("year") or 0), sec, b.get("text"), was, label, ok, b.get("memo"), g and g["past_id"], int(b.get("id") or 0))
    return jsonify(dict(c, status=g and g["status"]))


@app.get("/api/floor")
def floor_rows():
    """국감장에서 눌러 적은 것. 기관을 안 적으면 위원회별 의원 명단을 줍니다."""
    a = request.args.get("agency", "")
    return jsonify(rows=floor.rows(floor.name_of(a), request.args.get("year", 0, type=int)), agency=floor.name_of(a)) if a else jsonify(teams=floor.teams())


@app.post("/api/floor")
def floor_save():
    b = request.get_json(force=True)
    return jsonify(id=floor.save(b), agency=floor.name_of(b.get("agency") or ""))


@app.delete("/api/floor/<int:row>")
def floor_drop(row):
    db.run("DELETE FROM floor WHERE id=?", row)
    return jsonify(ok=True)


@app.post("/api/live/<sid>/scene")
def live_scene(sid):
    """모니터 위원이 보면서 누르는 현장 기록: 고성, 자리 비움, 시간 넘김처럼 사람이 봐야 아는 것"""
    b, s = request.get_json(force=True), live.get(sid)
    sec = float(b["at"]) + s.part * hearing.STEP if isinstance(b.get("at"), (int, float)) else None
    return jsonify(report.scene(s.agency, int(b.get("year") or s.year or 0), sec, str(b.get("kind") or ""), str(b.get("who") or ""), str(b.get("memo") or "")))


@app.route("/api/scene/<int:scene_id>", methods=["POST", "DELETE"])
def edit_scene(scene_id):
    if request.method == "DELETE":
        db.run("DELETE FROM scenes WHERE id=?", scene_id)
    else:
        db.run("UPDATE scenes SET memo=? WHERE id=?", str(request.get_json(force=True).get("memo") or "")[:200], scene_id)
    return jsonify(ok=True)


@app.delete("/api/check/<int:check_id>")
def delete_check(check_id):
    db.run("DELETE FROM checks WHERE id=?", check_id)
    return jsonify(ok=True)


@app.post("/api/live/<sid>/tidy")
def live_tidy(sid):
    """질의 하나가 끝나면 처음부터 다시 읽고, 잘못 들은 이름과 용어만 고칩니다. 되돌릴 수도 있습니다."""
    b, s = request.get_json(force=True), live.get(sid)
    if b.get("undo"):
        return jsonify(items=[tidy.undo(s, float(b.get("at") or 0), str(b.get("old") or ""), str(b.get("new") or ""))])
    return jsonify(items=tidy.again(s, float(b.get("from") or 0), float(b.get("to") or 0)))


@app.post("/api/live/<sid>/digest")
def live_digest(sid):
    """방금 끝난 질의를 한 줄로. 자리를 비웠다 온 사람이 봅니다."""
    b, s = request.get_json(force=True), live.get(sid)
    return jsonify(item=digest.one(s, float(b.get("from") or 0), float(b.get("to") or 0)))


@app.post("/api/live/<sid>/who")
def live_who(sid):
    """이름을 모르는 사람이 누구인지 보는 사람이 적어 줍니다."""
    b, s = request.get_json(force=True), live.get(sid)
    name = hearing.name_it(s, float(b.get("from") or 0), float(b.get("to") or 0), str(b.get("name") or ""))
    now = hearing.fresh(s)
    bs = report.heard_blocks(now)
    return jsonify(name=name, committee=s.committee, roster=turns.roster(s.committee), blocks=bs, pace=report.pace(now, bs))


@app.get("/api/demands")
def asked_rows():
    """작년 국감에서 국회가 그 기관에 고치라고 한 것. 국감장에 들어가기 전에 훑어봅니다."""
    l = demands.mine(request.args.get("agency", ""), request.args.get("year", 0, type=int))
    return jsonify(items=[d["text"] for d in l], year=demands.YEAR, committee=l[0]["com"] if l else "")


@app.post("/api/live/<sid>/again")
def live_again(sid):
    """지금 묻는 문제가 앞에서나 지난 국감에서 나온 것인지."""
    b, s = request.get_json(force=True), live.get(sid)
    return jsonify(item=digest.again(s, float(b.get("from") or 0), float(b.get("to") or 0)))


@app.get("/api/people")
def people_all():
    return jsonify(people=people.cards())


@app.post("/api/live/<sid>/think")
def live_think(sid):
    s = live.get(sid)
    ev = s.think(int(request.get_json(force=True).get("n", -1)))
    if ev:
        hearing.keep_answer(s.hid, s.segs[ev["seg"]])
    return jsonify(event=ev and dict(ev, say=senior.say(ev, s.by, s.left)))


@app.get("/api/live/<sid>/todo")
def live_todo(sid):
    s = live.get(sid)
    return jsonify(senior.todo(s.agency, request.args.get("year", 0, type=int), s))


@app.post("/api/live/<sid>/keep")
def live_keep(sid):
    """끝낼 때 저절로: 오늘 들은 답변을 내년에 비교할 기억으로 남깁니다."""
    return jsonify(kept=service.keep_live(live.get(sid)))


@app.post("/api/live/<sid>/save")
def live_save(sid):
    b = request.get_json(force=True)
    s, year = live.get(sid), int(b.get("year") or 0)
    s.agency = s.agency or knowledge.canonical(str(b.get("agency", ""))[:40])
    if not s.agency:
        raise ValueError("어느 기관의 국감인지 적어 주세요.")
    if not s.segs:
        raise ValueError("저장할 답변이 아직 없어요.")
    if not max(s.prev, 1987) < year <= 2100:
        raise ValueError(f"영상 연도는 {s.prev}년보다 뒤여야 해요." if s.prev else "연도는 2026처럼 네 자리 숫자로 적어 주세요.")
    return jsonify(kind="job", job=service.start([s.item(year)]))


@app.post("/api/senior/ask")
def senior_ask():
    b = request.get_json(force=True)
    if len(str(b.get("q", "")).strip()) < 2:
        raise ValueError("궁금한 것을 적어 주세요.")
    s = live.SESSIONS.get(str(b.get("sid") or ""))
    s = s if s and s.year else None                 # 직접 듣고 있는 국감이면 오늘 들은 말에서도 찾습니다
    d = report.about(str(b["q"])[:300], s.agency if s else "")
    if not d:
        d = senior.ask(str(b["q"]), str(b.get("agency") or ""), str(b.get("me") or ""), s.rows if s else (), () if s or str(b.get("agency") or "기상청") != "기상청" else service.near(str(b["q"])[:300]))
        video = s and (db.one("SELECT video FROM hearings WHERE id=?", s.hid) or {}).get("video", "")
        d["spots"] = [dict(at=r[0], clock=report.tape(r[0]), text=f"{r[2]}: {r[3]}" if r[2] else r[3], **(dict(video=video) if s else {})) for r in d.pop("said", [])]
    return jsonify(d)


@app.get("/api/stand")
def stand_scenes():
    return jsonify(scenes=stand.scenes(), turns=stand.TURNS, early=stand.early())


@app.post("/api/stand")
def stand_reply():
    b = request.get_json(force=True)
    if b.get("quick"):                              # 말하는 동안과 답이 끝난 바로 뒤에는 함수가 먼저 봅니다
        return jsonify(stand.rule(" ".join(str(b.get("text", "")).split())[:400]))
    talk = [(str(w)[:1], str(x)[:400]) for w, x in (b.get("talk") or [])[-6:]]
    return jsonify(stand.reply(str(b.get("topic", ""))[:60], str(b.get("question", ""))[:400], b.get("text", ""), int(b.get("turn") or 1), talk))


@app.post("/api/note")
def note():
    b = request.get_json(force=True)
    return jsonify(senior.leave(str(b.get("agency", "")), int(b.get("year") or 0), int(b.get("past_id") or 0), b.get("name"), b.get("text"),
                                anywhere=bool(b.get("anywhere")), source="손메모" if b.get("source") else ""))


@app.post("/api/note/<int:note_id>")
def fix_note(note_id):
    b = request.get_json(force=True)
    return jsonify(learn.fix(note_id, b.get("words"), str(b.get("look") or "")))


@app.post("/api/agent/<int:past_id>")
def research(past_id):
    return jsonify(job=service.research(past_id))


@app.post("/api/forget")
def forget():
    service.forget_practice()
    return jsonify(ok=True)


@app.post("/api/ask/<int:past_id>")
def rewrite(past_id):
    b = request.get_json(force=True)
    service.rewrite(past_id, int(b.get("year") or 0), b.get("text"))
    return jsonify(ok=True)


@app.post("/api/hint")
def hint():
    b = request.get_json(force=True)
    text = str(b.get("text", "")).strip()[:500]
    if len(text) < 4:
        raise ValueError("기관이 할 만한 답변을 한 문장 적어 주세요.")
    return jsonify(senior.hint(text, str(b.get("agency", ""))))


@app.post("/api/memo")
def memo():
    """손메모 사진이나 직접 적은 메모. 여기서는 읽기만 하고, 사람이 확인한 것만 /api/note 로 저장합니다."""
    agency = request.form.get("agency", "") or "기상청"
    if agency == "기상청":
        service.load_real()
    f = request.files.get("file")
    r = photo.read(f.read(), agency) if f and f.filename else photo.lines(request.form.get("text", ""), agency)
    if not r["items"]:
        raise ValueError("메모 내용을 적어 주세요.")
    return jsonify(agency=agency, **r)


@app.get("/api/evaluate")
def scores():
    return jsonify(result=evaluate.last(), ai=bool(config.PROVIDER), human=learn.agreed())


@app.post("/api/evaluate")
def measure():
    return jsonify(job=service.evaluate())


@app.delete("/api/note/<int:note_id>")
def delete_note(note_id):
    db.run("DELETE FROM notes WHERE id=?", note_id)
    return jsonify(ok=True)


@app.get("/api/handover")
def handover():
    return jsonify(senior.handover(request.args.get("agency", ""), request.args.get("year", 0, type=int)))


@app.get("/api/job/<jid>")
def job(jid):
    j = service.JOBS.get(jid)
    if not j:
        return jsonify(error="작업을 찾지 못했어요. 앱이 다시 켜졌을 수 있으니 한 번 더 분석해 주세요."), 404
    return jsonify(j)


@app.get("/api/result")
def result():
    return jsonify(service.result(request.args.get("agency", ""), request.args.get("year", 0, type=int)))


@app.get("/api/report")
def get_report():
    return jsonify(dict(report.build(request.args.get("agency", ""), request.args.get("year", 0, type=int)), attitudes=sheet.ATTITUDE, scores=sheet.SCORES))


@app.post("/api/report")
def save_report():
    b = request.get_json(force=True)
    if not isinstance(b.get("body"), dict):
        raise ValueError("저장할 내용이 없어요.")
    b["body"].pop("watched", None)                 # 본 구간은 영상을 볼 때만 쌓입니다
    report.save(str(b.get("agency", ""))[:40], int(b.get("year") or 0), b["body"])
    return jsonify(ok=True)


@app.post("/api/report/gist")
def report_gist():
    b = request.get_json(force=True)
    return jsonify(text=report.gist(str(b.get("agency", "")), int(b.get("year") or 0), str(b.get("who", ""))))


@app.get("/api/eyes")
def eyes_all():
    """질의를 보는 눈: 다섯 가지와, 이 국감에서 찾은 것"""
    return jsonify(kinds=eyes.kinds(), items=eyes.rows(request.args.get("agency", ""), request.args.get("year", 0, type=int)))


@app.post("/api/eyes")
def eyes_look():
    b = request.get_json(force=True)
    num = lambda k: b[k] if isinstance(b.get(k), (int, float)) else None
    a, z, far = num("from"), num("to"), int(num("part") or 0) * hearing.STEP                    # 둘째 영상(2부)의 시각은 저장할 때 STEP 만큼 더해 둡니다
    a, z = a if a is None else a + far, z if z is None else z + far
    return jsonify(items=[dict(e, sec=e["sec"] - far) for e in eyes.look(str(b.get("agency", ""))[:40], int(b.get("year") or 0), str(b.get("who", ""))[:30], a, z if a is None or z is not None else a + 3600)])


@app.post("/api/eyes/<int:row_id>")
def eyes_judge(row_id):
    ok = request.get_json(force=True).get("ok")
    eyes.judge(row_id, ok if ok is None else bool(ok))
    return jsonify(ok=True)


@app.get("/api/practice")
def practice():
    return jsonify(**eyes.practice(), kinds=[{k: x[k] for k in ("name", "see")} for x in eyes.kinds()])


@app.get("/api/report.xlsx")
def report_file():
    f, name = sheet.make(request.args.get("agency", ""), request.args.get("year", 0, type=int))
    return send_file(f, as_attachment=True, download_name=name, mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")


@app.delete("/api/hearing")
def drop_hearing():
    """직접 들은 국감의 받아 적은 글을 지웁니다."""
    for t in ("hits", "eyes", "floor"):
        db.run(f"DELETE FROM {t} WHERE agency=? AND year=?", request.args.get("agency", ""), request.args.get("year", 0, type=int))
    db.run("DELETE FROM hearings WHERE agency=? AND year=?", request.args.get("agency", ""), request.args.get("year", 0, type=int))
    return jsonify(ok=True)


@app.post("/api/watched")
def add_watched():
    b = request.get_json(force=True)
    a, z = float(b.get("from") or 0), float(b.get("to") or 0)
    if 0 <= a < z <= 100000:
        report.watched(str(b.get("agency", ""))[:40], int(b.get("year") or 0), a, z)
    return jsonify(ok=True)


@app.get("/api/reel")
def reel():
    """7시간 국감 전체를 한 줄로 그릴 때 쓰는 자료: 의원마다 질의한 자리와 정회"""
    return jsonify(blocks=report.blocks(), recess=report.recess(), span=[service.lines()[0][0], service.lines()[-1][0]], twice=service.twice(), front=eyes.front(), days=[[r["year"], r["video"], r["com"], r["part"], r["org"], r["md"]] for r in videos.every()])


@app.post("/api/<any(pair,track):kind>/<int:row_id>")
def edit(kind, row_id):
    b = request.get_json(force=True)
    service.edit(kind, row_id, str(b.get("value", "")), str(b.get("note", "")))
    return jsonify(ok=True)


@app.delete("/api/doc/<int:doc_id>")
def delete(doc_id):
    service.remove(doc_id)
    return jsonify(ok=True)


@app.get("/api/knowledge/<any(criteria,ontology,agent,eyes):name>")
def read_knowledge(name):
    return jsonify(title=knowledge.NAMES[name], body=knowledge.get(name), default=knowledge.default(name))


@app.post("/api/knowledge/<any(criteria,ontology,agent,eyes):name>")
def save_knowledge(name):
    body = str(request.get_json(force=True).get("body", "")).strip()
    if not 10 <= len(body) <= 20000:
        raise ValueError("내용이 비어 있거나 너무 길어요.")
    if name == "criteria" and any(f"## {x}" not in body for x in classify.LABELS):
        raise ValueError("'## 약속', '## 조건부 검토', '## 회피', '## 단순 설명' 제목은 지우지 말아 주세요.")
    knowledge.save(name, body + "\n", request.get_json().get("who"))
    return jsonify(ok=True)


@app.get("/api/history")
def knowledge_history():
    return jsonify(items=knowledge.history())


@app.post("/api/history/<int:version>")
def knowledge_restore(version):
    knowledge.restore(version, request.get_json(force=True).get("who"))
    return jsonify(ok=True)


@app.post("/api/grow")
def grow_find():
    """들은 국감에서 새로 배울 것을 찾아 옵니다. 넣을지는 사람이 정합니다."""
    b = request.get_json(force=True)
    return jsonify(items=grow.find(str(b.get("agency") or ""), int(b.get("year") or 0)), ai=bool(config.PROVIDER))


@app.post("/api/grow/take")
def grow_take():
    b = request.get_json(force=True)
    return jsonify(note=grow.take(b.get("item") or {}, b.get("who")))


@app.get("/api/memory")
def memory_file():
    """선배가 배운 것을 파일 하나로. 다음 위원이 이 파일을 넣으면 이어받습니다."""
    return jsonify(pack.dump(request.args.get("by", "")))


if __name__ == "__main__":
    port = int(os.getenv("PORT", 5000))
    print(f"\n  브라우저에서 http://127.0.0.1:{port} 을 여세요.",
          f"AI 연결됨: {config.LLM_MODEL}\n" if config.PROVIDER else "\n")
    app.run(host="127.0.0.1", port=port, threaded=True)
