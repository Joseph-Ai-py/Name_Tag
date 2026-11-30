// @vitest-environment node
import { expect, it } from "vitest";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { addLocalDraft } from "./workspaceExport";
import { parseSnapshot } from "./workspaceLibrary";
import { useBrandStore } from "../store/brandStore";

it("adds an importable local draft and preserves every publication file byte-for-byte", async () => {
  const report = { schema_version: 1, current_step: 3, workspace: useBrandStore.getState().reportV2 };
  const publication = {
    "report.json": strToU8(JSON.stringify(report)),
    "report.pdf": strToU8("synthetic PDF bytes"),
    "manifest.json": strToU8('{"revision":0}'),
  };
  const drafts = { market: { currentIndex: 1, answers: ["로컬 임시 답변"] } };
  const original = new Blob([new Uint8Array(zipSync(publication))]);
  const result = await addLocalDraft(original, drafts);
  const files = unzipSync(new Uint8Array(await result.arrayBuffer()));
  for (const [name, bytes] of Object.entries(publication)) expect(files[name]).toEqual(bytes);
  const recovered = parseSnapshot(strFromU8(files["workspace-draft.json"]));
  expect(recovered.currentStep).toBe(3);
  expect(recovered.interviewSnapshots).toEqual(drafts);
});
