import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../contexts/useAuth";
import { Link } from "react-router-dom";
import AccountMenu from "../components/AccountMenu";
import BrandMark from "../components/BrandMark";
import CancellationModal from "../components/CancellationModal";
import CreateEventForm from "../components/CreateEventForm";
import EventTimer from "../components/EventTimer";
import HelperDashboard from "../components/HelperDashboard";
import HelperKYC from "../components/HelperKYC";
import AdminDashboard from "../components/AdminDashboard";
import ReviewModal from "../components/ReviewModal";
import useSocket from "../hooks/useSocket";
import { formatDateTime } from "../utils/dateTime";
import { getCancellationNotice } from "../utils/cancellationNotice";
import EventDocuments from "../components/EventDocuments";
import ProtectedAudio from "../components/ProtectedAudio";

const API_URL = "http://localhost:5000/api";

export default function Dashboard() {
  const { user, getToken } = useAuth();
  const [role, setRole] = useState(null);
  const [userData, setUserData] = useState(null);
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [reviewEvent, setReviewEvent] = useState(null);
  const [reviewedEvents, setReviewedEvents] = useState([]);
  const [cancelEvent, setCancelEvent] = useState(null);
  const [resumeEvent, setResumeEvent] = useState(null);
  const [resumeRequestVersion, setResumeRequestVersion] = useState(0);
  const [notice, setNotice] = useState("");
  const [noticeTone, setNoticeTone] = useState("success");
  const socket = useSocket();

  const initializeDashboard = useCallback(async () => {
    try {
      const token = await getToken();
      const userResponse = await fetch(`${API_URL}/users/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const userDataResponse = await userResponse.json();
      if (!userResponse.ok) throw new Error(userDataResponse.error || "Could not load your profile.");

      setUserData(userDataResponse.user || null);
      setRole(userDataResponse.user?.role || "patient");
      if (userDataResponse.user?.role === "patient") {
        const [reviewsResponse, eventsResponse] = await Promise.all([
          fetch(`${API_URL}/reviews/mine`, {
            headers: { Authorization: `Bearer ${token}` },
          }),
          fetch(`${API_URL}/events/mine`, {
            headers: { Authorization: `Bearer ${token}` },
          }),
        ]);
        const reviewData = await reviewsResponse.json();
        const eventsData = await eventsResponse.json();
        if (!reviewsResponse.ok) throw new Error(reviewData.error || "Could not load reviews.");
        if (!eventsResponse.ok) throw new Error(eventsData.error || "Could not load requests.");
        setReviewedEvents(reviewData.reviews.map((review) => String(review.eventId)));
        setEvents(eventsData.events);
      }
    } catch (error) {
      console.error("Could not initialize dashboard:", error);
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) return initializeDashboard();
      return undefined;
    });
    return () => {
      active = false;
    };
  }, [initializeDashboard]);

  useEffect(() => {
    if (!socket) return undefined;
    const updateEvent = ({ event, message }) => {
      setEvents((current) =>
        [event, ...current.filter((item) => item._id !== event._id)],
      );
      const isPatientEvent = role === "patient" && event.patientId === userData?.accountId;
      if (isPatientEvent && message) {
        setNotice(message);
        setNoticeTone(event.status === "cancelled" && event.penaltyAmount > 0 ? "danger" : "success");
      }
      if (isPatientEvent && event.status === "accepted") {
        setNotice("A helper accepted your request. No cancellation penalty was applied.");
        setNoticeTone("success");
      }
      if (isPatientEvent && event.status === "cancelled") {
        const penalty = Number(event.penaltyAmount || 0);
        setNotice(getCancellationNotice(event));
        setNoticeTone(penalty > 0 ? "danger" : "success");
      }
    };
    socket.on("event:accepted", updateEvent);
    socket.on("event:started", updateEvent);
    socket.on("event:completed", updateEvent);
    socket.on("event:cancelled", updateEvent);
    socket.on("event:penalty-updated", updateEvent);
    return () => {
      socket.off("event:accepted", updateEvent);
      socket.off("event:started", updateEvent);
      socket.off("event:completed", updateEvent);
      socket.off("event:cancelled", updateEvent);
      socket.off("event:penalty-updated", updateEvent);
    };
  }, [role, socket, userData?.accountId]);

  const handleEventCreated = (newEvent) => {
    if (newEvent.status !== "pending_payment") setResumeEvent(null);
    setEvents((current) => [
      newEvent,
      ...current.filter((event) => event._id !== newEvent._id),
    ]);
  };

  const handleCancelled = (event) => {
    setEvents((current) =>
      current.map((item) => item._id === event._id ? { ...item, ...event } : item),
    );
    setCancelEvent(null);
    setNotice(getCancellationNotice(event));
    setNoticeTone(event.penaltyAmount > 0 ? "danger" : "success");
  };

  const resumePayment = (event) => {
    setResumeEvent(event);
    setResumeRequestVersion((version) => version + 1);
  };

  if (loading) {
    return (
      <div className="loading-screen" role="status">
        <BrandMark />
        <p>Getting your care space ready</p>
      </div>
    );
  }

  return (
    <div className="workspace-shell">
      <nav className="workspace-nav">
        <Link to="/" className="brand-lockup workspace-brand" aria-label="MediHelp home">
          <BrandMark />
          <span>MediHelp</span>
          <span className="workspace-role-label">
            {role === "patient" ? "Patient" : role === "admin" ? "Admin" : "Helper"}
          </span>
          {role === "helper" && (
            <span className="rating-badge">★ {userData?.avgRating || "New"}</span>
          )}
        </Link>
        <div className="workspace-nav-actions">
          <Link to="/select-role" className="switch-role">Switch Role</Link>
          <AccountMenu />
        </div>
      </nav>

      <main className="workspace-main">
        {notice && (
          <div className={`workspace-notice ${noticeTone === "danger" ? "workspace-notice-danger" : ""}`} role={noticeTone === "danger" ? "alert" : "status"}>
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice("")} aria-label="Dismiss notification">×</button>
          </div>
        )}
        <div className="workspace-welcome">
          <span className="section-kicker">Your MediHelp space</span>
          <h2>Welcome, {user?.firstName || "there"}.</h2>
          <p>
            {role === "patient"
              ? "Arrange a little extra support for your next hospital visit."
              : role === "helper"
                ? "Your care and time can make someone’s day easier."
                : "Review and support the MediHelp community."}
          </p>
        </div>

        {role === "patient" ? (
          <>
            <CreateEventForm
              key={`${resumeEvent?._id || "new-request"}-${resumeRequestVersion}`}
              onEventCreated={handleEventCreated}
              resumeEvent={resumeEvent}
            />
            <div className="workspace-section-heading">
              <h3>Your requests</h3>
              <p>Keep track of the support you’ve arranged.</p>
            </div>
            {events.length === 0 ? (
              <div className="empty-state">No requests yet. Your new request will appear here.</div>
            ) : (
              <div className="space-y-4">
                {events.map((event) => (
                  <article key={event._id} className="request-card">
                    <div className="flex justify-between items-start mb-2">
                      <div>
                        <h4>{event.hospitalName}</h4>
                        <p className="job-meta">
                          {formatDateTime(event.date)} · {event.durationHours} hours · ₹{event.amount}
                        </p>
                      </div>
                      <span className={`status-pill ${
                        event.status === "open"
                          ? "status-open"
                          : event.status === "pending_payment"
                            ? "status-pending"
                            : event.status === "completed"
                              ? "status-complete"
                              : event.status === "cancelled"
                                ? "status-cancelled"
                                : "status-active"
                      }`}>
                        {event.status.replace("_", " ").toUpperCase()}
                      </span>
                    </div>
                    <div className="tag-list">
                      {event.requirements.map((requirement) => (
                        <span key={requirement}>{requirement}</span>
                      ))}
                    </div>
                    {event.voiceNote?.fileId && (
                      <div className="mt-3">
                        <ProtectedAudio eventId={event._id} />
                      </div>
                    )}
                    <EventDocuments eventId={event._id} attachments={event.attachments} />
                    {event.adminPenaltyAdjustmentReason && event.status !== "cancelled" && (
                      <p className="penalty-adjustment-note">
                        Admin penalty adjustment: {event.adminPenaltyAdjustmentAmount > 0 ? "+" : ""}₹{event.adminPenaltyAdjustmentAmount || 0}
                        {" — "}{event.adminPenaltyAdjustmentReason}
                      </p>
                    )}

                    {event.status === "pending_payment" && (
                      <div className="info-panel mt-3 flex flex-wrap items-center justify-between gap-3">
                        <span>Payment is needed before helpers can see this request.</span>
                        <button className="app-primary-button" onClick={() => resumePayment(event)}>
                          Continue to payment
                        </button>
                      </div>
                    )}

                    {(event.status === "accepted" || event.status === "ongoing") && (
                      <div className="info-panel mt-3 flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <strong>{event.status === "ongoing" ? "Event in progress" : "Helper assigned"}</strong>
                          <br />
                          {event.helperPhone ? (
                            <a className="call-helper-link" href={`tel:${event.helperPhone}`}>
                              Call helper · {event.helperPhone}
                            </a>
                          ) : (
                            <span>Phone: {event.helperPhone || "Loading..."}</span>
                          )}
                          <br />
                          <span className="meeting-code-patient">
                            Your 4-digit start code: <strong>{event.meetingCode}</strong>
                            <small> · Share it with the helper when you meet.</small>
                          </span>
                        </div>
                        <button className="app-danger-button" onClick={() => setCancelEvent(event)}>
                          Cancel request
                        </button>
                      </div>
                    )}

                    {event.status === "ongoing" && event.endsAt && (
                      <div className="mt-3"><EventTimer endsAt={event.endsAt} /></div>
                    )}

                    {(event.status === "open" || event.status === "pending_payment") && (
                      <div className="request-cancel-row">
                        {event.status === "open" && (
                          <span className="job-meta">
                            No helper has accepted yet. Cancellation has no penalty.
                          </span>
                        )}
                        <button className="app-danger-button" onClick={() => setCancelEvent(event)}>
                          Cancel request
                        </button>
                      </div>
                    )}

                    {event.status === "cancelled" && (
                      <div className="cancellation-summary">
                        <strong>Cancelled by {event.cancellationBy || "a participant"}</strong>
                        <p>{event.cancellationReasons?.join(", ")}</p>
                        {event.cancellationMessage && <p>{event.cancellationMessage}</p>}
                        <small>
                          Penalty: {event.appliedPenaltyPercent || 0}% (₹{event.penaltyAmount || 0}) · Applied to: {event.penaltyChargedTo ? event.penaltyChargedTo === event.patientId ? "patient" : "helper" : "none"} · Refund: {event.refundStatus}
                        </small>
                        {event.adminPenaltyAdjustmentReason && (
                          <small>Admin adjustment: {event.adminPenaltyAdjustmentAmount > 0 ? "+" : ""}₹{event.adminPenaltyAdjustmentAmount || 0} — {event.adminPenaltyAdjustmentReason}</small>
                        )}
                      </div>
                    )}

                    {event.status === "completed" && (
                      <div className="info-panel mt-3 flex flex-wrap items-center justify-between gap-3">
                        <span>Job completed</span>
                        {!reviewedEvents.includes(String(event._id)) && (
                          <button
                            onClick={() => setReviewEvent(event)}
                            className="app-secondary-button"
                          >
                            ★ Leave review
                          </button>
                        )}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </>
        ) : role === "admin" ? (
          <AdminDashboard socket={socket} />
        ) : (
          <>
            {!userData?.isApproved ? (
              <HelperKYC userData={userData} onRefresh={initializeDashboard} />
            ) : (
              <HelperDashboard socket={socket} />
            )}
          </>
        )}
      </main>

      {reviewEvent && (
        <ReviewModal
          event={reviewEvent}
          onClose={() => setReviewEvent(null)}
          onReviewSubmitted={(id) =>
            setReviewedEvents((current) => [...new Set([...current, String(id)])])
          }
        />
      )}
      {cancelEvent && (
        <CancellationModal
          event={cancelEvent}
          role="patient"
          onClose={() => setCancelEvent(null)}
          onCancelled={handleCancelled}
        />
      )}
    </div>
  );
}
