import { afterEach, describe, expect, it } from "vitest";
import { useBrandStore } from "../store/brandStore";
import { ACTIVE_KEY, activeSnapshot, archive, listArchives, parseSnapshot, restore } from "./workspaceLibrary";
describe("workspace archive and restore",()=>{
  afterEach(async () => { localStorage.clear(); await useBrandStore.persist.rehydrate(); useBrandStore.getState().reset(); });
  function sample(name:string) {
    useBrandStore.getState().reset();
    useBrandStore.getState().updateReportV2(w=>({...w,brand:{...w.brand,brand_name:name}}));
    return activeSnapshot(useBrandStore.getState());
  }
  it("accepts both export step keys and retains answers",()=>{
    const s=sample("A");
    const raw=JSON.stringify({...s,currentStep:undefined,current_step:4});
    expect(parseSnapshot(raw).currentStep).toBe(4);
    expect(parseSnapshot(raw).workspace.brand.brand_name).toBe("A");
  });
  it("rejects invalid page keys and dangerous keys",()=>{
    const s=sample("A");
    expect(()=>parseSnapshot(JSON.stringify({...s,workspace:{...s.workspace,pages:{"00":{page_id:"01"}}}}))).toThrow();
    expect(()=>parseSnapshot('{"__proto__":{}}')).toThrow();
  });
  it("stores independent copies and preserves current work before restore",()=>{
    const a=sample("A"); archive(localStorage,a,"a");
    sample("B"); const expected=localStorage.getItem(ACTIVE_KEY);
    restore(localStorage,a,expected,"b");
    expect(JSON.parse(localStorage.getItem(ACTIVE_KEY)!).state.reportV2.brand.brand_name).toBe("A");
    expect(listArchives(localStorage).map(x=>x.name).sort()).toEqual(["A","B"]);
  });
  it("rejects a changed active value without overwriting it",()=>{
    const a=sample("A"), expected=localStorage.getItem(ACTIVE_KEY);
    sample("B"); const latest=localStorage.getItem(ACTIVE_KEY);
    expect(()=>restore(localStorage,a,expected,"backup")).toThrow();
    expect(localStorage.getItem(ACTIVE_KEY)).toBe(latest);
  });
  it("rejects duplicate archive IDs",()=>{
    const a=sample("A"); archive(localStorage,a,"a");
    expect(()=>archive(localStorage,a,"a")).toThrow();
  });
});
