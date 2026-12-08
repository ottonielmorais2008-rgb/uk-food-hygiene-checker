import type { SearchState } from "./useEstablishmentSearch";

/** The sentence announced to screen readers (and shown on screen) for the current state. */
export function statusMessage(state: SearchState, searchable: boolean): string {
  const searched = state.searched;
  const what = searched ? `“${searched.name}” in ${searched.place}` : "";
  switch (state.phase) {
    case "idle":
      return searchable ? "" : "Enter a business name and a town or city to search.";
    case "loading":
      return `Searching for ${what}…`;
    case "error":
      return state.error?.message ?? "Something went wrong.";
    case "success":
      if (state.totalCount === 0) return `No results for ${what}.`;
      return `Showing ${state.items.length} of ${state.totalCount} ${state.totalCount === 1 ? "result" : "results"} for ${what}.`;
  }
}
