import { useState } from "react";
import { useAuth } from "../contexts/useAuth";

const API_URL = "http://localhost:5000/api";

export default function EventDocuments({ eventId, attachments = [] }) {
  const { getToken } = useAuth();
  const [loadingId, setLoadingId] = useState("");
  const [error, setError] = useState("");

  if (!attachments.length) return null;

  const download = async (attachment) => {
    setLoadingId(String(attachment.fileId));
    setError("");
    try {
      const token = await getToken();
      const response = await fetch(
        `${API_URL}/events/${eventId}/attachments/${attachment.fileId}`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "Could not download this document.");
      }
      const objectUrl = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = attachment.filename;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch (requestError) {
      setError(requestError.message || "Could not download this document.");
    } finally {
      setLoadingId("");
    }
  };

  return (
    <section className="event-documents" aria-label="Supporting documents">
      <strong>Supporting documents</strong>
      <ul>
        {attachments.map((attachment) => (
          <li key={String(attachment.fileId)}>
            <span>{attachment.filename}</span>
            <button
              type="button"
              className="app-secondary-button"
              disabled={Boolean(loadingId)}
              onClick={() => download(attachment)}
            >
              {loadingId === String(attachment.fileId) ? "Loading…" : "Download"}
            </button>
          </li>
        ))}
      </ul>
      {error && <p className="inline-form-error" role="alert">{error}</p>}
    </section>
  );
}
