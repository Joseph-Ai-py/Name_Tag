import { useBrandStore, type BrandStore, type ReportV2Workspace } from "../store/brandStore";
import { createApiRequestError } from "../api/client";
const base = (import.meta.env.VITE_API_URL || "/api").replace(/\/$/, "");
function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function downloadStoredWorkspace(raw: string) {
  download(new Blob([raw], { type: "application/octet-stream" }), "nametag-original-backup.txt");
}
export function saveWorkspaceDraft(workspace: ReportV2Workspace, currentStep: number) {
  download(new Blob([JSON.stringify({ schema_version: 1, workspace, currentStep, interviewSnapshots: useBrandStore.getState().interviewSnapshots }, null, 2)], { type: "application/json" }), "nametag-draft-r" + (workspace.revision ?? 0) + ".json");
}
export async function exportWorkspaceBundle(workspace: ReportV2Workspace, currentStep: number, includeDrafts = false) {
  const drafts = includeDrafts ? structuredClone(useBrandStore.getState().interviewSnapshots) : null;
  const snapshot = JSON.parse(JSON.stringify(workspace)) as ReportV2Workspace;
  // Unapproved discovery is local working material, not publication evidence.
  delete snapshot.marketResearchRuns;
  const response = await fetch(base + "/pdf/workspace-bundle", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ workspace: snapshot, current_step: currentStep }),
  });
  if (!response.ok) throw createApiRequestError("/pdf/workspace-bundle", response.status);
  let bundle = await response.blob();
  if (drafts && Object.keys(drafts).length) {
    bundle = await addLocalDraft(bundle, drafts);
  }
  download(bundle, "nametag-r" + (snapshot.revision ?? 0) + ".zip");
}

export async function addLocalDraft(bundle: Blob, drafts: BrandStore["interviewSnapshots"]) {
  const { unzipSync, zipSync, strFromU8, strToU8 } = await import("fflate");
  const entries = unzipSync(new Uint8Array(await bundle.arrayBuffer()));
  const published = JSON.parse(strFromU8(entries["report.json"]));
  entries["workspace-draft.json"] = strToU8(JSON.stringify({ ...published, interviewSnapshots: drafts }));
  // The PDF and publication JSON are already compressed or small. Avoid recompressing the PDF.
  const bytes = zipSync(entries, { level: 0 });
  return new Blob([new Uint8Array(bytes)], { type: "application/zip" });
}
