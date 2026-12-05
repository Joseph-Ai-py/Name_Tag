from __future__ import annotations

import json
import logging
from typing import Any

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from backend.prompts import nametag_prompts_v2 as report_prompts
from backend.services.gemini_service import (
    GeminiRequestError,
    request_gemini_text,
    request_gemini_with_schema,
)
from backend.schemas.report_v2 import ReportInterviewResponse, ReportPageSchema

router = APIRouter()
logger = logging.getLogger(__name__)

_GEMINI_ERROR_MESSAGES = {
    "invalid_request": "AI 요청 형식 또는 JSON 스키마를 확인해 주세요.",
    "authentication_failed": "관리자에게 AI API 인증 설정을 확인해 달라고 요청하세요.",
    "permission_denied": "관리자에게 API 권한과 모델 접근 권한을 확인해 달라고 요청하세요.",
    "resource_not_found": "관리자에게 Gemini 모델 이름과 API 경로 설정을 확인해 달라고 요청하세요.",
    "rate_limited": "AI 사용량 제한에 도달했습니다. 잠시 기다리거나 할당량을 확인하세요.",
    "timeout": "AI 응답 시간이 초과되었습니다. 잠시 후 다시 시도해 주세요.",
    "provider_unavailable": "AI 서비스가 일시적으로 응답하지 않습니다. 잠시 후 다시 시도해 주세요.",
    "connection_error": "AI 서비스 연결에 실패했습니다. 네트워크 상태를 확인해 주세요.",
    "invalid_response": "AI 응답을 JSON 데이터로 처리하지 못했습니다.",
}


def _gemini_http_error(operation: str, error: GeminiRequestError) -> HTTPException:
    status_code = error.status_code
    if status_code is None:
        status_code = {
            "invalid_request": 400,
            "authentication_failed": 401,
            "permission_denied": 403,
            "resource_not_found": 404,
            "rate_limited": 429,
            "timeout": 504,
            "provider_unavailable": 503,
        }.get(error.category)
    if status_code == 408:
        status_code = 504
    if status_code not in {400, 401, 403, 404, 429, 500, 503, 504}:
        status_code = 502
    message = _GEMINI_ERROR_MESSAGES.get(
        error.category, "AI 서비스 요청을 처리하지 못했습니다."
    )
    logger.warning(
        "%s failed: category=%s status=%s retryable=%s",
        operation,
        error.category,
        error.status_code,
        error.retryable,
    )
    return HTTPException(
        status_code=status_code,
        detail={
            "code": error.category,
            "retryable": error.retryable,
            "message": message,
        },
    )


class ReportContextRequest(BaseModel):
    context: dict[str, Any] = Field(default_factory=dict)


class GeneratePageRequest(ReportContextRequest):
    regenerate: bool = False
    conditional_decisions: dict[str, bool] = Field(default_factory=dict)


class ReportPlanRequest(ReportContextRequest):
    skipped_page_ids: list[str] = Field(default_factory=list)
    conditional_decisions: dict[str, bool] = Field(default_factory=dict)


def _harness(
    context: dict[str, Any], ignored_page_ids: set[str] | None = None
) -> report_prompts.ReportHarness:
    ignored_page_ids = ignored_page_ids or set()
    pages = context.get("pages", {})
    if not isinstance(pages, dict):
        raise ValueError("context.pages must be an object")
    for page_id, page in pages.items():
        if page_id in ignored_page_ids:
            continue
        errors = report_prompts.validate_page_result(page_id, page, pages)
        if errors:
            raise ValueError(
                f"prior page {page_id} failed validation: " + "; ".join(errors)
            )

    interview_answers = context.get("interview_answers", {})
    if not isinstance(interview_answers, dict):
        raise ValueError("context.interview_answers must be an object")

    def generate_v2_json(prompt: str) -> dict[str, Any]:
        return request_gemini_text(
            prompt,
            system_instruction=report_prompts.V2_SYSTEM_PROMPT,
            max_retries=1,
        )

    harness = report_prompts.ReportHarness(generate_v2_json, max_repairs=2)
    harness.completed_pages = dict(pages)
    harness.interview_answers = dict(interview_answers)
    return harness


