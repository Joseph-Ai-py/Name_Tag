import type { MarketScope, MarketPlan, MarketDiscovery, MarketEvidence, MarketEvidenceReview } from "../api/client";
import type { ReportV2Workspace } from "../store/brandStore";

export type ResearchRun = { id:string; scope:MarketScope; plan:MarketPlan; result?:MarketDiscovery; evidence?:MarketEvidence[]; createdAt:string };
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
    if(r.result===undefined)return r.evidence===undefined;
    const d=r.result;
    if(!object(d)||d.verification!=="metadata_only"||d.report_ready!==false||!Array.isArray(d.sources)||d.sources.length>20||
      !Array.isArray(d.attempts)||d.attempts.length!==questions.length)return false;
    if(!d.sources.every(x=>object(x)&&id(x.id)&&str(x.doi,1000,4)&&str(x.title,1000,1)&&str(x.publisher,500)&&
      str(x.url,4000,1)&&x.url.startsWith("https://doi.org/")&&x.approved===false&&x.verification==="metadata_only"&&
      x.provider==="Crossref"&&time(x.collected_at)))return false;
    const ids=d.sources.map(x=>x.id);
    if(!unique(ids)||!unique(d.sources.map(x=>x.doi.toLowerCase())))return false;
    const validAttempts=d.attempts.every((a,i)=>object(a)&&a.page_id===questions[i].page_id&&a.field===questions[i].field&&
      a.question===questions[i].question&&a.query===questions[i].query&&a.provider==="Crossref"&&time(a.collected_at)&&
      typeof a.status==="string"&&["failed","empty","metadata_only"].includes(a.status)&&Array.isArray(a.source_ids)&&a.source_ids.length<=5&&
      unique(a.source_ids)&&a.source_ids.every(x=>ids.includes(x))&&
      (a.status==="metadata_only"?a.source_ids.length>0:a.source_ids.length===0));
    if(!validAttempts)return false;
    return r.evidence===undefined||validateEvidence(r.evidence,d.sources,d.attempts);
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

const sameQuestion=(a:Record<string,unknown>,b:Record<string,unknown>)=>["page_id","field","question","query"].every(k=>a[k]===b[k]);
function validateEvidence(value:unknown,sources:unknown[],attempts:unknown[]):boolean {
  if(!Array.isArray(value)||value.length>4)return false;
  const keys:string[]=[];
  for(const e of value){
    if(!object(e)||!id(e.source_id)||!str(e.doi,1000,7)||!object(e.question)||e.provider!=="Crossref"||
      !time(e.collected_at)||!str(e.abstract,12000)||!str(e.abstract_sha256,64,64)||!/^[a-f0-9]{64}$/.test(e.abstract_sha256)||
      typeof e.truncated!=="boolean"||e.approved!==false||e.report_ready!==false||
      !Array.isArray(e.findings)||e.findings.length>3)return false;
    const question=e.question, abstract=e.abstract;
    if(!sources.some(s=>object(s)&&s.id===e.source_id&&s.doi===e.doi)||
       !attempts.some(a=>object(a)&&sameQuestion(a,question)&&Array.isArray(a.source_ids)&&a.source_ids.includes(e.source_id)))return false;
    if(!e.findings.every(c=>object(c)&&str(c.excerpt,500,12)&&abstract.includes(c.excerpt)&&str(c.finding,1000,3)&&str(c.limitation,500,1)))return false;
    if(e.status==="abstract_unavailable"){if(abstract||e.findings.length)return false;}
    else if(e.status==="no_relevant_finding"){if(!abstract||e.findings.length)return false;}
    else if(e.status==="review_required"){if(!abstract||!e.findings.length)return false;}
    else return false;
    if(e.review!==undefined&&!validateReview(e.review,e))return false;
    keys.push(JSON.stringify([e.source_id,question.query]));
  }
  return unique(keys);
}
export function addMarketEvidence(current:ReportV2Workspace,expectedBrand:ReportV2Workspace["brand"],expectedRun:ResearchRun,evidence:MarketEvidence):ReportV2Workspace {
  if(current.brand!==expectedBrand||!current.marketResearchRuns?.includes(expectedRun)||!expectedRun.result)return current;
  const next=current.marketResearchRuns.map(r=>r===expectedRun?{...r,evidence:[...(r.evidence||[]),evidence]}:r);
  if(!validateResearchRuns(next))return current;
  return {...current,marketResearchRuns:next};
}


const verdictKeys=["meaning","units","population","geography","period","relevance"];
function validateReview(value:unknown,e:Record<string,unknown>):boolean {
  if(!object(value)||value.source_id!==e.source_id||value.doi!==e.doi||value.abstract_sha256!==e.abstract_sha256||
     !object(value.question)||!object(e.question)||!sameQuestion(value.question,e.question)||
     !time(value.reviewed_at)||value.method!=="ai_abstract_critique_v1"||value.approved!==false||value.report_ready!==false||
     !Array.isArray(value.reviews)||!Array.isArray(e.findings)||e.findings.length===0||value.reviews.length!==e.findings.length||
     e.status!=="review_required")return false;
  const candidates=e.findings;
  return value.reviews.every((r,i)=>{
    if(!object(r)||r.index!==i||!object(r.candidate)||!object(candidates[i])||!str(r.reason,1000,1))return false;
    const c=candidates[i] as Record<string,unknown>;
    const reviewed=r.candidate as Record<string,unknown>;
    if(!["excerpt","finding","limitation"].every(k=>reviewed[k]===c[k]))return false;
    const dimensions=verdictKeys.map(k=>r[k]);
    if(!dimensions.every(v=>typeof v==="string"&&["supported","contradicted","insufficient"].includes(v)))return false;
    const expected=dimensions.includes("contradicted")?"contradicted":e.truncated||dimensions.includes("insufficient")?"insufficient":"review_supported";
    return r.status===expected;
  });
}
export function saveMarketReview(current:ReportV2Workspace,brand:ReportV2Workspace["brand"],run:ResearchRun,evidence:MarketEvidence,review:MarketEvidenceReview):ReportV2Workspace{
  if(current.brand!==brand||!current.marketResearchRuns?.includes(run)||!run.evidence?.includes(evidence)||evidence.review)return current;
  const next=current.marketResearchRuns.map(r=>r===run?{...r,evidence:r.evidence!.map(e=>e===evidence?{...e,review}:e)}:r);
  if(!validateResearchRuns(next))return current;
  return {...current,marketResearchRuns:next};
}


// Draft-only bridge: imported reviews are not authenticated proof or user approval.
export function marketDraftCandidates(state:ReportV2Workspace,pageId:string,field:string){
  const runs=state.marketResearchRuns??[];
  if(!validateResearchRuns(runs))return [];
  return runs.flatMap(run=>{
    if(run.scope.industry!==state.brand.business_type||run.scope.audience!==state.brand.target)return [];
    return (run.evidence??[]).flatMap(e=>{
      if(e.question.page_id!==pageId||e.question.field!==field||e.truncated)return [];
      const source=run.result?.sources.find(s=>s.id===e.source_id&&s.doi===e.doi);
      if(!source||!source.publisher.trim()||source.url!=="https://doi.org/"+source.doi)return [];
      return (e.review?.reviews??[]).filter(r=>r.status==="review_supported").map(r=>({
        id:JSON.stringify([run.id,e.source_id,e.question.query,r.index]),
        url:source.url,publisher:source.publisher,excerpt:r.candidate.excerpt,
        claim:r.candidate.finding+" (한계: "+r.candidate.limitation+")",
      }));
    });
  });
}
