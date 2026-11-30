import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

test.beforeEach(async ({ context }) => {
  await context.route("**/api/report-v2/meta", route => route.fulfill({ json: { page_order: [], page_specs: {}, interviews: {} } }));
  await context.route("**/api/report-v2/plan", route => route.fulfill({ json: { ready_page_ids: [], ready_interview_ids: [] } }));
});

test("an older tab can download its draft without replacing the newer save", async ({ context, page }) => {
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

test("simultaneous edits wait on one lock and only one tab commits", async ({ context, page }) => {
  await page.goto("/generate");
  const other = await context.newPage();
  await other.goto("/generate");
  const firstStep = page.getByRole("button", { name: "02 사업·포지셔닝 단계로 이동" });
  const secondStep = other.getByRole("button", { name: "03 고객·가치 단계로 이동" });
  await expect(firstStep).toBeVisible();
  await expect(secondStep).toBeVisible();
  await page.evaluate(() => new Promise<void>(ready => {
    void navigator.locks.request("nametag-v1-workspace:write", () => new Promise<void>(release => {
      window.addEventListener("test-release-lock", () => release(), { once: true });
      ready();
    }));
  }));
  const read = () => page.evaluate(() => localStorage.getItem("nametag-v1-workspace"));
  const before = await read();
  await firstStep.click();
  await secondStep.click();
  expect(await read()).toBe(before);
  await page.evaluate(() => window.dispatchEvent(new Event("test-release-lock")));
  await expect(other.getByRole("alert")).toContainText("다른 탭");
  expect(JSON.parse((await read())!).state.currentStep).toBe(1);
});
