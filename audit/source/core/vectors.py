"""Vector DB(ChromaDB). 글자가 똑같지 않아도 '뜻이 비슷한' 지난 질의와 답변을 찾습니다.

자르는 방식(청킹): 질의·답변 한 쌍을 부모로 두고, 그 안을 문장이 끊기지 않게 500자 안팎으로 나눕니다.
검색은 작은 조각으로 하고, 결과는 부모(질의·답변 전체)로 돌려줍니다.
모든 조각에 기관, 연도, 문서, 순번을 붙여서 언제든 원문으로 돌아갈 수 있습니다.
"""
import re
import threading
import zlib
import numpy as np
from . import config, db, llm
from .parse import sentences

SIZE, OVERLAP = 500, 1        # 조각 길이(글자), 겹치는 문장 수
_cols, _fill = {}, threading.Lock()


def chunk(text):
    out, cur = [], []
    for s in sentences(text):
        while len(s) > SIZE * 1.6:
            out.append(s[:SIZE])
            s = s[SIZE - 80:]
        if cur and sum(map(len, cur)) + len(s) > SIZE:
            out.append(" ".join(cur))
            cur = cur[-OVERLAP:]
        cur.append(s)
    if cur:
        out.append(" ".join(cur))
    return out


STOP = re.compile(r"(하겠습니다|습니다|입니다|합니까|습니까|있는|없는|그리고|그런데|대해서|위원님|위원|청장님|원장님|장님|말씀|"
                  r"올해|작년|지난해|내년|질의|국정감사|기관|경우|문제|부분|이것|그것|저희|우리|것으로|하는|했는데|주십시오)")


def _local(text, dim=2048):
    """예시 모드용. 글자 조각이 얼마나 겹치는지만 봅니다. 실제 분석은 AI 임베딩을 씁니다."""
    v = np.zeros(dim, dtype=np.float32)
    for w in re.findall(r"[가-힣A-Za-z]+", STOP.sub(" ", text)):
        if len(w) > 2:
            w = re.sub(r"(으로|에서|에게|까지|부터|은|는|이|가|을|를|의|에|도|로|과|와|만)$", "", w)
        if len(w) < 2:
            continue
        for g in {w} | {w[i:i + 2] for i in range(len(w) - 1)}:
            v[zlib.crc32(g.encode()) % dim] += 1.0 if len(g) == 2 else 1.6
    return np.sqrt(v)


def deep(fast=False):
    """천천히 찾아도 되는 자리에서 쓸 임베딩. 없으면 하나로 씁니다."""
    return None if fast else config.P.get("deep")


def model(fast=False):
    return (deep(fast) or {}).get("model") or config.EMBED_MODEL


def hi(fast=False):
    return (deep(fast) or {}).get("hi") or config.SIM_HI


def lo(fast=False):
    return (deep(fast) or {}).get("lo") or config.SIM_LO


def embed(texts, fast=False):
    raw = llm.embed(texts, fast) if config.P.get("embed") or deep(fast) else [_local(t) for t in texts]
    vs = [np.asarray(v, dtype=np.float32) for v in raw]
    return [v / (np.linalg.norm(v) or 1.0) for v in vs]


def col(fast=False):
    """원본 벡터는 SQLite에 남겨 두고, 앱을 켤 때 ChromaDB에 다시 올립니다. 모델이 다르면 섞이지 않습니다."""
    m = model(fast)
    if m not in _cols:
        import chromadb
        from chromadb.config import Settings
        c = chromadb.EphemeralClient(settings=Settings(anonymized_telemetry=False))
        _cols[m] = c.get_or_create_collection("k_" + re.sub(r"[^a-zA-Z0-9]", "_", m), metadata={"hnsw:space": "cosine"}, embedding_function=None)
        _put(m, db.rows("""SELECT k.id, k.pair_id, k.part, k.text, k.vec, p.agency, p.year, p.doc_id, p.seq
                           FROM chunks k JOIN pairs p ON p.id=k.pair_id WHERE k.model=?""", m))
    return _cols[m]


