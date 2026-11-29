import { afterEach, describe, expect, it } from "vitest";
import { useBrandStore } from "./brandStore";

describe("V1 local workspace persistence", () => {
  afterEach(() => { useBrandStore.getState().reset(); localStorage.clear(); });
  it("stores confirmed brand, revision, step, and interview draft", async () => {
    useBrandStore.getState().reset();
    useBrandStore.getState().updateReportV2(w => ({ ...w, brand: { ...w.brand, brand_name: "QA Demo" } }));
    useBrandStore.getState().setCurrentStep(3);
    useBrandStore.getState().saveInterviewSnapshot("v1:market", { answers: ["test"], currentIndex: 1 });
    const stored = JSON.parse(localStorage.getItem("nametag-v1-workspace")!);
    expect(stored.state.reportV2.brand.brand_name).toBe("QA Demo");
    expect(stored.state.reportV2.revision).toBe(1);
    expect(stored.state.currentStep).toBe(3);
    useBrandStore.setState({currentStep: 0});
    localStorage.setItem("nametag-v1-workspace", JSON.stringify(stored));
    await useBrandStore.persist.rehydrate();
    expect(useBrandStore.getState().currentStep).toBe(3);
    expect(useBrandStore.getState().interviewSnapshots["v1:market"].answers).toEqual(["test"]);
  });
});
