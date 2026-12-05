<div align="center">

# NAME TAG

### AI-Powered Brand Intelligence Platform

**Research · Evidence · Intelligence · Strategy**

데이터와 근거를 기반으로 브랜드의 방향을 설계합니다.

![Python](https://img.shields.io/badge/Python-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![React](https://img.shields.io/badge/React-20232A?logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Gemini](https://img.shields.io/badge/Google-Gemini-4285F4)
![Status](https://img.shields.io/badge/Status-Active%20Development-orange)

[프로젝트 소개](#overview) · [빠른 실행](#quick-start) · [개발 현황](#project-status) · [문서](#documentation)

</div>

## Overview

브랜드 전략을 AI에게 한 번 질문하는 것과, 조사 근거를 관리하며 일관된 전략 보고서를 만드는 것은 다른 문제입니다.

NAME TAG는 브랜드 정보, 사용자 인터뷰, 외부 자료 및 분석 결과를 연결하여 구조화된 브랜드·비즈니스 전략 보고서를 제작하는 프로젝트입니다.

현재는 개별 브랜드 보고서 제작에 집중하며, 장기적으로 산업·소비자·문화·디자인의 변화를 분석하는 Brand Intelligence Platform으로 확장하는 것을 목표로 합니다.

> 정보는 근거가 되고, 근거는 인사이트가 되며, 인사이트는 브랜드의 방향이 된다.

**대상 사용자:** 초기 창업자, 브랜드 기획자, 리서치 및 전략 분석가.

## Why NAME TAG?

| 해결하려는 문제 | NAME TAG의 접근 |
|---|---|
| 분석 결과가 여러 대화에 흩어짐 | 브랜드별 작업 데이터와 구조화된 보고서 |
| AI가 생성한 사실의 근거가 불명확함 | 출처 및 인용문 관리, 사용자 검토 |
| 분석 페이지마다 결과가 달라짐 | 페이지 계약, 참조 ID, 의존성 및 검증 |
| 전략 문서를 다시 편집하기 어려움 | 페이지·필드 편집과 재생성, JSON 내보내기 |
| 분석을 공유하기 어려움 | PDF 및 데이터 번들 내보내기 |

핵심 원칙은 Evidence First, Data Integrity, Traceability, Human-in-the-Loop입니다. 검증되지 않은 사실을 확정하지 않으며, 근거 부족과 AI의 전략적 제안을 구분하는 방향으로 개발합니다.

## Product Preview

현재 공개된 README에는 최신 실행 화면 및 검증된 샘플 보고서가 첨부되어 있지 않습니다. 실제 실행 화면, 시장조사 검토 화면, PDF·JSON 샘플은 검증 후 추가할 예정입니다.

## Core Features

| 기능 | 현재 범위 |
|---|---|
| Brand Definition | 브랜드명, 업종, 타깃, 분위기, 키워드 |
| AI Interview | 맞춤 질문, 답변 관리 및 후속 분석 |
| Market Research | 조사 계획, Crossref 자료 수집, 근거 후보 추출 및 검토 |
| Evidence Management | 출처 연결, 인용문 검사, AI 의미 검수 및 사용자 승인 |
| Brand Intelligence | 페르소나, VPC, Value-Fit, 포지셔닝, 비즈니스 전략 |
| Report Studio | 페이지별 생성·편집·재생성, PDF·JSON 출력 |
| Workspace | 브라우저 기반 작업 저장·복원 및 데이터 내보내기 |

위 표는 구현 범위를 요약한 것으로 모든 기능의 실제 실행 검증을 보장하지 않습니다. 시장조사 근거의 완전한 자동 반영, 전문 검토 및 독립 출처 교차 검증은 아직 완료되지 않았습니다.

### Report System

00~24번 논리적 페이지 계약을 기반으로 보고서를 구성합니다. 선택 항목과 출력 레이아웃에 따라 실제 PDF 페이지 수는 달라질 수 있습니다.

- 브랜드 정의 및 Brand DNA
- 시장·경쟁 환경 및 고객 분석
- 페르소나, Value Proposition Canvas, Value-Fit
- 포지셔닝, SWOT/TOWS 및 비즈니스 전략
- 선택형 Lean Canvas(17), Character Identity(21)
- 출처 및 참고자료

출력 형식: PDF, JSON, ZIP(지원되는 작업 내보내기 흐름).

## Quick Start

### 1. 준비

권장 환경: Python 3.10+, Node.js 22, npm, Git, [Gemini API 키](https://aistudio.google.com/apikey). 모든 버전 조합의 호환성을 보장하지는 않습니다.

```bash
git clone https://github.com/Joseph-Ai-py/Name_Tag.git
cd Name_Tag
```

Codespaces에서는 이미 복제된 저장소를 사용합니다. Node.js가 없고 NVM이 제공되는 경우 `nvm install 22` 및 `nvm use 22`를 실행합니다.

### 2. 백엔드 설정

Linux / macOS / Codespaces:

```bash
python -m venv .venv
source .venv/bin/activate
python -m pip install -r backend/requirements.txt
cp -n backend/.env.example backend/.env
```

Windows PowerShell:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r backend/requirements.txt
if (-not (Test-Path backend\.env)) {
    Copy-Item backend\.env.example backend\.env
}
```

`backend/.env`의 Gemini API 키를 설정합니다. 모델 및 이미지 관련 설정은 [환경변수 예시](backend/.env.example)를 참고합니다. 실제 키는 커밋하지 않습니다.

저장소 최상위에서 실행:

```bash
python -m uvicorn backend.main:app --reload --host 0.0.0.0 --port 8000
```

### 3. 프런트엔드 실행

별도 터미널에서:

```bash
cd frontend
npm install
npm run dev -- --host 0.0.0.0
```

| 서비스 | 주소 |
|---|---|
| Web | http://localhost:5173 |
| Swagger | http://localhost:8000/docs |
| Health | http://localhost:8000/health |

Codespaces에서는 PORTS 탭의 5173 포트를 브라우저에서 엽니다. 개발 포트는 Private을 권장합니다.

### Docker

환경변수 설정 후 저장소 최상위에서 `docker compose up --build`를 실행하고 http://localhost:3000 에 접속합니다.

### Streamlit 실험 버전

기존 Streamlit MVP는 `experiments/streamlit/`, 대화형 실험은 `experiments/streamlit/v2/`에 보존되어 있습니다. 현재 루트 앱과 기능 동등성이 검증된 버전은 아닙니다.

독립 환경 및 실행 관련 사항은 [실험 코드 안내](experiments/README.md)를 참고하세요. 최신 기능 동기화 및 실행 검증은 별도 과제입니다.

## Usage

1. 브랜드 기본 정보를 입력합니다.
2. AI 인터뷰를 진행하고 답변을 저장합니다.
3. 시장조사 계획을 생성하고 자료 및 근거 후보를 검토합니다.
4. 필요한 근거를 승인하고 준비된 보고서 페이지를 생성합니다.
5. 분석 결과를 편집하거나 재생성합니다.
6. PDF 또는 JSON 등 지원 형식으로 내보냅니다.

시장조사 결과가 모든 보고서 필드에 자동으로 반영되는 것은 아닙니다. 브라우저 저장 데이터는 기기 간 자동 동기화되지 않습니다.

## Architecture

현재 루트 앱의 주요 구성 요소를 단순화한 개념도입니다.

```mermaid
flowchart LR
    U[User] --> F[React]
    F --> B[FastAPI]
    F --> W[Browser Workspace]
    B --> G[Gemini]
    B --> R[Research Services]
    R --> C[Crossref]
    B --> P[Report Contracts and Validation]
    P --> PDF[PDF Export]
    W --> J[JSON / ZIP]
```

장기 목표는 Source → Document → Evidence → Finding → Insight → Trend → Report의 추적 가능한 데이터 흐름입니다. 전체 도메인 모델 및 자동 조사·보고서 연동은 개발 중입니다.

| 계층 | 기술 |
|---|---|
| Frontend | React, TypeScript, Vite |
| Backend | Python, FastAPI, Pydantic, Uvicorn |
| AI & Research | Gemini, Crossref |
| Storage & Export | LocalStorage, JSON, PDF, SHA-256 |
| Development | Pytest, Vitest, GitHub Actions, Docker |
| Experiments | Streamlit |

### Repository Structure

```text
Name_Tag/
├── backend/
│   ├── routers/
│   ├── services/
│   ├── schemas/
│   ├── prompts/
│   └── tests/
├── frontend/
│   └── src/
├── experiments/
│   └── streamlit/
│       └── v2/
├── docs/
└── .github/
```

루트 앱은 report-v2 API를 사용합니다. 별도 V2 연구 아키텍처와 레거시 실험은 현재 제품과 구분합니다.

### API

전체 요청·응답 계약은 실행 중인 서버의 Swagger를 기준으로 확인합니다.

| Method | Endpoint |
|---|---|
| GET | /health |
| GET | /api/report-v2/meta |
| POST | /api/report-v2/plan |
| POST | /api/report-v2/interviews/{interview_id} |
| POST | /api/report-v2/pages/{page_id} |
| POST | /api/report-v2/pages/{page_id}/field-candidate |
| POST | /api/report-v2/quick-research |
| POST | /api/report-v2/market-research/plan |
| POST | /api/report-v2/market-research/collect |
| POST | /api/report-v2/market-research/evidence |
| POST | /api/report-v2/market-research/review |
| POST | /api/pdf/generate-v2 |

## Project Status

**Active development — 운영 환경 인수 검증 미완료.**

문서 조사 기준: 2026-12-05, main `830d4fba2fe808370a7bf29ffed6f999fdf7be9c`. 이 문서 갱신 자체는 실행 검증이 아닙니다.

| 영역 | 구현·검증 상태 |
|---|---|
| 브랜드·인터뷰·보고서 | 기본 구현, 전체 실제 사용자 흐름 검증 필요 |
| 시장조사 | 구현 존재, 실제 Gemini 통합 검증 필요 |
| 근거 자동 반영 | 개선 중 |
| 저장·복원·내보내기 | 구현 존재, 전체 회귀 및 사용자 검증 필요 |
| Streamlit | 레거시 보존, 최신 기능 동기화 미검증 |
| 성능·비용·배포 | 측정 및 운영 검증 필요 |

최근 사용자 테스트에서는 08번 페르소나 검증 오류 및 시장조사 계획 HTTP 502가 보고되었습니다. 현재 기준 커밋에서 해결 여부는 별도 재현 테스트가 필요합니다.

### Verification

저장소 최상위:

```bash
python -m pytest backend/tests
```

프런트엔드:

```bash
cd frontend
npm test -- --run
npm run build
```

[GitHub Actions](https://github.com/Joseph-Ai-py/Name_Tag/actions) 및 [Workspace QA/UAT 기록](docs/v1-workspace-integrity-uat.md)을 참고합니다.

모의 테스트, 실제 AI 호출, PDF 시각 검수, 성능 측정, 사용자 인수 테스트는 별도로 기록합니다. 실행하지 않은 테스트는 합격으로 처리하지 않습니다.

### Troubleshooting & Security

- `npm: command not found`: Node.js 설치 및 NVM 활성화 확인.
- `ModuleNotFoundError`: 가상환경 및 requirements 설치 확인.
- Gemini 오류: API 키, 모델 지원, 할당량, 요청 스키마 및 서버 로그 확인.
- API 연결 오류: 백엔드 실행 및 `/health` 확인.
- HTTP 502는 외부 API 오류 또는 서버 내부 오류를 감쌀 수 있으므로 상태 코드만으로 원인을 단정하지 않습니다.

API 키와 민감한 브랜드 데이터는 공개하지 않습니다. 외부 자료를 신뢰된 명령으로 취급하지 않으며, 출처의 이용 조건을 준수합니다.

## Roadmap

| 단계 | 목표 |
|---|---|
| P0 | 시장조사 안정화, 승인 근거와 보고서 연결 |
| P1 | 저장·복원, JSON/PDF 무결성 및 실제 UAT |
| P2 | V2 및 Streamlit 기능 분석·통합 |
| P3 | 산업별 Trend Intelligence 및 BRAND 2026 |
| 이후 | 성능·비용 최적화, 계정·서버 저장, 운영 및 상용화 |

## Documentation

| 문서 | 내용 |
|---|---|
| [Report V2 Integration](docs/REPORT_V2_INTEGRATION.md) | 보고서 API 및 페이지 계약 |
| [Workspace Integrity & UAT](docs/v1-workspace-integrity-uat.md) | 상세 검증 기준 및 개발 이력 |
| [Experiments](experiments/README.md) | Streamlit 및 레거시 코드 |
| [GitHub Pull Requests](https://github.com/Joseph-Ai-py/Name_Tag/pulls) | 변경 및 검토 기록 |

개발은 PM → PL → DEV → QA → REV → PERF → DOC 순의 역할 기반 프로세스를 지향합니다. 기존 승인 명세를 보존하며, 검증 및 사용자 승인 없이 main 병합이나 배포를 진행하지 않습니다.

## License & Author

라이선스 정책은 미확정입니다. 소스 공개가 자유로운 복제·수정·재배포 또는 상업적 이용 허가를 의미하지 않습니다.

**Joseph** · [GitHub](https://github.com/Joseph-Ai-py)

Artificial Intelligence · Brand Intelligence · Data Analysis · Web Development

---

<div align="center">

**From Information to Intelligence.**  
**From Intelligence to Strategy.**

© 2026 NAME TAG

</div>
