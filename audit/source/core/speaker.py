"""[말한 사람 적기] 인터넷 AI 없이, 들린 말과 화면의 이름표만으로 누가 한 말인지 적습니다.

글자는 브라우저의 음성 인식이, 이름표는 브라우저 안의 글자 읽기(static/eyes.js)가 읽습니다. 여기서는 둘을 맞춥니다.
- 위원장이 "김영배 위원님 질의해 주시기 바랍니다"라고 하면 그때부터 그 의원의 차례입니다.
- 화면에 이름표가 있으면 이름은 이름표를 따릅니다. 묻는 말이면 의원, 답하는 말이면 기관입니다.
- 얼굴이나 목소리로는 알아맞히지 않습니다. 모르면 비워 둡니다.
"""
import functools
import json
import re
from . import config

CALLED = re.compile(r"([가-힣]{2,4}?)\s*(?:위원|의원|간사)(?!실|들|님들)(?:님)?(?:께서|부터|은|이|가)?[^.?!]{0,18}?(?:(?:질의|질문|발언|신문|말씀)\s*(?:해\s*주(?:시기|세요|십시오|시고|시겠)|하(?:여\s*주|시기|세요|십시오|실\s*(?:순서|차례)|겠습니다)|순서|차례|부탁)|(?:질의|질문)을?\s*(?:시작|드리))")
CHAIR = re.compile(r"위원장입니다|(?:국정)?감사를?\s*(?:중지|속개|계속|개시|종료|실시|마치)|정회|속개|산회|의사진행\s*발언|다음\s*(?:은|으로|순서|위원|질의)|(?:질의|순서).{0,8}바랍니다|수고(?:하셨|많)|고생\s*(?:하셨|많)|(?:추가)?질의를?\s*모두\s*마치|질의(?:해|하여)\s*주시|추가\s*질의|보충\s*질의|의석을\s*정돈|선서|답변\s*(?:해\s*주시기|시간을|기회)|나오셔서\s*(?:질문|질의|답변)")
ALWAYS = re.compile(r"감사를?\s*(?:잠시\s*)?(?:중지|속개)|정회(?:를|하)|산회|개시를?\s*선언|질의(?:해|하여)\s*주시기\s*바랍니다|순서입니다|나오셔서\s*(?:질문|질의|답변)")
TITLE = r"(?:청장|장관|차관|총리|처장|원장|총장|사장|이사장|실장|국장|본부장|위원장|시장|지사|행장|총재|후보자|증인|참고인|대표)"
TO_AGENCY = re.compile(TITLE + r"님|" + TITLE + r"께서|증인|답변\s*(?:하세요|해\s*보세요|바랍니다)|자료\s*(?:보내|제출)|보고해\s*주|저희\s*의원실|본\s*(?:의원|위원)|띄워\s*주|PPT|피피티|위원입니다|의원입니다")
ASKS = re.compile(r"(?:까|까요|죠|지요|나요|가요|세요|십시오|냐|아요|잖아요|거든요|고요)[?.!]?$")
BLAMES = re.compile(r"(?:해야|돼야|되어야)\s*(?:합니다|됩니다|된다|한다)|바랍니다|부탁드|문제(?:입니다|예요|가 있|라고)|생각합니다|심각|지적|촉구|않습니까|아닙니까|보십시오|보시면|알고\s*계|하셨|하시|시죠|시지요|계십니")
REPLY = re.compile(r"위원님|의원님|겠습니다|드리겠|드렸습|저희(?:가|는|도|들|\s*기관|\s*청|\s*부)?|말씀하신|지적하신|있도록|(?:그렇|맞|알)(?:습니다|겠습니다)|하고\s*있습니다|되어\s*있습니다|돼\s*있습니다|노력|죄송|유념|보고드")
SHORT = re.compile(r"^(?:예|네|아니요|아닙니다|그렇습니다|맞습니다|알겠습니다|감사합니다)[.\s,]*(?:예|네|그렇습니다|맞습니다|알겠습니다|감사합니다)?[.\s]*$")
TO_TITLE = re.compile(TITLE + r"님")
TO_MEMBER = re.compile(r"(?:의원|위원)님|제가\s*(?:그\s*)?답변|답변\s*드[리렸]|말씀\s*주[신셨시]|주신\s*말씀|말씀(?:을)?\s*드리겠")
OPENS = re.compile(r"(?:네|예|아니|아|어|음|저는|저희|그\s*부분|그건|그거는|의원님|위원님|지금\s*현재|일단|우선)\s")
PUTS = re.compile(r"(?:까|까요|죠|지요|나요|가요|세요|십시오|듣고\s*싶습니다|묻겠습니다|바랍니다)[?.!]?$")
TURN = [1.5, 1.0, 3.0, 0.5, 4.0]                                           # 직함을 부를 때, 의원님을 부를 때, 물은 뒤 '네' 하고 시작할 때, 물은 바로 뒤, 답한 뒤 '예' 하고 잇는 말
STAY = 1.2                   # 한 사람이 이어서 말할 때가 많아 조금 기울입니다
NOT_NAME = {"오늘", "여러", "여당", "야당", "모든", "우리", "방금", "이번", "다음", "지금", "먼저", "양당", "소속", "간사", "주신", "조금", "이제", "여기"}
LAST_NAMES = "김이박최정강조윤장임한오서신권황안송류유홍전고문양손배백허남심노하곽성차주우구나민진지엄채원천방공현함변염여추도소석선설마길연위표명기반왕금옥육인맹제모탁국어은편용예경봉사부가복태목형피두감호제갈선우황보"


