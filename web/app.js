'use strict';
const $=q=>document.querySelector(q), {esc,won}=Report;
const STORE='nametag.studio.1',BACKUP=STORE+'.bak';
const stepLabels=['자료 준비','근거 검토','인터뷰','전략 편집','보고서'];
let state=null,seen=null,storageIssue='',step=0,provider='ChatGPT',raw='',idea='',pending=null,dialogAction=null,timer,services={},previewToken=0;
const online=location.protocol==='http:'&&['127.0.0.1','localhost'].includes(location.hostname);
const btn=(text,act,alt=false,arg='',disabled=false)=>'<button class="btn '+(alt?'alt':'')+'" data-act="'+act+'" data-arg="'+esc(arg)+'" '+(disabled?'disabled':'')+'>'+esc(text)+'</button>';
const input=(label,id,v='',len=160,type='text')=>'<label>'+esc(label)+'<input id="'+id+'" type="'+type+'" maxlength="'+len+'" value="'+esc(v)+'"></label>';
const area=(label,id,v='',len=400)=>'<label>'+esc(label)+'<textarea rows="2" id="'+id+'" maxlength="'+len+'">'+esc(v)+'</textarea></label>';
const note=(t,style='hint')=>'<p class="'+style+'">'+esc(t)+'</p>';
const article=(title,content)=>'<section class="card"><h2>'+esc(title)+'</h2>'+content+'</section>';
function toast(msg){$('#toast').hidden=false;$('#toast').textContent=msg;clearTimeout(timer);timer=setTimeout(()=>$('#toast').hidden=true,3600)}
function alertUser(msg){
  if($('#modal').open){$('#issue').textContent=msg;$('#issue').hidden=false;return}
  $('#notice').hidden=false;$('#notice').textContent=msg;$('#notice').scrollIntoView({block:'nearest'});
}
function modal(title,body,label,callback){
  const dlg=$('#modal');
  dlg.innerHTML='<h2 id="dialog-title">'+esc(title)+'</h2>'+body+'<p id="issue" class="error" hidden></p><div class="actions">'+
    (label?btn(label,'confirm'):'')+btn(label?'취소':'닫기','dismiss',true)+'</div>';
  dialogAction=callback;if(!dlg.open)dlg.showModal();
}
function detailed(err){return String(err?.message||err).slice(0,260)}
function download(name,body,type='application/json'){
  const href=URL.createObjectURL(body instanceof Blob?body:new Blob([body],{type}));
  const a=document.createElement('a');a.href=href;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(href),60000);
}
const filename=s=>s.packet.brand.name.replace(/[^가-힣A-Za-z0-9_-]/g,'_')+'-r'+s.revision;
async function copy(t){
  try{await navigator.clipboard.writeText(t);toast('복사했어요. 사용할 AI에 붙여넣으세요.')}
  catch{modal('텍스트 복사',area('전체 선택 후 복사하세요.','copytext',t,50000));$('#copytext').select()}
}
function saved(){
  $('#saved').textContent=storageIssue?'저장 주의':state?'기기 저장 · R'+state.revision:'기기에서 작업';
  $('#backup').disabled=!state;
  if(storageIssue)alertUser(storageIssue);
}
function persist(previous,backup=false){
  const value=JSON.stringify(state);
  try{
    if(storageIssue||localStorage.getItem(STORE)!==seen)throw Error('다른 탭의 변경 또는 저장 오류가 있습니다.');
    if(backup&&seen&&previous)localStorage.setItem(BACKUP,seen);
    localStorage.setItem(STORE,value);seen=value;
  }catch(e){storageIssue='기존 저장본을 보호하기 위해 자동 저장을 멈췄어요. 지금 작업 파일을 저장한 뒤 새로 열어 주세요.'}
  saved();
}
function change(fn,{replace=false,redraw=true}={}){
  const old=state,updated=old?NT.clone(old):null;
  const next=fn(updated)||updated;
  if(!next)throw Error('먼저 자료를 불러오세요.');
  next.packet=NT.packet(next.packet);
  next.revision=replace?next.revision:((state?.revision||0)+1);
  next.day=NT.day();
  if(JSON.stringify(next).length>NT.MAX-100)throw Error('자료가 너무 큽니다. 일부를 나눠 저장해 주세요.');
  state=next;persist(old,replace);
  if(redraw)paint();
}
function loadStore(){
  try{
    seen=localStorage.getItem(STORE);
    if(seen!==null)state=NT.restore(NT.read(seen),true);
  }catch{storageIssue='저장본을 읽지 못했어요. 저장 안내에서 원본을 백업한 뒤 초기화하세요.'}
}
function go(n){
  $('#toast').hidden=true;
  if(!state&&n)throw Error('자료를 불러오거나 직접 작성을 시작해 주세요.');
  step=n;paint();$('#main').focus({preventScroll:true});window.scrollTo(0,0);
}
const allPrompt=()=>RES.channels[provider].note+'\n\n'+RES.core+(idea.trim()?'\n\n사용자 아이디어\n'+idea.trim():'');
function summary(){
  if(!state)return '<aside class="stack"><section class="hero"><span class="eyebrow">SAMPLE REPORT &nbsp; / &nbsp; 01</span><div class="art"><svg viewBox="0 0 300 178" aria-hidden="true"><g transform="translate(10,9) rotate(-12 140 80)">'+[0,1,2].map((v)=>'<rect x="'+(24+v*57)+'" y="16" width="128" height="128" rx="43" fill="'+['#398066','#83bd88','#cff699'][v]+'" transform="rotate(30 '+(88+v*57)+' 80)"/>').join('')+'<circle cx="244" cy="46" r="9" fill="#103e30"/></g></svg></div><h2>다시담</h2><p class="small">교내 다회용 컵 서비스의 가상 자료로<br>인터뷰부터 보고서까지 둘러보세요.</p>'+btn('예시로 시작하기  ↗','demo')+'</section><div class="card"><h3>자료가 아직 없나요?</h3>'+note('알고 있는 정보만 직접 입력해도 초안을 만들 수 있어요.')+btn('직접 작성하기','blank',true)+'</div></aside>';
  const d=NT.derive(state),p=state.packet;
  const stat=(k,v)=>'<div class="detail"><span>'+k+'</span><b>'+v+'</b></div>';
  return '<aside class="card side"><span class="eyebrow">WORKSPACE &nbsp; / &nbsp; R'+state.revision+'</span><h2>'+esc(p.brand.name)+'</h2>'+
    (p.demo?note('가상 실습 자료입니다.','warning'):'')+stat('고유 원문',d.unique+'개')+stat('채택한 주장',d.approved.length+' / '+p.evidence.length)+stat('남은 질문',d.missing.length+'개')+
    stat('점검 경고',d.warnings.length+'건')+
    (step<4?btn(stepLabels[step+1]+'으로 이동 →','go',false,step+1):'')+
    (step!==4?btn('보고서 바로 보기','go',true,4):'')+
    (step===0?btn('새 작업 시작','blank',true)+btn('예시 자료 열기','demo',true):'')+
    note('이 브라우저에 자동 저장됩니다. 다른 기기에서 이어가려면 작업 파일을 저장하세요.')+'</aside>';
}
function intake(){
  return '<div class="layout"><div class="stack">'+
  article('조사 지침 가져가기',note('사용할 AI 하나를 선택하고, 지침을 복사해 새 대화에 붙여넣으세요.')+
    '<div class="choices">'+Object.keys(RES.channels).map(k=>'<button class="choice" data-act="provider" data-arg="'+k+'" aria-pressed="'+(provider===k)+'">'+k+'</button>').join('')+'</div>'+
    '<label>사업 아이디어 <span class="hint">· 선택</span><input id="idea" maxlength="800" placeholder="예시  공강 시간에 공부할 빈 강의실을 찾는 앱" value="'+esc(idea)+'"></label>'+
    '<div class="actions">'+btn('지침 복사','copy')+btn(provider+(provider==='Gemini'?' Gem 지침 저장':provider==='ChatGPT'?' 플러그인 받기':' 스킬 받기'),'skill',true)+'</div>'+
    '<details><summary>사용법과 지침 확인</summary>'+note(provider==='Gemini'?'받은 텍스트를 Gem 요청 사항에 붙여넣으세요.':provider==='ChatGPT'?'지원되는 계정의 플러그인 ZIP 가져오기를 이용하거나 지침을 복사하세요.':'서비스의 스킬 업로드가 제공되면 ZIP을 등록하세요. 직접 복사해도 됩니다.')+
    '<textarea id="prompt-view" rows="7" readonly aria-label="조사 지침">'+esc(allPrompt())+'</textarea></details>')+
  article(state?'자료 추가 또는 작업 복원':'AI 결과 불러오기',note('조사 지침에 맞춘 JSON 파일을 놓거나 답변 한 묶음을 붙여넣으세요.')+
    '<textarea id="raw" aria-label="조사 결과 붙여넣기" placeholder="JSON 또는 JSON 코드 블록 붙여넣기" maxlength="650000">'+esc(raw)+'</textarea><input hidden type="file" id="file" accept=".json,.txt,.md,application/json">'+
    '<div class="actions">'+btn('파일 선택','file',true)+btn('불러오기','load')+(state?btn('현재 작업에 합치기','merge',true):'')+'</div>')+
  '</div>'+summary()+'</div>';
}
function openProject(next){
  const imported=next.imported;delete next.imported;
  change(()=>next,{replace:true,redraw:false});raw='';go(1);
  if(imported)toast('외부 작업본은 근거와 시장 수치를 다시 확인하세요.');
}
function replaceWith(next){
  if(state)modal('작업을 교체할까요?',note('현재 작업은 이 브라우저에 한 번 백업됩니다. 중요한 작업은 파일로도 저장하세요.')+note('열 작업 · '+next.packet.brand.name),'교체하기',()=>openProject(next));
  else openProject(next);
}
function ingest(merge){
  const val=NT.read(raw),next=NT.restore(val);
  if(!merge){
    if(val.format)next.imported=true;
    return replaceWith(next);
  }
  const base=state,merged=NT.merge(base,next.packet);
  const extra=merged.skipped.map(({group,k,v},i)=>'<label class="box"><input type="checkbox" id="pick'+i+'"> '+esc(group==='brand'?NT.FIELDS[k][0]:NT.STRATEGY[k])+' · 새 값 사용'+note('현재 · '+state.packet[group][k])+note('새 값 · '+v)+'</label>').join('');
  modal('추가할 자료 확인',note('새 근거 '+(merged.state.packet.evidence.length-base.packet.evidence.length)+'건 · 같은 사업의 빈 항목을 채웁니다. 기존 값은 선택한 항목만 바뀝니다.')+extra,'합치기',()=>{
    if(base!==state)throw Error('작업이 변경됐습니다. 다시 시도하세요.');
    merged.skipped.forEach(({group,k,v},i)=>{if($('#pick'+i).checked)merged.state.packet[group][k]=v});
    change(()=>merged.state,{redraw:false});raw='';go(1);
  });
}
async function fileRead(f){
  if(!f)return;
  if(f.size>NT.MAX*4)throw Error('파일이 너무 큽니다.');
  const text=await f.text();if(text.length>NT.MAX)throw Error('650,000자 이내로 나눠 주세요.');
  raw=text;$('#raw').value=raw;toast('파일을 읽었어요. 불러오기 또는 합치기를 선택하세요.');
}
function evidence(){
  const d=NT.derive(state),p=state.packet;
  const es=p.evidence.map((e,i)=>{
    const ok=state.reviews.includes(e.id);
    return '<section class="card"><div class="between"><span class="number">'+esc(e.id)+'</span><span class="pill '+(ok?'good':'')+'">'+(ok?'작성자 채택':'검토 대기')+'</span></div>'+
      '<h3>'+esc(e.claim)+'</h3>'+note([e.publisher,e.date||'날짜 미입력',e.topic].filter(Boolean).join(' · '))+
      '<div class="quote">'+esc(e.quote||'직접 확인한 원문 발췌가 필요합니다.')+'</div><a href="'+esc(e.url)+'" target="_blank" rel="noreferrer noopener">'+esc(e.title)+' ↗</a>'+
      '<div class="actions">'+btn(ok?'채택 취소':'원문 검토 후 채택','approve',false,i)+btn('근거 수정','editE',true,i)+
      (services.read?btn('원문 대조','fetch',true,i):'')+'</div></section>';
  }).join('');
  const ms=p.markets.map((m,i)=>{
    const current=d.market.find(v=>v.i===i),checked=state.checked.includes(i);
    return '<div class="box"><div class="between"><span class="number">'+m.segment+'</span><span class="pill">'+(current?(current.confirmed?'수치 확인':'가정'):'비교 보류')+'</span></div>'+
      '<h3>'+esc(m.scope)+' · '+m.year+'</h3>'+note(m.customers.toLocaleString('ko-KR')+'명 × '+won(m.annual)+' / 년 · '+(m.sourceIds.join(', ')||'근거 없음'))+
      '<p class="money">'+won(m.customers*m.annual)+'</p>'+
      (m.reportedAmount!=null?note('원자료의 '+won(m.reportedAmount)+'과 달라 자동으로 재계산했어요. 두 값을 확인하고 수치 수정에서 저장하면 경고가 해제됩니다.','warning'):'')+
      '<div class="actions">'+(p.markets.filter(r=>r.segment===m.segment).length>1?btn(state.selected.includes(i)?'선택 보류':'이 기준 선택','choose',true,i):'')+
      btn('수치 수정','editM',true,i)+(current&&NT.linked(state,m)?btn(checked?'확인 해제':'두 값의 근거 확인','checkM',false,i):'')+'</div></div>';
  }).join('');
  return '<div class="layout"><div class="stack">'+article('원문과 주장',note('발행일, 인용 문구, 주장과 문맥을 확인하세요. 채택한 문장만 인용합니다. 같은 쟁점의 다른 주장을 선택하면 기존 채택은 해제됩니다.')+
    (!services.read?note('원문은 링크로 직접 열 수 있어요. 데스크톱 실행기에서는 문구 대조도 지원합니다.'):'')+
    btn('근거 추가','editE',true,-1)+(!es?note('아직 근거가 없습니다. 가설을 표시한 초안으로 진행할 수 있어요.','help'):''))
    +es+article('시장 규모',note('TAM 전체 시장 · SAM 유효 시장 · SOM 초기 확보 목표. 같은 구간의 값은 하나만 선택합니다. 확인하지 않은 금액은 가정으로 표시합니다.')+
      d.warnings.map(a=>note(a,'warning')).join('')+ms+btn('시장 입력 추가','editM',true,-1))+
      '<div class="actions">'+btn('추가 조사 요청 복사','follow',true)+btn('인터뷰로 이동 →','go',false,2)+'</div></div>'+summary()+'</div>';
}
function editSource(i){
  const p=state.packet,e=p.evidence[i]||{};
  modal(i<0?'근거 추가':'근거 수정',input('공개 원문 URL','eurl',e.url,1000)+input('자료명','etitle',e.title)+
    '<div class="grid">'+input('발행처','epub',e.publisher,80)+input('발행일','edate',e.date,10,'date')+'</div>'+
    area('짧은 직접 인용','equote',e.quote,480)+area('보고서에 인용할 주장','eclaim',e.claim,360)+input('쟁점 그룹 · 상충하는 주장끼리 같은 이름','etopic',e.topic,80)+note('수정한 근거와 연결된 수치의 확인은 초기화됩니다.'),'저장',()=>{
      const get=k=>$('#e'+k).value;
      const patch={url:get('url'),title:get('title'),publisher:get('pub'),date:get('date'),quote:get('quote'),claim:get('claim'),topic:get('topic')};
      change(s=>{if(i>=0)NT.editEvidence(s,e.id,patch);else{
        let n=p.evidence.length+1;while(p.evidence.some(a=>a.id==='E'+n))n++;
        s.packet.evidence.push({...patch,id:'E'+n});
      }});
    });
}
function editMarket(i){
  const p=state.packet,m=p.markets[i]||{sourceIds:[]};
  modal(i<0?'시장 입력 추가':'시장 입력 수정','<label>시장 구간<select id="mseg">'+NT.SEGMENTS.map(k=>'<option '+(m.segment===k?'selected':'')+'>'+k+'</option>').join('')+'</select></label>'+
    input('지역과 대상','mscope',m.scope,110)+input('기준 연도','myear',m.year??Number(NT.day().slice(0,4)),4,'number')+
    '<div class="grid">'+input('고객 수 (명)','mcount',m.customers,15,'number')+input('고객당 연 매출 (원)','mannual',m.annual,15,'number')+'</div>'+
    input('연결할 근거 ID · 쉼표로 구분','mrefs',m.sourceIds.join(', '),600)+note(p.evidence.map(e=>e.id+' · '+e.title).join(' / ')||'근거가 없으면 가정으로 표시합니다.'),'저장',()=>{
      const get=k=>$('#m'+k).value.trim(),n=k=>get(k)===''?null:Number(get(k));
      const newRow={segment:get('seg'),scope:get('scope'),year:n('year'),customers:n('count'),annual:n('annual'),sourceIds:get('refs').split(',').map(x=>x.trim()).filter(Boolean)};
      change(s=>{
        const keep=j=>i!==j&&s.packet.markets[j].segment!==newRow.segment;
        s.selected=s.selected.filter(keep);s.checked=s.checked.filter(keep);
        if(i<0)s.packet.markets.push(newRow);else s.packet.markets[i]=newRow;
      });
    });
}

