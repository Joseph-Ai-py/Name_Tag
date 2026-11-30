import type { MarketScope, MarketPlan, MarketDiscovery } from "../api/client";
import type { ReportV2Workspace } from "../store/brandStore";

export type ResearchRun = { id:string; scope:MarketScope; plan:MarketPlan; result?:MarketDiscovery; createdAt:string };
export const MAX_RESEARCH_RUNS=10;
const object=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==="object"&&!Array.isArray(x);
const str=(x:unknown,max:number,min=0):x is string=>typeof x==="string"&&x.length>=min&&x.length<=max;
const page=(x:unknown):x is string=>typeof x==="string"&&/^(0[0-9]|1[0-9]|2[0-4])$/.test(x);
const time=(x:unknown)=>str(x,64,1)&&Number.isFinite(Date.parse(x));
const id=(x:unknown)=>str(x,80,1)&&/^DISC-[a-f0-9]{64}$/.test(x);
const unique=(xs:unknown[])=>new Set(xs).size===xs.length;

export function validateResearchRuns(value:unknown): value is ResearchRun[] {
  if(!Array.isArray(value)||value.length>MAX_RESEARCH_RUNS)return false;
  if(!value.every(r=>{
    if(!object(r)||!str(r.id,80,1)||!time(r.createdAt)||!object(r.scope)||!object(r.plan))return false;
    const s=r.scope,p=r.plan;
    if(!str(s.industry,300,2)||!str(s.audience,300)||!str(s.region,100)||!str(s.public_context,2000)||
      !Array.isArray(s.page_ids)||s.page_ids.length<1||s.page_ids.length>25||!s.page_ids.every(page)||!unique(s.page_ids)||
      !Array.isArray(p.questions)||p.questions.length<1||p.questions.length>4)return false;
    const questions=p.questions;
    if(!questions.every(q=>object(q)&&page(q.page_id)&&(s.page_ids as unknown[]).includes(q.page_id)&&
      str(q.field,300,1)&&str(q.question,500,3)&&str(q.query,300,3))||!unique(questions.map(q=>q.query.toLowerCase())))return false;
    if(r.result===undefined)return true;
    const d=r.result;
    if(!object(d)||d.verification!=="metadata_only"||d.report_ready!==false||!Array.isArray(d.sources)||d.sources.length>20||
      !Array.isArray(d.attempts)||d.attempts.length!==questions.length)return false;
    if(!d.sources.every(x=>object(x)&&id(x.id)&&str(x.doi,1000,4)&&str(x.title,1000,1)&&str(x.publisher,500)&&
      str(x.url,4000,1)&&x.url.startsWith("https://doi.org/")&&x.approved===false&&x.verification==="metadata_only"&&
      x.provider==="Crossref"&&time(x.collected_at)))return false;
    const ids=d.sources.map(x=>x.id);
    if(!unique(ids))return false;
    return d.attempts.every((a,i)=>object(a)&&a.page_id===questions[i].page_id&&a.field===questions[i].field&&
      a.question===questions[i].question&&a.query===questions[i].query&&a.provider==="Crossref"&&time(a.collected_at)&&
      ["failed","empty","metadata_only"].includes(String(a.status))&&Array.isArray(a.source_ids)&&a.source_ids.length<=5&&
      unique(a.source_ids)&&a.source_ids.every(x=>ids.includes(x))&&
      (a.status==="metadata_only"?a.source_ids.length>0:a.source_ids.length===0));
  }))return false;
  return unique(value.map(x=>x.id));
}

// Reference identity prevents late responses from being applied to a reset or different brand.
// Matching the existing run object also prevents a stale collection overwriting a newer one.
export function addResearchRun(current:ReportV2Workspace,expectedBrand:ReportV2Workspace["brand"],run:ResearchRun):ReportV2Workspace {
  if(current.brand!==expectedBrand||run.scope.industry!==current.brand.business_type||run.scope.audience!==current.brand.target)return current;
  const next=[...(current.marketResearchRuns||[]),run];
  if(!validateResearchRuns(next))return current;
  return {...current,marketResearchRuns:next};
}
export function finishResearchRun(current:ReportV2Workspace,expectedBrand:ReportV2Workspace["brand"],expectedRun:ResearchRun,result:MarketDiscovery):ReportV2Workspace {
  if(current.brand!==expectedBrand||!current.marketResearchRuns?.includes(expectedRun))return current;
  const next=current.marketResearchRuns.map(r=>r===expectedRun?{...r,result}:r);
  if(!validateResearchRuns(next))return current;
  return {...current,marketResearchRuns:next};
}
