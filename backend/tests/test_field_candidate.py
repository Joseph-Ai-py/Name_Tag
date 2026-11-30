from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend.routers import report_v2

app = FastAPI()
app.include_router(report_v2.router)
client = TestClient(app)
request = {"brand_name": "테스트 브랜드", "field": "key_sentence",
           "current_value": "원문", "draft": "검토할 문장"}


def test_candidate_returns_one_value_with_no_page_regeneration(monkeypatch):
    calls = []

    def generate(prompt, schema, **options):
        calls.append(prompt)
        assert options["max_retries"] == 0
        return {"value": "수정 후보"}

    monkeypatch.setattr(report_v2, "request_gemini_with_schema", generate)
    response = client.post("/pages/00/field-candidate", json=request)
    assert response.status_code == 200
    assert response.json() == {"value": "수정 후보"}
    assert len(calls) == 1 and request["draft"] in calls[0]


def test_invalid_target_never_calls_provider(monkeypatch):
    def forbidden(*args, **kwargs):
        raise AssertionError("Provider called for an invalid target")

    monkeypatch.setattr(report_v2, "request_gemini_with_schema", forbidden)
    for page, field in [("99", "sentence"), ("00", "brand_name")]:
        assert client.post(f"/pages/{page}/field-candidate", json={**request, "field": field}).status_code == 422


def test_invalid_provider_response_returns_gateway_error(monkeypatch):
    monkeypatch.setattr(report_v2, "request_gemini_with_schema", lambda *args, **kwargs: {"value": "  "})
    assert client.post("/pages/00/field-candidate", json=request).status_code == 502
