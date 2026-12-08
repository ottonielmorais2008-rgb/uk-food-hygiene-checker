# UK Food Hygiene Checker

Search UK restaurants, cafés and takeaways by name and town or city, and see the official **Food Standards Agency (FSA) hygiene rating**, the address and the date of the last inspection.

**Live demo:** https://uk-food-hygiene-checker.vercel.app

It is a small React app built around one job: calling a third-party API and **failing gracefully**. Slow networks, empty results, server errors and stale requests all have a clear, accessible state.

## Features

- Search by **business name** and **town, city or postcode**, with a sort option (best match, rating high to low or low to high, name A to Z).
- Shows the official rating for both UK schemes:
  - **FHRS** (England, Wales and Northern Ireland): 0 to 5.
  - **FHIS** (Scotland): Pass or Improvement Required.
  - Also handles Awaiting Inspection, Awaiting Publication and Exempt.
- Each result shows the business type, address, rating date and the local council.
- **Debounced search** as you type (400 ms), or press Enter to search at once.
- **Stale requests are cancelled** with `AbortController`, so a slow answer to an old search can never overwrite a newer one.
- **10 second timeout** per request, also with `AbortController`.
- **Load more** paging, with results de-duplicated by FHRS ID.
- Distinct states for loading, no results, network error, timeout, server error, rate limiting and unreadable responses. A "Try again" button appears where a retry can help.
- If "Load more" fails, the results already loaded stay on screen.

## Accessibility

Built to WCAG 2.1 AA:

- Every input has a visible `<label>`; the form is a `search` landmark.
- A polite live region (`role="status"`) announces the result count ("Showing 10 of 141 results for “pizza” in Manchester."), loading, empty and error states. Errors use `role="alert"`.
- **Ratings are always text first**: "5 out of 5 – Very good", "Pass", "Improvement required". Colour and the small meter only reinforce the text, and a screen-reader-only "Hygiene rating:" prefix is added.
- Everything works with the keyboard alone, with a visible focus ring. Controls are at least 44 px tall.
- Dates use `<time>`; results are a real list of articles with headings.
- Respects `prefers-reduced-motion`.

## Tech

React 19, TypeScript, Vite, Vitest, Testing Library, axe-core, ESLint, GitHub Actions and Vercel. No runtime dependencies besides React, no API key and no backend: the browser calls the FSA API directly (it allows cross-origin requests).

## Data

[FSA Ratings API](https://ratings.food.gov.uk/open-data) (`https://api.ratings.food.gov.uk/Establishments`, header `x-api-version: 2`), under the Open Government Licence v3.0. This is an independent portfolio project, not an official FSA service. A rating shows the last inspection, not today's kitchen.

## Run it locally

Requires Node.js 20.9 or newer.

```bash
npm ci
npm run dev        # http://localhost:5173
```

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm test` | Run the tests once |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run build` | Typecheck and build to `dist/` |

## Tests

`npm test` runs 49 tests. CI runs lint, typecheck, tests and build on every push and pull request.

- **API layer** (mocked `fetch`, with real FSA responses saved as fixtures): URL building, the `x-api-version` header, England and Scotland records, placeholder dates, empty results, network failure, HTTP 403, 404, 429, 500 and 503, unreadable JSON, timeout and caller abort.
- **Rating logic**: all FHRS scores and FHIS outcomes, and the text shown for each.
- **UI** (Testing Library): debounced search makes a single request, count announcement, empty, loading, network, API, server and timeout states, retry, load more (including a failed load more), ignoring a slow response to an old search, keyboard-only use.
- **Accessibility**: axe-core (WCAG 2.0 and 2.1 A and AA rules plus best practices) runs on the page in its empty, results, no-results, error and load-more states, with no violations.
- **Live check**: axe-core was also run in headless Chrome against the deployed site, including colour contrast, on the initial page, results, after "Load more", Scottish results, no results and the offline error state. Result: 0 violations in all six states.

**Not yet tested:**

- A manual screen-reader pass (for example NVDA or VoiceOver).
- Colour contrast inside the unit tests: jsdom cannot compute it, so contrast is only covered by the live axe check above.
- Real-device and Safari/Firefox testing.

## Project layout

```
src/
  lib/api.ts                      FSA client: URL, headers, timeout, error mapping
  lib/rating.ts                   Rating parsing, labels and date formatting
  lib/useEstablishmentSearch.ts   Debounce, cancellation, paging
  components/                     Result card and rating badge
tests/                            Vitest suites and API fixtures
```

## Licence

MIT
