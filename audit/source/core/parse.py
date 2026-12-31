"""[함수 단계] 회의록을 질의와 답변 한 쌍씩 나눕니다. 규칙이 정해진 일이라 AI를 쓰지 않습니다."""
import io
import re

MARK = "◯○〇"
CHAIR = re.compile(rf"^[{MARK}]\s*(위원장(?:\s*대리)?|감사반장)\s*([가-힣]{{2,4}})(?=\s|$)\s*(.*)", re.S)
MEMBER = re.compile(rf"^[{MARK}]\s*([가-힣一-龥\uf900-\ufaff]{{2,4}})\s*위원(?=\s|$)\s*(.*)", re.S)
OTHER = re.compile(rf"^[{MARK}]\s*([가-힣A-Za-z0-9·()]+)\s+([가-힣]{{2,4}})(?=\s|$)\s*(.*)", re.S)
SHORT = 22            # 이보다 짧은 답은 "예." 같은 대꾸로 봅니다
FOLLOW = 45           # 이보다 짧은 물음은 앞 질의에 이어지는 확인 질문으로 봅니다
BLOCK = 3500          # 한 쌍이 너무 길어지지 않게 하는 상한
PAGE = re.compile(r"(?m)^[ \t]*(?:\d{1,3}[ \t]*)?(?:제\d+회[^\n◯○〇]{0,60}|20\d\d년도국감-[^\n]{0,60}|\d{1,3})[ \t]*$\n?")


def read_file(name, raw):
    low = name.lower()
    if low.endswith(".pdf"):
        from pypdf import PdfReader
        text = "\n".join((p.extract_text() or "") for p in PdfReader(io.BytesIO(raw)).pages)
        if len(flat(text)) < 200:
            raise ValueError("이 PDF에는 글자가 들어 있지 않아요. 스캔한 그림이면 글자로 바꾼 파일을 넣어 주세요.")
        return unwrap(PAGE.sub("", text), head=text[:300])
    if low.endswith(".docx"):
        import zipfile
        from xml.etree import ElementTree
        w = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
        try:
            info = zipfile.ZipFile(io.BytesIO(raw))
            if info.getinfo("word/document.xml").file_size > 60_000_000:
                raise ValueError("파일이 너무 커요.")
            body = info.read("word/document.xml")
            if b"<!DOCTYPE" in body or b"<!ENTITY" in body:
                raise ValueError("이 워드 파일은 읽을 수 없어요.")
            root = ElementTree.fromstring(body)
        except (zipfile.BadZipFile, KeyError, ElementTree.ParseError):
            raise ValueError("워드 파일을 열지 못했어요. 워드에서 다시 저장한 docx 파일을 넣어 주세요.") from None
        return "\n".join("".join(t.text or "" if t.tag == w + "t" else " " for t in p.iter() if t.tag in (w + "t", w + "tab", w + "br")) for p in root.iter(w + "p"))
    if low.endswith((".txt", ".md")):
        for enc in ("utf-8-sig", "cp949"):
            try:
                return raw.decode(enc)
            except UnicodeError:
                pass
        raise ValueError("글자를 읽지 못했어요. UTF-8로 저장한 txt 파일을 넣어 주세요.")
    raise ValueError("워드(docx), PDF, txt 파일을 읽을 수 있어요. 한글(HWP) 파일은 워드로 저장해서 넣어 주세요.")