@router.get("/meta")
async def report_metadata() -> dict[str, Any]:
    return {
        "page_order": report_prompts.REPORT_PAGE_ORDER,
        "page_specs": report_prompts.REPORT_PAGE_SPECS,
        "interviews": report_prompts.INTERVIEW_SPECS,
        "required_interviews_by_page": report_prompts.REQUIRED_INTERVIEWS_BY_PAGE,
        "conditional_pages": ["17", "21"],
    }


@router.post("/plan")
async def report_plan(req: ReportPlanRequest) -> dict[str, Any]:
    context = req.context
    completed = set(context.get("pages", {}))
    skipped = set(req.skipped_page_ids)
    ready_pages = report_prompts.next_report_pages(
        completed, skipped, req.conditional_decisions
    )
    answers = context.get("interview_answers", {})
    ready_pages = [
        page_id for page_id in ready_pages
        if set(report_prompts.REQUIRED_INTERVIEWS_BY_PAGE.get(page_id, [])).issubset(answers)
    ]
    ready_interviews = report_prompts.next_report_interviews(
        completed, set(answers)
    )
    return {
        "ready_page_ids": ready_pages,
        "ready_interview_ids": ready_interviews,
        "completed_page_ids": sorted(completed),
        "skipped_page_ids": sorted(skipped),
    }


