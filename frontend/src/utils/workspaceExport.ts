import { useBrandStore, type ReportV2Workspace } from "../store/brandStore";
const base = (import.meta.env.VITE_API_URL || "/api").replace(/\/$/, "");
function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function saveWorkspaceDraft(workspace: ReportV2Workspace, currentStep: number) {
  download(new Blob([JSON.stringify({ schema_version: 1, workspace, currentStep, interviewSnapshots: useBrandStore.getState().interviewSnapshots }, null, 2)], { type: "application/json" }), "nametag-draft-r" + (workspace.revision ?? 0) + ".json");
}
export async function exportWorkspaceBundle(workspace: ReportV2Workspace, currentStep: number) {
  const snapshot = JSON.parse(JSON.stringify(workspace)) as ReportV2Workspace;
  const response = await fetch(base + "/pdf/workspace-bundle", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ workspace: snapshot, current_step: currentStep }),
  });
  if (!response.ok) throw new Error(await response.text());
  download(await response.blob(), "nametag-r" + (snapshot.revision ?? 0) + ".zip");
}
