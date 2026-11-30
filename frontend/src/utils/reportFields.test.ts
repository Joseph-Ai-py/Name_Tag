import { expect, it } from "vitest";
import { editableFields, replaceField } from "./reportFields";

it("edits an array member without mutating identifiers, other entries or literal dotted keys", () => {
  const data = { personas: [{persona_id: "A", "a.b": "first"}, {persona_id: "B", "a.b": "second"}] };
  const fields = editableFields(data);
  expect(fields.map(item => item.path)).toEqual([["personas", 0, "a.b"], ["personas", 1, "a.b"]]);
  const copy = replaceField(data, fields[1].path, "edited");
  expect(copy.personas).toEqual([data.personas[0], {persona_id: "B", "a.b": "edited"}]);
  expect(data.personas[1]["a.b"]).toBe("second");
});
