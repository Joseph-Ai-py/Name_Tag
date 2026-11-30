from unittest.mock import patch
import pytest
from fastapi import HTTPException
from pydantic import ValidationError
from backend.services.market_research import Scope, Plan, PlanRequest, CollectRequest, plan_research, collect_research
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
