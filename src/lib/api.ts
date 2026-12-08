import { parseRating } from "./rating";
import type { Establishment, Scheme, SearchPage, SortKey } from "./types";

export const API_BASE = "https://api.ratings.food.gov.uk";
export const DEFAULT_PAGE_SIZE = 10;
export const DEFAULT_TIMEOUT_MS = 10_000;

export type ApiErrorKind = "network" | "timeout" | "rate-limited" | "server" | "bad-request" | "invalid";

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status?: number;

  constructor(kind: ApiErrorKind, message: string, status?: number) {
    super(message);
    this.name = "ApiError";
    this.kind = kind;
    this.status = status;
  }
}

/** Errors that are worth offering a retry for. */
export function isRetryable(error: ApiError): boolean {
  return error.kind !== "bad-request";
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface SearchParams {
  name: string;
  place: string;
  page?: number;
  pageSize?: number;
  sort?: SortKey;
  signal?: AbortSignal;
  timeoutMs?: number;
  fetchFn?: FetchLike;
}

export function searchUrl(params: Pick<SearchParams, "name" | "place" | "page" | "pageSize" | "sort">): string {
  const query = new URLSearchParams({
    name: params.name.trim(),
    address: params.place.trim(),
    pageNumber: String(params.page ?? 1),
    pageSize: String(params.pageSize ?? DEFAULT_PAGE_SIZE),
  });
  if (params.sort && params.sort !== "Relevance") query.set("sortOptionKey", params.sort);
  return `${API_BASE}/Establishments?${query.toString()}`;
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function toIsoDate(value: unknown): string | null {
  const raw = text(value);
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  // The API uses 1900-01-01 for "no date".
  if (!match || match[1] === "1900") return null;
  return `${match[1]}-${match[2]}-${match[3]}`;
}

function toScheme(value: unknown): Scheme | null {
  return value === "FHRS" || value === "FHIS" ? value : null;
}

export function parseEstablishment(raw: unknown): Establishment | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.FHRSID === "number" ? r.FHRSID : Number(r.FHRSID);
  const name = text(r.BusinessName);
  if (!Number.isFinite(id) || !name) return null;
  const postcode = text(r.PostCode);
  const lines = [r.AddressLine1, r.AddressLine2, r.AddressLine3, r.AddressLine4].map(text).filter(Boolean);
  // Some councils put the whole address (with postcode) on line 1 and repeat it below.
  const unique = lines.filter((line, index) => lines.indexOf(line) === index);
  const address = [...unique, ...(postcode && !unique.some((l) => l.includes(postcode)) ? [postcode] : [])].join(", ");
  return {
    id,
    name,
    businessType: text(r.BusinessType),
    address,
    postcode,
    scheme: toScheme(r.SchemeType),
    rating: parseRating(r.RatingValue),
    ratingDate: toIsoDate(r.RatingDate),
    authority: text(r.LocalAuthorityName),
  };
}

export function parseSearchResponse(body: unknown): SearchPage {
  if (!body || typeof body !== "object") throw new ApiError("invalid", "The service sent a response we could not read.");
  const b = body as Record<string, unknown>;
  const meta = (b.meta ?? {}) as Record<string, unknown>;
  if (!Array.isArray(b.establishments)) throw new ApiError("invalid", "The service sent a response we could not read.");
  const items = b.establishments.map(parseEstablishment).filter((e): e is Establishment => e !== null);
  const num = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
  return {
    items,
    page: num(meta.pageNumber, 1),
    pageSize: num(meta.pageSize, items.length),
    totalCount: num(meta.totalCount, items.length),
    totalPages: num(meta.totalPages, items.length ? 1 : 0),
  };
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

/**
 * Searches the FSA Ratings API. A caller abort rejects with the original AbortError so callers can ignore it;
 * a timeout rejects with ApiError("timeout").
 */
export async function searchEstablishments(params: SearchParams): Promise<SearchPage> {
  const fetchFn: FetchLike = params.fetchFn ?? ((input, init) => fetch(input, init));
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, params.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const onCallerAbort = () => controller.abort();
  if (params.signal?.aborted) controller.abort();
  else params.signal?.addEventListener("abort", onCallerAbort, { once: true });

  try {
    let response: Response;
    try {
      response = await fetchFn(searchUrl(params), {
        signal: controller.signal,
        headers: { Accept: "application/json", "x-api-version": "2" },
      });
    } catch (error) {
      if (timedOut) throw new ApiError("timeout", "The food hygiene service took too long to respond.");
      if (isAbort(error) || params.signal?.aborted) throw error;
      throw new ApiError("network", "Could not reach the food hygiene service. Check your connection.");
    }

    if (response.status === 429) throw new ApiError("rate-limited", "Too many requests. Please wait a moment.", 429);
    if (response.status >= 500) throw new ApiError("server", "The food hygiene service is having problems.", response.status);
    if (!response.ok) throw new ApiError("bad-request", "The service could not handle that search.", response.status);

    let body: unknown;
    try {
      body = await response.json();
    } catch (error) {
      if (timedOut) throw new ApiError("timeout", "The food hygiene service took too long to respond.");
      if (isAbort(error) || params.signal?.aborted) throw error;
      throw new ApiError("invalid", "The service sent a response we could not read.");
    }
    return parseSearchResponse(body);
  } finally {
    clearTimeout(timer);
    params.signal?.removeEventListener("abort", onCallerAbort);
  }
}
