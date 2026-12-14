import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ReportPageCards } from "../ReportPageCards";

describe("Report page body emphasis", () => {
  it("renders **bold** keywords as strong text without showing markdown markers", () => {
    render(<ReportPageCards
      pages={{
        "02": {
          page_id: "02",
          title: "Brand Foundation",
          status: "complete",
          data: { brand_essence: "고객의 **시간 절약**을 돕습니다." },
          evidence_type: "ai_estimate",
          confidence: "medium",
        },
      }}
      pageIds={["02"]}
      onRegenerate={() => undefined}
    />);

    const emphasized = screen.getByText("시간 절약");
    expect(emphasized.tagName).toBe("STRONG");
    expect(screen.getByText(/고객의/).textContent).not.toContain("**");
  });
});

it("displays each populated comparison row and the section citation", async () => {
  const { readFileSync } = await import("node:fs");
  const { resolve } = await import("node:path");
  const fixture = JSON.parse(readFileSync(resolve(process.cwd(), "../work/nametag_25_report.json"), "utf8"));
  const page = { ...fixture.pages["09"], source_ids: ["QA-PERSONA-09"] };
  render(<ReportPageCards pages={{ "09": page }} pageIds={["09"]} onRegenerate={() => undefined} />);
  for (const row of page.data.comparison) {
    expect(screen.getByText(row.segment_label)).toBeTruthy();
  }
  expect(screen.getByText(/QA-PERSONA-09/)).toBeTruthy();
});
