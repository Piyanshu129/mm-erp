"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api";
import { Card, CardBody } from "@/components/ui/Card";
import { WhatsAppMessage } from "@/components/WhatsAppMessage";
import { PendingBill, combinedReminder } from "@/lib/whatsappMessages";

interface AccountBill {
  invoiceDate: string;
  totalAmount: string;
  paymentAmount: string;
  due: number;
  jobCard: { jobCardNumber: string; vehicle: { registrationNumber: string }; estimate: { estimateNumber: string } | null };
}

// One WhatsApp message covering every bill still due on a customer's (or one
// vehicle's) account.
export function DueReminder({
  accountUrl,
  customerName,
  mobile,
  onClose,
}: {
  accountUrl: string;
  customerName: string;
  mobile: string;
  onClose: () => void;
}) {
  const [bills, setBills] = useState<PendingBill[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch(accountUrl)
      .then((body: { invoices: AccountBill[] }) =>
        setBills(
          body.invoices
            .filter((i) => i.due > 0.005)
            .map((i) => ({
              registrationNumber: i.jobCard.vehicle.registrationNumber,
              number: i.jobCard.estimate?.estimateNumber ?? i.jobCard.jobCardNumber,
              date: i.invoiceDate,
              total: Number(i.totalAmount),
              paid: Number(i.paymentAmount),
              due: i.due,
            }))
        )
      )
      .catch((err) => setError(err instanceof ApiError ? err.message : "Could not load the pending bills"));
  }, [accountUrl]);

  return (
    <Card className="max-w-xl border-green-200">
      <CardBody className="space-y-2">
        <div className="flex justify-end">
          <button type="button" onClick={onClose} className="rounded-md p-1 text-gray-400 hover:bg-gray-100" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>
        {error ? (
          <p className="text-sm text-red-600">{error}</p>
        ) : !bills ? (
          <p className="text-sm text-gray-500">Loading...</p>
        ) : bills.length === 0 ? (
          <p className="text-sm text-gray-600">Nothing is due.</p>
        ) : (
          <WhatsAppMessage
            title={`Payment reminder to ${customerName} — ${bills.length} pending ${bills.length === 1 ? "estimate" : "estimates"} (English + Hindi)`}
            mobile={mobile}
            message={combinedReminder({ customerName, bills })}
          />
        )}
      </CardBody>
    </Card>
  );
}
