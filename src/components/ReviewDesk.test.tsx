// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReviewDesk } from "./ReviewDesk";
import { RuleComparison } from "./RuleComparison";

// The four requirements, driven through the real components the way an
// operator would use them.

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const NOTE = "What to check:\n- Unit price ₹1,800 against the quote's ₹1,300.\nNext step:\n- Check the original scanned PO before contacting the buyer.";

function queueRow(poId: string) {
  return screen.getByRole("button", { name: new RegExp(`^${poId}\\b`) });
}

function reviewHeading() {
  return screen.getByRole("heading", { level: 2, name: /^PO-\d+/ });
}

function click(name: string) {
  fireEvent.click(screen.getByRole("button", { name }));
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

describe("1. reviewing a PO", () => {
  it("shows the three fields against the quote, the version, the recommendation and the reason", () => {
    render(<ReviewDesk />);
    fireEvent.click(queueRow("PO-002"));

    const panel = screen.getByRole("region", { name: /PO-002/ });
    expect(reviewHeading().textContent).toContain("Version 1");
    expect(within(panel).getByRole("rowheader", { name: "SKU" })).toBeTruthy();
    expect(within(panel).getByText("₹1,350")).toBeTruthy();
    expect(within(panel).getByText("does not match")).toBeTruthy();
    expect(within(panel).getByText("Needs review")).toBeTruthy();
    expect(within(panel).getByText("Unit price is ₹1,350, but the quote has ₹1,300.")).toBeTruthy();
    expect(within(panel).getByText(/Rule B recommendation/)).toBeTruthy();
  });

  it("marks a matching digital order as eligible, with no follow-up to draft", () => {
    render(<ReviewDesk />);
    fireEvent.click(queueRow("PO-001"));
    expect(screen.getByRole("region", { name: /PO-001/ }).textContent).toContain("Eligible for auto-clear");
    expect(screen.queryByRole("button", { name: "Draft follow-up" })).toBeNull();
  });
});

describe("2. a correction mid-review", () => {
  it("blocks approving v1 after v2 arrives, shows the change, opens v2 and ignores the replay", () => {
    render(<ReviewDesk />);
    expect(queueRow("PO-009").textContent).toContain("In manual review");

    fireEvent.click(queueRow("PO-009"));
    click("Deliver v2");

    // The open view still shows v1; the queue already shows v2.
    expect(reviewHeading().textContent).toContain("Version 1");
    expect(screen.getByText("v2 has arrived since you opened this")).toBeTruthy();
    expect(queueRow("PO-009").textContent).toContain("v2");

    click("Approve v1");
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("Approval blocked: PO-009 is now on v2");
    const change = within(alert).getByRole("row", { name: /Quantity/ });
    expect(change.textContent).toContain("10");
    expect(change.textContent).toContain("12");
    expect(queueRow("PO-009").textContent).not.toContain("Approved");

    fireEvent.click(within(alert).getByRole("button", { name: "Open v2" }));
    expect(reviewHeading().textContent).toContain("Version 2");
    expect(document.activeElement).toBe(reviewHeading());
    expect(screen.queryByRole("alert")).toBeNull();

    click("Replay v1 delivery");
    expect(screen.getByText("PO-009 v1 replayed. Ignored, because v2 is current.")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /^PO-009\b/ })).toHaveLength(1);
    expect(queueRow("PO-009").textContent).toContain("v2");
    expect(reviewHeading().textContent).toContain("Version 2");
  });

  it("withdraws an 'approved' notice when a correction replaces the approved version", () => {
    render(<ReviewDesk />);
    fireEvent.click(queueRow("PO-009"));
    click("Approve v1");
    expect(screen.getByText(/PO-009 v1 is approved/)).toBeTruthy();

    click("Deliver v2");
    expect(screen.queryByText(/PO-009 v1 is approved/)).toBeNull();
    expect(screen.getByRole("region", { name: /PO-009/ }).textContent).toContain("In manual review");
    expect(screen.getByRole("button", { name: "Approve v1" })).toBeTruthy();
  });
});

