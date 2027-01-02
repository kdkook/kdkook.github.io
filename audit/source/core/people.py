"""[국회의원 명단] 지금 국회의원 모두의 이름, 정당, 선거구. AI를 쓰지 않습니다.

대정부질문이나 본회의처럼 위원회 명단이 없는 생중계에서도 누가 묻는지 바로 알려 주려고 넣었습니다. 명단은 data/people/members.txt 에서 고칩니다.
얼굴이나 목소리로 찾지 않습니다. 화면에 나온 이름표나 부른 이름을 이 명단과 견줍니다.
"""
import functools
import re
from . import config, turns

PARTY = {"민": "더불어민주당", "국": "국민의힘", "조": "조국혁신당", "개": "개혁신당", "진": "진보당", "기": "기본소득당", "사": "사회민주당", "무": "무소속"}
SINCE = 2026                 # 이 해부터의 영상에서만 이름을 견줍니다. 그 앞의 국감에는 지금은 없는 의원이 나옵니다


@functools.lru_cache(maxsize=1)
def every():
    f, out, area = config.DATA / "people" / "members.txt", [], ""
    for line in f.read_text(encoding="utf-8").splitlines() if f.exists() else []:
        if line.startswith("## "):
            area = line[3:].strip()
        elif line.strip() and not line.startswith("#"):
            for x in line.split(";"):
                name, party, seat, times = x.split("|")
                out.append(dict(name=name, party=PARTY.get(party, party), seat=f"{area} {seat}" if seat and area != "세종" else seat or area, times=times))
    return out


@functools.lru_cache(maxsize=1)
def names():
    return tuple(sorted({p["name"] for p in every()}))


def _jamo(name):
    return [x for c in name for x in ((ord(c) - 44032) // 588, (ord(c) - 44032) % 588 // 28, (ord(c) - 44032) % 28)]


def fix(name, team=()):
    """'정일령'처럼 낱자 하나가 잘못 적힌 이름을 명단의 이름으로 고칩니다. 비슷한 사람이 하나뿐일 때만 고칩니다."""
    if not re.fullmatch(r"[가-힣]{2,4}", name or "") or name in names():
        return name
    near = lambda l: [n for n in l if len(n) == len(name) and sum(a != b for a, b in zip(_jamo(n), _jamo(name))) == 1]
    found = near(team) or near(names())
    return found[0] if len(found) == 1 else name


@functools.lru_cache(maxsize=1)
def cards():
    """의원마다 한 장. 2026년 국정감사에서 몇 번, 어느 기관에 물었는지도 적습니다. 이름이 같은 의원이 둘이면 둘 다 적습니다."""
    out = []
    for p in every():
        rows = turns.people().get(p["name"], [])
        orgs = {}
        for r in rows:
            for o in re.split(r"[·,]\s*", re.sub(r"\s+등(?:\s.*)?$|\s*종합감사.*$", "", r["org"])):
                if o.strip():
                    orgs[o.strip()] = orgs.get(o.strip(), 0) + 1
        out.append(dict(p, n=len(rows), coms=sorted({r["com"] for r in rows}), orgs=sorted(orgs, key=lambda o: -orgs[o])[:4]))
    return out
