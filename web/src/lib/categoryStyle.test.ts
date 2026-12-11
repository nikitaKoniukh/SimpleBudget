import { describe, expect, it } from "vitest";
import { tintFor, iconFor, CATEGORY_ICONS } from "./categoryStyle";

describe("category style", () => {
  it("maps old Flutter pastels to calm palette tints", () => {
    expect(tintFor("#ffb74d").id).toBe("amber");
    expect(tintFor("#81c784").id).toBe("sage");
    expect(tintFor("#a5d6a7").id).toBe("sage");
    expect(tintFor("#4db6ac").id).toBe("teal");
    expect(tintFor("#ce93d8").id).toBe("violet");
    expect(tintFor("#90caf9").id).toBe("blue");
    expect(tintFor("#e57373").id).toBe("coral");
    expect(tintFor("#f48fb1").id).toBe("pink");
    expect(tintFor("#bdbdbd").id).toBe("stone");
    expect(tintFor("#3fae93").id).toBe("teal");
  });
  it("knows every Flutter icon key", () => {
    for (const k of ["home", "groceries", "restaurant", "directions_car", "savings", "child_care", "coffee"]) expect(CATEGORY_ICONS[k]).toBeDefined();
    expect(iconFor("unknown")).toBe(CATEGORY_ICONS.category);
  });
});
