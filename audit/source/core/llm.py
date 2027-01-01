"""AI(LLM)를 부르는 곳. Gemini, OpenRouter, OpenAI, Claude를 같은 방식으로 부릅니다."""
import json
import re
import time
from . import config, relay

_client = None
_quick = None                     # 영상을 보는 동안 쓰는 연결. 늦으면 기다리지 않고 낱말 판정으로 넘어갑니다


spent = 0.0                       # OpenRouter 가 알려 주는 실제 비용(달러). 앱을 켠 뒤로 쌓습니다


class LLMError(RuntimeError):
    pass


def client(fast=False):
    global _client, _quick
    if config.PROVIDER == "relay":
        return relay.Client(15 if fast else 90)
    if not config.PROVIDER:
        raise LLMError("오늘 쓸 수 있는 AI를 다 썼어요. AI 없이 이어서 합니다.")
    if _client is None:
        from openai import OpenAI
        _client = OpenAI(api_key=config.api_key(), base_url=config.P.get("base"), timeout=120, max_retries=5)
        _quick = _client.with_options(timeout=9, max_retries=0)
    return _quick if fast else _client


def _explain(e):
    if isinstance(e, LLMError):
        return e
    if isinstance(e, relay.Refused):
        return LLMError("오늘 쓸 수 있는 AI를 다 썼어요." if e.args[0] == "cap" else f"AI와 연결이 잠깐 끊겼어요. ({e.status_code} {e.args[0]})")
    msg = {401: "API 키가 맞지 않아요. .env 파일의 키를 확인해 주세요.",
           402: "AI 키의 잔액이 모자라요. 키를 만든 곳에서 잔액을 확인해 주세요.",
           403: "이 API 키로는 이 모델을 쓸 수 없어요. 키의 권한을 확인해 주세요.",
           404: "AI 모델을 찾지 못했어요. .env 의 LLM_MODEL 과 EMBED_MODEL 을 확인해 주세요.",
           429: "AI 사용 한도에 걸렸어요. 잠시 뒤에 다시 하거나 요금 한도를 확인해 주세요."
           }.get(getattr(e, "status_code", None))
    return LLMError(msg or f"AI와 연결하지 못했어요. ({type(e).__name__})")


def call(messages, tools=None, as_json=False, fast=False, must=None, wait=None):
    kw = dict(model=config.LLM_MODEL, messages=messages)
    if config.P.get("max_tokens"):
        kw["max_tokens"] = config.P["max_tokens"]
    if tools:
        kw.update(tools=tools, tool_choice={"type": "function", "function": {"name": must}} if must else "auto")
    if config.P.get("extra"):
        kw["extra_body"] = config.P["extra"]
    if as_json and not config.P.get("plain"):
        kw["response_format"] = {"type": "json_object"}
    try:
        c = client(fast).with_options(timeout=wait, max_retries=1) if wait else client(fast)          # wait: 이만큼(초)만 기다립니다
        r = c.chat.completions.create(**kw)
        global spent
        spent += float(getattr(r.usage, "cost", None) or 0)
        return r.choices[0].message
    except Exception as e:
        raise _explain(e) from None


def ask_json(system, user, fast=False, wait=None):
    """JSON으로 답을 받습니다. 형식이 깨지면 한 번 더 묻습니다."""
    msgs = [{"role": "system", "content": system}, {"role": "user", "content": user}]
    for _ in range(2):
        m = re.search(r"\{.*\}", call(msgs, as_json=True, fast=fast, wait=wait).content or "", re.S)
        try:
            return json.loads(m.group(0))
        except (AttributeError, ValueError):
            msgs = msgs[:2] + [{"role": "user", "content": "방금 답은 JSON이 아니었습니다. JSON 객체 하나만 다시 주세요."}]
    raise LLMError("AI가 정해진 형식으로 답하지 않았어요. 다시 시도해 주세요.")


def embed(texts, fast=False):
    out, waits = [], 0
    if config.PROVIDER == "relay":                       # 이미 768자리로 줄여서 옵니다
        try:
            return relay.Client(60).embed(texts)
        except Exception as e:
            raise _explain(e) from None
    while len(out) < len(texts):
        try:
            r = client(fast).embeddings.create(model=config.EMBED_MODEL, input=texts[len(out):len(out) + 50])
            out += [d.embedding for d in r.data]
        except Exception as e:
            if fast or getattr(e, "status_code", None) != 429 or waits >= 16:
                raise _explain(e) from None
            waits += 1                       # 무료 키는 1분에 보낼 수 있는 양이 정해져 있어, 기다렸다가 이어서 합니다
            time.sleep(20)
    return out
