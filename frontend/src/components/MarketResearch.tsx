import { useState } from "react";
import { createMarketResearchPlan, collectMarketResearch } from "../api/client";
import { useBrandStore } from "../store/brandStore";
import { addResearchRun, finishResearchRun, MAX_RESEARCH_RUNS, type ResearchRun } from "../utils/marketResearchState";

export function MarketResearch({pageIds,disabled}:{pageIds:string[];disabled:boolean}) {
  const brand=useBrandStore(s=>s.reportV2.brand);
  const runs=useBrandStore(s=>s.reportV2.marketResearchRuns);
  const [selectedId,setSelectedId]=useState("");
  const run=runs?.find(r=>r.id===selectedId) ?? runs?.[runs.length-1];
  const [region,setRegion]=useState(run?.scope.region??"");
  const [context,setContext]=useState(run?.scope.public_context??"");
  const [consent,setConsent]=useState(false);
  const [searchConsent,setSearchConsent]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const {business_type:industry,target:audience}=brand;
  function clear(){setConsent(false);setSearchConsent(false);}
  async function prepare(){
    if(!consent||busy||disabled||(runs?.length??0)>=MAX_RESEARCH_RUNS)return;
    setBusy(true);setError("");setSearchConsent(false);setConsent(false);
    const scope={industry,audience,region,public_context:context,page_ids:pageIds};
    try{
      const plan=await createMarketResearchPlan(scope,true);
      const next:ResearchRun={id:crypto.randomUUID(),scope,plan,createdAt:new Date().toISOString()};
      let saved=false;
      useBrandStore.getState().updateReportV2(current=>{const updated=addResearchRun(current,brand,next);saved=updated!==current;return updated;});
      if(!saved)throw new Error("작업이 변경되었거나 응답 형식이 잘못되어 계획을 저장하지 못했습니다.");
      setSelectedId(next.id);
    }catch(e){setError(String(e));}finally{setBusy(false);}
  }
  async function collect(){
    if(!run||run.result||!searchConsent||busy||disabled)return;
    setBusy(true);setError("");setSearchConsent(false);
    try{
      const result=await collectMarketResearch(run.plan,true);
      let saved=false;
      useBrandStore.getState().updateReportV2(current=>{const updated=finishResearchRun(current,brand,run,result);saved=updated!==current;return updated;});
      if(!saved)throw new Error("작업 변경 또는 잘못된 응답으로 검색 결과를 저장하지 못했습니다.");
    }catch(e){setError(String(e));}finally{setBusy(false);}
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
    <button type="button" className="btn-primary" disabled={busy||disabled||!consent||industry.trim().length<2||(runs?.length??0)>=MAX_RESEARCH_RUNS} onClick={()=>void prepare()}>새 AI 조사 계획 생성</button>
    {(runs?.length??0)>=MAX_RESEARCH_RUNS&&<p role="status">조사 기록 10건 한도에 도달했습니다. 기존 기록을 자동 삭제하지 않습니다. 작업 JSON을 백업하세요.</p>}
    {run&&<div className="space-y-2">
      <label className="block text-sm">저장된 조사 기록
        <select className={style} value={run.id} disabled={busy||disabled} onChange={e=>{setSelectedId(e.target.value);setSearchConsent(false);}}>
          {runs?.map((r,i)=><option key={r.id} value={r.id}>{i+1}. {r.scope.region||"지역 미지정"} · {r.result?"검색 완료":"계획 저장"}</option>)}
        </select>
      </label>
      {run.plan.questions.map((q,i)=><div key={i} className="rounded border p-2"><p>{q.page_id} · {q.field}</p><p>{q.question}</p><p className="text-xs">검색어: {q.query}</p></div>)}
      {!run.result&&<><label className="block text-sm"><input type="checkbox" checked={searchConsent} disabled={busy||disabled} onChange={e=>setSearchConsent(e.target.checked)}/> 위 검색어를 확인했으며 Crossref 전송에 동의합니다.</label>
      <button type="button" className="btn-primary" disabled={busy||disabled||!searchConsent} onClick={()=>void collect()}>AI 계획으로 실제 자료 검색</button></>}
      {run.result&&<div className="space-y-2">
        <p role="status">메타데이터 {run.result.sources.length}건 · 근거 승인 전</p>
        {run.result.attempts.map((a,i)=><p key={i} className="text-xs">{a.query} · {a.status==="failed"?"검색 실패":a.status==="empty"?"결과 없음":a.source_ids.length+"건 검색"}</p>)}
        {run.result.sources.map(s=><div key={s.id} className="rounded border p-2"><p>{s.title}</p><p className="text-xs">{s.publisher} · 원문 미검증</p><a href={s.url} target="_blank" rel="noopener noreferrer">DOI 원문 열기</a></div>)}
      </div>}
    </div>}
    {busy&&<p role="status">조사 진행 중…</p>}
    {error&&<p role="alert">{error}</p>}
    <p className="text-xs">계획과 검색 기록은 브라우저 작업 저장본 및 작업 JSON에 보존합니다. 아직 원문 검증·보고서 자동 반영은 지원하지 않습니다.</p>
  </section>;
}
