import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("an older tab can download its draft without replacing the newer save", async ({ context, page }) => {
  await context.route("**/api/report-v2/meta", route => route.fulfill({ json: { page_order: [], page_specs: {}, interviews: {} } }));
  await context.route("**/api/report-v2/plan", route => route.fulfill({ json: { ready_page_ids: [], ready_interview_ids: [] } }));
  await page.goto("/generate");
  const stale = await context.newPage();
  await stale.goto("/generate");
  await expect(stale.getByRole("button", { name: "다음 단계", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "다음 단계", exact: true }).click();
  await page.getByRole("button", { name: "다음 단계", exact: true }).click();
  await stale.getByRole("button", { name: "다음 단계", exact: true }).click();
  await expect(stale.getByRole("alert")).toContainText("다른 탭");
  const downloading = stale.waitForEvent("download");
  await stale.getByRole("button", { name: "현재 작업 JSON 내려받기" }).click();
  const download = await downloading;
  const draft = JSON.parse(await readFile((await download.path())!, "utf8"));
  expect(draft.currentStep).toBe(1);
  await stale.reload();
  await expect(stale.getByText(/3 \/ 6 ·/)).toBeVisible();
  await expect(stale.getByRole("alert")).toHaveCount(0);
});
