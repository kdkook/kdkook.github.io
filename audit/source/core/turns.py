"""[의원 골라 듣기] 국회방송이 유튜브 영상 설명에 적어 둔 시각표에서 누가 언제 질의했는지 읽습니다. AI를 쓰지 않습니다.

시각표(data/videos/times.txt)는 유튜브가 공개한 방법(YouTube Data API)으로 2027년 1월 2일에 받은 것입니다. 국회방송이 적은 시각이라 몇 초 어긋날 수 있습니다.
목록에 없는 영상은 화면이 그때그때 받아서 넘겨줍니다. 시각표가 없는 영상은 지금까지처럼 처음부터 듣습니다.
"""
import functools
import re
from . import config, db, videos
from .parse import flat

WHO = re.compile(r"([가-힣]{2,4}?)\s*(간사\s*위원|부위원장|위원장|위원|의원|간사|감사반장)(?:\s+(.*)|(\(.*))?$")
NOT = {"국회", "일반", "기관", "출석", "전문", "수석", "선임", "감사", "증인", "간사", "위원", "반장", "정무", "산자중기", "법사", "과방", "행안"}
ASKED = re.compile(r"질의|신문|질문")
MAX = 900                    # 한 사람 차례가 15분을 넘으면 그 사이에 정회가 있는 것으로 봅니다
EXTRA = re.compile(r"20\d\d년(?:도)?|올해|이번|국정\s*감사|국감|영상|방송|질의|질문|발언|모두|전부|의원|위원장|위원|간사|찾아\s*줘?|보여\s*줘?|알려\s*줘?|틀어\s*줘?|주세요|님|에서|에게|[의이가은는을를한도만?!.,]")


@functools.lru_cache(maxsize=1)
def _all():
    out, f = {}, config.DATA / "videos" / "times.txt"
    for line in f.read_text(encoding="utf-8").splitlines() if f.exists() else []:
        v, _, rest = line.partition("|")
        if re.fullmatch(r"[\w-]{11}", v):
            out[v] = [[int(a), b] for a, _, b in (x.partition(" ") for x in rest.split(";")) if a.isdigit() and b]
    return out


def read(marks):
    """[[초, 적힌 말], …]을 차례로 바꿉니다. turns: 의원이 말한 차례, start: 회의가 실제로 시작하는 때"""
    rows = sorted([int(a), str(b)[:80]] for a, b in marks or [] if 0 < int(a) < 200000)
    turns, count = [], {}
    for i, (at, text) in enumerate(rows):
        m = WHO.match(text)
        if not m or m.group(1) in NOT:
            continue
        name, what = m.group(1), (m.group(3) or m.group(4) or "발언").strip()
        ask = bool(ASKED.search(what))
        if ask:
            count[name] = count.get(name, 0) + 1
        end = rows[i + 1][0] if i + 1 < len(rows) else 0
        turns.append(dict(at=at, end=min(end or at + MAX, at + MAX), name=name, what=what, ask=ask, turn=count.get(name, 0) if ask else 0, long=end - at if end and end - at <= MAX else 0))
    return dict(turns=turns, start=rows[0][0] if rows and rows[0][0] >= 60 else 0)


def of(video, marks=None):
    d = read(_all().get(video or "") or marks)
    d["listed"] = any(r["video"] == video for r in videos.every())
    return d


def heard(d, hid):
    """이미 들은 차례에 표시합니다. 하루에 다 못 듣는 국감을 나누어 듣는 사람을 위한 것입니다."""
    secs = [r["sec"] for r in db.rows("SELECT sec FROM lines WHERE hearing_id=? AND who='member'", hid)] if hid and d["turns"] else []
    for t in d["turns"]:
        t["heard"] = sum(t["at"] - 5 <= s < t["end"] for s in secs) >= 3
    return d


def left(hearings, done):
    """이 국감에서 질의했는데 아직 듣지 않은 의원과, 그 의원의 첫 질의가 있는 자리"""
    out, done = {}, {re.sub(r"\s|위원장|위원|의원", "", d) for d in done}      # 위원장도 질의를 합니다
    for h in hearings:
        for t in of(h["video"], h.get("marks"))["turns"]:
            if t["ask"] and t["name"] not in done and t["name"] not in out:
                out[t["name"]] = dict(name=t["name"], at=t["at"], video=h["video"], title=h["title"])
    return list(out.values())


@functools.lru_cache(maxsize=64)
def roster(committee):
    """그 위원회에서 2026년 국정감사에 질의한 의원들. 생중계에는 시각표가 없으므로, 누가 아직 안 했는지는 이 명단으로 봅니다."""
    com = videos._com(committee or "")
    seen = {}
    for name, rows in people().items():
        n = len({r["video"] for r in rows if r["com"] in (com, videos.SAME.get(com))}) if com else 0
        if n:
            seen[name] = n
    often = [n for n, c in seen.items() if c >= 3]                       # 하루만 대신 나온 의원은 뺍니다. 국감이 며칠뿐인 위원회는 모두 적습니다
    return tuple(sorted(often if len(often) >= 8 else seen))


def near(turns, at, sec=0):
    """그 시각에 차례인 의원들. 몇 초 어긋나는 것을 봐줍니다."""
    return [t for t in turns or [] if t["at"] - 4 < at + sec and at < t["end"] + (0 if sec else -1)]


def name_at(turns, at):
    """이름이 안 들렸을 때 그 시각에 질의하는 의원. 차례가 바뀌는 앞뒤 몇 초는 적지 않습니다."""
    t = next((t for t in turns or [] if t["at"] + 3 <= at < t["end"] - 3), None)
    return t["name"] + " 위원" if t and t["ask"] else ""


@functools.lru_cache(maxsize=1)
def people():
    """의원마다 올해 국정감사에서 질의한 자리 전부"""
    out = {}
    for v in videos.every():
        for t in read(_all().get(v["video"]))["turns"]:
            if t["ask"]:
                out.setdefault(t["name"], []).append({k: v[k] for k in ("video", "title", "com", "org", "date", "part", "year", "md")} | t)
    return out


def find(text):
    """'박지원', '박지원 의원 법무부 질의'처럼 의원 이름을 적으면 그 의원이 질의한 자리를 모두 찾습니다. 뜻을 묻는 말이면 None."""
    f = flat(text)
    if not 2 <= len(f) <= 30:
        return None
    name = next((n for n in sorted(people(), key=len, reverse=True) if f.startswith(n) or len(n) > 2 and n in f), "")
    if not name:
        return None
    com, org = videos._com(text), videos._org(text)
    rest = f.replace(name, "", 1)
    for w in sorted({com + "위원회", com + "위", org, *(k for k, v in videos.ALIAS.items() if v == org)} - {"위원회", "위", ""}, key=len, reverse=True):
        rest = rest.replace(flat(w), "")
    if flat(EXTRA.sub("", rest)):
        return None
    rows = [r for r in people()[name] if (not com or r["com"] in (com, videos.SAME.get(com))) and (not org or org in r["org"])]
    return dict(name=name, items=sorted(rows, key=lambda r: (-int(r["md"]), r["com"], r["org"].split("·")[0], r["part"], r["at"])), total=len(rows), what=" ".join(filter(None, (f"{com}위" if com else "", org)))) if rows else None
