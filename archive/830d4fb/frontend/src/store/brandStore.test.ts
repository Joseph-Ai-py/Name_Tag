import { afterEach, describe, expect, it, vi } from "vitest";
import { useBrandStore } from "./brandStore";

import { useWorkspaceSaveStatus } from "./workspaceStorage";

describe("V1 local workspace persistence", () => {
  afterEach(async () => { localStorage.clear(); await useBrandStore.persist.rehydrate(); useBrandStore.getState().reset(); });
  it.each(["{broken", '{"version":3,"state":{}}', '{"version":1,"state":{"reportV2":{}}}'])(
    "keeps unreadable or unsupported storage intact after hydration and edit", async raw => {
      localStorage.setItem("nametag-v1-workspace", raw);
      await useBrandStore.persist.rehydrate();
      useBrandStore.getState().setCurrentStep(3);
      expect(localStorage.getItem("nametag-v1-workspace")).toBe(raw);
      expect(useBrandStore.getState().currentStep).toBe(3);
      expect(useWorkspaceSaveStatus.getState().failure).toBe("unreadable");
    }
  );

  it("preserves another tab’s edit until this tab reloads the workspace", async () => {
    const key = "nametag-v1-workspace";
    useBrandStore.getState().setCurrentStep(1);
    const remote = JSON.parse(localStorage.getItem(key)!);
    remote.state.currentStep = 4;
    const latest = JSON.stringify(remote);
    localStorage.setItem(key, latest);
    useBrandStore.getState().setCurrentStep(2);
    expect(localStorage.getItem(key)).toBe(latest);
    expect(useBrandStore.getState().currentStep).toBe(2);
    expect(useWorkspaceSaveStatus.getState().failure).toBe("conflict");
    await useBrandStore.persist.rehydrate();
    expect(useBrandStore.getState().currentStep).toBe(4);
    useBrandStore.getState().setCurrentStep(5);
    expect(JSON.parse(localStorage.getItem(key)!).state.currentStep).toBe(5);
  });

  it("keeps the last save and current edits recoverable when storage is full", () => {
    const key = "nametag-v1-workspace";
    const store = useBrandStore.getState();
    store.setCurrentStep(1);
    const lastSave = localStorage.getItem(key);
    const write = vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
      throw new DOMException("Storage full", "QuotaExceededError");
    });
    try {
      store.setCurrentStep(2);
      expect(localStorage.getItem(key)).toBe(lastSave);
      expect(useBrandStore.getState().currentStep).toBe(2);
      expect(useWorkspaceSaveStatus.getState().failure).toBe("quota");
      store.saveInterviewSnapshot("draft", { answers: ["kept"] });
      const saved = JSON.parse(localStorage.getItem(key)!);
      expect(saved.state.currentStep).toBe(2);
      expect(saved.state.interviewSnapshots.draft.answers).toEqual(["kept"]);
      expect(useWorkspaceSaveStatus.getState().failure).toBeNull();
    } finally {
      write.mockRestore();
    }
  });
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
