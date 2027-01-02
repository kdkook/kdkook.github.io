"""[기억 파일] 선배가 배운 것을 파일 하나로 건네고, 받은 사람이 이어받습니다.

기록은 그 사람의 컴퓨터에만 남습니다. 그래서 다음 위원에게 넘기려면 파일로 건네야 합니다.
담는 것: 남긴 말, 배운 표현, 체크, 현장 기록, 고친 기준, 받아 적은 국감, 넣은 회의록.
담지 않는 것: 모니터 보고서에 쓴 의원 점수, 추천, 소감. 그 사람의 생각이기 때문입니다.
받을 때는 덮어쓰지 않고 합칩니다.
"""
import datetime
import re
from . import db, grow, knowledge
from .parse import flat

APP, OLD = "국감 방청석", "검토하겠습니다 추적기"          # OLD: 이름을 바꾸기 전에 만든 기억 파일도 받습니다
OF = dict(notes="agency year name topic text words look used source at", checks="agency year sec text label_ai label ok memo at", scenes="agency year sec kind who memo at",
          floor="agency year committee kind name at end_ sec memo marks", hits="agency year sec word term who name text at", hearings="agency year video title committee part answers at", lines="sec who name text", docs="agency year title text kind created",
          pairs="seq agency year asker speaker question answer topic label label_ai reason quote due q_basis q_alt needs_human check_note")


def _cols(t):
    return ", ".join(OF[t].split())


def dump(by=""):
    out = dict(app=APP, v=1, at=datetime.date.today().isoformat(), by=str(by or "")[:20])
    for t in ("notes", "checks", "scenes", "floor", "hits"):
        out[t] = db.rows(f"SELECT {_cols(t)} FROM {t} ORDER BY id")
    out["hearings"] = [dict({k: h[k] for k in OF["hearings"].split()}, lines=[list(r.values()) for r in db.rows(f"SELECT {_cols('lines')} FROM lines WHERE hearing_id=? ORDER BY sec, id", h["id"])]) for h in db.rows("SELECT * FROM hearings ORDER BY id")]
    out["docs"] = [dict({k: d[k] for k in OF["docs"].split()}, pairs=db.rows(f"SELECT {_cols('pairs')} FROM pairs WHERE doc_id=? ORDER BY seq", d["id"])) for d in db.rows("SELECT * FROM docs WHERE kind IN ('minutes','live') AND agency<>'가상기상원' ORDER BY id")]
    out["knowledge"] = {n: knowledge.get(n) for n in knowledge.NAMES if knowledge.get(n) != knowledge.default(n)}
    return out


def _put(t, row, same, **more):
    """같은 것이 이미 있으면 넣지 않습니다."""
    row = {k: row.get(k) for k in OF[t].split()} | more
    if db.one(f"SELECT 1 AS x FROM {t} WHERE " + " AND ".join(f"{k} IS ?" for k in same.split()), *(row[k] for k in same.split())):
        return None
    return db.run(f"INSERT INTO {t}({', '.join(row)}) VALUES({', '.join('?' * len(row))})", *row.values())


def _words(body):
    """기준과 사전에서 '## 제목' 아래 '- 이름: 낱말, 낱말' 줄을 읽습니다."""
    cur = ""
    for line in str(body).split("\n"):
        h, m = re.match(r"##\s*(.+)", line), re.match(r"\s*[-*]\s*([^:]+?)\s*:\s*(.+)", line)
        if h:
            cur = h.group(1).strip()
        elif m and cur and m.group(1) != "예":
            yield cur, m.group(1).strip(), m.group(2).strip()


def merge(name, body):
    """받은 기준에만 있는 낱말을 더합니다. 내가 고친 것은 지우지 않습니다."""
    mine, out, n = {(s, flat(k)): v for s, k, v in _words(knowledge.get(name))}, knowledge.get(name), 0
    if name == "agent":
        return (body, 1) if knowledge.get(name) == knowledge.default(name) and 10 <= len(body) <= 20000 else (out, 0)
    for s, k, v in _words(body):
        if s == "어려운 말":
            if (s, flat(k)) not in mine:
                out, n = grow._into(out, s, k, v), n + 1
            continue
        have = {flat(w) for w in mine.get((s, flat(k)), "").split(",")}
        for w in v.split(","):
            if w.strip() and flat(w) not in have:
                out, n = grow._into(out, s, k, w.strip()), n + 1
    return out, n


def load(d):
    if not isinstance(d, dict) or d.get("app") not in (APP, OLD) or d.get("v") != 1:
        raise ValueError("이 앱의 기억 파일이 아니에요. ‘기억 파일로 건네기’로 만든 파일을 넣어 주세요.")
    from . import vectors
    by, got = str(d.get("by") or "")[:20], dict(notes=0, checks=0, hearings=0, docs=0, words=0)
    rows = lambda k: [r for r in d.get(k) or [] if isinstance(r, dict)][:5000]
    for doc in rows("docs"):
        i = _put("docs", doc, "agency year text")
        if i:
            got["docs"] += 1
            for p in (doc.get("pairs") or [])[:2000]:
                _put("pairs", p, "doc_id seq", doc_id=i)
            vectors.refresh(doc.get("agency"))
    for n in rows("notes"):
        past = db.one("SELECT id FROM pairs WHERE agency=? AND topic=? AND year<? ORDER BY year DESC LIMIT 1", n.get("agency"), n.get("topic"), n.get("year") or 0)
        got["notes"] += bool(_put("notes", n, "agency year name text", past_id=past and past["id"]))
    for c in rows("checks"):
        got["checks"] += bool(_put("checks", c, "agency year sec text"))
    for s in rows("scenes"):
        _put("scenes", s, "agency year sec kind")
    for s in rows("floor"):
        _put("floor", s, "agency year kind name at")
    for h in rows("hits"):
        _put("hits", h, "agency year sec word")
    for h in rows("hearings"):
        i = _put("hearings", h, "agency year video part")
        if i:
            got["hearings"] += 1
            with db.conn() as c:
                c.executemany("INSERT INTO lines(hearing_id, sec, who, name, text) VALUES(?,?,?,?,?)", [(i, *r[:4]) for r in (h.get("lines") or [])[:40000] if isinstance(r, list) and len(r) >= 4])
    for name, body in (d.get("knowledge") or {}).items():
        if name in knowledge.NAMES:
            new, n = merge(name, str(body)[:20000])
            if n:
                knowledge.save(name, new, by, "기억 파일에서 이어받음")
                got["words"] += n
    return dict(got, by=by, at=str(d.get("at") or "")[:10])
