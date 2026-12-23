import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveUnit } from "../src/model.ts";

const cases = [
  // model_id, serial_number, family, side, side known, model
  ["S7 SW RER", "800140-000000", "upright", "right", true, "S7 SW RER"],
  ["S7 REL", null, "upright", "left", true, "S7 REL"],
  ["", "800140-000000", "upright", "right", true, "S7 SW RER"],
  ["", "800141-000000", "upright", "left", true, "S7 SW REL"],
  ["CL4 REL", null, "ceiling", "left", true, "CL4 REL"],
  ["KS3 RER", null, "kitchen", "right", true, "KS3 RER"],
  ["L6 SW", null, "attic", "right", false, "L6 SW"],
  ["WH4 XL", null, "heatpump", "right", true, "WH4 XL"],
  ["", "899999-000000", "neutral", "right", true, "899999"],
  [null, null, "neutral", "right", true, ""],
] as const;

for (const [model_id, serial_number, family, side, sideKnown, model] of cases) {
  test(`model "${model_id}" with serial number ${serial_number} is ${family}, ${side}`, () => {
    assert.deepEqual(resolveUnit({ model_id, serial_number }), { family, side, sideKnown, model });
  });
}

test("the orientation option overrides the side from the model", () => {
  const unit = resolveUnit({ model_id: "S7 SW RER" }, "left");
  assert.equal(unit.side, "left");
  assert.equal(unit.sideKnown, true);
});

test("the orientation option settles the side of a unit that can be mounted either way", () => {
  assert.deepEqual(resolveUnit({ model_id: "L6 SW" }, "left"), {
    family: "attic",
    side: "left",
    sideKnown: true,
    model: "L6 SW",
  });
});

test("a cleared choice of the side means automatic", () => {
  for (const empty of ["", null] as unknown as undefined[]) {
    assert.equal(resolveUnit({ model_id: "S7 SW REL" }, empty).side, "left");
  }
});
