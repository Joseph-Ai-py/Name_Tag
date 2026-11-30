import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { WorkspaceTools } from "../WorkspaceTools";
import { generateFieldCandidate } from "../../api/client";
import { useBrandStore } from "../../store/brandStore";

vi.mock("../../api/client", () => ({ generateFieldCandidate: vi.fn() }));

it("requests only the chosen field and applies the proposed text after confirmation", async () => {
  const state = { ...useBrandStore.getState().reportV2, pages: {
    "00": { page_id: "00", title: "표지", status: "complete", data: { key_sentence: "원문", industry: "보존" } },
  }};
  const update = vi.fn();
  vi.mocked(generateFieldCandidate).mockResolvedValue({value: "후보"});
  render(<WorkspaceTools state={state} pageIds={["00"]} disabled={false} onUpdate={update} dependentIds={() => []} />);
  fireEvent.click(screen.getByText("필드 편집 · 조사 근거 승인"));
  fireEvent.change(screen.getByLabelText("편집 페이지"), {target: {value: "00"}});
  fireEvent.change(screen.getByLabelText("편집 필드"), {target: {value: JSON.stringify(["key_sentence"])}});
  fireEvent.change(screen.getByLabelText("수정할 값"), {target: {value: "초안"}});
  fireEvent.click(screen.getByRole("button", {name: "AI 후보 생성"}));
  await waitFor(() => expect(screen.getByText("후보")).toBeTruthy());
  expect(generateFieldCandidate).toHaveBeenCalledWith("00", {brand_name: "", field: "key_sentence", current_value: "원문", draft: "초안"});
  expect(update).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", {name: "후보 선택 적용"}));
  expect(update.mock.calls[0][0](state).pages["00"].data).toEqual({key_sentence: "후보", industry: "보존"});
});
