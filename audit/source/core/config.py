"""설정. API 키는 여기 적지 않고 .env 에서 이름으로만 불러옵니다."""
import os
from pathlib import Path
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / ".env")

DATA = ROOT / "data"
STORAGE = Path(os.getenv("STORAGE_DIR") or ROOT / "storage")
ACCESS_CODE = os.getenv("ACCESS_CODE", "").strip()

# ears: 영상 소리를 직접 들을 수 있는 모델.
# 회사별 기본값. .env 의 LLM_MODEL, EMBED_MODEL 로 바꿀 수 있습니다.
# hi 이상이면 '같은 문제일 가능성이 큼', lo 미만이면 '다른 문제'로 봅니다. 실제 회의록으로 조정하세요.
PROVIDERS = {
    "gemini": dict(key="GEMINI_API_KEY", llm="gemini-3.8-flash", embed="gemini-embedding-001",
                   base="https://generativelanguage.googleapis.com/v1beta/openai/", hi=0.80, lo=0.68, ears=True),
    # 여러 회사 모델을 키 하나로 부르는 곳. 모델은 위의 Gemini와 같습니다. 답 길이의 상한이 없으면 잔액이 적을 때 거절됩니다.
    "openrouter": dict(key="OPENROUTER_API_KEY", llm="google/gemini-3.8-flash", embed="google/gemini-embedding-001",
                       base="https://openrouter.ai/api/v1", hi=0.80, lo=0.68, max_tokens=16000, ears=True,
                       extra={"reasoning": {"effort": "low"}}),          # 길게 생각하지 않고 바로 답하게 합니다
    "openai": dict(key="OPENAI_API_KEY", llm="gpt-5.4-mini", embed="text-embedding-3-small",
                   base=None, hi=0.62, lo=0.40),
    # Claude 에는 문장을 숫자로 바꾸는 기능이 없어 비슷한 문장은 글자 조각으로 찾습니다. JSON 형식 지정(json_object)도 받지 않습니다.
    "claude": dict(key="ANTHROPIC_API_KEY", llm="claude-haiku-5-5", embed="",
                   base="https://api.anthropic.com/v1/", hi=0.34, lo=0.17, plain=True),
    # 키가 없을 때: 만든 사람이 열어 둔 중계소(core/relay.py). 모델은 같습니다. .env 로는 고르지 않습니다.
    "relay": dict(key="", llm="google/gemini-3.8-flash", embed="", base="", hi=0.34, lo=0.17, ears=True,
                  # 바로 답해야 하는 자리는 이 컴퓨터에서, 천천히 해도 되는 자리(에이전트, 선배의 대답, AI의 다시 판정)는 뜻으로 찾습니다
                  deep=dict(model="google/gemini-embedding-001@768", hi=0.80, lo=0.68)),
}

# 중계소 주소. AI_RELAY=off 로 두면 쓰지 않습니다
RELAY = os.getenv("AI_RELAY", "").strip() or "https://script.google.com/macros/s/AKfycbwZ7TfwUq8isGGMD3-A87c9WmFBHIftQHlREYTj11UpT_il_D6CUqsDkQl0IITN6t6l/exec"
RELAY = "" if RELAY == "off" else RELAY


# OpenRouter 키(sk-or-)를 OpenAI 칸에 적었어도 알아봅니다.
if os.getenv("OPENAI_API_KEY", "").strip().startswith("sk-or-") and not os.getenv("OPENROUTER_API_KEY", "").strip():
    os.environ["OPENROUTER_API_KEY"] = os.environ.pop("OPENAI_API_KEY")


def _pick():
    want = os.getenv("LLM_PROVIDER", "").strip().lower()
    for name in ([want] if want in PROVIDERS else list(PROVIDERS)):
        if PROVIDERS[name]["key"] and os.getenv(PROVIDERS[name]["key"], "").strip():
            return name
    return None


def use(name):
    """쓸 AI를 정합니다. None 이면 AI 없이 규칙과 이 컴퓨터 안의 AI로만 움직입니다."""
    global PROVIDER, P, LLM_MODEL, EMBED_MODEL, SIM_HI, SIM_LO
    PROVIDER, P = name, PROVIDERS.get(name, {})
    LLM_MODEL = (os.getenv("LLM_MODEL", "").strip() if name != "relay" else "") or P.get("llm", "")
    EMBED_MODEL = (os.getenv("EMBED_MODEL", "").strip() or P["embed"]) if P.get("embed") else "local-ngram"
    SIM_HI = float(os.getenv("SIM_HI") or P.get("hi", 0.34))
    SIM_LO = float(os.getenv("SIM_LO") or P.get("lo", 0.17))


use(_pick())

# 비용과 시간의 상한 (에이전트 정의서의 종료 조건)
MAX_PAIRS = int(os.getenv("MAX_PAIRS") or 300)      # 회의록 하나에서 다룰 질의·답변 수
MAX_LIVE = 150                                      # 영상을 보며 견줄 지난 답변 수
MAX_TRACK = int(os.getenv("MAX_TRACK") or 20)       # 추적할 지난 답변 수
MAX_ROUNDS = 3                                      # 추적과 검증을 반복하는 횟수
MAX_CHARS = 600_000


YOUTUBE_KEY = os.getenv("YOUTUBE_API_KEY", "").strip()                # 유튜브 공식 검색(YouTube Data API)용. 브라우저가 직접 부릅니다


def api_key():
    return os.getenv(P["key"], "").strip() if P.get("key") else ""
