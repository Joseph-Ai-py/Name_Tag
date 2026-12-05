// 💡 [수정 3] 이중 슬래시 방지: 환경변수 끝에 '/'가 있으면 제거
const BASE_URL = (import.meta.env.VITE_API_URL || "/api").replace(/\/$/, "");

// 디버깅 로거
export const apiLogger = {
  info: (message: string, _data?: unknown) => {
    console.log(`[NameTag API] ${message}`);
  },
  error: (message: string, _error?: unknown) => {
    console.error(`[NameTag API ERROR] ${message}`);
  },
  timing: (endpoint: string, startTime: number) => {
    const duration = performance.now() - startTime;
    console.log(`[NameTag API] ${endpoint} took ${duration.toFixed(2)}ms`);
  },
};

type ApiFailureCategory =
  | "요청 형식"
  | "인증 설정"
  | "권한 설정"
  | "모델 또는 경로 설정"
  | "사용량 제한"
  | "시간 초과"
  | "외부 서비스"
  | "응답 오류"
  | "네트워크"
  | "응답 형식"
  | "서버 오류";

export class ApiRequestError extends Error {
  constructor(
    readonly operation: string,
    readonly status: number,
    readonly code: string,
    readonly category: ApiFailureCategory,
    readonly retryable: boolean,
    action: string,
  ) {
    const retryNotice = retryable
      ? "재시도 가능합니다. 입력을 바꾸지 않고 다시 시도한다면 잠시 후 한 번만 실행해 주세요."
      : "자동 재시도하지 않았습니다. 원인을 수정한 뒤 다시 실행해 주세요.";
    super(`${operation} 실패 (${category}${status ? `, HTTP ${status}` : ""}). ${action} 기존 화면 데이터는 보존됩니다. ${retryNotice}`);
    this.name = "ApiRequestError";
  }
}

const GEMINI_ERROR_ACTIONS: Record<string, { category: ApiFailureCategory; action: string }> = {
  invalid_request: { category: "요청 형식", action: "요청 내용과 JSON 스키마를 확인해 주세요." },
  authentication_failed: { category: "인증 설정", action: "관리자에게 AI API 인증 설정을 확인해 달라고 요청하세요." },
  permission_denied: { category: "권한 설정", action: "관리자에게 API 권한과 모델 접근 권한을 확인해 달라고 요청하세요." },
  resource_not_found: { category: "모델 또는 경로 설정", action: "관리자에게 Gemini 모델 이름과 API 경로 설정을 확인해 달라고 요청하세요." },
  rate_limited: { category: "사용량 제한", action: "잠시 기다린 뒤 다시 시도하거나 API 사용량과 할당량을 확인해 주세요." },
  timeout: { category: "시간 초과", action: "연결 상태를 확인하고 잠시 후 다시 시도해 주세요." },
  provider_unavailable: { category: "외부 서비스", action: "외부 AI 서비스 상태를 확인하고 잠시 후 다시 시도해 주세요." },
  connection_error: { category: "네트워크", action: "서버 연결 상태를 확인하고 다시 시도해 주세요." },
  invalid_response: { category: "응답 형식", action: "AI 응답을 JSON 데이터로 처리하지 못했습니다. 다시 시도해 주세요." },
  market_plan_failed: { category: "응답 오류", action: "조사 범위와 요청 내용을 확인한 뒤 다시 시도해 주세요." },
};

function operationLabel(endpoint: string): string {
  const fieldPage = endpoint.match(/^\/report-v2\/pages\/(0[0-9]|1[0-9]|2[0-4])\/field-candidate$/)?.[1];
  if (fieldPage) return `보고서 ${fieldPage} 필드 후보 생성`;
  const page = endpoint.match(/^\/report-v2\/pages\/(0[0-9]|1[0-9]|2[0-4])(?:\/|$)/)?.[1];
  if (page) return `보고서 ${page} 페이지 생성`;
  if (endpoint === "/report-v2/market-research/plan") return "AI 시장조사 계획 생성";
  if (endpoint === "/report-v2/market-research/collect") return "시장 자료 검색";
  if (endpoint === "/report-v2/market-research/evidence") return "시장 근거 추출";
  if (endpoint === "/report-v2/market-research/review") return "시장 근거 검수";
  if (endpoint === "/report-v2/quick-research") return "외부 자료 검색";
  if (endpoint.includes("/interviews/")) return "AI 인터뷰 생성";
  if (endpoint === "/pdf/workspace-bundle" || endpoint === "/pdf/generate-v2") return "보고서 PDF·JSON 내보내기";
  return "요청";
}

