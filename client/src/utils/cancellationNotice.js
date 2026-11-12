export function getCancellationNotice(event) {
  const penaltyAmount = Number(event.penaltyAmount || 0);
  if (penaltyAmount <= 0) {
    return `Request cancelled by ${event.cancellationBy}. No penalty was applied.`;
  }

  const chargedTo = event.penaltyChargedTo === event.helperId
    ? "the helper"
    : event.penaltyChargedTo === event.patientId
      ? "the patient"
      : "no one";
  return `Request cancelled by ${event.cancellationBy}. ₹${penaltyAmount.toFixed(2)} penalty applied to ${chargedTo}.`;
}
