"""SQLite. 정확한 값(판정, 상태, 수정 이력)은 여기에 저장합니다. 뜻으로 찾는 일은 vectors.py 가 맡습니다."""
import sqlite3
from contextlib import contextmanager
from . import config

SCHEMA = """
CREATE TABLE IF NOT EXISTS docs(
  id INTEGER PRIMARY KEY, agency TEXT, year INTEGER, title TEXT, text TEXT, kind TEXT DEFAULT 'minutes',
  created TEXT DEFAULT (datetime('now','localtime')));
CREATE TABLE IF NOT EXISTS pairs(
  id INTEGER PRIMARY KEY, doc_id INTEGER REFERENCES docs(id) ON DELETE CASCADE, seq INTEGER,
  agency TEXT, year INTEGER, asker TEXT, speaker TEXT, question TEXT, answer TEXT, topic TEXT,
  label TEXT, label_ai TEXT, reason TEXT, quote TEXT, due TEXT,
  q_basis TEXT, q_alt TEXT, needs_human INTEGER DEFAULT 0, check_note TEXT);
CREATE TABLE IF NOT EXISTS tracks(
  id INTEGER PRIMARY KEY, agency TEXT, year INTEGER,
  past_id INTEGER REFERENCES pairs(id) ON DELETE CASCADE,
  now_id INTEGER REFERENCES pairs(id) ON DELETE SET NULL,
  status TEXT, status_ai TEXT, sim REAL, quote TEXT, reason TEXT, log TEXT, ask TEXT, UNIQUE(year, past_id));
CREATE TABLE IF NOT EXISTS history(
  id INTEGER PRIMARY KEY, target TEXT, target_id INTEGER, before TEXT, after TEXT, note TEXT,
  at TEXT DEFAULT (datetime('now','localtime')));
CREATE TABLE IF NOT EXISTS chunks(
  id TEXT PRIMARY KEY, pair_id INTEGER REFERENCES pairs(id) ON DELETE CASCADE,
  part TEXT, text TEXT, model TEXT, vec BLOB);
CREATE TABLE IF NOT EXISTS knowledge(
  id INTEGER PRIMARY KEY, name TEXT, body TEXT, at TEXT DEFAULT (datetime('now','localtime')));
CREATE TABLE IF NOT EXISTS notes(
  id INTEGER PRIMARY KEY, agency TEXT, year INTEGER, name TEXT, topic TEXT,
  past_id INTEGER REFERENCES pairs(id) ON DELETE SET NULL, text TEXT,
  words TEXT DEFAULT '', look TEXT DEFAULT '', used INTEGER DEFAULT 0, source TEXT DEFAULT '',
  at TEXT DEFAULT (datetime('now','localtime')));
CREATE TABLE IF NOT EXISTS checks(
  id INTEGER PRIMARY KEY, agency TEXT, year INTEGER, sec REAL, text TEXT, label_ai TEXT, label TEXT,
  ok INTEGER, memo TEXT DEFAULT '', past_id INTEGER REFERENCES pairs(id) ON DELETE SET NULL,
  at TEXT DEFAULT (datetime('now','localtime')));
CREATE TABLE IF NOT EXISTS scenes(
  id INTEGER PRIMARY KEY, agency TEXT, year INTEGER, sec REAL, kind TEXT, who TEXT DEFAULT '', memo TEXT DEFAULT '',
  at TEXT DEFAULT (datetime('now','localtime')));
CREATE TABLE IF NOT EXISTS watches(
  id INTEGER PRIMARY KEY, word TEXT, terms TEXT, at TEXT DEFAULT (datetime('now','localtime')));
CREATE TABLE IF NOT EXISTS hits(
  id INTEGER PRIMARY KEY, agency TEXT, year INTEGER, sec REAL, word TEXT, term TEXT, who TEXT DEFAULT '', name TEXT DEFAULT '', text TEXT,
  at TEXT DEFAULT (datetime('now','localtime')));
CREATE TABLE IF NOT EXISTS eyes(
  id INTEGER PRIMARY KEY, agency TEXT, year INTEGER, who TEXT, kind TEXT, quote TEXT, sec REAL, ok INTEGER,
  at TEXT DEFAULT (datetime('now','localtime')));
CREATE TABLE IF NOT EXISTS reports(
  id INTEGER PRIMARY KEY, agency TEXT, year INTEGER, body TEXT, at TEXT DEFAULT (datetime('now','localtime')), UNIQUE(agency, year));
CREATE TABLE IF NOT EXISTS hearings(
  id INTEGER PRIMARY KEY, agency TEXT, year INTEGER, video TEXT DEFAULT '', title TEXT DEFAULT '', committee TEXT DEFAULT '',
  part INTEGER DEFAULT 0, answers TEXT DEFAULT '{}', at TEXT DEFAULT (datetime('now','localtime')));
CREATE TABLE IF NOT EXISTS lines(
  id INTEGER PRIMARY KEY, hearing_id INTEGER REFERENCES hearings(id) ON DELETE CASCADE, sec REAL, who TEXT, name TEXT, text TEXT);
CREATE INDEX IF NOT EXISTS ix_lines ON lines(hearing_id, sec);
CREATE TABLE IF NOT EXISTS digests(
  id INTEGER PRIMARY KEY, hearing_id INTEGER REFERENCES hearings(id) ON DELETE CASCADE, at REAL, end_ REAL, who TEXT, text TEXT, said INTEGER DEFAULT 0, label TEXT DEFAULT '');
CREATE TABLE IF NOT EXISTS repeats(
  id INTEGER PRIMARY KEY, hearing_id INTEGER REFERENCES hearings(id) ON DELETE CASCADE, at REAL, who TEXT, org TEXT, text TEXT);
CREATE TABLE IF NOT EXISTS floor(
  id INTEGER PRIMARY KEY, agency TEXT, year INTEGER, committee TEXT DEFAULT '', kind TEXT, name TEXT DEFAULT '', at REAL, end_ REAL, sec REAL, memo TEXT DEFAULT '', marks TEXT DEFAULT '[]');
CREATE TABLE IF NOT EXISTS evals(
  id INTEGER PRIMARY KEY, model TEXT, body TEXT, at TEXT DEFAULT (datetime('now','localtime')));
CREATE INDEX IF NOT EXISTS ix_pairs ON pairs(agency, year);
"""


