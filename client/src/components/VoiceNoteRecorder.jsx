import { useEffect, useRef, useState } from "react";

const MAX_DURATION_SECONDS = 120;
const supportedTypes = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4",
  "audio/ogg;codecs=opus",
  "audio/ogg",
];

function getRecordingType() {
  return supportedTypes.find((type) => MediaRecorder.isTypeSupported(type)) || "";
}

export default function VoiceNoteRecorder({ onRecording, hasSavedRecording = false }) {
  const [recording, setRecording] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [error, setError] = useState("");
  const [previewUrl, setPreviewUrl] = useState("");
  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);

  useEffect(() => () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  useEffect(() => {
    if (!recording) return undefined;
    const timerId = window.setInterval(() => {
      setElapsedSeconds((current) => {
        if (current + 1 >= MAX_DURATION_SECONDS) recorderRef.current?.stop();
        return Math.min(current + 1, MAX_DURATION_SECONDS);
      });
    }, 1000);
    return () => window.clearInterval(timerId);
  }, [recording]);

  const startRecording = async () => {
    setError("");
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setError("Audio recording is not supported in this browser.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = getRecordingType();
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        const type = recorder.mimeType || chunksRef.current[0]?.type || "audio/webm";
        const extension = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
        const file = new File(
          [new Blob(chunksRef.current, { type })],
          `patient-voice-message.${extension}`,
          { type },
        );
        onRecording(file);
        const url = URL.createObjectURL(file);
        setPreviewUrl((current) => {
          if (current) URL.revokeObjectURL(current);
          return url;
        });
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        setRecording(false);
      };
      recorderRef.current = recorder;
      recorder.start();
      setElapsedSeconds(0);
      setRecording(true);
    } catch (recordingError) {
      setError(recordingError.message || "Microphone access was not available.");
    }
  };

  const stopRecording = () => {
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
  };

  const discardRecording = () => {
    onRecording(null);
    setPreviewUrl((current) => {
      if (current) URL.revokeObjectURL(current);
      return "";
    });
  };

  return (
    <div className="voice-recorder">
      <div className="voice-recorder-heading">
        <div>
          <strong>Record a message for the helper</strong>
          <p>Helpers can listen before accepting your request. Recording stops at 2 minutes.</p>
        </div>
        {hasSavedRecording ? (
          <span className="voice-recording-saved">Message saved</span>
        ) : recording ? (
          <button type="button" className="app-danger-button" onClick={stopRecording}>
            Stop · {Math.floor(elapsedSeconds / 60)}:{String(elapsedSeconds % 60).padStart(2, "0")}
          </button>
        ) : (
          <button type="button" className="app-secondary-button" onClick={startRecording}>
            {previewUrl ? "Record again" : "Start recording"}
          </button>
        )}
      </div>
      {previewUrl && (
        <div className="voice-recorder-preview">
          <audio controls preload="metadata" src={previewUrl} />
          <button type="button" className="text-button" onClick={discardRecording}>
            Remove recording
          </button>
        </div>
      )}
      {error && <p className="inline-form-error" role="alert">{error}</p>}
    </div>
  );
}
