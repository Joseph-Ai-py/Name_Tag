import json
from unittest.mock import MagicMock, patch
import pytest
from fastapi import HTTPException
from pydantic import ValidationError
from backend.services.quick_research import discover
from backend.routers.report_v2 import QuickResearchRequest, quick_research

def test_discovery_returns_unapproved_metadata_and_fixed_host():
    response = MagicMock()
    response.__enter__.return_value.read.return_value = json.dumps({"message":{"items":[{"DOI":"10.1234/example","title":["Example"],"publisher":"Publisher","URL":"http://127.0.0.1"}]}}).encode()
    with patch("backend.services.quick_research.build_opener") as opener:
        opener.return_value.open.return_value = response
        result = discover("https://127.0.0.1")
        req = opener.return_value.open.call_args.args[0]
        assert req.full_url.startswith("https://api.crossref.org/works?")
        assert opener.return_value.open.call_args.kwargs["timeout"] == 8
    assert result == [{"doi":"10.1234/example","title":"Example","publisher":"Publisher","url":"https://doi.org/10.1234/example","approved":False,"verification":"metadata_only"}]

def test_research_failure_is_not_fabricated():
    with patch("backend.services.quick_research.discover", side_effect=TimeoutError):
        with pytest.raises(HTTPException) as error:
            quick_research(QuickResearchRequest(query="brand research"))
    assert error.value.status_code == 502

def test_query_is_bounded():
    with pytest.raises(ValidationError):
        QuickResearchRequest(query="x"*301)
