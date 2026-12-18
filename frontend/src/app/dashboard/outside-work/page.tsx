"use client";

import { FormEvent, useEffect, useState } from "react";
import { Pencil, Plus, Wrench } from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { RequireAuth } from "@/components/RequireAuth";
import { AdminDeleteButton } from "@/components/AdminDeleteButton";
import { PAYMENT_MODES, modeLabel } from "@/components/InvoiceAccountPanel";
import { MonthNav, TotalTile, currentMonth, monthLabel } from "@/components/PurchaseListControls";
import { formatINR, todayISO } from "@/lib/format";
import { PageHeader } from "@/components/ui/PageHeader";
import { Button } from "@/components/ui/Button";
import { MobileInput } from "@/components/ui/MobileInput";
import { Input, Label, Select } from "@/components/ui/Input";
import { Card, CardBody } from "@/components/ui/Card";
import { Table, Th, Td, Tr } from "@/components/ui/Table";
import { EmptyState } from "@/components/ui/EmptyState";
import { TableSkeleton } from "@/components/ui/Skeleton";

interface Entry {
  id: number;
  workDate: string;
  description: string;
  customerName: string | null;
  mobile: string | null;
  vehicleNumber: string | null;
  amount: string;
  paymentMode: string | null;
  reference: string | null;
  receivedBy: string | null;
  notes: string | null;
  createdBy: { name: string };
}

const emptyForm = () => ({
  workDate: todayISO(),
  description: "",
  customerName: "",
  mobile: "",
  vehicleNumber: "",
  amount: "",
  paymentMode: "CASH",
  reference: "",
  receivedBy: "",
  notes: "",
});

