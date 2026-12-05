import json
from unittest.mock import patch
import pytest
from fastapi import HTTPException
from pydantic import ValidationError
from backend.services.market_research import Scope, Plan, PlanRequest, CollectRequest, plan_research, collect_research
from backend.services import gemini_service
from backend.services.gemini_service import GeminiRequestError
from backend.prompts.nametag_prompts_v2 import REPORT_PAGE_SPECS
from backend.routers.report_v2 import create_market_research_plan, execute_market_research


def question(page="11",query="retail market Korea"):
    return {"page_id":page,"field":REPORT_PAGE_SPECS[page]["fields"][0],"question":"What evidence is available?","query":query}


def test_plan_uses_scope_without_searching():
    scope=Scope(industry="grocery retail",audience="households",region="Korea",page_ids=["11"])
    with patch("backend.services.market_research.request_gemini_with_schema",return_value={"questions":[question()]}) as ai, patch("backend.services.market_research.discover") as search:
        assert plan_research(scope).questions[0].page_id=="11"
        assert "grocery retail" in ai.call_args.args[0]
        assert "Korea" in ai.call_args.args[0]
        search.assert_not_called()


def test_unrequested_page_and_unknown_field_rejected():
    scope=Scope(industry="coffee",page_ids=["11"])
    with patch("backend.services.market_research.request_gemini_with_schema",return_value={"questions":[question("12")]}):
        with pytest.raises(ValueError):
            plan_research(scope)
    with pytest.raises(ValidationError):
        Plan.model_validate({"questions":[{**question(),"field":"invented"}]})


def test_consent_required_before_external_calls():
    scope=Scope(industry="coffee",page_ids=["11"])
    plan=Plan.model_validate({"questions":[question()]})
    with patch("backend.routers.report_v2.plan_research") as ai, patch("backend.routers.report_v2.collect_research") as search:
        with pytest.raises(HTTPException) as error:
            create_market_research_plan(PlanRequest(scope=scope))
        assert error.value.status_code==403
        with pytest.raises(HTTPException) as error:
            execute_market_research(CollectRequest(plan=plan))
        assert error.value.status_code==403
        ai.assert_not_called()
        search.assert_not_called()


def test_provider_calls_linked_deduplicated_and_not_approved():
    plan=Plan.model_validate({"questions":[question(query="grocery Korea"),question(query="retail Korea"),question(query="failed query")]})
    row={"doi":"10.1234/example","title":"fixture","publisher":"fixture","url":"https://doi.org/10.1234/example"}
    with patch("backend.services.market_research.discover",side_effect=[[row],[row],TimeoutError()]) as search:
        result=collect_research(plan)
    assert [x.args[0] for x in search.call_args_list]==["grocery Korea","retail Korea","failed query"]
    assert len(result["sources"])==1
    assert result["sources"][0]["approved"] is False
    assert result["attempts"][0]["source_ids"]==result["attempts"][1]["source_ids"]
    assert result["attempts"][2]["status"]=="failed"
    assert not result["attempts"][2]["source_ids"]
    assert result["report_ready"] is False


def test_duplicate_and_over_budget_queries_rejected():
    with pytest.raises(ValidationError):
        Plan.model_validate({"questions":[question(),question()]})
    with pytest.raises(ValidationError):
        Plan.model_validate({"questions":[question(query=f"query {i}") for i in range(5)]})


def test_market_plan_gemini_errors_are_redacted_and_classified(monkeypatch):
    class RateLimitError(Exception):
        code = 429

        def __str__(self):
            return "quota exceeded for sensitive prompt and api-key-value"

    class Models:
        def generate_content(self, **_kwargs):
            raise RateLimitError()

    class FakeClient:
        models = Models()

    monkeypatch.setattr(gemini_service.genai, "Client", lambda **_kwargs: FakeClient())
    monkeypatch.setattr(gemini_service, "GEMINI_API_KEY", "test-key")
    scope = Scope(industry="coffee", page_ids=["11"])

    with pytest.raises(GeminiRequestError) as caught:
        plan_research(scope)

    assert caught.value.category == "rate_limited"
    assert caught.value.status_code == 429
    assert caught.value.retryable is True
    assert "429" in str(caught.value)
    assert "sensitive prompt" not in str(caught.value)
    assert "api-key-value" not in str(caught.value)


