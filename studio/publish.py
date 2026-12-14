"""Render a normalized snapshot with the same local JS, CSS and pagination as the editor."""
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import zipfile

ROOT=Path(__file__).resolve().parent.parent


def enabled():
    return bool(importlib.util.find_spec("playwright"))


def encode(obj):
    return json.dumps(obj,ensure_ascii=False,indent=2,allow_nan=False).encode('utf-8')


def slides_export(doc):
    from pptx import Presentation
    from pptx.util import Inches,Pt
    from pptx.dml.color import RGBColor
    import unicodedata
    deck=Presentation()
    deck.slide_width=Inches(13.333)
    deck.slide_height=Inches(7.5)
    name=doc['work']['packet']['brand']['name']
    def page(title,lines,dark=False):
        slide=deck.slides.add_slide(deck.slide_layouts[6])
        fill=slide.background.fill
        fill.solid()
        fill.fore_color.rgb=RGBColor.from_string('103D30' if dark else 'F7F9F4')
        def label(x,y,w,h,content,size,color,bold=False):
            t=slide.shapes.add_textbox(*(Inches(i) for i in (x,y,w,h))).text_frame
            t.word_wrap=True
            t.auto_size=None
            t.margin_left=t.margin_right=t.margin_top=t.margin_bottom=0
            for i,line in enumerate(content):
                p=t.add_paragraph() if i else t.paragraphs[0]
                p.space_after=Pt(9)
                p.line_spacing=1.22
                p.text=line
                p.font.name='Malgun Gothic'
                p.font.size=Pt(size)
                p.font.bold=bold
                p.font.color.rgb=RGBColor.from_string(color)
        accent='CFF59B' if dark else '1B624C'
        label(.72,.55,11.9,.45,['NAME TAG     /     '+doc['derived']['status']+'     /     R'+str(doc['work']['revision'])],14,accent,True)
        label(.72,1.28,11.88,1.5,[title],32 if len(title)<26 else 22,accent,True)
        label(.72,2.74,11.88,4.1,lines,18,'FFFFFF' if dark else '213F34')
        label(11.9,6.9,1,.32,[str(len(deck.slides)).zfill(2)],11,accent)
    page(' '.join(name.split()),['브랜드 전략 보고서',doc['work']['day']],True)
    def width(ch):
        return 2 if unicodedata.east_asian_width(ch) in 'WFA' or ch.isupper() else 1.2
    def wrap(txt):
        # Prefer whole words so monetary values and citations stay together.
        line=''
        score=0
        for word in txt.split():
            size=sum(width(c) for c in word)
            if line and score+1.2+size>80:
                yield line
                line='';score=0
            if line:
                line+=' ';score+=1.2
            for ch in word:
                if score+width(ch)>80:
                    yield line
                    line='';score=0
                score+=width(ch);line+=ch
        if line:yield line
    for section in doc['slides']:
        groups=[]
        lines=[]
        for part in section['parts']:
            block=list(wrap(part))
            if lines and len(lines)+len(block)>8:
                groups.append(lines);lines=[]
            while len(block)>8:
                take=7 if len(block)==9 else 8
                groups.append(block[:take]);block=block[take:]
            lines.extend(block)
        if lines:groups.append(lines)
        for i,group in enumerate(groups):
            page(section['title']+(' · 계속' if i else ''),group)
    result=io.BytesIO()
    deck.save(result)
    return result.getvalue()


def render(raw,kind):
    from playwright.sync_api import sync_playwright, Error
    opts={'headless':True}
    if os.getenv("NAMETAG_CHROMIUM"):
        opts["executable_path"]=os.environ["NAMETAG_CHROMIUM"]
    try:
        with sync_playwright() as pw:
            b=pw.chromium.launch(**opts)
            try:
                page=b.new_page(offline=True)
                page.route('**/*',lambda route:route.abort())
                css=(ROOT/'web/print.css').read_text(encoding='utf-8')
                page.set_content('<!doctype html><html lang="ko"><meta charset="utf-8"><style>'+css+'</style><body><div id="pages"></div></body></html>')
                for js in ('core.js','report.js'):
                    page.add_script_tag(path=str(ROOT/'web'/js))
                page.emulate_media(media='print')
                doc=page.evaluate("""async raw=>{
                    await document.fonts.ready;
                    const work=NT.restore(NT.read(raw),true);
                    const sheets=document.querySelector('#pages');
                    const slides=Report.render(sheets,work);
                    await document.fonts.ready;
                    const overflow=[...sheets.querySelectorAll('.r-body')].some(e=>e.scrollHeight>e.clientHeight+1);
                    if(overflow)throw Error('문장이 너무 깁니다. 내용을 나누어 주세요.');
                    return {work,derived:NT.derive(work),slides,count:sheets.children.length}
                }""",raw)
                if kind=='pptx':
                    return slides_export(doc)
                pdf=page.pdf(format='A4',prefer_css_page_size=True,print_background=True,display_header_footer=False)
            finally:
                b.close()
    except Error as exc:
        msg=str(exc).splitlines()[0][:130]
        if 'evaluate' in msg:
            raise ValueError('작업 데이터 검증 실패 · '+msg) from exc
        raise ValueError('Chromium 실행을 확인하세요. 브라우저 인쇄로도 PDF를 저장할 수 있습니다.') from exc
    if kind=='pdf':
        return pdf
    snapshot=doc['work']
    export=encode({**snapshot,'derived':doc['derived']})
    manifest={'revision':snapshot['revision'],'pages':doc['count'],'date':snapshot['day'],
              'sha256':{'report.pdf':hashlib.sha256(pdf).hexdigest(),'report.json':hashlib.sha256(export).hexdigest()}}
    result=io.BytesIO()
    with zipfile.ZipFile(result,'w',zipfile.ZIP_DEFLATED) as z:
        for name,body in [('report.pdf',pdf),('report.json',export),('manifest.json',encode(manifest))]:
            z.writestr(name,body)
    return result.getvalue()
