"use client";

import { BarChart3, Download, FileCode2, IndianRupee, Percent, Receipt, TrendingUp } from "lucide-react";
import { useMemo, useState } from "react";
import { DateRange, downloadCsv, downloadFile, fileDate, todayRange, type Range } from "@/components/portal/DateRange";
import { useStore } from "@/components/portal/StoreContext";
import { Button, Card, EmptyState, PageHeader, Spinner, StatCard, toast } from "@/components/ui";
import { listCategories, listInvoices, listItems } from "@/lib/api";
import { MODE_LABEL, TYPE_LABEL } from "@/lib/bill-format";
import { gstRegistered, settingsOf } from "@/lib/gst";
import { useAsync } from "@/lib/hooks";
import { listCustomers } from "@/lib/pos";
import * as R from "@/lib/reports";
import { cn, inr } from "@/lib/utils";

type Tab = "sales" | "items" | "gst" | "payments" | "staff" | "profit";
const TABS: { id: Tab; label: string }[] = [
  { id: "sales", label: "Sales" },
  { id: "items", label: "Items & categories" },
  { id: "gst", label: "GST" },
  { id: "payments", label: "Payments & channels" },
  { id: "staff", label: "Staff, discounts, voids" },
  { id: "profit", label: "Profit" },
];

export default function ReportsPage() {
  const { store } = useStore();
  const [range, setRange] = useState<Range>(todayRange);
  const [tab, setTab] = useState<Tab>("sales");
  const data = useAsync(async () => {
    const [bills, items, cats] = await Promise.all([listInvoices(store.id, { from: range.from, to: range.to }), listItems(store.id), listCategories(store.id)]);
    return { bills, items, cats };
  }, [store.id, range.from.getTime(), range.to.getTime()]);

  const bills = useMemo(() => data.data?.bills ?? [], [data.data]);
  const items = useMemo(() => data.data?.items ?? [], [data.data]);
  const sum = useMemo(() => R.summary(bills), [bills]);
  const fd = fileDate(range);
  const state = (settingsOf(store).gstin ?? "").slice(0, 2);

  return (
    <div>
      <PageHeader
        title="Reports"
        subtitle="Sales, items, GST returns, payments and profit. Every table downloads for Excel; GST and Tally files are ready for your accountant."
        actions={
          <Button variant="secondary" onClick={() => downloadFile(`tally_${fd}.xml`, R.tallyXml(bills, settingsOf(store).legalName || store.name), "application/xml")} disabled={!bills.length} data-testid="tally-export">
            <FileCode2 className="size-4" /> Tally XML
          </Button>
        }
      />
      <div className="mb-4"><DateRange value={range} onChange={setRange} /></div>

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4" data-testid="report-summary">
        <StatCard label="Total sales" value={inr(sum.total)} icon={<IndianRupee className="size-5" />} trend={`${sum.bills} bills · avg ${inr(sum.avg)}`} />
        <StatCard label="Without tax" value={inr(sum.net)} icon={<TrendingUp className="size-5" />} tone="purple" trend={`GST ${inr(sum.tax)}`} />
        <StatCard label="Discounts" value={inr(sum.discount)} icon={<Percent className="size-5" />} tone="ink" trend={`Charges ${inr(sum.charges)}`} />
        <StatCard label="Voided" value={inr(sum.voidAmount)} icon={<Receipt className="size-5" />} tone="green" trend={`${sum.voidCount} bills · owed ${inr(sum.due)}`} />
      </div>

      <div className="scrollbar-none mb-4 flex gap-1.5 overflow-x-auto">
        {TABS.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)} className={cn("shrink-0 rounded-xl px-3 py-1.5 text-sm font-semibold", tab === t.id ? "bg-white text-zpurple shadow-sm ring-1 ring-zpurple/20" : "text-ink/55")} data-testid={`rtab-${t.id}`}>
            {t.label}
          </button>
        ))}
      </div>

      {data.loading && !data.data ? (
        <div className="grid place-items-center py-16"><Spinner /></div>
      ) : !bills.length ? (
        <EmptyState icon={<BarChart3 className="size-6" />} title="No bills in this period" text="Pick another date range." />
      ) : (
        <div className="space-y-4">
          {tab === "sales" && (
            <>
              <Section title="Sales by day" onCsv={() => downloadCsv(`daily_${fd}`, [["Day", "Bills", "Sales"], ...R.byDay(bills, range.from, range.to).map((r) => [r.label, r.count, r.amount])])}>
                <Bars rows={R.byDay(bills, range.from, range.to)} />
              </Section>
              <Section title="Sales by hour" onCsv={() => downloadCsv(`hourly_${fd}`, [["Hour", "Bills", "Sales"], ...R.byHour(bills).map((r) => [r.label, r.count, r.amount])])}>
                <Bars rows={R.byHour(bills).filter((r, i, a) => r.count > 0 || (i > a.findIndex((x) => x.count > 0) && i < a.length - [...a].reverse().findIndex((x) => x.count > 0)))} />
              </Section>
              <Section title="Dine-in, takeaway, delivery">
                <SumTable rows={R.byType(bills).map((r) => ({ ...r, label: TYPE_LABEL[r.key] ?? r.key }))} cols={["Type", "Bills", "Sales"]} />
              </Section>
            </>
          )}

          {tab === "items" && (
            <>
              <Section title="Item-wise sales" onCsv={() => downloadCsv(`items_${fd}`, [["Item", "Qty", "Sales (after discount, before tax)"], ...R.byItem(bills, items).map((r) => [r.label, r.qty, r.amount])])}>
                <SumTable rows={R.byItem(bills, items)} cols={["Item", "Qty", "Sales"]} qty />
              </Section>
              <Section title="Category-wise sales" onCsv={() => downloadCsv(`categories_${fd}`, [["Category", "Qty", "Sales"], ...R.byCategory(bills, items, data.data?.cats ?? []).map((r) => [r.label, r.qty, r.amount])])}>
                <SumTable rows={R.byCategory(bills, items, data.data?.cats ?? [])} cols={["Category", "Qty", "Sales"]} qty />
              </Section>
            </>
          )}

          {tab === "gst" && <GstTab bills={bills} fd={fd} state={state} />}

          {tab === "payments" && (
            <>
              <Section title="Payment modes" onCsv={() => downloadCsv(`payments_${fd}`, [["Mode", "Payments", "Amount"], ...R.byPayment(bills).map((r) => [MODE_LABEL[r.key] ?? r.key, r.count, r.amount])])}>
                <SumTable rows={R.byPayment(bills).map((r) => ({ ...r, label: MODE_LABEL[r.key] ?? r.key }))} cols={["Mode", "Payments", "Amount"]} />
                <p className="mt-2 text-xs text-ink/50">Cash in drawer for this period: <b>{inr(R.byPayment(bills).find((r) => r.key === "cash")?.amount ?? 0)}</b></p>
              </Section>
              <Section title="Channels (commission check)" onCsv={() => downloadCsv(`channels_${fd}`, [["Channel", "Bills", "Sales", "Commission", "You get"], ...R.byChannel(bills).map((r) => [r.label, r.count, r.amount, r.extra ?? 0, r.amount - (r.extra ?? 0)])])}>
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-ink/50"><tr><th className="py-1">Channel</th><th>Bills</th><th className="text-right">Sales</th><th className="text-right">Commission</th><th className="text-right">You get</th></tr></thead>
                  <tbody>
                    {R.byChannel(bills).map((r) => (
                      <tr key={r.key} className="border-t border-ink/5"><td className="py-1.5">{r.label}</td><td>{r.count}</td><td className="text-right tabular-nums">{inr(r.amount)}</td><td className="text-right tabular-nums">{inr(r.extra ?? 0)}</td><td className="text-right font-semibold tabular-nums">{inr(r.amount - (r.extra ?? 0))}</td></tr>
                    ))}
                  </tbody>
                </table>
                <p className="mt-2 text-xs text-ink/50">Compare &quot;You get&quot; with the payout statement from each app. Set commission % per channel in Settings → Features.</p>
              </Section>
            </>
          )}

          {tab === "staff" && (
            <>
              <Section title="Sales by staff" onCsv={() => downloadCsv(`staff_${fd}`, [["Staff", "Bills", "Sales", "Discounts given"], ...R.byStaff(bills).map((r) => [r.label, r.count, r.amount, r.extra ?? 0])])}>
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-ink/50"><tr><th className="py-1">Staff</th><th>Bills</th><th className="text-right">Sales</th><th className="text-right">Discounts</th></tr></thead>
                  <tbody>{R.byStaff(bills).map((r) => <tr key={r.key} className="border-t border-ink/5"><td className="py-1.5">{r.label}</td><td>{r.count}</td><td className="text-right tabular-nums">{inr(r.amount)}</td><td className="text-right tabular-nums">{inr(r.extra ?? 0)}</td></tr>)}</tbody>
                </table>
              </Section>
              <Section title="Discounts" onCsv={() => downloadCsv(`discounts_${fd}`, [["Bill", "Time", "Discount", "Reason", "By", "Bill total"], ...R.discounts(bills).map((d) => [d.number, new Date(d.at).toLocaleString("en-IN"), d.amount, d.reason, d.by, d.total])])}>
                <List rows={R.discounts(bills).map((d) => [`#${d.number}`, d.reason || "No reason", d.by, inr(d.amount)])} empty="No discounts" />
              </Section>
              <Section title="Voided bills" onCsv={() => downloadCsv(`voids_${fd}`, [["Bill", "Time", "Total", "Reason", "Staff"], ...bills.filter((b) => b.status === "void").map((b) => [b.number, new Date(b.created_at).toLocaleString("en-IN"), b.total, b.void_reason ?? "", b.staff_name ?? ""])])}>
                <List rows={bills.filter((b) => b.status === "void").map((b) => [`#${b.number}`, b.void_reason || "", b.staff_name || "Owner", inr(b.total)])} empty="No voided bills" />
              </Section>
            </>
          )}

          {tab === "profit" && <ProfitTab bills={bills} items={items} fd={fd} />}
        </div>
      )}
    </div>
  );
}

