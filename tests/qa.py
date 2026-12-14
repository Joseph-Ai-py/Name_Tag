"""Acceptance gates run after browser.py. No network or credentials required."""
from browser import (ROOT, OUT, get_browser, listen, go, download, errors, ZipFile, fitz,
                     Presentation, sync_playwright, io, json, expect)
import sys


def dimensions(p):
    return p.evaluate("""() => {
      const a=document.querySelector('.preview'),b=document.querySelector('#preview-inner .sheet');
      return [document.documentElement.scrollWidth-innerWidth,
        a&&b?Math.round(b.getBoundingClientRect().right-a.getBoundingClientRect().right):0]
    }""")


def responsive(b):
    ctx=b.new_context(offline=True)
    p=ctx.new_page();listen(p);p.goto((ROOT/'NAME_TAG.html').as_uri())
    overflow=[]
    for width in [320,360,390,768,1024,1440]:
        p.set_viewport_size({'width':width,'height':800})
        if not p.evaluate('Boolean(state)'):
            p.locator('[data-act=demo]').click()
        for step in range(5):
            go(p,step)
            dims=dimensions(p)
            if max(dims)>1:overflow.append((width,step,dims))
    assert not overflow,overflow
    ctx.close()
    print('PASS QA1 · 6 viewport widths × 5 screens, no spill or clipped preview')


def storage(b):
    ctx=b.new_context(offline=True)
    ctx.add_init_script("Storage.prototype.setItem=function(){throw new DOMException('full','QuotaExceededError')}")
    p=ctx.new_page();listen(p);p.goto((ROOT/'NAME_TAG.html').as_uri())
    p.locator('[data-act=demo]').click()
    expect(p.locator('#notice')).to_contain_text('자동 저장')
    go(p,3)
    p.locator('#strategy-message').fill('저장 실패 시 수동 백업')
    snapshot=json.loads(download(p,'save','manual-backup.json'))
    assert snapshot['packet']['strategy']['message']=='저장 실패 시 수동 백업'
    ctx.close()
    print('PASS QA2 · storage unavailable, warning and manual backup')


def race(b):
    # Only the optional endpoint is simulated. Real prompts and real keys are not sent.
    ctx=b.new_context()
    p=ctx.new_page();listen(p)
    ctx.route('http://127.0.0.1:18042/',lambda r:r.fulfill(path=str(ROOT/'NAME_TAG.html'),content_type='text/html'))
    ctx.route('**/api/status',lambda r:r.fulfill(json={'read':True,'model':'모의 모델'}))
    pending=[]
    ctx.route('**/api/suggest',lambda r:pending.append(r))
    p.goto('http://127.0.0.1:18042/')
    p.wait_for_function('Boolean(services.model)')
    p.locator('[data-act=demo]').click()
    go(p,3)
    def ask():
        p.locator('[data-act="suggest"][data-arg="message"]').click()
        p.locator('dialog [data-act=confirm]').click()
        for _ in range(50):
            if pending:break
            p.wait_for_timeout(40)
        r=pending.pop()
        assert r.request.post_data_json['evidence']==[]
        assert len(r.request.post_data)<3000
        return r
    r=ask()
    p.locator('#strategy-message').fill('유지할 문장')
    r.fulfill(json={'text':'늦은 제안'})
    expect(p.locator('#toast')).to_contain_text('이전 제안')
    expect(p.locator('#strategy-message')).to_have_value('유지할 문장')
    r=ask()
    r.fulfill(json={'error':'모델 사용 한도'},status=422)
    expect(p.locator('#notice')).to_contain_text('한도')
    expect(p.locator('#strategy-message')).to_have_value('유지할 문장')
    before=p.evaluate('state.packet.strategy')
    r=ask()
    r.fulfill(json={'text':'사용자가 선택한 문장'})
    expect(p.locator('#proposal')).to_be_visible()
    assert before==p.evaluate('state.packet.strategy')
    p.locator('dialog [data-act=confirm]').click()
    assert p.evaluate('state.packet.strategy')=={**before,'message':'사용자가 선택한 문장'}
    ctx.close()
    print('PASS QA3 · simulated delayed response, quota failure and explicit application to one field')


