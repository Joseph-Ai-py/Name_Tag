(function(root){
  'use strict';
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const won=n=>n.toLocaleString('ko-KR')+'원';
  const row=(k,v)=>v?'<div class="r-row"><strong>'+esc(k)+'</strong><p>'+esc(v)+'</p></div>':'';
  const para=(v,c='')=>v?'<p class="r-p '+c+'">'+esc(v)+'</p>':'';
  const sub=v=>'<h3>'+esc(v)+'</h3>';
  const tag=v=>'<span class="r-tag">'+esc(v)+'</span>';
  const card=(k,v)=>v?'<div class="r-card">'+sub(k)+para(v)+'</div>':'';
  const chunk=(v,n)=>Array.from({length:Math.ceil(v.length/n)},(_,i)=>v.slice(i*n,i*n+n));
  function plot(points,x,y){
    const positions=new Map();
    let svg='<svg viewBox="0 0 600 294" role="img" aria-label="'+esc(x+' · '+y)+'">';
    for(let i=0;i<=4;i++){
      const px=52+i*128,py=236-i*51;
      svg+='<path stroke="'+(i===2?'#81aa95':'#dbe4db')+'" d="M52 '+py+'H564 M'+px+' 32V236"/><text x="'+px+'" y="254" text-anchor="middle">'+i*25+'</text><text x="41" y="'+(py+4)+'" text-anchor="end">'+i*25+'</text>';
    }
    svg+='<text x="52" y="17">'+esc(y)+'</text><text x="564" y="281" text-anchor="end">'+esc(x)+'</text>';
    for(const a of points){
      const key=a.x+','+a.y;
      if(!positions.has(key))positions.set(key,[]);
      positions.get(key).push(a.i);
    }
    for(const [key,numbers] of positions){
      const [a,b]=key.split(',').map(Number),px=52+5.12*a,py=236-2.04*b;
      svg+='<circle cx="'+px+'" cy="'+py+'" r="12" fill="#105441"/><text x="'+px+'" y="'+(py+4)+'" text-anchor="middle" fill="white">'+(numbers.length>1?'×'+numbers.length:numbers[0])+'</text>';
    }
    return '<div class="r-plot">'+svg+'</svg></div>';
  }
  function outline(s){
    const d=NT.derive(s),p=s.packet,b=p.brand,t=p.strategy,chapters=[];
    const add=(label,title,blocks)=>{const filled=blocks.filter(Boolean);if(filled.length)chapters.push({label,title,blocks:filled})};
    const has=id=>d.approved.some(e=>e.id===id);
    const refs=r=>r.sourceIds.filter(has).map(id=>'['+id+']').join(' ');
    const metrics=[['검토한 주장',d.approved.length+' / '+p.evidence.length],['고객 유형',p.personas.length+'개'],['남은 질문',d.missing.length+'개']];
    add('BRAND BRIEF','사업의 핵심',[
      '<div class="r-metrics">'+metrics.map(([k,v])=>'<div>'+esc(k)+'<b>'+esc(v)+'</b></div>').join('')+'</div>',
      ...['product','target','problem','value','price','channel','resources'].map(k=>row(NT.FIELDS[k][0],b[k])),
      card('지금 결정할 일',b.action||'핵심 고객이 겪는 불편과 기존 대안을 확인하세요.'),
      !d.approved.length?para('사용자 검토를 마친 외부 근거가 없습니다. 아래 전략과 수치는 가설로 검토하세요.','r-muted'):''
    ]);
    add('BRAND FOUNDATION','브랜드의 약속과 이야기',[
      card('존재 이유와 약속',t.foundation),card('성격과 행동 원칙',t.identity),card('이름과 시작 이야기',t.story)
    ]);
    const maximum=Math.max(...d.market.map(r=>r.total),1);
    add('MARKET MODEL','시장 규모와 계산 기준',[
      para('고객 수 × 연간 고객당 매출 · 원화 기준. 금액은 입력한 두 값으로 다시 계산합니다. 출처의 해석과 범위는 작성자가 검토합니다.'),
      card('시장 해석과 적용 범위 · 가설',t.marketContext),
      ...d.market.map(m=>'<div class="r-market">'+tag(m.confirmed?'작성자 확인 '+refs(m):'가정 · 미확인')+
        '<h3>'+m.segment+' · '+esc(m.scope)+' ('+m.year+')</h3><b>'+won(m.total)+'</b><div><i style="width:'+m.total*100/maximum+'%"></i></div>'+
        para(m.customers.toLocaleString('ko-KR')+'명 × '+won(m.annual)+' / 년')+'</div>'),
      !d.market.length?card('산출 보류','지역과 연도, 확인 가능한 고객 수, 고객당 연간 매출이 필요합니다.'):null,
      ...d.warnings.map(x=>para(x,'r-warn')),
      ...NT.SEGMENTS.filter(k=>!d.market.some(m=>m.segment===k)).map(k=>row(k,'미산출'))
    ]);
    for(const persons of chunk(p.personas,2)){
      add('CUSTOMER PROFILE','고객 가설과 가치 제안',persons.map(a=>'<div class="r-box">'+tag('가설')+sub(a.name)+
        row('하려는 일',a.job)+row('불편',a.pain)+row('기대 편익',a.gain)+row('제안',a.solution)+'</div>'));
    }
    const points=p.personas.map((a,i)=>({i:i+1,...NT.fit(a)})).filter(a=>a.x!==undefined);
    if(p.personas.length)add('VALUE FIT','고객별 적합도',[
      points.length?plot(points,'고객 매력도 X','해결 적합도 Y'):para('8개 평가 점수와 근거가 있는 경우에만 좌표를 계산합니다.'),
      ...p.personas.map((a,i)=>{
        const f=NT.fit(a);
        return row((i+1)+' · '+a.name,(f?'X '+f.x+'    Y '+f.y+' · 평가 가설':'미측정')+(a.rationale?'\n'+a.rationale:'')+
          (f?'\n'+Object.entries(a.scores).map(([k,v])=>k+' '+v).join('   '):''));
      }),
      para('X = 0.35S + 0.25F + 0.25I + 0.15A  /  Y = 0.35P + 0.30G + 0.20D + 0.15C','r-muted'),
      para('S 시장 크기 · F 빈도 · I 심각도 · A 접근성 · P 문제 해결 · G 편익 · D 차별성 · C 실행 역량. 동일 위치의 숫자 ×n은 겹친 고객 수입니다.','r-muted')
    ]);
    const competitors=p.competitors.map((a,i)=>({...a,i:i+1})).filter(a=>a.x!=null&&a.y!=null);
    add('ALTERNATIVES','경쟁 대안과 포지셔닝',[
      competitors.length?para('접근성과 전문성을 각각 100점 만점으로 평가한 가설입니다.'):null,
      competitors.length?plot(competitors,'접근성','전문성'):null,
      ...p.competitors.map((c,i)=>row((i+1)+' · '+c.name,c.difference+'\n'+(c.x!=null&&c.y!=null?'X '+c.x+'    Y '+c.y+'  ':'')+(refs(c)||'근거 미확인 · 가설'))),
      card('포지셔닝 제안',t.positioning)
    ]);
    add('BRAND IDENTITY','브랜드 표현과 고객 여정',[
      t.message?para(t.message,'r-quote'):null,row('표현 원칙',b.voice),card('시각 언어 제안',t.visual),
      card('고객 여정 가설',t.journey),row('첫 접점',b.channel)
    ]);
    add('BRAND APPLICATIONS','로고와 브랜드 적용 제안',[
      card('로고 설계 원칙',t.logo),card('캐릭터 역할과 성격',t.character),card('매체별 적용 예시',t.applications)
    ]);
    add('STRATEGY','사업 전략과 검증 가설',[
      ...['strength','weakness','opportunity','threat'].map(k=>row(NT.STRATEGY[k],t[k])),
      card('상황별 대응 전략 · TOWS',t.tows),card('수익 구조 제안',t.business),card('검증할 실험',t.experiment),
      ...p.hypotheses.map((h,i)=>row('가정 '+(i+1),h))
    ]);
    add('BUSINESS MODEL','사업 구조와 주요 가정',[
      card('비즈니스 모델 캔버스',t.canvas),card('린 캔버스',t.lean)
    ]);
    add('NEXT STEPS','다음 실행과 남은 질문',[
      card('실행 계획',b.action),row('성공 기준',b.kpi),card('단계별 제안',t.roadmap),
      ...d.missing.map(k=>row(NT.FIELDS[k][0],NT.FIELDS[k][1])),
      !d.missing.length?para('기본 인터뷰를 마쳤습니다. 계획과 가정은 실험 결과에 맞춰 갱신하세요.','r-muted'):null
    ]);
    add('EVIDENCE REGISTER','인용 근거와 한계',[
      para('작성자가 직접 원문을 검토한 주장만 수록합니다. 문구의 일치는 주장의 정확성까지 보장하지 않습니다. 미채택 '+(p.evidence.length-d.approved.length)+'건은 작업 파일에서 확인할 수 있습니다.'),
      ...d.approved.map(e=>'<div class="r-box">'+tag('['+e.id+'] '+e.publisher+' · '+e.date)+sub(e.claim)+para('“'+e.quote+'”')+para(e.title,'r-muted')+'<a rel="noopener noreferrer" href="'+esc(e.url)+'">'+esc(e.url)+'</a></div>'),
      p.demo?para('가상 브랜드와 교육용 예시입니다. 모든 조사·수치·출처가 가상이며 실제 시장의 증거로 사용할 수 없습니다.','r-warn'):null,
      para('브랜드 정보는 작성자가 제공한 입력이며, 고객 유형·경쟁 평가·전략 제안은 검증할 가설입니다. 매출 추정에는 비용, 수익성 및 실제 전환율이 반영되지 않을 수 있습니다.','r-muted')
    ]);
    return chapters;
  }
  function render(container,s){
    const d=NT.derive(s),b=s.packet.brand;
    const stamp=esc(d.status+'   /   R'+s.revision+'   /   '+s.day);
    container.innerHTML='';
    function page(cover=false){
      const el=document.createElement('article');
      el.className='sheet'+(cover?' cover':'');
      el.innerHTML='<header><b>NAME TAG</b><span>'+stamp+'</span></header><div class="r-body"></div><footer><span>'+esc(b.name)+'</span><b></b></footer>';
      container.appendChild(el);return el.querySelector('.r-body');
    }
    let body=page(true);
    body.innerHTML='<div class="r-art" aria-hidden="true"><i></i><i></i><i></i></div><div class="r-kicker">BRAND STRATEGY  /  '+esc(d.status)+'</div><h1>'+esc(b.name)+'</h1><h2>브랜드 전략 보고서</h2>'+para((b.product||'브랜드 인터뷰 및 조사 기록').replace(/\s+/g,' ').slice(0,108)+(b.product.length>108?'…':''))+
      (s.packet.demo?'<div class="r-demo">교육용 예시 · 모든 수치와 자료는 가상입니다.</div>':'');
    if(b.name.length>20)body.querySelector('h1').style.fontSize=b.name.length>40?'32px':'44px';
    body.querySelector('h1').textContent=b.name.replace(/\s+/g,' ');
    const chapters=outline(s),slides=[];
    chapters.forEach(({label,title,blocks},i)=>{
      function begin(cont){
        const dest=page();
        dest.innerHTML='<div class="r-kicker">'+String(i+1).padStart(2,'0')+' &nbsp; / &nbsp; '+label+'</div><h2>'+esc(title)+(cont?' · 계속':'')+'</h2>';
        return dest;
      }
      body=begin(false);const parts=[];
      for(const html of blocks){
        const block=document.createElement('div');block.className='r-block';block.innerHTML=html;
        body.appendChild(block);
        if(body.scrollHeight>body.clientHeight+1&&body.children.length>3){body=begin(true);body.appendChild(block)}
        if(body.scrollHeight>body.clientHeight+1){
          block.classList.add('r-dense');
          if(body.scrollHeight>body.clientHeight+1)throw Error(title+'의 문장이 너무 깁니다. 줄바꿈을 줄이거나 항목을 나눠 주세요.');
        }
        if(!block.querySelector('.r-plot'))parts.push(block.innerText.replace(/\n+/g,' ').trim());
      }
      slides.push({title,parts});
    });
    const sheets=container.querySelectorAll('.sheet');
    sheets.forEach((el,i)=>{el.querySelector('footer b').textContent='NAME TAG     /     '+String(i+1).padStart(2,'0')+'    —    '+sheets.length});
    return slides;
  }
  root.Report={esc,won,render,outline};
})(globalThis);
