"""Validate user-attested evidence against the pre-generation page snapshot."""
import json
from urllib.parse import urlsplit

FIELDS = ("id", "url", "publisher", "excerpt", "claim", "pageId", "field")
PROTECTED = {"__proto__", "constructor", "prototype", "brand_name", "report_version", "report_date", "id"}


def validate_approved_evidence(page_id, pages, records):
    """Return only validated records; never fetch URLs or infer approval."""
    def reject():
        raise ValueError("Approved evidence requires review")
    if not isinstance(records, list) or len(records) > 20:
        reject()
    if not records:
        return []
    if not isinstance(pages, dict):
        reject()
    page = pages.get(page_id, {})
    if not isinstance(page, dict):
        reject()
    ids = page.get("source_ids", [])
    if not isinstance(ids, list):
        reject()
    seen = set()
    clean = []
    for item in records:
        if not isinstance(item, dict) or item.get("approved") is not True:
            reject()
        if not all(isinstance(item.get(k), str) and item[k].strip() for k in FIELDS):
            reject()
        if item["pageId"] != page_id or item["id"] in seen or item["id"] not in ids:
            reject()
        try:
            url = urlsplit(item["url"])
            if url.scheme not in ("http", "https") or not url.hostname or url.username is not None or url.password is not None:
                reject()
        except ValueError:
            reject()
        path = item.get("fieldPath", [item["field"]])
        if not isinstance(path, list) or not 0 < len(path) <= 60:
            reject()
        value = page.get("data", {})
        labels = []
        for key in path:
            if isinstance(value, dict) and isinstance(key, str) and key not in PROTECTED and not key.endswith(("_id", "_ids")) and key in value:
                value = value[key]
                labels.append(key)
            elif isinstance(value, list) and type(key) is int and 0 <= key < len(value):
                value = value[key]
                labels.append(f"[{key + 1}]")
            else:
                reject()
        if "fieldPath" in item and item["field"] != " › ".join(labels):
            reject()
        if not isinstance(value, str) or value != item["claim"]:
            reject()
        seen.add(item["id"])
        clean.append({**{k: item[k] for k in FIELDS}, "approved": True, "fieldPath": path})
    if len(json.dumps(clean, ensure_ascii=False).encode("utf-8")) > 65536:
        reject()
    return clean