function GstTab({ bills, fd, state }: { bills: Parameters<typeof R.gstByRate>[0]; fd: string; state: string }) {
  const { store } = useStore();
  const rates = R.gstByRate(bills);
  const hsn = R.hsnSummary(bills, store);
  const reg = gstRegistered(store);
  const buyers = useAsync(() => listCustomers(store.id).catch(() => []), [store.id]);
  const b2b = bills.filter((b) => b.customer_gstin && b.status !== "void" && !b.hidden).length;
  function eInvoice() {
    const r = R.eInvoices(bills, store, (buyers.data ?? []).filter((c) => c.gstin).map((c) => ({ gstin: c.gstin, name: c.name, address: c.address, pin: c.pin })));
    if (r.missing.length) toast.error(`Fill in first: ${r.missing.slice(0, 3).join("; ")}${r.missing.length > 3 ? "…" : ""}`);
    else downloadFile(`einvoice_${fd}.json`, JSON.stringify(r.docs, null, 2), "application/json");
  }
  return (
    <>
      {!reg && <Card className="bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">Add your GSTIN in Settings → GST & billing to print tax invoices. GSTR-1 files need the state code from your GSTIN.</Card>}
      <Section title="GST by rate" onCsv={() => downloadCsv(`gst_rates_${fd}`, [["GST %", "Bills", "Taxable value", "CGST", "SGST", "IGST", "Total tax"], ...rates.map((r) => [r.rate, r.bills, r.taxable, r.cgst, r.sgst, r.igst, r.tax])])}>
        <table className="w-full text-sm" data-testid="gst-rates">
          <thead className="text-left text-xs text-ink/50"><tr><th className="py-1">GST %</th><th className="text-right">Taxable</th><th className="text-right">CGST</th><th className="text-right">SGST</th><th className="text-right">IGST</th><th className="text-right">Tax</th></tr></thead>
          <tbody>
            {rates.map((r) => <tr key={r.rate} className="border-t border-ink/5 tabular-nums"><td className="py-1.5">{r.rate}%</td><td className="text-right">{inr(r.taxable)}</td><td className="text-right">{inr(r.cgst)}</td><td className="text-right">{inr(r.sgst)}</td><td className="text-right">{inr(r.igst)}</td><td className="text-right font-semibold">{inr(r.tax)}</td></tr>)}
          </tbody>
        </table>
      </Section>
      <Section title="HSN summary (GSTR-1 table 12)" onCsv={() => downloadCsv(`hsn_${fd}`, [["HSN", "Description", "UQC", "Total Quantity", "Total Value", "Rate", "Taxable Value", "Integrated Tax Amount", "Central Tax Amount", "State/UT Tax Amount", "Cess Amount"], ...hsn.map((r) => [r.hsn, r.desc, r.unit, r.qty, r.total, r.rate, r.taxable, r.igst, r.cgst, r.sgst, 0])])}>
        <List rows={hsn.map((r) => [r.hsn || "—", `${r.desc} · ${r.rate}%`, `${r.qty} ${r.unit}`, inr(r.taxable)])} empty="No sales" />
        {hsn.some((r) => !r.hsn) && <p className="mt-2 text-xs text-amber-700">Some items have no HSN / SAC code. Add it on each item in Menu.</p>}
      </Section>
      <Section title="GSTR-1 files (offline tool format)">
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => downloadCsv(`b2b_${fd}`, R.gstr1B2b(bills, store, state))}><Download className="size-4" /> B2B (customers with GSTIN)</Button>
          <Button variant="secondary" onClick={() => downloadCsv(`b2cs_${fd}`, R.gstr1B2cs(bills, state || "00"))} data-testid="b2cs"><Download className="size-4" /> B2CS (consumers)</Button>
        </div>
        <p className="mt-2 text-xs text-ink/50">Open them in the GST offline utility or give them to your CA. Restaurants paying 5% without input credit file the same way.</p>
        <div className="mt-4 border-t border-ink/5 pt-3">
          <Button variant="secondary" onClick={eInvoice} disabled={!b2b} data-testid="einvoice"><Download className="size-4" /> E-invoice JSON ({b2b} B2B bills)</Button>
          <p className="mt-2 text-xs text-ink/50">For businesses that must issue e-invoices: upload this file on einvoice1.gst.gov.in (Bulk upload) to get the IRN and QR for each bill.</p>
        </div>
      </Section>
    </>
  );
}

