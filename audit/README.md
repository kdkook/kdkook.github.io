# 주소로 여는 버전

설치 없이 주소만 누르면 열립니다: https://kdkook.github.io/audit/

파이썬으로 만든 이 앱을 브라우저 안에서 그대로 돌립니다([Pyodide](https://pyodide.org)). 서버가 없습니다. 그래서

- 적은 체크와 보고서는 보는 사람의 브라우저에만 남고, 다른 사람에게 보이지 않습니다.
- 키를 넣지 않아도 AI를 똑같이 씁니다. 키는 이 사이트의 어떤 파일에도 없습니다. `finder.gs`를 올려 둔 구글 앱스 스크립트가 키를 스크립트 속성(`AI_KEY`)에 갖고 대신 물어봅니다. 모델 하나만, 하루에 정한 돈(`DAY`, 기본 3달러)까지만, 한 사람은 그 절반까지만 씁니다.
- 하루치를 다 쓰면 크롬의 음성 인식과 `static/ocr/`의 글자 읽기 AI로 이어서 듣습니다.
- AI를 기다리는 동안에도 화면이 멈추지 않습니다. 크롬의 JSPI로 기다리는 일만 세워 두고 다른 요청을 받습니다(`boot.py`, `worker.js`).
- `llms.txt`, `sitemap.xml`, 구조화 데이터를 넣어 검색 엔진과 AI가 무엇을 하는 앱인지 읽을 수 있습니다.
- 뜻이 비슷한 문장도 AI 임베딩으로 찾습니다. 같은 스크립트가 글을 숫자로 바꿔 줍니다.
- ChromaDB는 브라우저에 설치할 수 없어, 같은 코사인 유사도 계산을 넘파이로 직접 합니다(`boot.py`).
- 처음 열 때 약 20MB를 받습니다. 화면은 바로 나오고, 선배는 몇 초 뒤에 준비됩니다. 컴퓨터의 크롬이나 엣지를 권합니다. 사파리와 파이어폭스처럼 JSPI가 없는 브라우저에서는 요청을 하나씩 차례로 처리합니다.

- 유튜브 검색과 영상 시각표(`?times=영상번호`)도 같은 스크립트에 묻습니다. 주소는 `static/common.js`의 `FINDER`와 `core/config.py`의 `RELAY`에 있습니다. `youtube-key.txt`에 유튜브 검색 키를 적으면 검색기 대신 그 키를 씁니다. 누구나 볼 수 있는 파일이니, 이 주소에서만 쓰이게 막아 둔 키만 적습니다.

`source/`에는 읽어 볼 수 있게 설명서(README.md, AGENT.md)와 코드를 두었습니다. 키와 쓰던 기록은 들어 있지 않습니다.

`build.py`가 이 폴더의 파일과 앱을 묶어 웹에 올릴 폴더를 만듭니다. 함께 쓰는 공개 소프트웨어: Pyodide(MPL-2.0), NumPy(BSD), Flask(BSD), pypdf(BSD), openpyxl(MIT), Pretendard(OFL), Tesseract.js(Apache-2.0), [LAME](https://lame.sourceforge.net)(LGPL). 점검 화면의 시험용 목소리는 Mimic 3의 KSS 목소리(CC BY-NC-SA 4.0)입니다.
