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
