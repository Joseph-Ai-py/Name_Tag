import json
from unittest.mock import MagicMock, patch
import pytest
from fastapi import HTTPException
from backend.prompts.nametag_prompts_v2 import REPORT_PAGE_SPECS
from backend.services.research_evidence import EvidenceRequest, fetch_abstract, extract_evidence
from backend.routers.report_v2 import create_market_evidence

DOI = "10.1234/example"
TEXT = "The sample included 250 adult customers in one city."
QUESTION = {"page_id":"11","field":REPORT_PAGE_SPECS["11"]["fields"][0],"question":"Customer sample size?","query":"customer study"}


def request(consent=True):
    return EvidenceRequest(doi=DOI, question=QUESTION, consent=consent)


def test_abstract_retrieved_from_fixed_provider_and_markup_removed():
    response = MagicMock()
    response.__enter__.return_value.read.return_value = json.dumps({"message":{"DOI":DOI,"abstract":"<jats:p>"+TEXT+"</jats:p>"}}).encode()
    with patch("backend.services.research_evidence.build_opener") as opener:
        opener.return_value.open.return_value = response
        assert fetch_abstract(DOI) == {"text":TEXT,"truncated":False}
        assert opener.return_value.open.call_args.args[0].full_url == "https://api.crossref.org/works/10.1234%2Fexample"
        assert opener.return_value.open.call_args.kwargs["timeout"] == 8


def test_mismatched_doi_rejected():
    response = MagicMock()
    response.__enter__.return_value.read.return_value = b'{"message":{"DOI":"10.9999/other","abstract":"wrong"}}'
    with patch("backend.services.research_evidence.build_opener") as opener:
        opener.return_value.open.return_value = response
        with pytest.raises(ValueError):
            fetch_abstract(DOI)


def test_no_consent_never_calls_provider():
    with patch("backend.routers.report_v2.extract_evidence") as extract:
        with pytest.raises(HTTPException) as exc:
            create_market_evidence(request(False))
        assert exc.value.status_code == 403
        extract.assert_not_called()


def test_missing_abstract_never_calls_ai():
    with patch("backend.services.research_evidence.fetch_abstract",return_value={"text":"","truncated":False}), patch("backend.services.research_evidence.request_gemini_with_schema") as ai:
        result=extract_evidence(request())
        assert result["status"]=="abstract_unavailable"
        assert result["findings"]==[]
        ai.assert_not_called()


def test_exact_quote_preserves_source_but_requires_review():
    with patch("backend.services.research_evidence.fetch_abstract",return_value={"text":TEXT,"truncated":False}), patch("backend.services.research_evidence.request_gemini_with_schema",return_value={"findings":[{"excerpt":TEXT,"finding":"250 adults","limitation":"One city"}]}):
        result=extract_evidence(request())
        assert result["findings"][0]["excerpt"]==TEXT
        assert result["status"]=="review_required"
        assert result["approved"] is False
        assert result["report_ready"] is False


def test_fabricated_quote_rejected():
    with patch("backend.services.research_evidence.fetch_abstract",return_value={"text":TEXT,"truncated":False}), patch("backend.services.research_evidence.request_gemini_with_schema",return_value={"findings":[{"excerpt":"A made-up finding from nowhere","finding":"invented","limitation":"unknown"}]}):
        with pytest.raises(ValueError,match="not in"):
            extract_evidence(request())


@pytest.mark.parametrize("finding", ["500 adults", "250 adults in 2025", "25.0 adults"])
def test_unsupported_numeric_claim_rejected(finding):
    with patch("backend.services.research_evidence.fetch_abstract",return_value={"text":TEXT,"truncated":False}), patch("backend.services.research_evidence.request_gemini_with_schema",return_value={"findings":[{"excerpt":TEXT,"finding":finding,"limitation":"One city"}]}):
        with pytest.raises(ValueError,match="unsupported numeric"):
            extract_evidence(request())


def test_number_elsewhere_in_abstract_is_not_evidence_for_excerpt():
    text=TEXT+" A different study included 500 adults."
    with patch("backend.services.research_evidence.fetch_abstract",return_value={"text":text,"truncated":False}), patch("backend.services.research_evidence.request_gemini_with_schema",return_value={"findings":[{"excerpt":TEXT,"finding":"500 adults","limitation":"One city"}]}):
        with pytest.raises(ValueError,match="unsupported numeric"):
            extract_evidence(request())
