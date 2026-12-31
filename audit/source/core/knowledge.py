"""지식(Knowledge Base). 코드에 박아두지 않고 화면에서 고칩니다. 고치면 다음 분석부터 바로 쓰입니다."""
import re
from . import config, db
from .parse import flat

NAMES = {"criteria": "판정 기준", "ontology": "용어 사전", "agent": "에이전트 규칙", "eyes": "질의를 보는 눈"}


def default(name):
    return (config.DATA / "knowledge" / f"{name}.md").read_text(encoding="utf-8")


def get(name):
    r = db.one("SELECT body FROM knowledge WHERE name=? ORDER BY id DESC LIMIT 1", name)
    return r["body"] if r else default(name)


def save(name, body, who="", note=""):
    if body.strip() != get(name).strip():
        db.run("INSERT INTO knowledge(name, body, who, note) VALUES(?,?,?,?)", name, body, str(who or "").strip()[:20], str(note or "")[:120])


def _changed(old, new):
    """바뀐 줄. '이름: 낱말, 낱말' 줄은 더하고 뺀 낱말만 보여 줍니다."""
    old, new = [l.strip() for l in old.split("\n") if l.strip()], [l.strip() for l in new.split("\n") if l.strip()]
    plus, minus = [l for l in new if l not in old], [l for l in old if l not in new]
    for p in list(plus):
        m = re.match(r"[-*]\s*([^:]+?)\s*:\s*(.+)", p)
        if not m or m.group(1) == "예":
            continue
        ws, best = [w.strip() for w in m.group(2).split(",")], None
        for q in minus:                                     # 낱말이 가장 많이 겹치는 옛 줄과 견줍니다
            k = re.match(r"[-*]\s*([^:]+?)\s*:\s*(.+)", q)
            if k and k.group(1) == m.group(1):
                os = [w.strip() for w in k.group(2).split(",")]
                if best is None or len(set(os) & set(ws)) > len(set(best[1]) & set(ws)):
                    best = q, os
        if best and set(best[1]) & set(ws):
            add, cut = [w for w in ws if w not in best[1]], [w for w in best[1] if w not in ws]
            i = plus.index(p); plus[i:i + 1] = [f"{m.group(1)}: " + ", ".join(add)] if add else []
            i = minus.index(best[0]); minus[i:i + 1] = [f"{m.group(1)}: " + ", ".join(cut)] if cut else []
    return plus[:8], minus[:8]


def history():
    """누가 언제 무엇을 고쳤는지. 바로 앞 내용과 견줍니다."""
    out, last = [], {n: default(n) for n in NAMES}
    for r in db.rows("SELECT id, name, body, at, who, note FROM knowledge ORDER BY id"):
        plus, minus = _changed(last[r["name"]], r["body"])
        last[r["name"]] = r["body"]
        out.append(dict(id=r["id"], name=r["name"], title=NAMES[r["name"]], at=r["at"][:16], who=r["who"], note=r["note"], plus=plus, minus=minus))
    return out[::-1]


def restore(version, who=""):
    """그때 내용으로 되돌립니다. 되돌린 것도 기록에 남습니다."""
    r = db.one("SELECT * FROM knowledge WHERE id=?", version)
    if not r:
        raise ValueError("그 기록을 찾지 못했어요.")
    save(r["name"], r["body"], who, f"{r['at'][5:16]} 내용으로 되돌림")


def signals():
    """판정 기준에서 '## 이름'과 '신호:' 줄을 읽습니다. 예시 모드도 이 줄을 그대로 씁니다."""
    out, cur = {}, None
    for line in get("criteria").splitlines():
        h = re.match(r"##\s*(.+)", line)
        if h:
            cur = h.group(1).strip()
        m = re.match(r"\s*[-*]?\s*신호\s*:\s*(.+)", line)
        if m and cur:
            out[cur] = [w.strip().strip('"“”') for w in m.group(1).split(",") if w.strip()]
    return out


def section(title):
    """'## 제목' 아래의 줄만 돌려줍니다."""
    on = False
    for line in get("ontology").splitlines():
        h = re.match(r"##\s*(.+)", line)
        if h:
            on = h.group(1).strip() == title
        elif on:
            yield line


def linked(text, latest=False):
    """용어 사전의 '- 문제: 낱말, 낱말' 줄을 읽어, 글에 나온 문제 이름을 돌려줍니다. latest 면 가장 나중에 나온 것 하나만."""
    text, found = flat(text), {}
    for line in section("문제별 낱말"):
        m = re.match(r"\s*[-*]\s*([^:=]+?)\s*:\s*(.+)", line)
        if m:
            at = max((text.rfind(flat(w)) for w in [m.group(1), *m.group(2).split(",")] if flat(w)), default=-1)
            if at >= 0:
                found[m.group(1)] = at
    return {max(found, key=found.get)} if latest and found else set(found)


def canonical_role(role):
    """'환경부장관'을 '기후에너지환경부장관'처럼 지금 이름으로 바꿉니다."""
    m = re.match(r"(.+?)((?:제[12])?(?:장관|차관))$", role or "")
    return canonical(m.group(1)) + m.group(2) if m else role


def canonical(name):
    """용어 사전의 '- 옛 이름 = 새 이름' 줄로 이름을 하나로 맞춥니다."""
    name = (name or "").strip()
    for line in get("ontology").splitlines():
        m = re.match(r"\s*[-*]\s*(.+?)\s*=\s*(.+)", line)
        if m and name in [x.strip() for x in m.group(1).split(",")]:
            return m.group(2).strip()
    return name
