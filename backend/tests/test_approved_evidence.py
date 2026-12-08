import pytest
from backend.approved_evidence import validate_approved_evidence


def fixture():
    pages = {"00": {"data": {"items": [{"text": "claim"}]}, "source_ids": ["SRC-1"]}}
    record = dict(id="SRC-1", url="https://example.org/source", publisher="Example",
                  excerpt="Evidence", claim="claim", pageId="00",
                  field="items › [1] › text", fieldPath=["items", 0, "text"], approved=True)
    return pages, record


def test_valid_nested_evidence():
    pages, record = fixture()
    assert validate_approved_evidence("00", pages, [record]) == [record]
    assert validate_approved_evidence("00", {}, []) == []


@pytest.mark.parametrize("changes", [
    {"approved": False}, {"pageId": "01"}, {"claim": "stale"},
    {"id": "unknown"}, {"field": "wrong"}, {"url": "https://user:pass@example.org"},
    {"url": "https:///missing"}, {"fieldPath": ["items", True, "text"]},
    {"fieldPath": ["items", "0", "text"]}, {"fieldPath": ["items", -1, "text"]},
    {"fieldPath": ["items", 1, "text"]}, {"fieldPath": ["__proto__"]},
    {"excerpt": "x" * 65536},
])
def test_invalid_evidence(changes):
    pages, record = fixture()
    with pytest.raises(ValueError, match="^Approved evidence requires review$"):
        validate_approved_evidence("00", pages, [{**record, **changes}])


def test_duplicate_id():
    pages, record = fixture()
    with pytest.raises(ValueError):
        validate_approved_evidence("00", pages, [record, record])


def test_legacy_literal_dotted_key():
    pages, record = fixture()
    pages["00"]["data"] = {"a.b": "claim"}
    record.pop("fieldPath")
    record["field"] = "a.b"
    assert validate_approved_evidence("00", pages, [record])[0]["fieldPath"] == ["a.b"]