def content(b):
    ctx=b.new_context(offline=True)
    p=ctx.new_page();listen(p)
    p.goto((OUT/'demo.html').as_uri())
    expect(p.locator('script')).to_have_count(0)
    with ZipFile(OUT/'report.zip') as z:
        manifest=json.loads(z.read('manifest.json'))
        snap=json.loads(z.read('report.json'))
    expect(p.locator('.sheet')).to_have_count(manifest['pages'])
    assert '한 잔의 이동' in p.locator('body').inner_text()
    assert not p.evaluate("""Array.from(document.querySelectorAll('.r-body')).some(e=>e.scrollHeight>e.clientHeight+1||e.scrollWidth>e.clientWidth+1)""")
    for filename in ['sample.pdf','student.pdf','manual.pdf']:
        with fitz.open(OUT/filename) as doc:
            for i,page in enumerate(doc):
                assert abs(page.rect.width-595)<2 and abs(page.rect.height-842)<2
                words=page.get_text('words')
                assert words and all(x[0]>=0 and x[1]>=0 and x[2]<=page.rect.width+1 and x[3]<=page.rect.height+1 for x in words)
                text=' '.join(page.get_text().split())
                assert 'NAME TAG' in text and str(i+1).zfill(2)+' — '+str(len(doc)) in text,(filename,i,text[-80:])
                assert '\ufffd' not in text
                if filename=='sample.pdf':assert '가상 실습' in text
    deck=Presentation(OUT/'sample.pptx')
    all_text=''
    for i,s in enumerate(deck.slides):
        assert len(s.shapes)==4
        assert all(t.left>=0 and t.top>=0 and t.left+t.width<=deck.slide_width and t.top+t.height<=deck.slide_height for t in s.shapes)
        assert 1<=len(s.shapes[2].text.splitlines())<=8
        assert '0 0 25 25' not in s.shapes[2].text
        all_text+=s.shapes[2].text+'\n'
    for m in snap['derived']['market']:
        assert format(m['total'],',')+'원' in all_text
    ctx.close()
    print('PASS QA4 · HTML reopened, A4 page numbers and text bounds, slide amounts and shape bounds')


def stress(b):
    ctx=b.new_context(offline=True)
    p=ctx.new_page();listen(p);p.goto((ROOT/'NAME_TAG.html').as_uri())
    data=json.loads((ROOT/'examples/dasidam.json').read_text(encoding='utf-8'))
    data['brand']['name']='유저테스트'*12
    data['brand']['product']='사업 계획 검토 '*39
    data['evidence'][0].update({'url':'https://example.org/'+'a'*932,'claim':'가격 조건 '*57,'quote':'공개 원문 발췌 '*46})
    data['hypotheses']=[f'가정 {n} '+'고객에게 검증 방법을 묻는다. '*19 for n in range(20)]
    data['markets']=[{**data['markets'][0],'customers':1000,'annual':10000,'amount':100000000}]
    p.locator('#raw').fill(json.dumps(data,ensure_ascii=False))
    p.locator('[data-act=load]').click()
    expect(p.locator('.money')).to_contain_text('10,000,000원')
    p.locator('[data-act=approve]').first.click()
    p.locator('dialog [data-act=confirm]').click()
    go(p,4)
    assert p.evaluate("state.packet.markets[0].amount")==10000000
    assert p.evaluate("state.packet.markets[0].reportedAmount")==100000000
    assert p.evaluate("NT.derive(state).market[0].total")==10000000
    assert not p.evaluate("""Array.from(document.querySelectorAll('#pages .r-body')).some(e=>e.scrollHeight>e.clientHeight+1||e.scrollWidth>e.clientWidth+1)""")
    pdf=p.pdf(prefer_css_page_size=True,print_background=True)
    with fitz.open(stream=pdf,filetype='pdf') as d:
        body=' '.join(' '.join(page.get_text().split()) for page in d)
        assert len(d)==p.locator('#pages .sheet').count() and len(d)>10
        assert '10,000,000원' in body and '100,000,000원' not in body
        assert '가정 19' in body and '공개 원문' in body and '[E1]' in body and '[E2]' not in body
        print('PASS QA5 · long Korean sections, 952-character URL,',len(d),'pages, recalculated total, selective citations')
    ctx.close()


if __name__=='__main__':
    with sync_playwright() as pw:
        browser=get_browser(pw)
        try:
            for case in [responsive,storage,race,content,stress]:
                if len(sys.argv)<2 or case.__name__ in sys.argv:case(browser)
            assert not errors,errors
        finally:browser.close()
