import { useState } from "react";
import { createMarketResearchPlan, collectMarketResearch, type MarketPlan, type MarketDiscovery } from "../api/client";

export function MarketResearch({industry,audience,pageIds,disabled}:{industry:string;audience:string;pageIds:string[];disabled:boolean}) {
  const [region,setRegion]=useState("");
  const [context,setContext]=useState("");
  const [consent,setConsent]=useState(false);
  const [searchConsent,setSearchConsent]=useState(false);
  const [plan,setPlan]=useState<MarketPlan|null>(null);
  const [result,setResult]=useState<MarketDiscovery|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  function clear(){setPlan(null);setResult(null);setConsent(false);setSearchConsent(false);}
  async function prepare(){
    if(!consent||busy||disabled)return;
    setBusy(true);setError("");setPlan(null);setResult(null);setSearchConsent(false);
    try{setPlan(await createMarketResearchPlan({industry,audience,region,public_context:context,page_ids:pageIds},consent));}
    catch(e){setError(String(e));}finally{setBusy(false);}
  }
  async function collect(){
    if(!plan||!searchConsent||busy||disabled)return;
    setBusy(true);setError("");setResult(null);
    try{setResult(await collectMarketResearch(plan,searchConsent));}
    catch(e){setError(String(e));}finally{setBusy(false);setSearchConsent(false);}
  }
  const style="w-full rounded border p-2 text-sm text-stone-900";
  return <section className="floating-card space-y-3 p-5">
    <h2 className="text-xl font-bold">AI 시장조사 · 출처 탐색</h2>
    <p className="text-sm">AI가 업종과 고객, 보고서 페이지에 맞춰 조사 질문과 검색어를 생성합니다. 현재는 학술 메타데이터 탐색 단계입니다.</p>
    <p className="text-xs">Gemini에는 업종·고객·지역·공개 조사 조건·페이지 명세, Crossref에는 확인한 검색어만 전송합니다. 개인·기밀정보는 입력하지 마세요.</p>
    <p>업종: {industry || "미입력"} · 고객: {audience || "미입력"}</p>
    <input aria-label="조사 지역" placeholder="예: 대한민국" className={style} maxLength={100} value={region} disabled={busy||disabled} onChange={e=>{setRegion(e.target.value);clear();}}/>
    <textarea aria-label="공개 조사 조건" className={style} maxLength={2000} value={context} disabled={busy||disabled} onChange={e=>{setContext(e.target.value);clear();}}/>
    <label className="block text-sm"><input type="checkbox" checked={consent} disabled={busy||disabled} onChange={e=>setConsent(e.target.checked)}/> AI 조사 계획 생성용 정보 전송에 동의합니다.</label>
    <button type="button" className="btn-primary" disabled={busy||disabled||!consent||industry.trim().length<2} onClick={()=>void prepare()}>AI 조사 계획 생성</button>
    {plan&&<div className="space-y-2">
      {plan.questions.map((q,i)=><div key={i} className="rounded border p-2"><p>{q.page_id} · {q.field}</p><p>{q.question}</p><p className="text-xs">검색어: {q.query}</p></div>)}
      <label className="block text-sm"><input type="checkbox" checked={searchConsent} disabled={busy||disabled} onChange={e=>setSearchConsent(e.target.checked)}/> 위 검색어를 확인했으며 Crossref 전송에 동의합니다.</label>
      <button type="button" className="btn-primary" disabled={busy||disabled||!searchConsent} onClick={()=>void collect()}>AI 계획으로 실제 자료 검색</button>
    </div>}
    {busy&&<p role="status">조사 진행 중…</p>}
    {error&&<p role="alert">{error}</p>}
    {result&&<div className="space-y-2">
      <p role="status">메타데이터 {result.sources.length}건 · 근거 승인 전</p>
      {result.attempts.map((a,i)=><p key={i} className="text-xs">{a.query} · {a.status==="failed"?"검색 실패":a.status==="empty"?"결과 없음":a.source_ids.length+"건 검색"}</p>)}
      {result.sources.map(s=><div key={s.id} className="rounded border p-2"><p>{s.title}</p><p className="text-xs">{s.publisher} · 원문 미검증</p>{s.url.startsWith("https://doi.org/")&&<a href={s.url} target="_blank" rel="noopener noreferrer">DOI 원문 열기</a>}</div>)}
      <p className="text-xs">검색 결과는 현재 화면에만 표시됩니다. 출처 저장·원문 검증·보고서 자동 반영은 후속 개발 대상입니다.</p>
    </div>}
  </section>;
}
