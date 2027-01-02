"""[작년에 국회가 고치라고 한 것] 국정감사 뒤 국회가 기관에 보낸 '시정 및 처리 요구사항'. AI를 쓰지 않습니다.

생중계에서 의원이 묻는 문제가 작년에도 나온 것인지 바로 알려 주는 데 씁니다. 글은 data/demands/2025.txt 에 있고, 위원회와 기관별로 나눠 두었습니다.
"""
import functools
import re
from . import config, db, hearing, knowledge
from .parse import flat

YEAR = 2025
WIDE = ("대정부질문", "본회의")


@functools.lru_cache(maxsize=1)
def every():
    f, out, com, org = config.DATA / "demands" / f"{YEAR}.txt", [], "", ""
    for line in f.read_text(encoding="utf-8").splitlines() if f.exists() else []:
        if line.startswith("@ "):
            com = line[2:].strip()
        elif line.startswith("## "):
            org = line[3:].strip()
        elif line.strip() and not line.startswith("#"):
            out.append(dict(com=com, org=org, text=line.strip()))
    return out


@functools.lru_cache(maxsize=4096)
def named(a, org):
    """같은 기관인지. 한 줄에 두 이름이 적힌 기관과 (주), 본부가 붙은 이름도 알아봅니다. '경찰청'은 '해양경찰청'이 아닙니다."""
    parts = [re.sub(r"^현(?=재정|기획)|(?:본부|주식회사|주)$", "", flat(x)) for x in re.split(r"[()·ㆍ,]|\s및\s", org)]
    return len(a) > 2 and (a == flat(org) or any(p == a or len(a) > 4 and p.endswith(a) or re.sub(r"(공사|공단)$", "", p) == a for p in parts))


def of(agency, committee="", year=0, kind=""):
    """그 기관의 것을 앞에, 같은 위원회의 다른 기관 것을 뒤에. 그해보다 앞선 국감에는 쓰지 않습니다."""
    if year and year <= YEAR:
        return []
    if kind in WIDE:                                          # 여러 부처가 번갈아 답하는 자리라 모두 견줍니다
        return every()
    a = flat(knowledge.canonical(hearing.ALIAS.get((agency or "").strip(), agency or "")))
    same = [d for d in every() if named(a, d["org"])]
    com = same[0]["com"] if same else committee
    return same + [d for d in every() if com and d["com"] == com and d not in same]


def mine(agency, year=0):
    """그 기관에 고치라고 한 것만. 보고서와 국감장 화면이 씁니다."""
    a = flat(knowledge.canonical(hearing.ALIAS.get((agency or "").strip(), agency or "")))
    return [d for d in of(agency, year=year) if named(a, d["org"])]


def note(hid, at, who, d):
    """국감 중에 다시 나온 것을 적어 둡니다. 보고서가 그 자리를 보여 줍니다."""
    db.run("DELETE FROM repeats WHERE hearing_id=? AND text=? AND abs(at-?)<1", hid, d["text"], at)
    db.run("INSERT INTO repeats(hearing_id,at,who,org,text) VALUES(?,?,?,?,?)", hid, at, who, d["who"], d["text"])


def told(agency, year, hs=()):
    """[보고서] 작년에 고치라고 한 것과, 올해 들은 부분에서 다시 나온 자리. 나온 것을 앞에 둡니다."""
    seen = {}
    for h in hs:
        for r in db.rows("SELECT * FROM repeats WHERE hearing_id=? ORDER BY at", h["id"]):
            seen.setdefault(r["text"], dict(org=r["org"], text=r["text"], now=dict(at=r["at"] + h["part"] * hearing.STEP, who=r["who"])))
    return list(seen.values()) + [dict(d, now=None) for d in mine(agency, year) if d["text"] not in seen]