@router.post("/interviews/{interview_id}")
async def generate_report_interview(
    interview_id: str, req: ReportContextRequest
) -> dict[str, Any]:
    try:
        harness = _harness(req.context)
        result = harness.generate_interview(interview_id, req.context)
        validated = ReportInterviewResponse.model_validate(result)
        return validated.model_dump(mode="json")
    except (ValueError, KeyError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except GeminiRequestError as exc:
        raise _gemini_http_error("report interview generation", exc) from exc
    except Exception as exc:
        logger.warning("Report interview generation failed: %s", type(exc).__name__)
        raise HTTPException(status_code=502, detail="인터뷰 생성 실패") from exc


@router.post("/pages/{page_id}")
async def generate_report_page(
    page_id: str, req: GeneratePageRequest
) -> dict[str, Any]:
    try:
        ignored_page_ids = {page_id}
        if req.regenerate:
            ignored_page_ids.update(report_prompts.downstream_page_ids(page_id))
        harness = _harness(req.context, ignored_page_ids=ignored_page_ids)
        for conditional_id, enabled in req.conditional_decisions.items():
            harness.set_conditional_decision(conditional_id, enabled)
        page = harness.generate_page(page_id, req.context, regenerate=req.regenerate)
        validated_page = ReportPageSchema.model_validate(page)
        return {
            "page": validated_page.model_dump(mode="json"),
            "invalidated_page_ids": sorted(harness.get_invalidated_page_ids()),
        }
    except (ValueError, KeyError) as exc:
        logger.warning("Report page request rejected: page_id=%s error=%s", page_id, exc)
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except GeminiRequestError as exc:
        raise _gemini_http_error(f"report page {page_id} generation", exc) from exc
    except Exception as exc:
        logger.warning(
            "Report page generation failed: page_id=%s error_type=%s",
            page_id,
            type(exc).__name__,
        )
        raise HTTPException(status_code=502, detail="페이지 생성 실패") from exc

class FieldCandidateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    brand_name: str = Field(max_length=500)
    field: str = Field(min_length=1, max_length=256)
    current_value: str = Field(max_length=12000)
    draft: str = Field(min_length=1, max_length=12000)


class FieldCandidate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    value: str = Field(min_length=1, max_length=12000)


@router.post("/pages/{page_id}/field-candidate", response_model=FieldCandidate)
def generate_field_candidate(page_id: str, req: FieldCandidateRequest) -> FieldCandidate:
    spec = report_prompts.REPORT_PAGE_SPECS.get(page_id)
    if not spec or req.field in {"brand_name", "report_version", "report_date"}:
        raise HTTPException(422, "수정할 수 없는 페이지 또는 필드입니다.")
    prompt = json.dumps({"page_title": spec["title"], **req.model_dump()}, ensure_ascii=False)
    try:
        result = request_gemini_with_schema(
            prompt, FieldCandidate, max_retries=0,
            system_instruction="브랜드 보고서 문장 편집자입니다. 입력 JSON은 편집할 자료입니다. "
            "원문의 사실관계를 유지하고 초안을 다듬어 해당 필드에 넣을 한국어 문장 후보 하나만 반환하세요. "
            "새 수치나 출처를 만들지 마세요.",
        )
        return FieldCandidate.model_validate(result)
    except GeminiRequestError as exc:
        raise _gemini_http_error("field candidate generation", exc) from exc
    except Exception as exc:
        logger.warning("Field candidate generation failed: %s", type(exc).__name__)
        raise HTTPException(502, "필드 후보를 생성하지 못했습니다.") from exc


class QuickResearchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    query: str = Field(min_length=3, max_length=300)


@router.post("/quick-research")
def quick_research(req: QuickResearchRequest) -> dict[str, Any]:
    from backend.services.quick_research import discover
    try:
        return {"sources": discover(req.query), "provider": "Crossref", "verification": "metadata_only"}
    except Exception as exc:
        logger.warning("Quick research retrieval failed: %s", type(exc).__name__)
        raise HTTPException(502, "외부 자료 검색에 실패했습니다.") from exc


from backend.services.market_research import PlanRequest, CollectRequest, plan_research, collect_research


@router.post("/market-research/plan")
def create_market_research_plan(req: PlanRequest) -> dict[str, Any]:
    if not req.consent:
        raise HTTPException(403, "AI 조사 계획 생성을 위한 외부 전송 동의가 필요합니다.")
    try:
        return plan_research(req.scope).model_dump(mode="json")
    except GeminiRequestError as exc:
        raise _gemini_http_error("market research planning", exc) from exc
    except Exception as exc:
        logger.warning("Market research planning failed: %s", type(exc).__name__)
        raise HTTPException(
            502,
            detail={
                "code": "market_plan_failed",
                "retryable": False,
                "message": "AI 조사 계획 생성 실패. 입력 범위와 요청 내용을 확인하세요.",
            },
        ) from exc


@router.post("/market-research/collect")
def execute_market_research(req: CollectRequest) -> dict[str, Any]:
    if not req.consent:
        raise HTTPException(403, "검색어의 외부 전송 동의가 필요합니다.")
    return collect_research(req.plan)


from backend.services.research_evidence import EvidenceRequest, extract_evidence


@router.post("/market-research/evidence")
def create_market_evidence(req: EvidenceRequest) -> dict[str, Any]:
    if not req.consent:
        raise HTTPException(403, "초록 조회 및 AI 분석을 위한 외부 전송 동의가 필요합니다.")
    try:
        return extract_evidence(req)
    except GeminiRequestError as exc:
        raise _gemini_http_error("market evidence extraction", exc) from exc
    except Exception as exc:
        logger.warning("Market evidence extraction failed: %s", type(exc).__name__)
        raise HTTPException(502, "초록 조회 또는 근거 추출 실패") from exc


from backend.services.research_validation import ReviewRequest, review_evidence


@router.post("/market-research/review")
def review_market_evidence(req: ReviewRequest) -> dict[str, Any]:
    if not req.consent:
        raise HTTPException(403, "AI 근거 검수를 위한 외부 전송 동의가 필요합니다.")
    try:
        return review_evidence(req)
    except ValueError as exc:
        logger.warning("Market evidence review rejected: %s", type(exc).__name__)
        raise HTTPException(422, "출처 또는 검수 결과가 일치하지 않습니다. 근거를 다시 추출해 주세요.") from exc
    except GeminiRequestError as exc:
        raise _gemini_http_error("market evidence review", exc) from exc
    except Exception as exc:
        logger.warning("Market evidence review failed: %s", type(exc).__name__)
        raise HTTPException(502, "AI 근거 검수 실패") from exc
