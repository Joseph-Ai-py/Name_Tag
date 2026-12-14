# NAME TAG Studio 시작하기

## 설치 없이 보고서 만들기

1. 압축을 풀고 `NAME_TAG.html`을 Chrome 또는 Edge에서 엽니다. 미리보기 앱에서 버튼이 동작하지 않으면 파일을 내려받아 브라우저에서 여세요.
2. 처음에는 **예시로 시작하기 → 보고서 바로 보기**로 다시담 자료를 살펴보세요. 교육용 가상 자료입니다.
3. 내 사업을 시작하려면 **자료 준비**에서 사용할 AI를 하나 고릅니다. 아이디어와 함께 **지침 복사**를 누른 다음 해당 서비스의 새 대화에 붙여 넣습니다. AI를 쓰지 않으면 **직접 작성하기** 또는 **새 작업 시작**을 누르세요.
4. 답변 JSON을 붙여 넣거나 파일을 선택한 뒤 **불러오기**를 누릅니다. 두 번째 조사 결과는 **현재 작업에 합치기**로 추가합니다. 사업명은 동일해야 합니다.
5. 출처를 직접 열어 원문과 주장의 뜻, 날짜가 맞는지 확인하고 채택합니다. 잘 모르는 수치는 가정으로 둡니다. 인터뷰에서 빠진 답만 채우고 전략을 수정하세요.
6. **보고서 → 인쇄 · PDF로 저장**을 선택합니다. A4, 여백 없음, 100%, 배경 그래픽 켜기, 브라우저 머리글과 바닥글 끄기를 권장합니다. 작업을 계속할 때는 상단의 **작업 파일 저장**을 누르세요.

인터넷은 사용자가 직접 외부 AI를 쓰거나 링크를 열 때 필요합니다. 기본 편집과 PDF 인쇄는 외부 모델을 호출하지 않습니다. 브라우저에 현재 프로젝트 하나와 교체 전 백업 하나를 저장합니다. 브라우저 설정과 파일 경로에 따라 저장이 제한될 수 있으므로 중요한 자료는 JSON으로 내려받으세요. 다른 기기에서 불러올 때는 근거와 시장 수치를 다시 검토합니다. 공유용 PDF와 달리 작업 JSON에는 미채택 정보도 담깁니다. 공용 기기 사용 후 저장 및 개인정보 안내에서 기록을 지우세요.

## 추가 기능이 필요한 경우

Python 3.11 이상과 한글 글꼴을 준비합니다. 압축을 푼 디렉터리에서 아래 명령을 실행하세요. Windows에서는 `python` 대신 `py`를 사용할 수 있습니다. macOS나 Linux에서는 `python3`를 사용할 수 있습니다.

```sh
python -m venv .venv
```

Windows PowerShell에서 실행합니다.

```powershell
.venv\Scripts\python.exe -m pip install -r requirements.txt
.venv\Scripts\python.exe -m playwright install chromium
.venv\Scripts\python.exe start.py
```

macOS 또는 Linux 터미널에서 실행합니다.

```sh
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m playwright install chromium
.venv/bin/python start.py
```

브라우저가 열리지 않으면 http://127.0.0.1:8742/ 를 여세요. `Ctrl+C`로 종료합니다. HTML 파일과 실행기 주소는 브라우저 저장 공간이 다르므로 작업 파일로 옮기세요. 실행기는 선택한 공개 HTTPS 텍스트의 **원문 대조**, PDF 직접 다운로드, PDF와 JSON 묶음, PPTX를 지원합니다. 모델은 설정하지 않아도 됩니다.

[프로젝트와 업데이트](https://github.com/Joseph-Ai-py/Name_Tag)
