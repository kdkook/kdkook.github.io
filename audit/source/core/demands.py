"""[작년에 국회가 고치라고 한 것] 위원회가 국정감사 뒤에 낸 결과보고서의 '시정 및 처리 요구사항'. AI를 쓰지 않습니다.

생중계에서 의원이 묻는 문제가 작년에도 나온 것인지 바로 알려 주는 데 씁니다. 글은 data/demands/2025.txt 에 있고, 위원회와 기관별로 나눠 두었습니다.
"""
import functools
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
            out += [dict(com=com, org=org, text=x.strip()) for x in line.split(";") if x.strip()]
    return out


def of(agency, committee="", year=0, kind=""):
    """그 기관의 것을 앞에, 같은 위원회의 다른 기관 것을 뒤에. 그해보다 앞선 국감에는 쓰지 않습니다."""
    if year and year <= YEAR:
        return []
    if kind in WIDE:                                          # 여러 부처가 번갈아 답하는 자리라 모두 견줍니다
        return every()
    a = flat(knowledge.canonical(hearing.ALIAS.get((agency or "").strip(), agency or "")))
    same = [d for d in every() if len(a) > 2 and a in flat(d["org"])]                      # '국무조정실'은 '국무조정실 및 국무총리비서실'에 걸립니다
    com = same[0]["com"] if same else committee
    return same + [d for d in every() if com and d["com"] == com and d not in same]


def mine(agency, year=0):
    """그 기관에 고치라고 한 것만. 보고서와 국감장 화면이 씁니다."""
    a = flat(knowledge.canonical(hearing.ALIAS.get((agency or "").strip(), agency or "")))
    return [d for d in of(agency, year=year) if len(a) > 2 and a in flat(d["org"])]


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
