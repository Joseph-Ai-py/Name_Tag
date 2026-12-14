from __future__ import annotations

from pathlib import Path, PureWindowsPath
from shutil import copyfileobj
from tempfile import NamedTemporaryFile

from fastapi import APIRouter, File, HTTPException, UploadFile

from models.uploads import Upload
from services.upload_store import list_upload_rows, save_upload

router = APIRouter()

ASSETS_DIR = Path(__file__).resolve().parents[2] / "assets" / "uploads"
ASSETS_DIR.mkdir(parents=True, exist_ok=True)


@router.post("/upload", response_model=Upload)
def upload_file(file: UploadFile = File(...)):
    name = file.filename
    if not name or name in {".", ".."} or PureWindowsPath(name).name != name:
        raise HTTPException(status_code=400, detail="Expected a filename without a directory")

    dest = None
    try:
        with NamedTemporaryFile(dir=ASSETS_DIR, suffix=Path(name).suffix, delete=False) as output:
            dest = Path(output.name)
            copyfileobj(file.file, output)
        upload_id = save_upload(name, str(dest))
    except Exception as exc:
        if dest is not None:
            dest.unlink(missing_ok=True)
        raise HTTPException(status_code=500, detail="Could not store upload") from exc
    return Upload(id=upload_id, filename=name, path=str(dest))


@router.get("/list", response_model=list[Upload])
def list_uploads():
    return [Upload(**dict(row)) for row in list_upload_rows()]