function ProfitTab({ bills, items, fd }: { bills: Parameters<typeof R.profit>[0]; items: Parameters<typeof R.profit>[1]; fd: string }) {
  const p = R.profit(bills, items);
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Sales (before tax)" value={inr(p.revenue)} icon={<IndianRupee className="size-5" />} />
        <StatCard label="Cost of items" value={inr(p.cogs)} icon={<Receipt className="size-5" />} tone="ink" />
        <StatCard label="Gross profit" value={inr(p.gross)} icon={<TrendingUp className="size-5" />} tone="green" trend={`${p.margin}% margin`} />
      </div>
      {p.missing > 0 && <Card className="bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">{p.missing} item{p.missing > 1 ? "s have" : " has"} no cost price, so the profit is too high. Add &quot;Cost&quot; on items in Menu.</Card>}
      <Section title="Profit by item" onCsv={() => downloadCsv(`profit_${fd}`, [["Item", "Qty", "Sales", "Cost", "Profit", "Margin %"], ...p.rows.map((r) => [r.label, r.qty, r.amount, r.extra ?? 0, r.amount - (r.extra ?? 0), r.amount ? Math.round(((r.amount - (r.extra ?? 0)) / r.amount) * 100) : 0])])}>
        <List rows={p.rows.map((r) => [r.label, `${r.qty} sold`, r.extra ? `cost ${inr(r.extra)}` : "no cost", inr(r.amount - (r.extra ?? 0))])} empty="No sales" />
      </Section>
    </>
  );
}

