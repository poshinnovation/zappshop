"use client";

import { Ban, CloudUpload, Download, Eye, EyeOff, HandCoins, Printer, Receipt as ReceiptIcon, Search, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { DateRange, downloadCsv, fileDate, todayRange, type Range } from "@/components/portal/DateRange";
import { useCan, useStore } from "@/components/portal/StoreContext";
import { printBill } from "@/components/Printer";
import { Receipt, systemPrint } from "@/components/Receipt";
import { Badge, Button, Card, EmptyState, errMsg, Input, Modal, PageHeader, Spinner, StatCard, toast } from "@/components/ui";
import { listInvoices } from "@/lib/api";
import { MODE_LABEL, TYPE_LABEL } from "@/lib/bill-format";
import { canRemoveBill, dueOf, gstRegistered } from "@/lib/gst";
import { useAsync, useLive } from "@/lib/hooks";
import { pendingBills, syncPending, useOfflineSync } from "@/lib/offline";
import { collectDue, deleteInvoice, hideInvoice, listDueBills, sendWhatsappBill, unhideInvoice, voidInvoice } from "@/lib/pos";
import type { Invoice, PayMethod } from "@/lib/types";
import { cn, inr } from "@/lib/utils";

type Tab = "all" | "due" | "void" | "hidden" | "offline";

const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export default function BillsPage() {
  const { store } = useStore();
  const can = useCan();
  const gst = gstRegistered(store);
  const [range, setRange] = useState<Range>(todayRange);
  const [tab, setTab] = useState<Tab>("all");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<Invoice | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [bulk, setBulk] = useState(false);
  const bills = useAsync(() => listInvoices(store.id, { from: range.from, to: range.to, includeHidden: true }), [store.id, range.from.getTime(), range.to.getTime()]);
  const dues = useAsync(() => listDueBills(store.id).catch(() => [] as Invoice[]), [store.id]);
  const sync = useOfflineSync(store.id, () => { bills.reload(); });
  useLive(store.id, () => { bills.reload(); dues.reload(); });

  const all = useMemo(() => bills.data ?? [], [bills.data]);
  const list = useMemo(() => {
    const src = tab === "due" ? dues.data ?? [] : tab === "offline" ? pendingBills(store.id) : all;
    const f = src.filter((i) => (tab === "void" ? i.status === "void" : tab === "hidden" ? i.hidden : tab === "all" ? !i.hidden : true));
    const s = q.trim().toLowerCase();
    return s ? f.filter((i) => String(i.number) === s.replace("#", "") || i.customer_name.toLowerCase().includes(s) || i.customer_phone.includes(s)) : f;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- pending count changes the offline list
  }, [tab, all, dues.data, q, store.id, sync.pending]);

  const live = all.filter((i) => i.status !== "void" && !i.hidden);
  const sales = live.reduce((a, i) => a + Number(i.total), 0);
  const owed = (dues.data ?? []).reduce((a, i) => a + dueOf(i), 0);
  const voids = all.filter((i) => i.status === "void");
  const hiddenCount = all.filter((i) => i.hidden).length;
  const removable = (i: Invoice) => !i.pending && canRemoveBill(store, i) && can("delete");

  function changed(inv?: Invoice) {
    bills.reload();
    dues.reload();
    if (inv) setOpen(inv);
  }

  async function bulkDo(kind: "hide" | "delete") {
    const rows = list.filter((i) => picked.includes(i.id) && removable(i));
    if (!rows.length) return;
    if (!confirm(kind === "delete" ? `Delete ${rows.length} bills for ever? This cannot be undone.` : `Hide ${rows.length} bills from lists and reports?`)) return;
    setBulk(true);
    let done = 0;
    try {
      for (const r of rows) {
        await (kind === "delete" ? deleteInvoice(r) : hideInvoice(r));
        done++;
      }
      toast.success(`${done} bills ${kind === "delete" ? "deleted" : "hidden"}`);
    } catch (e) {
      toast.error(`${done} done, then: ${errMsg(e)}`);
    } finally {
      setPicked([]);
      setBulk(false);
      changed();
    }
  }

  function exportCsv() {
    downloadCsv(`bills_${fileDate(range)}`, [
      ["Bill", "Date", "Customer", "Phone", "GSTIN", "Type", "Table", "Channel", "Subtotal", "Discount", "Service", "Packaging", "Delivery", "CGST", "SGST", "IGST", "Round off", "Total", "Payment", "Due", "Status", "Void reason", "Staff"],
      ...all.filter((i) => !i.hidden).map((i) => [
        i.number, new Date(i.created_at).toLocaleString("en-IN"), i.customer_name, i.customer_phone, i.customer_gstin ?? "", TYPE_LABEL[i.order_type ?? "dine_in"], i.table_label ?? "", i.source ?? "",
        i.subtotal, i.discount, i.service_charge ?? 0, i.packaging ?? 0, i.delivery_charge ?? 0, i.cgst ?? 0, i.sgst ?? 0, i.igst ?? 0, i.round_off ?? 0, i.total,
        (i.payments ?? []).map((p) => `${MODE_LABEL[p.mode] ?? p.mode} ${p.amount}`).join(" + ") || i.payment_mode, dueOf(i), i.status ?? "paid", i.void_reason ?? "", i.staff_name ?? "",
      ]),
    ]);
  }

  const tabs: { id: Tab; label: string; n?: number; show: boolean }[] = [
    { id: "all", label: "Bills", n: all.filter((i) => !i.hidden).length, show: true },
    { id: "due", label: "Money owed", n: dues.data?.length, show: true },
    { id: "void", label: "Voided", n: voids.length, show: true },
    { id: "hidden", label: "Hidden", n: hiddenCount, show: !gst || hiddenCount > 0 },
    { id: "offline", label: "Not uploaded", n: sync.pending, show: sync.pending > 0 },
  ];

  return (
    <div>
      <PageHeader
        title="Bills & dues"
        subtitle={gst ? "Every bill is kept for GST. A wrong bill can be voided with a reason; it stays in the records." : "Find, reprint or void bills and collect money owed. Your shop charges 0% GST, so you can also hide or delete bills."}
        actions={<Button variant="secondary" onClick={exportCsv} disabled={!all.length}><Download className="size-4" /> Excel / CSV</Button>}
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <StatCard label={`Sales · ${range.label}`} value={inr(sales)} icon={<ReceiptIcon className="size-5" />} trend={`${live.length} bills`} />
        <StatCard label="Money owed (all time)" value={inr(owed)} icon={<HandCoins className="size-5" />} tone="purple" trend={`${dues.data?.length ?? 0} bills on credit`} />
        <StatCard label={`Voided · ${range.label}`} value={inr(voids.reduce((a, i) => a + Number(i.total), 0))} icon={<Ban className="size-5" />} tone="ink" trend={`${voids.length} bills`} />
      </div>

      {sync.pending > 0 && (
        <Card className="mb-4 flex flex-wrap items-center justify-between gap-2 bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-300">
          <span><CloudUpload className="mr-1 inline size-4" /> {sync.pending} bill{sync.pending > 1 ? "s" : ""} made without internet are waiting on this device.</span>
          <Button size="sm" onClick={async () => { const r = await syncPending(store.id); if (r.failed) toast.error(r.failed); else toast.success(`${r.done} uploaded`); bills.reload(); }} disabled={!sync.online}>
            Upload now
          </Button>
        </Card>
      )}

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <DateRange value={range} onChange={(r) => { setRange(r); setPicked([]); }} />
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink/35" />
          <Input className="h-9 w-56 pl-9" placeholder="Bill no., name or phone" value={q} onChange={(e) => setQ(e.target.value)} data-testid="bill-search" />
        </div>
      </div>

      <div className="mb-3 flex flex-wrap gap-1.5">
        {tabs.filter((t) => t.show).map((t) => (
          <button key={t.id} onClick={() => { setTab(t.id); setPicked([]); }} className={cn("rounded-xl px-3 py-1.5 text-sm font-semibold", tab === t.id ? "bg-white text-zpurple shadow-sm ring-1 ring-zpurple/20" : "text-ink/55")} data-testid={`tab-${t.id}`}>
            {t.label}{t.n ? <span className="ml-1 rounded-full bg-ink/10 px-1.5 text-[11px]">{t.n}</span> : null}
          </button>
        ))}
      </div>

      {picked.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-2xl bg-ink p-2 pl-4 text-sm text-white" data-testid="bulk-bar">
          <span className="font-semibold">{picked.length} selected</span>
          <span className="flex-1" />
          <Button size="sm" variant="secondary" onClick={() => bulkDo("hide")} loading={bulk}><EyeOff className="size-4" /> Hide</Button>
          <Button size="sm" variant="danger" onClick={() => bulkDo("delete")} loading={bulk} data-testid="bulk-delete"><Trash2 className="size-4" /> Delete</Button>
          <button className="px-2 text-xs text-white/60" onClick={() => setPicked([])}>Clear</button>
        </div>
      )}

      {bills.loading && !bills.data ? (
        <div className="grid place-items-center py-16"><Spinner /></div>
      ) : list.length === 0 ? (
        <EmptyState icon={<ReceiptIcon className="size-6" />} title="No bills here" text={tab === "due" ? "Nobody owes you money." : "Try another date range."} />
      ) : (
        <Card className="overflow-hidden p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm" data-testid="bills-table">
              <thead className="bg-mist/60 text-left text-xs text-ink/50">
                <tr>
                  {!gst && can("delete") && tab !== "offline" && (
                    <th className="w-8 px-3 py-2">
                      <input type="checkbox" aria-label="Select all" checked={picked.length > 0 && list.filter(removable).every((i) => picked.includes(i.id))} onChange={(e) => setPicked(e.target.checked ? list.filter(removable).map((i) => i.id) : [])} />
                    </th>
                  )}
                  <th className="px-3 py-2">Bill</th>
                  <th className="px-3 py-2">Time</th>
                  <th className="px-3 py-2">Customer</th>
                  <th className="px-3 py-2">Paid by</th>
                  <th className="px-3 py-2 text-right">Total</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {list.map((i) => (
                  <tr key={i.id} className={cn("cursor-pointer border-t border-ink/5 hover:bg-mist/40", i.status === "void" && "text-ink/40 line-through decoration-ink/30")} onClick={() => setOpen(i)}>
                    {!gst && can("delete") && tab !== "offline" && (
                      <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                        {removable(i) && <input type="checkbox" aria-label={`Select bill ${i.number}`} checked={picked.includes(i.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, i.id] : picked.filter((x) => x !== i.id))} />}
                      </td>
                    )}
                    <td className="px-3 py-2 font-bold">#{i.number || "—"}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-ink/60">{when(i.created_at)}</td>
                    <td className="px-3 py-2">{i.customer_name || i.customer_phone || <span className="text-ink/35">Walk-in</span>}{i.table_label && <span className="text-ink/40"> · {i.table_label}</span>}</td>
                    <td className="px-3 py-2 text-ink/60">{(i.payments ?? []).map((p) => MODE_LABEL[p.mode] ?? p.mode).join(" + ") || MODE_LABEL[i.payment_mode] || i.payment_mode}</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">{inr(i.total)}</td>
                    <td className="px-3 py-2">
                      {i.status === "void" && <Badge tone="red">Void</Badge>}
                      {i.status === "due" && <Badge tone="amber">Owes {inr(dueOf(i))}</Badge>}
                      {i.hidden && <Badge tone="gray">Hidden</Badge>}
                      {i.pending && <Badge tone="amber">Not uploaded</Badge>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal open={!!open} onClose={() => setOpen(null)} title={open ? `Bill #${open.number || "(offline)"}` : ""}>
        {open && <BillActions inv={open} removable={removable(open)} onChanged={(inv) => changed(inv)} onGone={() => { setOpen(null); changed(); }} />}
      </Modal>
    </div>
  );
}

function BillActions({ inv, removable, onChanged, onGone }: { inv: Invoice; removable: boolean; onChanged: (inv: Invoice) => void; onGone: () => void }) {
  const { store } = useStore();
  const can = useCan();
  const due = dueOf(inv);
  const [reason, setReason] = useState("");
  const [voiding, setVoiding] = useState(false);
  const [amount, setAmount] = useState(String(due || ""));
  const [mode, setMode] = useState<PayMethod>("cash");
  const [busy, setBusy] = useState("");

  async function run(key: string, fn: () => Promise<unknown>) {
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="space-y-4" data-testid="bill-actions">
      <Receipt store={store} invoice={inv} />
      {inv.status === "void" && inv.void_reason && <p className="rounded-xl bg-red-50 p-2 text-sm text-red-700">Voided: {inv.void_reason}</p>}
      {inv.discount_reason && <p className="text-xs text-ink/50">Discount reason: {inv.discount_reason}</p>}
      {inv.staff_name && <p className="text-xs text-ink/50">Billed by {inv.staff_name}</p>}

      {!inv.pending && (
        <div className="space-y-3 border-t border-ink/5 pt-4">
          <Button variant="secondary" className="w-full" onClick={() => run("print", () => printBill(store, inv, { fallback: () => systemPrint(store, inv, false) }))} loading={busy === "print"}>
            <Printer className="size-4" /> Reprint
          </Button>
          {store.settings?.waAuto !== undefined && inv.customer_phone && (
            <Button variant="secondary" className="w-full" onClick={() => run("wa", async () => { await sendWhatsappBill(inv.id); toast.success("Sent on WhatsApp"); })} loading={busy === "wa"} data-testid="wa-send">
              Send on WhatsApp Business
            </Button>
          )}

          {inv.status === "due" && can("bill") && (
            <div className="rounded-2xl bg-amber-50 p-3" data-testid="collect-due">
              <p className="mb-2 text-sm font-semibold text-amber-900">Owes {inr(due)}</p>
              <div className="flex gap-2">
                <Input type="number" inputMode="decimal" className="w-28" value={amount} onChange={(e) => setAmount(e.target.value)} />
                <select className="rounded-xl border border-ink/10 bg-white px-2 text-sm" value={mode} onChange={(e) => setMode(e.target.value as PayMethod)}>
                  <option value="cash">Cash</option><option value="upi">UPI</option><option value="card">Card</option>
                </select>
                <Button onClick={() => run("due", async () => { const r = await collectDue(inv, Number(amount), mode); toast.success("Payment recorded"); onChanged(r); })} loading={busy === "due"}>Collect</Button>
              </div>
            </div>
          )}

          {inv.status !== "void" && can("void") && (
            voiding ? (
              <div className="space-y-2 rounded-2xl bg-red-50 p-3">
                <Input placeholder="Why is this bill wrong? (required)" value={reason} onChange={(e) => setReason(e.target.value)} data-testid="void-reason" />
                <div className="flex gap-2">
                  <Button variant="danger" onClick={() => run("void", async () => { const r = await voidInvoice(inv, reason); toast.success("Bill voided"); setVoiding(false); onChanged(r); })} loading={busy === "void"} data-testid="void-confirm">Void bill</Button>
                  <Button variant="ghost" onClick={() => setVoiding(false)}>Back</Button>
                </div>
                <p className="text-[11px] text-red-700/70">The bill stays in your records marked VOID and stock / points are put back.</p>
              </div>
            ) : (
              <Button variant="ghost" className="w-full text-red-600" onClick={() => setVoiding(true)} data-testid="void-bill"><Ban className="size-4" /> Void this bill</Button>
            )
          )}

          {removable && (
            <div className="grid grid-cols-2 gap-2" data-testid="remove-actions">
              {inv.hidden ? (
                <Button variant="secondary" onClick={() => run("hide", async () => { await unhideInvoice(inv); toast.success("Bill shown again"); onChanged({ ...inv, hidden: false }); })} loading={busy === "hide"}><Eye className="size-4" /> Show again</Button>
              ) : (
                <Button variant="secondary" onClick={() => run("hide", async () => { await hideInvoice(inv); toast.success("Bill hidden"); onChanged({ ...inv, hidden: true }); })} loading={busy === "hide"} data-testid="hide-bill"><EyeOff className="size-4" /> Hide</Button>
              )}
              <Button variant="danger" onClick={() => { if (confirm(`Delete bill #${inv.number} for ever?`)) run("del", async () => { await deleteInvoice(inv); toast.success("Bill deleted"); onGone(); }); }} loading={busy === "del"} data-testid="delete-bill"><Trash2 className="size-4" /> Delete</Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
