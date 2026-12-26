"use client";

import { FormEvent, useEffect, useState } from "react";
import { Pencil, Plus, Trash2, Wrench } from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { RequireAuth } from "@/components/RequireAuth";
import { CATEGORIES, Category, LabourService } from "@/components/LabourPicker";
import { PageHeader } from "@/components/ui/PageHeader";
import { Button } from "@/components/ui/Button";
import { Input, Label, Select } from "@/components/ui/Input";
import { Card, CardBody } from "@/components/ui/Card";
import { Table, Th, Td, Tr } from "@/components/ui/Table";
import { TableSkeleton } from "@/components/ui/Skeleton";

interface VehicleRow {
  id: number;
  make: string;
  model: string;
  category: Category;
  isActive: boolean;
}

const RATE_KEYS = ["rateA", "rateB", "rateC", "rateD"] as const;
type ServiceForm = { name: string; workContent: string; notes: string; rateA: string; rateB: string; rateC: string; rateD: string };
const EMPTY: ServiceForm = { name: "", workContent: "", notes: "", rateA: "", rateB: "", rateC: "", rateD: "" };

const money = (v: string | null) => (v == null ? "—" : `₹${Number(v).toLocaleString("en-IN")}`);

function ServicesTab({ isAdmin, names }: { isAdmin: boolean; names: Record<string, string> }) {
  const [services, setServices] = useState<LabourService[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const [form, setForm] = useState<ServiceForm>(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function load() {
    const body = await apiFetch("/labour-rates/services?all=1");
    setServices(body.services);
    setLoading(false);
  }
  useEffect(() => {
    load().catch((e) => setError(e instanceof ApiError ? e.message : "Could not load"));
  }, []);

  function open(s: LabourService | null) {
    setError(null);
    setEditing(s ? s.id : "new");
    setForm(
      s
        ? { name: s.name, workContent: s.workContent ?? "", notes: s.notes ?? "", rateA: s.rateA ?? "", rateB: s.rateB ?? "", rateC: s.rateC ?? "", rateD: s.rateD ?? "" }
        : EMPTY
    );
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    const rate = (v: string) => (v.trim() === "" ? null : Number(v));
    try {
      await apiFetch(editing === "new" ? "/labour-rates/services" : `/labour-rates/services/${editing}`, {
        method: editing === "new" ? "POST" : "PATCH",
        body: JSON.stringify({
          name: form.name,
          workContent: form.workContent.trim() || null,
          notes: form.notes.trim() || null,
          rateA: rate(form.rateA),
          rateB: rate(form.rateB),
          rateC: rate(form.rateC),
          rateD: rate(form.rateD),
        }),
      });
      setEditing(null);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save");
    } finally {
      setSaving(false);
    }
  }

  async function toggle(s: LabourService) {
    await apiFetch(`/labour-rates/services/${s.id}`, { method: "PATCH", body: JSON.stringify({ isActive: !s.isActive }) });
    await load();
  }

  async function remove(s: LabourService) {
    if (!window.confirm(`Delete "${s.name}" from the labour rate list?\n\nJob cards and bills that already use it are not changed. To keep it but stop it showing on job cards, use Hide instead.`)) return;
    setError(null);
    try {
      await apiFetch(`/labour-rates/services/${s.id}`, { method: "DELETE" });
      if (editing === s.id) setEditing(null);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not delete");
    }
  }

  const term = q.trim().toLowerCase();
  const shown = services.filter((s) => !term || `${s.code} ${s.name} ${s.workContent ?? ""}`.toLowerCase().includes(term));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input placeholder="Search a service" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
        {isAdmin && (
          <Button onClick={() => open(null)}>
            <Plus className="h-4 w-4" /> New service
          </Button>
        )}
      </div>
      <p className="text-xs text-gray-500">
        {CATEGORIES.filter((c) => c !== "E").map((c) => `${c}: ${names[c] ?? ""}`).join(" · ")}. Category E is quoted by hand. Rates are for labour only; parts and oils are extra.
      </p>

      {error && editing == null && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {editing != null && (
        <Card className="max-w-2xl">
          <CardBody>
            <form onSubmit={save} className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="col-span-2 sm:col-span-4">
                <Label>Service name</Label>
                <Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              {RATE_KEYS.map((k, i) => (
                <div key={k}>
                  <Label>Rate {CATEGORIES[i]} (₹)</Label>
                  <Input type="number" min={0} step="0.01" value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
                </div>
              ))}
              <div className="col-span-2 sm:col-span-4">
                <Label>Work included</Label>
                <Input value={form.workContent} onChange={(e) => setForm({ ...form, workContent: e.target.value })} />
              </div>
              <div className="col-span-2 sm:col-span-4">
                <Label>Note (e.g. per side, parts extra)</Label>
                <Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
              </div>
              {error && <p className="col-span-2 text-sm text-red-600 sm:col-span-4">{error}</p>}
              <div className="col-span-2 flex gap-2 sm:col-span-4">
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

      {loading ? (
        <TableSkeleton cols={7} />
      ) : (
        <Table minWidth={900}>
          <thead>
            <tr>
              <Th>Code</Th>
              <Th>Service</Th>
              {CATEGORIES.slice(0, 4).map((c) => (
                <Th key={c} className="text-right">
                  {c}
                </Th>
              ))}
              <Th>Note</Th>
              {isAdmin && <Th />}
            </tr>
          </thead>
          <tbody>
            {shown.map((s) => (
              <Tr key={s.id}>
                <Td className="font-mono text-xs">{s.code}</Td>
                <Td className={s.isActive ? "" : "text-gray-400 line-through"}>
                  <span className="font-medium text-gray-900">{s.name}</span>
                  {s.workContent && <span className="block text-xs font-normal text-gray-500">{s.workContent}</span>}
                </Td>
                {RATE_KEYS.map((k) => (
                  <Td key={k} className="whitespace-nowrap text-right">
                    {money(s[k])}
                  </Td>
                ))}
                <Td className="text-xs text-gray-500">{s.notes ?? ""}</Td>
                {isAdmin && (
                  <Td>
                    <div className="flex justify-end gap-3 whitespace-nowrap">
                      <button type="button" onClick={() => open(s)} className="inline-flex items-center gap-1 text-xs text-blue-600 hover:underline">
                        <Pencil className="h-3 w-3" /> Edit
                      </button>
                      <button type="button" onClick={() => toggle(s)} className="text-xs text-gray-600 hover:underline">
                        {s.isActive ? "Hide" : "Show"}
                      </button>
                      <button type="button" onClick={() => remove(s)} className="inline-flex items-center gap-1 text-xs text-red-600 hover:underline">
                        <Trash2 className="h-3 w-3" /> Delete
                      </button>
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

function VehiclesTab({ isAdmin, names }: { isAdmin: boolean; names: Record<string, string> }) {
  const [vehicles, setVehicles] = useState<VehicleRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [category, setCategory] = useState<Category>("A");
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const body = await apiFetch("/labour-rates/vehicles");
    setVehicles(body.vehicles);
    setLoading(false);
  }
  useEffect(() => {
    load().catch((e) => setError(e instanceof ApiError ? e.message : "Could not load"));
  }, []);

  async function change(v: VehicleRow, next: { category?: Category; isActive?: boolean }) {
    setError(null);
    try {
      await apiFetch(`/labour-rates/vehicles/${v.id}`, { method: "PATCH", body: JSON.stringify(next) });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save");
    }
  }

  async function remove(v: VehicleRow) {
    if (!window.confirm(`Delete ${v.make} ${v.model} from the car category list?\n\nOnly the list entry goes; no vehicle, job card or bill is changed.`)) return;
    setError(null);
    try {
      await apiFetch(`/labour-rates/vehicles/${v.id}`, { method: "DELETE" });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not delete");
    }
  }

  async function add(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch("/labour-rates/vehicles", { method: "POST", body: JSON.stringify({ make, model, category }) });
      setMake("");
      setModel("");
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not add");
    }
  }

  const term = q.trim().toLowerCase();
  const shown = vehicles.filter((v) => !term || `${v.make} ${v.model} ${v.category}`.toLowerCase().includes(term));

  return (
    <div className="space-y-4">
      <Input placeholder="Search make, model or category" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
      <p className="text-xs text-gray-500">{CATEGORIES.map((c) => `${c}: ${names[c] ?? ""}`).join(" · ")}</p>
      {isAdmin && (
        <form onSubmit={add} className="flex max-w-2xl flex-wrap items-end gap-2">
          <div>
            <Label>Make</Label>
            <Input required value={make} onChange={(e) => setMake(e.target.value)} />
          </div>
          <div>
            <Label>Model</Label>
            <Input required value={model} onChange={(e) => setModel(e.target.value)} />
          </div>
          <div>
            <Label>Category</Label>
            <Select value={category} onChange={(e) => setCategory(e.target.value as Category)}>
              {CATEGORIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          </div>
          <Button type="submit">
            <Plus className="h-4 w-4" /> Add car
          </Button>
        </form>
      )}
      {error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {loading ? (
        <TableSkeleton cols={3} />
      ) : (
        <Table minWidth={500}>
          <thead>
            <tr>
              <Th>Make</Th>
              <Th>Model</Th>
              <Th>Category</Th>
              {isAdmin && <Th />}
            </tr>
          </thead>
          <tbody>
            {shown.map((v) => (
              <Tr key={v.id}>
                <Td className={v.isActive ? "" : "text-gray-400 line-through"}>{v.make}</Td>
                <Td className={v.isActive ? "font-medium text-gray-900" : "text-gray-400 line-through"}>{v.model}</Td>
                <Td>
                  {isAdmin ? (
                    <Select aria-label="Category" className="w-20" value={v.category} onChange={(e) => change(v, { category: e.target.value as Category })}>
                      {CATEGORIES.map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </Select>
                  ) : (
                    v.category
                  )}
                </Td>
                {isAdmin && (
                  <Td>
                    <div className="flex justify-end gap-3 whitespace-nowrap">
                      <button type="button" onClick={() => change(v, { isActive: !v.isActive })} className="text-xs text-gray-600 hover:underline">
                        {v.isActive ? "Hide" : "Show"}
                      </button>
                      <button type="button" onClick={() => remove(v)} className="inline-flex items-center gap-1 text-xs text-red-600 hover:underline">
                        <Trash2 className="h-3 w-3" /> Delete
                      </button>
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

function LabourRatesPageContent() {
  const { user } = useAuth();
  const isAdmin = user?.role === "ADMIN";
  const [tab, setTab] = useState<"services" | "vehicles">("services");
  const [names, setNames] = useState<Record<string, string>>({});
  useEffect(() => {
    apiFetch("/labour-rates/services").then((b) => setNames(b.categories)).catch(() => {});
  }, []);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Labour Rates"
        description="The labour rate for each service by car category, and each car's category. On a job card, pick a service and its rate is filled in. Only an admin can change the list."
      />
      <div className="flex gap-2" role="tablist">
        {(["services", "vehicles"] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-sm font-medium ${
              tab === t ? "border-blue-600 bg-blue-600 text-white" : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
            }`}
          >
            {t === "services" && <Wrench className="h-3.5 w-3.5" />}
            {t === "services" ? "Services & rates" : "Car categories"}
          </button>
        ))}
      </div>
      {tab === "services" ? <ServicesTab isAdmin={isAdmin} names={names} /> : <VehiclesTab isAdmin={isAdmin} names={names} />}
    </div>
  );
}

export default function LabourRatesPage() {
  return (
    <RequireAuth permission="JOB_CARDS">
      <LabourRatesPageContent />
    </RequireAuth>
  );
}
