import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { WorkspaceTools } from "../WorkspaceTools";
import { generateFieldCandidate, searchQuickResearch } from "../../api/client";
import { useBrandStore } from "../../store/brandStore";

vi.mock("../../api/client", () => ({ generateFieldCandidate: vi.fn(), searchQuickResearch: vi.fn() }));

it("requests only the chosen field and applies the proposed text after confirmation", async () => {
  const state = { ...useBrandStore.getState().reportV2, pages: {
    "00": { page_id: "00", title: "표지", status: "complete", data: { key_sentence: "원문", industry: "보존" } },
  }};
  const update = vi.fn();
  vi.mocked(generateFieldCandidate).mockResolvedValue({value: "후보"});
  render(<WorkspaceTools state={state} pageIds={["00"]} disabled={false} onUpdate={update} dependentIds={() => []} />);
  fireEvent.click(screen.getByText("필드 편집 · 조사 근거 승인"));
  fireEvent.change(screen.getByLabelText("편집 페이지"), {target: {value: "00"}});
  fireEvent.change(screen.getByLabelText("편집 필드"), {target: {value: JSON.stringify(["key_sentence"])}});
  fireEvent.change(screen.getByLabelText("수정할 값"), {target: {value: "초안"}});
  fireEvent.click(screen.getByRole("button", {name: "AI 후보 생성"}));
  await waitFor(() => expect(screen.getByText("후보")).toBeTruthy());
  expect(generateFieldCandidate).toHaveBeenCalledWith("00", {brand_name: "", field: "key_sentence", current_value: "원문", draft: "초안"});
  expect(update).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", {name: "후보 선택 적용"}));
  expect(update.mock.calls[0][0](state).pages["00"].data).toEqual({key_sentence: "후보", industry: "보존"});
});

afterEach(()=>{cleanup();vi.clearAllMocks();});
function researchEditor() {
  const state = { ...useBrandStore.getState().reportV2, pages: {
    "00": {page_id:"00", title:"표지",status:"complete",data:{key_sentence:"원문"}},
  }};
  const update=vi.fn();
  render(<WorkspaceTools state={state} pageIds={["00"]} disabled={false} onUpdate={update} dependentIds={()=>[]} />);
  fireEvent.change(screen.getByLabelText("편집 페이지"),{target:{value:"00"}});
  fireEvent.change(screen.getByLabelText("편집 필드"),{target:{value:JSON.stringify(["key_sentence"])}});
  return {state,update};
}
it("requires explicit search, source selection, excerpt and manual review before approval", async()=>{
  const {state,update}=researchEditor();
  vi.mocked(searchQuickResearch).mockResolvedValue([{doi:"10.1234/example",title:"Example study",publisher:"Example publisher",url:"https://doi.org/10.1234/example",approved:false,verification:"metadata_only"}]);
  fireEvent.change(screen.getByLabelText("학술 자료 검색어"),{target:{value:"brand research"}});
  expect(searchQuickResearch).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button",{name:"학술 자료 검색"}));
  await waitFor(()=>expect(screen.getByText("Example study")).toBeTruthy());
  expect(searchQuickResearch).toHaveBeenCalledWith("brand research");
  fireEvent.click(screen.getByRole("button",{name:"근거 후보로 선택"}));
  const approval=screen.getByRole("button",{name:"근거 연결 및 문장 승인"}) as HTMLButtonElement;
  expect(approval.disabled).toBe(true);
  expect(update).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("근거 발췌"),{target:{value:"직접 확인한 근거"}});
  expect(approval.disabled).toBe(true);
  fireEvent.click(screen.getByRole("checkbox"));
  expect(approval.disabled).toBe(false);
  fireEvent.change(screen.getByLabelText("수정할 값"),{target:{value:"새 주장"}});
  expect(approval.disabled).toBe(true);
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(approval);
  const next=update.mock.calls[0][0](state);
  expect(next.research[0]).toMatchObject({url:"https://doi.org/10.1234/example",claim:"새 주장",excerpt:"직접 확인한 근거",approved:true,fieldPath:["key_sentence"]});
  expect(next.pages["00"].source_ids).toEqual([next.research[0].id]);
});
it("surfaces discovery failure without inventing results or approving evidence",async()=>{
  const {update}=researchEditor();
  vi.mocked(searchQuickResearch).mockRejectedValue(new Error("offline"));
  fireEvent.change(screen.getByLabelText("학술 자료 검색어"),{target:{value:"brand research"}});
  fireEvent.click(screen.getByRole("button",{name:"학술 자료 검색"}));
  await waitFor(()=>expect(screen.getByRole("alert").textContent).toContain("offline"));
  expect(screen.queryByRole("button",{name:"근거 후보로 선택"})).toBeNull();
  expect(update).not.toHaveBeenCalled();
});

