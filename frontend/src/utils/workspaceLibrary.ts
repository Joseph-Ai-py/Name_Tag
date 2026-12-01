import { withWorkspaceLock } from "./workspaceLock";
import { validateResearchRuns } from "./marketResearchState";
import type { BrandStore, ReportV2Workspace } from "../store/brandStore";

export const ACTIVE_KEY = "nametag-v1-workspace";
export const ARCHIVE_PREFIX = "nametag-v1-archive:";
type Step = BrandStore["currentStep"];
export type Snapshot = { schema_version: 1; workspace: ReportV2Workspace; currentStep: Step; interviewSnapshots: BrandStore["interviewSnapshots"] };
type Obj = Record<string, unknown>;
const object = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every(x => typeof x === "string");
const fields = (v: unknown, keys: string[]): boolean => object(v) && keys.every(k => typeof v[k] === "string");
const integer = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
const infoKeys = ["brand_name", "brand_name_en", "name_meaning", "slogan", "story_summary", "seed_color", "seed_color_reason"];
function checkTree(v: unknown, depth = 0): void {
  if (depth > 60) throw new Error("JSON nesting exceeds limit");
  if (typeof v === "number" && !Number.isFinite(v)) throw new Error("Invalid number");
  if (v && typeof v === "object") {
    for (const [k, child] of Object.entries(v)) {
      if (["__proto__", "prototype", "constructor"].includes(k)) throw new Error("Unsafe key");
      checkTree(child, depth + 1);
    }
  }
}
export function parseSnapshot(raw: string): Snapshot {
  if (raw.length > 10_000_000) throw new Error("JSON file too large");
  const root: unknown = JSON.parse(raw);
  checkTree(root);
  if (!object(root) || root.schema_version !== 1 || !object(root.workspace)) throw new Error("Unsupported workspace format");
  const w = root.workspace;
  const step = root.currentStep ?? root.current_step;
  if (!integer(step) || step > 5) throw new Error("Invalid current step");
  if (!fields(w.brand, ["brand_name","business_type","target","vibes","keywords"]) ||
      !(w.selectedBrandInfo === null || fields(w.selectedBrandInfo, infoKeys)) ||
      !Array.isArray(w.brandCandidates) || !w.brandCandidates.every(x => object(x) && fields(x, infoKeys) && integer(x.id)) ||
      (w.revision !== undefined && !integer(w.revision)) ||
      !object(w.pages) || !object(w.interviews) || !object(w.answers) || !object(w.conditional) ||
      typeof w.conditional["17"] !== "boolean" || typeof w.conditional["21"] !== "boolean" ||
      !Object.values(w.conditional).every(x => typeof x === "boolean")) throw new Error("Invalid workspace structure");
  for (const [id,p] of Object.entries(w.pages)) {
    if (!/^(0[0-9]|1[0-9]|2[0-4])$/.test(id) || !object(p) || p.page_id !== id ||
        typeof p.title !== "string" || !["complete","insufficient_data","to_validate"].includes(String(p.status)) ||
        !object(p.data) || (p.source_ids !== undefined && !strings(p.source_ids)) ||
        (p.validation_notes !== undefined && !strings(p.validation_notes))) throw new Error("Invalid report page: " + id);
  }
  for (const i of Object.values(w.interviews)) {
    if (!object(i) || !integer(i.required_question_count) || typeof i.reasoning !== "string" ||
        !Array.isArray(i.questions) || i.questions.length !== i.required_question_count ||
        !i.questions.every(q => object(q) && integer(q.question_id) && typeof q.question_text === "string" && strings(q.options))) throw new Error("Invalid interview");
  }
  for (const a of Object.values(w.answers)) {
    if (!Array.isArray(a) || !a.every(x => object(x) && integer(x.question_id) && fields(x, ["question_text","selected_option","user_input"]))) throw new Error("Invalid answers");
  }
  if (w.research !== undefined && (!Array.isArray(w.research) || !w.research.every(x => object(x) &&
      fields(x, ["id","url","publisher","excerpt","claim","pageId","field"]) && typeof x.approved === "boolean" &&
      (x.fieldPath === undefined || (Array.isArray(x.fieldPath) && x.fieldPath.length > 0 &&
        x.fieldPath.every(key => typeof key === "string" || integer(key))))))) throw new Error("Invalid research");
  if (w.marketResearchRuns !== undefined && !validateResearchRuns(w.marketResearchRuns)) throw new Error("Invalid market research runs");
  const drafts = root.interviewSnapshots ?? {};
  if (!object(drafts) || !Object.values(drafts).every(x => object(x) &&
      (x.answers === undefined || strings(x.answers)) && (x.currentIndex === undefined || integer(x.currentIndex)) &&
      (x.user_inputs === undefined || (object(x.user_inputs) && Object.values(x.user_inputs).every(v => typeof v === "string"))))) throw new Error("Invalid interview draft");
  return { schema_version: 1, workspace: w as unknown as ReportV2Workspace, currentStep: step as Step, interviewSnapshots: drafts as Snapshot["interviewSnapshots"] };
}
export function parsePersistedSnapshot(raw: string): Snapshot {
  const stored: unknown = JSON.parse(raw);
  if (!object(stored) || stored.version !== 1 || !object(stored.state)) {
    throw new Error("Unsupported saved workspace");
  }
  const state = stored.state;
  return parseSnapshot(JSON.stringify({ schema_version: 1, workspace: state.reportV2,
    currentStep: state.currentStep, interviewSnapshots: state.interviewSnapshots }));
}