export function createApiRequestError(
  endpoint: string,
  status: number,
  serverCode?: unknown,
  serverRetryable?: unknown,
): ApiRequestError {
  const operation = operationLabel(endpoint);
  if (typeof serverCode === "string" && Object.prototype.hasOwnProperty.call(GEMINI_ERROR_ACTIONS, serverCode)) {
    const mapped = GEMINI_ERROR_ACTIONS[serverCode];
    const retryable = typeof serverRetryable === "boolean"
      ? serverRetryable
      : ["rate_limited", "timeout", "provider_unavailable", "connection_error"].includes(serverCode);
    return new ApiRequestError(operation, status, serverCode, mapped.category, retryable, mapped.action);
  }
  if (status === 400) return new ApiRequestError(operation, status, "invalid_request", "요청 형식", false, "필수 입력과 데이터 형식을 확인한 뒤 수정해 주세요.");
  if (status === 401) return new ApiRequestError(operation, status, "authentication_failed", "인증 설정", false, "관리자에게 AI API 인증 설정을 확인해 달라고 요청하세요.");
  if (status === 403) return new ApiRequestError(operation, status, "permission_denied", "권한 설정", false, "관리자에게 API 권한과 모델 접근 권한을 확인해 달라고 요청하세요.");
  if (status === 404) return new ApiRequestError(operation, status, "resource_not_found", "모델 또는 경로 설정", false, "관리자에게 모델 이름과 API 경로 설정을 확인해 달라고 요청하세요.");
  if (status === 408 || status === 504) return new ApiRequestError(operation, status, "timeout", "시간 초과", true, "연결 상태를 확인하고 잠시 후 다시 시도해 주세요.");
  if (status === 429) return new ApiRequestError(operation, status, "rate_limited", "사용량 제한", true, "잠시 기다린 뒤 다시 시도하거나 API 사용량과 할당량을 확인해 주세요.");
  if (status === 502 || status === 503) return new ApiRequestError(operation, status, "provider_unavailable", "외부 서비스", true, "외부 AI 서비스 상태를 확인하고 잠시 후 다시 시도해 주세요.");
  if (status === 0) return new ApiRequestError(operation, 0, "network_error", "네트워크", true, "서버 연결 상태를 확인하고 다시 시도해 주세요.");
  return new ApiRequestError(operation, status, "server_error", "서버 오류", status >= 500, "서버 상태를 확인하세요. 문제가 계속되면 관리자에게 문의해 주세요.");
}

