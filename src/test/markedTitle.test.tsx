/**
 * Marking what a search found in a title. The marks sit inside the one title
 * element, so no gap opens beside them ("Työterveys psykologi"), and a mark
 * after an icon shortcode still lands on the right letters.
 */
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { MarkedTitle } from "@/components/IconizedTitle";

describe("MarkedTitle", () => {
  it("marks inside a word without splitting the title", () => {
    const title = "Pihlajalinna - Työterveyspsykologi Pihlajalinna Lahteen (Lahti)";
    const at = title.indexOf("psykologi");
    const { container } = render(<MarkedTitle title={title} ranges={[[at, at + 9]]} />);
    expect(container.children).toHaveLength(1);
    expect(container.textContent).toBe(title);
    const marks = container.querySelectorAll("mark");
    expect([...marks].map((m) => m.textContent)).toEqual(["psykologi"]);
    // The mark and the text either side of it are in one stretch of text.
    expect(marks[0].previousSibling?.textContent).toBe("Pihlajalinna - Työterveys");
    expect(marks[0].nextSibling?.textContent).toBe(" Pihlajalinna Lahteen (Lahti)");
  });

  it("merges overlapping ranges and keeps marks after an icon in place", () => {
    const title = ":Star: Budget plan";
    const { container } = render(<MarkedTitle title={title} ranges={[[7, 12], [9, 13], [14, 18]]} />);
    expect([...container.querySelectorAll("mark")].map((m) => m.textContent)).toEqual(["Budget", "plan"]);
    expect(container.textContent).toBe("⭐ Budget plan");
  });

  it("shows the title plainly with nothing to mark", () => {
    const { container } = render(<MarkedTitle title="Plain" ranges={[]} />);
    expect(container.querySelector("mark")).toBeNull();
    expect(container.textContent).toBe("Plain");
  });
});
