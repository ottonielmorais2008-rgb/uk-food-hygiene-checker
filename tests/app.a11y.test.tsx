// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import glasgow from "./fixtures/chippy-glasgow.json";
import manchester from "./fixtures/pizza-manchester.json";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function pageOf(source: typeof manchester, start: number, page: number, totalCount: number, totalPages: number) {
  return {
    establishments: source.establishments.map((e, i) => ({ ...e, FHRSID: e.FHRSID + start + i })),
    meta: { ...source.meta, pageNumber: page, totalCount, totalPages },
  };
}

async function runAxe(container: HTMLElement) {
  const results = await axe.run(container, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"] },
  });
  return results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`);
}

const FAST = { debounceMs: 10 };

async function fill(user: ReturnType<typeof userEvent.setup>, name: string, place: string) {
  await user.type(screen.getByLabelText("Business name"), name);
  await user.type(screen.getByLabelText("Town or city"), place);
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("App", () => {
  it("starts with an instruction, no results and a labelled search form", async () => {
    vi.stubGlobal("fetch", vi.fn());
    const { container } = render(<App searchOptions={FAST} />);
    expect(screen.getByRole("search", { name: "Find a food business" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("Enter a business name and a town or city");
    expect(screen.queryByRole("list", { name: "Search results" })).toBeNull();
    expect((screen.getByRole("button", { name: "Search" }) as HTMLButtonElement).disabled).toBe(true);
    expect(await runAxe(container)).toEqual([]);
  });

  it("searches as you type, debounced into a single request, and announces the count", async () => {
    const fetchMock = vi.fn(async () => json(pageOf(manchester, 0, 1, 141, 15)));
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    const { container } = render(<App searchOptions={FAST} />);
    await fill(user, "pizza", "Manchester");
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Showing 4 of 141 results for “pizza” in Manchester."));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const list = screen.getByRole("list", { name: "Search results" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(4);
    expect(within(list).getByRole("heading", { name: "Pizza Season" })).toBeTruthy();
    expect(await runAxe(container)).toEqual([]);
  });

  it("shows every rating as text, not colour alone", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => json(url.includes("Glasgow") ? glasgow : manchester)));
    const user = userEvent.setup();
    render(<App searchOptions={FAST} />);
    await fill(user, "pizza", "Manchester");
    await waitFor(() => expect(screen.getAllByText(/Hygiene rating:/).length).toBeGreaterThan(0));
    expect(screen.getAllByText("Very good").length).toBeGreaterThan(0);
    expect(screen.getByText("Good")).toBeTruthy();
    cleanup();

    const user2 = userEvent.setup();
    const { container } = render(<App searchOptions={FAST} />);
    await fill(user2, "chippy", "Glasgow");
    await screen.findByText("Pass");
    expect(screen.getAllByText("Awaiting inspection").length).toBeGreaterThan(0);
    expect(screen.getAllByText("No rating date published", { exact: false }).length).toBeGreaterThan(0);
    expect(await runAxe(container)).toEqual([]);
  });

  it("shows the rating date and address on each card", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(manchester)));
    const user = userEvent.setup();
    render(<App searchOptions={FAST} />);
    await fill(user, "pizza", "Manchester");
    const card = (await screen.findByRole("heading", { name: "Pizza Season" })).closest("article") as HTMLElement;
    expect(within(card).getByText("27 Oct 2026").tagName).toBe("TIME");
    expect(card.textContent).toContain("598 Manchester Old Road");
  });

  it("explains an empty result", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ establishments: [], meta: { totalCount: 0, totalPages: 0, pageNumber: 1, pageSize: 10 } })));
    const user = userEvent.setup();
    const { container } = render(<App searchOptions={FAST} />);
    await fill(user, "zzzz", "Leeds");
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("No results for “zzzz” in Leeds."));
    expect(screen.getByText(/Try a shorter name/)).toBeTruthy();
    expect(await runAxe(container)).toEqual([]);
  });

  it("shows a loading state while waiting", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
    const user = userEvent.setup();
    render(<App searchOptions={FAST} />);
    await fill(user, "pizza", "Leeds");
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Searching for “pizza” in Leeds"));
    expect(document.querySelector("[aria-busy='true']")).not.toBeNull();
  });

  it("shows a network error with a retry that recovers", async () => {
    let fail = true;
    const fetchMock = vi.fn(async () => {
      if (fail) throw new TypeError("Failed to fetch");
      return json(manchester);
    });
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    const { container } = render(<App searchOptions={FAST} />);
    await fill(user, "pizza", "Manchester");
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Could not reach the food hygiene service");
    expect(await runAxe(container)).toEqual([]);
    fail = false;
    await user.click(within(alert).getByRole("button", { name: "Try again" }));
    await screen.findByRole("heading", { name: "Pizza Season" });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows an API error and offers no retry for a rejected request", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ Message: "CPU intensive query" }, 403)));
    const user = userEvent.setup();
    render(<App searchOptions={FAST} />);
    await fill(user, "pizza", "Manchester");
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("could not handle that search");
    expect(within(alert).queryByRole("button")).toBeNull();
  });

  it("shows a server error with a retry button", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({}, 503)));
    const user = userEvent.setup();
    render(<App searchOptions={FAST} />);
    await fill(user, "pizza", "Manchester");
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("having problems");
    expect(within(alert).getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("reports a timeout", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url: string, init?: RequestInit) =>
          new Promise<Response>((_res, rej) => {
            init?.signal?.addEventListener("abort", () => rej(new DOMException("Aborted", "AbortError")));
          }),
      ),
    );
    const user = userEvent.setup();
    render(<App searchOptions={{ ...FAST, timeoutMs: 50 }} />);
    await fill(user, "pizza", "Manchester");
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("took too long");
  });

  it("loads more results, appends them, keeps focus on the button and updates the count", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      const page = Number(new URL(url).searchParams.get("pageNumber"));
      return json(pageOf(manchester, page * 100, page, 8, 2));
    });
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    const { container } = render(<App searchOptions={FAST} />);
    await fill(user, "pizza", "Manchester");
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Showing 4 of 8"));
    const more = screen.getByRole("button", { name: "Load more results" });
    more.focus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Showing 8 of 8"));
    expect(screen.getAllByRole("listitem")).toHaveLength(8);
    expect(screen.queryByRole("button", { name: "Load more results" })).toBeNull();
    expect(await runAxe(container)).toEqual([]);
  });

  it("keeps the loaded results and offers a retry when load more fails", async () => {
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        calls += 1;
        if (calls === 1) return json(pageOf(manchester, 0, 1, 8, 2));
        throw new TypeError("offline");
      }),
    );
    const user = userEvent.setup();
    render(<App searchOptions={FAST} />);
    await fill(user, "pizza", "Manchester");
    await user.click(await screen.findByRole("button", { name: "Load more results" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Could not load more results");
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("ignores a slow response for an old search", async () => {
    const resolvers: Array<(r: Response) => void> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (url: string, init?: RequestInit) =>
          new Promise<Response>((resolve, reject) => {
            init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
            resolvers.push((r) => resolve(r));
            void url;
          }),
      ),
    );
    const user = userEvent.setup();
    render(<App searchOptions={FAST} />);
    await fill(user, "pizza", "Leeds");
    await waitFor(() => expect(resolvers).toHaveLength(1));
    await user.type(screen.getByLabelText("Town or city"), "x");
    await waitFor(() => expect(resolvers).toHaveLength(2));
    resolvers[0](json(manchester));
    resolvers[1](json(glasgow));
    await screen.findByText("Kings Chippy");
    expect(screen.queryByText("Pizza Season")).toBeNull();
  });

  it("supports keyboard-only use: Tab through the form, Enter submits immediately", async () => {
    const fetchMock = vi.fn(async () => json(manchester));
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<App searchOptions={{ debounceMs: 5000 }} />);
    await user.tab();
    expect(document.activeElement).toBe(screen.getByLabelText("Business name"));
    await user.keyboard("pizza");
    await user.tab();
    expect(document.activeElement).toBe(screen.getByLabelText("Town or city"));
    await user.keyboard("Manchester{Enter}");
    await screen.findByRole("heading", { name: "Pizza Season" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("fills both boxes from an example button", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(glasgow)));
    const user = userEvent.setup();
    render(<App searchOptions={FAST} />);
    await user.click(screen.getByRole("button", { name: "chippy in Glasgow" }));
    expect((screen.getByLabelText("Business name") as HTMLInputElement).value).toBe("chippy");
    await screen.findByText("Kings Chippy");
  });
});