def name_ok(name):
    return bool(re.fullmatch(r"[가-힣]{2,4}", name or "")) and name[0] in LAST_NAMES and name not in NOT_NAME and not re.search(r"(?:까지|는데|에서|으로|에게|님|들)$", name)


@functools.lru_cache(maxsize=1)
def learned():
    """2025년과 2026년 기상청 국감 회의록의 말끝과 첫마디로 가르친 작은 분류기의 무게. 기관의 전문 낱말은 빼고 배웠습니다."""
    return json.loads((config.DATA / "knowledge" / "speaker.json").read_text(encoding="utf-8"))


def feats(t):
    z, ws = t.replace(" ", ""), t.split()
    out = {"E" + z[-n:] for n in range(2, 7)} | {"F" + ws[0]} | ({"F2" + ws[0] + ws[1]} if len(ws) > 1 else set())
    for w in ws:
        out |= {"W" + w} | {"e" + w[-n:] for n in (2, 3) if len(w) > n}
    return out, min(len(z), 80) / 40


def score(text):
    """묻는 말이면 +, 답하는 말이면 -"""
    t = re.sub(r"\s+", " ", re.sub(r"[.,?!…“”‘’·]", " ", text)).strip()
    if not t:
        return 0
    m = learned()
    fs, long = feats(t)
    return m["b"] + sum(m["w"].get(f, 0) for f in fs) + m["w"].get("n", 0) * long + .3 * rules(text)


def rules(text):
    n = 0
    n += 3 * bool(TO_AGENCY.search(text)) + 1.5 * bool(ASKS.search(text.strip())) + 1.5 * bool(BLAMES.search(text))
    n -= 1.5 * bool(REPLY.search(text)) + 2 * bool(re.search(r"위원님|의원님", text)) + 1.5 * bool(re.search(r"(?:겠습니다|드리겠습니다|하고 있습니다)[.]?$", text.strip()))
    n += 4 * bool(re.search(r"경청해\s*주", text))                      # 질의를 마치는 인사
    n -= 3 * bool(SHORT.match(text.strip()))
    return n


TITLES = ("국무총리", "국무조정실장", "국가정보원장", "부총리 겸 재정경제부장관", "부총리 겸 과학기술정보통신부장관", "교육부장관", "외교부장관", "통일부장관", "법무부장관", "국방부장관", "행정안전부장관", "문화체육관광부장관", "농림축산식품부장관",
          "산업통상부장관", "보건복지부장관", "기후에너지환경부장관", "고용노동부장관", "성평등가족부장관", "국토교통부장관", "해양수산부장관", "중소벤처기업부장관", "국가보훈부장관", "기획예산처장관", "금융위원장", "공정거래위원장")


