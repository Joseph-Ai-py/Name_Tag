/* Canonical import, merge, review and publication rules. Shared by the UI and the print worker. */
(function (root) {
  'use strict';
  const FIELDS = {
    name:['브랜드명','브랜드명이나 가칭을 정해 주세요.'],
    product:['제품·서비스','무엇을 제공하나요?'],
    target:['핵심 고객','누가 가장 먼저 쓸까요?'],
    problem:['고객의 문제','그 사람이 지금 불편을 겪는 순간은 언제인가요?'],
    value:['선택할 이유','기존 대안보다 나은 한 가지는 무엇인가요?'],
    price:['가격 정책','무료, 일회 결제, 구독 중 어떤 방식인가요? 금액도 적어 주세요.'],
    channel:['첫 판매·홍보 채널','첫 고객을 어디에서 만날 계획인가요?'],
    resources:['예산·인력','지금 사용할 수 있는 예산과 인력은 어느 정도인가요?'],
    voice:['표현 원칙','고객에게 어떤 말투로 다가갈까요?'],
    action:['첫 실행','이번 주에 할 수 있는 가장 작은 실험은 무엇인가요?'],
    kpi:['성공 기준','어떤 결과가 나와야 계속할까요?']
  };
  const STRATEGY={positioning:'포지셔닝',message:'핵심 메시지',visual:'시각 원칙',journey:'고객 여정',
    strength:'강점',weakness:'약점',opportunity:'기회',threat:'위협',business:'수익 구조',
    experiment:'실험 설계',roadmap:'30·60·90일 계획',
    foundation:'존재 이유와 약속',identity:'브랜드 성격과 행동 원칙',story:'이름과 시작 이야기',
    marketContext:'시장 해석과 적용 범위',tows:'강점·약점별 대응 전략 (TOWS)',
    canvas:'비즈니스 모델 캔버스',lean:'린 캔버스',logo:'로고 설계 원칙',character:'캐릭터 역할과 성격',applications:'매체별 적용 예시'};
  const SEGMENTS=['TAM','SAM','SOM'];
  const MAX=650000, clone=o=>JSON.parse(JSON.stringify(o));
  const req=(ok,msg)=>{if(!ok) throw Error(msg)};
  const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
  const obj=(v,label)=>{req(plain(v),label+' 항목은 객체여야 합니다.');return v};
  function str(v,label,max=500,required=false){
    if(v===undefined||v===null)v='';
    req(typeof v==='string'&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\u202a-\u202e\u2066-\u2069]/.test(v),label+'에 올바른 텍스트를 입력하세요.');
    const s=v.trim().normalize('NFC');
    req(!required||s.length>0,label+' 값이 필요합니다.');
    req(s.length<=max,label+'은 '+max+'자 이내로 줄여 주세요.');
    return s;
  }
  const records=(v,n,max,fn)=>{
    if(v===undefined)return [];
    req(Array.isArray(v)&&v.length<=max,n+' 목록은 최대 '+max+'개까지 가능합니다.');
    return v.map((x,i)=>fn(x,n+'['+i+']'));
  };
  function num(v,label,max,optional=false){
    if(optional&&(v===undefined||v===null))return null;
    req(Number.isSafeInteger(v)&&v>=0&&v<=max,label+'에 0~'+max+' 범위의 정수를 입력하세요.');
    return v;
  }
  const day=()=>new Date(Date.now()+32400000).toISOString().slice(0,10);
  function date(v,label){
    const s=str(v,label,10);
    req(!s||(/^\d{4}-\d{2}-\d{2}$/.test(s)&&!isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s&&s<=day()),label+'은 오늘까지의 YYYY-MM-DD 날짜여야 합니다.');
    return s;
  }
  function urlKey(raw){
    let u;
    try{u=new URL(raw)}catch{throw Error('올바른 공개 원문 URL이 필요합니다.')}
    req(['http:','https:'].includes(u.protocol)&&!u.username&&!u.password&&!u.port&&
      !/[\s\\]/.test(raw)&&!/(^|\.)(localhost|local|internal|chatgpt\.com|claude\.ai|gemini\.google\.com)\.?$/i.test(u.hostname)
      &&u.hostname.includes('.')&&!/^(?:0\.|10\.|127\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(u.hostname),
      '공개 원문 링크를 사용하세요. AI 대화 주소와 내부 주소는 사용할 수 없습니다.');
    u.hash='';
    for(const k of [...u.searchParams.keys()])if(/^(utm_|fbclid$|gclid$)/i.test(k))u.searchParams.delete(k);
    u.searchParams.sort();return u.href;
  }
  const norm=v=>v.normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
  const equal=(a,b)=>norm(a)===norm(b);
  function read(raw){
    req(typeof raw==='string'&&raw.length<=MAX,'파일이 너무 큽니다. 650,000자 이내로 나눠 주세요.');
    let s=raw.trim();
    const block=s.match(/^\x60{3}(?:json)?\s*([\s\S]*?)\s*\x60{3}$/i);
    if(block)s=block[1];
    try{return JSON.parse(s,(k,v)=>{
      req(!['__proto__','constructor','prototype'].includes(k),'허용되지 않는 키가 있습니다.');
      return v;
    })}catch(e){throw Error('JSON 형식을 확인하세요. '+e.message.slice(0,130))}
  }
  function packet(input){
    const p=obj(input,'조사 자료');
    req(p.schema_version==='1.0','schema_version "1.0" 규격을 사용하세요. 이전 작업본은 원본 프로그램에서 열어 주세요.');
    const brand={},strategy={},ids=new Set();
    obj(p.brand,'brand');obj(p.strategy===undefined?{}:p.strategy,'strategy');
    for(const k in FIELDS)brand[k]=str(p.brand[k],'brand.'+k,k==='name'?64:400,k==='name');
    for(const k in STRATEGY)strategy[k]=str(p.strategy?.[k],'strategy.'+k,650);
    const evidence=records(p.evidence,'evidence',48,(e,l)=>{
      obj(e,l);
      const id=str(e.id,l+'.id',36,true);
      req(/^[\w-]+$/.test(id)&&!ids.has(id),l+'의 ID가 중복되거나 잘못되었습니다.');ids.add(id);
      const url=str(e.url,l+'.url',1000,true);
      try{urlKey(url)}catch(err){throw Error(l+' · '+err.message)}
      return {id,url,title:str(e.title,l+'.title',160,true),publisher:str(e.publisher,l+'.publisher',80,true),
        date:date(e.date,l+'.date'),quote:str(e.quote,l+'.quote',480),claim:str(e.claim,l+'.claim',360,true),topic:str(e.topic,l+'.topic',80)};
    });
    function refs(v,l){
      return [...new Set(records(v,l+'.sourceIds',12,id=>{
        req(typeof id==='string'&&ids.has(id),l+'에서 연결한 근거 ID를 찾을 수 없습니다.');return id;
      }))];
    }
    const markets=records(p.markets,'markets',18,(m,l)=>{
      obj(m,l);req(SEGMENTS.includes(m.segment),l+' 구간은 TAM, SAM, SOM 중 하나입니다.');
      const customers=num(m.customers,l+'.customers',1e10),annual=num(m.annual,l+'.annual',1e12);
      req(Number.isSafeInteger(customers*annual),l+' 합계가 안전한 계산 범위를 초과합니다.');
      const year=num(m.year,l+'.year',2200);req(year>=1900,l+' 연도를 확인하세요.');
      const amount=customers*annual,raw=num(m.amount,l+'.amount',Number.MAX_SAFE_INTEGER,true);
      const reported=num(m.reportedAmount,l+'.reportedAmount',Number.MAX_SAFE_INTEGER,true);
      const reportedAmount=raw!==null&&raw!==amount?raw:(reported===amount?null:reported);
      return {segment:m.segment,scope:str(m.scope,l+'.scope',110,true),year,customers,annual,
        amount,reportedAmount,sourceIds:refs(m.sourceIds,l)};
    });
    const personas=records(p.personas,'personas',12,(v,l)=>{
      obj(v,l);const a={name:str(v.name,l+'.name',70,true),scores:{}};
      for(const k of ['job','pain','gain','solution','rationale'])a[k]=str(v[k],l+'.'+k,240);
      if(v.scores!=null)obj(v.scores,l+'.scores');
      for(const f of 'SFIAPGDC')a.scores[f]=num(v.scores?.[f],l+'.'+f,100,true);
      return a;
    });
    const competitors=records(p.competitors,'competitors',15,(c,l)=>{
      obj(c,l);return {name:str(c.name,l+'.name',70,true),difference:str(c.difference,l+'.difference',300,true),
        sourceIds:refs(c.sourceIds,l),x:num(c.x,l+'.x',100,true),y:num(c.y,l+'.y',100,true)};
    });
    return {schema_version:'1.0',demo:p.demo===true,brand,evidence,markets,personas,competitors,strategy,
      hypotheses:records(p.hypotheses,'hypotheses',32,(h,l)=>str(h,l,360,true))};
  }
  function fresh(p){
    return {format:'nametag-project/1',revision:1,day:day(),packet:packet(p),reviews:[],selected:[],checked:[]};
  }
  function restore(v,local=false){
    if(v?.format!=='nametag-project/1')return fresh(v);
    const s=fresh(v.packet);
    s.revision=num(v.revision,'버전',1e9);s.day=date(v.day,'작성일')||day();
    const rows=s.packet.markets;
    if(!local)return s;
    const byId=new Map(s.packet.evidence.map(e=>[e.id,e]));
    req(Array.isArray(v.reviews)&&Array.isArray(v.selected)&&Array.isArray(v.checked),'저장된 검토 정보가 손상되었습니다.');
    for(const id of v.reviews){
      const e=byId.get(id);req(e?.quote&&e?.date,'검토한 근거 내용을 찾을 수 없습니다.');
      approve(s,id,true);
    }
    for(const i of v.selected){
      req(Number.isInteger(i)&&rows[i],'선택한 시장 항목이 없습니다.');choose(s,i);
    }
    for(const i of v.checked){
      req(Number.isInteger(i)&&s.selected.includes(i)&&linked(s,rows[i]),'수치 근거를 다시 확인하세요.');s.checked.push(i);
    }
    return s;
  }
  const sameEvidence=(a,b)=>urlKey(a.url)===urlKey(b.url)&&equal(a.claim,b.claim)&&equal(a.quote,b.quote)&&a.date===b.date&&equal(a.topic,b.topic);
  function merge(state,addition){
    const s=clone(state),p=s.packet,q=packet(addition),mapping=new Map(),skipped=[];
    req(equal(p.brand.name,q.brand.name),'브랜드명이 다릅니다. 별도 작업으로 열어 주세요.');
    req(p.demo===q.demo,'예시와 실제 작업은 합칠 수 없습니다.');
    for(const group of ['brand','strategy'])for(const [k,v] of Object.entries(q[group])){
      if(!p[group][k])p[group][k]=v;
      else if(v&&!equal(p[group][k],v))skipped.push({group,k,v});
    }
    for(const e of q.evidence){
      const found=p.evidence.find(a=>sameEvidence(a,e));
      if(found){mapping.set(e.id,found.id);continue}
      let n=p.evidence.length+1;while(p.evidence.some(a=>a.id==='E'+n))n++;
      mapping.set(e.id,'E'+n);p.evidence.push({...e,id:'E'+n});
    }
    for(const field of ['markets','competitors','personas','hypotheses'])for(const item of q[field]){
      const a=item.sourceIds?{...item,sourceIds:item.sourceIds.map(i=>mapping.get(i))}:item;
      if(p[field].some(b=>JSON.stringify(b)===JSON.stringify(a)))continue;
      if(field==='markets'){
        const keep=i=>p.markets[i].segment!==a.segment;
        s.selected=s.selected.filter(keep);s.checked=s.checked.filter(keep);
      }
      p[field].push(a);
    }
    s.packet=packet(p);return {state:s,skipped};
  }
  function approve(s,id,yes){
    const e=s.packet.evidence.find(r=>r.id===id);
    req(e&&(!yes||(e.quote.trim()&&e.date)),'발행일과 원문 발췌를 먼저 채워 주세요.');
    const topic=norm(e.topic);
    s.reviews=s.reviews.filter(other=>other!==id&&!(yes&&topic&&s.packet.evidence.some(r=>r.id===other&&norm(r.topic)===topic&&!equal(r.claim,e.claim))));
    if(yes)s.reviews.push(id);
    s.checked=s.checked.filter(i=>linked(s,s.packet.markets[i]));
  }
  function editEvidence(s,id,patch){
    const list=s.packet.evidence,i=list.findIndex(e=>e.id===id);
    req(i>=0,'근거를 찾을 수 없습니다.');
    const cur=list[i],updated=packet({...s.packet,evidence:list.map((e,j)=>j===i?{...cur,...patch,id}:e)}).evidence[i];
    if(JSON.stringify(cur)!==JSON.stringify(updated)){
      approve(s,id,false);list[i]=updated;
    }
  }
  function choose(s,i){
    const rows=s.packet.markets,r=rows[i];req(r,'시장 항목을 찾을 수 없습니다.');
    const other=j=>rows[j].segment!==r.segment;
    s.selected=s.selected.filter(other).concat(i);s.checked=s.checked.filter(other);
  }
  const linked=(s,r)=>r.sourceIds.length>0&&r.sourceIds.every(k=>s.reviews.includes(k));
  function fit(a){
    const f=a.scores;
    if(!a.rationale||[...'SFIAPGDC'].some(k=>f[k]==null))return null;
    return {x:(35*f.S+25*f.F+25*f.I+15*f.A)/100,y:(35*f.P+30*f.G+20*f.D+15*f.C)/100};
  }
  function derive(s){
    const p=s.packet,missing=Object.keys(FIELDS).filter(k=>!p.brand[k].trim());
    const approved=p.evidence.filter(e=>s.reviews.includes(e.id)&&e.quote&&e.date);
    const unique=new Set(p.evidence.map(e=>urlKey(e.url))).size;
    const warnings=[],groups={};
    for(const seg of SEGMENTS){
      const options=p.markets.flatMap((r,i)=>r.segment===seg?[i]:[]);
      const i=options.find(n=>s.selected.includes(n))??(options.length===1?options[0]:undefined);
      if(i===undefined){if(options.length>1)warnings.push(seg+'의 기준이 여러 개입니다. 하나를 선택하기 전까지 합계를 보류합니다.');continue}
      const m=p.markets[i],total=m.customers*m.annual;
      if(m.reportedAmount!=null&&m.reportedAmount!==total)warnings.push(seg+' 외부 합계 오류 · 고객 수와 연 매출로 다시 계산했습니다.');
      groups[seg]={...m,i,amount:total,total,confirmed:linked(s,m)&&s.checked.includes(i)};
    }
    const selected=Object.values(groups);
    const inconsistent=selected.some((m,i)=>i&&(m.total>selected[i-1].total||m.customers>selected[i-1].customers||m.year!==selected[i-1].year));
    if(inconsistent){warnings.push('시장 범위, 기준 연도 또는 규모 순서를 확인하세요. 합계 비교를 보류합니다.');for(const k of SEGMENTS)delete groups[k]}
    const market=Object.values(groups);
    const topics=new Map();
    for(const a of p.evidence)if(a.topic){
      const k=norm(a.topic);if(!topics.has(k))topics.set(k,[]);topics.get(k).push(a);
    }
    for(const [t,items] of topics)if(new Set(items.map(e=>norm(e.claim))).size>1&&!items.some(e=>s.reviews.includes(e.id)))warnings.push(t+' 관련 주장이 다릅니다. 채택 전에는 인용하지 않습니다.');
    const settled=p.evidence.every(e=>s.reviews.includes(e.id)||(e.topic&&approved.some(a=>equal(a.topic,e.topic)&&!equal(a.claim,e.claim))));
    const ready=!p.demo&&!missing.length&&approved.length>0&&!warnings.length&&market.every(m=>m.confirmed)&&settled;
    const status=p.demo?'가상 실습':ready?'검토본':'초안';
    return {approved,unique,missing,warnings,market,status,inconsistent};
  }
  function prompt(s){
    const d=derive(s),p=s.packet;
    return [p.brand.name+'의 후속 자료만 같은 NAME TAG 1.0 JSON으로 작성하세요. brand.name은 그대로 유지하세요.',
      d.approved.length?'':'원문을 읽고 발행일·링크·짧은 발췌와 주장을 제공하세요.',
      !d.market.length||d.market.some(m=>!m.confirmed)?'고객 수와 연간 1인당 매출의 지역·기준 연도·근거를 찾아 주세요. 모르면 합계를 만들지 마세요.':'',
      ...d.warnings,d.missing.length?'사용자에게 확인할 항목은 '+d.missing.map(k=>FIELDS[k][0]).join(', ')+'입니다. 추측하지 마세요.':'',
      '미확인 항목은 hypotheses에 적으세요. 다른 사업 정보는 요청하지 마세요.'].filter(Boolean).join('\n');
  }
  root.NT={FIELDS,STRATEGY,SEGMENTS,MAX,clone,day,str,norm,read,packet,fresh,restore,merge,approve,editEvidence,choose,linked,fit,derive,urlKey,prompt};
})(globalThis);
