"""Unpack the actual distribution in isolation and exercise the desktop entry point."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from zipfile import ZipFile

from browser import ROOT, OUT, sync_playwright, get_browser, listen, go, download, errors, fitz

archive=ROOT/'releases/NAME_TAG-Studio.zip'
with tempfile.TemporaryDirectory(prefix='NAME TAG ') as tmp:
    target=Path(tmp)/'NAME_TAG-Studio'
    with ZipFile(archive) as z:
        assert z.testzip() is None
        for f in z.namelist():
            assert f.startswith('NAME_TAG-Studio/') and '..' not in Path(f).parts
            assert not any(k in f for k in ['.env','archive/','qa-local/','__pycache__'])
            assert z.read(f)==(ROOT/f.split('/',1)[1]).read_bytes(),f
        z.extractall(tmp)
    env={k:v for k,v in os.environ.items() if k not in ('NAMETAG_OLLAMA_MODEL','NAMETAG_GEMINI_KEY','PYTHONPATH')}
    proc=subprocess.Popen([sys.executable,'start.py','--no-browser','--port','0'],
        cwd=target,env=env,stdout=subprocess.PIPE,encoding='utf-8')
    try:
        url=proc.stdout.readline().strip().split()[-1]
        assert url.startswith('http://127.0.0.1:')
        with sync_playwright() as pw:
            b=get_browser(pw)
            ctx=b.new_context()
            p=ctx.new_page()
            listen(p);p.goto(url)
            p.wait_for_function('services.pdf===true')
            assert not p.evaluate('services.model')
            p.locator('[data-act=demo]').click();go(p,3)
            p.locator('#main details summary').last.click()
            p.locator('#strategy-character').fill('반납 위치를 가리키는 안내 캐릭터')
            go(p,4)
            download(p,'bundle','package-check.zip')
            with ZipFile(OUT/'package-check.zip') as z:
                assert json.loads(z.read('report.json'))['packet']['strategy']['character']=='반납 위치를 가리키는 안내 캐릭터'
                with fitz.open(stream=z.read('report.pdf'),filetype='pdf') as d:
                    t=' '.join(' '.join(a.get_text().split()) for a in d)
                    for k in ['안내 캐릭터','린 캔버스','TOWS','로고 설계 원칙','브랜드의 약속과 이야기','수업이 있는 10개월']:
                        assert k in t,k
            assert not errors,errors
            b.close()
    finally:
        proc.terminate()
        proc.wait(timeout=10)
print('PASS QA6 · extracted runtime in clean directory, optional sections in JSON and PDF')
print('ZIP SHA256',hashlib.sha256(archive.read_bytes()).hexdigest())
