import { marketDraftCandidates } from "../utils/marketResearchState";
import { editableFields, replaceField } from "../utils/reportFields";
import { useMemo, useRef, useState } from "react";
import { generateFieldCandidate, searchQuickResearch, type QuickResearchSource } from "../api/client";
import type { ReportV2Workspace } from "../store/brandStore";
type Props = {
  state: ReportV2Workspace;
  pageIds: string[];
  disabled: boolean;
  onUpdate: (updater: (current: ReportV2Workspace) => ReportV2Workspace) => void;
  dependentIds: (id: string) => string[];
};
export function WorkspaceTools({ state, pageIds, disabled, onUpdate, dependentIds }: Props) {
  const [pageId, setPageId] = useState("");
  const [field, setField] = useState("");
  const [draft, setDraft] = useState("");
  const [candidate, setCandidate] = useState<{ value: string; revision: number; pageId: string; field: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [url, setUrl] = useState("");
  const [publisher, setPublisher] = useState("");
  const [excerpt, setExcerpt] = useState("");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<QuickResearchSource[]>([]);
  const [searched, setSearched] = useState(false);
  const [searchBusy, setSearchBusy] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [reviewed, setReviewed] = useState(false);
  const [selectedSource, setSelectedSource] = useState<QuickResearchSource | null>(null);
  const searchEpoch = useRef(0);
  function resetEvidence() {
    searchEpoch.current++;
    setUrl(""); setPublisher(""); setExcerpt(""); setSelectedSource(null); setReviewed(false);
    setQuery(""); setResults([]); setSearched(false); setSearchError(""); setSearchBusy(false);
  }
  async function discover() {
    if (disabled || searchBusy || query.trim().length < 3) return;
    const epoch = ++searchEpoch.current;
    setSearchBusy(true); setSearchError(""); setResults([]); setSearched(false);
    try { const sources = await searchQuickResearch(query); if (epoch === searchEpoch.current) { setResults(sources); setSearched(true); } }
    catch (e) { if (epoch === searchEpoch.current) setSearchError(String(e)); }
    finally { if (epoch === searchEpoch.current) setSearchBusy(false); }
  }
  function selectSource(source: QuickResearchSource) {
    setSelectedSource(source); setUrl(source.url); setPublisher(source.publisher);
    setExcerpt(""); setReviewed(false);
  }
  function clearReview() { setReviewed(false); }

  const page = state.pages[pageId];
  const fields = useMemo(() => editableFields(page?.data || {}), [page]);
  const selected = fields.find(item => JSON.stringify(item.path) === field);
  const current = selected?.value;
  const matchesField = (item: NonNullable<ReportV2Workspace["research"]>[number]) =>
    item.pageId === pageId && JSON.stringify(item.fieldPath ?? [item.field]) === field;
  const revision = state.revision ?? 0;
  const [editRevision, setEditRevision] = useState(-1);
  const valid = typeof current === "string" && draft.trim() && editRevision === revision && !disabled && !busy;
  function apply(value: string, source?: { url: string; publisher: string; excerpt: string }) {
    if (!selected || !valid || !value.trim()) return;
    const id = source ? "SRC-" + crypto.randomUUID() : "";
    onUpdate(previous => {
      if ((previous.revision ?? 0) !== revision || previous.pages[pageId] !== page) return previous;
      const pages = { ...previous.pages };
      const old = pages[pageId];
      pages[pageId] = { ...old, data: replaceField(old.data, selected.path, value), status: "to_validate",
        source_ids: [...(old.source_ids || []).filter(sourceId => !(previous.research || []).some(item => item.id === sourceId && matchesField(item))), ...(id ? [id] : [])] };
      for (const dep of dependentIds(pageId)) if (pages[dep]) pages[dep] = {
        ...pages[dep], status: "to_validate", validation_notes: [...(pages[dep].validation_notes || []), pageId + " 변경 후 재검토 필요"],
      };
      const research = (previous.research || []).map(item => matchesField(item) ? { ...item, approved: false } : item);
      return { ...previous, pages, research: source ? [...research, { id, ...source, claim: value, pageId, field: selected.label, fieldPath: selected.path, approved: true }] : research };
    });
    setCandidate(null); clearReview();
  }
  async function regenerate() {
    if (!valid || !selected) return;
    setBusy(true); setError(""); setCandidate(null);
    try {
      const { value } = await generateFieldCandidate(pageId, {
        brand_name: state.brand.brand_name, field: selected.label, current_value: String(current), draft,
      });
      if (typeof value !== "string" || !value.trim()) throw new Error("문자열 후보를 받지 못했습니다.");
      setCandidate({ value, revision, pageId, field });
    } catch (e) { setError(String(e)); } finally { setBusy(false); }
  }
  const style = "w-full rounded border p-2 text-sm text-stone-900";
  return <details className="rounded-xl border p-4 space-y-3">
    <summary className="font-bold">필드 편집 · 조사 근거 승인</summary>
    <p className="text-xs">문자열 필드만 지원합니다. AI는 선택한 필드의 원문과 수정안을 바탕으로 문장 후보 하나를 제안합니다. 후보를 선택하면 적용됩니다.</p>
    <select aria-label="편집 페이지" className={style} value={pageId} disabled={disabled || busy} onChange={e => { if (e.target.value === pageId) return; setPageId(e.target.value); setField(""); setDraft(""); setEditRevision(-1); setCandidate(null); resetEvidence(); }}>
      <option value="">페이지 선택</option>{pageIds.filter(id => state.pages[id]).map(id => <option key={id} value={id}>{id} {state.pages[id].title}</option>)}
    </select>
    <select aria-label="편집 필드" className={style} value={field} disabled={disabled || busy} onChange={e => { if (e.target.value === field) return; setField(e.target.value); setDraft(fields.find(item => JSON.stringify(item.path) === e.target.value)?.value ?? ""); setEditRevision(revision); setCandidate(null); resetEvidence(); }}>
      <option value="">필드 선택</option>{fields.map(item => <option key={JSON.stringify(item.path)} value={JSON.stringify(item.path)}>{item.label}</option>)}
    </select>
    {typeof current === "string" && <><p className="text-xs">현재 값: {current}</p>
      <textarea aria-label="수정할 값" className={style} value={draft} disabled={busy || disabled} onChange={e => { setDraft(e.target.value); setCandidate(null); clearReview(); }} />
      {editRevision !== revision && <button className="btn-secondary" onClick={() => {setDraft(current);setEditRevision(revision);setCandidate(null);clearReview();}}>최신 값 다시 불러오기</button>}
      <button className="btn-secondary mr-2" disabled={!valid} onClick={() => apply(draft)}>수정 적용</button>
      <button className="btn-secondary" disabled={!valid} onClick={() => void regenerate()}>AI 후보 생성</button>
      {candidate && candidate.revision === revision && candidate.pageId === pageId && candidate.field === field && <div className="space-y-2"><p>{candidate.value}</p><button className="btn-secondary" disabled={!valid} onClick={() => apply(candidate.value)}>후보 선택 적용</button><button className="btn-secondary" onClick={() => setCandidate(null)}>반려</button></div>}
      <h3 className="font-semibold">AI 시장조사 · 검수된 문장 후보</h3>
      <p className="text-xs">초록 기반 AI 검수 결과입니다. 원문을 직접 확인하기 전에는 승인되지 않습니다. 저장된 검수 결과는 독립 검증 증명이 아닙니다.</p>
      {selected && marketDraftCandidates(state,pageId,selected.label).map(item=><div key={item.id} className="rounded border p-2 space-y-1">
        <p>{item.claim}</p><blockquote className="text-xs">{item.excerpt}</blockquote>
        <a href={item.url} target="_blank" rel="noopener noreferrer">DOI 원문 확인</a>
        <button type="button" className="btn-secondary" disabled={disabled||busy||editRevision!==revision} onClick={()=>{setDraft(item.claim);setUrl(item.url);setPublisher(item.publisher);setExcerpt(item.excerpt);setSelectedSource(null);setCandidate(null);clearReview();}}>검토용 초안 불러오기</button>
      </div>)}
      <h3 className="font-semibold">Quick Research · 학술 자료 검색</h3>
      <p className="text-xs">검색 버튼을 누르면 입력한 검색어만 Crossref로 전송됩니다. 민감한 브랜드 정보는 검색어에 넣지 마세요. 검색 결과는 메타데이터이며 원문이나 주장에 대한 검증이 아닙니다.</p>
      <input aria-label="학술 자료 검색어" className={style} maxLength={300} value={query} disabled={searchBusy || disabled} onChange={e=>{setQuery(e.target.value);setResults([]);setSearched(false);setSearchError("");}} />
      <button type="button" className="btn-secondary" disabled={disabled || searchBusy || query.trim().length < 3} onClick={()=>void discover()}>{searchBusy ? "검색 중…" : "학술 자료 검색"}</button>
      {searchError && <p role="alert">{searchError}</p>}
      {searched && !results.length && <p role="status">검색 결과가 없습니다.</p>}
      {results.map(source=><div key={source.doi} className="rounded border p-2 space-y-1">
        <p>{source.title}</p><p className="text-xs">{source.publisher || "발행처 미확인"} · 메타데이터만 확인</p>
        <a href={source.url} target="_blank" rel="noopener noreferrer">DOI 원문 열기</a>
        <button type="button" className="btn-secondary ml-2" disabled={disabled || busy} onClick={()=>selectSource(source)}>근거 후보로 선택</button>
      </div>)}
      {selectedSource && <p className="text-xs">선택한 검색 자료: {selectedSource.title} · 원문 확인 필요</p>}
      <h3 className="font-semibold">사용자 제공 조사 자료 (외부 검증 전)</h3>
      <input aria-label="출처 URL" className={style} value={url} onChange={e=>{setUrl(e.target.value);setSelectedSource(null);clearReview();}} placeholder="https://..." />
      <input aria-label="발행처" className={style} value={publisher} onChange={e=>{setPublisher(e.target.value);clearReview();}} placeholder="발행처" />
      <textarea aria-label="근거 발췌" className={style} value={excerpt} onChange={e=>{setExcerpt(e.target.value);clearReview();}} placeholder="근거 발췌 또는 요약" />
      <label className="block text-xs"><input type="checkbox" checked={reviewed} disabled={!valid || !excerpt.trim()} onChange={e=>setReviewed(e.target.checked)} /> 원문을 직접 확인했고 발췌 내용이 현재 주장과 일치함을 확인했습니다.</label>
      <button className="btn-secondary" disabled={!valid || !reviewed || !/^https?:\/\/[^\s]+$/i.test(url) || !publisher.trim() || !excerpt.trim()} onClick={() => apply(draft, { url, publisher, excerpt })}>근거 연결 및 문장 승인</button>
    </>}
    {error && <p role="alert">{error}</p>}
    {(state.research || []).filter(x=>x.approved).map(x=><p key={x.id} className="text-xs">{x.id} · {x.pageId}/{x.field} · {x.publisher} · {x.claim}</p>)}
  </details>;
}
