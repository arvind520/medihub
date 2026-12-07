import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../contexts/useAuth";
import HelperActiveJobs from "./HelperActiveJobs";
import { formatDateTime } from "../utils/dateTime";
import { getCancellationNotice } from "../utils/cancellationNotice";
import ProtectedAudio from "./ProtectedAudio";

const API_URL = "http://localhost:5000/api";

export default function HelperDashboard({ socket }) {
  const { getToken } = useAuth();
  const [events, setEvents] = useState([]);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [acceptingId, setAcceptingId] = useState(null);
  const [acceptedEvent, setAcceptedEvent] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [noticeTone, setNoticeTone] = useState("success");

  const fetchOpenEvents = useCallback(async () => {
    try {
      const token = await getToken();
      const response = await fetch(`${API_URL}/events/open`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load available jobs.");
      setEvents(data.events);
      setError("");
    } catch (requestError) {
      setError(requestError.message || "Could not load available jobs.");
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  const fetchHistory = useCallback(async () => {
    try {
      const token = await getToken();
      const response = await fetch(`${API_URL}/events/helper/history`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load event history.");
      setHistory(data.events);
    } catch (requestError) {
      console.error("Failed to load helper event history:", requestError);
    }
  }, [getToken]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      fetchOpenEvents();
      fetchHistory();
    });
    return () => {
      active = false;
    };
  }, [fetchHistory, fetchOpenEvents]);

  useEffect(() => {
    if (!socket) return undefined;
    const handleCreated = ({ event }) => {
      setEvents((current) =>
        current.some((item) => item._id === event._id) ? current : [event, ...current],
      );
    };
    const handleAccepted = ({ event, message }) => {
      setEvents((current) => current.filter((item) => item._id !== event._id));
      setAcceptedEvent(event);
      setNotice(message || "You accepted this request. The event timer starts when the patient’s code is verified.");
      setNoticeTone("success");
    };
    const handleCancelled = ({ event }) => {
      setEvents((current) => current.filter((item) => item._id !== event._id));
      setHistory((current) => [
        event,
        ...current.filter((item) => item._id !== event._id),
      ]);
      setNotice(getCancellationNotice(event));
      setNoticeTone(event.penaltyAmount > 0 ? "danger" : "success");
    };
    const handlePenaltyUpdated = ({ event }) => {
      setEvents((current) => current.map((item) => item._id === event._id ? { ...item, ...event } : item));
    };
    const handleStarted = ({ event }) => setAcceptedEvent(event);
    socket.on("event:created", handleCreated);
    socket.on("event:accepted", handleAccepted);
    socket.on("event:cancelled", handleCancelled);
    socket.on("event:started", handleStarted);
    socket.on("event:penalty-updated", handlePenaltyUpdated);
    return () => {
      socket.off("event:created", handleCreated);
      socket.off("event:accepted", handleAccepted);
      socket.off("event:cancelled", handleCancelled);
      socket.off("event:started", handleStarted);
      socket.off("event:penalty-updated", handlePenaltyUpdated);
    };
  }, [socket]);

  const handleAccept = async (eventId) => {
    setAcceptingId(eventId);
    setError("");
    try {
      const token = await getToken();
      const response = await fetch(`${API_URL}/events/${eventId}/accept`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not accept this request.");
      setEvents((current) => current.filter((event) => event._id !== eventId));
      setAcceptedEvent(data.event);
      setNotice("You accepted this request. The event timer starts when the patient’s code is verified.");
      setNoticeTone("success");
    } catch (requestError) {
      setError(requestError.message || "Could not accept this request.");
      fetchOpenEvents();
    } finally {
      setAcceptingId(null);
    }
  };

  const addHistoryEvent = useCallback((event) => {
    setHistory((current) => [event, ...current.filter((item) => item._id !== event._id)]);
    if (event.status === "cancelled") {
      setNotice(getCancellationNotice(event));
      setNoticeTone(event.penaltyAmount > 0 ? "danger" : "success");
    }
  }, []);

  if (loading) {
    return (
      <div className="helper-view">
        <p className="text-center mt-10">Loading your requests...</p>
      </div>
    );
  }

  return (
    <div className="helper-view">
      {notice && (
        <div className={`workspace-notice ${noticeTone === "danger" ? "workspace-notice-danger" : ""}`} role={noticeTone === "danger" ? "alert" : "status"}>
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice("")} aria-label="Dismiss notification">×</button>
        </div>
      )}
      <HelperActiveJobs
        socket={socket}
        acceptedEvent={acceptedEvent}
        onCancelled={addHistoryEvent}
        onCompleted={addHistoryEvent}
      />
      <section>
        <div className="workspace-section-heading mt-0">
          <h3>Available jobs</h3>
          <p>Requests from people looking for a helping hand.</p>
        </div>
        {error && <p className="inline-form-error" role="alert">{error}</p>}
        {events.length === 0 ? (
          <div className="empty-state">No open requests right now. New paid requests appear here automatically.</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {events.map((event) => (
              <article key={event._id} className="job-card flex flex-col justify-between">
                <div>
                  <h4>{event.hospitalName}</h4>
                  <p className="job-meta">
                    {formatDateTime(event.date)} · {event.durationHours} hours
                  </p>
                  <div className="tag-list mb-4">
                    {event.requirements.map((requirement) => (
                      <span key={requirement}>{requirement}</span>
                    ))}
                  </div>
                  {event.notes && <p className="job-meta italic mb-4">{event.notes}</p>}
                  {event.voiceNote?.fileId && <ProtectedAudio eventId={event._id} />}
                  {event.adminPenaltyAdjustmentReason && (
                    <p className="penalty-adjustment-note">
                      Admin penalty adjustment: {event.adminPenaltyAdjustmentAmount > 0 ? "+" : ""}₹{event.adminPenaltyAdjustmentAmount || 0}
                      {" — "}{event.adminPenaltyAdjustmentReason}
                    </p>
                  )}
                </div>
                <div className="job-footer">
                  <span className="job-price">₹{event.amount}</span>
                  <button
                    onClick={() => handleAccept(event._id)}
                    disabled={acceptingId === event._id}
                    className="app-primary-button"
                  >
                    {acceptingId === event._id ? "Accepting..." : "Accept job"}
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="helper-history-section">
        <div className="workspace-section-heading">
          <h3>Event history</h3>
          <p>Your completed and cancelled assignments.</p>
        </div>
        {history.length === 0 ? (
          <div className="empty-state">Completed and cancelled assignments will appear here.</div>
        ) : (
          <div className="space-y-3">
            {history.map((event) => (
              <article key={event._id} className="request-card helper-history-card">
                <div className="active-job-heading">
                  <div>
                    <h4>{event.hospitalName}</h4>
                    <p className="job-meta">
                      {formatDateTime(event.date)} · {event.durationHours} hours
                    </p>
                  </div>
                  <span className={`status-pill ${event.status === "completed" ? "status-complete" : "status-active"}`}>
                    {event.status.toUpperCase()}
                  </span>
                </div>
                {event.status === "cancelled" && (
                  <>
                    <p className="job-meta">
                      Cancelled by {event.cancellationBy || "a participant"}:{" "}
                      {event.cancellationReasons?.join(", ")}{" "}
                      {event.cancellationMessage && `· ${event.cancellationMessage}`}
                    </p>
                    <p className="job-meta">
                      Penalty: ₹{event.penaltyAmount || 0} · Applied to: {event.penaltyChargedTo ? event.penaltyChargedTo === event.helperId ? "helper" : "patient" : "none"}
                    </p>
                    {event.adminPenaltyAdjustmentReason && (
                      <p className="penalty-adjustment-note">
                        Admin adjustment: {event.adminPenaltyAdjustmentAmount > 0 ? "+" : ""}₹{event.adminPenaltyAdjustmentAmount || 0}
                        {" — "}{event.adminPenaltyAdjustmentReason}
                      </p>
                    )}
                  </>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
