"""[시험] 더 단순한 방식보다 나은지 잽니다. (에이전트 정의서 10. 평가 기준, 11. 비교 대상)

같은 문제를 두 방식으로 풉니다. 단순한 방식은 글자와 낱말만 보고, AI 방식은 임베딩과 언어모델을 씁니다.
키가 없으면 단순한 방식만 재고, AI 칸은 비워 둡니다. 숫자를 지어내지 않습니다.
"""
import json
import numpy as np
from . import classify, config, db, llm, vectors
from .parse import contains


def _load():
    items = json.loads((config.DATA / "real" / "kma.json").read_text(encoding="utf-8"))["items"]
    return items, json.loads((config.DATA / "real" / "bench.json").read_text(encoding="utf-8"))


def _find(items, qs, emb):
    parts = [(it["topic"], t) for it in items for body in (it["question"], it["answer"]) for t in vectors.chunk(body)]
    unit = lambda vs: [np.asarray(v, dtype=np.float32) / (np.linalg.norm(v) or 1.0) for v in vs]
    dv, qv = np.stack(unit(emb([t for _, t in parts]))), unit(emb([q for q, _ in qs]))
    got = [parts[int(np.argmax(dv @ v))][0] for v in qv]
    return got


def _judge(cases, ai):
    ps = [dict(question=c["question"], answer=c["answer"]) for c in cases]
    if ai:
        return [r for i in range(0, len(ps), classify.BATCH) for r in classify._ask(ps[i:i + classify.BATCH])]
    return [classify._rule(p) for p in ps]


def _part(name, cases, ai):
    e, h = _judge(cases, False), _judge(cases, True) if ai else None
    return dict(name=name, total=len(cases), easy=sum(r["label"] == c["label"] for r, c in zip(e, cases)),
                ai=None if h is None else sum(r["label"] == c["label"] for r, c in zip(h, cases)),
                rows=[dict(q=c["quote"], right=c["label"], easy=e[i]["label"], ai=h[i]["label"] if h else None) for i, c in enumerate(cases)]), \
        None if h is None else sum(bool(r.get("quote")) and not contains(c["answer"], r["quote"]) for r, c in zip(h, cases))


def run(say=lambda s: None):
    items, bench = _load()
    ai = bool(config.PROVIDER)
    qs, real_embed = bench["find"], bool(config.P.get("embed") or vectors.deep())
    say("뜻이 비슷한 문제 찾기를 시험하는 중")
    easy = _find(items, qs, lambda ts: [vectors._local(t) for t in ts])
    hard = _find(items, qs, llm.embed) if ai and real_embed else None
    find = dict(name="뜻이 비슷한 지난 문제 찾기", total=len(qs), easy=sum(g == t for g, (_, t) in zip(easy, qs)),
                ai=None if hard is None else sum(g == t for g, (_, t) in zip(hard, qs)),
                rows=[dict(q=q, right=t, easy=e, ai=hard[i] if hard else None) for i, ((q, t), e) in enumerate(zip(qs, easy))])
    say("답변 판정을 시험하는 중")
    cases = [c for it in items for c in (it, it.get("now")) if c and c["label"] in classify.LABELS]
    judge, f1 = _part("답변 판정하기", cases, ai)
    say("처음 보는 답변으로 다시 시험하는 중")
    new, f2 = _part("처음 보는 답변 판정하기", json.loads((config.DATA / "real" / "bench_new.json").read_text(encoding="utf-8"))["judge"], ai)
    fake = None if f1 is None else f1 + f2
    out = dict(model=f"{config.LLM_MODEL}, {vectors.model()}" if ai else "", parts=[find, judge, new], fake=fake)
    db.run("INSERT INTO evals(model, body) VALUES(?,?)", out["model"], json.dumps(out, ensure_ascii=False))
    return out


def last():
    """AI로 잰 결과가 있으면 그것을 먼저 보여 줍니다."""
    r = db.one("SELECT body, at FROM evals ORDER BY (model='') , id DESC LIMIT 1")
    return dict(json.loads(r["body"]), at=r["at"]) if r else None
