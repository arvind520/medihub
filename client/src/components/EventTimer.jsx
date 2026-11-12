import { useEffect, useState } from "react";

function getTimeRemaining(endsAt) {
  const seconds = Math.max(0, Math.ceil((new Date(endsAt).getTime() - Date.now()) / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  return {
    seconds,
    text: [hours, minutes, remainder]
      .map((value) => String(value).padStart(2, "0"))
      .join(":"),
  };
}

export default function EventTimer({ endsAt }) {
  const [remaining, setRemaining] = useState(() => getTimeRemaining(endsAt));

  useEffect(() => {
    const timerId = window.setInterval(() => {
      setRemaining(getTimeRemaining(endsAt));
    }, 1000);
    return () => window.clearInterval(timerId);
  }, [endsAt]);

  return (
    <div className={`event-timer ${remaining.seconds === 0 ? "event-timer-ended" : ""}`}>
      <span>{remaining.seconds === 0 ? "Booked time ended" : "Time remaining"}</span>
      <strong aria-live="off">{remaining.text}</strong>
    </div>
  );
}