def test_market_plan_retries_one_timeout_then_returns_plan(monkeypatch):
    class Models:
        calls = 0

        def generate_content(self, **_kwargs):
            self.calls += 1
            if self.calls == 1:
                raise TimeoutError("private brand details")
            return type(
                "Response",
                (),
                {"text": json.dumps({"questions": [question()]}), "parsed": None},
            )()

    models = Models()
    monkeypatch.setattr(
        gemini_service.genai,
        "Client",
        lambda **_kwargs: type("Client", (), {"models": models})(),
    )
    monkeypatch.setattr(gemini_service, "GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(gemini_service.time, "sleep", lambda _seconds: None)

    plan = plan_research(Scope(industry="coffee", page_ids=["11"]))

    assert plan.questions[0].query == "retail market Korea"
    assert models.calls == 2


@pytest.mark.parametrize(
    ("category", "status", "retryable", "http_status"),
    [
        ("invalid_request", 400, False, 400),
        ("authentication_failed", 401, False, 401),
        ("permission_denied", 403, False, 403),
        ("resource_not_found", 404, False, 404),
        ("rate_limited", 429, True, 429),
        ("provider_unavailable", 500, True, 500),
        ("provider_unavailable", 503, True, 503),
        ("timeout", 504, True, 504),
        ("timeout", None, True, 504),
        ("invalid_response", None, False, 502),
    ],
)
def test_market_plan_returns_safe_typed_provider_errors(
    category, status, retryable, http_status
):
    error = GeminiRequestError(category, status, retryable)
    request = PlanRequest(
        scope=Scope(industry="coffee", page_ids=["11"]),
        consent=True,
    )

    with patch("backend.routers.report_v2.plan_research", side_effect=error):
        with pytest.raises(HTTPException) as caught:
            create_market_research_plan(request)

    assert caught.value.status_code == http_status
    assert caught.value.detail["code"] == category
    assert caught.value.detail["retryable"] is retryable
    assert isinstance(caught.value.detail["message"], str)


def test_gemini_transient_errors_retry_but_incidental_status_text_does_not(monkeypatch):
    class ServiceUnavailable(Exception):
        code = 503

    class Models:
        calls = 0

        def generate_content(self, **_kwargs):
            self.calls += 1
            if self.calls == 1:
                raise ServiceUnavailable("temporarily unavailable")
            return type("Response", (), {"text": '{"questions": []}', "parsed": None})()

    models = Models()

    class FakeClient:
        def __init__(self, **_kwargs):
            self.models = models

    monkeypatch.setattr(gemini_service.genai, "Client", FakeClient)
    monkeypatch.setattr(gemini_service, "GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(gemini_service.time, "sleep", lambda _seconds: None)

    with pytest.raises(GeminiRequestError) as caught:
        gemini_service.request_gemini_with_schema(
            "prompt", Plan, max_retries=1
        )
    assert models.calls == 2  # second response fails local Plan validation, without retrying
    assert caught.value.category == "invalid_response"
    assert caught.value.retryable is False

    class IncidentalStatusError(Exception):
        def __str__(self):
            return "customer text contains 503 but is not a provider status"

    class FailingModels:
        calls = 0

        def generate_content(self, **_kwargs):
            self.calls += 1
            raise IncidentalStatusError()

    failing_models = FailingModels()
    monkeypatch.setattr(
        gemini_service.genai,
        "Client",
        lambda **_kwargs: type("Client", (), {"models": failing_models})(),
    )
    with pytest.raises(GeminiRequestError) as caught:
        gemini_service.request_gemini_with_schema(
            "prompt", Plan, max_retries=3
        )
    assert failing_models.calls == 1
    assert caught.value.retryable is False
