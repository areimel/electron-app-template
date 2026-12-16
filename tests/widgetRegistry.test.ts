import { describe, expect, it } from "vitest";
import { WIDGET_IDS } from "../shared/widgets";
import { WIDGET_COMPONENTS } from "../renderer/widget/registry";

describe("widget registry", () => {
  it("has one component for every widget id, and no others", () => {
    expect(Object.keys(WIDGET_COMPONENTS).sort()).toEqual([...WIDGET_IDS].sort());
    for (const id of WIDGET_IDS) expect(WIDGET_COMPONENTS[id]).toBeTruthy();
  });
});
