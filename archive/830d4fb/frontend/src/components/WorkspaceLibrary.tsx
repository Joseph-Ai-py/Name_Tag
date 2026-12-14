import { useState } from "react";
import { useBrandStore } from "../store/brandStore";
import { ACTIVE_KEY, activeSnapshot, archive, listArchives, parseSnapshot, restore, type Snapshot } from "../utils/workspaceLibrary";

export function WorkspaceLibrary() {
  const [items,setItems]=useState(()=>listArchives(localStorage));
  const [message,setMessage]=useState("");
  const [pending,setPending]=useState<{snapshot:Snapshot; expected:string|null}|null>(null);
  const id=()=>Date.now()+"-"+crypto.randomUUID();
  function prepare(raw:string) {
    const snapshot=parseSnapshot(raw);
    setPending({snapshot,expected:localStorage.getItem(ACTIVE_KEY)});
    setMessage("");
  }
  return <details className="rounded-xl border p-4 space-y-3">
    <summary className="font-bold">브랜드 작업 백업 · 복원</summary>
    <p className="text-xs">확정된 작업을 이 브라우저에 별도 스냅샷으로 저장합니다. 복원하면 현재 저장본을 먼저 백업하고 페이지를 새로고침합니다. 적용하지 않은 입력은 먼저 저장하세요.</p>
    <button type="button" className="btn-secondary px-3 py-2" onClick={()=>{try{archive(localStorage,activeSnapshot(useBrandStore.getState()),id());setItems(listArchives(localStorage));setMessage("백업 저장 완료");}catch(e){setMessage(String(e));}}}>현재 브랜드 스냅샷 저장</button>
    <label className="block text-sm">작업 JSON 또는 report.json 가져오기
      <input type="file" accept=".json,application/json" onChange={async e=>{const f=e.target.files?.[0];e.target.value="";setPending(null);if(!f)return;try{if(f.size>10_000_000)throw new Error("파일이 너무 큽니다");prepare(await f.text());}catch(err){setMessage(String(err));}}}/>
    </label>
    {items.map(item=><div key={item.key} className="flex items-center gap-2"><span>{item.name} · {new Date(Number(item.key.split(":")[1].split("-")[0])).toLocaleString()}</span><button type="button" className="btn-secondary px-2 py-1" onClick={()=>{try{prepare(localStorage.getItem(item.key)||"");}catch(e){setMessage(String(e));}}}>복원 선택</button></div>)}
    {pending && <div className="rounded border p-3">
      <p>복원 대상: {pending.snapshot.workspace.brand.brand_name || "이름 없는 브랜드"} · {Object.keys(pending.snapshot.workspace.pages).length}페이지</p>
      <button type="button" className="btn-primary px-3 py-2" onClick={async ()=>{try{await restore(localStorage,pending.snapshot,pending.expected,id());window.location.reload();}catch(e){setMessage(String(e));setItems(listArchives(localStorage));}}}>현재 작업 백업 후 복원</button>
      <button type="button" className="btn-secondary px-3 py-2" onClick={()=>setPending(null)}>취소</button>
    </div>}
    {message && <p role="status">{message}</p>}
  </details>;
}
