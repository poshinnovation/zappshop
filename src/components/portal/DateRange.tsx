"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

export type Range = { from: Date; to: Date; label: string };

const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const add = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export const PRESETS: { id: string; label: string; range: () => Range }[] = [
  { id: "today", label: "Today", range: () => ({ from: day(new Date()), to: add(day(new Date()), 1), label: "Today" }) },
  { id: "yesterday", label: "Yesterday", range: () => ({ from: add(day(new Date()), -1), to: day(new Date()), label: "Yesterday" }) },
  { id: "7d", label: "7 days", range: () => ({ from: add(day(new Date()), -6), to: add(day(new Date()), 1), label: "Last 7 days" }) },
  { id: "month", label: "This month", range: () => { const n = new Date(); return { from: new Date(n.getFullYear(), n.getMonth(), 1), to: add(day(n), 1), label: "This month" }; } },
  { id: "last", label: "Last month", range: () => { const n = new Date(); return { from: new Date(n.getFullYear(), n.getMonth() - 1, 1), to: new Date(n.getFullYear(), n.getMonth(), 1), label: "Last month" }; } },
];

export const todayRange = () => PRESETS[0].range();

/** Preset buttons plus custom from / to dates. */
export function DateRange({ value, onChange }: { value: Range; onChange: (r: Range) => void }) {
  const [custom, setCustom] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-1.5" data-testid="date-range">
      {PRESETS.map((p) => (
        <button
          key={p.id}
          onClick={() => { setCustom(false); onChange(p.range()); }}
          className={cn("rounded-full px-3 py-1.5 text-xs font-bold ring-1", !custom && value.label === p.range().label ? "bg-ink text-white ring-ink" : "bg-white text-ink/60 ring-ink/10")}
        >
          {p.label}
        </button>
      ))}
      <button onClick={() => setCustom(true)} className={cn("rounded-full px-3 py-1.5 text-xs font-bold ring-1", custom ? "bg-ink text-white ring-ink" : "bg-white text-ink/60 ring-ink/10")}>
        Dates…
      </button>
      {custom && (
        <span className="flex items-center gap-1 text-xs">
          <input type="date" className="h-8 rounded-lg border border-ink/10 px-2" value={ymd(value.from)} onChange={(e) => e.target.value && onChange({ from: day(new Date(e.target.value + "T00:00")), to: value.to, label: "Custom" })} />
          to
          <input type="date" className="h-8 rounded-lg border border-ink/10 px-2" value={ymd(add(value.to, -1))} onChange={(e) => e.target.value && onChange({ from: value.from, to: add(day(new Date(e.target.value + "T00:00")), 1), label: "Custom" })} />
        </span>
      )}
    </div>
  );
}

/** Download rows as a CSV file (opens in Excel / Google Sheets). */
export function downloadCsv(name: string, rows: (string | number | null | undefined)[][]) {
  const cell = (v: string | number | null | undefined) => {
    const s = v == null ? "" : String(v);
    return /[",\n\r]/.test(s) || /^[=+\-@]/.test(s) ? `"${(/^[=+\-@]/.test(s) && isNaN(Number(s)) ? "'" : "") + s.replace(/"/g, '""')}"` : s;
  };
  const csv = "\uFEFF" + rows.map((r) => r.map(cell).join(",")).join("\r\n");
  downloadFile(name.endsWith(".csv") ? name : `${name}.csv`, csv, "text/csv;charset=utf-8");
}

export function downloadFile(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const fileDate = (r: Range) => `${ymd(r.from)}_to_${ymd(add(r.to, -1))}`;
