import { describe, expect, it } from "vitest";
import { addResearchRun, finishResearchRun, addMarketEvidence, saveMarketReview, marketDraftCandidates, validateResearchRuns, type ResearchRun } from "./marketResearchState";
import { parseSnapshot } from "./workspaceLibrary";
import { useBrandStore } from "../store/brandStore";
import type { MarketDiscovery, MarketEvidence, MarketEvidenceReview } from "../api/client";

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


describe("abstract evidence checkpoint",()=>{
  const abstract="The sample included 250 adult customers in one city.";
  const evidence:MarketEvidence={source_id:id,doi:result.sources[0].doi,question:q,provider:"Crossref",collected_at:createdAt,abstract,abstract_sha256:"a".repeat(64),truncated:false,approved:false,report_ready:false,status:"review_required",findings:[{excerpt:abstract,finding:"250 adults",limitation:"One city"}]};
  const collected=finishResearchRun(addResearchRun(workspace,brand,run),brand,run,result);
  const active=collected.marketResearchRuns![0];
  it("round trips evidence without promoting it to approved report research",()=>{
    const next=addMarketEvidence(collected,brand,active,evidence);
    const restored=parseSnapshot(JSON.stringify({schema_version:1,workspace:next,currentStep:3}));
    expect(restored.workspace.marketResearchRuns?.[0].evidence).toEqual([evidence]);
    expect(restored.workspace.research).toEqual(workspace.research);
  });
  it("rejects unrelated excerpts and source/question links",()=>{
    for(const bad of [{...evidence,findings:[{...evidence.findings[0],excerpt:"Unrelated fabricated sentence"}]},{...evidence,source_id:"DISC-"+"b".repeat(64)},{...evidence,question:{...q,query:"different query"}}]){
      expect(addMarketEvidence(collected,brand,active,bad)).toBe(collected);
    }
  });
  it("rejects stale writes and duplicate analysis",()=>{
    const next=addMarketEvidence(collected,brand,active,evidence);
    expect(addMarketEvidence(next,brand,active,evidence)).toBe(next);
    expect(addMarketEvidence(next,brand,next.marketResearchRuns![0],evidence)).toBe(next);
  });
  it("rejects imported automatic approval",()=>{
    const invalid={...active,evidence:[{...evidence,approved:true}]};
    expect(validateResearchRuns([invalid])).toBe(false);
  });
});

describe("semantic review checkpoint",()=>{
  const abstract="The sample included 250 adult customers in one city.";
  const evidence:MarketEvidence={source_id:id,doi:result.sources[0].doi,question:q,provider:"Crossref",collected_at:createdAt,abstract,abstract_sha256:"a".repeat(64),truncated:false,approved:false,report_ready:false,status:"review_required",findings:[{excerpt:abstract,finding:"250 adults",limitation:"One city"}]};
  const collected=finishResearchRun(addResearchRun(workspace,brand,run),brand,run,result);
  const next=addMarketEvidence(collected,brand,collected.marketResearchRuns![0],evidence);
  const active=next.marketResearchRuns![0];
  const review:MarketEvidenceReview={source_id:id,doi:evidence.doi,question:q,abstract_sha256:evidence.abstract_sha256,reviewed_at:createdAt,method:"ai_abstract_critique_v1",approved:false,report_ready:false,reviews:[{index:0,meaning:"supported",units:"supported",population:"supported",geography:"supported",period:"supported",relevance:"supported",reason:"Abstract only",status:"review_supported",candidate:evidence.findings[0]}]};
  it("offers only field-matched reviewed drafts without approving them",()=>{
    const saved=saveMarketReview(next,brand,active,evidence,review);
    expect(marketDraftCandidates(next,"11","market")).toEqual([]);
    expect(marketDraftCandidates(saved,"12","market")).toEqual([]);
    expect(marketDraftCandidates(saved,"11","other")).toEqual([]);
    expect(marketDraftCandidates({...saved,brand:{...brand,target:"other"}},"11","market")).toEqual([]);
    expect(marketDraftCandidates(saved,"11","market")).toEqual([expect.objectContaining({claim:"250 adults (한계: One city)",excerpt:abstract,url:result.sources[0].url})]);
    expect(saved.research).toEqual(workspace.research);
  });
  it("excludes insufficient and tampered reviews",()=>{
    const weak:MarketEvidenceReview={...review,reviews:[{...review.reviews[0],units:"insufficient",status:"insufficient"}]};
    expect(marketDraftCandidates(saveMarketReview(next,brand,active,evidence,weak),"11","market")).toEqual([]);
    const forged={...review,approved:true} as unknown as MarketEvidenceReview;
    expect(marketDraftCandidates({...next,marketResearchRuns:[{...active,evidence:[{...evidence,review:forged}]}]},"11","market")).toEqual([]);
  });
  it("restores review without publishing or approving evidence",()=>{
    const saved=saveMarketReview(next,brand,active,evidence,review);
    expect(saved).not.toBe(next);
    expect(parseSnapshot(JSON.stringify({schema_version:1,workspace:saved,currentStep:3})).workspace.marketResearchRuns?.[0].evidence?.[0].review).toEqual(review);
    expect(saved.research).toEqual(workspace.research);
  });
  it("rejects stale and duplicate reviews",()=>{
    const saved=saveMarketReview(next,brand,active,evidence,review);
    expect(saveMarketReview(saved,brand,active,evidence,review)).toBe(saved);
    expect(saveMarketReview({...next,brand:{...brand}},brand,active,evidence,review).marketResearchRuns).toEqual(next.marketResearchRuns);
    expect(saveMarketReview(saved,brand,saved.marketResearchRuns![0],saved.marketResearchRuns![0].evidence![0],review)).toBe(saved);
  });
  it("rejects tampered review identity, approval and candidate",()=>{
    for(const bad of [{...review,approved:true},{...review,abstract_sha256:"b".repeat(64)},{...review,question:{...q,query:"other"}},{...review,reviews:[{...review.reviews[0],candidate:{...evidence.findings[0],finding:"500 adults"}}]}]){
      expect(validateResearchRuns([{...active,evidence:[{...evidence,review:bad}]}])).toBe(false);
    }
  });
  it("rejects inconsistent verdicts and non-string verdicts",()=>{
    for(const bad of [{...review.reviews[0],units:"contradicted"},{...review.reviews[0],meaning:["supported"]},{...review.reviews[0],index:1}]){
      expect(validateResearchRuns([{...active,evidence:[{...evidence,review:{...review,reviews:[bad]}}]}])).toBe(false);
    }
    expect(validateResearchRuns([{...active,evidence:[{...evidence,truncated:true,review}]}])).toBe(false);
  });
});

 it("rejects coerced search status and duplicate DOI identities in restored checkpoints",()=>{
  for(const status of [["failed"],["empty"],["metadata_only"]]){
    expect(validateResearchRuns([{...run,result:{...result,attempts:[{...result.attempts[0],status,source_ids:[]}]}}])).toBe(false);
  }
  expect(validateResearchRuns([{...run,result:{...result,sources:[result.sources[0],{...result.sources[0],id:"DISC-"+"b".repeat(64)}]}}])).toBe(false);
 });
