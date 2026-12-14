import { useState } from "react";
import { createMarketResearchPlan, collectMarketResearch, extractMarketEvidence, reviewMarketEvidence, type MarketEvidence, type MarketQuestion } from "../api/client";
import { useBrandStore } from "../store/brandStore";
import { addResearchRun, finishResearchRun, addMarketEvidence, saveMarketReview, MAX_RESEARCH_RUNS, type ResearchRun } from "../utils/marketResearchState";

export function MarketResearch({pageIds,disabled}:{pageIds:string[];disabled:boolean}) {
  const brand=useBrandStore(s=>s.reportV2.brand);
  const runs=useBrandStore(s=>s.reportV2.marketResearchRuns);
  const [selectedId,setSelectedId]=useState("");
  const run=runs?.find(r=>r.id===selectedId) ?? runs?.[runs.length-1];
  const [region,setRegion]=useState(run?.scope.region??"");
  const [context,setContext]=useState(run?.scope.public_context??"");
  const [consent,setConsent]=useState(false);
  const [searchConsent,setSearchConsent]=useState(false);
  const [evidenceConsent,setEvidenceConsent]=useState(false);
  const [reviewConsent,setReviewConsent]=useState(false);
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
  async function analyze(doi:string,question:MarketQuestion){
    if(!run||!evidenceConsent||busy||disabled)return;
    setBusy(true);setError("");setEvidenceConsent(false);
    try{
      const evidence=await extractMarketEvidence(doi,{page_id:question.page_id,field:question.field,question:question.question,query:question.query},true);
      let saved=false;
      useBrandStore.getState().updateReportV2(current=>{const next=addMarketEvidence(current,brand,run,evidence);saved=next!==current;return next;});
      if(!saved)throw new Error("작업 변경 또는 근거 검증 실패로 저장하지 못했습니다.");
    }catch(e){setError(String(e));}finally{setBusy(false);}
  }
  async function review(e:MarketEvidence){
    if(!run||!reviewConsent||busy||disabled||e.review||!e.findings.length)return;
    setBusy(true);setError("");setReviewConsent(false);
    try{
      const result=await reviewMarketEvidence(e,true);
      let saved=false;
      useBrandStore.getState().updateReportV2(current=>{const next=saveMarketReview(current,brand,run,e,result);saved=next!==current;return next;});
      if(!saved)throw new Error("작업 변경 또는 검수 결과 불일치로 저장하지 못했습니다.");
    }catch(error){setError(String(error));}finally{setBusy(false);}
  }
  const verdictLabel=(v:string)=>v==="supported"?"일치":v==="contradicted"?"불일치":"근거 부족";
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
        <select className={style} value={run.id} disabled={busy||disabled} onChange={e=>{setSelectedId(e.target.value);setSearchConsent(false);setEvidenceConsent(false);setReviewConsent(false);}}>
          {runs?.map((r,i)=><option key={r.id} value={r.id}>{i+1}. {r.scope.region||"지역 미지정"} · {r.result?"검색 완료":"계획 저장"}</option>)}
        </select>
      </label>
      {run.plan.questions.map((q,i)=><div key={i} className="rounded border p-2"><p>{q.page_id} · {q.field}</p><p>{q.question}</p><p className="text-xs">검색어: {q.query}</p></div>)}
      {!run.result&&<><label className="block text-sm"><input type="checkbox" checked={searchConsent} disabled={busy||disabled} onChange={e=>setSearchConsent(e.target.checked)}/> 위 검색어를 확인했으며 Crossref 전송에 동의합니다.</label>
      <button type="button" className="btn-primary" disabled={busy||disabled||!searchConsent} onClick={()=>void collect()}>AI 계획으로 실제 자료 검색</button></>}
      {run.result&&<div className="space-y-2">
        <p role="status">메타데이터 {run.result.sources.length}건 · 근거 승인 전</p>
        {run.result.attempts.map((a,i)=><p key={i} className="text-xs">{a.query} · {a.status==="failed"?"검색 실패":a.status==="empty"?"결과 없음":a.source_ids.length+"건 검색"}</p>)}
        <label className="block text-sm"><input type="checkbox" checked={evidenceConsent} disabled={busy||disabled} onChange={e=>setEvidenceConsent(e.target.checked)}/> 선택한 DOI를 Crossref에 조회하고 초록과 조사 질문을 Gemini에 보내는 데 동의합니다.</label>
        {run.result.sources.map(s=><div key={s.id} className="rounded border p-2 space-y-2"><p>{s.title}</p><p className="text-xs">{s.publisher} · 전문 미검증</p><a href={s.url} target="_blank" rel="noopener noreferrer">DOI 원문 열기</a>
          {run.result!.attempts.filter(a=>a.source_ids.includes(s.id)).map(a=><div key={a.query}>
            <button type="button" className="btn-secondary" disabled={busy||disabled||!evidenceConsent||(run.evidence?.length??0)>=4||run.evidence?.some(e=>e.source_id===s.id&&e.question.query===a.query)} onClick={()=>void analyze(s.doi,a)}>초록 분석 · {a.page_id} {a.field}</button>
          </div>)}
        </div>)}
        {(run.evidence||[]).some(e=>e.findings.length&&!e.review)&&<label className="block text-sm"><input type="checkbox" checked={reviewConsent} disabled={busy||disabled} onChange={e=>setReviewConsent(e.target.checked)}/> DOI 재조회 및 초록·근거 후보·조사 질문을 Gemini 검수에 사용하는 데 동의합니다.</label>}
        {(run.evidence||[]).map(e=><div key={e.source_id+e.question.query} className="rounded border p-3 space-y-2">
          <p className="font-semibold">{e.question.page_id} · {e.question.field}</p>
          <p className="text-xs">{e.status==="abstract_unavailable"?"공개 초록 없음":e.status==="no_relevant_finding"?"관련 근거 없음":"AI 근거 후보 · 사용자 검토 필요"} · {e.doi}</p>
          {e.truncated&&<p className="text-xs">초록 일부만 분석했습니다.</p>}
          {e.findings.map((c,i)=><div key={i}><p>{c.finding}</p><blockquote className="text-xs border-l-2 pl-2">{c.excerpt}</blockquote><p className="text-xs">한계: {c.limitation}</p></div>)}
          {!!e.findings.length&&!e.review&&<button type="button" className="btn-secondary" disabled={busy||disabled||!reviewConsent} onClick={()=>void review(e)}>AI 근거 의미 검수</button>}
          {e.review&&<div className="space-y-2"><p className="font-semibold">AI 검수 결과 · 사용자 승인 전</p>{e.review.reviews.map(r=><div key={r.index} className="rounded border p-2 text-sm"><p>근거 {r.index+1}: {r.status==="review_supported"?"AI 검수상 일치":r.status==="contradicted"?"불일치":"근거 부족"}</p><p>의미 {verdictLabel(r.meaning)} · 단위 {verdictLabel(r.units)} · 표본 {verdictLabel(r.population)} · 지역 {verdictLabel(r.geography)} · 기간 {verdictLabel(r.period)} · 관련성 {verdictLabel(r.relevance)}</p><p>{r.reason}</p></div>)}</div>}
          {e.abstract&&<details><summary>수집된 초록 확인</summary><p className="text-xs whitespace-pre-wrap">{e.abstract}</p></details>}
        </div>)}
        {(run.evidence?.length??0)>=4&&<p className="text-xs">이번 조사 기록의 초록 분석 4건 한도에 도달했습니다.</p>}
      </div>}
    </div>}
    {busy&&<p role="status">조사 진행 중…</p>}
    {error&&<p role="alert">{error}</p>}
    <p className="text-xs">계획과 검색 기록은 브라우저 작업 저장본 및 작업 JSON에 보존합니다. 초록 인용문 검사와 별도 AI 의미 검수를 지원합니다. 전문 검토·독립 출처 교차 검증·보고서 자동 반영은 아직 지원하지 않습니다.</p>
  </section>;
}
