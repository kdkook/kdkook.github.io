"""입력 하나를 받아 끝까지 처리하는 흐름(워크플로). 순서는 정해져 있고, 예외만 agent.py 가 맡습니다."""
import functools
import json
import re
import threading
import uuid
from . import agent, classify, config, db, knowledge, learn, llm, parse, senior, vectors

JOBS = {}
_lock = threading.Lock()      # 한 번에 하나씩 분석합니다 (비용과 DB 충돌 방지)
COLS = ("doc_id seq agency year asker speaker question answer topic label label_ai reason quote due "
        "q_basis q_alt needs_human check_note").split()


class NeedInfo(ValueError):
    def __init__(self, need):
        super().__init__("기관 이름이나 연도를 찾지 못했어요. 아래 칸에 적어 주세요.")
        self.need = need


def prepare(text, name="", agency="", year=None):
    text = (text or "").strip()
    if len(text) > config.MAX_CHARS:
        raise ValueError("회의록이 너무 길어요. 질의가 있는 부분만 나눠서 넣어 주세요.")
    pairs = parse.split_pairs(text)
    if not pairs:
        raise ValueError("질의와 답변을 찾지 못했어요. 회의록 원문을 그대로 넣거나, 메모라면 '질의: … / 답변: …'으로 적어 주세요.")
    agency = knowledge.canonical(agency or parse.find_agency(text, pairs) or "")
    year = year or parse.find_year(text, name)
    pairs = [p for p in pairs if not agency or not parse.other_ministry(knowledge.canonical_role(p["role"]), agency)]
    need = [k for k, v in (("agency", agency), ("year", year)) if not v]
    if need:
        raise NeedInfo(need)
    return dict(text=text, title=name or f"{year}년 {agency} 회의록", agency=agency, year=int(year),
                pairs=_pick(pairs), total=len(pairs))


def _pick(pairs):
    """하루 회의록은 질의와 답변이 수백 쌍입니다. 약속, 검토, 회피로 들리는 답변부터 고르고 남는 자리는 긴 답변으로 채웁니다."""
    if len(pairs) <= config.MAX_PAIRS:
        return pairs
    order = sorted(range(len(pairs)), key=lambda i: (classify._rule(pairs[i])["label"] == "단순 설명", -len(pairs[i]["answer"])))
    return [pairs[i] for i in sorted(order[:config.MAX_PAIRS])]


def start(items):
    job = dict(id=uuid.uuid4().hex, state="wait", log=[], error="", result=None)
    if len(JOBS) > 50:
        for k in list(JOBS)[:25]:
            JOBS.pop(k, None)
    JOBS[job["id"]] = job
    threading.Thread(target=_run, args=(job, items), daemon=True).start()
    return job["id"]


def _run(job, items):
    with _lock:
        job["state"] = "run"
        try:
            for it in items:
                _one(it, lambda s: job["log"].append(s))
            last = max(items, key=lambda i: i["year"])
            job["result"] = dict(agency=last["agency"], year=last["year"])
            job["state"] = "done"
        except (llm.LLMError, ValueError) as e:
            job.update(state="error", error=str(e))
        except Exception as e:
            import traceback
            traceback.print_exc()
            job.update(state="error", error=f"분석하다가 멈췄어요. ({type(e).__name__}) 다시 시도해 주세요.")


def _one(it, say):
    y, pairs = it["year"], it["pairs"]
    say(f"{y}년 회의록에서 질의와 답변 {it['total']}쌍을 찾았습니다."
        + (f" 비용을 줄이려고 약속이나 검토로 들리는 답변부터 {len(pairs)}쌍만 봅니다." if it["total"] > len(pairs) else ""))
    classify.classify(pairs, lambda n: say(f"{y}년 답변을 기준표로 판정하는 중 ({n}/{len(pairs)})"))
    for d in db.rows("SELECT id FROM docs WHERE agency=? AND year=? AND text=?", it["agency"], y, it["text"]):
        remove(d["id"])                                   # 같은 회의록을 다시 넣으면 새 분석으로 바꿉니다
    with db.conn() as c:
        doc = c.execute("INSERT INTO docs(agency,year,title,text,kind) VALUES(?,?,?,?,?)",
                        (it["agency"], y, it["title"], it["text"], it.get("kind", "minutes"))).lastrowid
        for i, p in enumerate(pairs):
            p.update(doc_id=doc, seq=i + 1, agency=it["agency"], year=y)
            p["id"] = c.execute(f"INSERT INTO pairs({','.join(COLS)}) VALUES({','.join('?' * len(COLS))})",
                                [p[k] for k in COLS]).lastrowid
    try:
        n = vectors.add(pairs)
    except Exception:
        remove(doc)                                       # 반쯤 저장된 회의록을 남기지 않습니다
        raise
    say(f"{y}년 회의록을 {n}조각으로 나눠 Vector DB에 저장했습니다.")
    later = db.one("SELECT min(year) AS y FROM pairs WHERE agency=? AND year>?", it["agency"], y)["y"]
    for target in filter(None, (y, later)):
        agent.track(it["agency"], target,
                    lambda i, t, topic, target=target: say(f"{target}년 국감에서 '{topic}' 추적했습니다 ({i}/{t})"))
        senior.write_questions(it["agency"], target)                        # 기관에 보낼 질문을 씁니다


