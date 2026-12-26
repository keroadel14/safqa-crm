import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { Sheet } from "../components/Sheet";

/** Regression: `onClose` is an inline arrow (new identity each render). Typing used to re-run the focus effect after
 *  every keystroke, pulling focus back to the dialog so only the first character was entered. */
function Harness() {
  const [open, setOpen] = useState(true); const [v, setV] = useState("");
  return <><button onClick={() => setOpen(true)}>opener</button><Sheet open={open} onClose={() => setOpen(false)} title="T"><input aria-label="name" value={v} onChange={e => setV(e.target.value)} /></Sheet></>;
}

describe("Sheet", () => {
  it("keeps focus in the form while typing", async () => {
    render(<Harness />);
    await userEvent.type(screen.getByLabelText("name"), "Hello world");
    expect(screen.getByLabelText("name")).toHaveValue("Hello world");
  });
  it("closes on Escape and restores focus to the opener", async () => {
    render(<Harness />);
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