async function apiPost(endpoint: string, body: unknown) {
  const startTime = performance.now();
  // 💡 endpoint가 '/'로 시작하지 않으면 '/'를 붙여 안전하게 결합
  const safeEndpoint = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
  apiLogger.info(`📤 POST ${safeEndpoint}`);

  try {
    const response = await fetch(`${BASE_URL}${safeEndpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      const detail = payload && typeof payload === "object" && "detail" in payload
        ? payload.detail
        : null;
      const detailObject = detail && typeof detail === "object" && !Array.isArray(detail)
        ? detail as Record<string, unknown>
        : null;
      apiLogger.error(`${safeEndpoint} - Status ${response.status}`);
      throw createApiRequestError(
        safeEndpoint,
        response.status,
        detailObject?.code,
        detailObject?.retryable,
      );
    }

    const data = await response.json();
    apiLogger.timing(safeEndpoint, startTime);
    apiLogger.info(`✅ ${safeEndpoint} success`);
    return data;
  } catch (error) {
    apiLogger.error(`${endpoint} - Network or parse error`);
    if (error instanceof ApiRequestError) throw error;
    if (error instanceof SyntaxError) throw new ApiRequestError(operationLabel(safeEndpoint), 0, "invalid_response", "응답 형식", true, "서버 응답 형식이 올바르지 않습니다. 잠시 후 다시 시도해 주세요.");
    if (error instanceof DOMException && error.name === "AbortError") throw createApiRequestError(safeEndpoint, 504);
    throw createApiRequestError(safeEndpoint, 0);
  }
}

export const getOInterview = (brandData: unknown) => {
  apiLogger.info("🎯 Section O Interview 시작", { business_type: (brandData as any).business_type, target: (brandData as any).target, vibes: (brandData as any).vibes?.length ?? 0 });
  return apiPost("/section-o/interview", { brand_data: brandData });
};

export const getOCandidates = (brandData: unknown, interviewData: string) => {
  apiLogger.info("🎯 Section O Candidates 생성", { interviewLength: interviewData.length });
  return apiPost("/section-o/candidates", { brand_data: brandData, interview_data: interviewData });
};

export const getAInterview = (brandInfo: unknown) => {
  apiLogger.info("🎯 Section A Interview 시작", { brandName: (brandInfo as any)?.brand_name });
  return apiPost("/section-a/interview", { brand_info: brandInfo });
};

export const generateSectionA = (brandInfo: unknown, interviewDataA: string) => {
  apiLogger.info("🎯 Section A 데이터 생성", { brandName: (brandInfo as any)?.brand_name, interviewLength: interviewDataA.length });
  return apiPost("/section-a/generate", { brand_info: brandInfo, interview_data_a: interviewDataA });
};

export const regenerateSectionAField = (brandInfo: unknown, context: unknown, target: string) => {
  apiLogger.info("🎯 Section A Re-generate field", { brandName: (brandInfo as any)?.brand_name, target });
  return apiPost("/section-a/re-generate", { brand_info: brandInfo, context, target });
};

export const regenerateSectionBField = (brandInfo: unknown, context: unknown, target: string) => {
  apiLogger.info("🎯 Section B Re-generate field", { brandName: (brandInfo as any)?.brand_name, target });
  return apiPost("/section-b/re-generate", { brand_info: brandInfo, context, target });
};

export const regenerateSectionCField = (brandInfo: unknown, context: unknown, target: string) => {
  apiLogger.info("🎯 Section C Re-generate field", { brandName: (brandInfo as any)?.brand_name, target });
  return apiPost("/section-c/re-generate", { brand_info: brandInfo, context, target });
};

export const regenerateSectionDEField = (brandInfo: unknown, context: unknown, target: string) => {
  apiLogger.info("🎯 Section DE Re-generate field", { brandName: (brandInfo as any)?.brand_name, target });
  return apiPost("/section-de/re-generate", { brand_info: brandInfo, context, target });
};

export const regenerateSectionOField = (brandData: unknown, context: unknown, target: string) => {
  apiLogger.info("🎯 Section O Re-generate field", { brandName: (brandData as any)?.brand_name, target });
  return apiPost("/section-o/re-generate", { brand_data: brandData, context, target });
};

export const getBInterview = (brandInfo: unknown) => {
  apiLogger.info("🎯 Section B Interview 시작", { brandName: (brandInfo as any)?.brand_name });
  return apiPost("/section-b/interview", { brand_info: brandInfo });
};

export const generateSectionB = (brandInfo: unknown, interviewDataA: string, interviewDataB: string) => {
  apiLogger.info("🎯 Section B 데이터 생성", { brandName: (brandInfo as any)?.brand_name, interviewA: interviewDataA.length, interviewB: interviewDataB.length });
  return apiPost("/section-b/generate", {
    brand_info: brandInfo,
    interview_data_a: interviewDataA,
    interview_data_b: interviewDataB,
  });
};

export const getCInterview = (brandInfo: unknown) => {
  apiLogger.info("🎯 Section C Interview 시작", { brandName: (brandInfo as any)?.brand_name });
  return apiPost("/section-c/interview", { brand_info: brandInfo });
};

export const generateSectionC = (brandInfo: unknown, interviewDataA: string, interviewDataB: string, interviewDataC: string) => {
  apiLogger.info("🎯 Section C 데이터 생성", { brandName: (brandInfo as any)?.brand_name, interviewA: interviewDataA.length, interviewB: interviewDataB.length, interviewC: interviewDataC.length });
  return apiPost("/section-c/generate", {
    brand_info: brandInfo,
    interview_data_a: interviewDataA,
    interview_data_b: interviewDataB,
    interview_data_c: interviewDataC,
  });
};

export const getDEInterview = (brandInfo: unknown, interviewDataC: string) => {
  apiLogger.info("🎯 Section DE Interview 시작", { brandName: (brandInfo as any)?.brand_name, interviewC: interviewDataC.length });
  return apiPost("/section-de/interview", { brand_info: brandInfo, interview_data_c: interviewDataC });
};

export type ReportV2Page = {
  page_id: string;
  title: string;
  status: string;
  data: Record<string, unknown>;
  evidence_type?: string;
  source_ids?: string[];
  confidence?: string;
  validation_notes?: string[];
};

export const getReportV2Meta = () => fetch(`${BASE_URL}/report-v2/meta`).then(async (response) => {
  if (!response.ok) throw new Error("보고서 정보를 불러오지 못했습니다.");
  return response.json();
});

export const getReportV2Plan = (payload: unknown) => apiPost("/report-v2/plan", payload);

export const generateReportV2Interview = (interviewId: string, context: unknown) =>
  apiPost(`/report-v2/interviews/${encodeURIComponent(interviewId)}`, { context });

export const generateReportV2Page = (pageId: string, payload: unknown) =>
  apiPost(`/report-v2/pages/${encodeURIComponent(pageId)}`, payload);

export const generateFieldCandidate = (pageId: string, payload: {
  brand_name: string; field: string; current_value: string; draft: string;
}): Promise<{ value: string }> => apiPost(`/report-v2/pages/${encodeURIComponent(pageId)}/field-candidate`, payload);

export async function downloadReportV2Pdf(
  pages: Record<string, ReportV2Page>,
  brandName: string,
) {
  const blob = await createReportV2PdfBlob(pages, brandName);
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `nametag_${brandName}_report.pdf`;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function createReportV2PdfBlob(
  pages: Record<string, ReportV2Page>,
  brandName: string,
): Promise<Blob> {
  const response = await fetch(`${BASE_URL}/pdf/generate-v2`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pages, brand_name: brandName }),
  });
  if (!response.ok) throw createApiRequestError("/pdf/generate-v2", response.status);
  return response.blob();
}

export const generateSectionDE = (
  brandInfo: unknown,
  dataC: unknown,
  interviewDataA: string,
  interviewDataB: string,
  interviewDataC: string,
  interviewDataDE: string,
) => {
  apiLogger.info("🎯 Section DE 데이터 생성 (이미지 포함)", { 
    brandName: (brandInfo as any)?.brand_name,
    interviewA: interviewDataA.length, 
    interviewB: interviewDataB.length, 
    interviewC: interviewDataC.length,
    interviewDE: interviewDataDE.length,
  });
  return apiPost("/section-de/generate", {
    brand_info: brandInfo,
    data_c: dataC,
    interview_data_a: interviewDataA,
    interview_data_b: interviewDataB,
    interview_data_c: interviewDataC,
    interview_data_de: interviewDataDE,
  });
};

export const generateSectionDELogo = (
  brandInfo: unknown,
  dataC: unknown,
  interviewDataA: string,
  interviewDataB: string,
  interviewDataC: string,
  interviewDataDE: string,
) => {
  apiLogger.info("🎯 Section DE 로고 생성 (단독)", { brandName: (brandInfo as any)?.brand_name });
  return apiPost("/section-de/generate-logo", {
    brand_info: brandInfo,
    data_c: dataC,
    interview_data_a: interviewDataA,
    interview_data_b: interviewDataB,
    interview_data_c: interviewDataC,
    interview_data_de: interviewDataDE,
  });
};

export const generateSectionDECharacter = (
  brandInfo: unknown,
  dataC: unknown,
  interviewDataA: string,
  interviewDataB: string,
  interviewDataC: string,
  interviewDataDE: string,
) => {
  apiLogger.info("🎯 Section DE 캐릭터 생성 (단독)", { brandName: (brandInfo as any)?.brand_name });
  return apiPost("/section-de/generate-character", {
    brand_info: brandInfo,
    data_c: dataC,
    interview_data_a: interviewDataA,
    interview_data_b: interviewDataB,
    interview_data_c: interviewDataC,
    interview_data_de: interviewDataDE,
  });
};

export async function generatePDF(brandInfo: any, dataA: any, dataB: any, dataC: any, dataDE: any) {
  const startTime = performance.now();
  apiLogger.info("📄 PDF 생성 시작", {
    brandName: brandInfo.brand_name,
    hasA: Boolean(dataA),
    hasB: Boolean(dataB),
    hasC: Boolean(dataC),
    hasDE: Boolean(dataDE),
    logoPath: dataDE?.logo_path,
    charPath: dataDE?.char_path,
  });

  try {
    const response = await fetch(`${BASE_URL}/pdf/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        brand_info: brandInfo,
        data_a: dataA,
        data_b: dataB,
        data_c: dataC,
        data_de: dataDE,
      }),
    });

    if (!response.ok) {
      apiLogger.error(`PDF 생성 실패 - Status ${response.status}`);
      throw createApiRequestError("/pdf/generate", response.status);
    }

    const blob = await response.blob();
    apiLogger.info(`✅ PDF 생성 완료 (${(blob.size / 1024).toFixed(2)}KB)`, blob.type);
    apiLogger.timing("/pdf/generate", startTime);

    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `nametag_${brandInfo.brand_name}_guideline.pdf`;
    document.body.appendChild(anchor); // DOM에 붙여야 확실하게 작동하는 브라우저들 대비
    anchor.click();
    document.body.removeChild(anchor);
    
    // 💡 [수정 2] 다운로드가 시작되기도 전에 메모리에서 삭제되어버리는 버그 방지 (1초 대기 후 해제)
    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1000);

    apiLogger.info(`💾 PDF 다운로드 완료: ${anchor.download}`);
  } catch (error) {
    apiLogger.error("PDF 생성/다운로드 중 오류", error);
    throw error;
  }
}

