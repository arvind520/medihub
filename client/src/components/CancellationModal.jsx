import { useState } from "react";
import { useAuth } from "../contexts/useAuth";

const reasonsByRole = {
  patient: [
    "My plans changed",
    "I no longer need assistance",
    "The helper is delayed",
    "I cannot reach the helper",
    "I feel unsafe or uncomfortable",
    "Other",
  ],
  helper: [
    "I am unable to attend",
    "Scheduling conflict",
    "The patient is unreachable",
    "The request details changed",
    "I feel unsafe or uncomfortable",
    "Other",
  ],
};

export default function CancellationModal({ event, role, onClose, onCancelled }) {
  const { getToken } = useAuth();
  const [reasons, setReasons] = useState([]);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const afterStart = event.status === "ongoing";
  const penaltyPercent = afterStart
    ? event.startedCancellationPenaltyPercent ?? 20
    : ["open", "pending_payment"].includes(event.status)
      ? 0
      : event.cancellationPenaltyPercent ?? 10;
  const penaltyStageApplies = event.status === "accepted" || event.status === "ongoing";
  const basePenalty = (Number(event.amount || 0) * penaltyPercent) / 100;
  const adjustment = penaltyStageApplies ? Number(event.adminPenaltyAdjustmentAmount || 0) : 0;
  const penaltyAmount = Math.max(0, Math.min(Number(event.amount || 0), basePenalty + adjustment));
  const chargedTo = role === "patient" ? "you (the patient)" : "you (the helper)";

  const toggleReason = (reason) => {
    setReasons((current) =>
      current.includes(reason)
        ? current.filter((value) => value !== reason)
        : [...current, reason],
    );
  };

  const submitCancellation = async (submitEvent) => {
    submitEvent.preventDefault();
    if (reasons.length === 0) {
      setError("Select at least one reason to continue.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const token = await getToken();
      const response = await fetch(`http://localhost:5000/api/events/${event._id}/cancel`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ reasons, message }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not cancel this request.");
      onCancelled(data.event, data.message);
    } catch (requestError) {
      setError(requestError.message || "Could not cancel this request.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-backdrop" role="presentation">
      <section
        className="cancellation-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cancel-request-title"
      >
        <span className="section-kicker">Request cancellation</span>
        <h2 id="cancel-request-title">Why are you cancelling?</h2>
        <p className="form-description">
          {penaltyPercent === 0
            ? event.status === "pending_payment"
              ? "Payment has not been completed, so cancelling this request has no penalty."
              : "This request is still open, so there is no cancellation penalty."
            : `If you cancel, ₹${penaltyAmount.toFixed(2)} will be assigned to ${chargedTo}.`}
        </p>
        {penaltyStageApplies && role === "patient" && penaltyAmount > 0 && (
          <p className="form-description">This amount will be deducted from your refund.</p>
        )}
        {penaltyStageApplies && role === "helper" && penaltyAmount > 0 && (
          <p className="form-description">This amount is recorded against your helper penalty balance for admin follow-up.</p>
        )}
        {event.adminPenaltyAdjustmentReason && penaltyStageApplies && (
          <p className="penalty-adjustment-note">
            Admin adjustment: {adjustment > 0 ? "+" : ""}₹{adjustment} — {event.adminPenaltyAdjustmentReason}
          </p>
        )}
        <form onSubmit={submitCancellation}>
          <fieldset className="cancellation-reasons">
            <legend>Select all that apply</legend>
            {reasonsByRole[role].map((reason) => (
              <label key={reason} className="choice-option">
                <input
                  type="checkbox"
                  checked={reasons.includes(reason)}
                  onChange={() => toggleReason(reason)}
                />
                <span>{reason}</span>
              </label>
            ))}
          </fieldset>
          <label className="form-field cancellation-message">
            <span>Additional details (optional)</span>
            <textarea
              rows="3"
              maxLength={1000}
              value={message}
              onChange={(inputEvent) => setMessage(inputEvent.target.value)}
              placeholder="Share any context that may help our support team."
            />
          </label>
          {error && <p className="inline-form-error" role="alert">{error}</p>}
          <div className="booking-review-actions">
            <button type="button" className="app-secondary-button" onClick={onClose} disabled={loading}>
              Keep request
            </button>
            <button type="submit" className="app-danger-button" disabled={loading}>
              {loading ? "Cancelling..." : "Confirm cancellation"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