def unwrap(text, head=""):
    """회의록 PDF는 낱말 중간에서도 줄이 바뀝니다. 문서 안의 다른 낱말을 보고 붙일지 띄울지 정합니다."""
    words = {}
    for line in text.splitlines():
        for w in line.split()[1:-1]:
            words[w] = words.get(w, 0) + 1
    out = []
    for line in text.splitlines():
        if out and out[-1].strip() and line.strip() and line[0] not in MARK + " (" and not line.startswith("20"):
            a, b = out[-1].split()[-1], line.split()[0]
            joined, apart = words.get(a + b, 0), min(words.get(a, 0), words.get(b, 0))
            end = a[-1] in ".,?!" or re.search(r"(니다|니까|지요|세요|고요|데요|는데|지만|면서|으로|에서|에게|하고|하는|해서|하여)$", a)
            glue = "" if joined and joined >= apart else " " if apart or end else "" if len(a) == 1 or len(b) == 1 else " "
            out[-1] = out[-1].rstrip() + glue + line.strip()
        else:
            out.append(line.rstrip())
    return re.sub(r"\s+", " ", head)[:200] + "\n" + "\n".join(out)


def flat(s):
    return re.sub(r"\s+", "", s or "")


def contains(text, quote):
    """인용문이 원문에 정말 있는지 확인합니다. 띄어쓰기와 줄바꿈 차이는 무시합니다."""
    q = flat(quote)
    return len(q) >= 4 and q in flat(text)


def sentences(s):
    s = re.sub(r"\s+", " ", s or "").strip()
    return [x.strip() for x in re.split(r"(?<=[.?!])\s+", s) if x.strip()]


HANJA = {}                   # 한자 이름 → 한글 이름


def turns(text):
    text = PAGE.sub("", text)                 # 쪽 머리글과 쪽 번호를 지웁니다
    text = re.sub(rf"[ \t]*([{MARK}])(?=\s*[가-힣一-龥\uf900-\ufaff])", r"\n\1", text)
    out = []
    for block in re.split(rf"\n(?=[{MARK}])", text):
        block = block.strip()
        if not block or block[0] not in MARK:
            continue
        for kind, rx in (("chair", CHAIR), ("member", MEMBER), ("agency", OTHER)):
            m = rx.match(block)
            if not m:
                continue
            g, role = m.groups(), ""
            if kind == "member":
                name = g[0]
                if re.search("[一-龥\uf900-\ufaff]", name):         # 회의록에 한자로 적힌 이름은 본인이 밝힌 한글 이름으로 바꿉니다
                    say = re.search(r"([가-힣]{2,4})\s*(?:위원|의원)입니다", g[-1])
                    HANJA[name] = HANJA.get(name) or (say.group(1) if say else name)
                    name = HANJA[name]
                who = f"{name} 위원"
            else:
                who, role = f"{g[0]} {g[1]}", g[0] if kind == "agency" else ""
            if role.endswith(("전문위원", "입법조사관", "참고인", "증인", "피감사기관")):
                kind = "skip"
            out.append(dict(kind=kind, who=who, role=role, text=re.sub(r"\s*\n\s*", " ", g[-1]).strip()))
            break
    return out


def split_pairs(text):
    text = re.sub(r"\((?:발언시간 초과로 )?마이크 중단[^)]*\)|\(발언시간[^)]*\)|…{2,}", " ", text)
    pairs, cur = [], None

    def flush():
        if cur and cur["question"] and len(flat(cur["answer"])) > 3:
            pairs.append(cur)

    for t in turns(text):
        if t["kind"] in ("member", "chair"):
            same = cur and cur["asker"] == t["who"]
            if same and (len(flat(cur["answer"])) < SHORT or
                         (len(flat(t["text"])) < FOLLOW and len(cur["question"] + cur["answer"]) < BLOCK)):
                cur["question"] += "\n" + t["text"]
                continue
            flush()
            cur = dict(asker=t["who"], question=t["text"], answer="", speaker="", role="")
        elif t["kind"] == "agency" and cur:
            cur["answer"] = (cur["answer"] + "\n" + t["text"]).strip()
            cur["speaker"], cur["role"] = t["who"], t["role"]
    flush()
    return pairs or _notes(text)


