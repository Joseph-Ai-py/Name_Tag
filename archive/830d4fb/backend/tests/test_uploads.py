from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend.routers import uploads
from services import upload_store


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(uploads, "ASSETS_DIR", tmp_path)
    monkeypatch.setattr(upload_store, "DB_PATH", tmp_path / "index.sqlite3")
    app = FastAPI()
    app.include_router(uploads.router, prefix="/api/uploads")
    return TestClient(app)


def put(client, name, data):
    return client.post("/api/uploads/upload", files={"file": (name, data)})


def test_repeat_filename_preserves_both_files_and_index(client):
    for content in (b"one", b"two"):
        assert put(client, "brief.txt", content).status_code == 200
    response = client.get("/api/uploads/list")
    assert response.status_code == 200
    rows = response.json()
    assert [row["filename"] for row in rows] == ["brief.txt", "brief.txt"]
    assert [Path(row["path"]).read_bytes() for row in rows] == [b"two", b"one"]


def test_filename_with_directory_is_rejected(client, tmp_path):
    assert put(client, "../outside.txt", b"x").status_code == 400
    assert list(tmp_path.iterdir()) == []


def test_database_failure_removes_new_file(client, tmp_path, monkeypatch):
    def fail(*args):
        raise OSError("database unavailable")

    monkeypatch.setattr(uploads, "save_upload", fail)
    assert put(client, "brief.txt", b"x").status_code == 500
    assert list(tmp_path.iterdir()) == []


def test_legacy_index_path_remains_readable(client, tmp_path):
    legacy = tmp_path / "old.txt"
    legacy.write_bytes(b"old")
    upload_store.save_upload("old.txt", str(legacy))
    assert put(client, "old.txt", b"new").status_code == 200
    rows = client.get("/api/uploads/list").json()
    assert rows[1]["path"] == str(legacy)
    assert legacy.read_bytes() == b"old"
