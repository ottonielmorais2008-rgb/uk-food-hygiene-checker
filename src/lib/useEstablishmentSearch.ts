import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { ApiError, DEFAULT_PAGE_SIZE, searchEstablishments } from "./api";
import type { Establishment, SearchPage, SortKey } from "./types";

export const MIN_TERM_LENGTH = 2;
export const DEFAULT_DEBOUNCE_MS = 400;

export interface SearchState {
  phase: "idle" | "loading" | "success" | "error";
  items: Establishment[];
  totalCount: number;
  page: number;
  totalPages: number;
  loadingMore: boolean;
  /** Error from the first page, shown instead of results. */
  error: ApiError | null;
  /** Error from a "load more" request, shown beside the results already loaded. */
  loadMoreError: ApiError | null;
  /** The search the current results belong to. */
  searched: { name: string; place: string } | null;
}

export const INITIAL_STATE: SearchState = {
  phase: "idle",
  items: [],
  totalCount: 0,
  page: 0,
  totalPages: 0,
  loadingMore: false,
  error: null,
  loadMoreError: null,
  searched: null,
};

type Action =
  | { type: "reset" }
  | { type: "start"; name: string; place: string }
  | { type: "loaded"; page: SearchPage }
  | { type: "failed"; error: ApiError }
  | { type: "more-start" }
  | { type: "more-loaded"; page: SearchPage }
  | { type: "more-failed"; error: ApiError };

export function reducer(state: SearchState, action: Action): SearchState {
  switch (action.type) {
    case "reset":
      return INITIAL_STATE;
    case "start":
      return { ...INITIAL_STATE, phase: "loading", searched: { name: action.name, place: action.place } };
    case "loaded":
      return {
        ...state,
        phase: "success",
        items: dedupe(action.page.items),
        totalCount: action.page.totalCount,
        page: action.page.page,
        totalPages: action.page.totalPages,
        error: null,
      };
    case "failed":
      return { ...state, phase: "error", items: [], error: action.error };
    case "more-start":
      return { ...state, loadingMore: true, loadMoreError: null };
    case "more-loaded":
      return {
        ...state,
        loadingMore: false,
        items: dedupe([...state.items, ...action.page.items]),
        totalCount: action.page.totalCount,
        page: action.page.page,
        totalPages: action.page.totalPages,
      };
    case "more-failed":
      return { ...state, loadingMore: false, loadMoreError: action.error };
  }
}

function dedupe(items: Establishment[]): Establishment[] {
  const seen = new Set<number>();
  return items.filter((item) => (seen.has(item.id) ? false : (seen.add(item.id), true)));
}

function toApiError(error: unknown): ApiError {
  return error instanceof ApiError ? error : new ApiError("network", "Something went wrong. Please try again.");
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

export interface UseSearchOptions {
  debounceMs?: number;
  pageSize?: number;
  fetchFn?: Parameters<typeof searchEstablishments>[0]["fetchFn"];
  timeoutMs?: number;
}

export function isSearchable(name: string, place: string): boolean {
  return name.trim().length >= MIN_TERM_LENGTH && place.trim().length >= MIN_TERM_LENGTH;
}

/** Debounced search with cancellation of stale requests and "load more" paging. */
export function useEstablishmentSearch(name: string, place: string, sort: SortKey, options: UseSearchOptions = {}) {
  const { debounceMs = DEFAULT_DEBOUNCE_MS, pageSize = DEFAULT_PAGE_SIZE, fetchFn, timeoutMs } = options;
  const [state, dispatch] = useReducer(reducer, INITIAL_STATE);
  const [flush, setFlush] = useState(0);
  const lastFlush = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const current = useRef({ name: "", place: "", sort });
  const stateRef = useRef(state);
  stateRef.current = state;

  const trimmedName = name.trim();
  const trimmedPlace = place.trim();
  const searchable = isSearchable(trimmedName, trimmedPlace);

  useEffect(() => {
    controller.current?.abort();
    if (!searchable) {
      dispatch({ type: "reset" });
      return;
    }
    const immediate = flush !== lastFlush.current;
    lastFlush.current = flush;
    const timer = setTimeout(
      async () => {
        const ctrl = new AbortController();
        controller.current = ctrl;
        current.current = { name: trimmedName, place: trimmedPlace, sort };
        dispatch({ type: "start", name: trimmedName, place: trimmedPlace });
        try {
          const page = await searchEstablishments({
            name: trimmedName,
            place: trimmedPlace,
            sort,
            pageSize,
            signal: ctrl.signal,
            fetchFn,
            timeoutMs,
          });
          if (!ctrl.signal.aborted) dispatch({ type: "loaded", page });
        } catch (error) {
          if (ctrl.signal.aborted || isAbort(error)) return;
          dispatch({ type: "failed", error: toApiError(error) });
        }
      },
      immediate ? 0 : debounceMs,
    );
    return () => clearTimeout(timer);
  }, [trimmedName, trimmedPlace, sort, flush, searchable, debounceMs, pageSize, fetchFn, timeoutMs]);

  useEffect(() => () => controller.current?.abort(), []);

  const loadMore = useCallback(async () => {
    const s = stateRef.current;
    if (s.phase !== "success" || s.loadingMore || s.page >= s.totalPages) return;
    const ctrl = controller.current;
    if (!ctrl || ctrl.signal.aborted) return;
    dispatch({ type: "more-start" });
    try {
      const page = await searchEstablishments({
        ...current.current,
        page: s.page + 1,
        pageSize,
        signal: ctrl.signal,
        fetchFn,
        timeoutMs,
      });
      if (!ctrl.signal.aborted) dispatch({ type: "more-loaded", page });
    } catch (error) {
      if (ctrl.signal.aborted || isAbort(error)) return;
      dispatch({ type: "more-failed", error: toApiError(error) });
    }
  }, [pageSize, fetchFn, timeoutMs]);

  /** Runs the search now, skipping the debounce wait (form submit and "Try again"). */
  const searchNow = useCallback(() => setFlush((n) => n + 1), []);

  return { state, loadMore, searchNow, searchable };
}
