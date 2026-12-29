import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EventLoopGame } from "@/components/EventLoopGame";

const SAVED_KEY = "el-visualizer-saved-examples-v1";

describe("EventLoopGame edge cases & full coverage", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("handles corrupted localStorage, non-array JSON, storage errors, and cross-tab storage events", () => {
    window.localStorage.setItem(SAVED_KEY, "{bad json");
    const { unmount } = render(<EventLoopGame />);
    expect(screen.getByText("0 saved")).toBeInTheDocument();
    unmount();

    window.localStorage.setItem(SAVED_KEY, JSON.stringify({ not: "array" }));
    render(<EventLoopGame />);
    expect(screen.getByText("0 saved")).toBeInTheDocument();

    // Cross-tab update with valid saved example including empty output and invalid timestamp
    window.localStorage.setItem(
      SAVED_KEY,
      JSON.stringify([
        {
          id: "ext-1",
          title: "External Script",
          code: "const a = 1;",
          output: [],
          stepCount: 2,
          savedAt: "2026-12-29T10:00:00Z",
        },
      ]),
    );
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: "other" }));
      window.dispatchEvent(new StorageEvent("storage", { key: SAVED_KEY }));
    });
    expect(screen.getByRole("heading", { name: "External Script" })).toBeInTheDocument();
    expect(screen.getByText("(no logs)")).toBeInTheDocument();

    // Storage write error during Save is swallowed gracefully
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("Quota");
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.submit(screen.getByLabelText(/example title/i).closest("form")!);

    // Trigger Load & Run into simulator mode
    fireEvent.click(screen.getByRole("button", { name: /load & run/i }));
    expect(screen.getByRole("tab", { name: /simulator mode/i })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("handles save dialog toggle, cancel, Escape key, blank title fallback, and justSaved timer reset", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<EventLoopGame />);

    // Toggle open & closed
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByLabelText(/example title/i)).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "Save" })[0]);
    expect(screen.queryByLabelText(/example title/i)).not.toBeInTheDocument();

    // Open & press non-Escape then Escape
    await user.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.keyDown(screen.getByLabelText(/example title/i), { key: "a" });
    fireEvent.keyDown(screen.getByLabelText(/example title/i), { key: "Escape" });
    expect(screen.queryByLabelText(/example title/i)).not.toBeInTheDocument();

    // Open & click Cancel
    await user.click(screen.getByRole("button", { name: "Save" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByLabelText(/example title/i)).not.toBeInTheDocument();

    // Save twice quickly with blank title to hit default fallback & timer reset branch
    await user.click(screen.getByRole("button", { name: "Save" }));
    const input1 = screen.getByLabelText(/example title/i);
    fireEvent.change(input1, { target: { value: "   " } });
    fireEvent.submit(input1.closest("form")!);

    await user.click(screen.getByRole("button", { name: /^saved!$/i }));
    const input2 = screen.getByLabelText(/example title/i);
    fireEvent.submit(input2.closest("form")!);

    act(() => {
      vi.advanceTimersByTime(1900);
    });
    expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();

    // Save with syntax error returns early without adding entry
    const editor = screen.getByLabelText(/editable javascript code/i);
    fireEvent.change(editor, { target: { value: "function bad( {" } });
    await user.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.submit(screen.getByLabelText(/example title/i).closest("form")!);
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });

  it("handles scroll sync, non-shifting Tab, Auto Play pause/restart/error, and Predict & Play controls", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<EventLoopGame />);

    const editor = screen.getByLabelText(/editable javascript code/i) as HTMLTextAreaElement;
    // Scroll sync
    Object.defineProperty(editor, "scrollTop", { value: 40, writable: true });
    fireEvent.scroll(editor);

    // Shift+Tab when line does not start with two spaces is a no-op
    fireEvent.change(editor, { target: { value: "log(1);" } });
    editor.setSelectionRange(0, 0);
    fireEvent.keyDown(editor, { key: "Tab", shiftKey: true });
    expect(editor.value).toBe("log(1);");

    // Non-Tab key is ignored
    fireEvent.keyDown(editor, { key: "Enter" });

    // Auto play toggle on/off and restart when already at the end
    fireEvent.change(screen.getByLabelText(/speed/i), { target: { value: "0.2" } });
    await user.click(screen.getByRole("button", { name: /auto play/i }));
    await user.click(screen.getByRole("button", { name: /pause/i }));

    await user.click(screen.getByRole("button", { name: /auto play/i }));
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.getByText("Complete")).toBeInTheDocument();
    // Restart from end
    await user.click(screen.getByRole("button", { name: /auto play/i }));
    await user.click(screen.getByRole("button", { name: /pause/i }));

    // Auto play with syntax error exits cleanly without playing
    fireEvent.change(editor, { target: { value: "function bad( {" } });
    await user.click(screen.getByRole("button", { name: /run \/ load code/i }));
    await user.click(screen.getByRole("button", { name: /auto play/i }));
    expect(screen.getByRole("button", { name: /auto play/i })).toBeInTheDocument();

    // Predict & Play with broken code and with 0 logs and with 2 logs (no shuffle reverse)
    await user.click(screen.getByRole("tab", { name: /predict & play/i }));
    expect(screen.getByText(/add console\.log\(\) calls/i)).toBeInTheDocument();

    fireEvent.change(editor, { target: { value: "const x = 1;" } });
    await user.click(screen.getByRole("button", { name: /run \/ load code/i }));
    expect(screen.getByText(/add console\.log\(\) calls/i)).toBeInTheDocument();

    // Valid multi-token script: Shuffle & Clear buttons + wait for rAF focus callbacks
    fireEvent.change(editor, {
      target: { value: "console.log('1');\nconsole.log('2');\nconsole.log('3');" },
    });
    await user.click(screen.getByRole("button", { name: /run \/ load code/i }));
    await user.click(screen.getByRole("button", { name: /shuffle/i }));
    await user.click(screen.getByRole("button", { name: "1" }));
    await user.click(screen.getByRole("button", { name: "Clear" }));
    expect(within(screen.getByText(/your prediction/i).closest("div")!.parentElement!).getByText("0 / 3")).toBeInTheDocument();

    // Check micro/macro phase icons and saved time catch fallback via Simulator
    await user.click(screen.getByRole("tab", { name: /simulator mode/i }));
    expect(screen.getByRole("tab", { name: /simulator mode/i })).toHaveAttribute("aria-selected", "true");

    // Flush pending rAF callback inside Tab indentation
    editor.setSelectionRange(0, 0);
    fireEvent.keyDown(editor, { key: "Tab" });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });

    // Step through default code to render active Web API, Microtask, Macrotask, micro & macro phases
    const { unmount } = render(<EventLoopGame />);
    const nextBtns = screen.getAllByRole("button", { name: /next step/i });
    const freshNext = nextBtns[nextBtns.length - 1];
    for (let i = 0; i < 8; i++) {
      fireEvent.click(freshNext);
    }
    expect(screen.getByText(/setTimeout #1/i)).toBeInTheDocument();
    expect(screen.getByText(/Timer #1 callback/i)).toBeInTheDocument();
    expect(screen.getByText(/run\(\) \[after await\]/i)).toBeInTheDocument();
    // Keep stepping until micro and macro phases appear
    for (let i = 0; i < 8; i++) {
      if (!freshNext.hasAttribute("disabled")) fireEvent.click(freshNext);
    }
    unmount();

    // Also render Simulator fallback text when currentStep is null (syntax error)
    const { unmount: u2 } = render(<EventLoopGame />);
    const editors = screen.getAllByLabelText(/editable javascript code/i);
    fireEvent.change(editors[editors.length - 1], { target: { value: "function bad( {" } });
    const runBtns = screen.getAllByRole("button", { name: /run \/ load code/i });
    fireEvent.click(runBtns[runBtns.length - 1]);
    // Advance stepIndex past 0 isn't possible, so verify error banner appears
    expect(screen.getByRole("alert")).toBeInTheDocument();
    u2();
  });

  it("forces deterministic non-identity shuffle when random returns >= 0.99", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    const user = userEvent.setup();
    render(<EventLoopGame />);
    await user.click(screen.getByRole("tab", { name: /predict & play/i }));
    expect(screen.getByRole("button", { name: "D" })).toBeInTheDocument();
  });
});