def keep_live(s):
    """들은 국감의 답변을 내년에 비교할 기억으로 저장합니다. 판정은 이미 끝났으니 AI를 다시 부르지 않습니다."""
    segs = [g for g in s.segs if g["label"] in ("약속", "조건부 검토", "회피", agent.PROGRESS)]
    if not s.hid or not segs or not s.year:
        return 0
    title = f"{s.year}년 {s.agency} 영상 기록 {s.hid}"
    doc = db.one("SELECT id FROM docs WHERE title=? AND kind='live'", title)
    doc = doc["id"] if doc else db.run("INSERT INTO docs(agency,year,title,text,kind) VALUES(?,?,?,?,'live')", s.agency, s.year, title, title)
    have, new = {p["quote"] for p in db.rows("SELECT quote FROM pairs WHERE doc_id=?", doc)}, []
    for g in segs:
        if g["quote"] in have:
            continue
        have.add(g["quote"])
        p = dict(asker=g.get("asker") or "", speaker=g.get("speaker") or "영상 속 기관", question=g["q"], answer=g["a"])
        r = classify._rule(p)
        p.update({k: str(r.get(k) or "") for k in ("topic", "due", "q_basis", "q_alt")}, label=g["label"], label_ai=g["label"], reason="영상을 들으며 낸 판정입니다.", quote=g["quote"],
                 needs_human=0, check_note="", doc_id=doc, seq=len(have), agency=s.agency, year=s.year)
        p["id"] = db.run(f"INSERT INTO pairs({','.join(COLS)}) VALUES({','.join('?' * len(COLS))})", *[p[k] for k in COLS])
        new.append(p)
    try:
        vectors.add(new)
    except llm.LLMError:                                  # 찾기용 조각은 다음에 다시 만듭니다
        pass
    return len(new)


def evaluate():
    """성능 재기도 다른 분석과 같은 줄에서 돌립니다."""
    from . import evaluate as ev
    job = dict(id=uuid.uuid4().hex, state="wait", log=[], error="", result=None)
    JOBS[job["id"]] = job

    def go():
        with _lock:
            try:
                job.update(result=ev.run(lambda s: job["log"].append(s)), state="done")
            except Exception as e:
                job.update(state="error", error=str(e) if isinstance(e, (llm.LLMError, ValueError)) else f"시험하다가 멈췄어요. ({type(e).__name__})")
    threading.Thread(target=go, daemon=True).start()
    return job["id"]


def load_real():
    """실제 기상청 국감. 국회회의록에서 고른 문제 8개를 원문 그대로 옮기고 미리 정리해 둔 자료입니다.
    앱이 그 자리에서 낸 판정이 아니므로 kind='curated' 로 구분하고 화면에도 그렇게 적습니다."""
    d = json.loads((config.DATA / "real" / "kma.json").read_text(encoding="utf-8"))
    with _lock:
        old = db.rows("SELECT id, title FROM docs WHERE agency=? AND kind='curated'", d["agency"])
        titles = {y: f"{y}년 {d['agency']} 국감 정리본 v{d['version']}" for y in (d["prev"], d["year"])}
        if {o["title"] for o in old} != set(titles.values()):
            for o in old:
                remove(o["id"])
            _save_real(d, titles)
        else:
            vectors.refresh(d["agency"])
    ls, at = lines(), {}
    for it in d["items"]:                                   # 작년 답변마다, 올해 영상에서 그 이야기가 나오는 자리를 찾아 둡니다
        q = parse.flat((it.get("now") or {}).get("quote", ""))
        t = next((t for t, who, _, x in ls if q and who == "agency" and (parse.flat(x) in q or q in parse.flat(x)) and len(x) > 8), None)
        if t:
            at[it["topic"]] = next(s for s, *_ in reversed(ls) if s <= t - LEAD)
    return dict({k: d[k] for k in ("agency", "prev", "year", "video", "start", "note", "sources")}, spots=at)