@contextmanager
def conn():
    config.STORAGE.mkdir(parents=True, exist_ok=True)
    c = sqlite3.connect(config.STORAGE / "tracker.db", timeout=30)
    c.row_factory = sqlite3.Row
    c.execute("PRAGMA foreign_keys=ON")
    try:
        yield c
        c.commit()
    except Exception:
        c.rollback()
        raise
    finally:
        c.close()


def init():
    with conn() as c:
        c.execute("PRAGMA journal_mode=WAL")
        c.executescript(SCHEMA)
        for table, col in (("docs", "kind TEXT DEFAULT 'minutes'"), ("tracks", "quote TEXT"), ("tracks", "ask TEXT"),
                           ("knowledge", "who TEXT DEFAULT ''"), ("knowledge", "note TEXT DEFAULT ''"),
                           ("notes", "words TEXT DEFAULT ''"), ("notes", "look TEXT DEFAULT ''"), ("notes", "used INTEGER DEFAULT 0"), ("notes", "source TEXT DEFAULT ''")):    # 예전 버전의 DB를 이어 씁니다
            if col.split()[0] not in [r["name"] for r in c.execute(f"PRAGMA table_info({table})")]:
                c.execute(f"ALTER TABLE {table} ADD COLUMN {col}")


def rows(sql, *a):
    with conn() as c:
        return [dict(r) for r in c.execute(sql, a)]


def one(sql, *a):
    r = rows(sql, *a)
    return r[0] if r else None


def run(sql, *a):
    with conn() as c:
        return c.execute(sql, a).lastrowid
