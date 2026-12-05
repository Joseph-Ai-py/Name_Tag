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


def test_populated_bundle_preserves_persona_comparison(tmp_path):
    """Render the populated demo via the production bundle endpoint, including optional pages."""
    import os
    from pathlib import Path
    from pypdf import PdfReader

    fixture = Path(__file__).resolve().parents[2] / "work" / "nametag_25_report.json"
    demo = json.loads(fixture.read_text(encoding="utf-8"))
    brand = dict(demo["brand"])
    for key in ("vibes", "keywords"):
        brand[key] = ", ".join(brand[key])
    pages = demo["pages"]
    pages["09"]["source_ids"].append("QA-PERSONA-09")
    workspace = {"brand": brand, "pages": pages, "brandCandidates": [], "selectedBrandInfo": None,
                 "interviews": {}, "answers": {}, "conditional": {"17": True, "21": True}, "revision": 1}
    response = asyncio.run(workspace_bundle({"workspace": workspace, "current_step": 5}))
    output = Path(os.environ.get("NAMETAG_QA_ARTIFACT_DIR", str(tmp_path)))
    output.mkdir(parents=True, exist_ok=True)
    (output / "populated-demo-bundle.zip").write_bytes(response.body)
    with zipfile.ZipFile(io.BytesIO(response.body)) as bundle:
        pdf, raw = bundle.read("report.pdf"), bundle.read("report.json")
        manifest = json.loads(bundle.read("manifest.json"))
    assert manifest["pdf_sha256"] == hashlib.sha256(pdf).hexdigest()
    assert manifest["json_sha256"] == hashlib.sha256(raw).hexdigest()
    assert manifest["page_ids"] == [f"{index:02d}" for index in range(25)]
    comparison = json.loads(raw)["workspace"]["pages"]["09"]["data"]["comparison"]
    assert comparison == pages["09"]["data"]["comparison"]
    texts = [page.extract_text() or "" for page in PdfReader(io.BytesIO(pdf)).pages]
    first = next(i for i, text in enumerate(texts) if "Persona Comparison" in text)
    end = next(i for i, text in enumerate(texts[first + 1:], first + 1) if "Value Proposition" in text)
    section = "".join("".join(texts[first:end]).split())
    assert "QA-PERSONA-09" in section
    for row in comparison:
        assert "".join(row["segment_label"].split()) in section


def test_unmeasured_vpc_does_not_inherit_old_coordinates_or_replace_measured_zero():
    from backend.prompts.nametag_prompts_v2 import apply_backend_calculations
    scores = {k: {"score": 0, "reasoning": "measured zero in test"} for k in "SFIAPGDC"}
    partial = deepcopy(scores)
    partial["G"]["score"] = None
    data = {"value_fit_inputs": {"P1": scores, "P2": partial},
            "persona_vpcs": [{"persona_id": "P1"}, {"persona_id": "P2", "computed_coordinates": {"x": 99, "y": 99}}]}
    apply_backend_calculations("10", {"status": "insufficient_data", "data": data})
    assert data["computed_coordinates"]["P1"]["x"] == 0
    assert "P2" not in data["computed_coordinates"]
    assert "computed_coordinates" not in data["persona_vpcs"][1]

def test_section10_publication_coordinates():
    from pathlib import Path
    from pypdf import PdfReader
    demo = json.loads((Path(__file__).resolve().parents[2] / "work" / "nametag_25_report.json").read_text(encoding="utf-8"))
    brand = dict(demo["brand"])
    for key in ("vibes", "keywords"):
        brand[key] = ", ".join(brand[key])
    pages = demo["pages"]
    page = pages["10"]
    page["status"] = "insufficient_data"
    data = page["data"]
    values = {"P1": [0]*8, "P2": [100,80,60,40,20,40,60,80], "P3": [50]*8, "P4": [0,0,0,0,0,None,0,0]}
    for persona, scores in values.items():
        for key, score in zip("SFIAPGDC", scores):
            data["value_fit_inputs"][persona][key]["score"] = score
    stale = {"x": 99, "y": 99, "quadrant": "high_problem_high_fit"}
    data["computed_coordinates"] = {"P2": stale, "P4": stale}
    for vpc in data["persona_vpcs"]:
        if vpc["persona_id"] in ("P2", "P4"):
            vpc["computed_coordinates"] = stale
    workspace = {"brand": brand, "pages": pages, "brandCandidates": [], "selectedBrandInfo": None,
                 "interviews": {}, "answers": {}, "conditional": {"17": True, "21": True}, "revision": 1}
    original = deepcopy(workspace)
    response = asyncio.run(workspace_bundle({"workspace": workspace, "current_step": 5}))
    with zipfile.ZipFile(io.BytesIO(response.body)) as bundle:
        pdf, raw = bundle.read("report.pdf"), bundle.read("report.json")
        manifest = json.loads(bundle.read("manifest.json"))
    assert workspace == original
    assert manifest["pdf_sha256"] == hashlib.sha256(pdf).hexdigest()
    assert manifest["json_sha256"] == hashlib.sha256(raw).hexdigest()
    assert manifest["page_ids"] == [f"{i:02d}" for i in range(25)]
    published = json.loads(raw)["workspace"]["pages"]["10"]["data"]
    expected = {"P1": (0,0,"low_problem_low_fit"), "P2": (76,43,"high_problem_low_fit"), "P3": (50,50,"high_problem_high_fit")}
    assert set(published["computed_coordinates"]) == set(expected)
    for vpc in published["persona_vpcs"]:
        persona = vpc["persona_id"]
        if persona in expected:
            x,y,q = expected[persona]
            assert vpc["computed_coordinates"] == published["computed_coordinates"][persona] == {"x":x,"y":y,"quadrant":q}
        else:
            assert "computed_coordinates" not in vpc
    assert published["value_fit_inputs"]["P4"]["G"]["score"] is None
    assert published["value_fit_inputs"]["P1"]["G"]["score"] == 0
    text = "".join("".join(p.extract_text() or "" for p in PdfReader(io.BytesIO(pdf)).pages).split())
    for label in ("P1:X=0,Y=0", "P2:X=76,Y=43", "P3:X=50,Y=50", "P4:Unmeasured"):
        assert label in text