LEAD = 35                  # 그 답변이 나오기 몇 초 전부터 틀지


@functools.lru_cache(maxsize=1)
def lines():
    """2026년 10월 8일 회의록의 모든 말을 영상 시각에 맞춘 것. [초, 누가(member/agency/chair), 이름, 말]"""
    return json.loads((config.DATA / "real" / "kma_2026_1008_times.json").read_text(encoding="utf-8"))


@functools.lru_cache(maxsize=1)
def twice():
    """첫 화면의 장부: 작년 답변과 올해 답변을 나란히, 올해 말이 나온 영상 시각과 함께. 글은 data/real/kma.json 에 있습니다."""
    d, out = json.loads((config.DATA / "real" / "kma.json").read_text(encoding="utf-8")), []
    for it in d["items"]:
        n = it.get("now") or {}
        q = parse.flat(n.get("short", ""))
        ls = lines()
        k = next((i for i, r in enumerate(ls) if q and r[1] == "agency" and q[:14] in parse.flat(r[3])), None)
        at = ls[k][0] if k is not None else None
        end = round(min(ls[k + 1][0], at + max(1.2, len(ls[k][3]) * 0.165 + 0.3)), 1) if k is not None else None
        out.append(dict(topic=it["topic"], status=it["status"], link=it.get("link", ""), changed=parse.changed(it["speaker"], n.get("speaker")), ask=it["ask"], at=at, end=end, was=dict(label=it["label"], text=it.get("short") or it["quote"], at=it.get("was_at"), who=it["speaker"], q=it.get("q", "")),
                        now=dict(label=n["label"], text=n["short"], who=n["speaker"], q=n.get("q", "")) if at is not None else None))
    order = ["기한 미뤄짐", "같은 답변 반복", "진전 있음"]           # 질문까지 이어지는 것을 맨 앞에
    return dict(prev=d["prev"], year=d["year"], agency=d["agency"], video=d["video"], prev_video=d["prev_video"], days=d["days"], sources=d["sources"], items=sorted(out, key=lambda i: order.index(i["status"]) if i["status"] in order else 9))


def before(sec):
    """영상을 옮긴 자리 바로 앞에서 의원이 하던 말. 위원장이 끊었거나 자리가 멀면 거기서 멈춥니다."""
    out = []
    for t, who, _, x in reversed([r for r in lines() if sec - 240 <= r[0] < sec]):
        if who == "chair" and len(x) > 12:
            break
        if who == "member":
            out.insert(0, x)
    return " ".join(out)[-350:]


def near(q, most=60):
    """물은 말과 가까운 자리: 2026년 기상청 회의록에서 물은 낱말이 많이 든 말과 그 앞뒤를 시각 차례로 고릅니다."""
    ls, score = lines(), {}
    for w in {w[:n] for w in re.findall(r"[가-힣A-Za-z0-9]{2,}", q) for n in (2, 3)}:
        hit = [i for i, r in enumerate(ls) if w in r[3]]
        for i in hit:                                  # 드물게 나온 낱말일수록 크게 봅니다
            score[i] = score.get(i, 0) + 1 / len(hit)
    keep = set()
    for i in sorted(score, key=lambda i: (-score[i], i)):
        if len(keep) >= most:
            break
        keep |= {j for j in (i - 1, i, i + 1, i + 2) if 0 <= j < len(ls)}
    return [ls[i] for i in sorted(keep)]


FULL = "#전체"              # 회의록 전체는 정리본과 섞이지 않게 따로 둡니다


def full_minutes(say=lambda s: None):
    """2026년 10월 8일 회의록 전체를 Vector DB에 올립니다. 처음 한 번만 합니다."""
    d = json.loads((config.DATA / "real" / "kma.json").read_text(encoding="utf-8"))
    agency = d["agency"] + FULL
    for old in db.rows("SELECT id FROM docs WHERE agency=? AND title<>'2026년 10월 8일 회의록 전체 v2'", agency):
        remove(old["id"])                               # 빠진 발언을 채운 새 회의록으로 바꿉니다
    if not db.one("SELECT 1 AS x FROM pairs WHERE agency=?", agency):
        text = (config.DATA / "real" / "kma_2026_1008.txt").read_text(encoding="utf-8")
        with db.conn() as c:
            doc = c.execute("INSERT INTO docs(agency,year,title,text,kind) VALUES(?,?,?,?,'full')", (agency, d["year"], "2026년 10월 8일 회의록 전체 v2", text)).lastrowid
            for i, p in enumerate(parse.split_pairs(text), 1):
                r = classify._rule(p)                       # 판정은 여기서 쓰지 않습니다. 인용할 문장만 미리 골라 둡니다
                row = dict(p, doc_id=doc, seq=i, agency=agency, year=d["year"], topic=r["topic"], label=r["label"], label_ai="", reason="", quote=r["quote"], due="", q_basis="", q_alt="", needs_human=0, check_note="")
                c.execute(f"INSERT INTO pairs({','.join(COLS)}) VALUES({','.join('?' * len(COLS))})", [row[k] for k in COLS])
    left = db.one("SELECT count(*) AS n FROM pairs WHERE agency=? AND id NOT IN (SELECT pair_id FROM chunks WHERE model=?)", agency, vectors.model())["n"]
    if left:
        say(f"2026년 10월 8일 회의록 전체(질의와 답변 {left}쌍)를 Vector DB에 올립니다. 처음 한 번만 합니다.")
        while vectors.refresh(agency, 24):
            pass
        vectors.fill(agency)
    return agency


