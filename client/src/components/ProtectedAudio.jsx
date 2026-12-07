import { useEffect, useState } from "react";
import { useAuth } from "../contexts/useAuth";

const API_URL = "http://localhost:5000/api";

export default function ProtectedAudio({ eventId }) {
  const { getToken } = useAuth();
  const [audioUrl, setAudioUrl] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    let objectUrl;

    async function loadAudio() {
      try {
        const token = await getToken();
        const response = await fetch(`${API_URL}/events/${eventId}/voice-note`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) {
          const data = await response.json();
          throw new Error(data.error || "Could not load the voice message.");
        }
        objectUrl = URL.createObjectURL(await response.blob());
        if (active) setAudioUrl(objectUrl);
      } catch (requestError) {
        if (active) setError(requestError.message || "Could not load the voice message.");
      }
    }

    loadAudio();
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [eventId, getToken]);

  if (error) return <p className="inline-form-error" role="alert">{error}</p>;
  if (!audioUrl) return <p className="job-meta">Loading patient voice message…</p>;

  return (
    <div className="event-voice-note">
      <strong>Patient’s voice message</strong>
      <audio controls preload="metadata" src={audioUrl}>
        Your browser does not support audio playback.
      </audio>
    </div>
  );
}
