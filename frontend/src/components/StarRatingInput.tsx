export interface RatingSummaryBadgeProps {
  averageRating: number | null;
  reviewCount: number;
}

export function RatingSummaryBadge({ averageRating, reviewCount }: RatingSummaryBadgeProps) {
  if (reviewCount === 0 || averageRating === null) {
    return <span className="rating-summary rating-summary--empty">No reviews yet</span>;
  }

  return (
    <span className="rating-summary" aria-label={`Rated ${averageRating} out of 5 from ${reviewCount} reviews`}>
      <span className="rating-star-icon" aria-hidden="true">
        &#9733;
      </span>
      <strong>{averageRating.toFixed(1)}</strong>
      <span className="rating-count">
        ({reviewCount} {reviewCount === 1 ? 'review' : 'reviews'})
      </span>
    </span>
  );
}

export interface StarRatingInputProps {
  value: number;
  onChange: (rating: number) => void;
  disabled?: boolean;
}

export function StarRatingInput({ value, onChange, disabled = false }: StarRatingInputProps) {
  return (
    <div className="star-rating-group" role="radiogroup" aria-label="Select rating from 1 to 5 stars">
      {[1, 2, 3, 4, 5].map((star) => {
        const selected = star <= value;
        return (
          <button
            key={star}
            type="button"
            role="radio"
            aria-checked={value === star}
            aria-label={`${star} ${star === 1 ? 'star' : 'stars'}`}
            disabled={disabled}
            className={`star-rating-btn${selected ? ' star-rating-btn--active' : ''}`}
            onClick={() => onChange(star)}
          >
            &#9733;
          </button>
        );
      })}
    </div>
  );
}
