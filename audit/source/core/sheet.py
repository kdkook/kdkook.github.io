"""[보고서 내려받기] 모니터 보고서를 엑셀 한 권으로 만듭니다. 실제로 엑셀로 내는 보고서라, 옮겨 적기 쉽게 장을 나눴습니다.

앱이 채운 칸은 흰색, 사람이 쓸 칸은 옅은 노란색입니다. 의원 점수는 앱이 채우지 않습니다.
"""
import io
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from . import hearing, report

SCORES = ["잘못을 짚었는가", "대안을 냈는가", "예산 문제를 짚었는가", "작년 지적을 점검했는가", "정책 문제를 짚었는가"]
ATTITUDE = {"own": "질의에 맞게 스스로 답했다", "unsure": "업무를 잘 모르는 답이 있었다", "others": "배석한 직원이 대신 답하는 일이 많았다",
            "vague": "‘검토하겠다’처럼 구체적이지 않은 답이 많았다", "uneven": "묻는 의원에 따라 답하는 태도가 달랐다"}
INK, LINE = "1B1E27", Side(style="thin", color="D9D9DE")
HEAD, MINE = PatternFill("solid", fgColor="1B1E27"), PatternFill("solid", fgColor="FFF6DF")


def span(sec):
    return "" if sec is None else f"{int(sec) // 60}분 {int(sec) % 60:02d}초"