def _notes(text):
    """현장 메모: '질의: … / 답변: …' 또는 '질의 → 답변' 한 줄."""
    pairs, q = [], None
    for line in text.splitlines():
        line = line.strip()
        m = re.match(r"(?:질의|질문|문|Q)\s*[:.]\s*(.+)", line)
        a = re.match(r"(?:답변|답|A)\s*[:.]\s*(.+)", line)
        arrow = re.split(r"\s*(?:→|->|=>)\s*", line)
        new = None
        if m:
            q = m.group(1)
        elif a and q:
            new, q = (q, a.group(1)), None
        elif len(arrow) == 2 and all(arrow):
            new = tuple(arrow)
        if new:
            pairs.append(dict(asker="", question=new[0], answer=new[1], speaker="", role=""))
    return pairs


def find_year(text, name=""):
    head = name + "\n" + text[:6000]
    for rx in (r"(20\d\d)\s*년도?\s*(?:도\s*)?국정\s*감사", r"(20\d\d)\s*년\s*\d{1,2}\s*월\s*\d{1,2}\s*일",
               r"(20\d\d)[.\-]\s*\d{1,2}[.\-]\s*\d{1,2}", r"(?<!\d)(20[12]\d)(?!\d)"):
        m = re.search(rx, head)
        if m:
            return int(m.group(1))
    return None


def other_ministry(role, agency):
    """종합감사처럼 여러 기관이 함께 나온 회의록에서, 다른 부처 장관과 차관의 답변을 가려냅니다."""
    m = re.match(r"(.+?)(?:제[12])?(?:장관|차관)$", role or "")
    return bool(m) and m.group(1) != agency


def find_agency(text, pairs):
    count = {}
    for p in pairs:
        org = re.sub(r"(차장|장관|차관|이사장|사장|총재|장)$", "", p.get("role") or "")
        if len(org) >= 2 and not org.endswith(("국", "부문", "본부", "실", "과", "센터")):
            count[org] = count.get(org, 0) + 1
    if count:
        return max(count, key=count.get)
    m = re.search(r"피?감사\s*(?:대상)?\s*기관\s*[:\-]?\s*([가-힣]{2,20})", text[:4000])
    return m.group(1) if m else None


def is_short(text):
    """회의록이나 메모가 아니라 한두 마디 건넨 말인지"""
    t = text.strip()
    return len(t) <= 220 and t.count("\n") <= 2 and not any(c in t for c in MARK) and not re.search(r"→|->|=>|(?m:^(?:질의|질문|문|답변|답|Q|A)\s*[:.])", t)


def is_question(text):
    """입력창 하나로 받기 위해, 회의록인지 질문인지 구분합니다."""
    t = text.strip()
    if len(t) > 220 or t.count("\n") > 3 or any(c in t for c in MARK) or "→" in t or "->" in t:
        return False
    if re.search(r"(?m)^(?:답변|답|A)\s*[:.]", t):
        return False
    return bool(re.search(r"([?？]|(나요|까요|는지|니|냐|줘|주세요|알려|찾아|보여)[.!]?)\s*$", t))


# ---- 답한 사람이 바뀌었는지 ----
POST = re.compile(r"(장|장관|차관|총재|대행|대리|이사|감사|위원|실장|국장)$")


def person(who):
    """'기상청장 이미선' → ('기상청장', '이미선'). 이름을 알 수 없으면 이름은 빈칸입니다."""
    ws = str(who or "").split()
    if len(ws) < 2 or "영상 속" in who:
        return "", ""
    for name, post in ((ws[-1], ws[:-1]), (ws[0], ws[1:])):
        if re.fullmatch(r"[가-힣]{2,4}", name) and not POST.search(name) and POST.search(post[-1]):
            return " ".join(post), name
    return "", ""


def changed(before, now):
    """작년에 답한 사람과 올해 답한 사람이 다르면 그 사실을 한 문장으로. 같거나 이름을 모르면 빈칸입니다."""
    (p1, n1), (p2, n2) = person(before), person(now)
    if not n1 or not n2 or n1 == n2:
        return ""
    return f"답한 사람이 바뀌었습니다. 지난번에는 {p1} {n1}, 이번에는 {p2} {n2}입니다."
