import { create } from "zustand";

type SaveFailure = "quota" | "conflict" | null;

// Save feedback must not itself trigger persistence.
export const useWorkspaceSaveStatus = create<{ failure: SaveFailure }>(() => ({ failure: null }));
let lastRead: string | null | undefined;

function report(failure: SaveFailure) {
  if (useWorkspaceSaveStatus.getState().failure !== failure) {
    useWorkspaceSaveStatus.setState({ failure });
  }
}

export const workspaceStorage = {
  getItem(key: string) {
    lastRead = localStorage.getItem(key);
    return lastRead;
  },
  removeItem(key: string) {
    if (localStorage.getItem(key) !== lastRead) {
      report("conflict");
      return;
    }
    localStorage.removeItem(key);
    lastRead = null;
    report(null);
  },
  setItem(key: string, value: string) {
    if (localStorage.getItem(key) !== lastRead) {
      report("conflict");
      return;
    }
    try {
      localStorage.setItem(key, value);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "QuotaExceededError")) throw error;
      report("quota");
      return;
    }
    lastRead = value;
    report(null);
  },
};
