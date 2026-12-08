import type { Rating } from "./types";

const SCORE_TEXT: Record<number, string> = {
  5: "Very good",
  4: "Good",
  3: "Generally satisfactory",
  2: "Improvement necessary",
  1: "Major improvement necessary",
  0: "Urgent improvement necessary",
};

/** Parses the API's RatingValue string (e.g. "5", "Pass", "AwaitingInspection"). */
export function parseRating(value: unknown): Rating {
  const raw = typeof value === "string" ? value.trim() : "";
  if (/^[0-5]$/.test(raw)) return { kind: "score", value: Number(raw) as 0 | 1 | 2 | 3 | 4 | 5 };
  const key = raw.toLowerCase().replace(/[\s_-]+/g, "");
  switch (key) {
    case "pass":
      return { kind: "pass" };
    case "improvementrequired":
      return { kind: "improvement-required" };
    case "awaitinginspection":
      return { kind: "awaiting-inspection" };
    case "awaitingpublication":
      return { kind: "awaiting-publication" };
    case "exempt":
      return { kind: "exempt" };
    default:
      return { kind: "unknown", raw };
  }
}

export type Tone = "good" | "ok" | "poor" | "neutral";

export interface RatingView {
  /** Short headline, e.g. "5 out of 5" or "Pass". */
  label: string;
  /** Plain-language meaning, e.g. "Very good". */
  description: string;
  tone: Tone;
  /** 0 to 5 for the score meter, or null when the rating is not a score. */
  score: number | null;
}

export function describeRating(rating: Rating): RatingView {
  switch (rating.kind) {
    case "score":
      return {
        label: `${rating.value} out of 5`,
        description: SCORE_TEXT[rating.value],
        tone: rating.value >= 4 ? "good" : rating.value === 3 ? "ok" : "poor",
        score: rating.value,
      };
    case "pass":
      return { label: "Pass", description: "Food hygiene standards met", tone: "good", score: null };
    case "improvement-required":
      return { label: "Improvement required", description: "Food hygiene standards not met", tone: "poor", score: null };
    case "awaiting-inspection":
      return { label: "Awaiting inspection", description: "Not yet inspected", tone: "neutral", score: null };
    case "awaiting-publication":
      return { label: "Awaiting publication", description: "Inspected, result not yet published", tone: "neutral", score: null };
    case "exempt":
      return { label: "Exempt", description: "Not covered by the rating scheme", tone: "neutral", score: null };
    case "unknown":
      return { label: "Not available", description: "No rating published", tone: "neutral", score: null };
  }
}

const DATE_FORMAT = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** "2026-10-27" to "27 Oct 2026". Returns null for missing or invalid dates. */
export function formatRatingDate(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? null : DATE_FORMAT.format(date);
}
