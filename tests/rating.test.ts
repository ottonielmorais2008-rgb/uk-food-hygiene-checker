import { describe, expect, it } from "vitest";
import { describeRating, formatRatingDate, parseRating } from "../src/lib/rating";

describe("parseRating", () => {
  it.each([0, 1, 2, 3, 4, 5])("parses the FHRS score %i", (n) => {
    expect(parseRating(String(n))).toEqual({ kind: "score", value: n });
  });

  it("parses the Scottish FHIS outcomes, with or without spaces", () => {
    expect(parseRating("Pass")).toEqual({ kind: "pass" });
    expect(parseRating("Improvement Required")).toEqual({ kind: "improvement-required" });
    expect(parseRating("ImprovementRequired")).toEqual({ kind: "improvement-required" });
  });

  it("parses the non-score states", () => {
    expect(parseRating("Awaiting Inspection")).toEqual({ kind: "awaiting-inspection" });
    expect(parseRating("AwaitingPublication")).toEqual({ kind: "awaiting-publication" });
    expect(parseRating("Exempt")).toEqual({ kind: "exempt" });
  });

  it("keeps unexpected values instead of guessing", () => {
    expect(parseRating("7")).toEqual({ kind: "unknown", raw: "7" });
    expect(parseRating(undefined)).toEqual({ kind: "unknown", raw: "" });
  });
});

describe("describeRating", () => {
  it("always gives a text label, so colour is never the only signal", () => {
    expect(describeRating({ kind: "score", value: 5 })).toMatchObject({ label: "5 out of 5", description: "Very good", tone: "good", score: 5 });
    expect(describeRating({ kind: "score", value: 3 })).toMatchObject({ description: "Generally satisfactory", tone: "ok" });
    expect(describeRating({ kind: "score", value: 0 })).toMatchObject({ description: "Urgent improvement necessary", tone: "poor" });
    expect(describeRating({ kind: "pass" })).toMatchObject({ label: "Pass", tone: "good", score: null });
    expect(describeRating({ kind: "improvement-required" })).toMatchObject({ label: "Improvement required", tone: "poor" });
    expect(describeRating({ kind: "awaiting-inspection" }).tone).toBe("neutral");
  });
});

describe("formatRatingDate", () => {
  it("formats ISO dates in en-GB", () => {
    expect(formatRatingDate("2026-10-27")).toBe("27 Oct 2026");
  });
  it("returns null for missing or invalid dates", () => {
    expect(formatRatingDate(null)).toBeNull();
    expect(formatRatingDate("not a date")).toBeNull();
  });
});