function OutsideWorkPageContent() {
  const { user } = useAuth();
  const isAdmin = user?.role === "ADMIN";
  const [month, setMonth] = useState(currentMonth());
  const [entries, setEntries] = useState<Entry[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // The form is open for a new entry ("new") or for correcting one.
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function load(m: string) {
    try {
      const body = await apiFetch(`/outside-work?month=${m}`);
      setEntries(body.entries);
      setTotal(body.total);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load the entries");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load(month);
  }, [month]);

  const set = (key: keyof ReturnType<typeof emptyForm>) => (value: string) => setForm((f) => ({ ...f, [key]: value }));

  function open(entry: Entry | null) {
    setFormError(null);
    setEditing(entry ? entry.id : "new");
    setForm(
      entry
        ? {
            workDate: new Date(entry.workDate).toLocaleDateString("en-CA"),
            description: entry.description,
            customerName: entry.customerName ?? "",
            mobile: entry.mobile ?? "",
            vehicleNumber: entry.vehicleNumber ?? "",
            amount: String(Number(entry.amount)),
            paymentMode: entry.paymentMode ?? "",
            reference: entry.reference ?? "",
            receivedBy: entry.receivedBy ?? "",
            notes: entry.notes ?? "",
          }
        : emptyForm()
    );
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!form.description.trim()) return setFormError("Enter the work done");
    if (!(Number(form.amount) > 0)) return setFormError("Enter the amount received");
    setSaving(true);
    try {
      await apiFetch(editing === "new" ? "/outside-work" : `/outside-work/${editing}`, {
        method: editing === "new" ? "POST" : "PATCH",
        body: JSON.stringify({ ...form, amount: Number(form.amount) }),
      });
      setEditing(null);
      // Show the month the entry belongs to.
      const saved = form.workDate.slice(0, 7);
      if (saved === month) await load(month);
      else setMonth(saved);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Could not save");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Outside Work"
        description="Money received for work done without a job card — jump start, electrical fault and the like. It counts in received money, profit and reports."
        action={
          <Button onClick={() => open(null)}>
            <Plus className="h-4 w-4" /> New entry
          </Button>
        }
      />

      {editing != null && (
        <Card className="max-w-2xl">
          <CardBody>
            <form onSubmit={save} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Label>Work done</Label>
                <Input placeholder="e.g. Jump start, electrical fault" value={form.description} onChange={(e) => set("description")(e.target.value)} />
              </div>
              <div>
                <Label>Date</Label>
                <Input type="date" required value={form.workDate} onChange={(e) => set("workDate")(e.target.value)} />
              </div>
              <div>
                <Label>Amount received (₹)</Label>
                <Input type="number" min={0.01} step="0.01" value={form.amount} onChange={(e) => set("amount")(e.target.value)} />
              </div>
              <div>
                <Label>Payment mode</Label>
                <Select value={form.paymentMode} onChange={(e) => set("paymentMode")(e.target.value)}>
                  <option value="">Select...</option>
                  {PAYMENT_MODES.map((m) => (
                    <option key={m} value={m}>
                      {modeLabel(m)}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label>Received by (optional)</Label>
                <Input value={form.receivedBy} onChange={(e) => set("receivedBy")(e.target.value)} />
              </div>
              <div>
                <Label>Customer name (optional)</Label>
                <Input value={form.customerName} onChange={(e) => set("customerName")(e.target.value)} />
              </div>
              <div>
                <Label>Mobile (optional)</Label>
                <MobileInput value={form.mobile} onChange={set("mobile")} />
              </div>
              <div>
                <Label>Vehicle number (optional)</Label>
                <Input className="uppercase" value={form.vehicleNumber} onChange={(e) => set("vehicleNumber")(e.target.value.toUpperCase())} />
              </div>
              <div>
                <Label>Reference (optional)</Label>
                <Input value={form.reference} onChange={(e) => set("reference")(e.target.value)} />
              </div>
              <div className="sm:col-span-2">
                <Label>Notes (optional)</Label>
                <Input value={form.notes} onChange={(e) => set("notes")(e.target.value)} />
              </div>
              {formError && <p className="text-sm text-red-600 sm:col-span-2">{formError}</p>}
              <div className="flex gap-2 sm:col-span-2">
                <Button type="submit" disabled={saving}>
                  {saving ? "Saving..." : "Save"}
                </Button>
                <Button type="button" variant="secondary" onClick={() => setEditing(null)}>
                  Cancel
                </Button>
              </div>
            </form>
          </CardBody>
        </Card>
      )}

      <MonthNav month={month} onChange={setMonth} />
      <div className="max-w-xs">
        <TotalTile label={`Received — ${monthLabel(month)}`} value={total} />
      </div>

      {error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {loading ? (
        <TableSkeleton cols={6} />
      ) : entries.length === 0 ? (
        <EmptyState icon={Wrench} title="No outside work this month" description="Add an entry when you are paid for work without a job card." />
      ) : (
        <Table minWidth={760}>
          <thead>
            <tr>
              <Th>Date</Th>
              <Th>Work done</Th>
              <Th>Customer / Vehicle</Th>
              <Th>Mode</Th>
              <Th className="text-right">Amount</Th>
              {isAdmin && <Th />}
            </tr>
          </thead>
          <tbody>
            {entries.map((w) => (
              <Tr key={w.id}>
                <Td className="whitespace-nowrap">{new Date(w.workDate).toLocaleDateString()}</Td>
                <Td>
                  <span className="font-medium text-gray-900">{w.description}</span>
                  {w.notes && <span className="block text-xs text-gray-500">{w.notes}</span>}
                </Td>
                <Td>
                  {[w.customerName, w.mobile, w.vehicleNumber].filter(Boolean).join(" · ") || "-"}
                  <span className="block text-xs text-gray-500">Entered by {w.createdBy.name}</span>
                </Td>
                <Td>
                  {w.paymentMode ? modeLabel(w.paymentMode) : "-"}
                  {(w.receivedBy || w.reference) && (
                    <span className="block text-xs text-gray-500">{[w.receivedBy, w.reference].filter(Boolean).join(" · ")}</span>
                  )}
                </Td>
                <Td className="whitespace-nowrap text-right font-medium text-gray-900">{formatINR(w.amount)}</Td>
                {isAdmin && (
                  <Td>
                    <div className="flex justify-end gap-3 whitespace-nowrap">
                      <button type="button" onClick={() => open(w)} className="inline-flex items-center gap-1 text-xs text-blue-600 hover:underline">
                        <Pencil className="h-3 w-3" /> Edit
                      </button>
                      <AdminDeleteButton
                        url={`/outside-work/${w.id}`}
                        confirmText={`Delete "${w.description}" — ${formatINR(w.amount)}? This can't be undone.`}
                        onError={setError}
                        onDeleted={() => load(month)}
                      />
                    </div>
                  </Td>
                )}
              </Tr>
            ))}
          </tbody>
        </Table>
      )}
    </div>
  );
}

export default function OutsideWorkPage() {
  return (
    <RequireAuth permission="JOB_CARDS">
      <OutsideWorkPageContent />
    </RequireAuth>
  );
}
