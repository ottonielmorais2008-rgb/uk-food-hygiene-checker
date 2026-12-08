export type Scheme = "FHRS" | "FHIS";

export type Rating =
  | { kind: "score"; value: 0 | 1 | 2 | 3 | 4 | 5 }
  | { kind: "pass" }
  | { kind: "improvement-required" }
  | { kind: "awaiting-inspection" }
  | { kind: "awaiting-publication" }
  | { kind: "exempt" }
  | { kind: "unknown"; raw: string };

export interface Establishment {
  id: number;
  name: string;
  businessType: string;
  address: string;
  postcode: string;
  scheme: Scheme | null;
  rating: Rating;
  /** ISO date (YYYY-MM-DD) of the inspection, or null when the API has none. */
  ratingDate: string | null;
  authority: string;
}

export interface SearchPage {
  items: Establishment[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
}

export type SortKey = "Relevance" | "rating" | "desc_rating" | "alpha";

export const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: "Relevance", label: "Best match" },
  { key: "rating", label: "Rating, highest first" },
  { key: "desc_rating", label: "Rating, lowest first" },
  { key: "alpha", label: "Name, A to Z" },
];

export interface SearchQuery {
  name: string;
  place: string;
  sort: SortKey;
}