// Explicit search only; avoid logging the user's research query.
export type QuickResearchSource = { doi: string; title: string; publisher: string; url: string; approved: false; verification: "metadata_only" };
export async function searchQuickResearch(query: string): Promise<QuickResearchSource[]> {
  const q = query.trim();
  if (q.length < 3 || q.length > 300) throw new Error("검색어는 3~300자여야 합니다.");
  const response = await fetch(`${BASE_URL}/report-v2/quick-research`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query: q }),
  });
  if (!response.ok) throw createApiRequestError("/report-v2/quick-research", response.status);
  const result = await response.json();
  if (result.provider !== "Crossref" || result.verification !== "metadata_only" ||
      !Array.isArray(result.sources) || result.sources.length > 5 ||
      !result.sources.every((s: QuickResearchSource) => s && typeof s.doi === "string" &&
        typeof s.title === "string" && typeof s.publisher === "string" && typeof s.url === "string" &&
        s.url.startsWith("https://doi.org/") && s.approved === false && s.verification === "metadata_only"))
    throw new Error("외부 검색 결과 형식이 올바르지 않습니다.");
  return result.sources;
}


export type MarketScope = {industry:string; audience:string; region:string; public_context:string; page_ids:string[]};
export type MarketQuestion = {page_id:string; field:string; question:string; query:string};
export type MarketPlan = {questions:MarketQuestion[]};
export type MarketDiscovery = {
  sources:Array<{id:string; doi:string; title:string; publisher:string; url:string; provider:string; collected_at:string; approved:false; verification:"metadata_only"}>;
  attempts:Array<MarketQuestion & {status:"failed"|"empty"|"metadata_only"; source_ids:string[]; provider:string; collected_at:string}>;
  verification:"metadata_only"; report_ready:false;
};
async function marketResearchPost<T>(path:string,body:unknown):Promise<T>{
  return apiPost(`/report-v2/market-research/${path}`, body) as Promise<T>;
}
export const createMarketResearchPlan=(scope:MarketScope,consent:boolean)=>
  marketResearchPost<MarketPlan>("plan",{scope,consent});