def research(past_id):
    """문제 하나를 추적 에이전트에게 맡기고, 과정을 한 단계씩 화면에 보냅니다. 저장된 판정은 바꾸지 않습니다."""
    past = db.one("SELECT * FROM pairs WHERE id=?", past_id)
    if not past or not db.one("SELECT 1 AS x FROM docs WHERE id=? AND kind='curated'", past["doc_id"]) or past["year"] != 2025:
        raise ValueError("기상청 2025년 답변만 다시 찾아볼 수 있어요.")
    job = dict(id=uuid.uuid4().hex, state="run", log=[], error="", result=None)
    JOBS[job["id"]] = job

    def go():
        try:
            with _lock:
                agency = full_minutes(lambda s: job["log"].append(dict(who="준비", text=s)))
            t = agent.Tracker(dict(past, agency=agency), 2026, job["log"].append)
            r = t.run()
            now = db.one("SELECT question, answer FROM pairs WHERE id=?", r["now_id"]) if r["now_id"] else None
            job.update(result=dict(status=r["status"], quote=r["quote"], reason=r["reason"], now=now, ai=bool(config.PROVIDER)), state="done")
        except Exception as e:
            job.update(state="error", error=str(e) if isinstance(e, (llm.LLMError, ValueError)) else f"찾다가 멈췄어요. ({type(e).__name__}) 다시 눌러 주세요.")
    threading.Thread(target=go, daemon=True).start()
    return job["id"]


def rewrite(past_id, year, text):
    """봉사자가 고친 질문. 선배의 초안 대신 이 말이 다음 해로 갑니다."""
    text = " ".join(str(text or "").split())[:400]
    old = db.one("SELECT id, ask FROM tracks WHERE past_id=? AND year=?", past_id, year)
    if not old or len(text) < 5:
        raise ValueError("고친 질문을 저장하지 못했어요.")
    db.run("UPDATE tracks SET ask=? WHERE id=?", text, old["id"])
    db.run("INSERT INTO history(target,target_id,before,after,note) VALUES('ask',?,?,?,'')", old["id"], old["ask"] or "", text)


def forget_practice():
    """발표나 새 시작 전에: 남긴 말과 배운 것, 체크한 것을 지우고, 고친 질문은 처음 초안으로 돌립니다. 회의록과 판정은 그대로 둡니다."""
    for h in db.rows("SELECT target_id, before FROM history WHERE target='ask' ORDER BY id DESC"):
        db.run("UPDATE tracks SET ask=? WHERE id=?", h["before"], h["target_id"])
    db.run("DELETE FROM history WHERE target='ask'")
    db.run("DELETE FROM notes")
    db.run("DELETE FROM checks")
    db.run("DELETE FROM reports")
    db.run("DELETE FROM scenes")
    db.run("DELETE FROM floor")
    db.run("DELETE FROM eyes")
    db.run("DELETE FROM hits")
    db.run("DELETE FROM watches")
    db.run("DELETE FROM hearings")                          # 직접 들은 국감의 받아 적은 글도 함께


