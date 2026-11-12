import { useState } from "react";
import { useAuth } from "../contexts/useAuth";

const reviewChoices = [
  "Friendly",
  "On time",
  "Helpful",
  "Clear communication",
  "Respectful",
  "Needs improvement",
];

export default function ReviewModal({ event, onClose, onReviewSubmitted }) {
  const { getToken } = useAuth();
  const [rating, setRating] = useState(5);
  const [experienceTags, setExperienceTags] = useState([]);
  const [comment, setComment] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const toggleChoice = (choice) => {
    setExperienceTags((current) =>
      current.includes(choice)
        ? current.filter((value) => value !== choice)
        : [...current, choice],
    );
  };

  const handleSubmit = async (submitEvent) => {
    submitEvent.preventDefault();
    setLoading(true);
    setError("");
    try {
      const token = await getToken();
      const response = await fetch("http://localhost:5000/api/reviews", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          eventId: event._id,
          rating,
          experienceTags,
          comment,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not submit your review.");
      onReviewSubmitted(event._id);
      onClose();
    } catch (requestError) {
      setError(requestError.message || "Could not submit your review.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-backdrop" role="presentation">
      <section
        className="review-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="review-modal-title"
      >
        <div className="review-modal-icon" aria-hidden="true">★</div>
        <span className="section-kicker">Your feedback matters</span>
        <h2 id="review-modal-title">How was your experience?</h2>
        <p className="form-description">
          Rate your companion for the visit to {event.hospitalName}.
        </p>

        <form onSubmit={handleSubmit}>
          <fieldset className="star-rating-group">
            <legend>Overall rating</legend>
            <div className="star-rating" role="radiogroup" aria-label="Overall rating">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  role="radio"
                  aria-checked={rating === star}
                  aria-label={`${star} ${star === 1 ? "star" : "stars"}`}
                  onClick={() => setRating(star)}
                  className={star <= rating ? "star-rating-selected" : ""}
                >
                  ★
                </button>
              ))}
            </div>
            <p className="rating-caption">
              {["", "Needs improvement", "Fair", "Good", "Very good", "Excellent"][rating]}
            </p>
          </fieldset>

          <fieldset className="review-choices">
            <legend>What stood out? <span>Select any that apply</span></legend>
            <div className="review-choice-list">
              {reviewChoices.map((choice) => (
                <label key={choice} className="choice-option">
                  <input
                    type="checkbox"
                    checked={experienceTags.includes(choice)}
                    onChange={() => toggleChoice(choice)}
                  />
                  <span>{choice}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <label className="form-field review-comment">
            <span>Additional comments <small>(optional)</small></span>
            <textarea
              rows="3"
              maxLength={1500}
              value={comment}
              onChange={(inputEvent) => setComment(inputEvent.target.value)}
              placeholder="Share a little more about the support you received."
            />
          </label>
          {error && <p className="inline-form-error" role="alert">{error}</p>}
          <div className="booking-review-actions">
            <button type="button" className="app-secondary-button" onClick={onClose} disabled={loading}>
              Not now
            </button>
            <button type="submit" className="app-primary-button" disabled={loading}>
              {loading ? "Submitting..." : "Submit review"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
