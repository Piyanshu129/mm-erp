"use client";

import { useEffect, useState } from "react";
import { Input, Select } from "@/components/ui/Input";
import { InvoiceAccount } from "@/components/InvoiceAccountPanel";
import { formatINR } from "@/lib/format";

export interface DueFilterValue {
  show: "" | "DUE" | "CLEAR";
  // Smallest due amount to show, as typed.
  min: string;
  sort: "" | "DUE_HIGH" | "DUE_LOW";
}

export const NO_DUE_FILTER: DueFilterValue = { show: "", min: "", sort: "" };

// The filter, starting on "With due" when the page is opened with ?due=DUE
// (the dashboard's due card).
export function useDueFilter() {
  const [filter, setFilter] = useState<DueFilterValue>(NO_DUE_FILTER);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("due") === "DUE") {
      setFilter({ ...NO_DUE_FILTER, show: "DUE", sort: "DUE_HIGH" });
    }
  }, []);
  return [filter, setFilter] as const;
}

export function applyDueFilter<T extends { account: InvoiceAccount }>(rows: T[], f: DueFilterValue): T[] {
  const min = Number(f.min) || 0;
  const kept = rows.filter((r) => {
    const due = r.account.balanceDue;
    if (f.show === "DUE" && due <= 0.005) return false;
    if (f.show === "CLEAR" && due > 0.005) return false;
    return min <= 0 || due >= min;
  });
  if (!f.sort) return kept;
  const way = f.sort === "DUE_HIGH" ? -1 : 1;
  return [...kept].sort((a, b) => way * (a.account.balanceDue - b.account.balanceDue));
}

export function DueFilter({
  value,
  onChange,
  rows,
}: {
  value: DueFilterValue;
  onChange: (v: DueFilterValue) => void;
  // The rows left after filtering, for their total.
  rows: { account: InvoiceAccount }[];
}) {
  const totalDue = rows.reduce((t, r) => t + Math.max(0, r.account.balanceDue), 0);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select aria-label="Due filter" className="w-auto" value={value.show} onChange={(e) => onChange({ ...value, show: e.target.value as DueFilterValue["show"] })}>
        <option value="">All balances</option>
        <option value="DUE">With due amount</option>
        <option value="CLEAR">No due</option>
      </Select>
      <Input
        type="number"
        min={0}
        aria-label="Minimum due amount"
        placeholder="Due at least ₹"
        className="w-40"
        value={value.min}
        onChange={(e) => onChange({ ...value, min: e.target.value })}
      />
      <Select aria-label="Sort by due" className="w-auto" value={value.sort} onChange={(e) => onChange({ ...value, sort: e.target.value as DueFilterValue["sort"] })}>
        <option value="">Newest first</option>
        <option value="DUE_HIGH">Highest due first</option>
        <option value="DUE_LOW">Lowest due first</option>
      </Select>
      <span className="text-sm text-gray-600">
        Total due shown: <strong className="text-red-700">{formatINR(totalDue)}</strong>
      </span>
    </div>
  );
}
