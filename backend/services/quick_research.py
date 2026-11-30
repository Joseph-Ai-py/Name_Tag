"""Explicit public scholarly metadata discovery; never approves evidence."""
import json
from urllib.parse import urlencode
from urllib.request import Request, build_opener, HTTPRedirectHandler

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

def discover(query: str) -> list[dict]:
    # Fixed host, no user-controlled URL, no redirects, bounded response.
    url = "https://api.crossref.org/works?" + urlencode({
        "query.bibliographic": query, "rows": 5,
        "select": "DOI,title,publisher,published,URL",
    })
    request = Request(url, headers={"Accept": "application/json", "User-Agent": "NameTag/1.0"})
    with build_opener(NoRedirect()).open(request, timeout=8) as response:
        raw = response.read(512001)
    if len(raw) > 512000:
        raise ValueError("Research response too large")
    items = json.loads(raw)["message"]["items"]
    results = []
    for item in items[:5]:
        doi = item.get("DOI")
        titles = item.get("title")
        if not isinstance(doi, str) or not doi.startswith("10.") or not isinstance(titles, list) or not titles or not isinstance(titles[0], str):
            continue
        from urllib.parse import quote
        publisher = item.get("publisher")
        results.append({"doi": doi, "title": titles[0][:1000],
            "publisher": publisher[:500] if isinstance(publisher, str) else "",
            "url": "https://doi.org/" + quote(doi, safe="/"),
            "approved": False, "verification": "metadata_only"})
    return results
