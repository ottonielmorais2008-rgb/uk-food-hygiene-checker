import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  isRetryable,
  parseEstablishment,
  parseSearchResponse,
  searchEstablishments,
  searchUrl,
} from "../src/lib/api";
import glasgow from "./fixtures/chippy-glasgow.json";
import manchester from "./fixtures/pizza-manchester.json";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

afterEach(() => {
  vi.useRealTimers();
});

describe("searchUrl", () => {
  it("builds the Establishments query with trimmed name and place", () => {
    const url = new URL(searchUrl({ name: "  pizza ", place: "Manchester ", page: 2, pageSize: 5 }));
    expect(url.origin + url.pathname).toBe("https://api.ratings.food.gov.uk/Establishments");
    expect(url.searchParams.get("name")).toBe("pizza");
    expect(url.searchParams.get("address")).toBe("Manchester");
    expect(url.searchParams.get("pageNumber")).toBe("2");
    expect(url.searchParams.get("pageSize")).toBe("5");
    expect(url.searchParams.has("sortOptionKey")).toBe(false);
  });

  it("adds a sort key unless the default relevance sort is used", () => {
    expect(new URL(searchUrl({ name: "a", place: "b", sort: "alpha" })).searchParams.get("sortOptionKey")).toBe("alpha");
    expect(new URL(searchUrl({ name: "a", place: "b", sort: "Relevance" })).searchParams.has("sortOptionKey")).toBe(false);
  });

  it("encodes special characters", () => {
    expect(searchUrl({ name: "Fish & Chips", place: "St Ives" })).toContain("name=Fish+%26+Chips");
  });
});

describe("parseEstablishment", () => {
  it("maps a real FHRS record", () => {
    const e = parseEstablishment(manchester.establishments[0]);
    expect(e).toMatchObject({
      id: 733616,
      name: "Pizza Season",
      scheme: "FHRS",
      rating: { kind: "score", value: 5 },
      ratingDate: "2026-10-27",
      postcode: "M24 4PW",
      authority: "Rochdale",
    });
    expect(e?.address).toBe("598 Manchester Old Road, Middleton, Manchester, M24 4PW");
  });

  it("does not repeat the postcode when it is already in the address", () => {
    const e = parseEstablishment(manchester.establishments[1]);
    expect(e?.address.match(/M20 2DN/g)).toHaveLength(1);
  });

  it("maps Scottish FHIS records and the 1900 placeholder date", () => {
    const pass = parseEstablishment(glasgow.establishments[1]);
    expect(pass).toMatchObject({ scheme: "FHIS", rating: { kind: "pass" }, ratingDate: "2023-03-06" });
    const never = parseEstablishment(glasgow.establishments[2]);
    expect(never).toMatchObject({ rating: { kind: "awaiting-inspection" }, ratingDate: null });
  });

  it("rejects records without an id or a name", () => {
    expect(parseEstablishment(null)).toBeNull();
    expect(parseEstablishment({ BusinessName: "No id" })).toBeNull();
    expect(parseEstablishment({ FHRSID: 1, BusinessName: "  " })).toBeNull();
  });
});

describe("parseSearchResponse", () => {
  it("reads the paging metadata", () => {
    const page = parseSearchResponse(manchester);
    expect(page).toMatchObject({ page: 1, pageSize: 10, totalCount: 141, totalPages: 15 });
    expect(page.items).toHaveLength(4);
  });

  it("treats a response without an establishments list as invalid", () => {
    expect(() => parseSearchResponse({})).toThrow(ApiError);
    expect(() => parseSearchResponse("nope")).toThrow(ApiError);
  });

  it("skips malformed records and keeps the good ones", () => {
    const page = parseSearchResponse({ establishments: [{ nonsense: true }, manchester.establishments[0]], meta: {} });
    expect(page.items).toHaveLength(1);
  });
});

describe("searchEstablishments", () => {
  it("sends the API version header and returns parsed results", async () => {
    const fetchFn = vi.fn(async () => json(manchester));
    const page = await searchEstablishments({ name: "pizza", place: "Manchester", fetchFn });
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("name=pizza");
    expect((init.headers as Record<string, string>)["x-api-version"]).toBe("2");
    expect(page.items[0].name).toBe("Pizza Season");
  });

  it("returns an empty page for no matches", async () => {
    const fetchFn = vi.fn(async () => json({ establishments: [], meta: { totalCount: 0, totalPages: 0, pageNumber: 1, pageSize: 10 } }));
    const page = await searchEstablishments({ name: "zzzz", place: "Leeds", fetchFn });
    expect(page.items).toEqual([]);
    expect(page.totalCount).toBe(0);
  });

  it("reports a network failure", async () => {
    const fetchFn = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    const error = await searchEstablishments({ name: "a", place: "b", fetchFn }).catch((e) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error.kind).toBe("network");
    expect(isRetryable(error)).toBe(true);
  });

  it.each([
    [500, "server"],
    [503, "server"],
    [429, "rate-limited"],
    [403, "bad-request"],
    [404, "bad-request"],
  ])("maps HTTP %i to %s", async (status, kind) => {
    const fetchFn = vi.fn(async () => json({ Message: "x" }, status));
    const error = await searchEstablishments({ name: "a", place: "b", fetchFn }).catch((e) => e);
    expect(error).toMatchObject({ kind, status });
  });

  it("does not offer a retry for a request the service rejects", () => {
    expect(isRetryable(new ApiError("bad-request", "x", 403))).toBe(false);
  });

  it("reports unreadable JSON as invalid", async () => {
    const fetchFn = vi.fn(async () => new Response("<html>oops</html>", { status: 200 }));
    const error = await searchEstablishments({ name: "a", place: "b", fetchFn }).catch((e) => e);
    expect(error).toMatchObject({ kind: "invalid" });
  });

  it("times out with AbortController when the service is slow", async () => {
    vi.useFakeTimers();
    const fetchFn = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
        }),
    );
    const promise = searchEstablishments({ name: "a", place: "b", fetchFn, timeoutMs: 5000 }).catch((e) => e);
    await vi.advanceTimersByTimeAsync(5001);
    const error = await promise;
    expect(error).toMatchObject({ kind: "timeout" });
  });

  it("passes a caller abort through untouched so it can be ignored", async () => {
    const controller = new AbortController();
    const fetchFn = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
        }),
    );
    const promise = searchEstablishments({ name: "a", place: "b", fetchFn, signal: controller.signal }).catch((e) => e);
    controller.abort();
    const error = await promise;
    expect(error).toBeInstanceOf(DOMException);
    expect(error.name).toBe("AbortError");
  });
});
