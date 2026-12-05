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

it("does not present stale section 10 coordinates as verified values", () => {
  const factors = Object.fromEntries([..."SFIAPGDC"].map(key => [key, {score: 0, reasoning: "Synthetic QA"}]));
  const stale = {x: 99, y: 99, quadrant: "high_problem_high_fit"};
  const data = {
    value_fit_inputs: {P1: factors, P4: {...factors, G: {score: null, reasoning: "Unmeasured"}}},
    computed_coordinates: {P1: stale, P4: stale},
    persona_vpcs: [{persona_id: "P1", computed_coordinates: stale}, {persona_id: "P4", computed_coordinates: stale}],
  };
  render(<ReportPageCards pages={{"10": {page_id: "10", title: "Value Proposition", status: "insufficient_data", data, confidence: "low"}}} pageIds={["10"]} onRegenerate={() => undefined} />);
  expect(screen.queryAllByText("99")).toHaveLength(0);
  expect(screen.getByText(/좌표 검증 필요/)).toBeTruthy();
  expect(screen.getAllByText("0").length).toBeGreaterThan(0);
  expect(screen.getByText("Unmeasured")).toBeTruthy();
  expect(data.computed_coordinates.P4.x).toBe(99);
});
