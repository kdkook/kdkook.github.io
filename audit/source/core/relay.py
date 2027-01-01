"""AI 중계소. 키가 없어도 누구나 같은 AI를 쓰게 합니다.

키는 이 앱에도, 화면에도 없습니다. 만든 사람의 구글 앱스 스크립트(web/finder.gs)가 갖고 있고, 거기서 AI에게 대신 물어봅니다.
하루에 쓸 수 있는 돈이 정해져 있습니다. 다 쓰거나 끊기면 AI 없이 듣는 방법으로 조용히 넘어갑니다.
"""
import json
import time
import types
import urllib.request
import uuid
from concurrent.futures import ThreadPoolExecutor
from . import config

VISITOR = uuid.uuid4().hex[:16]          # 한 사람이 하루치를 다 쓰지 않게 나누는 번호. 누구인지는 알 수 없습니다


class Refused(Exception):
    def __init__(self, status, why=""):
        super().__init__(why or str(status))
        self.status_code = status


class Obj(dict):
    def __getattr__(self, k):
        return self.get(k)


def obj(x):
    return Obj({k: obj(v) for k, v in x.items()}) if isinstance(x, dict) else [obj(v) for v in x] if isinstance(x, list) else x


def sound(messages):
    return any(isinstance(m.get("content"), list) and any(p.get("type") == "input_audio" for p in m["content"]) for m in messages)


def carry(text, wait):
    """중계소에 글을 보내고 답을 받습니다. 주소로 여는 버전은 이 함수만 브라우저의 통신으로 바꿉니다."""
    q = urllib.request.Request(config.RELAY, text.encode(), {"Content-Type": "text/plain;charset=utf-8"})
    with urllib.request.urlopen(q, timeout=wait) as r:
        return r.read().decode()


def carry_all(texts, wait):
    """여러 묶음을 한꺼번에. 주소로 여는 버전은 이것도 브라우저의 통신으로 바꿉니다."""
    with ThreadPoolExecutor(4) as ex:
        return list(ex.map(lambda t: carry(t, wait), texts))


class Client:
    """openai 라이브러리와 같은 모양으로 부릅니다."""
    def __init__(self, wait=90):
        self.wait = wait
        self.chat = types.SimpleNamespace(completions=types.SimpleNamespace(create=self.create))

    def with_options(self, timeout=90, **_):
        return Client(timeout + 6)       # 한 곳을 더 거치는 만큼 기다려 줍니다

    def embed(self, texts):
        """글을 뜻을 담은 숫자로 바꿉니다. 24개씩 묶어 한꺼번에 보냅니다."""
        asks = [json.dumps(dict(v=VISITOR, embed=[t[:2000] for t in texts[i:i + 24]]), ensure_ascii=False) for i in range(0, len(texts), 24)]
        return [v for r in carry_all(asks, self.wait) for v in self.read(r)["vectors"]]

    def create(self, **kw):
        what = dict(ask={k: kw[k] for k in ("messages", "tools", "tool_choice", "response_format") if k in kw})
        r = obj(self.again(what) if sound(kw["messages"]) else self.send(what))
        for c in r.choices:
            m = c["message"]
            m.model_dump = lambda m=m, **_: {k: v for k, v in m.items() if v is not None}
        return r

    def again(self, what):
        """소리는 AI 회사의 서버 둘 가운데 하나가 가끔 거절합니다(403). 거절당하면 바로 두 번, 그다음에는 세 번 한꺼번에 보내고 먼저 된 것을 씁니다."""
        ask = json.dumps(dict(v=VISITOR, **what), ensure_ascii=False)
        for n in (1, 2, 3):
            last = None
            for text in ([carry(ask, self.wait)] if n == 1 else carry_all([ask] * n, self.wait)):
                try:
                    return self.read(text)
                except Refused as e:
                    last = e
                    if e.status_code != 403:
                        raise
        raise last

    def send(self, what):
        return self.read(carry(json.dumps(dict(v=VISITOR, **what), ensure_ascii=False), self.wait))

    def read(self, text):
        r = json.loads(text)
        if r.get("error"):
            e = r["error"]
            if e.get("why") in ("cap", "off") or e.get("code") in (401, 402):
                config.use(None)
            raise Refused(e.get("code") or 500, e.get("why") or "")
        return r


def join():
    """앱을 켤 때 한 번. 중계소가 열려 있으면 그때부터 AI를 씁니다."""
    if config.PROVIDER or not config.RELAY:
        return
    for rest in (1, 4, 0):               # 가끔 첫 연결이 끊겨서 몇 번 물어봅니다. 인터넷이 없으면 AI 없이 켭니다
        try:
            with urllib.request.urlopen(config.RELAY + "?ai=1", timeout=12) as r:
                if json.loads(r.read()).get("ai"):
                    config.use("relay")
                return
        except Exception:
            time.sleep(rest)
