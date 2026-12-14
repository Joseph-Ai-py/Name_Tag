"""End-to-end checks. Run from the repository root with python tests/browser.py."""
import hashlib
import io
import json
import os
from pathlib import Path
import sys
from threading import Thread
from zipfile import ZipFile
import fitz
from pptx import Presentation
from playwright.sync_api import sync_playwright, expect

ROOT=Path(__file__).resolve().parent.parent
sys.path.insert(0,str(ROOT))
from start import ThreadingHTTPServer,Handler
OUT=ROOT/'qa-local'
OUT.mkdir(exist_ok=True)
errors=[]
def download(page,command,path):
    with page.expect_download(timeout=65000) as event:
        page.locator('button[data-act="'+command+'"]').first.click()
    event.value.save_as(OUT/path)
    return (OUT/path).read_bytes()


def go(p,n):
    p.locator('#steps button').nth(n).click()
    expect(p.locator('#steps [aria-current]')).to_have_attribute('data-arg',str(n))


def get_browser(pw):
    opts={'headless':True}
    if os.environ.get('NAMETAG_CHROMIUM'):
        opts['executable_path']=os.environ['NAMETAG_CHROMIUM']
    return pw.chromium.launch(**opts)


def listen(p):
    p.set_default_timeout(7000)
    p.on('pageerror',lambda err:errors.append(str(err)))
    p.on('dialog',lambda d:d.dismiss())


def appflow(b,url):
    ctx=b.new_context(viewport={'width':1440,'height':950},accept_downloads=True)
    p=ctx.new_page()
    listen(p)
    posts=[]
    p.on('request',lambda r:posts.append(r.url) if r.method=='POST' else None)
    p.goto(url)
    p.wait_for_function("Boolean(services.read)")
    expect(p.locator('#steps button')).to_have_count(5)
    p.screenshot(path=OUT/'home.png',full_page=True)
    for provider in ('ChatGPT','Claude','Gemini','Manus','Genspark'):
        p.locator('[data-arg="'+provider+'"]').click()
        content=download(p,'skill',provider+'.file')
        assert content==next((ROOT/'releases').glob(provider+'-*')).read_bytes()
    p.locator('[data-act=demo]').click()
    expect(p.get_by_text('가상 실습 자료입니다.')).to_be_visible()
    p.locator('[data-act="approve"]').first.click()
    p.locator('[data-act=confirm]').click()
    p.locator('[data-act="approve"]').last.click()
    p.locator('[data-act=confirm]').click()
    p.screenshot(path=OUT/'evidence.png',full_page=True)
    assert len(p.evaluate('state.reviews'))==2
    go(p,2)
    expect(p.locator('#answers>label')).to_have_count(0)
    p.locator('#answers summary').click()
    p.locator('#brand-price').fill('월 4,900원 · 학생 이용권')
    p.reload()
    p.wait_for_function('services.pdf===true')
    go(p,2);p.locator('#answers summary').click()
    expect(p.locator('#brand-price')).to_have_value('월 4,900원 · 학생 이용권')
    go(p,3)
    p.locator('#strategy-message').fill('한 잔의 이동, 다음 건물에서 반납.')
    go(p,4)
    expect(p.locator('#count')).to_contain_text('A4')
    p.screenshot(path=OUT/'export.png')
    assert posts==[],posts
    rev=p.evaluate("state.revision")
    snapshot=json.loads(download(p,'save','project.json'))
    html=download(p,'html','demo.html').decode('utf-8')
    assert '한 잔의 이동' in html and '<script>' not in html
    bundle=download(p,'bundle','report.zip')
    with ZipFile(io.BytesIO(bundle)) as z:
        manifest=json.loads(z.read('manifest.json'))
        for f,h in manifest['sha256'].items():
            assert hashlib.sha256(z.read(f)).hexdigest()==h
        saved=json.loads(z.read('report.json'))
        assert saved.pop('derived')['approved'][0]['id']=='E1'
        assert saved==snapshot and manifest['revision']==rev
        doc=z.read('report.pdf')
        (OUT/'sample.pdf').write_bytes(doc)
    with fitz.open(stream=doc,filetype='pdf') as pdf:
        assert len(pdf)==manifest['pages']==p.locator('#pages .sheet').count()
        body=' '.join(' '.join(a.get_text().split()) for a in pdf)
        for text in ['다시담','한 잔의 이동','49,000,000원','학생 이용권','78.65','82.2','교내 동선 인터뷰 기록','캠퍼스 전체 대상자','[E1]','[E2]','R'+str(rev)]:
            assert text in body,text
    slides=Presentation(io.BytesIO(download(p,'pptx','sample.pptx')))
    texts=' '.join(shape.text for slide in slides.slides for shape in slide.shapes if shape.has_text_frame)
    for text in ['다시담','49,000,000원','한 잔의 이동','[E1]']:
        assert text in texts,text
    print('PASS 1/5 · five downloads, edits, persistence, ZIP checksums, PDF',manifest['pages'],'pages, PPTX',len(slides.slides),'slides')
    go(p,0)
    p.locator('#file').set_input_files(str(OUT/'project.json'))
    p.wait_for_function("document.querySelector('#raw').value.length>0")
    p.locator('[data-act=load]').click()
    p.locator('[data-act=confirm]').click()
    assert not p.evaluate('state.reviews')
    go(p,0)
    p.locator('#raw').fill('{"brand":')
    p.locator('[data-act=load]').click()
    expect(p.locator('#notice')).to_contain_text('JSON')
    assert p.evaluate('state.revision')==rev
    sample=json.loads((ROOT/'examples/dasidam.json').read_text(encoding='utf-8'))
    sample['markets'][0]['customers']=1500
    sample['brand']['price']='다른 가격'
    sample['evidence'][1]['url']='https://example.org/new'
    p.locator('#raw').fill('\x60\x60\x60json\n'+json.dumps(sample,ensure_ascii=False)+'\n\x60\x60\x60')
    p.locator('[data-act=merge]').click()
    p.locator('dialog [data-act=confirm]').click()
    expect(p.get_by_text('TAM의 기준',exact=False)).to_be_visible()
    assert p.evaluate('state.packet.brand.price')=='월 4,900원 · 학생 이용권'
    p.locator('[data-act=choose][data-arg="3"]').click()
    assert p.evaluate('NT.derive(state).market[0].total')==73500000
    p.locator('[data-act=editM][data-arg="3"]').click()
    p.locator('#mannual').fill('52000')
    p.locator('dialog [data-act=confirm]').click()
    p.locator('[data-act=choose][data-arg="3"]').click()
    assert p.evaluate('NT.derive(state).market[0].total')==78000000
    print('PASS 2/5 · project trust reset, corrupt file, rekeying, two TAM scenarios and recalculation')
    other=ctx.new_page();listen(other);other.goto(url)
    go(p,2);p.locator('#answers summary').click();p.locator('#brand-price').fill('다른 탭에서 편집')
    expect(other.locator('#notice')).to_contain_text('다른 탭')
    copy=json.loads(download(other,'save','stale.json'))
    assert copy['packet']['brand']['price']!=p.evaluate('state.packet.brand.price')
    print('PASS 3/5 · stale tab cannot silently replace a newer draft')
    ctx.close()


