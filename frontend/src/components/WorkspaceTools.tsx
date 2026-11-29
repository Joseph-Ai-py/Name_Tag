import { useState } from "react";
import { generateReportV2Page, type ReportV2Page } from "../api/client";
import type { ReportV2Workspace } from "../store/brandStore";
type Props = {
  state: ReportV2Workspace;
  pageIds: string[];
  disabled: boolean;
  context: unknown;
  onUpdate: (updater: (current: ReportV2Workspace) => ReportV2Workspace) => void;
  dependentIds: (id: string) => string[];
};
export function WorkspaceTools({ state, pageIds, disabled, context, onUpdate, dependentIds }: Props) {
  const [pageId, setPageId] = useState("");
  const [field, setField] = useState("");
  const [draft, setDraft] = useState("");
  const [candidate, setCandidate] = useState<{ value: string; revision: number; pageId: string; field: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [url, setUrl] = useState("");
  const [publisher, setPublisher] = useState("");
  const [excerpt, setExcerpt] = useState("");
  const page = state.pages[pageId];
  const current = page?.data[field];
  const revision = state.revision ?? 0;
  const [editRevision, setEditRevision] = useState(-1);
  const valid = typeof current === "string" && draft.trim() && editRevision === revision && !disabled && !busy;
  function apply(value: string, source?: { url: string; publisher: string; excerpt: string }) {
    if (!valid || !value.trim()) return;
    const id = source ? "SRC-" + crypto.randomUUID() : "";
    onUpdate(previous => {
      if ((previous.revision ?? 0) !== revision || previous.pages[pageId]?.data[field] !== current) return previous;
      const pages = { ...previous.pages };
      const old = pages[pageId];
      pages[pageId] = { ...old, data: { ...old.data, [field]: value }, status: "to_validate",
        source_ids: [...(old.source_ids || []).filter(sourceId => !(previous.research || []).some(item => item.id === sourceId && item.pageId === pageId && item.field === field)), ...(id ? [id] : [])] };
      for (const dep of dependentIds(pageId)) if (pages[dep]) pages[dep] = {
        ...pages[dep], status: "to_validate", validation_notes: [...(pages[dep].validation_notes || []), pageId + " 변경 후 재검토 필요"],
      };
      const research = (previous.research || []).map(item => item.pageId === pageId && item.field === field ? { ...item, approved: false } : item);
      return { ...previous, pages, research: source ? [...research, { id, ...source, claim: value, pageId, field, approved: true }] : research };
    });
    setCandidate(null);
  }
  async function regenerate() {
    if (!valid) return;
    setBusy(true); setError(""); setCandidate(null);
    try {
      const result = await generateReportV2Page(pageId, { context, regenerate: true, conditional_decisions: state.conditional }) as { page: ReportV2Page };
      const value = result.page?.data[field];
      if (typeof value !== "string" || !value.trim()) throw new Error("문자열 후보를 받지 못했습니다.");
      setCandidate({ value, revision, pageId, field });
    } catch (e) { setError(String(e)); } finally { setBusy(false); }
  }
  const style = "w-full rounded border p-2 text-sm text-stone-900";
  return <details className="rounded-xl border p-4 space-y-3">
    <summary className="font-bold">필드 편집 · 조사 근거 승인</summary>
    <p className="text-xs">문자열 필드만 지원합니다. 후보 생성은 기존 페이지 API를 사용하며 선택 전 원본을 변경하지 않습니다.</p>
    <select aria-label="편집 페이지" className={style} value={pageId} disabled={disabled || busy} onChange={e => { setPageId(e.target.value); setField(""); setDraft(""); setCandidate(null); }}>
      <option value="">페이지 선택</option>{pageIds.filter(id => state.pages[id]).map(id => <option key={id} value={id}>{id} {state.pages[id].title}</option>)}
    </select>
    <select aria-label="편집 필드" className={style} value={field} disabled={disabled || busy} onChange={e => { setField(e.target.value); setDraft(String(page?.data[e.target.value] ?? "")); setEditRevision(revision); setCandidate(null); }}>
      <option value="">필드 선택</option>{Object.entries(page?.data || {}).filter(([key,v]) => typeof v === "string" && !["brand_name","report_version","report_date"].includes(key)).map(([key]) => <option key={key}>{key}</option>)}
    </select>
    {typeof current === "string" && <><p className="text-xs">현재 값: {current}</p>
      <textarea aria-label="수정할 값" className={style} value={draft} onChange={e => setDraft(e.target.value)} />
      {editRevision !== revision && <button className="btn-secondary" onClick={() => {setDraft(current);setEditRevision(revision);setCandidate(null);}}>최신 값 다시 불러오기</button>}
      <button className="btn-secondary mr-2" disabled={!valid} onClick={() => apply(draft)}>수정 적용</button>
      <button className="btn-secondary" disabled={!valid} onClick={() => void regenerate()}>AI 후보 생성</button>
      {candidate && candidate.revision === revision && candidate.pageId === pageId && candidate.field === field && <div className="space-y-2"><p>{candidate.value}</p><button className="btn-secondary" disabled={!valid} onClick={() => apply(candidate.value)}>후보 선택 적용</button><button className="btn-secondary" onClick={() => setCandidate(null)}>반려</button></div>}
      <h3 className="font-semibold">사용자 제공 조사 자료 (외부 검증 전)</h3>
      <input aria-label="출처 URL" className={style} value={url} onChange={e=>setUrl(e.target.value)} placeholder="https://..." />
      <input aria-label="발행처" className={style} value={publisher} onChange={e=>setPublisher(e.target.value)} placeholder="발행처" />
      <textarea aria-label="근거 발췌" className={style} value={excerpt} onChange={e=>setExcerpt(e.target.value)} placeholder="근거 발췌 또는 요약" />
      <button className="btn-secondary" disabled={!valid || !/^https?:\/\/[^\s]+$/i.test(url) || !publisher.trim() || !excerpt.trim()} onClick={() => apply(draft, { url, publisher, excerpt })}>근거 연결 및 문장 승인</button>
    </>}
    {error && <p role="alert">{error}</p>}
    {(state.research || []).filter(x=>x.approved).map(x=><p key={x.id} className="text-xs">{x.id} · {x.pageId}/{x.field} · {x.publisher} · {x.claim}</p>)}
  </details>;
}
