import { useMemo, useRef, useState } from "react";
import { useAuth } from "../contexts/useAuth";
import useRazorpay from "../hooks/useRazorpay";
import { formatDateTime } from "../utils/dateTime";
import ProtectedAudio from "./ProtectedAudio";
import VoiceNoteRecorder from "./VoiceNoteRecorder";

const API_URL = "http://localhost:5000/api";
const helpOptions = [
  { id: "queue", label: "Standing in queue" },
  { id: "doctor", label: "Getting doctors" },
  { id: "guide", label: "Guiding in hospital" },
  { id: "medicine", label: "Getting medicine" },
  { id: "paperwork", label: "Paperwork" },
];

const getAmount = (hours) => 199 + (Math.max(2, Number(hours)) - 2) * 100;
const MAX_FILES = 5;
const MAX_FILE_SIZE = 8 * 1024 * 1024;
const acceptedFileTypes = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);
const getLocalDateTime = (date) => {
  const localDate = new Date(date);
  localDate.setMinutes(localDate.getMinutes() - localDate.getTimezoneOffset());
  return localDate.toISOString().slice(0, 16);
};

export default function CreateEventForm({ onEventCreated, resumeEvent }) {
  const { getToken, user } = useAuth();
  const { loadRazorpay } = useRazorpay();
  const [loading, setLoading] = useState(false);
  const [showReview, setShowReview] = useState(Boolean(resumeEvent));
  const [draftEventId, setDraftEventId] = useState(resumeEvent?._id || null);
  const [error, setError] = useState("");
  const [hospitalName, setHospitalName] = useState(resumeEvent?.hospitalName || "");
  const [date, setDate] = useState(resumeEvent ? getLocalDateTime(resumeEvent.date) : "");
  const [durationHours, setDurationHours] = useState(resumeEvent?.durationHours || 2);
  const [notes, setNotes] = useState(resumeEvent?.notes || "");
  const [requirements, setRequirements] = useState(resumeEvent?.requirements || []);
  const [supportingFiles, setSupportingFiles] = useState([]);
  const [uploadedAttachments, setUploadedAttachments] = useState(resumeEvent?.attachments || []);
  const [voiceNoteFile, setVoiceNoteFile] = useState(null);
  const [savedVoiceNote, setSavedVoiceNote] = useState(resumeEvent?.voiceNote || null);
  const requestFormRef = useRef(null);
  const amount = useMemo(() => getAmount(durationHours), [durationHours]);

  const getRequestDetails = () => ({
    hospitalName,
    date,
    durationHours: Number(durationHours),
    requirements,
    notes,
  });

  const toggleRequirement = (id) => {
    setRequirements((current) =>
      current.includes(id)
        ? current.filter((value) => value !== id)
        : [...current, id],
    );
  };

  const addSupportingFiles = (selectedFiles) => {
    const newFiles = Array.from(selectedFiles);
    if (uploadedAttachments.length + supportingFiles.length + newFiles.length > MAX_FILES) {
      setError(`You can attach up to ${MAX_FILES} supporting files.`);
      return;
    }
    if (newFiles.some((file) => !acceptedFileTypes.has(file.type))) {
      setError("Choose PDF, DOCX, JPG, PNG, or WebP files.");
      return;
    }
    if (newFiles.some((file) => file.size > MAX_FILE_SIZE)) {
      setError("Each supporting file must be 8 MB or smaller.");
      return;
    }
    setError("");
    setSupportingFiles((current) => [...current, ...newFiles]);
  };

  const continueToPayment = async () => {
    if (requirements.length === 0) {
      setError("Select at least one type of help.");
      return;
    }
    setError("");
    setLoading(true);
    try {
      const token = await getToken();
      const requestUrl = draftEventId
        ? `${API_URL}/events/${draftEventId}`
        : `${API_URL}/events`;
      const requestRes = await fetch(requestUrl, {
        method: draftEventId ? "PATCH" : "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(getRequestDetails()),
      });
      const requestData = await requestRes.json();
      if (!requestRes.ok) throw new Error(requestData.error || "Could not save your request.");
      const event = requestData.event;
      setDraftEventId(event._id);
      onEventCreated(event);

      let updatedEvent = event;
      if (supportingFiles.length > 0) {
        const formData = new FormData();
        supportingFiles.forEach((file) => formData.append("files", file));
        const uploadResponse = await fetch(`${API_URL}/events/${event._id}/attachments`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
          body: formData,
        });
        const uploadData = await uploadResponse.json();
        if (!uploadResponse.ok) throw new Error(uploadData.error || "Could not upload supporting files.");
        updatedEvent = uploadData.event;
        setSupportingFiles([]);
        setUploadedAttachments(updatedEvent.attachments || []);
        onEventCreated(updatedEvent);
      }

      if (voiceNoteFile) {
        const formData = new FormData();
        formData.append("voiceNote", voiceNoteFile);
        const uploadResponse = await fetch(`${API_URL}/events/${event._id}/voice-note`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
          body: formData,
        });
        const uploadData = await uploadResponse.json();
        if (!uploadResponse.ok) throw new Error(uploadData.error || "Could not upload the voice message.");
        updatedEvent = uploadData.event;
        setVoiceNoteFile(null);
        setSavedVoiceNote(updatedEvent.voiceNote);
        onEventCreated(updatedEvent);
      }

      const orderRes = await fetch(`${API_URL}/payments/create-order`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ eventId: updatedEvent._id }),
      });
      const orderData = await orderRes.json();
      if (!orderRes.ok) throw new Error(orderData.error || "Could not start payment.");
      if (!(await loadRazorpay())) throw new Error("Razorpay checkout could not be loaded.");

      const checkout = new window.Razorpay({
        key: orderData.keyId,
        amount: orderData.amount,
        currency: orderData.currency,
        name: "MediHelp",
        description: `${updatedEvent.durationHours}-hour hospital support`,
        order_id: orderData.orderId,
        prefill: {
          name: `${user?.firstName || ""} ${user?.lastName || ""}`.trim(),
          email: user?.email || "",
          contact: user?.phone || "",
        },
        handler: async (payment) => {
          try {
            const currentToken = await getToken();
            const verifyRes = await fetch(`${API_URL}/payments/verify`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${currentToken}`,
              },
              body: JSON.stringify({
                razorpay_order_id: payment.razorpay_order_id,
                razorpay_payment_id: payment.razorpay_payment_id,
                razorpay_signature: payment.razorpay_signature,
                eventId: updatedEvent._id,
              }),
            });
            const verifyData = await verifyRes.json();
            if (!verifyRes.ok) throw new Error(verifyData.error || "Payment verification failed.");
            onEventCreated(verifyData.event);
            setShowReview(false);
            setDraftEventId(null);
            setHospitalName("");
            setDate("");
            setDurationHours(2);
            setNotes("");
            setRequirements([]);
            setSupportingFiles([]);
            setUploadedAttachments([]);
            setVoiceNoteFile(null);
            setSavedVoiceNote(null);
            setError("");
          } catch (paymentError) {
            setError(paymentError.message || "Payment verification failed.");
          }
        },
        modal: {
          ondismiss: () => {
            setError("Payment was not completed. Your request is saved below; you can continue payment later.");
            setShowReview(false);
          },
        },
      });
      checkout.on("payment.failed", (payment) => {
        setError(payment.error?.description || "Payment failed. Please try again.");
      });
      checkout.open();
    } catch (requestError) {
      setError(requestError.message || "Could not continue to payment.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <form
        ref={requestFormRef}
        onSubmit={(event) => {
          event.preventDefault();
          if (Number(durationHours) < 2) {
            setError("The minimum booking duration is 2 hours.");
            return;
          }
          setError("");
          setShowReview(true);
        }}
        className="workspace-card request-form mb-8"
      >
        <h2 className="form-title">Create a new request</h2>
        <p className="form-description">
          Tell us about your visit, review the details, then continue securely to payment.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
          <div className="form-field">
            <label htmlFor="request-hospital">Hospital name</label>
            <input
              id="request-hospital"
              type="text"
              required
              maxLength={160}
              value={hospitalName}
              onChange={(event) => setHospitalName(event.target.value)}
              className="form-control"
              placeholder="e.g. Apollo Hospital"
            />
          </div>
          <div className="form-field">
            <label htmlFor="request-date">Date &amp; time</label>
            <input
              id="request-date"
              type="datetime-local"
              lang="en-GB"
              required
              value={date}
              onChange={(event) => setDate(event.target.value)}
              className="form-control"
            />
            {date && <small className="booking-price-note">{formatDateTime(date)}</small>}
          </div>
        </div>
        <div className="form-field mb-4">
          <label htmlFor="request-duration">Estimated duration (hours)</label>
          <input
            id="request-duration"
            type="number"
            min="2"
            max="12"
            step="1"
            required
            value={durationHours}
            onChange={(event) => setDurationHours(event.target.value)}
            className="form-control md:w-1/3"
          />
          <small className="booking-price-note">
            Minimum 2 hours: ₹199. Each additional hour: ₹100. Current total: <strong>₹{amount}</strong>
          </small>
        </div>
        <fieldset className="form-field mb-4 help-requirements">
          <legend className="form-label">What help do you need?</legend>
          <div className="grid grid-cols-2 gap-3">
            {helpOptions.map((option) => (
              <label key={option.id} className="requirement-option">
                <input
                  type="checkbox"
                  checked={requirements.includes(option.id)}
                  onChange={() => toggleRequirement(option.id)}
                />
                {option.label}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="form-field mb-4">
          <label htmlFor="request-files">Supporting documents (optional)</label>
          <input
            id="request-files"
            type="file"
            multiple
            accept=".pdf,.docx,.jpg,.jpeg,.png,.webp"
            disabled={uploadedAttachments.length + supportingFiles.length >= MAX_FILES}
            onChange={(event) => {
              addSupportingFiles(event.target.files);
              event.target.value = "";
            }}
            className="form-control event-file-input"
          />
          <small className="booking-price-note">
            Add up to {MAX_FILES} PDF, DOCX, or image files (8 MB each). The assigned helper can access these only after the start code is verified.
          </small>
          {(uploadedAttachments.length > 0 || supportingFiles.length > 0) && (
            <ul className="selected-file-list">
              {uploadedAttachments.map((file) => (
                <li key={String(file.fileId)}>{file.filename} <span>Uploaded</span></li>
              ))}
              {supportingFiles.map((file, index) => (
                <li key={`${file.name}-${file.lastModified}-${index}`}>
                  {file.name}
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => setSupportingFiles((current) => current.filter((_, fileIndex) => fileIndex !== index))}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        {savedVoiceNote?.fileId && draftEventId && (
          <div className="form-field mb-4">
            <p className="voice-recording-saved">A voice message is saved with this request.</p>
            <ProtectedAudio eventId={draftEventId} />
          </div>
        )}
        {!savedVoiceNote?.fileId && (
          <div className="mb-4">
            <VoiceNoteRecorder
              onRecording={setVoiceNoteFile}
              hasSavedRecording={false}
            />
          </div>
        )}
        <div className="form-field mb-4">
          <label htmlFor="request-notes">Additional notes (optional)</label>
          <textarea
            id="request-notes"
            maxLength={2000}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            className="form-control"
            rows="2"
            placeholder="Anything else your companion should know?"
          />
        </div>
        {error && <p className="inline-form-error" role="alert">{error}</p>}
        <button type="submit" className="app-primary-button">
          Review request · ₹{amount}
        </button>
      </form>

      {showReview && (
        <div className="modal-backdrop" role="presentation">
          <section
            className="booking-review-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="booking-review-title"
          >
            <span className="section-kicker">Before you pay</span>
            <h2 id="booking-review-title">Review your request</h2>
            <p className="form-description">Confirm the details below, or go back and edit them.</p>
            <dl className="booking-summary">
              <div><dt>Hospital</dt><dd>{hospitalName}</dd></div>
              <div><dt>Date &amp; time</dt><dd>{date ? formatDateTime(date) : "Not selected"}</dd></div>
              <div><dt>Duration</dt><dd>{durationHours} hours</dd></div>
              <div><dt>Help needed</dt><dd>{helpOptions.filter((option) => requirements.includes(option.id)).map((option) => option.label).join(", ") || "None selected"}</dd></div>
              {notes && <div><dt>Notes</dt><dd>{notes}</dd></div>}
              <div className="booking-summary-total"><dt>Total</dt><dd>₹{amount}</dd></div>
            </dl>
            {error && <p className="inline-form-error" role="alert">{error}</p>}
            <div className="booking-review-actions">
              <button
                type="button"
                className="app-secondary-button"
                onClick={() => {
                  setShowReview(false);
                  window.requestAnimationFrame(() => {
                    requestFormRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                    requestFormRef.current?.querySelector("#request-hospital")?.focus({ preventScroll: true });
                  });
                }}
                disabled={loading}
              >
                Back to edit
              </button>
              <button
                type="button"
                className="app-primary-button"
                onClick={continueToPayment}
                disabled={loading}
              >
                {loading ? "Preparing payment..." : `Continue to payment · ₹${amount}`}
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