export function persistedValue(snapshot: Snapshot): string {
  return JSON.stringify({ version: 1, state: { reportV2: snapshot.workspace,
    currentStep: snapshot.currentStep, interviewSnapshots: snapshot.interviewSnapshots } });
}
export function activeSnapshot(store: Pick<BrandStore, "reportV2"|"currentStep"|"interviewSnapshots">): Snapshot {
  return parseSnapshot(JSON.stringify({schema_version:1, workspace:store.reportV2, currentStep:store.currentStep, interviewSnapshots:store.interviewSnapshots}));
}
export function archive(storage: Storage, snapshot: Snapshot, id: string): string {
  const key = ARCHIVE_PREFIX + id;
  if (storage.getItem(key) !== null) throw new Error("Archive already exists");
  const raw = JSON.stringify(snapshot);
  parseSnapshot(raw);
  storage.setItem(key, raw);
  if (storage.getItem(key) !== raw) throw new Error("Archive verification failed");
  return key;
}
export function restore(storage: Storage, snapshot: Snapshot, expectedActive: string | null, backupId: string) {
  const safe = parseSnapshot(JSON.stringify(snapshot));
  return withWorkspaceLock(() => {
    if (storage.getItem(ACTIVE_KEY) !== expectedActive) throw new Error("Workspace changed in another tab; reload before restoring");
    if (expectedActive !== null) {
      archive(storage, parsePersistedSnapshot(expectedActive), backupId);
    }
    if (storage.getItem(ACTIVE_KEY) !== expectedActive) throw new Error("Workspace changed during backup; reload before restoring");
    storage.setItem(ACTIVE_KEY, persistedValue(safe));
  });
}
export function listArchives(storage: Storage): Array<{key:string; name:string}> {
  const result: Array<{key:string; name:string}> = [];
  for (let i=0;i<storage.length;i++) {
    const key=storage.key(i);
    if (!key?.startsWith(ARCHIVE_PREFIX)) continue;
    try { const snap=parseSnapshot(storage.getItem(key)!); result.push({key,name:snap.workspace.brand.brand_name || "이름 없는 브랜드"}); }
    catch { result.push({key,name:"손상된 백업 (보존됨)"}); }
  }
  return result.sort((a,b)=>b.key.localeCompare(a.key));
}