function interview(){
  const b=state.packet.brand,d=NT.derive(state);
  const field=k=>area(NT.FIELDS[k][0]+' · '+NT.FIELDS[k][1],'brand-'+k,b[k],k==='name'?64:400);
  const known=Object.keys(b).filter(k=>!d.missing.includes(k));
  return '<div class="layout"><div class="stack">'+article('남은 질문 '+d.missing.length+'개',note('이미 제공한 정보는 아래 답변에 모았어요. 모르는 항목은 비워 두세요.')+
    '<div class="rate"><span style="display:block;height:6px;width:'+100*known.length/Object.keys(b).length+'%;background:#257754;border-radius:8px"></span></div>'+
    '<form id="answers" class="stack">'+(d.missing.map(field).join('')||note('모든 기본 답변을 받았어요. 전략을 검토해 보세요.','help'))+
    '<details><summary>이미 입력한 답변 '+known.length+'개 수정</summary><div class="stack">'+known.map(field).join('')+'</div></details></form>'+
    '<div class="actions">'+btn('답변 확인','refresh',true)+btn('전략 편집 →','go',false,3)+'</div>')+'</div>'+summary()+'</div>';
}
function strategy(){
  const p=state.packet;
  const fields=Object.keys(NT.STRATEGY).map(k=>'<div>'+area(NT.STRATEGY[k],'strategy-'+k,p.strategy[k],650)+
    '<div class="actions">'+btn('작성 요청 복사','ask',true,k)+(services.model?btn('AI 제안 받기','suggest',true,k):'')+'</div></div>');
  return '<div class="layout"><div class="stack">'+article('전략 제안',note('외부 AI가 작성한 전략을 고치거나 빈 항목만 보완하세요. 모든 전략은 검증할 제안으로 표시됩니다.')+
    note(services.model?'선택 모델 · '+services.model+' · 요청하는 문장만 검토 후 반영합니다.':'모델 연결 없이 직접 편집하거나, 작성 요청을 복사해 외부 AI에서 답을 받아 붙여넣으세요.','help')+
    '<div class="stack">'+fields.slice(0,3).join('')+'</div><details><summary>고객 여정 · SWOT · 수익 구조 · 실험 계획</summary><div class="stack">'+fields.slice(3,11).join('')+'</div></details>'+
    '<details><summary>브랜드 이야기 · 시장 해석 · 캔버스 · 디자인</summary>'+
    note('선택 항목입니다. 작성한 주제만 보고서에 추가됩니다.')+'<div class="stack">'+fields.slice(11).join('')+'</div></details>')+
    article('고객과 경쟁 가설',note('조사 자료의 고객 유형과 대안을 추가하고 수정할 수 있어요. 근거 없이 점수를 만들지 마세요.')+
    ['personas','competitors','hypotheses'].map((k,i)=>'<div class="box"><h3>'+['고객 유형','경쟁 대안','검증할 가설'][i]+'</h3>'+
      p[k].map((v,j)=>'<div class="between"><span>'+esc(v.name??v)+'</span>'+btn('수정','item',true,k+','+j)+'</div>').join('')+
      btn('추가','item',true,k+',-1')+'</div>').join(''))+
    btn('보고서 미리보기 →','go',false,4)+'</div>'+summary()+'</div>';
}
function editItem(arg){
  const [k,j]=arg.split(','),i=Number(j),a=state.packet[k][i]??(k==='hypotheses'?'':{}),persona=k==='personas',hyp=k==='hypotheses';
  const get=k=>$('#f-'+k).value.trim(),number=k=>get(k)===''?null:Number(get(k));
  const keys={job:'하려는 일',pain:'불편',gain:'기대 편익',solution:'해결 방법',rationale:'점수 평가 근거'};
  const scores={S:'시장 크기',F:'빈도',I:'심각도',A:'접근성',P:'문제 해결',G:'편익',D:'차별성',C:'실행 역량'};
  const html=hyp?area('가설과 확인 방법','f-text',a,360):input('이름','f-name',a.name,70)+
    (persona?Object.entries(keys).map(([x,l])=>area(l,'f-'+x,a[x],240)).join('')+
      note('평가 점수 · 각 0~100, 측정하지 않은 점수는 비워 두세요.')+
      '<div class="grid">'+Object.entries(scores).map(([x,l])=>input(x+' '+l,'f-'+x,a.scores?.[x]??'',3,'number')).join('')+'</div>':
    area('고객이 비교할 차이','f-diff',a.difference,300)+input('근거 ID · 쉼표로 구분','f-refs',a.sourceIds?.join(', '),600)+
    '<div class="grid">'+input('접근성 0~100','f-x',a.x??'',3,'number')+input('전문성 0~100','f-y',a.y??'',3,'number')+'</div>');
  modal(hyp?'검증할 가설':persona?'고객 유형':'경쟁 대안',html+(i>=0?'<label><input type="checkbox" id="remove"> 이 항목 삭제</label>':''),'저장',()=>{
    change(s=>{
      if($('#remove')?.checked){s.packet[k].splice(i,1);return}
      const item=hyp?get('text'):{name:get('name')};
      if(persona){
        for(const x in keys)item[x]=get(x);
        item.scores={};for(const x in scores)item.scores[x]=number(x);
      }else if(!hyp)Object.assign(item,{difference:get('diff'),sourceIds:get('refs').split(',').map(x=>x.trim()).filter(Boolean),x:number('x'),y:number('y')});
      s.packet[k][i<0?s.packet[k].length:i]=item;
    });
  });
}
function showReport(){
  const d=NT.derive(state);
  return '<div class="layout export"><div class="preview"><div id="preview-inner"></div></div><aside class="side card"><span class="eyebrow">PUBLISH &nbsp; / &nbsp; R'+state.revision+'</span><h2>'+esc(state.packet.brand.name)+'</h2><div class="between"><span class="pill">'+d.status+'</span><b id="count"></b></div>'+
    note('미채택 주장 '+(state.packet.evidence.length-d.approved.length)+'건은 인용하지 않았습니다. 미확인 금액은 가정으로 표시됩니다.')+
    d.warnings.map(x=>note(x,'warning')).join('')+
    (services.pdf?btn('PDF + JSON 묶음 저장','bundle')+btn('PDF 파일 저장','pdf',true):'')+
    btn('인쇄 · PDF로 저장','print',!!services.pdf)+btn('웹 보고서 저장','html',true)+btn('작업 JSON 저장','save',true)+
    (services.pptx?btn('발표자료 PPTX 저장','pptx',true):'')+
    note('인쇄는 A4, 배율 100%, 여백 없음, 머리글·바닥글 끄기, 배경 그래픽 켜기를 권장합니다.')+
    (!services.pdf?note('데스크톱 실행기에서 PDF와 JSON을 한 번에 다운로드할 수 있습니다.'):'')+
    btn('검토로 돌아가기','go',true,1)+'</aside></div>';
}
function scale(){
  const el=$('#preview-inner');
  if(el)el.style.zoom=Math.min(1,(el.parentNode.clientWidth-parseFloat(getComputedStyle(el.parentNode).paddingLeft)*2)/794);
}
function makePages(){
  const dest=$('#pages');Report.render(dest,state);
  const preview=$('#preview-inner');
  if(preview){preview.innerHTML=dest.innerHTML;$('#count').textContent=dest.children.length+'쪽 · A4';scale()}
}
function paperHTML(){
  makePages();
  return '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(state.packet.brand.name)+' · NAME TAG</title><style>body{background:#edf1ed;margin:0}.sheet{margin:24px auto}'+$('#paper').textContent+'</style></head><body><div id="pages">'+$('#pages').innerHTML+'</div></body></html>';
}
function paint(){
  $('#notice').hidden=true;saved();
  const labels=['자료를 한곳에 모으세요','근거와 수치를 확인하세요','필요한 것만 더 물어볼게요','전략을 다듬으세요','브랜드 전략 보고서'];
  const desc=['쓰던 AI에서 조사하고, 이곳에서 보고서를 완성하세요.','출처를 직접 열고 채택할 주장을 선택하세요.','이미 전달한 내용은 다시 묻지 않아요.','고객에게 어떤 가치를 제안할지 정리하세요.','출력 전에 금액, 가정, 인용 문장을 대조하세요.'];
  $('#steps').innerHTML=stepLabels.map((s,i)=>'<button data-act="go" data-arg="'+i+'" '+(i&&!state?'disabled':'')+' '+(step===i?'aria-current="step"':'')+' class="'+(step>i?'past':'')+'"><i>'+(i+1)+'</i>'+s+'</button>').join('');
  $('#main').innerHTML='<div class="intro"><span class="eyebrow">STEP 0'+(step+1)+' &nbsp; / &nbsp; 05</span><h1>'+labels[step]+'</h1><p>'+desc[step]+'</p></div>'+[intake,evidence,interview,strategy,showReport][step]();
  $('#pages').innerHTML='';
  if(step===4)makePages();
}
function onEdit(el){
  const id=el.id;
  if(id==='raw'){raw=el.value;return}
  if(id==='idea'){idea=el.value;$('#prompt-view').value=allPrompt();return}
  const [group,k]=id.split('-');
  if(group!=='brand'&&group!=='strategy')return;
  if(el.value.trim()===state.packet[group][k]){
    el.setCustomValidity('');$('#notice').hidden=!storageIssue;return;
  }
  try{
    change(s=>{s.packet[group][k]=el.value},{redraw:false});
    el.setCustomValidity('');$('#notice').hidden=!storageIssue;
    if(group==='brand'){
      const count=NT.derive(state).missing.length;
      $('#main .card h2').textContent='남은 질문 '+count+'개';
      $('.rate span').style.width=100*(1-count/Object.keys(NT.FIELDS).length)+'%';
    }
    const aside=$('.layout .side');if(aside)aside.outerHTML=summary();
  }catch(e){el.setCustomValidity(detailed(e));alertUser(detailed(e))}
}
async function post(url,payload,blob=false){
  const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json','X-Name-Tag':'1'},body:JSON.stringify(payload),signal:AbortSignal.timeout(70000)});
  if(!r.ok){const msg=await r.json().catch(()=>({}));throw Error(msg.error||'요청에 실패했습니다. 입력 내용을 확인해 주세요.')}
  return blob?r.blob():r.json();
}
function aiInput(k){
  const b=state.packet.brand;
  return {field:NT.STRATEGY[k],original:state.packet.strategy[k],brief:[b.name,b.product,b.problem,b.value,b.target,b.channel,b.price,b.action].map(x=>x.slice(0,150)),
    evidence:NT.derive(state).approved.slice(0,4).map(e=>('['+e.id+'] '+e.claim).slice(0,180))};
}
function askAI(k){
  const base=state,payload=aiInput(k);
  modal('문장 제안 받기',note('모델 · '+services.model)+note('아래 정보만 전송합니다. 외부 API를 설정했다면 요금이 발생할 수 있습니다.')+
    '<textarea rows="8" aria-label="보낼 내용" readonly>'+esc(JSON.stringify(payload,null,2))+'</textarea>','한 번 요청',async()=>{
      $('#modal').close();toast('제안을 준비하고 있어요.');const token=++previewToken;
      const result=await post('/api/suggest',payload);
      if(base!==state||token!==previewToken||$('#modal').open){toast('작업 상태가 바뀌어 이전 제안을 제외했어요.');return}
      modal('제안 비교 · '+payload.field,note('기존 내용')+note(payload.original||'입력 전','quote')+area('제안 내용 · 확인 후 수정하세요.','proposal',result.text,650),'이 문장만 적용',()=>{
        if(state!==base)throw Error('편집한 내용이 있어 다시 요청해야 합니다.');
        change(s=>{s.packet.strategy[k]=$('#proposal').value});
      });
    });
}
function help(){
  modal('저장 및 개인정보',note('작업은 현재 브라우저에 저장됩니다. 공용 컴퓨터에서는 JSON을 내려받고 작업 기록을 지우세요. 작성 중인 아이디어와 가져오기 전의 텍스트는 자동 저장하지 않습니다.')+
    note('작업 파일에는 미채택 자료도 들어 있습니다. 공유용으로는 보고서를 사용하세요. 다른 기기에서 작업 파일을 불러오면 검토 결정은 다시 확인해야 합니다.')+
    note('원문 대조는 선택한 URL만 조회합니다. AI 제안은 미리 보여 준 정보를 설정한 모델에 한 번 보냅니다. 외부 AI의 한도와 요금은 계정마다 다릅니다.')+
    '<div class="actions">'+btn('저장 원본 받기','original',true)+btn('직전 작업 복원','undo',true)+btn('기기 기록 지우기','clear',true)+'</div>');
}
async function action(a,arg,button){
  const i=Number(arg);
  if(a==='dismiss')return $('#modal').close();
  if(a==='confirm'){
    const current=dialogAction;
    button.disabled=true;try{await current();if(dialogAction===current)$('#modal').close()}finally{button.disabled=false}return;
  }
  const invalid=$('#main :invalid');
  if(invalid&&!['help','save','clear','original'].includes(a)){invalid.reportValidity();return}
  switch(a){
    case 'home':return go(0);
    case 'help':return help();
    case 'go':return go(i);
    case 'refresh':return go(step);
    case 'provider':provider=arg;paint();return;
    case 'copy':return copy(allPrompt());
    case 'skill':{const x=RES.channels[provider];return download(x.name,Uint8Array.from(atob(x.data),c=>c.charCodeAt(0)),'application/octet-stream')}
    case 'file':$('#file').click();return;
    case 'load':case 'merge':return ingest(a==='merge');
    case 'demo':return replaceWith(NT.fresh(RES.demo));
    case 'blank':return modal('새 브랜드 시작',input('브랜드명 또는 가칭','new-name','',64)+area('제품 또는 아이디어','new-product',idea.slice(0,400))+note('기존 작업이 있다면 기기에 한 번 백업됩니다.'),'작성 시작',()=>{
      const next=NT.fresh({schema_version:'1.0',brand:{name:$('#new-name').value,product:$('#new-product').value}});
      openProject(next);go(2);
    });
    case 'save':return download(filename(state)+'.nametag.json',JSON.stringify(state));
    case 'approve':{
      const id=state.packet.evidence[i].id;
      if(state.reviews.includes(id))return change(s=>NT.approve(s,id,false));
      return modal('원문 검토 확인',note(state.packet.evidence[i].claim,'quote')+note('링크, 발행일과 인용 문맥을 직접 확인한 경우에만 채택하세요. 같은 쟁점의 상충하는 채택은 취소됩니다.'),'확인하고 채택',()=>change(s=>NT.approve(s,id,true)));
    }
    case 'editE':return editSource(i);
    case 'editM':return editMarket(i);
    case 'item':return editItem(arg);
    case 'choose':return change(s=>{if(s.selected.includes(i)){s.selected=s.selected.filter(x=>x!==i);s.checked=s.checked.filter(x=>x!==i)}else NT.choose(s,i)});
    case 'checkM':{
      if(state.checked.includes(i))return change(s=>{s.checked=s.checked.filter(x=>x!==i)});
      return modal('수치 확인',note('연결한 자료가 해당 연도와 지역의 고객 수 및 연 매출을 뒷받침하는지 직접 확인하세요.'),'두 값 확인',()=>change(s=>{NT.choose(s,i);s.checked.push(i)}));
    }
    case 'follow':return copy(NT.prompt(state));
    case 'ask':return copy('한국어로 '+NT.STRATEGY[arg]+' 한 항목만 제안하세요. 추가 조사 없이 아래 입력만 활용하세요. 수치를 만들지 말고 400자 이내 문장만 출력하세요.\n'+JSON.stringify(aiInput(arg)));
    case 'suggest':return askAI(arg);
    case 'fetch':{
      const e=state.packet.evidence[i],base=state;
      if(!e.quote)throw Error('먼저 대조할 원문 발췌를 입력하세요.');
      button.disabled=true;button.textContent='대조 중…';
      try{const r=await post('/api/read',{url:e.url,quote:e.quote});
        if(base!==state||$('#modal').open)return;
        modal(r.match?'동일 문구가 있습니다':'일치하는 문구를 찾지 못했습니다',note('일부 공개 본문입니다. 주장의 타당성은 직접 확인해 주세요.')+note(r.context,'quote'));
      }finally{button.disabled=false;button.textContent='원문 대조'}return;
    }
    case 'print':makePages();window.print();return;
    case 'html':return download(filename(state)+'.html',paperHTML(),'text/html;charset=utf-8');
    case 'bundle':case 'pdf':case 'pptx':{
      const snapshot=state;
      button.disabled=true;const label=button.textContent;button.textContent='만드는 중…';
      try{const blob=await post('/api/'+a,snapshot,true);download(filename(snapshot)+'.'+(a==='bundle'?'zip':a),blob)}
      finally{button.textContent=label;button.disabled=false}return;
    }
    case 'original':return download('nametag-storage.txt',localStorage.getItem(STORE)||'','text/plain');
    case 'undo':{
      const old=localStorage.getItem(BACKUP);if(!old)throw Error('이전 작업이 없습니다.');
      $('#modal').close();return replaceWith(NT.restore(NT.read(old),true));
    }
    case 'clear':return modal('기기에 저장한 작업과 백업을 지울까요?',note('삭제 전에 필요한 작업 파일을 저장하세요.'),'기기에서 삭제',()=>{
      localStorage.removeItem(STORE);localStorage.removeItem(BACKUP);state=null;storageIssue='';seen=null;raw=idea='';go(0);
    });
  }
}
document.addEventListener('click',e=>{
  const b=e.target.closest('button[data-act]');if(!b||b.disabled)return;
  action(b.dataset.act,b.dataset.arg,b).catch(e=>alertUser(detailed(e)));
});
document.addEventListener('input',e=>onEdit(e.target));
document.addEventListener('change',e=>{if(e.target.id==='file'){fileRead(e.target.files[0]).catch(e=>alertUser(detailed(e)));e.target.value=''}});
document.addEventListener('dragover',e=>{if(e.target.id==='raw'){e.preventDefault();e.target.classList.add('drag')}});
document.addEventListener('dragleave',e=>{if(e.target.id==='raw')e.target.classList.remove('drag')});
document.addEventListener('drop',e=>{if(e.target.id==='raw'){e.preventDefault();e.target.classList.remove('drag');fileRead(e.dataTransfer.files[0]).catch(e=>alertUser(detailed(e)))}});
addEventListener('resize',scale);
addEventListener('storage',e=>{if(e.key===STORE&&e.newValue!==seen){storageIssue='다른 탭에서 작업을 바꿨어요. 이 탭은 파일 저장만 가능합니다. 저장 후 새로고침하세요.';saved()}});
addEventListener('beforeprint',()=>{if(state)makePages()});
loadStore();paint();
if(online)fetch('/api/status').then(r=>r.json()).then(x=>{services=x;if(!$('#modal').open&&!$('input:focus,textarea:focus')&&step)paint()}).catch(()=>{});