function Section({ title, onCsv, children }: { title: string; onCsv?: () => void; children: React.ReactNode }) {
  return (
    <Card className="p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="font-display font-bold">{title}</h2>
        {onCsv && <button onClick={onCsv} className="flex items-center gap-1 text-xs font-semibold text-zpurple"><Download className="size-3.5" /> CSV</button>}
      </div>
      {children}
    </Card>
  );
}

/** One-series bar chart: brand colour, thin rounded bars, hover shows the numbers; the CSV is the table view. */
function Bars({ rows }: { rows: { key: string; label: string; count: number; amount: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.amount));
  if (!rows.length) return <p className="text-sm text-ink/40">No sales</p>;
  return (
    <div className="scrollbar-none overflow-x-auto">
      <div className="flex h-44 min-w-full items-end gap-[2px]" style={{ width: Math.max(rows.length * 22, 0) }} role="img" aria-label="Sales chart">
        {rows.map((r) => (
          <div key={r.key} className="group relative flex h-full min-w-[18px] flex-1 flex-col items-center justify-end" title={`${r.label}: ${inr(r.amount)} · ${r.count} bills`}>
            <div className="w-full max-w-7 rounded-t-[4px] bg-zpurple/80 transition group-hover:bg-zpurple" style={{ height: `${Math.max(r.amount > 0 ? 2 : 0, (r.amount / max) * 100)}%` }} />
            <span className="pointer-events-none absolute -top-1 z-10 hidden -translate-y-full whitespace-nowrap rounded-lg bg-ink px-2 py-1 text-[11px] text-white group-hover:block">{r.label}: {inr(r.amount)} · {r.count}</span>
          </div>
        ))}
      </div>
      <div className="mt-1 flex min-w-full gap-[2px]" style={{ width: Math.max(rows.length * 22, 0) }}>
        {rows.map((r, i) => <span key={r.key} className="min-w-[18px] flex-1 truncate text-center text-[10px] text-ink/45">{rows.length > 16 && i % 2 ? "" : r.label}</span>)}
      </div>
    </div>
  );
}

