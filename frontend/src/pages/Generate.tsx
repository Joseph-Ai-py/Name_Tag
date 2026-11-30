import { useWorkspaceSaveStatus } from "../store/workspaceStorage";
import { ACTIVE_KEY } from "../utils/workspaceLibrary";
import { downloadStoredWorkspace, saveWorkspaceDraft } from "../utils/workspaceExport";
import { Header } from "../components/Layout/Header";
import { Footer } from "../components/Layout/Footer";
import { ProgressBar } from "../components/Wizard/ProgressBar";
import { SectionO } from "./SectionO";
import { SectionA } from "./SectionA";
import { SectionB } from "./SectionB";
import { SectionC } from "./SectionC";
import { SectionDE } from "./SectionDE";
import { Preview } from "./Preview";
import { useBrandStore } from "../store/brandStore";
import { WorkspaceLibrary } from "../components/WorkspaceLibrary";

const steps = [
  { label: "01", title: "브랜드 기초" },
  { label: "02", title: "사업·포지셔닝" },
  { label: "03", title: "고객·가치" },
  { label: "04", title: "시장·사업 모델" },
  { label: "05", title: "시각 정체성" },
  { label: "06", title: "검토·PDF" },
];
const stepPageIds = [
  ["00", "02", "03", "04"],
  ["05", "06"],
  ["07", "08", "09", "10", "18"],
  ["11", "12", "13", "14", "15", "16", "17", "23", "24"],
  ["19", "20", "21", "22"],
  ["01"],
];

export function Generate() {
  const currentStep = useBrandStore((state) => state.currentStep);
  const setCurrentStep = useBrandStore((state) => state.setCurrentStep);
  const report = useBrandStore((state) => state.reportV2);
  const saveFailure = useWorkspaceSaveStatus(state => state.failure);
  const stepDetails = stepPageIds.map((pageIds) => {
    const count = pageIds.filter((pageId) => report.pages[pageId]).length;
    return count ? `${count}페이지 저장` : "";
  });
  const page = [
    <SectionO key="o" />,
    <SectionA key="a" />,
    <SectionB key="b" />,
    <SectionC key="c" />,
    <SectionDE key="de" />,
    <Preview key="preview" />,
  ][currentStep];

  return (
    <div className="min-h-screen bg-gradient-light-bg text-light-text dark:bg-gradient-dark-bg dark:text-dark-text">
      <Header />
      <main className="mx-auto w-full max-w-6xl px-4 py-8 md:px-6">
        <div className="space-y-6">
          {saveFailure && <div role="alert" className="rounded-xl border p-4">
            <p>{saveFailure === "conflict" ? "다른 탭에서 저장본을 변경했습니다. 이 탭의 편집 내용은 자동 저장되지 않았습니다." : saveFailure === "unreadable" ? "기존 저장본을 읽을 수 없어 자동저장을 중지했습니다. 기존 원본과 현재 편집본을 각각 내려받을 수 있습니다." : saveFailure === "unavailable" ? "브라우저에 접근할 수 없어 변경 내용을 저장하지 못했습니다." : "브라우저 저장 공간이 가득 차 최근 편집 내용을 저장하지 못했습니다."} 새로고침하거나 복원하기 전에 현재 작업을 내려받으세요.</p>
            {saveFailure === "unreadable" && <button type="button" className="btn-secondary px-3 py-2" onClick={() => {
              const raw = localStorage.getItem(ACTIVE_KEY);
              if (raw !== null) downloadStoredWorkspace(raw);
            }}>기존 저장 원본 내려받기</button>}
            <button type="button" className="btn-secondary px-3 py-2" onClick={() => saveWorkspaceDraft(report, currentStep)}>현재 작업 JSON 내려받기</button>
          </div>}
          <WorkspaceLibrary />
          <ProgressBar currentStep={currentStep} steps={steps} stepDetails={stepDetails} onStepChange={setCurrentStep} />
          {page}
          <div className="flex justify-between gap-3 rounded-2xl border border-stone-200 bg-white/80 p-4">
            <button type="button" className="btn-secondary px-4 py-2" disabled={currentStep === 0} onClick={() => setCurrentStep((currentStep - 1) as 0 | 1 | 2 | 3 | 4 | 5)}>이전 단계</button>
            <p className="self-center text-xs text-stone-500">{currentStep + 1} / {steps.length} · {saveFailure ? "최근 변경 미저장" : "이 브라우저에 작업 내용이 저장됩니다"}</p>
            <button type="button" className="btn-primary px-4 py-2" disabled={currentStep === 5} onClick={() => setCurrentStep((currentStep + 1) as 0 | 1 | 2 | 3 | 4 | 5)}>다음 단계</button>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
