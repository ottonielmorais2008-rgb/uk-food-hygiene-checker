import { useId, useState } from "react";
import type { FormEvent } from "react";
import { isRetryable } from "./lib/api";
import { statusMessage } from "./lib/status";
import { SORT_OPTIONS } from "./lib/types";
import type { SortKey } from "./lib/types";
import { MIN_TERM_LENGTH, useEstablishmentSearch } from "./lib/useEstablishmentSearch";
import type { UseSearchOptions } from "./lib/useEstablishmentSearch";
import { ResultCard } from "./components/ResultCard";

const EXAMPLES = [
  { name: "pizza", place: "Manchester" },
  { name: "chippy", place: "Glasgow" },
  { name: "kebab", place: "Cardiff" },
];

export function App({ searchOptions }: { searchOptions?: UseSearchOptions }) {
  const [name, setName] = useState("");
  const [place, setPlace] = useState("");
  const [sort, setSort] = useState<SortKey>("Relevance");
  const ids = { name: useId(), place: useId(), sort: useId(), hint: useId() };
  const { state, loadMore, searchNow, searchable } = useEstablishmentSearch(name, place, sort, searchOptions);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (searchable) searchNow();
  };

  const message = statusMessage(state, searchable);
  const hasMore = state.phase === "success" && state.page < state.totalPages;

  return (
    <>
      <header className="site-header">
        <div className="wrap">
          <h1>UK Food Hygiene Checker</h1>
          <p className="lede">
            Look up the official Food Standards Agency hygiene rating for restaurants, cafés and takeaways across the UK.
          </p>
        </div>
      </header>

      <main className="wrap" id="main">
        <form role="search" aria-label="Find a food business" onSubmit={onSubmit} className="search">
          <div className="field">
            <label htmlFor={ids.name}>Business name</label>
            <input
              id={ids.name}
              name="name"
              type="text"
              autoComplete="off"
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-describedby={ids.hint}
              placeholder="e.g. pizza"
            />
          </div>
          <div className="field">
            <label htmlFor={ids.place}>Town or city</label>
            <input
              id={ids.place}
              name="place"
              type="text"
              autoComplete="off"
              value={place}
              onChange={(e) => setPlace(e.target.value)}
              aria-describedby={ids.hint}
              placeholder="e.g. Manchester"
            />
          </div>
          <div className="field field-sort">
            <label htmlFor={ids.sort}>Sort by</label>
            <select id={ids.sort} value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
              {SORT_OPTIONS.map((o) => (
                <option key={o.key} value={o.key}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className="primary" disabled={!searchable}>
            Search
          </button>
          <p id={ids.hint} className="hint">
            Results update as you type once both boxes have at least {MIN_TERM_LENGTH} characters.
          </p>
        </form>

        <p className="examples">
          Try:{" "}
          {EXAMPLES.map((ex) => (
            <button
              key={ex.name}
              type="button"
              className="link"
              onClick={() => {
                setName(ex.name);
                setPlace(ex.place);
              }}
            >
              {ex.name} in {ex.place}
            </button>
          ))}
        </p>

        <section aria-labelledby="results-heading" aria-busy={state.phase === "loading"}>
          <h2 id="results-heading">Results</h2>
          <p role="status" className={state.phase === "loading" ? "status loading" : "status"} data-testid="status">
            {state.phase === "loading" && <span className="spinner" aria-hidden="true" />}
            {message}
          </p>

          {state.phase === "error" && state.error && (
            <div className="alert" role="alert">
              <p>
                <strong>Could not load results.</strong> {state.error.message}
              </p>
              {isRetryable(state.error) && (
                <button type="button" onClick={searchNow}>
                  Try again
                </button>
              )}
            </div>
          )}

          {state.phase === "success" && state.totalCount === 0 && (
            <p className="empty">
              Try a shorter name, check the spelling, or search by a nearby town. The place can be a town, city or postcode.
            </p>
          )}

          {state.items.length > 0 && (
            <ul className="results" aria-label="Search results">
              {state.items.map((e) => (
                <li key={e.id}>
                  <ResultCard establishment={e} />
                </li>
              ))}
            </ul>
          )}

          {state.loadMoreError && (
            <div className="alert" role="alert">
              <p>
                <strong>Could not load more results.</strong> {state.loadMoreError.message}
              </p>
            </div>
          )}

          {hasMore && (
            <button type="button" className="more" onClick={loadMore} disabled={state.loadingMore}>
              {state.loadingMore ? "Loading more…" : state.loadMoreError ? "Try again" : "Load more results"}
            </button>
          )}
        </section>

        <section className="about" aria-labelledby="about-heading">
          <h2 id="about-heading">About the ratings</h2>
          <p>
            In England, Wales and Northern Ireland a business scores from 0 (urgent improvement necessary) to 5 (very
            good). In Scotland the outcome is Pass or Improvement Required. A rating reflects the council’s last
            inspection, not today’s kitchen.
          </p>
        </section>
      </main>

      <footer className="site-footer">
        <div className="wrap">
          <p>
            Data from the{" "}
            <a href="https://ratings.food.gov.uk/open-data" target="_blank" rel="noreferrer">
              Food Standards Agency Ratings API
            </a>
            , used under the Open Government Licence v3.0. This is an independent portfolio project, not an official
            FSA service.{" "}
            <a href="https://github.com/ottonielmorais2008-rgb/uk-food-hygiene-checker" target="_blank" rel="noreferrer">
              Source code
            </a>
            .
          </p>
        </div>
      </footer>
    </>
  );
}
