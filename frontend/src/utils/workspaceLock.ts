// All writers of the active workspace share this origin-scoped lock.
export function withWorkspaceLock<T>(write: () => T): Promise<T> | T {
  if (typeof navigator !== "undefined" && navigator.locks) {
    return navigator.locks.request("nametag-v1-workspace:write", write);
  }
  return write();
}
