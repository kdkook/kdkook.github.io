"""[국감 영상 찾기] '2026년 기재위 국감'처럼 적으면 국회방송 유튜브의 국감 영상 목록에서 찾습니다. AI를 쓰지 않습니다.

목록(data/videos/hearings.txt)은 국회방송 유튜브에서 옮겨 적은 것입니다(2023~2026년은 재생목록, 2020~2022년은 채널에서 찾은 것).
유튜브 검색 결과를 프로그램으로 긁어 오지 않습니다(robots.txt). 목록에 없으면 유튜브 검색 링크를, 2019년 이전이면 국회 영상회의록 링크를 줍니다.
"""
import datetime
import functools
import re
from . import config
from .hearing import ALIAS, COMMITTEES, SHORT, committee_in
from .parse import flat

SAME = {"기재": "재경", "재경": "기재", "환노": "기후노동", "기후노동": "환노", "여가": "성평등가족", "성평등가족": "여가"}      # 이름이 바뀐 위원회
NEW = {"재경": "재정경제기획위원회(재경위)", "기후노동": "기후에너지환경노동위원회(기후노동위)", "성평등가족": "성평등가족위원회", "기재": "기획재정위원회(기재위)", "환노": "환경노동위원회(환노위)", "여가": "여성가족위원회(여가위)"}
NOT = re.compile(r"의원|답변|약속|어떻게|뭐라|뭐래|왜|언제까지|궁금|검토")
TERMS = ((2024, 22), (2020, 21), (2016, 20), (2012, 19), (2008, 18), (2004, 17), (2000, 16))           # 국정감사가 열린 해로 몇 대 국회인지
ASK = re.compile(r"국감|국정\s*감사|영상|생중계|라이브|보여|틀어|찾아")


@functools.lru_cache(maxsize=1)
def every():
    out = []
    for line in (config.DATA / "videos" / "hearings.txt").read_text(encoding="utf-8").splitlines():
        p = line.split("|")
        if len(p) == 6 and re.fullmatch(r"[\w-]{11}", p[1]):
            y, v, com, part, org, md = p
            d = f"{int(md[:2])}월 {int(md[2:])}일"
            out.append(dict(video=v, year=int(y), com=com, part=part, org=org, md=md, date=d,
                            title=(f"{part}부 - " if part else "") + f"{y}년 국정감사 {com}위 - {org} ({y[2:]}.{int(md[:2])}.{int(md[2:])}.)"))
    return sorted(out, key=lambda r: (-r["year"], -int(r["md"]), r["com"], r["org"], r["part"]))


def called(year, committee="", title=""):
    """그해 그 위원회가 국정감사에 부른 기관들. 새로 생긴 기관 이름을 AI가 비슷한 다른 이름으로 적지 않게 알려 줍니다."""
    com = _com(committee or "") or _com(title or "")
    names = [re.sub(r"\(.*?\)|\s+(등|및|종합감사|소관).*$", "", n).strip() for r in every() if com and r["year"] == year and r["com"] in (com, SAME.get(com)) for n in re.split(r"[·,]", r["org"])]
    return list(dict.fromkeys(n for n in names if len(n) >= 3))[:40]


def _com(text):
    """'기재위', '기획재정위원회', '법사위원회'를 목록의 줄임말로"""
    f, known = flat(text), {r["com"] for r in every()}
    for c in sorted(known, key=len, reverse=True):
        if c + "위" in f:
            return c
    if re.search(r"산자위|중기위", f):
        return "산자중기"
    full = committee_in(text)
    return next((k[:-1] for k, v in SHORT.items() if v == full and k[:-1] in known), "성평등가족" if full == "성평등가족위원회" else "")


def _year(text):
    this = datetime.date.today().year
    m = re.search(r"(20\d\d)|(?<!\d)([12]\d)\s*년", text)
    if m:
        return int(m.group(1) or "20" + m.group(2))
    return next((this - n for w, n in (("재작년", 2), ("작년", 1), ("지난해", 1), ("올해", 0)) if w in text), None)


def _org(text):
    """목록에 있는 기관 이름이 적혀 있으면 그 이름. 줄임말도 알아봅니다."""
    f = flat(text)
    for k, v in ALIAS.items():
        if k in f:
            return v
    names = {n for r in every() for n in re.split(r"[·,]|\s등|\s및|\s종합|\s소관|\(", r["org"]) if len(n.strip()) >= 3}
    return next((n.strip() for n in sorted(names, key=len, reverse=True) if flat(n) in f), "")


def find(text):
    """영상을 찾는 말이면 목록을, 아니면 None 을 돌려줍니다."""
    if len(text) > 60 or NOT.search(text):
        return None
    com, year, org = _com(text), _year(text), _org(text)
    if org and org in COMMITTEES:
        org = ""
    day = re.search(r"(\d{1,2})\s*월\s*(\d{1,2})\s*일", text)
    plain = len(flat(text)) <= len(flat(org)) + 6                   # '국세청'처럼 기관 이름만 적었을 때
    if not (com or org and (plain or year or ASK.search(text)) or year and ASK.search(text)):
        return None
    rows, note = every(), ""
    if com:
        both = {com, SAME.get(com)}
        rows = [r for r in rows if r["com"] in both]
        got = {r["com"] for r in rows if not year or r["year"] == year}
        if year and got and com not in got:
            note = f"{year}년에는 이름이 {NEW[next(iter(got))]}입니다."
    if year:
        rows = [r for r in rows if r["year"] == year]
    if org:
        rows = sorted((r for r in rows if org in r["org"]), key=lambda r: (-r["year"], not r["org"].startswith(org)))          # 그 기관이 맨 앞에 적힌 영상부터
    if day:
        md = f"{int(day.group(1)):02d}{int(day.group(2)):02d}"
        rows = [r for r in rows if r["md"] == md]
    m = re.search(r"([1-3])\s*부(?![가-힣])", text)
    if m:
        rows = [r for r in rows if r["part"].startswith(m.group(1))]
    what = " ".join(filter(None, (f"{year}년" if year else "", f"{com}위" if com else "", org, day.group(0) if day else "")))
    coms = list(dict.fromkeys(r["com"] for r in every() if r["year"] == (year or every()[0]["year"])))
    term = next((n for y, n in TERMS if year and year >= y), 0)
    return dict(old=f"https://w3.assembly.go.kr/main/sub.do?menu=7&ct1={term}" if term and year < 2023 else "", years=sorted({r["year"] for r in every()}, reverse=True), year=year, com=com and next((r["com"] for r in rows), com), coms=sorted(coms), what=what, note=note, items=[{k: r[k] for k in ("video", "year", "com", "part", "org", "date", "title")} for r in rows[:200]], total=len(rows),
                search="https://www.youtube.com/results?search_query=" + "+".join(f"{what} 국정감사 생중계".split()))
