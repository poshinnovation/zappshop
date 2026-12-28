"use client";

import { MessageCircle, MessageSquareText, Printer } from "lucide-react";
import QRCode from "qrcode";
import { useState } from "react";
import { printBill, useBluetooth } from "@/components/Printer";
import { QrImage } from "@/components/QR";
import { Button, Input } from "@/components/ui";
import { billText, billTitle, footerText, infoLines, lineDetail, loyaltyText, paymentText, qtyPrice, shopLines, showBranding, totalRows } from "@/lib/bill-format";
import { dueOf } from "@/lib/gst";
import type { Invoice, Store } from "@/lib/types";
import { cleanLines, cn, inr, intlPhone, upiLink } from "@/lib/utils";

const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

/**
 * A bill. "draft" = not paid yet (shown before marking paid): it says
 * "Amount due" and offers the UPI QR, instead of "Paid by …".
 */
type Props = { store: Store; invoice: Invoice; draft?: boolean; title?: string };

/** SMS (plain text). */
function smsText(store: Store, inv: Invoice, draft: boolean, title?: string) {
  return billText(store, inv, draft, title, false);
}

/** Printable receipt sized for 58/80 mm receipt printers (also fine on A4). */
export async function systemPrint(store: Store, inv: Invoice, draft: boolean, title?: string) {
  const w = window.open("", "_blank", "width=420,height=700");
  if (!w) return;
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const lines = cleanLines(inv.lines);
  const due = draft ? inv.total : dueOf(inv);
  const qr = due > 0 && store.upi_id ? await QRCode.toDataURL(upiLink(store.upi_id, store.name, due, `${store.name} bill`), { width: 240, margin: 1 }) : "";
  const rows = lines
    .map((l) => {
      const d = lineDetail(store, l);
      return `<tr><td class="n" colspan="2">${esc(l.name)}${d ? `<div class="d">${esc(d)}</div>` : ""}</td></tr><tr><td class="q">${esc(qtyPrice(l))}</td><td class="r">${inr(l.price * l.qty)}</td></tr>`;
    })
    .join("");
  const tot = totalRows(store, inv, draft)
    .map((r) => `<tr class="${r.bold ? "tot" : r.muted ? "m" : ""}"><td>${esc(r.label)}</td><td class="r">${esc(r.value)}</td></tr>`)
    .join("");
  const loyal = loyaltyText(inv);
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(billTitle(store, inv, draft, title))} · ${esc(store.name)}</title><style>
    @page{margin:4mm}
    body{font-family:ui-monospace,"Courier New",Menlo,monospace;max-width:72mm;margin:0 auto;padding:6px;color:#000;font-size:12.5px;line-height:1.35}
    h1{font-size:16px;text-align:center;margin:0 0 2px;font-family:system-ui,sans-serif}
    p{margin:1px 0;text-align:center}
    .muted{color:#444;font-size:11.5px}
    hr{border:0;border-top:1px dashed #000;margin:7px 0}
    table{width:100%;border-collapse:collapse}
    td{padding:1px 0;vertical-align:top}
    td.n{font-weight:600;padding-top:4px}
    .d{font-weight:400;font-size:10.5px;color:#333}
    td.q{color:#333;padding-left:8px}
    td.r{text-align:right;white-space:nowrap}
    tr.m td{color:#555;font-size:11px}
    .tot td{font-size:15px;font-weight:800;padding-top:4px}
    .tag{display:inline-block;border:1.5px solid #000;padding:2px 8px;font-weight:800;margin-top:6px}
    .void{font-size:20px;font-weight:900;border:3px solid #000;padding:4px;margin:6px 0;text-align:center}
    img{display:block;margin:6px auto;width:38mm;height:38mm}
    @media print{.noprint{display:none}}
    .noprint{text-align:center;margin:10px 0} .noprint button{font:600 14px system-ui;padding:8px 18px;border-radius:8px;border:0;background:#7e22ce;color:#fff}
  </style></head><body>
  <div class="noprint"><button onclick="window.print()">Print</button></div>
  <h1>${esc(store.name)}</h1>
  ${shopLines(store).map((l) => `<p class="muted">${esc(l)}</p>`).join("")}
  <hr>
  ${inv.status === "void" ? `<div class="void">VOID</div>` : ""}
  <p><b>${esc(billTitle(store, inv, draft, title))}</b></p>
  <p class="muted">${when(inv.created_at)}</p>
  ${infoLines(inv).map((l) => `<p class="muted">${esc(l)}</p>`).join("")}
  <hr>
  <table>${rows}</table>
  <hr>
  <table>${tot}</table>
  <p>${draft ? `<span class="tag">NOT PAID YET</span>` : `<span class="tag">${esc(paymentText(inv).toUpperCase())}</span>`}</p>
  ${loyal ? `<p class="muted">${esc(loyal)}</p>` : ""}
  ${qr ? `<img src="${qr}" alt=""><p class="muted">Scan to pay ${inr(due)} by UPI · ${esc(store.upi_id)}</p>` : ""}
  <hr>
  <p>${esc(footerText(store))}</p>
  ${showBranding(store) ? `<p class="muted" style="font-size:10px">Powered by ZappShop</p>` : ""}
  <script>window.onload=()=>setTimeout(()=>window.print(),250)</script></body></html>`);
  w.document.close();
}

export function Receipt({ store, invoice, draft = false, title }: Props) {
  const lines = cleanLines(invoice.lines);
  const due = draft ? invoice.total : dueOf(invoice);
  const upi = due > 0 && store.upi_id && invoice.status !== "void" ? upiLink(store.upi_id, store.name, due, `${store.name} bill`) : "";
  const [phone, setPhone] = useState(invoice.customer_phone ?? "");
  const bt = useBluetooth();
  const [printing, setPrinting] = useState(false);
  const fallback = () => systemPrint(store, invoice, draft, title);
  async function print() {
    setPrinting(true);
    try {
      await printBill(store, invoice, { draft, title, fallback });
    } finally {
      setPrinting(false);
    }
  }
  const num = intlPhone(phone);
  // No number: WhatsApp opens its contact picker; SMS opens a new message.
  const wa = `https://wa.me/${num}?text=${encodeURIComponent(billText(store, invoice, draft, title))}`;
  const sms = `sms:${num ? "+" + num : ""}?&body=${encodeURIComponent(smsText(store, invoice, draft, title))}`;
  const loyal = loyaltyText(invoice);
  return (
    <div data-testid="receipt">
      <div className={cn("relative rounded-2xl bg-zpink-50/60 p-4 text-sm ring-1 ring-zpink-soft/50 sm:p-5", invoice.status === "void" && "opacity-70")}>
        {invoice.status === "void" && <span className="absolute right-3 top-3 rotate-6 rounded-lg border-2 border-red-500 px-2 py-0.5 text-sm font-black text-red-500">VOID</span>}
        <p className="text-center font-display text-lg font-bold">{store.name}</p>
        {shopLines(store).map((l) => <p key={l} className="text-center text-[11px] text-ink/50">{l}</p>)}
        <p className="mt-1 text-center text-xs font-semibold text-ink/60">{billTitle(store, invoice, draft, title)} · {when(invoice.created_at)}</p>
        {infoLines(invoice).map((l) => <p key={l} className="text-center text-xs text-ink/50">{l}</p>)}
        <div className="my-3 border-t border-dashed border-ink/20" />
        <div className="space-y-1.5">
          {lines.map((l, i) => {
            const d = lineDetail(store, l);
            return (
              <div key={i} className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold leading-snug">{l.name}</p>
                  {d && <p className="text-[11px] text-ink/45">{d}</p>}
                  <p className="text-xs text-ink/50">{qtyPrice(l)}</p>
                </div>
                <span className="shrink-0 font-semibold tabular-nums">{inr(l.price * l.qty)}</span>
              </div>
            );
          })}
        </div>
        <div className="my-3 border-t border-dashed border-ink/20" />
        <div className="space-y-0.5 tabular-nums" data-testid="receipt-totals">
          {totalRows(store, invoice, draft).map((r) =>
            r.bold ? (
              <div key={r.label} className="mt-2 flex justify-between text-lg font-bold"><span>{draft ? "Amount due" : "Total"}</span><span className="text-zpurple">{r.value}</span></div>
            ) : (
              <div key={r.label} className={cn("flex justify-between", r.muted ? "text-[11px] text-ink/40" : "text-ink/60")}><span>{r.label}</span><span>{r.value}</span></div>
            ),
          )}
        </div>
        <p className="mt-2 text-center">
          {draft ? (
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800">Not paid yet</span>
          ) : (
            <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-bold", invoice.status === "void" ? "bg-red-100 text-red-700" : due > 0 ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800")}>{paymentText(invoice)}</span>
          )}
        </p>
        {loyal && <p className="mt-1 text-center text-xs font-semibold text-zpurple">⭐ {loyal}</p>}
        {invoice.pending && <p className="mt-2 rounded-lg bg-amber-50 p-2 text-center text-xs text-amber-800">Saved on this device. It uploads and gets its number when the internet is back.</p>}
      </div>
      {upi && (
        <div className="mt-3 flex items-center gap-4 rounded-2xl bg-white p-3 ring-1 ring-ink/5">
          <QrImage text={upi} className="size-24 shrink-0" />
          <div className="min-w-0 text-sm">
            <p className="font-bold">Scan to pay by UPI</p>
            <p className="break-all text-ink/50">{store.upi_id}</p>
            <p className="font-bold text-zpurple">{inr(due)}</p>
          </div>
        </div>
      )}
      <div className="mt-4">
        <label className="text-xs font-bold uppercase tracking-wide text-ink/50" htmlFor={`rcpt-${invoice.id}`}>Send to customer</label>
        <Input id={`rcpt-${invoice.id}`} className="mt-1.5" type="tel" inputMode="tel" placeholder="Customer mobile, e.g. 98765 43210" value={phone} onChange={(e) => setPhone(e.target.value)} data-testid="receipt-phone" />
        {phone && !num && <p className="mt-1 text-xs text-amber-600">Check the number: 10 digits for India.</p>}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <a href={wa} target="_blank" rel="noreferrer" data-testid="send-whatsapp">
          <Button variant="secondary" className="w-full bg-emerald-50 px-2 text-emerald-700 hover:bg-emerald-100">
            <MessageCircle className="size-4" /> WhatsApp
          </Button>
        </a>
        <a href={sms} data-testid="send-sms">
          <Button variant="secondary" className="w-full bg-sky-50 px-2 text-sky-700 hover:bg-sky-100">
            <MessageSquareText className="size-4" /> SMS
          </Button>
        </a>
        <Button variant="dark" className="px-2" onClick={print} loading={printing} data-testid="print-bill">
          <Printer className="size-4" /> Print
        </Button>
      </div>
      <p className="mt-2 text-center text-[11px] text-ink/45">
        {bt ? "Print goes straight to your Bluetooth printer. " : ""}WhatsApp / SMS open with the bill filled in. Just tap Send.
      </p>
      <button onClick={fallback} className="mx-auto mt-1 block text-[11px] font-semibold text-zpurple hover:underline" data-testid="print-other">
        {bt ? "Other ways to print (Wi-Fi / USB / PDF / A4)" : "Print on A4 / save as PDF"}
      </button>
    </div>
  );
}
