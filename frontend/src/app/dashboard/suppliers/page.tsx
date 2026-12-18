"use client";

import { RequireAuth } from "@/components/RequireAuth";

import { FormEvent, useEffect, useState } from "react";
import { Plus, Truck, IndianRupee, History, X } from "lucide-react";
import { apiFetch, apiFetchAll, ApiError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { compressImage } from "@/lib/compressImage";
import { formatINR, todayISO } from "@/lib/format";
import { AuthedImage } from "@/components/AuthedMedia";
import { PaymentChangeLog } from "@/components/PaymentChangeLog";
import { AdminDeleteButton } from "@/components/AdminDeleteButton";
import { PageHeader } from "@/components/ui/PageHeader";
import { Button } from "@/components/ui/Button";
import { MobileInput } from "@/components/ui/MobileInput";
import { Input, Select, Label, Textarea } from "@/components/ui/Input";
import { Card, CardBody } from "@/components/ui/Card";
import { Table, Th, Td, Tr } from "@/components/ui/Table";
import { ActiveBadge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { TableSkeleton } from "@/components/ui/Skeleton";

interface SupplierAccount {
  totalPurchased: number;
  totalPaid: number;
  // Discounts the supplier gave with payments (older servers don't send it).
  totalDiscount?: number;
  balanceDue: number;
}

interface SupplierRow {
  id: number;
  name: string;
  mobile: string | null;
  address: string | null;
  isActive: boolean;
  account: SupplierAccount;
}

interface SupplierPayment {
  id: number;
  amount: string;
  discount?: string;
  paymentDate: string;
  paymentMode: string | null;
  reference: string | null;
  paidBy: string | null;
  proofUrl: string | null;
  notes: string | null;
  createdBy: { name: string };
}

const PAYMENT_MODES = ["CASH", "UPI", "CARD", "BANK_TRANSFER", "CHEQUE"];

const FILE_INPUT_CLASS =
  "block w-full text-sm text-gray-600 file:mr-3 file:rounded-md file:border-0 file:bg-gray-100 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-gray-700 hover:file:bg-gray-200";

function modeLabel(mode: string | null): string {
  return mode ? mode.replace("_", " ") : "-";
}

// Labelled form field — the label sits above the box as its heading.
function Field({ label, hint, className, children }: { label: string; hint?: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={className}>
      <Label>{label}</Label>
      {children}
      {hint && <p className="mt-1 text-xs text-gray-500">{hint}</p>}
    </div>
  );
}

function AccountSummary({ account }: { account: SupplierAccount }) {
  return (
    <div className="grid grid-cols-3 gap-3 text-center">
      <div className="rounded-md bg-gray-50 px-2 py-2">
        <p className="text-xs text-gray-500">Purchased</p>
        <p className="text-sm font-semibold text-gray-900">{formatINR(account.totalPurchased)}</p>
      </div>
      <div className="rounded-md bg-green-50 px-2 py-2">
        <p className="text-xs text-green-700">Paid</p>
        <p className="text-sm font-semibold text-green-800">{formatINR(account.totalPaid)}</p>
        {(account.totalDiscount ?? 0) > 0 && (
          <p className="text-xs text-amber-700">+ {formatINR(account.totalDiscount!)} discount</p>
        )}
      </div>
      <div className={`rounded-md px-2 py-2 ${account.balanceDue > 0 ? "bg-red-50" : "bg-gray-50"}`}>
        <p className={`text-xs ${account.balanceDue > 0 ? "text-red-700" : "text-gray-500"}`}>Balance due</p>
        <p className={`text-sm font-semibold ${account.balanceDue > 0 ? "text-red-800" : "text-gray-900"}`}>
          {formatINR(account.balanceDue)}
        </p>
      </div>
    </div>
  );
}

function RecordPaymentCard({
  supplier,
  onClose,
  onSaved,
}: {
  supplier: SupplierRow;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [amount, setAmount] = useState("");
  const [discount, setDiscount] = useState("");
  const [paymentDate, setPaymentDate] = useState(todayISO());
  const [paymentMode, setPaymentMode] = useState("");
  const [reference, setReference] = useState("");
  const [paidBy, setPaidBy] = useState("");
  const [notes, setNotes] = useState("");
  const [proof, setProof] = useState<File | null>(null);
  const [proofPreview, setProofPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!proof) {
      setProofPreview(null);
      return;
    }
    const url = URL.createObjectURL(proof);
    setProofPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [proof]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const value = Number(amount || 0);
    const disc = Number(discount || 0);
    if (value < 0 || disc < 0) {
      setError("Amounts can't be negative");
      return;
    }
    if (!(value + disc > 0)) {
      setError("Enter the amount being paid (and any discount)");
      return;
    }
    if (value + disc > supplier.account.balanceDue + 0.005) {
      setError(`Payment + discount is more than the balance due (${formatINR(supplier.account.balanceDue)})`);
      return;
    }

    const formData = new FormData();
    formData.set("amount", String(value));
    if (disc > 0) formData.set("discount", String(disc));
    formData.set("paymentDate", paymentDate);
    if (paymentMode) formData.set("paymentMode", paymentMode);
    if (reference.trim()) formData.set("reference", reference.trim());
    if (paidBy.trim()) formData.set("paidBy", paidBy.trim());
    if (notes.trim()) formData.set("notes", notes.trim());
    if (proof) formData.set("proof", await compressImage(proof));

    setSubmitting(true);
    try {
      await apiFetch(`/suppliers/${supplier.id}/payments`, { method: "POST", body: formData });
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not record payment");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card className="max-w-2xl">
      <CardBody>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex items-start justify-between gap-2">
            <p className="text-base font-semibold text-gray-900">Record payment — {supplier.name}</p>
            <button type="button" onClick={onClose} className="rounded-md p-1 text-gray-400 hover:bg-gray-100" aria-label="Close">
              <X className="h-4 w-4" />
            </button>
          </div>
          <AccountSummary account={supplier.account} />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Amount paid now (₹)" hint={`Balance due: ${formatINR(supplier.account.balanceDue)}`}>
              <Input type="number" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </Field>
            <Field label="Discount from supplier (₹, optional)" hint="Comes off the balance along with the payment.">
              <Input type="number" min={0} step="0.01" placeholder="0" value={discount} onChange={(e) => setDiscount(e.target.value)} />
            </Field>
            <Field label="Payment date">
              <Input type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} />
            </Field>
            <Field label="Payment mode">
              <Select value={paymentMode} onChange={(e) => setPaymentMode(e.target.value)}>
                <option value="">Select...</option>
                {PAYMENT_MODES.map((m) => (
                  <option key={m} value={m}>
                    {modeLabel(m)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Reference / transaction ID">
              <Input value={reference} onChange={(e) => setReference(e.target.value)} />
            </Field>
            <Field label="Paid by">
              <Input value={paidBy} onChange={(e) => setPaidBy(e.target.value)} />
            </Field>
            <Field label="Photo of transaction (optional)" hint="Screenshot or photo of the receipt — JPEG, PNG or WEBP, up to 5MB">
              <input
                type="file"
                accept="image/*"
                onChange={(e) => setProof(e.target.files?.[0] ?? null)}
                className={FILE_INPUT_CLASS}
              />
            </Field>
            {proofPreview && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={proofPreview} alt="Transaction photo preview" className="h-32 w-auto rounded-md border border-gray-200 object-contain sm:col-start-2" />
            )}
            <Field label="Notes (optional)" className="sm:col-span-2">
              <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </Field>
          </div>

          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex gap-2">
            <Button type="submit" disabled={submitting}>
              {submitting ? "Saving..." : "Save payment"}
            </Button>
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}

// Admin-only (the server enforces it): correct a recorded supplier payment.
function EditSupplierPaymentRow({
  supplierId,
  payment,
  onDone,
}: {
  supplierId: number;
  payment: SupplierPayment;
  onDone: (changed: boolean) => void;
}) {
  const [amount, setAmount] = useState(String(Number(payment.amount)));
  const [discount, setDiscount] = useState(Number(payment.discount ?? 0) ? String(Number(payment.discount)) : "");
  const [date, setDate] = useState(payment.paymentDate.slice(0, 10));
  const [mode, setMode] = useState(payment.paymentMode ?? "CASH");
  const [reference, setReference] = useState(payment.reference ?? "");
  const [paidBy, setPaidBy] = useState(payment.paidBy ?? "");
  const [notes, setNotes] = useState(payment.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const value = Number(amount || 0);
    const disc = Number(discount || 0);
    if (value < 0 || disc < 0) return setError("Amounts can't be negative");
    if (!(value + disc > 0)) return setError("Enter the amount paid, a discount, or both");
    setSaving(true);
    try {
      await apiFetch(`/suppliers/${supplierId}/payments/${payment.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          amount: value,
          discount: disc,
          paymentDate: date,
          paymentMode: mode,
          reference: reference.trim() || undefined,
          paidBy: paidBy.trim() || undefined,
          notes: notes.trim() || undefined,
        }),
      });
      onDone(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save the payment");
      setSaving(false);
    }
  }

  return (
    <tr>
      <td colSpan={9} className="border-t border-gray-100 bg-blue-50 px-4 py-3">
        <form onSubmit={save} className="grid grid-cols-2 gap-2 sm:grid-cols-6 sm:items-end">
          <div>
            <Label>Amount</Label>
            <Input type="number" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
          <div>
            <Label>Discount</Label>
            <Input type="number" min={0} step="0.01" placeholder="0" value={discount} onChange={(e) => setDiscount(e.target.value)} />
          </div>
          <div>
            <Label>Date</Label>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div>
            <Label>Mode</Label>
            <Select value={mode} onChange={(e) => setMode(e.target.value)}>
              {PAYMENT_MODES.map((m) => (
                <option key={m} value={m}>
                  {modeLabel(m)}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Reference</Label>
            <Input value={reference} onChange={(e) => setReference(e.target.value)} />
          </div>
          <div>
            <Label>Paid by</Label>
            <Input value={paidBy} onChange={(e) => setPaidBy(e.target.value)} />
          </div>
          <div>
            <Label>Notes</Label>
            <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          {error && <p className="col-span-2 text-sm text-red-600 sm:col-span-6">{error}</p>}
          <div className="col-span-2 flex gap-2 sm:col-span-6">
            <Button type="submit" size="sm" disabled={saving}>
              {saving ? "Saving..." : "Save payment"}
            </Button>
            <Button type="button" size="sm" variant="secondary" onClick={() => onDone(false)} disabled={saving}>
              Cancel
            </Button>
          </div>
        </form>
      </td>
    </tr>
  );
}

function PaymentHistoryCard({
  supplierId,
  onClose,
  onChanged,
}: {
  supplierId: number;
  onClose: () => void;
  onChanged?: () => void | Promise<void>;
}) {
  const { user } = useAuth();
  const canEdit = user?.role === "ADMIN";
  const [supplier, setSupplier] = useState<SupplierRow | null>(null);
  const [payments, setPayments] = useState<SupplierPayment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [zoomedProof, setZoomedProof] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);

  function load() {
    setError(null);
    return apiFetch(`/suppliers/${supplierId}/payments`)
      .then((body) => {
        setSupplier(body.supplier);
        setPayments(body.payments);
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : "Could not load payment history"))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    setLoading(true);
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supplierId]);

  async function afterChange() {
    await load();
    await onChanged?.();
  }

  async function remove(p: SupplierPayment) {
    if (!window.confirm(`Delete the ${formatINR(p.amount)} payment of ${new Date(p.paymentDate).toLocaleDateString()}? The balance due goes back up.`)) return;
    try {
      await apiFetch(`/suppliers/${supplierId}/payments/${p.id}`, { method: "DELETE" });
      await afterChange();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not delete the payment");
    }
  }

  return (
    <Card>
      <CardBody className="space-y-4">
        <div className="flex items-start justify-between gap-2">
          <p className="text-base font-semibold text-gray-900">Payment history{supplier ? ` — ${supplier.name}` : ""}</p>
          <button type="button" onClick={onClose} className="rounded-md p-1 text-gray-400 hover:bg-gray-100" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>

        {loading ? (
          <TableSkeleton cols={7} />
        ) : error ? (
          <p className="text-sm text-red-600">{error}</p>
        ) : (
          <>
            {supplier && <AccountSummary account={supplier.account} />}
            <PaymentChangeLog url={`/suppliers/${supplierId}/payment-audits`} refreshKey={payments.map((p) => `${p.id}:${p.amount}:${p.discount ?? 0}`).join()} />
            {payments.length === 0 ? (
              <p className="text-sm text-gray-500">No payments recorded for this supplier yet.</p>
            ) : (
              <Table minWidth={800}>
                <thead>
                  <tr>
                    <Th>Date</Th>
                    <Th className="text-right">Amount</Th>
                    <Th>Mode</Th>
                    <Th>Reference</Th>
                    <Th>Paid by</Th>
                    <Th>Done by</Th>
                    <Th>Photo</Th>
                    <Th>Notes</Th>
                    {canEdit && <Th></Th>}
                  </tr>
                </thead>
                <tbody>
                  {payments.map((p) =>
                    editingId === p.id ? (
                      <EditSupplierPaymentRow
                        key={p.id}
                        supplierId={supplierId}
                        payment={p}
                        onDone={async (changed) => {
                          setEditingId(null);
                          if (changed) await afterChange();
                        }}
                      />
                    ) : (
                    <Tr key={p.id}>
                      <Td className="whitespace-nowrap">{new Date(p.paymentDate).toLocaleDateString()}</Td>
                      <Td className="text-right font-medium text-gray-900">
                        {formatINR(p.amount)}
                        {Number(p.discount ?? 0) > 0 && (
                          <span className="block whitespace-nowrap text-xs font-normal text-amber-700">
                            + {formatINR(p.discount!)} discount
                          </span>
                        )}
                      </Td>
                      <Td>{modeLabel(p.paymentMode)}</Td>
                      <Td>{p.reference ?? "-"}</Td>
                      <Td>{p.paidBy ?? "-"}</Td>
                      <Td>{p.createdBy.name}</Td>
                      <Td>
                        {p.proofUrl ? (
                          <button type="button" onClick={() => setZoomedProof(p.proofUrl)} aria-label="View transaction photo">
                            <AuthedImage src={p.proofUrl} alt="Transaction photo" className="h-10 w-10 rounded border border-gray-200 object-cover" />
                          </button>
                        ) : (
                          "-"
                        )}
                      </Td>
                      <Td className="text-xs text-gray-500">{p.notes ?? "-"}</Td>
                      {canEdit && (
                        <Td className="whitespace-nowrap">
                          <button type="button" onClick={() => setEditingId(p.id)} className="mr-3 text-xs font-medium text-blue-600 hover:underline">
                            Edit
                          </button>
                          <button type="button" onClick={() => remove(p)} className="text-xs font-medium text-red-600 hover:underline">
                            Delete
                          </button>
                        </Td>
                      )}
                    </Tr>
                    )
                  )}
                </tbody>
              </Table>
            )}
          </>
        )}
      </CardBody>

      {zoomedProof && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setZoomedProof(null)}>
          <AuthedImage src={zoomedProof} alt="Transaction photo" className="max-h-[85vh] max-w-full rounded-md bg-white object-contain" />
        </div>
      )}
    </Card>
  );
}

function SuppliersPageContent() {
  const { user } = useAuth();
  const isAdmin = user?.role === "ADMIN";
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [suppliers, setSuppliers] = useState<SupplierRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [address, setAddress] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Only one panel open at a time: a payment form or a payment history.
  const [panel, setPanel] = useState<{ kind: "pay" | "history"; supplierId: number } | null>(null);

  async function load() {
    setLoading(true);
    setSuppliers(await apiFetchAll("/suppliers", "suppliers"));
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      await apiFetch("/suppliers", {
        method: "POST",
        body: JSON.stringify({ name, mobile: mobile || undefined, address: address || undefined }),
      });
      setName("");
      setMobile("");
      setAddress("");
      setShowForm(false);
      await load();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Could not create supplier");
    } finally {
      setSubmitting(false);
    }
  }

  // Search and balance filters; the totals above the table follow them.
  const [q, setQ] = useState("");
  const [balance, setBalance] = useState<"" | "DUE" | "CLEAR">("");
  const [sortDue, setSortDue] = useState(false);
  const term = q.trim().toLowerCase();
  const matching = suppliers.filter(
    (s) =>
      (!term || s.name.toLowerCase().includes(term) || (s.mobile ?? "").includes(term)) &&
      (balance === "" || (balance === "DUE" ? s.account.balanceDue > 0.005 : s.account.balanceDue <= 0.005))
  );
  const shown = sortDue ? [...matching].sort((a, b) => b.account.balanceDue - a.account.balanceDue) : matching;

  const panelSupplier = panel ? suppliers.find((s) => s.id === panel.supplierId) : undefined;
  const totals = shown.reduce(
    (acc, s) => ({
      totalPurchased: acc.totalPurchased + s.account.totalPurchased,
      totalPaid: acc.totalPaid + s.account.totalPaid,
      balanceDue: acc.balanceDue + s.account.balanceDue,
    }),
    { totalPurchased: 0, totalPaid: 0, balanceDue: 0 }
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Suppliers"
        description="Vendors you buy parts from, what you've bought from each, and what you've paid them."
        action={
          <Button onClick={() => setShowForm((s) => !s)}>
            <Plus className="h-4 w-4" /> New supplier
          </Button>
        }
      />

      {showForm && (
        <Card className="max-w-md">
          <CardBody>
            <form onSubmit={handleCreate} className="space-y-3">
              <Field label="Supplier name">
                <Input required value={name} onChange={(e) => setName(e.target.value)} />
              </Field>
              <Field label="Mobile (optional)">
                <MobileInput value={mobile} onChange={setMobile} />
              </Field>
              <Field label="Address (optional)">
                <Input value={address} onChange={(e) => setAddress(e.target.value)} />
              </Field>
              {formError && <p className="text-sm text-red-600">{formError}</p>}
              <Button type="submit" disabled={submitting}>
                {submitting ? "Saving..." : "Save supplier"}
              </Button>
            </form>
          </CardBody>
        </Card>
      )}

      {panel?.kind === "pay" && panelSupplier && (
        <RecordPaymentCard
          key={panelSupplier.id}
          supplier={panelSupplier}
          onClose={() => setPanel(null)}
          onSaved={async () => {
            // Show the history straight away so the new payment is visible.
            setPanel({ kind: "history", supplierId: panelSupplier.id });
            await load();
          }}
        />
      )}
      {panel?.kind === "history" && (
        <PaymentHistoryCard key={panel.supplierId} supplierId={panel.supplierId} onClose={() => setPanel(null)} onChanged={load} />
      )}

{deleteError && (
        <p className="flex items-start justify-between gap-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          <span>{deleteError}</span>
          <button type="button" onClick={() => setDeleteError(null)} className="text-xs underline">
            Close
          </button>
        </p>
      )}

      {loading ? (
        <TableSkeleton cols={7} />
      ) : suppliers.length === 0 ? (
        <EmptyState icon={Truck} title="No suppliers yet" description="Add your first supplier above." />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              placeholder="Search supplier by name or mobile"
              aria-label="Search supplier"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              className="w-full max-w-xs"
            />
            <Select aria-label="Balance filter" className="w-auto" value={balance} onChange={(e) => setBalance(e.target.value as "" | "DUE" | "CLEAR")}>
              <option value="">All balances</option>
              <option value="DUE">Balance due</option>
              <option value="CLEAR">Nothing due</option>
            </Select>
            <label className="flex items-center gap-1.5 text-sm text-gray-700">
              <input type="checkbox" checked={sortDue} onChange={(e) => setSortDue(e.target.checked)} />
              Highest balance first
            </label>
            <span className="text-sm text-gray-500">
              {shown.length} {shown.length === 1 ? "supplier" : "suppliers"}
            </span>
          </div>
          <AccountSummary account={totals} />
          <Table minWidth={900}>
            <thead>
              <tr>
                <Th>Name</Th>
                <Th>Mobile</Th>
                <Th className="text-right">Purchased</Th>
                <Th className="text-right">Paid</Th>
                <Th className="text-right">Balance due</Th>
                <Th>Status</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {shown.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-sm text-gray-500">
                    No suppliers match.
                  </td>
                </tr>
              )}
              {shown.map((s) => (
                <Tr key={s.id}>
                  <Td className="font-medium text-gray-900">
                    {s.name}
                    {s.address && <span className="block text-xs font-normal text-gray-500">{s.address}</span>}
                  </Td>
                  <Td>{s.mobile ?? "-"}</Td>
                  <Td className="text-right">{formatINR(s.account.totalPurchased)}</Td>
                  <Td className="text-right text-green-700">{formatINR(s.account.totalPaid)}</Td>
                  <Td className={`text-right font-medium ${s.account.balanceDue > 0 ? "text-red-700" : "text-gray-900"}`}>
                    {formatINR(s.account.balanceDue)}
                  </Td>
                  <Td>
                    <ActiveBadge isActive={s.isActive} />
                  </Td>
                  <Td>
                    <div className="flex justify-end gap-3 whitespace-nowrap">
                      <button
                        onClick={() => setPanel({ kind: "pay", supplierId: s.id })}
                        disabled={s.account.balanceDue <= 0}
                        title={s.account.balanceDue <= 0 ? "Nothing due to this supplier" : undefined}
                        className="inline-flex items-center gap-1 text-xs text-blue-600 hover:underline disabled:cursor-not-allowed disabled:text-gray-400 disabled:no-underline"
                      >
                        <IndianRupee className="h-3 w-3" /> Pay
                      </button>
                      <button
                        onClick={() => setPanel({ kind: "history", supplierId: s.id })}
                        className="inline-flex items-center gap-1 text-xs text-blue-600 hover:underline"
                      >
                        <History className="h-3 w-3" /> Payment history
                      </button>
                      {isAdmin && (
                        <AdminDeleteButton
                          url={`/suppliers/${s.id}`}
                          confirmText={`Delete supplier ${s.name}? This can't be undone.\n\nA supplier with purchases or payments can't be deleted.`}
                          onError={setDeleteError}
                          onDeleted={async () => {
                            if (panel?.supplierId === s.id) setPanel(null);
                            await load();
                          }}
                        />
                      )}
                    </div>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </>
      )}
    </div>
  );
}

export default function SuppliersPage() {
  return (
    <RequireAuth permission="SUPPLIERS">
      <SuppliersPageContent />
    </RequireAuth>
  );
}