def title(role):
    """'국무종리'처럼 낱자 하나 둘이 잘못 읽힌 직함을 바로잡습니다."""
    from .people import _jamo
    tail = " 후보자" if re.search(r"[후루추]보[자차ㅅ]?$", role) else ""
    bare = re.sub(r"\s|[후루추]보[자차ㅅ]?$", "", role)
    for t in TITLES:
        a, b = _jamo(bare), _jamo(t.replace(" ", ""))
        if len(a) == len(b) and 0 < sum(x != y for x, y in zip(a, b)) <= 2 or bare == t.replace(" ", ""):
            return t + tail
    return role


class Listener:
    """한 영상을 듣는 동안의 차례를 기억합니다."""
    def __init__(self):
        self.put = False                                                    # 바로 앞 말이 묻는 말이었는지
        self.turn, self.agency, self.last, self.at = "", "", None, -99      # 지금 차례인 의원, 답하는 사람, 바로 앞에 말한 쪽

    def see(self, plates):
        """화면의 이름표: [{"name": "박정", "role": "더불어민주당"}, ...]. 정당이 적혀 있으면 의원이라는 뜻으로만 씁니다."""
        from . import hearing
        got = {}
        for p in plates or []:
            name, role = re.sub(r"\s+", "", str(p.get("name") or "")), re.sub(r"\s+", " ", str(p.get("role") or "")).strip()[:30]
            if not name_ok(name):
                continue
            if re.search(r"(?:^|\s)위원장|부?의장(?:$|\s)", role) or any(role.replace(" ", "").startswith(c[:-1] + "장") for c in hearing.COMMITTEES):      # 금융위원장처럼 기관을 이끄는 위원장은 답하는 쪽입니다
                got["chair"] = f"위원장 {name}"
            elif re.search(r"[가-힣]+당(?:$|[^가-힣])|무소속|국민의힘|국회의원", role):
                got["member"] = f"{name} 위원"
            elif re.search(r"[가-힣]{2,}(?:장|관|리|사|자|인|감|표|수|재)(?:$|\s)", role):
                got["agency"] = f"{title(role)} {name}"
        return got

    def who(self, text, plates=(), at=0.0):
        """이 한마디를 누가 했는지. (누가, 이름)"""
        got, t = self.see(plates), text.strip()
        call = None if "member" in got and not ALWAYS.search(t) else CALLED.search(t)      # 이름표가 떠 있으면, 말 속에 나온 다른 의원의 이름에 속지 않습니다
        if "member" in got:
            self.turn = got["member"]
        self.agency = got.get("agency", self.agency)
        if call and name_ok(call.group(1)) or ALWAYS.search(t) or CHAIR.search(t) and not {"member", "agency"} <= got.keys() and not REPLY.search(t) and "청장님" not in t:      # 묻는 사람과 답하는 사람이 나란히 잡혀 있으면 위원장의 말이 아닙니다
            if call and name_ok(call.group(1)):
                self.turn = f"{call.group(1)} 위원"
            self.last, self.at = "chair", at
            return "chair", got.get("chair", "위원장")
        s = score(t)
        if len(got) == 1 and "chair" not in got:                    # 한 사람만 크게 잡힌 화면
            s += (6 if not self.agency else 1.5) if "member" in got else -1.5       # 본회의 연설처럼 답하는 사람이 없는 자리면 의원의 말입니다
        s += TURN[0] * bool(TO_TITLE.search(t)) - TURN[1] * bool(TO_MEMBER.search(t))
        if self.last == "member" and self.put:                       # 묻고 난 다음 말은 답일 때가 많습니다
            s -= TURN[2] if OPENS.match(t) else TURN[3]
        elif self.last == "agency" and re.match(r"(?:예|네)\s", t) and len(t) > 12:      # 답을 듣고 '예' 하고 다시 말을 잇는 것은 의원입니다
            s += TURN[4]
        elif self.last == "member":                                  # 말하던 사람이 이어서 말할 때가 많습니다
            s += STAY
        elif self.last == "agency":
            s -= STAY
        elif self.last == "chair":                                   # 위원장이 순서를 넘긴 다음은 의원입니다
            s += 1.5
        self.last = "member" if s >= 0 else "agency"
        self.put = self.last == "member" and bool(PUTS.search(t))
        self.at = at
        return (self.last, self.turn if self.last == "member" else self.agency)