export const collectMarketResearch=(plan:MarketPlan,consent:boolean)=>
  marketResearchPost<MarketDiscovery>("collect",{plan,consent});


export type MarketEvidence = {
  source_id:string; doi:string; question:MarketQuestion; provider:"Crossref"; collected_at:string;
  abstract:string; abstract_sha256:string; truncated:boolean; approved:false; report_ready:false;
  status:"abstract_unavailable"|"no_relevant_finding"|"review_required";
  findings:Array<{excerpt:string; finding:string; limitation:string}>;
  review?:MarketEvidenceReview;
};
export const extractMarketEvidence=(doi:string,question:MarketQuestion,consent:boolean)=>
  marketResearchPost<MarketEvidence>("evidence",{doi,question,consent});


export type ReviewVerdict="supported"|"contradicted"|"insufficient";
export type MarketEvidenceReview={
  source_id:string;doi:string;question:MarketQuestion;abstract_sha256:string;reviewed_at:string;
  method:"ai_abstract_critique_v1";approved:false;report_ready:false;
  reviews:Array<{index:number;meaning:ReviewVerdict;units:ReviewVerdict;population:ReviewVerdict;geography:ReviewVerdict;period:ReviewVerdict;relevance:ReviewVerdict;reason:string;status:"review_supported"|"contradicted"|"insufficient";candidate:{excerpt:string;finding:string;limitation:string}}>;
};
export const reviewMarketEvidence=(e:MarketEvidence,consent:boolean)=>
  marketResearchPost<MarketEvidenceReview>("review",{doi:e.doi,question:e.question,abstract_sha256:e.abstract_sha256,candidates:e.findings,consent});
