import asyncio
import hashlib
import io
import json
import zipfile
from copy import deepcopy

import pytest
from fastapi import HTTPException

from backend.prompts.nametag_prompts_v2 import FEW_SHOT_EXAMPLES
from backend.routers.pdf import workspace_bundle


def sample():
    cover = deepcopy(FEW_SHOT_EXAMPLES["00"]["output"])
    cover["data"].update(brand_name="QA Demo", key_sentence="QA edited claim")
    cover["source_ids"] = ["SRC-QA"]
    return {"workspace": {"brand": {"brand_name": "QA Demo"}, "revision": 2,
                          "pages": {"00": cover},
                          "research": [{"id": "SRC-QA", "pageId": "00", "field": "key_sentence",
                                        "claim": "QA edited claim", "publisher": "Synthetic QA fixture",
                                        "url": "https://example.com", "excerpt": "Synthetic fixture only",
                                        "approved": True}]}, "current_step": 5}


def test_bundle_real_pdf_and_hashes():
    response = asyncio.run(workspace_bundle(sample()))
    with zipfile.ZipFile(io.BytesIO(response.body)) as archive:
        raw = archive.read("report.json")
        pdf = archive.read("report.pdf")
        manifest = json.loads(archive.read("manifest.json"))
        assert pdf.startswith(b"%PDF-")
        assert manifest["json_sha256"] == hashlib.sha256(raw).hexdigest()
        assert manifest["pdf_sha256"] == hashlib.sha256(pdf).hexdigest()
        assert manifest["revision"] == 2
        snapshot = json.loads(raw)
        assert snapshot["workspace"]["pages"]["00"]["data"]["key_sentence"] == "QA edited claim"
        assert snapshot["workspace"]["research"][0]["approved"] is True


@pytest.mark.parametrize("change", ["brand", "claim", "page_key", "missing_field", "revision"])
def test_reject_invalid_bundle(change):
    payload = sample()
    w = payload["workspace"]
    if change == "brand":
        w["brand"]["brand_name"] = "Wrong"
    elif change == "claim":
        w["research"][0]["claim"] = "Stale"
    elif change == "page_key":
        w["pages"]["01"] = w["pages"].pop("00")
    elif change == "missing_field":
        del w["pages"]["00"]["data"]["key_sentence"]
    else:
        w["revision"] = -1
    with pytest.raises(HTTPException) as error:
        asyncio.run(workspace_bundle(payload))
    assert error.value.status_code == 422


def test_nested_finding_is_bound_to_the_exact_array_item():
    payload = sample()
    page = payload["workspace"]["pages"]["00"]
    page["data"]["items"] = [{"text": "other"}, {"text": "QA edited claim"}]
    finding = payload["workspace"]["research"][0]
    finding.update(field="items › [2] › text", fieldPath=["items", 1, "text"])
    assert asyncio.run(workspace_bundle(payload)).status_code == 200
    finding["field"] = "wrong label"
    with pytest.raises(HTTPException) as exc:
        asyncio.run(workspace_bundle(payload))
    assert exc.value.status_code == 422
    finding["field"] = "items › [2] › text"
    for index in (0, 2, -1, True, "1"):
        finding["fieldPath"] = ["items", index, "text"]
        with pytest.raises(HTTPException) as exc:
            asyncio.run(workspace_bundle(payload))
        assert exc.value.status_code == 422


def test_full_renderer_physical_pdf_and_bundle_artifacts(tmp_path, monkeypatch):
    """Synthetic layout smoke test, not a validated 25-section publication."""
    import os
    from pathlib import Path
    from pypdf import PdfReader
    from weasyprint import HTML
    from backend.pdf.report_v2_pdf import build_report_v2_compact_html
    from backend.prompts.nametag_prompts_v2 import REPORT_PAGE_ORDER, REPORT_PAGE_SPECS

    output = Path(os.environ.get("NAMETAG_QA_ARTIFACT_DIR", str(tmp_path)))
    output.mkdir(parents=True, exist_ok=True)
    pages = {
        key: {"page_id": key, "title": REPORT_PAGE_SPECS[key]["title"],
              "status": "insufficient_data", "confidence": "low",
              "data": {}, "source_ids": ["QA-SECTION-" + key],
              "validation_notes": ["Synthetic layout fixture; not research evidence"]}
        for key in REPORT_PAGE_ORDER
    }
    pages["00"]["data"] = {"brand_name": "Synthetic QA Demo"}
    pdf = HTML(string=build_report_v2_compact_html(pages)).write_pdf()
    (output / "synthetic-full-render.pdf").write_bytes(pdf)
    (output / "synthetic-full-render.json").write_text(
        json.dumps(pages, ensure_ascii=False, indent=2), encoding="utf-8")
    reader = PdfReader(io.BytesIO(pdf))
    texts = [page.extract_text() or "" for page in reader.pages]
    (output / "synthetic-extracted-text.json").write_text(
        json.dumps(texts, ensure_ascii=False, indent=2), encoding="utf-8")
    locations = {key: [i + 1 for i, text in enumerate(texts)
                       if "QA-SECTION-" + key in text] for key in REPORT_PAGE_ORDER}
    (output / "synthetic-render-check.json").write_text(json.dumps({
        "fixture_only": True, "physical_page_count": len(texts),
        "citation_locations": locations,
        "pdf_sha256": hashlib.sha256(pdf).hexdigest(),
        "visual_qa": "not performed",
    }, indent=2), encoding="utf-8")
    response = asyncio.run(workspace_bundle(sample()))
    with zipfile.ZipFile(io.BytesIO(response.body)) as bundle:
        for name in ("report.pdf", "report.json", "manifest.json"):
            (output / ("cover-bundle-" + name)).write_bytes(bundle.read(name))
    assert all(len(indices) == 1 for indices in locations.values()), locations
    assert len({indices[0] for indices in locations.values()}) == 25, locations
    assert [locations[key][0] for key in REPORT_PAGE_ORDER] == sorted(
        locations[key][0] for key in REPORT_PAGE_ORDER)


def test_citation_identifier_survives_pdf_text_extraction():
    from pypdf import PdfReader
    from weasyprint import HTML
    from backend.pdf.report_v2_pdf import _page_citations
    html = _page_citations({"source_ids": ["QA-SECTION-09", "QA-SECTION-10"]})
    pdf = HTML(string=html).write_pdf()
    text = PdfReader(io.BytesIO(pdf)).pages[0].extract_text() or ""
    assert "QA-SECTION-09" in text, repr(text)
    assert "QA-SECTION-10" in text, repr(text)
