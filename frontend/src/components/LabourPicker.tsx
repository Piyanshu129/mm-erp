"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { formatINR } from "@/lib/format";
import { Input, Select } from "@/components/ui/Input";

export interface LabourService {
  id: number;
  code: string;
  name: string;
  workContent: string | null;
  rateA: string | null;
  rateB: string | null;
  rateC: string | null;
  rateD: string | null;
  notes: string | null;
  isActive: boolean;
}

export const CATEGORIES = ["A", "B", "C", "D", "E"] as const;
export type Category = (typeof CATEGORIES)[number];

export function rateFor(service: LabourService, category: Category): number | null {
  const value = category === "E" ? null : service[`rate${category}` as "rateA"];
  return value == null ? null : Number(value);
}

// The normal service package already covers these, so both shouldn't be billed.
const PACKAGE_PARTS = ["LAB-002", "LAB-003", "LAB-004", "LAB-005"];

// Choose a service from the rate list: its rate for the car's category is
// filled in (still editable below). Pre-selects the category from the vehicle.
export function LabourPicker({
  vehicleId,
  existing,
  onPick,
}: {
  vehicleId: number;
  // Descriptions already on the job card, for the package warning.
  existing: string[];
  onPick: (pick: { description: string; rate: string }) => void;
}) {
  const [services, setServices] = useState<LabourService[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [category, setCategory] = useState<Category>("A");
  const [matched, setMatched] = useState<string | null | undefined>(undefined);
  const [search, setSearch] = useState("");
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    apiFetch("/labour-rates/services").then((b) => {
      setServices(b.services);
      setNames(b.categories);
    }).catch(() => setServices([]));
    apiFetch(`/labour-rates/category-for-vehicle/${vehicleId}`).then((b: { category: Category | null; matched: string | null }) => {
      setMatched(b.matched);
      if (b.category) setCategory(b.category);
    }).catch(() => setMatched(null));
  }, [vehicleId]);

  const label = (s: LabourService) => `${s.code} · ${s.name}`;

  function choose(text: string) {
    setSearch(text);
    const service = services.find((s) => label(s) === text);
    if (!service) return;
    const rate = rateFor(service, category);
    const have = (code: string) => {
      const other = services.find((s) => s.code === code);
      return !!other && existing.some((d) => d.trim().toLowerCase() === other.name.toLowerCase());
    };
    let warn: string | null = null;
    if (service.code === "LAB-001" && PACKAGE_PARTS.some(have)) warn = "Oil, filter or AC filter work is already on this job card — the normal service package includes them.";
    if (PACKAGE_PARTS.includes(service.code) && have("LAB-001")) warn = "The normal service package is already on this job card and includes this work.";
    setNote(
      warn ??
        (rate == null
          ? category === "E"
            ? "Luxury cars are quoted by hand — enter the rate yourself."
            : "No rate set for this category — enter the rate yourself."
          : service.notes)
    );
    onPick({ description: service.name, rate: rate == null ? "" : String(rate) });
    setSearch("");
  }

  if (services.length === 0) return null;
  return (
    <div className="mb-3 space-y-2 rounded-md bg-blue-50 p-3">
      <p className="text-sm font-semibold text-gray-900">Pick from the labour rate list</p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <Input
            list="labour-services"
            placeholder="Type to search a service, e.g. brake pad"
            value={search}
            onChange={(e) => choose(e.target.value)}
            autoComplete="off"
          />
          <datalist id="labour-services">
            {services.map((s) => (
              <option key={s.id} value={label(s)} />
            ))}
          </datalist>
        </div>
        <Select aria-label="Vehicle category" value={category} onChange={(e) => setCategory(e.target.value as Category)}>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              Category {c}
            </option>
          ))}
        </Select>
      </div>
      <p className="text-xs text-gray-600">
        {matched === undefined
          ? "Finding this car's category..."
          : matched
            ? `Category ${category} — ${names[category] ?? ""} (as ${matched}).`
            : `This car isn't in the list — choose its category. ${names[category] ?? ""}`}
      </p>
      {note && <p className="text-xs font-medium text-amber-700">{note}</p>}
    </div>
  );
}

export { formatINR };
