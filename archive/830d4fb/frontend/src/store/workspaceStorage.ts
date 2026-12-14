import { create } from "zustand";

import { withWorkspaceLock } from "../utils/workspaceLock";

import { parsePersistedSnapshot, persistedValue } from "../utils/workspaceLibrary";

type SaveFailure = "quota" | "conflict" | "unavailable" | "unreadable" | null;

// Save feedback must not itself trigger persistence.
export const useWorkspaceSaveStatus = create<{ failure: SaveFailure }>(() => ({ failure: null }));
let pendingWrites = 0;
function warnBeforeUnload(event: BeforeUnloadEvent) {
  event.preventDefault();
  event.returnValue = "";
}

function scheduleWrite(write: () => void) {
  const result = withWorkspaceLock(write);
  if (!result) return;
  if (++pendingWrites === 1) window.addEventListener("beforeunload", warnBeforeUnload);
  return result.catch(() => report("unavailable")).finally(() => {
    if (--pendingWrites === 0) window.removeEventListener("beforeunload", warnBeforeUnload);
  });
}
let readable = true;
let lastRead: string | null | undefined;

function report(failure: SaveFailure) {
  if (useWorkspaceSaveStatus.getState().failure !== failure) {
    useWorkspaceSaveStatus.setState({ failure });
  }
}

export const workspaceStorage = {
  getItem(key: string) {
    lastRead = localStorage.getItem(key);
    try {
      const value = lastRead === null ? null : persistedValue(parsePersistedSnapshot(lastRead));
      readable = true;
      report(null);
      return value;
    } catch {
      readable = false;
      report("unreadable");
      return null;
    }
  },
  removeItem(key: string) {
    return scheduleWrite(() => {
      if (!readable) return;
      if (localStorage.getItem(key) !== lastRead) {
        report("conflict");
        return;
      }
      localStorage.removeItem(key);
      lastRead = null;
      report(null);
    });
  },
  setItem(key: string, value: string) {
    return scheduleWrite(() => {
      if (!readable) return;
      if (localStorage.getItem(key) !== lastRead) {
        report("conflict");
        return;
      }
      try {
        localStorage.setItem(key, value);
      } catch (error) {
        report(error instanceof DOMException && error.name === "QuotaExceededError" ? "quota" : "unavailable");
        return;
      }
      lastRead = value;
      report(null);
    });
  },
};
