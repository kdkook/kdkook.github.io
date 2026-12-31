# 주소로 여는 버전

설치 없이 주소만 누르면 열립니다: https://kdkook.github.io/audit/

파이썬으로 만든 이 앱을 브라우저 안에서 그대로 돌립니다([Pyodide](https://pyodide.org)). 서버가 없습니다. 그래서

- 적은 체크와 보고서는 보는 사람의 브라우저에만 남고, 다른 사람에게 보이지 않습니다.
- AI 키는 들어 있지 않습니다. 키 없이도 생중계 듣기, 말한 사람과 질의 시간 적기, 체크, 다시 찾기, 보고서, 엑셀이 됩니다. 이름표는 `static/ocr/`의 글자 읽기 AI가 보는 사람의 브라우저 안에서 읽습니다. **내 AI 키로 더 정확하게 듣기**에 OpenRouter 키를 넣으면 그 창에서만 AI를 씁니다. 키는 OpenRouter로만 가고 창을 닫으면 지워집니다.
- ChromaDB는 브라우저에 설치할 수 없어, 같은 코사인 유사도 계산을 넘파이로 직접 합니다(`boot.py`).
- 처음 열 때 약 20MB를 받습니다. 화면은 바로 나오고, 선배는 몇 초 뒤에 준비됩니다. 컴퓨터의 크롬을 권합니다.

- 유튜브 검색은 `finder.gs`를 구글 앱스 스크립트에 웹 앱으로 올려 둔 검색기에 묻습니다. 주소는 `static/tube.js`의 `FINDER`에 있습니다. `youtube-key.txt`에 유튜브 검색 키를 적으면 검색기 대신 그 키를 씁니다. 누구나 볼 수 있는 파일이니, 이 주소에서만 쓰이게 막아 둔 키만 적습니다.

`build.py`가 이 폴더의 파일과 앱을 묶어 웹에 올릴 폴더를 만듭니다. 함께 쓰는 공개 소프트웨어: Pyodide(MPL-2.0), NumPy(BSD), Flask(BSD), pypdf(BSD), openpyxl(MIT), Pretendard(OFL), Tesseract.js(Apache-2.0).