def _put(m, rs):
    keys = ("pair_id", "agency", "year", "doc_id", "seq", "part")
    for i in range(0, len(rs), 200):
        b = rs[i:i + 200]
        _cols[m].upsert(ids=[r["id"] for r in b], documents=[r["text"] for r in b],
                        embeddings=[np.frombuffer(r["vec"], np.float32).tolist() for r in b],
                        metadatas=[{k: r[k] for k in keys} for r in b])


def add(pairs, fast=True):
    m = model(fast)
    items = [dict(id=f"{p['id']}-{part}-{n}" + ("" if m == config.EMBED_MODEL else "@"), pair_id=p["id"], part=part, text=t,
                  agency=p["agency"], year=p["year"], doc_id=p["doc_id"], seq=p["seq"])
             for p in pairs for part, body in (("q", p["question"]), ("a", p["answer"]))
             for n, t in enumerate(chunk(body))]
    if not items:
        return 0
    col(fast)
    for it, v in zip(items, embed([i["text"] for i in items], fast)):
        it["vec"] = v.tobytes()
    with db.conn() as c:
        c.executemany("INSERT OR REPLACE INTO chunks(id,pair_id,part,text,model,vec) VALUES(?,?,?,?,?,?)",
                      [(i["id"], i["pair_id"], i["part"], i["text"], m, i["vec"]) for i in items])
    _put(m, items)
    return len(items)


def refresh(agency, limit=100000, fast=True):
    """지금 방식으로 바꾼 적이 없는 질의·답변만 숫자로 바꿉니다."""
    return add(db.rows("""SELECT * FROM pairs WHERE agency=? AND id NOT IN (SELECT pair_id FROM chunks WHERE model=?) LIMIT ?""", agency, model(fast), limit), fast)


def fill(agency):
    """뜻으로 찾기 전에, 아직 뜻으로 바꾸지 않은 것을 채웁니다. 한 번에 한 곳씩 합니다."""
    if deep() and agency:
        with _fill:
            while refresh(agency, 60, False):
                pass


def drop(doc_id):
    for m in list(_cols):
        ids = [r["id"] for r in db.rows("SELECT k.id FROM chunks k JOIN pairs p ON p.id=k.pair_id WHERE p.doc_id=? AND k.model=?", doc_id, m)]
        if ids:
            _cols[m].delete(ids=ids)


def search(query, agency=None, year=None, k=5, fast=False, found=None):
    """비슷한 순서대로 상위 k개의 (질의·답변 번호, 유사도)를 돌려줍니다. found 에는 실제로 걸린 조각의 글을 담아 줍니다."""
    if not fast and deep():
        try:
            return _search(query, agency, year, k, False, found)
        except Exception:                # 뜻으로 바꾸는 AI가 잠깐 안 되면, 이 앱 안에서 낱말로 찾아 이어 갑니다
            if found is not None:
                found.clear()
            fast = True
    return _search(query, agency, year, k, fast, found)


def _search(query, agency, year, k, fast, found):
    if not fast:
        fill(agency)
    c = col(fast)
    if not c.count():
        return []
    where = [{key: v} for key, v in (("agency", agency), ("year", year)) if v]
    r = c.query(query_embeddings=[embed([query[:1500]], fast)[0].tolist()], n_results=min(k * 4, c.count()),
                where={"$and": where} if len(where) > 1 else (where[0] if where else None))
    best = {}
    for d, m, t in zip(r["distances"][0], r["metadatas"][0], r["documents"][0]):
        if found is not None and 1.0 - d > best.get(m["pair_id"], 0.0):
            found[m["pair_id"]] = t
        best[m["pair_id"]] = max(best.get(m["pair_id"], 0.0), 1.0 - d)
    return sorted(best.items(), key=lambda x: -x[1])[:k]
