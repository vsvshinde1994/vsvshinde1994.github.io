import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EventLoopGame } from "@/components/EventLoopGame";

describe("EventLoopGame", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("steps through the default script, supports Prev/Reset/Auto Play, and handles syntax errors", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<EventLoopGame />);

    expect(
      screen.getByRole("heading", { level: 1, name: /js event loop visualizer/i }),
    ).toBeInTheDocument();

    const prevBtn = screen.getByRole("button", { name: /prev/i });
    const nextBtn = screen.getByRole("button", { name: /next step/i });
    expect(prevBtn).toBeDisabled();

    await user.click(nextBtn);
    expect(prevBtn).toBeEnabled();

    await user.click(prevBtn);
    expect(prevBtn).toBeDisabled();

    // Auto play to completion
    fireEvent.change(screen.getByLabelText(/speed/i), { target: { value: "0.2" } });
    await user.click(screen.getByRole("button", { name: /auto play/i }));
    expect(screen.getByRole("button", { name: /pause/i })).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(10_000);
    });

    expect(screen.getByText("Complete")).toBeInTheDocument();
    expect(screen.getByText("5 logs")).toBeInTheDocument();

    // Reset returns to step 0
    await user.click(screen.getByRole("button", { name: /reset/i }));
    expect(screen.getByText("0 logs")).toBeInTheDocument();

    // Invalid JS shows alert banner
    const editor = screen.getByLabelText(/editable javascript code/i);
    fireEvent.change(editor, { target: { value: "function broken( {" } });
    await user.click(screen.getByRole("button", { name: /run \/ load code/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/error:/i);
  });

  it("supports Tab and Shift+Tab indentation inside the editor", () => {
    render(<EventLoopGame />);
    const editor = screen.getByLabelText(/editable javascript code/i) as HTMLTextAreaElement;
    fireEvent.change(editor, { target: { value: "log(1);" } });
    editor.setSelectionRange(0, 0);

    fireEvent.keyDown(editor, { key: "Tab" });
    expect(editor.value).toBe("  log(1);");

    editor.setSelectionRange(2, 2);
    fireEvent.keyDown(editor, { key: "Tab", shiftKey: true });
    expect(editor.value).toBe("log(1);");
  });

  it("scores correct and incorrect predictions in Predict & Play mode", async () => {
    const user = userEvent.setup();
    render(<EventLoopGame />);

    await user.click(screen.getByRole("tab", { name: /predict & play/i }));
    expect(screen.getByText(/predict the output order/i)).toBeInTheDocument();

    // Click A, B, E, C, D in exact order
    const getTokenBtn = (label: string) =>
      screen.getByRole("button", { name: label });

    // Pick first then remove it once to test chip removal
    await user.click(getTokenBtn("A"));
    await user.click(screen.getByRole("button", { name: /#1\s*A/ }));

    for (const token of ["A", "B", "E", "C", "D"]) {
      await user.click(getTokenBtn(token));
    }

    await user.click(screen.getByRole("button", { name: /check answer/i }));
    expect(screen.getByRole("status")).toHaveTextContent(/spot on! \+10 points/i);

    // Next round with intentionally wrong order resets streak
    await user.click(screen.getByRole("button", { name: /reset round/i }));
    for (const token of ["D", "C", "E", "B", "A"]) {
      await user.click(getTokenBtn(token));
    }
    await user.click(screen.getByRole("button", { name: /check answer/i }));
    expect(screen.getByRole("status")).toHaveTextContent(/not quite/i);

    // Transition straight into Simulator trace
    await user.click(screen.getByRole("button", { name: /watch step-by-step/i }));
    expect(screen.getByRole("tab", { name: /simulator mode/i })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("saves, loads, deletes, and clears Saved Examples in localStorage", async () => {
    const user = userEvent.setup();
    render(<EventLoopGame />);

    await user.click(screen.getByRole("button", { name: "Save" }));
    const titleInput = screen.getByLabelText(/example title/i);
    // Avoid racing with the component's requestAnimationFrame select() on open
    fireEvent.change(titleInput, { target: { value: "Async Priority Demo" } });
    await user.click(
      within(titleInput.closest("form")!).getByRole("button", { name: "Save" }),
    );

    const savedSection = screen.getByRole("region", { name: /saved examples/i });
    expect(within(savedSection).getByText("1 saved")).toBeInTheDocument();
    expect(
      within(savedSection).getByRole("heading", { level: 3, name: "Async Priority Demo" }),
    ).toBeInTheDocument();

    // Load into Predict Quiz
    await user.click(within(savedSection).getByRole("button", { name: /predict quiz/i }));
    expect(screen.getByRole("tab", { name: /predict & play/i })).toHaveAttribute(
      "aria-selected",
      "true",
    );

    // Delete individual example
    await user.click(
      within(savedSection).getByRole("button", { name: /delete async priority demo/i }),
    );
    expect(within(savedSection).getByText("0 saved")).toBeInTheDocument();

    // Save another (header button briefly reads "Saved!" after saving) and Clear All
    await user.click(screen.getByRole("button", { name: /^saved?!$/i }));
    const nextTitleInput = screen.getByLabelText(/example title/i);
    await user.click(
      within(nextTitleInput.closest("form")!).getByRole("button", { name: "Save" }),
    );
    expect(within(savedSection).getByText("1 saved")).toBeInTheDocument();
    await user.click(within(savedSection).getByRole("button", { name: /clear all/i }));
    expect(within(savedSection).getByText("0 saved")).toBeInTheDocument();
  });
});
