"""[국감장에서 쓰기] 회의장 뒤에 앉은 모니터 위원이 눌러서 적은 것. 소리는 듣지 않습니다. AI도 쓰지 않습니다.

ask: 의원의 질의(언제부터 언제까지), away: 자리 비움(나간 때와 돌아온 때), here: 자리에 있는 것을 봄, reply: 기관의 답변.
시각은 컴퓨터 시계입니다. 자리 비움은 위원이 본 것만 적고, 왜 비웠는지는 앱이 말하지 않습니다.
"""
import datetime
import json
from . import db, hearing, knowledge, turns, videos

KINDS = ("ask", "away", "here", "reply", "close")          # close: 적기를 마치고 닫은 때
KST = datetime.timezone(datetime.timedelta(hours=9))


def clock(at, day=False):
    d = datetime.datetime.fromtimestamp(at, KST)
    return (f"{d.month}/{d.day} " if day else "") + f"{'오전' if d.hour < 12 else '오후'} {(d.hour + 11) % 12 + 1}:{d.minute:02d}"


def teams():
    """위원회마다 2026년 국정감사에서 질의한 의원들"""
    return [dict(com=c, names=list(turns.roster(c + "위"))) for c in sorted({v["com"] for v in videos.every() if v["year"] == 2026}) if turns.roster(c + "위")]


def name_of(agency):
    return knowledge.canonical(hearing.ALIAS.get(str(agency).strip(), str(agency)).strip()[:40])


def _marks(s):
    try:
        v = json.loads(s or "[]")
    except ValueError:
        v = []
    return [str(x) for x in v] if isinstance(v, list) else []


def _row(r):
    return dict(id=r["id"], kind=r["kind"], name=r["name"], at=r["at"], end=r["end_"], sec=r["sec"], memo=r["memo"], marks=_marks(r["marks"]), committee=r["committee"])


def rows(agency, year):
    return [_row(r) for r in db.rows("SELECT * FROM floor WHERE agency=? AND year=? ORDER BY at, id", agency, year)]


def save(b):
    """새로 적거나, 적은 것을 고칩니다(돌아온 시각, 메모, 표시)."""
    num = lambda v: float(v) if isinstance(v, (int, float)) and 0 <= v < 1e11 else None
    marks, memo = json.dumps([str(x)[:20] for x in (b.get("marks") or [])[:10]], ensure_ascii=False), str(b.get("memo") or "")[:300]
    if b.get("id"):
        db.run("UPDATE floor SET end_=?, memo=?, marks=? WHERE id=?", num(b.get("end")), memo, marks, int(b["id"]))
        return int(b["id"])
    agency, name, at = name_of(b.get("agency") or ""), str(b.get("name") or "").strip()[:20], num(b.get("at"))
    if not agency or b.get("kind") not in KINDS or at is None or not name and b["kind"] not in ("reply", "close"):
        raise ValueError("기관과 의원을 먼저 골라 주세요.")
    return db.run("INSERT INTO floor(agency,year,committee,kind,name,at,end_,sec,memo,marks) VALUES(?,?,?,?,?,?,?,?,?,?)", agency, int(b.get("year") or 0), str(b.get("committee") or "")[:30], b["kind"], name, at, num(b.get("end")), num(b.get("sec")), memo, marks)


def _days(rs):
    """같은 기관을 두 번 감사하는 해가 있습니다(본감사와 종합감사). 그때는 시각 앞에 날짜를 붙입니다."""
    return len({datetime.datetime.fromtimestamp(r["at"], KST).date() for r in rs}) > 1


def _end(r, rs):
    """돌아온 때를 안 누른 것은 그날 적기를 마친 때까지로 봅니다."""
    day = lambda t: datetime.datetime.fromtimestamp(t, KST).date()
    return r["end"] or max(max(x["at"], x["end"] or 0) for x in rs if day(x["at"]) == day(r["at"]))


def spent(rs):
    """적은 날마다 처음 누른 때부터 마지막까지를 더합니다."""
    days = {}
    for r in rs:
        days.setdefault(datetime.datetime.fromtimestamp(r["at"], KST).date(), []).append(r)
    return sum(max(max(r["at"], r["end"] or 0) for r in d) - min(r["at"] for r in d) for d in days.values())


def seats(rs, committee="", spoke=()):
    """의원마다 언제 자리에 있었고 언제 비웠는지. 한 번도 확인하지 않은 의원은 따로 적습니다. 결석이라고 하지 않습니다."""
    if not any(r["kind"] in ("away", "here") for r in rs):
        return None
    two, out = _days(rs), {}
    for r in rs:
        if r["kind"] not in ("reply", "close"):
            o = out.setdefault(r["name"], dict(name=r["name"], seen="", away=[], total=0))
            if r["kind"] == "away":
                o["away"].append(dict(id=r["id"], at=r["at"], sec=r["sec"], out=clock(r["at"], two), back=clock(r["end"]) if r["end"] else "", long=_end(r, rs) - r["at"]))
                o["total"] += o["away"][-1]["long"] if r["end"] else 0          # 돌아온 것을 못 봤으면 얼마나 비웠는지 모릅니다
            o["seen"] = o["seen"] or clock(r["at"], two)
    names = [n.replace(" 위원", "") for n in spoke]
    for n in names:
        out.setdefault(n, dict(name=n, seen="질의함", away=[], total=0))
    return dict(rows=sorted(out.values(), key=lambda o: (-o["total"], -len(o["away"]), o["name"])), unseen=[n for n in turns.roster(committee if "위" in committee else committee + "위") if n not in out])


def report(agency, year, rs):
    """눌러서 적은 것만으로 보고서의 칸을 채웁니다."""
    t0, asks, count, ms = rs[0]["at"], [r for r in rs if r["kind"] == "ask"], {}, {}
    two, blocks = _days(rs), []
    for r in asks:
        who, count[r["name"]] = r["name"] + " 위원", count.get(r["name"], 0) + 1
        b = dict(who=who, at=r["at"] - t0, end=_end(r, rs) - t0, ask=0, turn=count[r["name"]], clock=clock(r["at"], two))
        b["end"] = max(b["end"], b["at"] + 1)
        blocks.append(b)
        m = ms.setdefault(who, dict(who=who, words=[], says=[], turns=[], total=0, ask=None))
        m["turns"].append(b); m["total"] += b["end"] - b["at"]
        text = " ".join(filter(None, (r["memo"], f"[{', '.join(r['marks'])}]" if r["marks"] else "")))
        if text:
            m["says"].append(dict(at=b["at"], text=text))
    days = list(dict.fromkeys(f"{d.year}년 {d.month}월 {d.day}일" for d in (datetime.datetime.fromtimestamp(r["at"], KST) for r in rs)))
    on = lambda at: next((b["who"] for b in reversed(blocks) if b["at"] <= at - t0), "")
    return dict(floor=True, t0=t0, committee=next((r["committee"] for r in rs if r["committee"]), ""), date=", ".join(days), place="", short=f"{agency}{year}", hours=[], present=None, blocks=blocks, recess=None,
                members=list(ms.values()), issues=[], demands=[], source="", span=None, digests=[],
                answers=[dict(at=r["at"] - t0, label=(r["marks"] or [""])[0], quote=r["memo"] or "국감장에서 들은 답변", who=on(r["at"])) for r in rs if r["kind"] == "reply"])
