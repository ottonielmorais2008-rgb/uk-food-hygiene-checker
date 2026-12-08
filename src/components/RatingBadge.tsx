import { describeRating } from "../lib/rating";
import type { Rating } from "../lib/types";

/** Shows the rating as text first; the pips and colour only reinforce it. */
export function RatingBadge({ rating }: { rating: Rating }) {
  const view = describeRating(rating);
  return (
    <div className={`rating rating-${view.tone}`}>
      <p className="rating-label">
        <span className="visually-hidden">Hygiene rating: </span>
        {view.label}
      </p>
      <p className="rating-description">{view.description}</p>
      {view.score !== null && (
        <span className="pips" aria-hidden="true">
          {[1, 2, 3, 4, 5].map((n) => (
            <span key={n} className={n <= (view.score ?? 0) ? "pip pip-on" : "pip"} />
          ))}
        </span>
      )}
    </div>
  );
}
