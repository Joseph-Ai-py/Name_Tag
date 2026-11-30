import { describe, expect, it } from "vitest";
import { addResearchRun, finishResearchRun, validateResearchRuns, type ResearchRun } from "./marketResearchState";
import { parseSnapshot } from "./workspaceLibrary";
import { useBrandStore } from "../store/brandStore";
import type { MarketDiscovery } from "../api/client";

const base=useBrandStore.getState().reportV2;
const brand={...base.brand,business_type:"coffee",target:"students"};
const workspace={...base,brand};
const createdAt="2026-11-30T09:00:00Z";
const q={page_id:"11",field:"market",question:"Market size?",query:"coffee market"};
const run:ResearchRun={id:"run1",scope:{industry:"coffee",audience:"students",region:"Korea",public_context:"",page_ids:["11"]},plan:{questions:[q]},createdAt};
const id="DISC-"+"a".repeat(64);
const result:MarketDiscovery={verification:"metadata_only",report_ready:false,sources:[{id,doi:"10.1234/example",title:"Fixture",publisher:"Fixture",url:"https://doi.org/10.1234/example",provider:"Crossref",collected_at:createdAt,approved:false,verification:"metadata_only"}],attempts:[{...q,status:"metadata_only",source_ids:[id],provider:"Crossref",collected_at:createdAt}]};

describe("market research checkpoint",()=>{
  it("restores plan and search provenance from draft JSON",()=>{
    const planned=addResearchRun(workspace,brand,run);
    const collected=finishResearchRun(planned,brand,run,result);
    const roundTrip=parseSnapshot(JSON.stringify({schema_version:1,workspace:collected,currentStep:3}));
    expect(roundTrip.workspace.marketResearchRuns).toEqual([{...run,result}]);
    expect(roundTrip.workspace.research).toEqual(workspace.research);
  });
  it("rejects late response after brand reset, even with equal brand values",()=>{
    const reset={...workspace,brand:{...brand}};
    expect(addResearchRun(reset,brand,run)).toBe(reset);
    const planned=addResearchRun(workspace,brand,run);
    expect(finishResearchRun({...planned,brand:{...brand}},brand,run,result).marketResearchRuns).toEqual([run]);
  });
  it("retains earlier runs and refuses duplicate or stale replacement",()=>{
    const planned=addResearchRun(workspace,brand,run);
    const next=finishResearchRun(planned,brand,run,result);
    expect(finishResearchRun(next,brand,run,result)).toBe(next);
    const second={...run,id:"run2"};
    expect(addResearchRun(next,brand,second).marketResearchRuns).toHaveLength(2);
    expect(addResearchRun(next,brand,run)).toBe(next);
  });
  it("rejects fake approval and dangling citation IDs",()=>{
    expect(validateResearchRuns([{...run,result:{...result,sources:[{...result.sources[0],approved:true}]}}])).toBe(false);
    expect(validateResearchRuns([{...run,result:{...result,attempts:[{...result.attempts[0],source_ids:["missing"]}]}}])).toBe(false);
  });
  it("bounds saved history without silently dropping records",()=>{
    let current=workspace;
    for(let i=0;i<10;i++)current=addResearchRun(current,brand,{...run,id:"run"+i}) as typeof workspace;
    expect(current.marketResearchRuns).toHaveLength(10);
    expect(addResearchRun(current,brand,{...run,id:"extra"})).toBe(current);
  });
});
