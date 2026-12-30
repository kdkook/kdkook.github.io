# 주소로 여는 버전

설치 없이 주소만 누르면 열립니다: https://kdkook.github.io/audit/

파이썬으로 만든 이 앱을 브라우저 안에서 그대로 돌립니다([Pyodide](https://pyodide.org)). 서버가 없습니다. 그래서

- 적은 체크와 보고서는 보는 사람의 브라우저에만 남고, 다른 사람에게 보이지 않습니다.
- AI 키는 들어 있지 않습니다. 키 없이도 예시 국감, 영상 찾기, 체크, 다시 찾기, 보고서, 엑셀이 됩니다. **AI 켜기**에 OpenRouter 키를 넣으면 그 창에서만 AI를 씁니다. 키는 OpenRouter로만 가고 창을 닫으면 지워집니다.
- ChromaDB는 브라우저에 설치할 수 없어, 같은 코사인 유사도 계산을 넘파이로 직접 합니다(`boot.py`).
- 처음 열 때 약 20MB를 받습니다. 화면은 바로 나오고, 선배는 몇 초 뒤에 준비됩니다. 컴퓨터의 크롬을 권합니다.

`build.py`가 이 폴더의 파일과 앱을 묶어 웹에 올릴 폴더를 만듭니다. 함께 쓰는 공개 소프트웨어: Pyodide(MPL-2.0), NumPy(BSD), Flask(BSD), pypdf(BSD), openpyxl(MIT), Pretendard(OFL).
