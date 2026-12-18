// Mirrors backend/src/lib/jobCardStatus.ts. A job card becomes Closed
// (stored as INVOICED) only by closing it, which makes its estimate the bill.
export const JOB_CARD_STATUS_LABELS: Record<string, string> = {
  OPEN: "Open",
  INVOICED: "Closed",
  CANCELLED: "Cancelled",
};

export function jobCardStatusLabel(status: string): string {
  return JOB_CARD_STATUS_LABELS[status] ?? status;
}

// The confirmation asked before an admin deletes a job card.
export function deleteJobCardText(jobCardNumber: string, registrationNumber: string): string {
  return `Delete job card ${jobCardNumber} (${registrationNumber})? Its parts, labour, photos, estimate and unpaid bills are deleted too, and inventory parts go back into stock. This can't be undone.\n\nA job card with a payment or a GST invoice can't be deleted.`;
}