it.each(["field", "page"])("clears unapproved evidence on %s transition", async (scope) => {
  const state = { ...useBrandStore.getState().reportV2, pages: {
    "00": {page_id:"00",title:"표지",status:"complete",data:{key_sentence:"원문",industry:"업종"}},
    "01": {page_id:"01",title:"다음",status:"complete",data:{key_sentence:"다음 원문"}},
  }};
  const update=vi.fn();
  render(<WorkspaceTools state={state} pageIds={["00","01"]} disabled={false} onUpdate={update} dependentIds={()=>[]} />);
  const page=screen.getByLabelText("편집 페이지"), field=screen.getByLabelText("편집 필드");
  fireEvent.change(page,{target:{value:"00"}});
  fireEvent.change(field,{target:{value:JSON.stringify(["key_sentence"])}});
  fireEvent.change(screen.getByLabelText("출처 URL"),{target:{value:"https://example.org/source"}});
  fireEvent.change(screen.getByLabelText("발행처"),{target:{value:"Publisher"}});
  fireEvent.change(screen.getByLabelText("근거 발췌"),{target:{value:"Evidence"}});
  fireEvent.click(screen.getByRole("checkbox"));
  if(scope==="page") fireEvent.change(page,{target:{value:"01"}});
  fireEvent.change(field,{target:{value:JSON.stringify([scope==="page"?"key_sentence":"industry"])}});
  for(const label of ["출처 URL","발행처","근거 발췌","학술 자료 검색어"]) expect((screen.getByLabelText(label) as HTMLInputElement).value).toBe("");
  expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(false);
  expect((screen.getByRole("button",{name:"근거 연결 및 문장 승인"}) as HTMLButtonElement).disabled).toBe(true);
  expect(update).not.toHaveBeenCalled();
});

it.each([false,true])("ignores stale search completion (reject=%s)", async (rejectOld) => {
  const state = { ...useBrandStore.getState().reportV2, pages: {
    "00": {page_id:"00",title:"표지",status:"complete",data:{key_sentence:"원문",industry:"업종"}},
  }};
  const update=vi.fn();
  let resolveOld!: (value: Awaited<ReturnType<typeof searchQuickResearch>>) => void;
  let reject!: (error: Error) => void;
  let resolveNew!: typeof resolveOld;
  vi.mocked(searchQuickResearch).mockImplementationOnce(()=>new Promise((res,rej)=>{resolveOld=res;reject=rej;}))
    .mockImplementationOnce(()=>new Promise(res=>{resolveNew=res;}));
  render(<WorkspaceTools state={state} pageIds={["00"]} disabled={false} onUpdate={update} dependentIds={()=>[]} />);
  fireEvent.change(screen.getByLabelText("편집 페이지"),{target:{value:"00"}});
  fireEvent.change(screen.getByLabelText("편집 필드"),{target:{value:JSON.stringify(["key_sentence"])}});
  fireEvent.change(screen.getByLabelText("학술 자료 검색어"),{target:{value:"old query"}});
  fireEvent.click(screen.getByRole("button",{name:"학술 자료 검색"}));
  fireEvent.change(screen.getByLabelText("편집 필드"),{target:{value:JSON.stringify(["industry"])}});
  fireEvent.change(screen.getByLabelText("학술 자료 검색어"),{target:{value:"new query"}});
  fireEvent.click(screen.getByRole("button",{name:"학술 자료 검색"}));
  await act(async()=>{if(rejectOld) reject(new Error("old failure")); else resolveOld([{doi:"10.1234/old",title:"Old study",publisher:"Old",url:"https://doi.org/10.1234/old",approved:false,verification:"metadata_only"}]);});
  expect(screen.queryByText("Old study")).toBeNull();
  expect(screen.queryByRole("alert")).toBeNull();
  expect((screen.getByRole("button",{name:"검색 중…"}) as HTMLButtonElement).disabled).toBe(true);
  await act(async()=>{resolveNew([{doi:"10.1234/new",title:"New study",publisher:"New",url:"https://doi.org/10.1234/new",approved:false,verification:"metadata_only"}]);});
  expect(screen.getByText("New study")).toBeTruthy();
  expect(update).not.toHaveBeenCalled();
});
