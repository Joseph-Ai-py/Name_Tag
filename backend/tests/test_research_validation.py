import hashlib
from unittest.mock import patch
import pytest
from fastapi import HTTPException
from backend.prompts.nametag_prompts_v2 import REPORT_PAGE_SPECS
from backend.services.research_validation import ReviewRequest, review_evidence
from backend.routers.report_v2 import review_market_evidence

TEXT = "The sample included 250 adult customers in one city."
CANDIDATE = {"excerpt": TEXT, "finding": "250 adult customers", "limitation": "One city"}
QUESTION = {"page_id":"11","field":REPORT_PAGE_SPECS["11"]["fields"][0],"question":"Customer sample?","query":"customer study"}
DIMENSIONS = {k:"supported" for k in ("meaning","units","population","geography","period","relevance")}


def req(**updates):
    return ReviewRequest(**{"doi":"10.1234/example","question":QUESTION,"abstract_sha256":hashlib.sha256(TEXT.encode()).hexdigest(),"candidates":[CANDIDATE],"consent":True,**updates})


def assessment(**updates):
    return {"index":0,**DIMENSIONS,"reason":"Abstract only",**updates}


def test_review_refetches_source_and_preserves_candidate_without_approval():
    with patch("backend.services.research_validation.fetch_abstract",return_value={"text":TEXT,"truncated":False}) as fetch, patch("backend.services.research_validation.request_gemini_with_schema",return_value={"reviews":[assessment()]}) as ai:
        result=review_evidence(req())
        fetch.assert_called_once_with("10.1234/example")
        assert TEXT in ai.call_args.args[0]
        assert result["reviews"][0]["status"]=="review_supported"
        assert result["reviews"][0]["candidate"]==CANDIDATE
        assert result["approved"] is False
        assert result["report_ready"] is False


@pytest.mark.parametrize("dimensions,truncated,expected",[
    ({"units":"contradicted"},False,"contradicted"),
    ({"geography":"insufficient"},False,"insufficient"),
    ({},True,"insufficient"),
])
def test_conservative_verdict(dimensions,truncated,expected):
    with patch("backend.services.research_validation.fetch_abstract",return_value={"text":TEXT,"truncated":truncated}), patch("backend.services.research_validation.request_gemini_with_schema",return_value={"reviews":[assessment(**dimensions)]}):
        assert review_evidence(req())["reviews"][0]["status"]==expected


def test_changed_source_blocks_ai_review():
    with patch("backend.services.research_validation.fetch_abstract",return_value={"text":"Changed abstract","truncated":False}), patch("backend.services.research_validation.request_gemini_with_schema") as ai:
        with pytest.raises(ValueError,match="Source changed"):
            review_evidence(req())
        ai.assert_not_called()


def test_bad_candidate_index_rejected():
    with patch("backend.services.research_validation.fetch_abstract",return_value={"text":TEXT,"truncated":False}), patch("backend.services.research_validation.request_gemini_with_schema",return_value={"reviews":[assessment(index=1)]}):
        with pytest.raises(ValueError,match="indices"):
            review_evidence(req())


def test_consent_gate():
    with patch("backend.routers.report_v2.review_evidence") as review:
        with pytest.raises(HTTPException) as error:
            review_market_evidence(req(consent=False))
        assert error.value.status_code==403
        review.assert_not_called()
