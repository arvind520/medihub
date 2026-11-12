import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../contexts/useAuth";
import { formatDateTime } from "../utils/dateTime";

const API_URL = "http://localhost:5000/api";

export default function AdminDashboard({ socket }) {
  const { getToken } = useAuth();
  const [tab, setTab] = useState("helpers");
  const [helpers, setHelpers] = useState([]);
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyAccountId, setBusyAccountId] = useState(null);
  const [savingEventId, setSavingEventId] = useState(null);
  const [penalties, setPenalties] = useState({});
  const [rejectingHelper, setRejectingHelper] = useState(null);
  const [rejectReason, setRejectReason] = useState("");

  const fetchAdminData = useCallback(async () => {
    try {
      const token = await getToken();
      setError("");
      const headers = { Authorization: `Bearer ${token}` };
      const [helpersResponse, eventsResponse] = await Promise.all([
        fetch(`${API_URL}/admin/helpers`, { headers }),
        fetch(`${API_URL}/admin/events`, { headers }),
      ]);
      const helperData = await helpersResponse.json();
      const eventData = await eventsResponse.json();
      if (!helpersResponse.ok) throw new Error(helperData.error || "Could not load helper applications.");
      if (!eventsResponse.ok) throw new Error(eventData.error || "Could not load event details.");
      setHelpers(helperData.helpers);
      setEvents(eventData.events);
      setPenalties(Object.fromEntries(eventData.events.map((event) => [
        event._id,
        {
          cancellationPenaltyPercent: event.cancellationPenaltyPercent ?? 10,
          startedCancellationPenaltyPercent: event.startedCancellationPenaltyPercent ?? 20,
          adminPenaltyAdjustmentAmount: event.adminPenaltyAdjustmentAmount ?? 0,
          adminPenaltyAdjustmentReason: event.adminPenaltyAdjustmentReason ?? "",
        },
      ])));
    } catch (requestError) {
      setError(requestError.message || "Could not load admin information.");
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) return fetchAdminData();
      return undefined;
    });
    return () => {
      active = false;
    };
  }, [fetchAdminData]);

  useEffect(() => {
    if (!socket) return undefined;
    const upsertEvent = ({ event }) => {
      setEvents((current) => [
        event,
        ...current.filter((item) => item._id !== event._id),
      ]);
      setPenalties((current) => ({
        ...current,
        [event._id]: current[event._id] || {
          cancellationPenaltyPercent: event.cancellationPenaltyPercent ?? 10,
          startedCancellationPenaltyPercent: event.startedCancellationPenaltyPercent ?? 20,
          adminPenaltyAdjustmentAmount: event.adminPenaltyAdjustmentAmount ?? 0,
          adminPenaltyAdjustmentReason: event.adminPenaltyAdjustmentReason ?? "",
        },
      }));
    };
    const updateEvent = ({ event }) => {
      setEvents((current) => [
        { ...current.find((item) => item._id === event._id), ...event },
        ...current.filter((item) => item._id !== event._id),
      ]);
      setPenalties((current) => ({
        ...current,
        [event._id]: {
          cancellationPenaltyPercent: event.cancellationPenaltyPercent ?? 10,
          startedCancellationPenaltyPercent: event.startedCancellationPenaltyPercent ?? 20,
          adminPenaltyAdjustmentAmount: event.adminPenaltyAdjustmentAmount ?? 0,
          adminPenaltyAdjustmentReason: event.adminPenaltyAdjustmentReason ?? "",
        },
      }));
    };
    const refresh = () => fetchAdminData();
    socket.on("connect", refresh);
    socket.on("event:created", upsertEvent);
    socket.on("event:accepted", updateEvent);
    socket.on("event:started", updateEvent);
    socket.on("event:completed", updateEvent);
    socket.on("event:cancelled", updateEvent);
    socket.on("event:penalty-updated", updateEvent);
    return () => {
      socket.off("connect", refresh);
      socket.off("event:created", upsertEvent);
      socket.off("event:accepted", updateEvent);
      socket.off("event:started", updateEvent);
      socket.off("event:completed", updateEvent);
      socket.off("event:cancelled", updateEvent);
      socket.off("event:penalty-updated", updateEvent);
    };
  }, [fetchAdminData, socket]);

  const reviewHelper = async (accountId, action) => {
    setBusyAccountId(accountId);
    setError("");
    try {
      const token = await getToken();
      const response = await fetch(`${API_URL}/admin/${action}/${accountId}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ reason: rejectReason }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || `Could not ${action} helper.`);
      setHelpers((current) => current.filter((helper) => helper.accountId !== accountId));
      setRejectingHelper(null);
      setRejectReason("");
    } catch (requestError) {
      setError(requestError.message || `Could not ${action} helper.`);
    } finally {
      setBusyAccountId(null);
    }
  };

  const savePenaltySettings = async (eventId) => {
    setSavingEventId(eventId);
    setError("");
    try {
      const token = await getToken();
      const response = await fetch(`${API_URL}/admin/events/${eventId}/penalties`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(penalties[eventId]),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save penalty settings.");
      setEvents((current) => current.map((item) => item._id === eventId ? data.event : item));
      setPenalties((current) => ({
        ...current,
        [eventId]: {
          cancellationPenaltyPercent: data.event.cancellationPenaltyPercent,
          startedCancellationPenaltyPercent: data.event.startedCancellationPenaltyPercent,
          adminPenaltyAdjustmentAmount: data.event.adminPenaltyAdjustmentAmount,
          adminPenaltyAdjustmentReason: data.event.adminPenaltyAdjustmentReason,
        },
      }));
    } catch (requestError) {
      setError(requestError.message || "Could not save penalty settings.");
    } finally {
      setSavingEventId(null);
    }
  };

  const updatePenalty = (eventId, field, value) => {
    setPenalties((current) => ({
      ...current,
      [eventId]: {
        ...current[eventId],
        [field]: field === "adminPenaltyAdjustmentReason"
          ? value
          : value === ""
            ? ""
            : Number(value),
      },
    }));
  };

  if (loading) return <p>Loading admin workspace...</p>;

  return (
    <div className="workspace-card admin-card">
      <span className="section-kicker">Community care</span>
      <h2 className="form-title mt-2">Admin workspace</h2>
      <p className="form-description">
        Review helper verification and event cancellation details.
      </p>
      <div className="admin-tabs" role="tablist" aria-label="Admin sections">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "helpers"}
          className={tab === "helpers" ? "admin-tab admin-tab-active" : "admin-tab"}
          onClick={() => setTab("helpers")}
        >
          Helper verification ({helpers.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "events"}
          className={tab === "events" ? "admin-tab admin-tab-active" : "admin-tab"}
          onClick={() => setTab("events")}
        >
          Event details ({events.length})
        </button>
      </div>
      {error && <p className="inline-form-error" role="alert">{error}</p>}

      {tab === "helpers" ? (
        helpers.length === 0 ? (
          <div className="empty-state">No pending verification requests.</div>
        ) : (
          <div className="space-y-4">
            {helpers.map((helper) => (
              <article key={helper.accountId} className="admin-helper-row">
                <div>
                  <p className="admin-helper-name">{helper.firstName} {helper.lastName} · {helper.email}</p>
                  <p className="admin-helper-document">Phone: {helper.phone || "Not provided"}</p>
                  <p className="admin-helper-document">ID document: {helper.kycDocument || "Not provided"}</p>
                </div>
                <div className="admin-helper-actions">
                  <button
                    type="button"
                    onClick={() => reviewHelper(helper.accountId, "approve")}
                    disabled={busyAccountId === helper.accountId}
                    className="app-primary-button"
                  >
                    {busyAccountId === helper.accountId ? "Saving..." : "Approve"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setRejectingHelper(helper)}
                    disabled={busyAccountId === helper.accountId}
                    className="app-danger-button"
                  >
                    Reject
                  </button>
                </div>
              </article>
            ))}
          </div>
        )
      ) : events.length === 0 ? (
        <div className="empty-state">No event records are available.</div>
      ) : (
        <div className="admin-event-list">
          {events.map((event) => (
            <article key={event._id} className="admin-event-card">
              <div className="active-job-heading">
                <div>
                  <h3>{event.hospitalName}</h3>
                  <p className="job-meta">
                    {formatDateTime(event.date)} · {event.durationHours} hours · ₹{event.amount}
                  </p>
                </div>
                <span className={`status-pill ${event.status === "completed" ? "status-complete" : "status-active"}`}>
                  {event.status.replace("_", " ").toUpperCase()}
                </span>
              </div>
              <p className="admin-event-meta">
                Patient: {event.patientId} · Helper: {event.helperId || "Not assigned"}
              </p>
              <div className="admin-event-timeline">
                <span>Accepted: {event.acceptedAt ? formatDateTime(event.acceptedAt) : "—"}</span>
                <span>Started: {event.startedAt ? formatDateTime(event.startedAt) : "—"}</span>
                <span>Completed: {event.completedAt ? formatDateTime(event.completedAt) : "—"}</span>
              </div>
              {event.status === "cancelled" && (
                <div className="cancellation-summary">
                  <strong>Cancelled by {event.cancellationBy || "a participant"}</strong>
                  <p>Reasons: {event.cancellationReasons?.join(", ") || "Not provided"}</p>
                  <p>Details: {event.cancellationMessage || "None"}</p>
                  <small>
                    Applied: {event.appliedPenaltyPercent || 0}% · ₹{event.penaltyAmount || 0} · Applied to: {event.penaltyChargedTo ? event.penaltyChargedTo === event.patientId ? "patient" : "helper" : "none"}
                  </small>
                  {event.adminPenaltyAdjustmentReason && (
                    <small>Admin adjustment: {event.adminPenaltyAdjustmentAmount > 0 ? "+" : ""}₹{event.adminPenaltyAdjustmentAmount || 0} — {event.adminPenaltyAdjustmentReason}</small>
                  )}
                  {event.refundStatus === "failed" && (
                    <p className="inline-form-error">Refund needs manual review.</p>
                  )}
                </div>
              )}
              <div className="admin-penalty-settings">
                <label className="form-field">
                  <span>Penalty before event starts (%)</span>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={penalties[event._id]?.cancellationPenaltyPercent ?? ""}
                    disabled={["cancelled", "completed"].includes(event.status)}
                    onChange={(inputEvent) => updatePenalty(event._id, "cancellationPenaltyPercent", inputEvent.target.value)}
                  />
                </label>
                <label className="form-field">
                  <span>Penalty after event starts (%)</span>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={penalties[event._id]?.startedCancellationPenaltyPercent ?? ""}
                    disabled={["cancelled", "completed"].includes(event.status)}
                    onChange={(inputEvent) => updatePenalty(event._id, "startedCancellationPenaltyPercent", inputEvent.target.value)}
                  />
                </label>
                <label className="form-field">
                  <span>Fixed adjustment (₹; + to add, − to reduce)</span>
                  <input
                    type="number"
                    min={-event.amount}
                    max={event.amount}
                    step="0.01"
                    value={penalties[event._id]?.adminPenaltyAdjustmentAmount ?? ""}
                    disabled={["cancelled", "completed"].includes(event.status)}
                    onChange={(inputEvent) => updatePenalty(event._id, "adminPenaltyAdjustmentAmount", inputEvent.target.value)}
                  />
                </label>
                <label className="form-field admin-penalty-reason">
                  <span>Adjustment reason (required for non-zero adjustment)</span>
                  <input
                    type="text"
                    maxLength={500}
                    value={penalties[event._id]?.adminPenaltyAdjustmentReason ?? ""}
                    disabled={["cancelled", "completed"].includes(event.status)}
                    onChange={(inputEvent) => updatePenalty(event._id, "adminPenaltyAdjustmentReason", inputEvent.target.value)}
                  />
                </label>
                <button
                  type="button"
                  className="app-secondary-button"
                  disabled={savingEventId === event._id || ["cancelled", "completed"].includes(event.status)}
                  onClick={() => savePenaltySettings(event._id)}
                >
                  {savingEventId === event._id ? "Saving..." : "Save penalty terms"}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {rejectingHelper && (
        <div className="modal-backdrop" role="presentation">
          <section className="cancellation-modal" role="dialog" aria-modal="true" aria-labelledby="reject-helper-title">
            <span className="section-kicker">Helper verification</span>
            <h2 id="reject-helper-title">Reject this application?</h2>
            <p className="form-description">
              {rejectingHelper.firstName} will need to correct their information before applying again.
            </p>
            <label className="form-field">
              <span>Reason (optional)</span>
              <textarea rows="3" maxLength={500} value={rejectReason} onChange={(event) => setRejectReason(event.target.value)} />
            </label>
            <div className="booking-review-actions">
              <button type="button" className="app-secondary-button" onClick={() => setRejectingHelper(null)}>
                Go back
              </button>
              <button
                type="button"
                className="app-danger-button"
                disabled={busyAccountId === rejectingHelper.accountId}
                onClick={() => reviewHelper(rejectingHelper.accountId, "reject")}
              >
                {busyAccountId === rejectingHelper.accountId ? "Rejecting..." : "Confirm rejection"}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
