import { create } from "zustand";

// Keep save feedback outside the persisted store so reporting a failure never retries it.
export const useWorkspaceSaveStatus = create(() => ({ failed: false }));

export const workspaceStorage = {
  getItem: (key: string) => localStorage.getItem(key),
  removeItem: (key: string) => localStorage.removeItem(key),
  setItem(key: string, value: string) {
    try {
      localStorage.setItem(key, value);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "QuotaExceededError")) throw error;
      useWorkspaceSaveStatus.setState({ failed: true });
      return;
    }
    if (useWorkspaceSaveStatus.getState().failed) useWorkspaceSaveStatus.setState({ failed: false });
  },
};
