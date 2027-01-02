"""API 키 없이 예시 회의록으로 전체 흐름을 확인합니다."""
import json
import os
import re
import sys
import tempfile
import time
import unittest
from pathlib import Path

os.environ.update(STORAGE_DIR=tempfile.mkdtemp(), GEMINI_API_KEY="", OPENAI_API_KEY="", ACCESS_CODE="", AI_RELAY="off")
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import app  # noqa: E402
from core import config, db, live, parse, service, speaker  # noqa: E402

A = "가상기상원"


class Flow(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.c = app.app.test_client()
        cls.job = cls.wait(cls.c.post("/api/sample").json["job"])

    @classmethod
    def wait(cls, jid):
        while True:
            j = cls.c.get(f"/api/job/{jid}").json
            if j["state"] in ("done", "error"):
                return j
            time.sleep(0.1)

    def test_twice(self):
        """첫 화면의 장부: 두 해의 말은 원문 그대로이고, 올해 말은 그 시각에 정말 나옵니다."""
        d = self.c.get("/api/reel").json["twice"]
        src = {i["topic"]: i for i in json.loads((config.DATA / "real" / "kma.json").read_text(encoding="utf-8"))["items"]}
        self.assertEqual([bool(i["now"]) for i in d["items"]], [True] * 4 + [False] * 4)
        self.assertEqual(d["items"][0]["status"], "기한 미뤄짐")
        for i in d["items"]:
            self.assertIn(parse.flat(i["was"]["text"]), parse.flat(src[i["topic"]]["answer"]))
            if i["now"]:
                heard = "".join(x for s, who, _, x in service.lines() if who == "agency" and i["at"] <= s < i["at"] + 40)
                self.assertIn(parse.flat(i["now"]["text"]), parse.flat(heard))
                a, b = i["was"]["at"]                      # 작년 영상에서 틀 자리: 5초에서 15초 사이
                self.assertTrue(5 <= b - a <= 15)
                self.assertEqual(i["was"]["who"], i["now"]["who"])

    def test_near(self):
        """듣고 있는 국감이 없을 때 물으면, 넣어 둔 회의록에서 가까운 자리를 찾고 누르면 갈 시각을 돌려줍니다."""
        from core import config, llm, senior
        rows = service.near("슈퍼컴퓨터는 왜 늦어졌어요?")
        self.assertTrue(any("여섯 차례 유찰" in r[3] for r in rows)); self.assertLessEqual(len(rows), 64)
        self.assertEqual(service.near("??"), [])
        n = next(i for i, r in enumerate(rows) if "여섯 차례 유찰" in r[3]); keep = config.PROVIDER, llm.ask_json
        try:
            config.PROVIDER, old = "fake", senior.vectors.search
            senior.vectors.search = lambda *a, **k: []
            llm.ask_json = lambda *a, **k: {"answer": "여섯 차례 유찰됐다고 해요.", "cites": [], "heard": [n]}
            d = self.c.post("/api/senior/ask", json={"q": "슈퍼컴퓨터는 왜 늦어졌어요?", "agency": "기상청"}).json
            self.assertIn("유찰", d["answer"]); self.assertEqual(d["spots"][0]["at"], rows[n][0]); self.assertNotIn("video", d["spots"][0])
        finally:
            config.PROVIDER, llm.ask_json = keep
            senior.vectors.search = old

    def test_1_tracks(self):
        self.assertEqual(self.job["state"], "done", self.job["error"])
        got = {t["past"]["topic"]: t["status"] for t in service.result(A, 2026)["tracks"]}
        self.assertEqual(sorted(got.values()), sorted(["올해 침묵"] * 2 + ["같은 답변 반복"] * 2 + ["진전 있음"]))
        self.assertEqual(got["음성 안내"], "올해 침묵")

    def test_2_quotes_are_in_source(self):
        for p in db.rows("SELECT * FROM pairs"):
            self.assertTrue(parse.contains(p["answer"], p["quote"]))

    def test_3_human_edit_survives_reanalysis(self):
        t = service.result(A, 2026)["tracks"][0]
        self.assertEqual(self.c.post(f"/api/track/{t['id']}", json={"value": "미확인", "note": "확인 필요"}).status_code, 200)
        from core import agent
        agent.track(A, 2026)
        self.assertEqual(db.one("SELECT status FROM tracks WHERE past_id=?", t["past_id"])["status"], "미확인")

    def test_4_criteria_edit_applies(self):
        body = self.c.get("/api/knowledge/criteria").json["body"].replace("- 신호: 유념하겠습니다,", "- 신호: 만전을 기하겠습니다,")
        self.assertEqual(self.c.post("/api/knowledge/criteria", json={"body": body}).status_code, 200)
        r = self.c.post("/api/input", data={"text": "질의: 대책은?\n답변: 만전을 기하겠습니다.", "agency": "시험청", "year": "2026"}).json
        self.assertEqual(self.wait(r["job"])["state"], "done")
        self.assertEqual(service.result("시험청", 2026)["pairs"][0]["label"], "회피")

    def test_5_question_and_errors(self):
        self.assertTrue(self.c.post("/api/input", data={"text": "예보관 인력은 어떻게 됐나요?"}).json["cites"])
        self.assertEqual(self.c.post("/api/input", data={"text": "질의: 가나다\n답변: 검토하겠습니다."}).json["need"], ["agency", "year"])
        self.assertEqual(self.c.post("/api/input", data={"text": ""}).status_code, 422)

    def test_6_live(self):
        s = self.c.post("/api/live/start", json={"agency": A, "prev": 2025}).json
        hear = lambda t, who=None: self.c.post(f"/api/live/{s['sid']}/hear", json={"text": t, "who": who}).json
        ids = {p["topic"]: p["id"] for p in s["past"]}
        self.assertEqual(hear("오늘 날씨가 좋습니다")["type"], "talk")
        # 마침표도 없고 질의와 답변이 한 덩어리로 들려도 나눠서 판정합니다
        e = hear("예보관 교대근무 인력을 늘릴 계획이 있습니까 네 예산이 확보되면 검토 하겠습니다")
        self.assertEqual((e["label"], e["past_id"], e["status"]), ("조건부 검토", ids["예보관 인력 충원"], "같은 답변 반복"))
        self.assertEqual(hear("산간 지역 노후 관측장비 교체는 끝났습니까", "member")["past_id"], ids["노후 관측장비 148대"])
        self.assertEqual(hear("148대 가운데 131대를 교체했습니다", "agency")["status"], "진전 있음")
        self.assertEqual(self.c.post(f"/api/live/{s['sid']}/save", json={"year": 2025}).status_code, 422)
        r = self.c.post(f"/api/live/{s['sid']}/save", json={"year": 2027}).json
        self.assertEqual(self.wait(r["job"])["state"], "done")
        self.assertTrue(service.result(A, 2027)["clip"])

    def test_7_live_without_past(self):
        s = self.c.post("/api/live/start", json={"agency": "", "prev": 0}).json
        self.assertEqual(s["past"], [])
        e = self.c.post(f"/api/live/{s['sid']}/hear", json={"text": "대책이 있습니까 종합적으로 검토하겠습니다"}).json
        self.assertEqual((e["label"], e["status"]), ("조건부 검토", None))
        # 짧은 새 질문이 이어져도 앞 답변을 덮어쓰지 않습니다
        e = self.c.post(f"/api/live/{s['sid']}/hear", json={"text": "언제 교체합니까 내년까지 완료하겠습니다"}).json
        self.assertEqual((e["label"], e["seg"]), ("약속", 1))
        self.assertEqual(self.c.post(f"/api/live/{s['sid']}/save", json={"year": 2026}).status_code, 422)
        r = self.c.post(f"/api/live/{s['sid']}/save", json={"year": 2026, "agency": "새기관"}).json
        self.assertEqual(self.wait(r["job"])["state"], "done")

    def test_8_real_audit(self):
        """실제 기상청 국감: 영상의 어느 자리로 옮겨도 그 자리의 말이 작년 답변에 맞게 이어지는지 봅니다."""
        d = self.c.post("/api/real").json
        self.assertEqual(self.c.post("/api/real").status_code, 200)          # 두 번 눌러도 한 벌만 저장
        self.assertEqual(len(db.rows("SELECT id FROM docs WHERE kind='curated'")), 2)
        s = self.c.post("/api/live/start", json={"agency": d["agency"], "prev": d["prev"]}).json
        topic, got = {p["id"]: p["topic"] for p in s["past"]}, {}
        lines = self.c.get("/api/real/lines").json
        for at in d["spots"].values():
            self.c.post(f"/api/live/{s['sid']}/jump", json={"at": at})
            for t, who, _, line in (x for x in lines if at <= x[0] < at + 75):
                e = self.c.post(f"/api/live/{s['sid']}/hear", json={"text": line, "who": who, "at": t}).json
                if e["type"] == "answer" and e["status"]:
                    got[topic[e["past_id"]]] = e["status"]
        self.assertEqual(got, {"재생에너지 예측 정보 서비스": "진전 있음", "기상장비 국산화 지원": "같은 답변 반복", "슈퍼컴퓨터 6호기 도입": "같은 답변 반복", "날씨 유튜버 대책": "진전 있음"})
        text = re.sub(r"\([^)]*\)", "", (config.DATA / "real" / "kma_2026_1008.txt").read_text(encoding="utf-8"))
        text = parse.flat(re.sub("…+", "", text))
        self.assertTrue(all(parse.flat(re.sub(r"…+|\([^)]*\)", "", x[3]))[:16] in text for x in lines))     # 화면에 나오는 말은 모두 회의록에 있는 말입니다
        self.assertEqual([x[0] for x in lines], sorted(x[0] for x in lines))
        r = service.result("기상청", 2026)
        self.assertEqual([t["status"] for t in r["tracks"]].count("올해 침묵"), 4)
        from core import agent
        agent.track("기상청", 2026)                                            # 정리해 둔 판정은 덮어쓰지 않습니다
        self.assertEqual([t["status"] for t in service.result("기상청", 2026)["tracks"]], [t["status"] for t in r["tracks"]])

    def test_8b_check_while_watching(self):
        """보면서 누른 체크: 그 자리에서 판정이 고쳐지고, 같은 말에 다시 틀리지 않습니다."""
        self.c.post("/api/real")
        s = self.c.post("/api/live/start", json={"agency": "기상청", "prev": 2025}).json
        post = lambda path, **k: self.c.post(f"/api/live/{s['sid']}/{path}", json=k).json
        self.assertEqual(post("jump", at=7974.9)["type"], "topic")                            # 옮기자마자 작년 문제를 알아봅니다
        said = "그렇게 지원할 수 있는 방안을 강구하도록 하겠습니다."
        e = post("hear", text=said, who="agency", at=8013.0)
        self.assertEqual((e["label"], e["status"], e["at"]), ("조건부 검토", "같은 답변 반복", 8013.0))
        c = post("check", seg=e["seg"], at=8013.0, text=said, was=e["label"], label=e["label"], ok=True, year=2026)
        self.assertEqual((c["ok"], c["status"]), (1, "같은 답변 반복"))
        self.assertEqual(self.c.get("/api/evaluate").json["human"], {"ok": 1, "total": 1})
        c = post("check", id=c["id"], seg=e["seg"], at=8013.0, text=said, was=e["label"], label="약속", ok=False, year=2026)
        self.assertEqual((c["label_ai"], c["label"], c["status"]), ("조건부 검토", "약속", "진전 있음"))
        self.assertEqual(post("hear", text=said, who="agency", at=8013.0)["seg"], e["seg"])     # 되돌려 봐도 한 줄
        post("jump", at=20000)
        self.assertEqual(post("hear", text=said, who="agency", at=20100.0)["label"], "약속")    # 고쳐 준 대로 듣습니다
        from core import learn
        self.assertIn("→ 약속", learn.examples())                                               # AI에게도 본보기로 갑니다
        mine = post("check", at=8001.5, text="예산이 얼마입니까?", memo="숫자 확인", year=2026)
        self.assertEqual((mine["ok"], mine["memo"]), (None, "숫자 확인"))
        c = post("check", id=c["id"], seg=e["seg"], at=8013.0, text=said, was=e["label"], label="약속", ok=False, other=True, year=2026)
        self.assertEqual((c["past_id"], c["status"]), (None, None))                             # 작년과 다른 이야기라고 하면 견주지 않습니다
        self.assertIn("error", post("check", text="", year=2026))
        self.assertEqual(len(self.c.get("/api/result?agency=기상청&year=2026").json["checks"]), 2)
        self.assertEqual(post("hear", text="예산 확보에 노력하겠습니다", who="chair", at=1.0)["type"], "talk")
        self.c.post("/api/forget")
        self.assertEqual(learn.checks("기상청", 2026), [])

    def test_8c_monitor_report(self):
        """모니터 보고서: 누가 언제 얼마나 물었는지는 앱이, 평가는 사람이."""
        import io
        from openpyxl import load_workbook
        self.c.post("/api/real")
        d = self.c.get("/api/report?agency=기상청&year=2026").json
        self.assertEqual((len(d["members"]), d["present"]), (25, 25))                          # 출석한 25명 모두. 한자로 적힌 이름과 직접 물은 위원장도 찾습니다
        self.assertIn("이헌승 위원", [m["who"] for m in d["members"]])
        bs = d["blocks"]
        self.assertTrue(all(a["end"] <= b["at"] + 1 for a, b in zip(bs, bs[1:])))
        text = re.sub(r"\s", "", " ".join(x[3] for x in self.c.get("/api/real/lines").json))
        self.assertTrue(all(re.sub(r"\s", "", s["text"]) in text for m in d["members"] for s in m["says"]))      # 요지 대신 본인이 한 말만 보여 줍니다
        self.assertEqual((len(d["demands"]), [x["no"] for x in d["demands"] if x["hits"] == 0]), (15, [1, 9, 15]))
        self.assertTrue(d["demands"][7]["due"])
        body = dict(name="윤주해", feel="=1+1", scores={"박정 위원": ["5"]}, best=[dict(who="박정 위원", why="대안을 냄")])
        self.c.post("/api/report", json=dict(agency="기상청", year=2026, body=body))
        for a, b in ((100, 200), (195, 260), (900, 950)):
            self.c.post("/api/watched", json={"agency": "기상청", "year": 2026, "from": a, "to": b})
        mine = self.c.get("/api/report?agency=기상청&year=2026").json["mine"]
        self.assertEqual((mine["name"], mine["watched"]), ("윤주해", [[100, 260], [900, 950]]))
        self.c.post("/api/report", json=dict(agency="기상청", year=2026, body=dict(body, watched=[])))
        self.assertEqual(len(self.c.get("/api/report?agency=기상청&year=2026").json["mine"]["watched"]), 2)          # 적은 것을 저장해도 본 구간은 남습니다
        f = self.c.get("/api/report.xlsx?agency=기상청&year=2026")
        self.assertIn("1008", f.headers["Content-Disposition"])
        wb = load_workbook(io.BytesIO(f.data))
        self.assertEqual(len(wb.sheetnames), 6)
        cells = [c for w in wb for r in w.iter_rows() for c in r]
        self.assertFalse([c for c in cells if c.data_type == "f"])                            # 글이 계산식으로 바뀌지 않습니다
        blank = [r for r in wb["3 의원별 평가"].iter_rows(min_row=5, values_only=True) if r[0] != "박정"]
        self.assertTrue(all(not any(r[1:]) for r in blank))                                   # 앱은 점수를 채우지 않습니다
        self.assertIn("AI가", self.c.post("/api/report/gist", json=dict(agency="기상청", year=2026, who="박정 위원")).json["error"])
        self.c.post("/api/forget")
        self.assertEqual(self.c.get("/api/report?agency=기상청&year=2026").json["mine"], {})

    def test_9_senior(self):
        """옆자리 선배: 기록에 있는 것만 말하고, 남긴 한마디를 다음 해에 전합니다."""
        from core import config, llm, senior
        d = self.c.post("/api/real").json
        s = self.c.post("/api/live/start", json={"agency": "기상청", "prev": 2025}).json
        db.run("DELETE FROM notes")
        said = [self.c.post(f"/api/live/{s['sid']}/hear", json={"text": t}).json["say"] for t in ("국산화에 실패한 과제도 다시 봐야 합니다", "지원할 수 있는 방안을 강구하도록 하겠습니다")]
        self.assertIn("2025년에", said[0])
        self.assertIn("전주기 지원체계 수립 추진(’26.5.)", said[1])            # 기관이 낸 처리결과를 떠올립니다
        items = self.c.get(f"/api/live/{s['sid']}/todo?year=2026").json["items"]
        self.assertEqual([i["status"] for i in items], ["올해 침묵"] * 4 + ["같은 답변 반복", "기한 미뤄짐"])
        pid = next(i["past_id"] for i in items if "돌발가뭄" in i["topic"])
        self.assertEqual(self.c.post("/api/note", json={"agency": "기상청", "year": 2026, "past_id": pid, "text": " "}).status_code, 422)
        self.assertEqual(self.c.post("/api/note", json={"agency": "기상청", "year": 2026, "past_id": 0, "text": "꼭 확인"}).status_code, 422)
        nid = self.c.post("/api/note", json={"agency": "기상청", "year": 2026, "past_id": pid, "name": "윤주해", "text": "꼭 확인해 주세요"}).json["id"]
        h = self.c.get("/api/handover?agency=기상청&year=2026").json
        self.assertEqual((h["next"], h["notes"][0]["name"], h["notes"][0]["status"], h["memory"]["notes"]), (2027, "윤주해", "올해 침묵", 1))
        self.assertEqual(senior.memory("기상청", 2025)["notes"], 0)                 # 지난해 화면에는 올해 남긴 말이 없습니다
        past = {1: dict(id=1, year=2026, topic="돌발가뭄 대책", label="약속", asker="", due="", quote="", answer="")}
        self.assertIn("윤주해", senior.say(dict(type="topic", past_id=1), past, senior.notes("기상청", 2026)))      # 내년 국감 영상에서 전합니다
        a = self.c.post("/api/senior/ask", json={"q": "돌발가뭄은 어떻게 됐어요?", "agency": "기상청"}).json
        self.assertTrue(a["cites"] and a["notes"])
        self.assertIn("기억에 없어요", self.c.post("/api/senior/ask", json={"q": "대통령 선거 결과는?", "agency": "기상청"}).json["answer"])
        keep = config.PROVIDER, llm.ask_json                                      # AI가 지어낸 인용과 숫자는 버립니다
        try:
            config.PROVIDER = "fake"
            llm.ask_json = lambda *_: {"answer": "했다고 합니다", "cites": [{"id": pid, "quote": "이미 끝냈습니다"}]}
            db.run("DELETE FROM notes WHERE id=?", nid)
            old, senior.vectors.search = senior.vectors.search, lambda *a, **k: []
            self.assertIn("기억에 없어요", senior.ask("돌발가뭄은?", "기상청")["answer"])
            senior.vectors.search = old
            ts = db.rows("SELECT id FROM tracks WHERE agency='기상청' ORDER BY id LIMIT 2")
            db.run("UPDATE tracks SET ask='' WHERE agency='기상청'")
            llm.ask_json = lambda *_: {"items": [{"id": ts[0]["id"], "ask": "예산 999억 원은 어디에 썼습니까?"}, {"id": ts[1]["id"], "ask": "지원 방안은 언제까지 나옵니까?"}]}
            senior.write_questions("기상청", 2026)
            self.assertEqual([t["ask"] for t in db.rows("SELECT ask FROM tracks WHERE agency='기상청' ORDER BY id LIMIT 2")], ["", "지원 방안은 언제까지 나옵니까?"])
        finally:
            config.PROVIDER, llm.ask_json = keep


    def test_stand(self):
        """증인석: 기한이 나올 때까지 되묻고, AI가 지어낸 숫자나 인용으로는 되묻지 않습니다."""
        from core import llm, stand
        d = self.c.get("/api/stand").json
        real = [i["topic"] for i in service.twice()["items"]]
        self.assertTrue(len(d["scenes"]) == 4 and all(s["topic"] in real for s in d["scenes"]))
        s = next(s for s in d["scenes"] if "돌발가뭄" in s["topic"])
        go = lambda text, turn=1, **k: self.c.post("/api/stand", json=dict(topic=s["topic"], question=s["call"], text=text, turn=turn, **k)).json
        self.assertEqual([go(t)["label"] for t in ("종합적으로 검토하겠습니다", "내년 6월까지 시작하겠습니다", "위원님 말씀에 공감합니다")], ["조건부 검토", "약속", "회피"])
        self.assertEqual([(go("검토하겠습니다", n)["done"], go("올해 안에 하겠습니다", n)["done"]) for n in (1, 3)], [(False, True), (True, True)])
        self.assertEqual(self.c.post("/api/stand", json={"quick": 1, "text": "내년 상반기에 도입하겠습니다"}).json["due"], "내년 상반기")
        self.assertEqual(self.c.post("/api/stand", json={"text": ""}).status_code, 422)
        keep = config.PROVIDER, llm.ask_json
        try:
            config.PROVIDER = "fake"
            ask = lambda say, **k: setattr(llm, "ask_json", lambda *_, **__: dict(dict(label="조건부 검토", quote="검토하겠습니다", due="2031년", reason="", move="기한 묻기", say=say), **k)) or go("종합적으로 검토하겠습니다")
            fixed = stand._text()["press"]["조건부 검토"]
            self.assertEqual(ask("예산 999억 원은 어디에 썼습니까?")["say"], fixed)
            self.assertEqual(ask("작년에 “이미 다 끝냈습니다”라고 하셨지요?")["say"], fixed)
            r = ask("2025년에 “시범운영을 공식적으로” 하신다고 했습니다. 언제 시작합니까?")
            self.assertTrue(r["ai"] and r["say"].startswith("2025년") and not r["due"])
            self.assertEqual(ask("언제 합니까?", label="최고")["say"], fixed)
        finally:
            config.PROVIDER, llm.ask_json = keep

    def test_a_learns_from_note(self):
        """남긴 한마디가 선배의 보는 눈이 됩니다. 배우기 전에는 지나친 말을 배운 뒤에는 짚습니다."""
        self.c.post("/api/real")
        db.run("DELETE FROM notes")
        line = "그 부분은 만전을 다해 강구하겠습니다"
        s = self.c.post("/api/live/start", json={"agency": "기상청", "prev": 2025}).json
        hear = lambda t, who=None: self.c.post(f"/api/live/{s['sid']}/hear", json={"text": t, "who": who}).json["taught"]
        self.assertEqual(hear(line), "")
        n = self.c.post("/api/note", json={"agency": "기상청", "year": 2026, "past_id": 0, "anywhere": True, "name": "주해", "text": "강구하겠다고 하면 꼭 언제까지인지 물어보세요"}).json
        self.assertEqual((n["words"], n["look"]), ("강구", "기한"))
        self.assertIn("언제까지인지가 나오지 않았어요", hear(line))
        self.assertIn("‘내년’", hear("지원 방안은 내년 상반기에 나오도록 강구하겠습니다"))
        self.assertEqual(hear("대책을 강구해야 하지 않겠습니까"), "")                     # 의원의 질문에는 반응하지 않습니다
        self.assertEqual(hear("대책을 강구하겠다고 했습니다", "member"), "")
        again = self.c.post("/api/live/start", json={"agency": "기상청", "prev": 2025, "name": "주해"}).json
        self.assertEqual(again["thanks"], {"notes": 1, "used": 2})
        self.assertEqual(self.c.post(f"/api/note/{n['id']}", json={"words": "만전, 최선", "look": "담당"}).json["words"], "만전, 최선")      # 사람이 고칩니다
        h = self.c.post("/api/hint", json={"agency": "기상청", "text": line}).json
        self.assertTrue(h["taught"] and "누가 하는지가" in h["after"] and h["before"] != h["after"])
        self.assertEqual(db.one("SELECT used FROM notes")["used"], 2)                        # 시험해 보기는 세지 않습니다

    def test_b_knows_me(self):
        self.c.post("/api/real")
        r = self.c.post("/api/input", data={"text": "처음 왔고 재난 문제가 궁금해요", "base": "|0"}).json
        self.assertEqual((r["kind"], r["me"]["first"], len(r["me"]["likes"])), ("hello", True, 2))
        self.assertEqual(self.c.post("/api/input", data={"text": "처음 왔고 재난 문제가 궁금해요", "base": "기상청|2026"}).json["me"], r["me"])
        s = self.c.post("/api/live/start", json={"agency": "기상청", "prev": 2025, "me": r["me"]["line"]}).json
        self.assertEqual(s["me"]["likes"], r["me"]["likes"])
        hear = lambda: self.c.post(f"/api/live/{s['sid']}/hear", json={"text": "돌발가뭄이 걱정입니다"}).json["gloss"]
        self.assertEqual(hear()["word"], "돌발가뭄")
        self.assertIsNone(hear())                                                              # 한 번만 풀어 줍니다
        say = lambda t: self.c.post("/api/input", data={"text": t}).json
        self.assertTrue(say("돌발가뭄이 어떻게 됐는지 궁금해요")["cites"])
        self.assertEqual(len(say("재난")["me"]["likes"]), 2)                                 # 한 낱말만 적어도 알아듣습니다
        self.assertIn("옆자리 선배", say("안녕하세요")["answer"])
        r = say("법사위 김태규 의원 궁금해요")                                                   # 예시 국감에 없는 의원은 올해 질의한 자리를 보여 줍니다
        self.assertEqual((r["kind"], r["name"], r["q"]), ("turns", "김태규", "법사위 김태규 의원"))
        r = say("법사위 공길동 의원 궁금해요")                                                        # 아무 데도 없는 의원은 유튜브에서 찾습니다
        self.assertEqual(r["kind"], "search")
        self.assertIn("공길동 의원이 나오는 영상을 유튜브에서", r["say"])
        r = say("나경원 의원 궁금해요")
        self.assertTrue("질의했어요" in r["answer"] and r["spots"])
        self.assertEqual((say("양자컴퓨터가 궁금해요")["kind"], say("양자컴퓨터가 궁금해요")["q"]), ("search", "양자컴퓨터"))
        self.assertEqual(say("저는 대학생이에요")["kind"], "hello")
        self.assertEqual(say("점심 메뉴 추천")["kind"], "search")                          # 모르는 말에도 무엇을 할 수 있는지 답합니다

    def test_c_memo_and_scores(self):
        from core import config, evaluate, llm
        r = self.c.post("/api/memo", data={"text": "1. 돌발가뭄은 강릉과 같이 보기\n- 노력하겠다고 하면 숫자를 받기"}).json
        self.assertEqual([bool(i["past_id"]) for i in r["items"]], [True, False])
        png = lambda: {"file": (__import__("io").BytesIO(b"\x89PNG\r\n" + b"0" * 50), "memo.png")}
        self.assertIn("AI가", self.c.post("/api/memo", data=png()).json["error"])
        self.assertEqual(self.wait(self.c.post("/api/evaluate").json["job"])["state"], "done")
        got = self.c.get("/api/evaluate").json["result"]
        self.assertTrue(all(p["ai"] is None for p in got["parts"]))                          # 재지 않은 것은 비워 둡니다
        keep, seen = (config.PROVIDER, llm.ask_json), []
        try:
            config.PROVIDER = "fake"
            llm.ask_json = lambda s, u, **k: seen.append(u) or {"items": [{"text": "담당자 □□ 확인", "sure": True, "past_id": 99999}]}
            i = self.c.post("/api/memo", data=png()).json["items"][0]
            self.assertEqual((i["sure"], i["past_id"]), (False, 0))                          # 안 보이는 글자는 사람에게 묻고, 없는 번호는 버립니다
            self.assertTrue(seen[0][1]["image_url"]["url"].startswith("data:image/png;base64,"))
            llm.ask_json = lambda s, u, **k: {"words": ["강구", "방안을 찾", "하겠습니다", 3], "look": "기한"}
            n = self.c.post("/api/note", json={"agency": "기상청", "year": 2026, "anywhere": True, "text": "강구하겠다고 하면 언제인지 묻기"}).json
            self.assertEqual(n["words"], "강구, 방안을 찾")                                    # 어디서나 나오는 말은 빼고 배웁니다
        finally:
            config.PROVIDER, llm.ask_json = keep
            db.run("DELETE FROM notes")


    def test_d_agent_searches_full_minutes(self):
        """'없다'고 말하기 전에 회의록 전체를 다시 뒤집니다. 한 번만 찾고 끝내려 하면 검증 에이전트가 돌려보냅니다."""
        from types import SimpleNamespace as N
        from core import config, llm
        self.c.post("/api/real")
        pid = db.one("SELECT p.id FROM pairs p JOIN tracks t ON t.past_id=p.id WHERE p.topic LIKE '돌발가뭄%'")["id"]
        def go():
            j = self.c.post(f"/api/agent/{pid}").json["job"]
            while True:
                r = self.c.get(f"/api/job/{j}").json
                if r["state"] != "run":
                    return r
                time.sleep(0.05)
        r = go()
        self.assertEqual((r["state"], r["result"]["status"]), ("done", "미확인"))                    # 키가 없으면 단정하지 않습니다
        self.assertNotIn("전체", " ".join(d["agency"] for d in self.c.get("/api/state").json["docs"]))
        self.assertEqual(len(self.c.post("/api/senior/ask", json={"q": "돌발가뭄은 어떻게 됐어요?"}).json["cites"]), 1)
        say = lambda name, args: N(tool_calls=[N(id="1", function=N(name=name, arguments=args))], content="", model_dump=lambda **k: {"role": "assistant"})
        end = '{"status":"올해 침묵","now_id":0,"quote":"","reason":"없음"}'
        steps = iter([say("finish", end), say("search", '{"query":"강릉 가뭄 대응"}'), say("finish", end)])
        keep = config.PROVIDER, llm.call, llm.ask_json
        try:
            config.PROVIDER, llm.call, llm.ask_json = "fake", lambda *a, **k: next(steps), lambda *a, **k: {"found": 0, "same_issue": False}
            r = go()
        finally:
            config.PROVIDER, llm.call, llm.ask_json = keep
        self.assertEqual(r["result"]["status"], "올해 침묵")
        text = [f"{x['who']} {x['text']}" for x in r["log"]]
        self.assertTrue(any("돌려보냄" in t for t in text) and any("강릉 가뭄 대응" in t for t in text), text)
        self.assertEqual(db.one("SELECT status FROM tracks WHERE past_id=?", pid)["status"], "올해 침묵")
        self.assertEqual(self.c.post(f"/api/ask/{pid}", json={"year": 2026, "text": "돌발가뭄 시범운영은 어느 부서가 맡았습니까?"}).status_code, 200)      # 사람이 고친 질문이 다음 해로 갑니다
        self.c.post("/api/note", json={"agency": "기상청", "year": 2026, "past_id": pid, "text": "꼭 확인해 주세요"})
        self.assertIn("어느 부서", self.c.get("/api/handover?agency=기상청&year=2026").json["notes"][0]["ask"])
        self.c.post("/api/forget")                                                            # 발표 전에 연습 기록 지우기
        self.assertEqual(db.rows("SELECT * FROM notes"), [])
        self.assertNotIn("어느 부서", db.one("SELECT ask FROM tracks WHERE past_id=?", pid)["ask"])

    def test_e_word_file_and_numbers(self):
        import io, zipfile
        from core import config, llm, senior
        w = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
        z = io.BytesIO()
        with zipfile.ZipFile(z, "w") as f:
            f.writestr("word/document.xml", f"<w:document {w}><w:body><w:p><w:r><w:t>질의: 대책은?</w:t></w:r></w:p><w:p><w:r><w:t>답변: 검토하겠</w:t></w:r><w:r><w:t>습니다.</w:t></w:r></w:p></w:body></w:document>")
        self.assertEqual(parse.read_file("a.docx", z.getvalue()), "질의: 대책은?\n답변: 검토하겠습니다.")
        self.assertIn("워드로 저장", self.c.post("/api/input", data={"file": (io.BytesIO(b"x"), "a.hwp")}).json["error"])
        self.c.post("/api/real")
        p = db.one("SELECT * FROM pairs WHERE agency='기상청' AND topic LIKE '돌발가뭄%'")
        keep = config.PROVIDER, llm.ask_json
        try:
            config.PROVIDER, old = "fake", senior.vectors.search
            senior.vectors.search = lambda *a, **k: []
            llm.ask_json = lambda *a, **k: {"answer": "예산 777억 원으로 한다고 했어요.", "cites": [{"id": p["id"], "quote": p["quote"]}]}
            self.assertNotIn("777", senior.ask("돌발가뭄은?", "기상청")["answer"])                       # 기록에 없는 숫자는 말하지 않습니다
        finally:
            config.PROVIDER, llm.ask_json = keep
            senior.vectors.search = old

    def test_f_find_videos(self):
        """'2026년 기재위 국감'처럼 적으면 영상 목록이 나옵니다."""
        ask = lambda t: self.c.post("/api/input", data={"text": t}).json
        r = ask("2026년 기재위 국감")
        self.assertEqual((r["kind"], r["com"], {i["year"] for i in r["items"]}), ("videos", "재경", {2026}))
        self.assertIn("재정경제기획위원회", r["note"])
        self.assertTrue(all("국세청" in i["org"] for i in ask("올해 국세청 국감")["items"]))
        self.assertEqual([i["video"] for i in ask("2026년 10월 13일 복지위 2부")["items"]], ["R1iOmt5zmd8"])
        self.assertEqual(ask("2031년 법사위 국감")["total"], 0)
        for t in ("예보관 인력은 어떻게 됐나요?", "안녕하세요", "법사위 김태규 의원 궁금해요", "종합적으로 검토하겠습니다"):
            self.assertNotEqual(ask(t)["kind"], "videos", t)
        from core import hearing, videos
        ids = [v["video"] for v in videos.every()]
        self.assertEqual(len(ids), len(set(ids)))
        self.assertTrue(all(hearing.guess(v["title"])["committee"] and hearing.guess(v["title"])["year"] == v["year"] for v in videos.every()))

    def test_g_turns(self):
        """국회방송 시각표: 의원을 골라 그 질의부터 듣고, 이름이 안 들리면 시각표의 차례로 적습니다."""
        from core import hearing, turns
        ask = lambda t: self.c.post("/api/input", data={"text": t}).json
        r = ask("박지원 의원 법무부")
        self.assertEqual((r["kind"], r["name"]), ("turns", "박지원"))
        self.assertTrue(r["total"] >= 2 and all("법무부" in i["org"] for i in r["items"]))
        self.assertIsNone(turns.find("박지원 의원이 뭐라고 했어?"))
        self.assertIn("법무부", self.c.post("/api/hearing/look", json={"video": "4U2cu4jNxDc"}).json["title"])      # 주소만 있어도 목록에서 제목을 찾습니다
        self.assertEqual(ask("2026년 기재위 국감")["kind"], "videos")
        d = self.c.post("/api/hearing/look", json={"video": "4U2cu4jNxDc", "title": "1부 - 2026년 국정감사 법사위 - 법무부·법제처 등 종합감사"}).json
        self.assertEqual((d["start"], d["turns"][0]["name"], d["turns"][0]["at"]), (2069, "이성윤", 2642))
        self.assertEqual([t["turn"] for t in d["turns"] if t["name"] == "박지원"], [1, 2])
        self.assertTrue(all(t["end"] - t["at"] <= turns.MAX for t in d["turns"]))                      # 정회가 낀 자리를 한 사람이 몇 시간 질의한 것으로 적지 않습니다
        new = self.c.post("/api/hearing/look", json={"video": "aaaaaaaaaaa", "title": "새 영상", "marks": [[0, "새 영상"], [100, "시작"], [200, "홍길동 위원 질의"], [500, "국회의원 선서"], ["x", 1]]}).json
        self.assertEqual(([t["name"] for t in new["turns"]], new["start"], new["listed"]), (["홍길동"], 100, False))
        s = type("S", (), dict(rows=[], hid=0, turns=d["turns"]))()
        who = lambda at: hearing.put(s, [dict(who="member", name="", text="왜 아직도 안 했습니까")], at, 5)[0][2]
        self.assertEqual((who(16900), who(17600)), ("박지원 위원", "김용민 위원"))
        self.assertEqual(hearing.put(s, [dict(who="member", name="조배숙 위원", text="제가 묻겠습니다")], 16950, 5)[0][2], "조배숙 위원")      # 화면이나 말에 나온 이름이 먼저입니다
        self.assertEqual(hearing.put(s, [dict(who="agency", name="", text="검토하겠습니다")], 16960, 5)[0][2], "")

    def test_g_people(self):
        """국회의원 명단: 대정부질문처럼 위원회가 없는 생중계에서도 누구인지 압니다."""
        from core import people
        l = self.c.get("/api/people").json["people"]
        self.assertEqual((len(l), len([p for p in l if p["name"] == "박지원"])), (299, 2))
        one = next(p for p in l if p["name"] == "한지아")
        self.assertTrue(one["party"] == "국민의힘" and one["n"] >= 10 and "보건복지부" in one["orgs"])
        orgs = {o for p in l for o in p["orgs"]}
        self.assertFalse([o for o in orgs if len(o) < 3 or o.endswith(" 등") or o in ("서울고", "성평")], orgs)
        self.assertEqual([people.fix(n) for n in ("정일령", "김철수", "한지아")], ["정일영", "김철수", "한지아"])

    def test_g_live_board(self):
        """생중계: 위원회 의원 명단, 질의가 끝나면 한 줄 요지, 방송이 끝난 뒤 놓친 의원."""
        from unittest import mock
        from core import config, digest, hearing, llm, turns
        team = turns.roster("법제사법위원회")
        self.assertTrue(15 <= len(team) <= 22 and "박지원" in team and "박수민" not in team)
        self.assertTrue(len(turns.roster("외교통일위원회")) >= 15)
        self.assertEqual(turns.roster(""), ())
        r = self.c.post("/api/live/start", json={"hearing": True, "agency": "시험부", "year": 2026, "video": "bbbbbbbbbbb", "title": "[국회방송 생중계] 2026년 국정감사 법사위 - 시험부", "committee": "법제사법위원회"}).json
        self.assertEqual((r["roster"], r["digests"]), (list(team), []))
        put = lambda at, *rows: self.c.post(f"/api/live/{r['sid']}/put", json={"at": at, "sec": 20, "raw": [dict(who=a, name=n, text=t) for a, n, t in rows]})
        put(0, ("chair", "위원장", "다음은 박지원 위원님 질의해 주십시오"), ("member", "박지원 위원", "상담 예산 120억 원 가운데 절반도 쓰지 못했습니다 창구를 합칠 것을 제안합니다"))
        put(20, ("agency", "시험부장관", "올해 12월까지 창구를 합치겠습니다"))
        go = lambda: self.c.post(f"/api/live/{r['sid']}/digest", json={"from": 0, "to": 40}).json["item"]
        say = lambda text, quote: mock.patch.object(llm, "ask_json", return_value=dict(text=text, quote=quote))
        with mock.patch.object(config, "PROVIDER", "x"):
            with say("예산 120억 원을 절반도 못 썼다고 지적함", "절반도 쓰지 못했습니다"):
                d = go()
                self.assertEqual((d["who"], d["said"], d["text"]), ("박지원 위원", False, "예산 120억 원을 절반도 못 썼다고 지적함"))
            for bad in (("예산 300억 원을 못 썼다고 지적함", "절반도 쓰지 못했습니다"), ("예산을 지적함", "지어낸 말입니다")):           # 숫자나 근거가 원문에 없으면 의원이 한 말을 그대로
                with say(*bad):
                    d = go()
                    self.assertTrue(d["said"] and "120억" in d["text"])
        put(200, ("chair", "위원장", "다음은 김용민 위원님 질의해 주십시오"), ("member", "김용빈 위원", "상담 창구가 아직도 나뉘어 있습니다 예산을 절반도 못 쓴 까닭이 무엇인지 그리고 언제 합칠 것인지 구체적으로 말씀해 주시기 바랍니다"))
        self.assertEqual(hearing.lines("시험부", 2026)[-1][2], "김용민 위원")                                     # 낱자 하나가 틀린 이름은 명단을 보고 고칩니다
        same = lambda no, quote: mock.patch.object(llm, "ask_json", return_value=dict(no=no, quote=quote))
        ask = lambda a, z: self.c.post(f"/api/live/{r['sid']}/again", json={"from": a, "to": z}).json["item"]
        with mock.patch.object(config, "PROVIDER", "x"):
            with same(1, "예산을 절반도 못 쓴 까닭이 무엇인지"):
                self.assertEqual((ask(200, 220)["kind"], ask(200, 220)["who"]), ("today", "박지원 위원"))                 # 앞에서 나온 문제
                self.assertIsNone(ask(0, 20))                                                                    # 견줄 것이 없으면 묻지 않습니다
            for bad in ((0, ""), (9, "예산을 절반도 못 쓴 까닭이 무엇인지"), (1, "지어낸 말입니다")):
                with same(*bad):
                    self.assertIsNone(ask(200, 220))
        rep = self.c.get("/api/report?agency=시험부&year=2026").json
        self.assertEqual((len(rep["digests"]), rep["left"]), (1, []))
        left = self.c.post("/api/report/left", json={"agency": "시험부", "year": 2026, "marks": {"bbbbbbbbbbb": [[0, "x"], [100, "박지원 위원 질의"], [500, "주진우 위원 질의"]]}}).json["left"]
        self.assertEqual([t["name"] for t in left], ["주진우"])
        self.c.delete("/api/hearing?agency=시험부&year=2026")
        from core import db
        self.assertEqual(db.rows("SELECT * FROM digests"), [])                                         # 받아 적은 글을 지우면 요지도 지워집니다

    def test_g_floor(self):
        """국감장에서 눌러 적은 것만으로 보고서와 엑셀이 나오고, 자리 비움은 본 것만 적습니다."""
        import io
        from openpyxl import load_workbook
        from core import db, floor, pack, turns
        teams = {t["com"]: t["names"] for t in self.c.get("/api/floor").json["teams"]}
        self.assertEqual(teams["법사"], list(turns.roster("법사위")))
        self.assertNotIn("기재", teams)
        t0 = 1791250920.0                                                                   # 2026년 10월 6일 오전 10:42
        put = lambda **b: self.c.post("/api/floor", json=dict(agency="눌러부", year=2026, committee="법사위") | b)
        a = put(kind="ask", name="박지원", at=t0, end=t0 + 420, memo="예산 집행이 늦은 까닭", marks=["예산 지적"]).json["id"]
        put(kind="ask", name="김용민", at=t0 + 420, end=t0 + 800)
        put(kind="reply", name="박지원", at=t0 + 300, marks=["조건부 검토"])
        g = put(kind="away", name="주진우", at=t0 + 60).json["id"]
        put(kind="here", name="손솔", at=t0 + 10)
        self.assertEqual(put(kind="ask", name="", at=t0).status_code, 422)
        put(id=g, kind="away", name="주진우", at=t0 + 60, end=t0 + 840)
        r = self.c.get("/api/report?agency=눌러부&year=2026").json
        self.assertEqual([(m["who"], m["total"]) for m in r["members"]], [("박지원 위원", 420), ("김용민 위원", 380)])
        self.assertEqual((r["blocks"][0]["clock"], r["date"], r["answers"][0]["label"], r["answers"][0]["who"]), (floor.clock(t0), "2026년 10월 6일", "조건부 검토", "박지원 위원"))
        self.assertIn("예산 집행이 늦은 까닭 [예산 지적]", r["members"][0]["says"][0]["text"])
        seat = r["seats"]["rows"][0]
        self.assertEqual((seat["name"], seat["total"], seat["away"][0]["back"]), ("주진우", 780, floor.clock(t0 + 840)))
        self.assertTrue("곽규택" in r["seats"]["unseen"] and "손솔" not in r["seats"]["unseen"])
        self.assertTrue(any(h["agency"] == "눌러부" for h in self.c.get("/api/state").json["hearings"]))
        book = load_workbook(io.BytesIO(self.c.get("/api/report.xlsx?agency=눌러부&year=2026").data))
        cells = [str(c.value) for row in book.worksheets[0].iter_rows() for c in row if c.value]
        self.assertTrue(any("주진우" in c for c in cells) and any("오전" in c for c in cells))
        self.assertEqual(len(pack.dump()["floor"]), 5)
        put(kind="ask", name="박은정", at=t0 + 20 * 86400)                                       # 같은 기관의 종합감사: 날짜를 붙이고, 끝을 안 누른 것이 며칠로 늘지 않습니다
        two = self.c.get("/api/report?agency=눌러부&year=2026").json
        self.assertEqual((two["date"], two["blocks"][0]["clock"]), ("2026년 10월 6일, 2026년 10월 26일", "10/6 " + floor.clock(t0)))
        self.assertLess(max(b["end"] - b["at"] for b in two["blocks"]), 900)
        self.c.delete(f"/api/floor/{a}")
        self.assertEqual(len(floor.rows("눌러부", 2026)), 5)
        self.c.delete("/api/hearing?agency=눌러부&year=2026")
        self.assertEqual(db.rows("SELECT * FROM floor"), [])

    def test_g_turns_left(self):
        """한 사람만 들은 국감의 보고서에는 아직 듣지 않은 의원이 남습니다."""
        from core import turns
        left = turns.left([dict(video="4U2cu4jNxDc", title="")], {"박지원 위원"})
        self.assertTrue(len(left) >= 15 and "박지원" not in {t["name"] for t in left})

    def test_g_other_videos(self):
        """국감이 아닌 회의와 뉴스: 유튜브에서 찾고, 진행자의 말도 받아 적습니다."""
        from unittest import mock
        from core import hearing, llm
        ask = lambda t: self.c.post("/api/input", data={"text": t}).json
        self.assertEqual((ask("무제한토론")["kind"], ask("경제부총리 청문회")["kind"], ask("돌발가뭄")["kind"] != "search"), ("search", "search", True))
        g = hearing.guess("[국회방송 생중계] 5부 - 지방세기본법 무제한토론 - 제440회 국회(임시회) 제3차 본회의 (26.12.30.)")
        self.assertEqual((g["kind"], g["agency"], g["year"]), ("본회의", "12월 30일 본회의", 2026))
        for t, k in (("뉴스특보 / YTN", "영상"), ("2026년 국정감사 법사위", "국정감사"), ("[LIVE] 환경부 장관 후보자 인사청문회", "인사청문회"), ("", "국정감사")):
            self.assertEqual(hearing.kind_of(t), k)
        s = self.c.post("/api/live/start", json={"hearing": True, "agency": "YTN", "year": 2026, "video": "abcdefghijz", "title": "뉴스특보 / YTN"}).json
        self.assertEqual(s["kind"], "영상")
        with mock.patch.object(hearing, "can_hear", return_value=True), mock.patch.object(llm, "ask_json", return_value=dict(lines=[dict(who="other", name="진행자", text="정부가 대책을 검토하겠다고 밝혔습니다.")])):
            r = self.c.post(f"/api/live/{s['sid']}/listen", json={"audio": "AAAA", "image": "", "at": 5, "sec": 8}).json
        self.assertEqual([(x["who"], x["name"], x["type"]) for x in r["lines"]], [("other", "진행자", "talk")])      # 기자가 옮긴 말은 기관의 답변으로 보지 않습니다
        d = self.c.get("/api/report?agency=YTN&year=2026").json
        self.assertEqual((d["heard"], d["kind"]), (True, "영상"))
        self.assertEqual(self.c.get("/api/report.xlsx?agency=YTN&year=2026").status_code, 200)
        self.c.delete("/api/hearing?agency=YTN&year=2026")

    def test_who_and_what(self):
        """답이 닮은 것만으로 같다고 하지 않습니다: 질문이 이어지는지, 답한 사람이 바뀌었는지 함께 봅니다."""
        from core import live, parse, senior, service
        self.assertEqual(parse.changed("기상청장 이미선", "기상청장 이미선"), "")
        self.assertIn("기상청장 홍길동", parse.changed("기상청장 이미선", "기상청장 홍길동"))
        self.assertIn("예보국장 홍길동", parse.changed("기상청장 이미선", "홍길동 예보국장"))
        for who in ("", None, "기관", "영상 속 기관", "기상청장"):                      # 이름을 모르면 바뀌었다고 하지 않습니다
            self.assertEqual(parse.changed("기상청장 이미선", who), "")
        items = service.twice()["items"]
        self.assertEqual({i["topic"]: i["link"] for i in items if i["now"]}["기상장비 국산화 지원"], "다른 질문")
        self.assertTrue(all(i["was"]["q"] and i["now"]["q"] and i["link"] for i in items if i["now"]))
        self.c.post("/api/real")
        s = live.start("기상청", 2025)
        s.hear("날씨 유튜버 대책은 어떻게 됐습니까", "member", 1, "홍길동 위원")
        ev = s.hear("날씨 유튜버를 제도권 안으로 들어오게 하는 방안을 검토하겠습니다", "agency", 5, "기상청장 홍길동")
        self.assertEqual((ev["type"], ev["same_q"]), ("answer", None))
        self.assertIn("이어받았는지", senior.say(ev, s.by))
        self.assertNotIn("이 말, 2025년에도 했어요", senior.say(dict(ev, changed="", same_q=False), s.by))
        ask = senior.question(s.by[ev["past_id"]], ev["status"], ev["changed"])
        self.assertIn("기상청장 이미선이 ", ask)
        self.assertIn("이어받아", ask)

    def test_eyes(self):
        """질의를 보는 눈: 근거는 원문 그대로이고, 원문에 없는 말은 버리고, 사람이 아니라고 한 것은 보고서에서 뺍니다."""
        from core import config, eyes, llm, service
        from core.parse import flat
        self.c.post("/api/real")
        names, whole = [k["name"] for k in eyes.kinds()], {}
        self.assertEqual(len(names), 5)
        for r in service.lines():
            whole[r[2]] = whole.get(r[2], "") + flat(r[3])
        for i in eyes.ready()["items"]:                                      # 미리 찾아 둔 것도 원문과 같아야 합니다
            self.assertIn(i["kind"], names)
            self.assertIn(flat(i["quote"]), whole[i["who"]], i)
        for r in eyes.practice()["rounds"]:
            self.assertIn(flat(r["text"]), whole[r["who"]])
            self.assertIn(r["mark"], r["text"])
            self.assertIn(r["right"], eyes.practice()["answers"] if r.get("answer") else names)
        self.assertEqual(eyes.place([(1, "그러니까"), (2, "다시 투자해야 합니다."), (9, "감사합니다")], "그러니까 다시 투자해야 합니다."), 1)
        self.assertEqual(eyes.place([(1, "그러니까"), (2, "다시 투자해야 합니다.")], "없는 말입니다 정말로"), None)
        was, ask, config.PROVIDER = config.PROVIDER, llm.ask_json, "openai"
        try:
            llm.ask_json = lambda *a, **k: {"items": [{"kind": "대안 제시", "quote": "실패한 과제에 대해서도 이런 투자가 이루어질 필요가 있다"}, {"kind": "예산 지적", "quote": "예산 천억 원을 낭비했습니다 책임지세요"}, {"kind": "점수", "quote": "실패한 과제에 대해서도 이런 투자가"}]}
            got = self.c.post("/api/eyes", json={"agency": "기상청", "year": 2026, "who": "박정 위원"}).json["items"]
        finally:
            config.PROVIDER, llm.ask_json = was, ask
        self.assertEqual([i["kind"] for i in got], ["대안 제시"])
        self.assertAlmostEqual(got[0]["sec"], 7991.9)
        self.c.post(f"/api/eyes/{got[0]['id']}", json={"ok": False})
        d = self.c.get("/api/report?agency=기상청&year=2026").json
        self.assertEqual(next(e["ok"] for e in d["eyes"] if e["id"] == got[0]["id"]), 0)
        self.assertEqual(d["scores"][1], "대안을 냈는가")                       # 다섯 가지의 차례가 평가 칸의 차례와 같습니다
        self.assertEqual(self.c.get("/api/reel").json["front"]["turns"], 52)

    def test_z_any_hearing(self):
        """예시가 아닌 국감: 제목에서 기관을 알아보고, 받아 적은 말로 판정하고, 보고서까지 만듭니다."""
        from unittest import mock
        from core import hearing, llm, report
        g = hearing.guess("[국회방송 생중계] 2부 - 2026년 국정감사 복지위 - 식품의약품안전처 등 (26.10.13.)")
        self.assertEqual((g["agency"], g["committee"], g["year"], g["date"]), ("식품의약품안전처", "보건복지위원회", 2026, "2026년 10월 13일"))
        self.assertEqual(hearing.guess("[LIVE] 2026 국회 보건복지위원회 국정감사(식약처 등)")["agency"], "식품의약품안전처")
        self.assertEqual(self.c.post("/api/live/start", json={"hearing": True, "agency": "", "year": 2026}).status_code, 422)
        with mock.patch.object(hearing, "title_of", return_value=""):
            s = self.c.post("/api/live/start", json={"hearing": True, "agency": "식약처", "year": 2026, "video": "abcdefghijk", "title": "2부 국정감사 (26.10.13.)"}).json
        self.assertEqual((s["agency"], s["part"]), ("식품의약품안전처", 1))
        said = [[dict(who="chair", name="박주민 위원장", text="다음은 김영배 위원님 질의해 주시기 바랍니다"), dict(who="member", name="김영배 의원", text="의약품 부작용 피해 구제 인력이 너무 적습니다. 언제까지 늘리시겠습니까? 피해자들은 몇 년을 기다립니다."),
                 dict(who="agency", name="식품의약품안전처장 오유경", text="예산이 확보되면 피해 구제 인력을 늘리는 방안을 검토하겠습니다.")],
                [dict(who="member", name="", text="검토만 하시면 안 됩니다."), dict(who="other", name="", text="광고입니다")], [dict(who="agency", name="", text="가" * 900)]]
        with mock.patch.object(hearing, "can_hear", return_value=True), mock.patch.object(llm, "ask_json", side_effect=[dict(lines=x, committee="보건복지위원회") for x in said]):
            send = lambda at: self.c.post(f"/api/live/{s['sid']}/listen", json={"audio": "AAAA", "image": "AAAA", "at": at, "sec": 20}).json
            a, b, c = send(100), send(120), send(140)
        h = next(h for h in self.c.get("/api/state").json["hearings"] if h["agency"] == "식품의약품안전처")
        self.assertEqual((h["video"], h["to"] >= 120, self.c.post("/api/hearing/look", json={"video": "abcdefghijk"}).json["last"]), ("abcdefghijk", True, h["to"]))      # 멈춘 자리부터 이어 듣습니다
        self.assertEqual([x["name"] for x in a["lines"]], ["위원장 박주민", "김영배 위원", "식품의약품안전처장 오유경"])
        self.assertEqual([hearing.guessed(*x) for x in (("agency", "기상청장 아무개", "기상청"), ("agency", "기상청장", ""), ("member", "김영배 위원", "다음은 김영배 위원님"), ("other", "진행자", ""))], [True, False, False, False])      # 화면도 없고 부른 적도 없는 이름은 짐작입니다
        self.assertEqual(a["lines"][2]["label"], "조건부 검토")
        self.assertEqual([x["name"] for x in b["lines"]], ["김영배 위원"])                     # 이어서 묻는 같은 의원, 광고는 빼기
        self.assertEqual(c["lines"], [])                                                       # 사람이 말할 수 없는 빠르기면 버립니다
        # 보다가 작년 회의록을 넣으면 앞에서 들은 답변도 견줍니다
        self.assertEqual(self.c.post(f"/api/live/{s['sid']}/past").status_code, 422)
        r = self.c.post("/api/input", data={"text": "질의: 의약품 부작용 피해 구제 인력이 적습니다. 언제까지 늘리시겠습니까?\n답변: 예산이 확보되면 피해 구제 인력을 늘리는 방안을 검토하겠습니다.", "agency": "식품의약품안전처", "year": "2025"}).json
        self.assertEqual(self.wait(r["job"])["state"], "done")
        late = self.c.post(f"/api/live/{s['sid']}/past").json
        self.assertEqual((late["prev"], [e["status"] for e in late["late"]]), (2025, ["같은 답변 반복"]))
        d = self.c.get("/api/report?agency=식품의약품안전처&year=2026").json
        self.assertEqual((d["heard"], d["committee"], d["date"], d["members"][0]["who"], d["past"][0]["now"]["label"]), (True, "보건복지위원회", "2026년 10월 13일", "김영배 위원", "조건부 검토"))
        self.assertEqual(report.tape(d["blocks"][0]["at"])[:5], "2번 영상")
        self.assertEqual(self.c.get("/api/report.xlsx?agency=식품의약품안전처&year=2026").status_code, 200)
        self.assertIn("2026년 식품의약품안전처", self.c.post("/api/input", data={"text": "김영배 의원 궁금해요"}).json["answer"])
        self.c.delete("/api/hearing?agency=식품의약품안전처&year=2026")
        self.assertEqual(db.rows("SELECT * FROM lines"), [])


    def test_y_without_key(self):
        """AI 없이: 크롬이 알아들은 글과 화면의 이름표만으로 말한 사람, 질의 시간, 회의 진행을 적습니다."""
        from core import report, speaker
        s = self.c.post("/api/live/start", json={"hearing": True, "agency": "법무부", "year": 2026, "video": "kkkkkkkkkkk", "title": "2026년 국정감사 법사위 - 법무부"}).json
        plates = [dict(name="박 정", role="더불어민주당"), dict(name="정성호", role="법무부장관")]
        say = lambda at, sec, text, p=(): self.c.post(f"/api/live/{s['sid']}/words", json=dict(at=at, sec=sec, text=text, plates=list(p), screen="법제사법위원희")).json
        a = say(10, 5, "다음은 박정 위원님 질의해 주시기 바랍니다")
        self.assertEqual((a["lines"][0]["who"], a["committee"]), ("chair", "법제사법위원회"))
        b = say(16, 40, "장관님 전세사기 피해자 전담 인력이 몇 명입니까 작년에도 늘리겠다고 하셨는데 왜 그대로입니까 위원님 말씀하신 부분은 예산을 확보하는 방안을 검토하도록 하겠습니다", plates)
        self.assertEqual([(x["who"], x["name"]) for x in b["lines"]], [("member", "박정 위원"), ("agency", "법무부장관 정성호")])
        self.assertEqual(b["lines"][1]["label"], "조건부 검토")
        c = say(60, 5, "감사를 잠시 중지하겠습니다")
        self.assertEqual((c["lines"][0]["who"], len(c["pace"]["stops"]), c["pace"]["members"]), ("chair", 1, 1))
        self.assertEqual(speaker.Listener().see([dict(name="국회방송", role="LIVE"), dict(name="가나다라마", role="국민의힘")]), {})      # 이름표가 아닌 글자
        self.assertEqual(speaker.Listener().see([dict(name="김병환", role="금융위원장")]), {"agency": "금융위원장 김병환"})
        self.assertEqual(speaker.Listener().see([dict(name="추미애", role="법제사법위원장")]), {"chair": "위원장 추미애"})
        k = self.c.post(f"/api/live/{s['sid']}/scene", json=dict(at=20, kind="noise", who="박정 위원")).json
        self.c.post(f"/api/scene/{k['id']}", json=dict(memo="마이크 꺼짐"))
        self.assertEqual(self.c.post(f"/api/live/{s['sid']}/scene", json=dict(at=20, kind="점수")).status_code, 422)
        d = self.c.get("/api/report?agency=법무부&year=2026").json
        self.assertEqual((d["members"][0]["who"], d["scenes"][0]["memo"], len(d["pace"]["stops"])), ("박정 위원", "마이크 꺼짐", 1))
        self.assertEqual(self.c.get("/api/report.xlsx?agency=법무부&year=2026").status_code, 200)
        self.assertEqual(report.build("기상청", 2026)["pace"]["members"], 24) if report.is_real("기상청", 2026) else None
        self.c.delete(f"/api/scene/{k['id']}"); self.c.delete("/api/hearing?agency=법무부&year=2026")


    def test_z_watch(self):
        """지켜볼 말을 적어 두면, 그 말이나 같은 문제의 다른 표현이 나올 때 알리고 보고서에 모읍니다."""
        w = self.c.post("/api/watch", json=dict(word="가뭄")).json["new"]
        self.assertIn("돌발가뭄", w["terms"])                                          # 용어 사전으로 넓힙니다
        self.assertEqual(self.c.post("/api/watch", json=dict(word="가뭄")).json["new"]["id"], w["id"])
        self.assertEqual(self.c.post("/api/watch", json=dict(word=" ")).status_code, 422)
        s = self.c.post("/api/live/start", json={"hearing": True, "agency": "환경부", "year": 2026, "video": "wwwwwwwwwww", "title": "2026년 국정감사"}).json
        say = lambda at, text: self.c.post(f"/api/live/{s['sid']}/words", json=dict(at=at, sec=5, text=text, plates=[])).json["lines"][0]["watch"]
        self.assertEqual(say(10, "돌발 가뭄 대책이 작년과 똑같은데 왜 그렇습니까")["word"], "가뭄")
        self.assertIsNone(say(30, "그 가뭄 예산은 얼마입니까"))                          # 이어지는 이야기는 한 번만
        self.assertIsNone(say(300, "다음은 인력 문제를 묻겠습니다"))
        self.assertTrue(say(400, "아까 말씀드린 가뭄 자료를 주십시오"))
        d = self.c.get(f"/api/report?agency={s['agency']}&year=2026").json
        self.assertEqual([h["sec"] for h in d["watched"]], [10, 400])
        self.assertEqual(self.c.get(f"/api/report.xlsx?agency={s['agency']}&year=2026").status_code, 200)
        self.assertNotIn("돌발가뭄", self.c.delete(f"/api/watch/{w['id']}?term=돌발가뭄").json["watches"][0]["terms"])
        self.assertEqual(self.c.delete(f"/api/watch/{w['id']}").json["watches"], [])
        self.c.delete(f"/api/hearing?agency={s['agency']}&year=2026")

    def test_z_grow_and_hand_over(self):
        """들은 국감에서 새 기준을 찾아 묻고, 사람이 넣은 것만 쓰고, 누가 고쳤는지 남기고, 파일로 넘깁니다."""
        import json, os, subprocess, sys, tempfile
        from core import grow, knowledge, live, llm, pack
        self.c.post("/api/real")
        new, hot, _ = grow.material("기상청", 2026)
        self.assertTrue(new and hot)
        line = next(x for x in new if x.rstrip(".").endswith("다"))
        word = " ".join(line.rstrip(" .").split()[-2:])
        good = dict(kind="신호", word=word, under="조건부 검토", quote=line, why="되풀이되는 말입니다")
        keep = config.PROVIDER, llm.ask_json
        try:
            config.PROVIDER, llm.ask_json = "fake", lambda *a, **k: {"items": [good, dict(good, quote="원문에 없는 문장입니다"), dict(good, kind="점수"), dict(kind="말풀이", word=hot[0]["word"], means="짧은 뜻", quote=hot[0]["line"])]}
            items = self.c.post("/api/grow", json=dict(agency="기상청", year=2026)).json["items"]
        finally:
            config.PROVIDER, llm.ask_json = keep
        self.assertEqual([i["word"] for i in items], [word])                              # 근거가 원문에 없으면 버립니다
        self.assertIsNone(live.rule(line)[0])
        self.c.post("/api/grow/take", json=dict(item=items[0], who="윤주해"))
        self.assertEqual(live.rule(line)[0], "조건부 검토")                                 # 넣자마자 쓰입니다
        self.c.post("/api/grow/take", json=dict(item=dict(kind="문제", under="거제 호우 예보", word="거제"), who="윤주해"))
        self.assertIn("거제 호우 예보", knowledge.linked("거제에 비가 많이 왔습니다"))
        h = self.c.get("/api/history").json["items"]
        self.assertEqual((h[0]["who"], h[1]["title"], len(h[0]["plus"])), ("윤주해", "판정 기준", 1))
        s = self.c.post("/api/live/start", json={"hearing": True, "agency": "산림청", "year": 2026, "video": "yyyyyyyyyyy", "title": "2026년 국정감사"}).json
        self.c.post(f"/api/live/{s['sid']}/words", json=dict(at=5, sec=20, text="청장님 산불 헬기가 왜 그대로입니까 헬기 확충 방안을 검토하도록 하겠습니다", plates=[dict(name="임상섭", role="산림청장")]))
        self.assertEqual((self.c.post(f"/api/live/{s['sid']}/keep").json["kept"], self.c.post(f"/api/live/{s['sid']}/keep").json["kept"]), (1, 0))
        self.c.post("/api/note", json=dict(agency="기상청", year=2026, past_id=db.one("SELECT id FROM pairs WHERE agency='기상청' AND year=2025 LIMIT 1")["id"], name="윤주해", text="강구하겠다고 하면 꼭 언제까지인지 물어보세요"))
        d = self.c.get("/api/memory?by=윤주해").json
        self.assertNotIn("reports", d)
        self.assertIn("아니에요", self.c.post("/api/input", data=dict(file=(__import__("io").BytesIO(b'{"a":1}'), "x.json"))).json["error"])
        with tempfile.TemporaryDirectory() as t:                                         # 다음 위원의 컴퓨터
            f = Path(t) / "m.json"; f.write_text(json.dumps(d, ensure_ascii=False), encoding="utf-8")
            code = ("import io,json,sys,app\nfrom core import live\nc=app.app.test_client(); c.post('/api/real')\nsend=lambda: c.post('/api/input', data=dict(file=(io.BytesIO(open(sys.argv[1],'rb').read()), 'm.json'))).json['got']\n"
                    "a,b=send(),send()\ns=c.post('/api/live/start', json=dict(hearing=True, agency='산림청', year=2027, video='', title='2027년 국정감사')).json\n"
                    "print(json.dumps([a, b, live.rule(sys.argv[2])[0], s['prev'], len(s['past']), s['eyes']], ensure_ascii=False))")
            out = subprocess.run([sys.executable, "-c", code, str(f), line], cwd=Path(__file__).resolve().parent.parent, env=dict(os.environ, STORAGE_DIR=t), text=True, capture_output=True)
            a, b, label, prev, n, eyes = json.loads(out.stdout.strip().splitlines()[-1]) if out.stdout else self.fail(out.stderr[-600:])
        self.assertEqual((a["by"], a["notes"] >= 1, b["notes"], b["docs"], b["words"]), ("윤주해", True, 0, 0, 0))      # 두 번 넣어도 겹치지 않습니다
        self.assertEqual((label, prev, n, eyes >= 1), ("조건부 검토", 2026, 1, True))                                   # 내년 위원의 앱이 올해 들은 답변과 비교합니다
        first = [x for x in h if x["title"] == "용어 사전"][-1]
        self.c.post(f"/api/history/{first['id']}", json=dict(who="다음 위원"))
        with db.conn() as c:
            c.execute("DELETE FROM knowledge")
        self.c.post("/api/forget")

    def test_z_tidy(self):
        """질의가 끝나면 앞뒤 말을 보고 잘못 들은 낱말만 고칩니다. 뜻이 바뀌는 것은 AI가 시켜도 고치지 않습니다."""
        from unittest import mock
        from core import tidy, hearing, llm
        good = [("이게 수돗가예요", "수돗가", "스토커"), ("보안수사 요구권", "보안수사", "보완수사"), ("상고심 적재가", "적재", "적체")]
        good += [("과민 수용", "과민", "과밀"), ("돌발 강물", "강물", "가뭄")]
        bad = [("계속 기소를 합니다", "기소", "불기소"), ("불기소한 것", "불기소", "기소"), ("230건", "230건", "130건"), ("이백삼십 건", "이백삼십", "백삼십"), ("반대하지 않습니다", "반대하지 않습니다", "반대합니다"),
               ("가석방 심사", "가석방", "석방"), ("승인했습니다", "승인", "불승인"), ("공수처는", "공수처", "공소청"), ("증가했습니다", "증가", "감소"), ("찬성합니다", "찬성", "반성"), ("없는 말", "다른 말", "바른 말"), ("기후예보모델이", "기후예보모델", "수치예보모델"), ("돌발 강물", "강물", "돌발가뭄")]
        self.assertEqual([tidy.ok(*x, {"공수처"}) for x in good + bad], [True] * len(good) + [False] * len(bad))
        try:
            with mock.patch.object(hearing, "title_of", return_value=""):
                s = self.c.post("/api/live/start", json={"hearing": True, "agency": "법제처", "year": 2026, "video": "tidytidyaaa", "title": "2026년 국정감사 법사위 - 법제처"}).json
            said = [dict(who="member", name="김영배 의원", text="이것도 문제 아니에요? 이게 수돗가예요. 검찰이 계속 기소를 합니다."), dict(who="member", name="김영배 의원", text="스토커를 처벌하는 법이 있는데 왜 적용하지 않습니까?")]
            with mock.patch.object(hearing, "can_hear", return_value=True), mock.patch.object(llm, "ask_json", return_value=dict(lines=said)):
                at = self.c.post(f"/api/live/{s['sid']}/listen", json={"audio": "AAAA", "image": "AAAA", "at": 10, "sec": 14}).json["lines"][0]["at"]
            with mock.patch.object(config, "PROVIDER", "relay"), mock.patch.object(llm, "ask_json", return_value=dict(items=[{"n": 0, "from": "수돗가", "to": "스토커"}, {"n": 0, "from": "기소", "to": "불기소"}, {"n": 9, "from": "x", "to": "y"}])):
                d = self.c.post(f"/api/live/{s['sid']}/tidy", json={"from": 0, "to": 60}).json["items"]
            self.assertEqual([(x["old"], x["new"], x["text"]) for x in d], [("수돗가", "스토커", "이것도 문제 아니에요? 이게 스토커예요. 검찰이 계속 기소를 합니다.")])
            self.assertIn("스토커예요", hearing.lines("법제처", 2026)[0][3])
            self.c.post(f"/api/live/{s['sid']}/tidy", json={"undo": True, "at": at, "old": "수돗가", "new": "스토커"})
            self.assertIn("수돗가예요", hearing.lines("법제처", 2026)[0][3])
        finally:
            self.c.delete("/api/hearing?agency=법제처&year=2026")

    def test_z_relay(self):
        """키가 없는 사람도 중계소로 같은 AI를 씁니다. 하루치를 다 쓰면 AI 없이 이어집니다."""
        import json
        from core import llm, relay
        keep, sent = relay.carry, []
        try:
            config.use("relay")
            relay.carry = lambda text, wait: sent.append(json.loads(text)) or json.dumps(dict(choices=[dict(message=dict(role="assistant", content='{"a": 1}'))], usage=dict(cost=.001)))
            self.assertEqual(llm.ask_json("s", "u"), {"a": 1})
            self.assertEqual((sorted(sent[0]), sorted(sent[0]["ask"])), (["ask", "v"], ["messages", "response_format"]))        # 모델도 키도 보내지 않습니다
            self.assertTrue(self.c.get("/api/state").json["ears"])
            relay.carry = lambda text, wait: sent.append(json.loads(text)) or json.dumps(dict(vectors=[[float(ord(c) % 7) for c in (t * 768)[:768]] for t in json.loads(text)["embed"]]))
            from core import vectors
            self.c.post("/api/real")
            self.assertEqual((vectors.model(True), vectors.model(), vectors.hi(True), vectors.hi()), ("local-ngram", "google/gemini-embedding-001@768", .34, .80))
            n = len(sent)
            self.assertTrue(vectors.search("가뭄 감시", "기상청", 2025, fast=True)); self.assertEqual(len(sent), n)       # 바로 답할 때는 이 컴퓨터에서만
            self.assertTrue(vectors.search("가뭄 감시", "기상청", 2025)); self.assertGreater(len(sent), n)               # 천천히 해도 될 때는 뜻으로
            n = len(sent); vectors.search("가뭄 예보", "기상청", 2025); self.assertEqual(len(sent), n + 1)               # 한 번 바꾼 글은 다시 보내지 않습니다
            relay.carry = lambda *_: '{"error": {"code": 429, "why": "ai"}}'
            self.assertTrue(vectors.search("돌발가뭄 감시", "기상청", 2025))                                                # 뜻으로 바꾸는 AI가 잠깐 막히면 낱말로 이어서 찾습니다
            relay.carry = lambda *_: '{"error": {"code": 403, "why": "ai"}}'                                              # 소리 하나가 거절돼도(403) AI를 끄지 않습니다. 화면이 나눠서 다시 보냅니다
            with self.assertRaisesRegex(llm.LLMError, "403"):
                llm.ask_json("s", "u")
            self.assertEqual(config.PROVIDER, "relay")
            relay.carry = lambda *_: '{"error": {"code": 429, "why": "cap"}}'
            with self.assertRaises(llm.LLMError):
                llm.ask_json("s", "u")
            self.assertEqual((config.PROVIDER, self.c.get("/api/state").json["ears"]), (None, False))
        finally:
            relay.carry = keep; config.use(None)


class VerifyTest(unittest.TestCase):
    def test_flagged_pair_is_compared(self):
        """추적 에이전트가 '침묵'이라고 해도, 검증 에이전트가 짚은 질의는 반드시 직접 비교합니다."""
        from core import agent, config, llm
        app.app.test_client().post("/api/real")
        past = db.one("SELECT * FROM pairs WHERE agency='기상청' AND year=2025 AND topic LIKE '기상장비%'")
        now = db.one("SELECT * FROM pairs WHERE agency='기상청' AND year=2026 AND topic LIKE '기상장비%'")
        t = agent.Tracker(past, 2026)
        t.queries, t.seen = ["국산화", "실증"], {now["id"]: 0.5}
        t.search, t.explore = lambda q: [], lambda why: dict(status=agent.SILENT, now_id=0, quote="", reason="없음")
        says = iter([{"found": now["id"], "why": "같은 문제"}, {"same_issue": True, "status": agent.REPEAT, "quote": "없는 말", "reason": "x"},
                     {"same_issue": True, "status": agent.REPEAT, "quote": now["quote"], "reason": "x"}, {"ok": True}])
        keep = config.PROVIDER, llm.ask_json
        try:
            config.PROVIDER, llm.ask_json = "fake", lambda *a, **k: next(says)
            r = t.run()
        finally:
            config.PROVIDER, llm.ask_json = keep
        self.assertEqual((r["status"], r["now_id"]), (agent.REPEAT, now["id"]))


class PlateTest(unittest.TestCase):
    """대정부질문 녹화본을 실제로 들려주며 찾은 잘못"""
    BOTH = [{"name": "한성숙", "role": "국무종리"}, {"name": "송언석", "role": "국회의원"}]

    def test_names_in_speech_do_not_beat_the_plate(self):
        e = speaker.Listener()
        self.assertEqual(e.who("다음은 경북 김천 출신의 송원석 의원 나오셔서 질문해 주시기 바랍니다")[0], "chair")
        self.assertEqual(e.turn, "송원석 위원")
        self.assertEqual(e.who("한동근 의원실에 차관이 가서 말씀드렸다는데 사실입니까", self.BOTH), ("member", "송언석 위원"))
        self.assertEqual(e.who("의원님 말씀하신 부분은 방안을 찾아보도록 하겠습니다", self.BOTH), ("agency", "국무총리 한성숙"))

    def test_slide_text_is_not_a_member(self):
        from types import SimpleNamespace as N
        from core import hearing
        ok = lambda name, role, year=2026: hearing.real_plate(N(year=year), dict(name=name, role=role))
        self.assertEqual([ok("한국은행", "국회의원"), ok("송언석", "국회의원"), ok("송원석", "국회의원"), ok("한성숙", "국무총리"), ok("한국은행", "국회의원", 2021)], [False, True, True, True, True])

    def test_hearing_the_same_part_again(self):
        from types import SimpleNamespace as N
        from core import hearing, report
        s = N(year=2026, kind="대정부질문", hid=0, turns=[], ear=speaker.Listener(), rows=[[float(t), "member", "한동근 위원", "지난번에 잘못 적힌 말입니다"] for t in range(0, 400, 10)])
        s.old = {id(r): r for r in s.rows}
        hearing.words(s, "예산을 왜 절반도 쓰지 못했습니까 언제까지 고치시겠습니까", self.BOTH, 100, 9)
        hearing.words(s, "현장에서는 접수조차 안 된다고 하는데 알고 계십니까", self.BOTH, 115, 9)
        now = hearing.fresh(s)
        self.assertEqual({r[2] for r in now if r[0] >= 100}, {"송언석 위원"})
        self.assertEqual(report.heard_blocks(now)[-1]["who"], "송언석 위원")
        self.assertTrue(any(r[0] > 300 for r in s.rows))                     # 아직 다시 듣지 않은 데는 지우지 않습니다

    def test_will_without_a_date(self):
        s = live.Session("국회", 0, year=2026)
        self.assertEqual(s.hear("필요한 조치를 해 나가겠습니다", "agency", 1.0)["label"], "조건부 검토")
        for i, t in enumerate(("제가 말씀드리겠습니다", "자세한 내용은 잘 모르겠습니다", "네 알겠습니다")):
            self.assertNotIn("label", s.hear(t, "agency", 10.0 + i))

    def test_meetings_do_not_mix(self):
        from core import hearing
        a = hearing.open_("국회", 2031, "aaaaaaaaaa1", "대정부질문 (경제 분야) (31.9.11.)"); b = hearing.open_("국회", 2031, "aaaaaaaaaa2", "본회의 무제한토론 (31.12.30.)")
        hearing.apart()
        self.assertEqual([h["title"] for h in hearing.parts("9월 11일 대정부질문", 2031)], [a["title"]])
        self.assertEqual([h["title"] for h in hearing.parts("12월 30일 본회의", 2031)], [b["title"]])

    def test_chrome_glues_the_next_speaker(self):
        from types import SimpleNamespace as N
        from core import hearing
        s = N(year=2026, kind="대정부질문", hid=0, turns=[], ear=speaker.Listener(), rows=[])
        rows = hearing.words(s, "직접 전력거래를 확대할 필요가 있다고 봅니다 어떻게 보십니까네 그 에너지 관련돼서는 우리가 굉장히 중요하게 생각합니다 주신 말씀들 잘 검토하겠습니다 예 호남 반도체에서 가장 중요한 것이 속도입니다", self.BOTH, 10, 30)
        self.assertEqual([r[1] for r in rows], ["member", "agency", "member"])

    def test_repeated_lines_are_cleaned(self):
        from core import hearing
        h = hearing.open_("되풀이", 2032, "aaaaaaaaaa3", "되풀이 시험")
        a = "청년들의 목소리가 이제는 가격을 돈을 주고 살 수도 없잖아요"
        for t, x in ((1, a), (2, a + " 그래서 월세를 봅니다"), (3, "네"), (4, "네")):
            db.run("INSERT INTO lines(hearing_id,sec,who,name,text) VALUES(?,?,?,?,?)", h["id"], t, "member", "", x)
        hearing.once()
        self.assertEqual([r[3] for r in hearing.lines("되풀이", 2032)], [a + " 그래서 월세를 봅니다", "네", "네"])

    def test_agency_name_in_one_way(self):
        from core import hearing
        old = [[1, "agency", "국무총리 한성숙", "네"]]
        self.assertEqual([hearing.called(n, old) for n in ("한성숙", "한성숙 국무총리", "국무총리 한성숙", "기상청장", "부총리 겸 재정경제부장관 구윤철")],
                         ["국무총리 한성숙"] * 3 + ["기상청장", "부총리 겸 재정경제부장관 구윤철"])

    def test_called_needs_a_call(self):
        for t in ("한동근 의원이 말씀하신 부분에 대해서", "존경하는 이학영 위원님께서 질의하셨는데요"):
            self.assertIsNone(speaker.CALLED.search(t))
        self.assertEqual(speaker.CALLED.search("이학영 위원님 질의 순서입니다").group(1), "이학영")


class DemandsTest(unittest.TestCase):
    """작년에 국회가 고치라고 한 것을 올해 질의와 견줍니다"""

    def test_of_and_note(self):
        from core import demands
        self.assertGreater(len(demands.every()), 6000)
        self.assertTrue(all(d["com"] and d["org"] and len(d["text"]) > 5 for d in demands.every()))
        l = demands.of("금감원", year=2026)
        self.assertEqual((l[0]["org"], l[-1]["com"]), ("금융감독원", "정무위원회"))
        self.assertEqual(demands.of("금융감독원", year=2025), [])                  # 그해 국감에는 그해 것을 쓰지 않습니다
        self.assertEqual(demands.of("교육부", year=2026), [])                     # 옮겨 둔 자료에 없는 기관
        self.assertEqual(({d["org"] for d in demands.mine("경찰청")}, {d["org"] for d in demands.mine("해양경찰청")}, demands.mine("재정경제부")[0]["com"]), ({"경찰청"}, {"해양경찰청"}, "재정경제기획위원회"))
        self.assertEqual(len(demands.of("교육부", year=2026, kind="대정부질문")), len(demands.every()))
        self.assertTrue(demands.mine("국무조정실") and not demands.mine("부"))

    def test_said(self):
        from core import digest
        t = "싱크홀 말입니다. 그런데 이걸 책임지는 조직이 어디 하나 없어요."
        self.assertTrue(digest._said(t, "싱크홀 말입니다. ... 책임지는 조직이 어디 하나 없어요"))
        self.assertFalse(digest._said(t, "싱크홀 말입니다. 전담 조직을 새로 만들겠다고 약속하셨습니다."))

    def test_told(self):
        from core import demands, hearing
        h = hearing.open_("금융감독원", 2031, "zzTOLD", "2031년 금융감독원 국정감사", "정무위원회")
        try:
            d = demands.mine("금융감독원")[3]
            demands.note(h["id"], 70.0, "홍길동 위원", dict(who=d["org"], text=d["text"])); demands.note(h["id"], 70.0, "홍길동 위원", dict(who=d["org"], text=d["text"]))
            l = demands.told("금융감독원", 2031, [h])
            self.assertEqual((l[0]["text"], l[0]["now"]["who"], sum(1 for x in l if x["now"])), (d["text"], "홍길동 위원", 1))
            self.assertEqual(len(l), len(demands.mine("금융감독원")))
        finally:
            db.run("DELETE FROM hearings WHERE id=?", h["id"])


class NameTest(unittest.TestCase):
    """이름을 모르는 발언에 보는 사람이 이름을 적으면 그 발언과 이어지는 말에 붙습니다"""

    def test_name_it(self):
        from core import hearing, live, report
        s = live.start("국회", 0, "", 2031)
        hearing.put(s, [dict(who="member", name="", text="가처분 신청에 대해 말씀드리겠습니다. 국민 여러분께 분명히 말씀드립니다.")], 0, 30) and None
        s.rows = s.rows or [[0.0, "member", "", "가처분 신청에 대해 말씀드리겠습니다."]]
        self.assertIn("모르는", report.heard_blocks(s.rows)[0]["who"])
        self.assertEqual(hearing.name_it(s, 0, 30, " 홍길동 "), "홍길동 위원")
        self.assertEqual(report.heard_blocks(s.rows)[0]["who"], "홍길동 위원")
        self.assertEqual(hearing.put(s, [dict(who="member", name="", text="이어서 말씀드리겠습니다.")], 31, 5)[-1][2], "홍길동 위원")
        self.assertEqual(hearing.name_it(s, 0, 30, "김철수 대변인"), "김철수 대변인")
        with self.assertRaises(ValueError):
            hearing.name_it(s, 0, 30, " ")

    def test_report_keeps_unnamed_lines(self):
        from core import hearing, report
        h = hearing.open_("국회시험", 2031, "zzLINE", "[LIVE] 국회 긴급 브리핑", "")
        try:
            for i in range(4):
                db.run("INSERT INTO lines(hearing_id,sec,who,name,text) VALUES(?,?,?,?,?)", h["id"], i * 10, "member", "", f"{i}번째로 드리는 말씀입니다.")
            d = report.build("국회시험", 2031)
            self.assertEqual((d["kind"], d["members"], len(d["lines"]), d["lines"][3]["text"]), ("기자회견", [], 4, "3번째로 드리는 말씀입니다."))
        finally:
            db.run("DELETE FROM hearings WHERE id=?", h["id"])


class KeyTest(unittest.TestCase):
    """키를 넣는 창과 앱이 같은 회사로 알아보는지 봅니다. 여기 키는 모두 가짜입니다."""

    def test_add_key_and_pick(self):
        import shutil, subprocess, sys, tempfile
        from pathlib import Path
        root = Path(__file__).resolve().parent.parent
        for key, want in (("AIzaFAKE", "gemini"), ("AQ.FAKE", "gemini"), ("sk-or-v1-FAKE", "openrouter"), ("sk-proj-FAKE", "openai"), ("sk-ant-FAKE", "claude")):
            with tempfile.TemporaryDirectory() as d:
                shutil.copy(root / "add_key.command", d)
                shutil.copytree(root / "core", Path(d) / "core", ignore=shutil.ignore_patterns("__pycache__"))
                out = subprocess.run(["bash", "add_key.command"], cwd=d, input=key + "\n", text=True, capture_output=True)
                self.assertNotIn(key, out.stdout + out.stderr)
                env = {k: v for k, v in os.environ.items() if not k.endswith("_API_KEY") and k not in ("LLM_PROVIDER", "LLM_MODEL", "EMBED_MODEL")}
                got = subprocess.run([sys.executable, "-c", "from core import config; print(config.PROVIDER, config.api_key())"], cwd=d, env=env, text=True, capture_output=True)
                self.assertEqual(got.stdout.split(), [want, key], got.stderr)


if __name__ == "__main__":
    unittest.main()
