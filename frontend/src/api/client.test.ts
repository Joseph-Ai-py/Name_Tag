import { afterEach, describe, expect, it, vi } from "vitest";
import { createApiRequestError, generateReportV2Page } from "./client";

describe("report API logging", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("does not log report request data or server error details", async () => {
    const secret = "private-brand-interview-content";
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({
        detail: { code: "authentication_failed", retryable: false, message: secret },
      }),
    }));

    let message = "";
    try {
      await generateReportV2Page("08", { interview: secret });
    } catch (reason) {
      message = String(reason);
    }

    expect(message).toContain("보고서 08 페이지 생성 실패");
    expect(message).toContain("인증 설정");
    expect(message).not.toContain(secret);
    expect(JSON.stringify([...log.mock.calls, ...error.mock.calls])).not.toContain(secret);
  });

  it.each([
    [400, "요청 형식", false],
    [403, "권한 설정", false],
    [404, "모델 또는 경로 설정", false],
    [429, "사용량 제한", true],
    [504, "시간 초과", true],
  ])("classifies HTTP %s failures as %s", (status, category, retryable) => {
    const failure = createApiRequestError("/report-v2/market-research/plan", status);

    expect(failure.category).toBe(category);
    expect(failure.retryable).toBe(retryable);
    expect(failure.message).toContain("기존 화면 데이터는 보존됩니다.");
  });
});