function SumTable({ rows, cols, qty }: { rows: R.Sum[]; cols: [string, string, string]; qty?: boolean }) {
  const total = rows.reduce((a, r) => a + r.amount, 0) || 1;
  return (
    <table className="w-full text-sm">
      <thead className="text-left text-xs text-ink/50"><tr><th className="py-1">{cols[0]}</th><th className="text-right">{cols[1]}</th><th className="text-right">{cols[2]}</th><th className="w-24" /></tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key} className="border-t border-ink/5">
            <td className="py-1.5">{r.label}</td>
            <td className="text-right tabular-nums">{qty ? r.qty : r.count}</td>
            <td className="text-right font-semibold tabular-nums">{inr(r.amount)}</td>
            <td className="pl-3"><div className="h-1.5 rounded-full bg-zpurple/70" style={{ width: `${(r.amount / total) * 100}%` }} title={`${Math.round((r.amount / total) * 100)}%`} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function List({ rows, empty }: { rows: string[][]; empty: string }) {
  if (!rows.length) return <p className="text-sm text-ink/40">{empty}</p>;
  return (
    <table className="w-full text-sm">
      <tbody>
        {rows.map((r, i) => (
          <tr key={i} className="border-t border-ink/5 first:border-0">
            {r.map((c, j) => <td key={j} className={cn("py-1.5 pr-2", j === r.length - 1 && "text-right font-semibold tabular-nums", j > 0 && j < r.length - 1 && "text-ink/55")}>{c}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