def standalone(b):
    ctx=b.new_context(viewport={'width':360,'height':800},offline=True)
    p=ctx.new_page();listen(p)
    outbound=[]
    p.on('request',lambda r:outbound.append(r.url) if r.url.startswith('http') else None)
    p.goto((ROOT/'NAME_TAG.html').as_uri())
    p.screenshot(path=OUT/'phone.png',full_page=True)
    p.locator('#file').set_input_files(str(ROOT/'examples/student.json'))
    p.wait_for_function("document.querySelector('#raw').value.length>0")
    p.locator('[data-act=load]').click()
    go(p,2)
    expect(p.locator('#answers>label')).to_have_count(5)
    for k in ['price','voice','resources','action','kpi']:
        p.locator('#brand-'+k).fill({'price':'시범 기간 무료','voice':'쉬운 말','resources':'학생 2명','action':'강의동 한 곳부터 시험','kpi':'재방문 3명'}[k])
    p.locator('[data-act=refresh]').click()
    expect(p.locator('#answers>label')).to_have_count(0)
    go(p,3);p.locator('#strategy-message').fill('공강 시간, 빈자리 한 곳')
    go(p,4)
    p.screenshot(path=OUT/'phone-report.png')
    assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    p.pdf(path=OUT/'student.pdf',prefer_css_page_size=True,print_background=True)
    with fitz.open(OUT/'student.pdf') as pdf:
        text=' '.join(' '.join(a.get_text().split()) for a in pdf)
        assert all(x in text for x in ('공강 시간','시범 기간 무료','재방문 3명','초안'))
    assert not outbound
    print('PASS 4/5 · airplane mode, 360px, JSON upload, missing fields, editing, printed PDF, no outbound calls')
    ctx.close()


def manual(b,url):
    ctx=b.new_context(viewport={'width':1024,'height':800})
    p=ctx.new_page();listen(p);p.goto(url)
    p.locator('[data-act=blank]').click()
    p.locator('#new-name').fill('팀 드로우')
    p.locator('#new-product').fill('조별 작업 스케줄러')
    p.locator('dialog [data-act=confirm]').click()
    go(p,1)
    p.locator('[data-act=editE]').click()
    for k,x in {'url':'https://www.iana.org/help/example-domains','title':'Example Domains','pub':'IANA','quote':'Example Domains','claim':'사용 예시를 위한 도메인 안내'}.items():
        p.locator('#e'+k).fill(x)
    p.locator('dialog [data-act=confirm]').click()
    if os.environ.get('NAMETAG_LIVE'):
        p.locator('[data-act=fetch]').click()
        expect(p.locator('dialog')).to_contain_text('동일 문구가 있습니다',timeout=18000)
        p.locator('[data-act=dismiss]').click()
        assert not p.evaluate('state.reviews')
        print('PASS live · user-selected IANA URL, no automatic approval')
    p.locator('[data-act=approve]').click();p.locator('dialog [data-act=confirm]').click()
    expect(p.locator('#issue')).to_contain_text('발행일')
    p.locator('dialog [data-act=dismiss]').click()
    go(p,4)
    doc=download(p,'pdf','manual.pdf')
    with fitz.open(stream=doc,filetype='pdf') as pdf:
        body=' '.join(' '.join(a.get_text().split()) for a in pdf)
        assert '팀 드로우' in body and '도메인 안내' not in body
    print('PASS 5/5 · manual start, missing publication date rejected, direct PDF download')
    ctx.close()


if __name__=='__main__':
    with ThreadingHTTPServer(('127.0.0.1',0),Handler) as srv, sync_playwright() as pw:
        url='http://127.0.0.1:'+str(srv.server_port)+'/'
        Thread(target=srv.serve_forever,daemon=True).start()
        b=get_browser(pw)
        try:
            print('Chromium',b.version)
            appflow(b,url)
            standalone(b)
            manual(b,url)
            assert not errors,errors
            print('Browser errors:',errors)
        finally:
            print('JS exceptions:',errors)
            b.close();srv.shutdown()
