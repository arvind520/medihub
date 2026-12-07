import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../contexts/useAuth";
import CancellationModal from "./CancellationModal";
import EventTimer from "./EventTimer";
import { formatDateTime } from "../utils/dateTime";
import EventDocuments from "./EventDocuments";
import ProtectedAudio from "./ProtectedAudio";

const API_URL = "http://localhost:5000/api";

export default function HelperActiveJobs({
  socket,
  acceptedEvent,
  onCancelled,
  onCompleted,
}) {
  const { getToken } = useAuth();
  const [activeJobs, setActiveJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [codes, setCodes] = useState({});
  const [errors, setErrors] = useState({});
  const [cancelEvent, setCancelEvent] = useState(null);

  const fetchActiveJobs = useCallback(async () => {
    try {
      const token = await getToken();
      const response = await fetch(`${API_URL}/events/helper/active`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load active requests.");
      setActiveJobs(data.events);
    } catch (error) {
      console.error("Failed to load helper active jobs:", error);
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    fetchActiveJobs();
  }, [fetchActiveJobs]);

  useEffect(() => {
    if (!socket) return undefined;
    const refresh = () => fetchActiveJobs();
    socket.on("connect", refresh);
    socket.on("event:accepted", refresh);
    socket.on("event:started", refresh);
    socket.on("event:completed", refresh);
    const handlePenaltyUpdated = ({ event }) => {
      setActiveJobs((current) => current.map((job) => job._id === event._id ? { ...job, ...event } : job));
    };
    socket.on("event:penalty-updated", handlePenaltyUpdated);
    const handleCancelled = (data) => {
      setActiveJobs((current) => current.filter((job) => job._id !== data.event._id));
      onCancelled?.(data.event);
    };
    socket.on("event:cancelled", handleCancelled);
    return () => {
      socket.off("connect", refresh);
      socket.off("event:accepted", refresh);
      socket.off("event:started", refresh);
      socket.off("event:completed", refresh);
      socket.off("event:penalty-updated", handlePenaltyUpdated);
      socket.off("event:cancelled", handleCancelled);
    };
  }, [fetchActiveJobs, onCancelled, socket]);

  useEffect(() => {
    if (!acceptedEvent?._id) return;
    fetchActiveJobs();
  }, [acceptedEvent, fetchActiveJobs]);

  const handleStart = async (event, submitEvent) => {
    submitEvent.preventDefault();
    setErrors((current) => ({ ...current, [event._id]: "" }));
    try {
      const token = await getToken();
      const response = await fetch(`${API_URL}/events/${event._id}/start`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ code: codes[event._id] || "" }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not start this request.");
      setActiveJobs((current) => current.map((job) => job._id === event._id ? data.event : job));
      setCodes((current) => ({ ...current, [event._id]: "" }));
    } catch (error) {
      setErrors((current) => ({ ...current, [event._id]: error.message }));
    }
  };

  const handleComplete = async (event) => {
    try {
      const token = await getToken();
      const response = await fetch(`${API_URL}/events/${event._id}/complete`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not complete this request.");
      setActiveJobs((current) => current.filter((job) => job._id !== event._id));
      onCompleted?.(data.event);
    } catch (error) {
      setErrors((current) => ({ ...current, [event._id]: error.message }));
    }
  };

  const handleCancelled = (event, message) => {
    setActiveJobs((current) => current.filter((job) => job._id !== event._id));
    setCancelEvent(null);
    onCancelled?.(event, message);
  };

  if (loading) return <p className="text-center mt-10">Loading active jobs...</p>;

  return (
    <>
      {activeJobs.length > 0 && (
        <section>
          <div className="workspace-section-heading mt-0">
            <h3>Your active jobs</h3>
            <p>Start with the patient’s code and keep track of the booked time.</p>
          </div>
          <div className="space-y-4">
            {activeJobs.map((job) => (
              <article key={job._id} className="job-card active-job-card">
                <div className="active-job-heading">
                  <div>
                    <h4>{job.hospitalName}</h4>
                    <p className="job-meta">
                      {formatDateTime(job.date)} · {job.durationHours} hours
                    </p>
                  </div>
                  <span className={`status-pill ${job.status === "ongoing" ? "status-active" : "status-pending"}`}>
                    {job.status === "ongoing" ? "IN PROGRESS" : "WAITING TO START"}
                  </span>
                </div>
                <div className="tag-list mb-3">
                  {job.requirements.map((requirement) => <span key={requirement}>{requirement}</span>)}
                </div>
                {job.status === "ongoing" && job.endsAt && <EventTimer endsAt={job.endsAt} />}
                {job.voiceNote?.fileId && <ProtectedAudio eventId={job._id} />}
                {job.status === "ongoing" && (
                  <EventDocuments eventId={job._id} attachments={job.attachments} />
                )}
                {job.adminPenaltyAdjustmentReason && (
                  <p className="penalty-adjustment-note">
                    Admin penalty adjustment: {job.adminPenaltyAdjustmentAmount > 0 ? "+" : ""}₹{job.adminPenaltyAdjustmentAmount || 0}
                    {" — "}{job.adminPenaltyAdjustmentReason}
                  </p>
                )}
                {job.patientPhone ? (
                  <a className="info-panel call-patient-link" href={`tel:${job.patientPhone}`}>
                    Call patient · {job.patientPhone}
                  </a>
                ) : (
                  <p className="job-meta">Patient phone number is not available.</p>
                )}
                {job.status === "accepted" ? (
                  <form className="start-event-form" onSubmit={(event) => handleStart(job, event)}>
                    <label className="form-field">
                      <span>Enter the 4-digit code from the patient to start</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        pattern="[0-9]{4}"
                        maxLength={4}
                        required
                        value={codes[job._id] || ""}
                        onChange={(event) =>
                          setCodes((current) => ({
                            ...current,
                            [job._id]: event.target.value.replace(/\D/g, "").slice(0, 4),
                          }))
                        }
                        className="form-control meeting-code-input"
                        aria-label="Patient's 4-digit event start code"
                      />
                    </label>
                    <button className="app-primary-button" type="submit">Start event</button>
                  </form>
                ) : (
                  <div className="active-job-controls">
                    <button className="app-primary-button" onClick={() => handleComplete(job)}>
                      Mark as completed
                    </button>
                  </div>
                )}
                {errors[job._id] && <p className="inline-form-error" role="alert">{errors[job._id]}</p>}
                <button className="app-danger-button active-job-cancel" onClick={() => setCancelEvent(job)}>
                  Cancel request
                </button>
              </article>
            ))}
          </div>
        </section>
      )}
      {cancelEvent && (
        <CancellationModal
          event={cancelEvent}
          role="helper"
          onClose={() => setCancelEvent(null)}
          onCancelled={handleCancelled}
        />
      )}
    </>
  );
}
