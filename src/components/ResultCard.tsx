import { formatRatingDate } from "../lib/rating";
import type { Establishment } from "../lib/types";
import { RatingBadge } from "./RatingBadge";

const SCHEME_NAME = {
  FHRS: "Food Hygiene Rating Scheme (England, Wales and Northern Ireland)",
  FHIS: "Food Hygiene Information Scheme (Scotland)",
} as const;

export function ResultCard({ establishment: e }: { establishment: Establishment }) {
  const date = formatRatingDate(e.ratingDate);
  return (
    <article className="card" aria-labelledby={`name-${e.id}`}>
      <div className="card-main">
        <h3 id={`name-${e.id}`}>{e.name}</h3>
        {e.businessType && <p className="muted">{e.businessType}</p>}
        <p>
          <span className="visually-hidden">Address: </span>
          {e.address || "Address not published"}
        </p>
        <p className="muted small">
          {date ? (
            <>
              Rated on <time dateTime={e.ratingDate ?? undefined}>{date}</time>
            </>
          ) : (
            "No rating date published"
          )}
          {e.authority && <> · {e.authority} council</>}
          {e.scheme && (
            <>
              {" "}
              · <abbr title={SCHEME_NAME[e.scheme]}>{e.scheme}</abbr>
            </>
          )}
        </p>
      </div>
      <RatingBadge rating={e.rating} />
    </article>
  );
}