describe("3. the rule comparison", () => {
  it("scores both rules overall and for scans, with N/A for zero auto-clears, and marks Rule B in use", () => {
    render(<RuleComparison />);
    const table = screen.getAllByRole("table")[0];
    const ruleB = within(table).getByRole("columnheader", { name: /Rule B/ });
    expect(ruleB.textContent).toContain("In use");

    const rows = within(table).getAllByRole("row").map((row) => row.textContent ?? "");
    expect(rows).toContain("Auto-clears / total4/8 50%1/8 12.5%");
    expect(rows).toContain("Incorrect clears / auto-clears1/4 25%0/1 0%");
    expect(rows).toContain("Auto-clears / total3/4 75%0/4 0%");
    expect(rows).toContain("Incorrect clears / auto-clears1/3 33.3%N/ANo auto-clears");
  });
});

describe("4. drafting a follow-up", () => {
  it("drafts an editable note for the current version, and asks for a fresh one on Draft again", async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(async () => jsonResponse({ note: NOTE, model: "gemini-3.5-flash-lite", saved: false }));
    vi.stubGlobal("fetch", fetchMock);
    render(<ReviewDesk />);

    fireEvent.click(queueRow("PO-008"));
    click("Draft follow-up");
    const note = (await screen.findByRole("textbox", { name: "Follow-up note" })) as HTMLTextAreaElement;
    expect(note.value).toBe(NOTE);
    expect(screen.getByText("Drafted by gemini-3.5-flash-lite")).toBeTruthy();
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ poId: "PO-008", version: 1, fresh: false });

    fireEvent.change(note, { target: { value: "Edited by the operator." } });
    fireEvent.click(queueRow("PO-002"));
    fireEvent.click(queueRow("PO-008"));
    expect((screen.getByRole("textbox", { name: "Follow-up note" }) as HTMLTextAreaElement).value).toBe(
      "Edited by the operator.",
    );

    click("Draft again");
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ poId: "PO-008", version: 1, fresh: true });
    await waitFor(() =>
      expect((screen.getByRole("textbox", { name: "Follow-up note" }) as HTMLTextAreaElement).value).toBe(NOTE),
    );
  });

  it("keeps the operator's edits when drafting again fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(jsonResponse({ note: NOTE, model: "gemini-3.5-flash-lite", saved: false }))
        .mockResolvedValueOnce(jsonResponse({ error: "draft_unavailable", message: "Gemini didn't answer in time." }, 504)),
    );
    render(<ReviewDesk />);

    fireEvent.click(queueRow("PO-008"));
    click("Draft follow-up");
    const note = await screen.findByRole("textbox", { name: "Follow-up note" });
    fireEvent.change(note, { target: { value: "Edited by the operator." } });

    click("Draft again");
    expect(await screen.findByText(/Couldn't draft a new note: Gemini didn't answer in time\./)).toBeTruthy();
    expect((screen.getByRole("textbox", { name: "Follow-up note" }) as HTMLTextAreaElement).value).toBe(
      "Edited by the operator.",
    );
  });

  it("says the draft is unavailable when the call fails, and the review keeps working", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({ error: "draft_unavailable", message: "No Gemini API key is set on the server." }, 503),
      ),
    );
    render(<ReviewDesk />);

    fireEvent.click(queueRow("PO-008"));
    click("Draft follow-up");
    expect(await screen.findByText("Draft unavailable")).toBeTruthy();
    expect(screen.getByText("No Gemini API key is set on the server.")).toBeTruthy();

    click("Approve v1");
    expect(queueRow("PO-008").textContent).toContain("Approved v1");
  });

  it("drops a draft that comes back after the demo was reset", async () => {
    let answer: (response: Response) => void = () => {};
    vi.stubGlobal("fetch", vi.fn().mockReturnValue(new Promise<Response>((resolve) => (answer = resolve))));
    render(<ReviewDesk />);

    fireEvent.click(queueRow("PO-008"));
    click("Draft follow-up");
    click("Reset demo");
    await act(async () => answer(jsonResponse({ note: NOTE, model: "gemini-3.5-flash-lite", saved: false })));

    fireEvent.click(queueRow("PO-008"));
    expect(screen.queryByRole("textbox", { name: "Follow-up note" })).toBeNull();
    expect(screen.getByRole("button", { name: "Draft follow-up" })).toBeTruthy();
  });
});

describe("queue rows", () => {
  it("read as one punctuated phrase that keeps the visible words in order", () => {
    render(<ReviewDesk />);
    fireEvent.click(queueRow("PO-009"));
    click("Deliver v2");
    expect(queueRow("PO-009").textContent).toBe("PO-009, v2 (corrected), Needs review, Digital, In manual review");
  });
});
