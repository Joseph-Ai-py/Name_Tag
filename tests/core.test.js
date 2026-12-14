const test=require('node:test'), assert=require('node:assert/strict');
require('../web/core.js');require('../web/report.js');
const sample=require('../examples/dasidam.json'),student=require('../examples/student.json');
const work=()=>NT.fresh(sample),copy=()=>structuredClone(sample);
const flat=s=>JSON.stringify(Report.outline(s));
test('No duplicate questions for supplied fields',()=>{
  const d=NT.derive(NT.fresh(student));assert.deepEqual(d.missing,['price','resources','voice','action','kpi']);
  assert(!NT.prompt(NT.fresh(student)).includes('첫 판매'));
});
test('One code fence and UTF-8 BOM',()=>assert.equal(NT.read('\uFEFF\x60\x60\x60json\n'+JSON.stringify(sample)+'\n\x60\x60\x60').brand.name,'다시담'));
test('Bad document has a useful error and leaves original alone',()=>{
  const s=work(),prev=JSON.stringify(s);
  for(const bad of ['{','{"__proto__":{}}','[1]','.취소', 'X'.repeat(650001)])assert.throws(()=>NT.fresh(NT.read(bad)));
  const p=copy();p.evidence[1].id='E1';assert.throws(()=>NT.merge(s,p),/evidence\[1\]/);assert.equal(JSON.stringify(s),prev);
});
test('Broken references and invalid dates fail at intake',()=>{
  const p=copy();p.markets[0].sourceIds=['missing'];assert.throws(()=>NT.packet(p),/ID/);
  p.markets=[];p.evidence[0].date='2026-02-30';assert.throws(()=>NT.packet(p),/날짜/);
});
test('Wrong URLs are rejected',()=>{
  for(const u of ['javascript:bad','file:///local','http://127.0.0.1/a','https://user@test.org','https://chatgpt.com/share/x','https://gemini.google.com/share/x'])assert.throws(()=>NT.urlKey(u));
});
test('Distinct claims on one document share one source count',()=>{
  const p=copy();p.evidence[1].url=p.evidence[0].url+'?utm_campaign=x#z';
  const s=NT.fresh(p);assert.equal(NT.derive(s).unique,1);assert.equal(s.packet.evidence.length,2);
});
test('Merge remaps duplicate local IDs and preserves different claims',()=>{
  const p=copy();p.evidence[1].url='https://example.org/different';p.markets[0].customers=1500;
  const s=NT.merge(work(),p).state;
  assert.equal(s.packet.evidence.length,3);assert.equal(s.packet.markets[3].sourceIds[0],'E3');
  assert(!NT.derive(s).market.some(a=>a.segment==='TAM'));
  NT.choose(s,3);assert.equal(NT.derive(s).market[0].total,73500000);
});
test('Repeated imports are idempotent and unrelated brands cannot merge',()=>{
  const s=work();assert.deepEqual(NT.merge(s,copy()).state,s);
  assert.throws(()=>NT.merge(s,student),/브랜드명/);
});
test('Manual conflicts retain previous value unless selected',()=>{
  const p=copy();p.brand.price='한 번 구매';const m=NT.merge(work(),p);
  assert.equal(m.skipped[0].v,p.brand.price);assert.equal(m.state.packet.brand.price,sample.brand.price);
});
test('No unapproved external claim in report',()=>{
  const s=work();const e=s.packet.evidence[0];assert(!flat(s).includes(e.claim));
  NT.approve(s,e.id,true);assert(flat(s).includes(e.claim));
  NT.editEvidence(s,e.id,{quote:'수정된 발췌'});assert(!flat(s).includes(e.claim));
});
test('Without a date or quote an item cannot be accepted',()=>{
  const s=work();NT.editEvidence(s,'E1',{date:''});assert.throws(()=>NT.approve(s,'E1',true));
  NT.editEvidence(s,'E2',{quote:''});assert.throws(()=>NT.approve(s,'E2',true));
});
test('Same-topic disagreement cannot be double approved',()=>{
  const p=copy();p.evidence.forEach(e=>e.topic='모집단');const s=NT.fresh(p);
  assert(NT.derive(s).warnings.length);NT.approve(s,'E1',true);NT.approve(s,'E2',true);assert.deepEqual(s.reviews,['E2']);
});
test('A wrong total is recomputed without printing the wrong number',()=>{
  const p=copy();p.markets=[{...p.markets[0],customers:1000,annual:10000,amount:100000000}];
  const s=NT.fresh(p),d=NT.derive(s);
  assert.equal(d.market[0].total,10000000);assert.match(d.warnings[0],/오류/);
  assert(!flat(s).includes('100,000,000'));assert(flat(s).includes('10,000,000원'));
  s.packet.markets[0].annual=20000;assert.equal(NT.derive(s).market[0].total,20000000);
});
test('Evidence is separate from numerical confirmation; editing it clears both',()=>{
  const s=work();NT.approve(s,'E2',true);assert(!NT.derive(s).market[0].confirmed);
  NT.choose(s,0);s.checked.push(0);assert(NT.derive(s).market[0].confirmed);
  NT.editEvidence(s,'E2',{claim:'변경'});assert.deepEqual(s.checked,[]);
});
test('Import clears trust, local restore preserves decisions, ignores fake derived data',()=>{
  const s=work();NT.approve(s,'E2',true);NT.choose(s,0);s.checked.push(0);
  s.derived={market:[{total:1}]};assert.deepEqual(NT.restore(s).reviews,[]);
  assert.deepEqual(NT.restore(s,true).checked,[0]);assert.equal(NT.derive(NT.restore(s)).market[0].total,49000000);
});
test('Incomplete market quantities, fractions, negatives and oversized products fail',()=>{
  for(const n of [null,undefined,1.5,true,-3,'5',1e10]){
    const p=copy();p.markets[0].customers=n;p.markets[0].annual=1e10;assert.throws(()=>NT.packet(p));
  }
});
test('Inconsistent market ordering or base years suspends comparison',()=>{
  for(const patch of [{customers:2000},{year:2025}]){
    const p=copy();Object.assign(p.markets[1],patch);const d=NT.derive(NT.fresh(p));assert(d.inconsistent);assert.equal(d.market.length,0);
  }
});
test('Weighted fit retains zero and excludes missing data',()=>{
  const a=work().packet.personas[0];assert.deepEqual(NT.fit(a),{x:78.65,y:82.2});
  for(const k in a.scores)a.scores[k]=0;assert.deepEqual(NT.fit(a),{x:0,y:0});a.scores.C=null;assert.equal(NT.fit(a),null);
});
test('Literal text never becomes executable markup',()=>{
  const s=work();s.packet.brand.product='<script>alert(1)</script>';assert(!flat(s).includes('<script>'));assert(flat(s).includes('&lt;script&gt;'));
});
test('A report with no evidence is a draft; no unrequested research call',()=>{
  const s=NT.fresh({brand:{name:'테스트'},schema_version:'1.0'});
  assert.equal(NT.derive(s).status,'초안');assert.match(flat(s),/산출 보류/);
});
test('Conflicting external total cannot replace canonical amount in saved JSON',()=>{
  const p=copy();p.markets=[{...p.markets[0],customers:1000,annual:10000,amount:100000000}];
  for(const s of [NT.fresh(p),NT.restore(NT.fresh(p),true),NT.merge(NT.fresh(p),p).state]){
    const m=s.packet.markets[0],v=NT.derive(s).market[0];
    assert.equal(m.amount,10000000);assert.equal(m.reportedAmount,100000000);
    assert.equal(v.amount,v.total);assert.equal(s.packet.markets.length,1);
  }
});
test('One chosen side of a dispute is sufficient when all other checks are complete',()=>{
  const p=copy();p.demo=false;p.markets=[];
  p.evidence.forEach(e=>e.topic='학교 규모');
  const s=NT.fresh(p);NT.approve(s,'E1',true);
  assert.equal(NT.derive(s).status,'검토본');
  assert(!flat(s).includes(p.evidence[1].claim));NT.approve(s,'E1',false);
  assert.equal(NT.derive(s).status,'초안');
});
test('Optional brand, canvas and identity sections require content and add no interview questions',()=>{
  const s=NT.fresh(student),initial=NT.derive(s).missing;
  const titles=()=>Report.outline(s).map(a=>a.label);
  for(const k of ['BUSINESS MODEL','BRAND APPLICATIONS','BRAND FOUNDATION'])assert(!titles().includes(k));
  const keys=['foundation','identity','story','marketContext','tows','canvas','lean','logo','character','applications'];
  for(const k of keys)s.packet.strategy[k]='optional-'+k;
  s.packet=NT.packet(s.packet);
  for(const k of keys)assert(flat(s).includes('optional-'+k));
  assert.deepEqual(NT.derive(s).missing,initial);
});