def _save_real(d, titles):
    ids, items = {}, d["items"]
    rows = {d["prev"]: list(enumerate(items)), d["year"]: [(i, dict(it["now"], topic=it["topic"])) for i, it in enumerate(items) if it.get("now")]}
    saved = []
    with db.conn() as c:
        for year, ps in rows.items():
            text = "\n".join(f"질의: {p['question']}\n답변: {p['answer']}" for _, p in ps)
            doc = c.execute("INSERT INTO docs(agency,year,title,text,kind) VALUES(?,?,?,?,'curated')", (d["agency"], year, titles[year], text)).lastrowid
            for seq, (i, p) in enumerate(ps, 1):
                row = dict(doc_id=doc, seq=seq, agency=d["agency"], year=year, asker=p["asker"], speaker=p["speaker"], question=p["question"],
                           answer=p["answer"], topic=p["topic"], label=p["label"], label_ai=p["label"], reason="회의록 원문을 미리 정리한 판정입니다.",
                           quote=p["quote"], due=p.get("due", ""), q_basis="", q_alt="", needs_human=0, check_note="")
                row["id"] = ids[year, i] = c.execute(f"INSERT INTO pairs({','.join(COLS)}) VALUES({','.join('?' * len(COLS))})", [row[k] for k in COLS]).lastrowid
                saved.append(row)
        for i, it in enumerate(items):
            now = it.get("now") or {}
            c.execute("INSERT INTO tracks(agency,year,past_id,now_id,status,status_ai,sim,quote,reason,log,ask) VALUES(?,?,?,?,?,'',0,?,?,'[]',?)",
                      (d["agency"], d["year"], ids[d["prev"], i], ids.get((d["year"], i)), it["status"], now.get("quote", ""), it["reason"], it["ask"]))
        for (year, i), pid in ids.items():                  # 정리본을 바꿔도 봉사자가 남긴 말은 그대로 잇습니다
            if year == d["prev"]:
                c.execute("UPDATE notes SET past_id=? WHERE agency=? AND past_id IS NULL AND topic=?", (pid, d["agency"], items[i]["topic"]))
    try:
        vectors.add(saved)
    except Exception:
        for doc in {r["doc_id"] for r in saved}:
            remove(doc)
        raise


def remove(doc_id):
    d = db.one("SELECT agency, year FROM docs WHERE id=?", doc_id)
    if not d:
        return
    vectors.drop(doc_id)
    db.run("DELETE FROM docs WHERE id=?", doc_id)
    if not db.one("SELECT 1 AS x FROM pairs WHERE agency=? AND year=?", d["agency"], d["year"]):
        db.run("DELETE FROM tracks WHERE agency=? AND year=?", d["agency"], d["year"])


def result(agency, year):
    pairs = db.rows("SELECT * FROM pairs WHERE agency=? AND year=? ORDER BY doc_id, seq", agency, year)
    tracks = db.rows("SELECT * FROM tracks WHERE agency=? AND year=? ORDER BY id", agency, year)
    for t in tracks:
        t["log"] = json.loads(t["log"] or "[]")
        t["past"] = db.one("SELECT * FROM pairs WHERE id=?", t["past_id"])
        t["now"] = db.one("SELECT * FROM pairs WHERE id=?", t["now_id"]) if t["now_id"] else None
        t["changed"] = parse.changed(t["past"]["speaker"], (t["now"] or {}).get("speaker"))
        t["ask"] = t["ask"] or senior.question(t["past"], t["status"], t["changed"])
    order = {s: i for i, s in enumerate((agent.SILENT, agent.REPEAT, agent.DELAY, agent.UNKNOWN, agent.PROGRESS))}
    tracks.sort(key=lambda t: order.get(t["status"], 9))
    clip = not db.one("SELECT 1 AS x FROM docs WHERE agency=? AND year=? AND kind IN ('minutes','curated')", agency, year)
    return dict(agency=agency, year=year, clip=clip, ready=bool(db.one("SELECT 1 AS x FROM docs WHERE agency=? AND year=? AND kind='curated'", agency, year)), prev=tracks[0]["past"]["year"] if tracks else None, pairs=pairs, tracks=tracks,
                notes=[n for n in senior.notes(agency) if n["year"] == year], checks=learn.checks(agency, year))


def edit(kind, row_id, value, note):
    """사람이 최종 판정을 내립니다. AI의 처음 판정과 고친 이유를 함께 남깁니다."""
    table, field, allowed = {"pair": ("pairs", "label", classify.LABELS + [classify.UNKNOWN]),
                             "track": ("tracks", "status", agent.STATUSES)}[kind]
    old = db.one(f"SELECT {field} AS v FROM {table} WHERE id=?", row_id)
    if not old or value not in allowed:
        raise ValueError("고칠 수 없는 값이에요.")
    db.run(f"UPDATE {table} SET {field}=? WHERE id=?", value, row_id)
    if kind == "pair":
        db.run("UPDATE pairs SET needs_human=? WHERE id=?", int(value == classify.UNKNOWN), row_id)
    db.run("INSERT INTO history(target,target_id,before,after,note) VALUES(?,?,?,?,?)", kind, row_id, old["v"], value, note[:500])
