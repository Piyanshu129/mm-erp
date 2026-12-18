"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { hoursWorked, todayISO } from "@/lib/format";
import { apiFetch, ApiError } from "@/lib/api";
import { Table, Th, Td, Tr } from "@/components/ui/Table";

interface SummaryRow {
  employee: { id: number; name: string; role: string | null };
  presentDays: number;
  halfDays: number;
  absentDays: number;
  leaveDays: number;
  effectivePresent: number;
  notMarked: number;
}

interface Summary {
  month: number;
  year: number;
  daysInMonth: number;
  daysSoFar: number;
  rows: SummaryRow[];
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const DAY_STATUS: Record<string, { label: string; className: string }> = {
  PRESENT: { label: "Present", className: "bg-green-50 text-green-700" },
  HALF_DAY: { label: "Half day", className: "bg-sky-50 text-sky-700" },
  ABSENT: { label: "Absent", className: "bg-red-50 text-red-700" },
  LEAVE: { label: "Leave", className: "bg-amber-50 text-amber-700" },
};

interface DayMark {
  date: string;
  status: string;
  inTime: string | null;
  outTime: string | null;
}

// Every day of the month for one employee, with "Not marked" for the days
// nobody marked (days still to come are left blank).
function EmployeeDays({
  employee,
  month,
  refreshKey,
  onClose,
}: {
  employee: { id: number; name: string };
  month: string;
  refreshKey: number;
  onClose: () => void;
}) {
  const [marks, setMarks] = useState<DayMark[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [y, m] = month.split("-").map(Number);

  useEffect(() => {
    setMarks(null);
    apiFetch(`/attendance/summary?employeeId=${employee.id}&month=${m}&year=${y}`)
      .then((body: { days: DayMark[] }) => {
        setMarks(body.days);
        setError(null);
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : "Could not load the days"));
  }, [employee.id, m, y, refreshKey]);

  const byDay = new Map((marks ?? []).map((d) => [d.date.slice(0, 10), d]));
  const today = todayISO();
  const days = Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-gray-900">
          {employee.name} — day by day, {MONTHS[m - 1]} {y}
        </p>
        <button type="button" onClick={onClose} className="rounded-md p-1 text-gray-400 hover:bg-gray-100" aria-label="Close">
          <X className="h-4 w-4" />
        </button>
      </div>
      {error ? (
        <p className="text-sm text-red-600">{error}</p>
      ) : !marks ? (
        <p className="text-sm text-gray-500">Loading...</p>
      ) : (
        <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2 lg:grid-cols-3">
          {days.map((day) => {
            const mark = byDay.get(day);
            const status = mark ? DAY_STATUS[mark.status] : null;
            const hours = hoursWorked(mark?.inTime, mark?.outTime);
            return (
              <li key={day} className="flex items-center justify-between gap-2 rounded-md border border-gray-100 px-2 py-1 text-sm">
                <span className="text-gray-600">
                  {new Date(`${day}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}
                </span>
                <span className="flex items-center gap-2">
                  {hours && <span className="text-xs text-gray-500">{hours}</span>}
                  {status ? (
                    <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${status.className}`}>{status.label}</span>
                  ) : day > today ? (
                    <span className="text-xs text-gray-300">—</span>
                  ) : (
                    <span className="rounded bg-gray-100 px-1.5 py-0.5 text-xs font-medium text-gray-600">Not marked</span>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

// Month totals for every employee: the month of the date picked on the
// sheet. `refreshKey` changes whenever a day is marked, so it stays current.
export function AttendanceMonthSummary({ month, refreshKey }: { month: string; refreshKey: number }) {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [daysFor, setDaysFor] = useState<{ id: number; name: string } | null>(null);

  useEffect(() => {
    const [y, m] = month.split("-").map(Number);
    apiFetch(`/attendance/month-summary?month=${m}&year=${y}`)
      .then((body: Summary) => {
        setSummary(body);
        setError(null);
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : "Could not load the month summary"));
  }, [month, refreshKey]);

  if (error) return <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>;
  if (!summary) return null;

  return (
    <div className="space-y-2">
      <div>
        <h2 className="text-base font-semibold text-gray-900">
          Month summary — {MONTHS[summary.month - 1]} {summary.year}
        </h2>
        <p className="text-xs text-gray-500">
          {summary.daysInMonth} days in the month
          {summary.daysSoFar < summary.daysInMonth && summary.daysSoFar > 0 && ` · ${summary.daysSoFar} so far`}. A half
          day counts as ½ in Total present. Click a name to see that employee&apos;s days.
        </p>
      </div>
      <Table minWidth={760}>
        <thead>
          <tr>
            <Th>Employee</Th>
            <Th className="text-right">Total days</Th>
            <Th className="text-right">Present</Th>
            <Th className="text-right">Half day</Th>
            <Th className="text-right">Absent</Th>
            <Th className="text-right">Leave</Th>
            <Th className="text-right">Not marked</Th>
            <Th className="text-right">Total present</Th>
          </tr>
        </thead>
        <tbody>
          {summary.rows.map((r) => (
            <Tr key={r.employee.id}>
              <Td className="font-medium text-gray-900">
                <button
                  type="button"
                  onClick={() => setDaysFor(daysFor?.id === r.employee.id ? null : r.employee)}
                  aria-expanded={daysFor?.id === r.employee.id}
                  className="text-left text-blue-600 hover:underline"
                >
                  {r.employee.name}
                </button>
              </Td>
              <Td className="text-right">{summary.daysInMonth}</Td>
              <Td className="text-right text-green-700">{r.presentDays}</Td>
              <Td className="text-right text-sky-700">{r.halfDays}</Td>
              <Td className="text-right text-red-700">{r.absentDays}</Td>
              <Td className="text-right text-amber-700">{r.leaveDays}</Td>
              <Td className="text-right text-gray-500">{r.notMarked}</Td>
              <Td className="text-right font-semibold text-gray-900">{r.effectivePresent}</Td>
            </Tr>
          ))}
        </tbody>
      </Table>
      {daysFor && <EmployeeDays employee={daysFor} month={month} refreshKey={refreshKey} onClose={() => setDaysFor(null)} />}
    </div>
  );
}