class Page:
    def __init__(self, wb, name, widths, title, note=""):
        self.w = wb.create_sheet(name)
        self.w.sheet_view.showGridLines = False
        for i, x in enumerate(widths, 1):
            self.w.column_dimensions[get_column_letter(i)].width = x
        self.n = len(widths)
        self.w.append([title]); self.w["A1"].font = Font(name="맑은 고딕", size=17, bold=True, color=INK); self.w.row_dimensions[1].height = 34
        self.w.append([note]); self.w["A2"].font = Font(name="맑은 고딕", size=10, color="8B8F9B")
        self.w.append([])
        self.w.page_setup.orientation, self.w.page_setup.fitToWidth, self.w.page_setup.fitToHeight = "landscape", 1, 0
        self.w.sheet_properties.pageSetUpPr.fitToPage = True

    def row(self, cells, mine=(), head=False, bold=False, wide=0):
        self.w.append(list(cells))
        r = self.w.max_row
        lines = 1
        for i in range(1, self.n + 1):
            c = self.w.cell(r, i)
            if c.data_type == "f":                                   # 엑셀이 글을 계산식으로 읽지 않게 합니다
                c.data_type = "s"
            c.font = Font(name="맑은 고딕", size=11, bold=head or bold, color="FFFFFF" if head else INK)
            c.alignment = Alignment(vertical="center" if head else "top", wrap_text=True)
            c.border = Border(bottom=LINE)
            if head:
                c.fill = HEAD
            elif i - 1 in mine:
                c.fill = MINE
            width = sum(self.w.column_dimensions[get_column_letter(k)].width for k in range(i, self.n + 1)) if wide and i == wide else self.w.column_dimensions[get_column_letter(i)].width
            lines = max(lines, sum(-(-len(x) * 1.75 // width) or 1 for x in str(c.value or "").split("\n")))
        self.w.row_dimensions[r].height = max(22, 17 * lines + 5)

    def gap(self, title):
        self.w.append([]); self.w.append([title])
        self.w.cell(self.w.max_row, 1).font = Font(name="맑은 고딕", size=13, bold=True, color=INK); self.w.row_dimensions[self.w.max_row].height = 28


def make(agency, year):
    d = report.build(agency, year)
    m, t = d["mine"], lambda s: "" if s is None else report.floor.clock(d["t0"] + s, "," in d["date"]) if d.get("floor") else report.clock(s) if d["real"] else report.tape(s % report.hearing.STEP if len(d.get("videos") or []) == 1 else s)
    wb = Workbook(); wb.remove(wb.active)

    p = Page(wb, "1 질의 시간", [16, 13, 13, 13, 13, 16, 16, 20], f"{year}년 {agency} " + ("" if d.get("kind", "국정감사") in agency else d.get("kind", "국정감사") + " ") + "모니터 보고서", "흰 칸은 앱이 " + ("국감장에서 누른 것에서" if d.get("floor") else "영상을 듣고 받아 적은 것에서" if d.get("heard") else "회의록과 영상 시각에서") + " 채웠습니다. 노란 칸은 모니터 위원이 씁니다." + (" 이름과 말이 틀릴 수 있으니 영상으로 확인하세요." if d.get("heard") else ""))
    for k, v, mine in (("모니터 위원", m.get("name", ""), 1), ("소속", m.get("org", ""), 1), ("위원회", d["committee"], 0), ("피감기관", agency, 0), ("날짜", d["date"], 0),
                       ("진행", ", ".join(f"{k} {v}" for k, v in zip(("시작", "정회", "속개", "종료"), d["hours"])), 0), ("출석", f"감사위원 {d['present']}명" if d["present"] else "", 0)):
        if not v and k in ("진행", "출석"):
            continue
        p.row([k, v], mine=(1,) if mine else (), wide=2); p.w.merge_cells(start_row=p.w.max_row, start_column=2, end_row=p.w.max_row, end_column=6)
    p.gap("의원별 질의 시간 (답변 시간 포함)")
    p.row(["의원", "1차", "2차", "3차", "4차", "합계", "의원이 말한 시간", "영상에서 시작한 자리" if d.get("heard") and not d.get("floor") else "시작한 시각"], head=True)
    for x in d["members"]:
        ts = [span(b["end"] - b["at"]) for b in x["turns"]][:4]
        p.row([x["who"].replace(" 위원", "")] + ts + [""] * (4 - len(ts)) + [span(x["total"]), span(x["ask"]), ", ".join(b["clock"] if d.get("floor") else t(b["at"]) for b in x["turns"])])

    x = d.get("pace")
    if x or d.get("scenes"):
        p.gap("회의 진행")
        if x:
            p.row(["위원장이 말한 시간", span(x["chair"]), "의원 한 사람이 말한 평균", span(x["mean"]), "위원장은 평균의", f"{x['times']}배" if x["times"] is not None else "", "멈춘 횟수", f"{len(x['stops'])}번" + (f" ({', '.join(t(s['at']) for s in x['stops'])})" if x["stops"] else "")])
        if d.get("scenes"):
            p.row(["현장 기록", "시각", "의원", "메모", "", "", "", ""], head=True)
            for s in d["scenes"]:
                p.row([s["name"], t(s["sec"]), s["who"].replace(" 위원", ""), s["memo"], "", "", "", ""], wide=4)

    if d.get("seats"):
        p.gap("자리 비움 (위원이 보고 누른 시각)")
        p.row(["의원", "횟수", "모두", "비운 때", "", "", "", ""], head=True)
        for s in d["seats"]["rows"]:
            if s["away"]:
                p.row([s["name"], f"{len(s['away'])}번", span(s["total"]) if s["total"] else "", ", ".join(f"{a['out']}~{a['back']}" if a["back"] else f"{a['out']}에 나가고, 돌아온 것은 못 봄" for a in s["away"]), "", "", "", ""], wide=4); p.w.merge_cells(start_row=p.w.max_row, start_column=4, end_row=p.w.max_row, end_column=8)
        if d["seats"]["unseen"]:
            p.row(["확인하지 못함", ", ".join(d["seats"]["unseen"]), "", "", "", "", "", ""], wide=2); p.w.merge_cells(start_row=p.w.max_row, start_column=2, end_row=p.w.max_row, end_column=8)

    if d.get("watched"):
        p.gap("내가 지켜본 말")
        p.row(["지켜본 말", "시각", "말한 사람", "들은 말", "", "", "", ""], head=True)
        for s in d["watched"]:
            p.row([s["word"], t(s["sec"]), s["name"], s["text"], "", "", "", ""], wide=4); p.w.merge_cells(start_row=p.w.max_row, start_column=4, end_row=p.w.max_row, end_column=8)

    p = Page(wb, "2 이슈와 질의", [16, 26, 46, 52, 60], "주요 이슈와 의원별 질의 내용", "오른쪽 칸은 의원이 실제로 한 말입니다. 요지는 모니터 위원이 씁니다.")
    p.row(["번호", "이슈", "내용", "", ""], head=True)
    for i in range(5):
        x = (m.get("issues") or [{}] * 5)[i] if i < len(m.get("issues") or []) else {}
        p.row([i + 1, x.get("word", ""), x.get("text", ""), "", ""], mine=(1, 2))
    p.gap("의원별 질의 내용")
    p.row(["의원", "많이 쓴 말", "질의 요지", "실제로 한 말", "질의에 들어 있는 것 (근거)"], head=True)
    seen = {}
    for e in d.get("eyes") or []:
        if e["ok"] != 0:                                               # 위원이 아니라고 한 것은 빼고 적습니다
            seen.setdefault(e["who"], []).append(f"{e['kind']}: {t(e['sec'])} “{e['quote']}”")
    for x in d["members"]:
        p.row([x["who"].replace(" 위원", ""), ", ".join(x["words"]), (m.get("gist") or {}).get(x["who"], ""), "\n".join(f"{t(s['at'])} “{s['text']}”".strip() for s in x["says"]), "\n".join(seen.get(x["who"], []))], mine=(2,))

    p = Page(wb, "3 의원별 평가", [16] + [17] * 5 + [44], "의원별 평가", "앱은 점수를 매기지 않습니다. 모니터 위원이 1점에서 5점으로 적습니다. 해당 없으면 비워 둡니다.")
    p.row(["의원"] + SCORES + ["적어 둘 것"], head=True)
    for x in d["members"]:
        v = ((m.get("scores") or {}).get(x["who"]) or [""] * 6) + [""] * 6
        p.row([x["who"].replace(" 위원", "")] + v[:6], mine=range(1, 7))

    p = Page(wb, "4 기관의 답변", [18, 18, 70, 22, 34], "기관장의 답변", "앱이 낱말과 기준으로 나눈 것입니다. ‘확인’에 표시가 있으면 모니터 위원이 직접 확인한 것입니다.")
    p.row(["답변 태도", "", "", "", ""], head=True)
    for k, v in ATTITUDE.items():
        p.row(["○" if k in (m.get("attitude") or []) else "", v], mine=(0,), wide=2); p.w.merge_cells(start_row=p.w.max_row, start_column=2, end_row=p.w.max_row, end_column=5)
    p.row(["대표적인 예", m.get("dodge", "")], mine=(1, 2, 3, 4), wide=2); p.w.merge_cells(start_row=p.w.max_row, start_column=2, end_row=p.w.max_row, end_column=5)
    p.gap("약속, 검토, 회피로 들린 답변")
    p.row(["시각", "판정", "답변", "물은 의원", "확인"], head=True)
    ok = {(c["sec"], c["text"]): c for c in d["checks"]}
    for a in d["answers"]:
        c = ok.get((a["at"], a["quote"]))
        p.row([t(a["at"]), a["label"], a["quote"], a["who"].replace(" 위원", ""), "" if not c else "맞음" if c["ok"] else "고침" if c["ok"] == 0 else "체크"])
    own = [c for c in d["checks"] if not c["label"]]
    if own:
        p.gap("직접 체크한 말"); p.row(["시각", "", "들은 말", "", "메모"], head=True)
        for c in own:
            p.row([t(c["sec"]), "", c["text"], "", c["memo"]], mine=(4,))
    if d["demands"]:
        p = Page(wb, "5 작년 지적", [6, 34, 54, 58, 40], "작년에 국회가 고치라고 한 것", "요구와 처리결과는 2025년도 국정감사 시정·처리 결과보고서(2026년 4월, 대한민국정부)에서 옮겼습니다. 처리결과는 주요 항목만 골랐습니다.")
        p.row(["번호", "제목", "국회의 요구", "기관이 낸 처리결과", "올해 국감에서"], head=True)
        for x in d["demands"]:
            p.row([x["no"], x["title"], x["demand"], "\n".join(x["result"]), f"{t(x['at'])}부터 {', '.join(w.replace(' 위원', '') for w in x["who"])}{" 위원이" if len(x["who"]) == 1 else " 위원 등이"} 관련된 말을 {x['hits']}번 함" if x["hits"] else "관련된 말을 찾지 못함"])

    if d.get("past"):
        p = Page(wb, "5 작년 답변", [6, 30, 14, 56, 16, 14, 56], "작년에 한 답변과 올해 들은 답변", "작년 답변은 넣어 준 회의록에서, 올해 답변은 영상을 듣고 받아 적은 것에서 옮겼습니다. 올해 칸이 비어 있으면 들은 부분에서는 나오지 않은 것입니다.")
        p.row(["번호", "문제", "작년 판정", "작년 답변", "올해 시각", "올해 판정", "올해 답변"], head=True)
        for i, x in enumerate(d["past"], 1):
            n = x["now"] or {}
            p.row([i, x["topic"], x["label"], x["quote"], t(n.get("at")), n.get("label", ""), n.get("quote", "")])

    if d.get("told"):
        p = Page(wb, f"{len(wb.worksheets) + 1} 작년 지적", [6, 26, 90, 16, 18], "작년에 국회가 고치라고 한 것", "2025년 국정감사 뒤 국회가 기관에 보낸 시정·처리 요구사항입니다. 정무위·국토위·행안위·농해수위·성평등가족위는 결과보고서에서, 그 밖의 위원회는 뉴탐사 공개 데이터에서 옮겼습니다. 올해 칸은 앱이 같은 문제로 본 자리라 직접 확인해야 합니다. 비어 있으면 들은 부분에서 나오지 않은 것입니다.")
        p.row(["번호", "기관", "국회의 요구", "올해 시각", "올해 질의"], head=True)
        for i, x in enumerate(d["told"], 1):
            n = x["now"] or {}
            p.row([i, x["org"], x["text"], t(n.get("at")), n.get("who", "")])

    said = d.get("lines") or ([dict(at=r[0], who=r[2] or {"agency": "기관", "chair": "위원장", "member": "의원"}.get(r[1], ""), text=r[3]) for r in hearing.lines(agency, year)[:6000]] if d.get("heard") else [])
    if said:
        p = Page(wb, f"{len(wb.worksheets) + 1} 받아 적은 말", [14, 18, 110], "받아 적은 말", "앱이 소리를 듣고 적은 것이라 틀린 곳이 있을 수 있습니다.")
        p.row(["시각", "말한 사람", "들은 말"], head=True)
        for x in said:
            p.row([t(x["at"]), x["who"], x["text"]])

    p = Page(wb, f"{len(wb.worksheets) + 1} 총평", [22, 24, 86], "추천과 소감", "모두 모니터 위원이 씁니다.")
    p.row(["구분", "의원", "이유"], head=True)
    for key, name in (("best", "잘한 의원"), ("worst", "아쉬운 의원")):
        for i in range(3):
            x = (m.get(key) or [])[i] if i < len(m.get(key) or []) else {}
            p.row([f"{name} {i + 1}", x.get("who", ""), x.get("why", "")], mine=(1, 2))
    p.row(["파행이 있었는지", "", m.get("trouble", "")], mine=(2,)); p.row(["소감", "", m.get("feel", "")], mine=(2,))
    p.w.row_dimensions[p.w.max_row].height = max(150, p.w.row_dimensions[p.w.max_row].height or 0)
    f = io.BytesIO(); wb.save(f); f.seek(0)
    return f, f"{d['short']}{m.get('name', '')}.xlsx"
