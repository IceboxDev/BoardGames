import { describe, expect, it } from "vitest";
import { inModuleOrder } from "./dnd-import";

describe("inModuleOrder", () => {
  it("accepts ascending parts and areas", () => {
    expect(
      inModuleOrder(["Part 1: Arrival", "Part 2: Trouble", "Area 1: Gate", "Area 2: Hall"]),
    ).toBe(true);
  });
  it("lets a second map number its areas from 1 again", () => {
    expect(inModuleOrder(["Area 1: Entry", "Area 6: Wagon", "Area 1: Hall", "Area 4: Wall"])).toBe(
      true,
    );
  });
  it("keeps differently labelled maps apart", () => {
    expect(
      inModuleOrder(["Dockside Area 1", "Dockside Area 6", "Old Ruins Area 1", "Old Ruins Area 4"]),
    ).toBe(true);
  });
  it("rejects parts or areas out of order", () => {
    expect(inModuleOrder(["Part 2", "Part 1"])).toBe(false);
    expect(inModuleOrder(["Area 1", "Area 3", "Area 2"])).toBe(false);
  });
});
