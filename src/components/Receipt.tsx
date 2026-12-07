"use client";

import { MessageCircle, MessageSquareText, Printer } from "lucide-react";
import QRCode from "qrcode";
import { useState } from "react";
import { printBill, useBluetooth } from "@/components/Printer";
import { QrImage } from "@/components/QR";
import { Button, Input } from "@/components/ui";
import type { Invoice, Store } from "@/lib/types";
import { cleanLines, inr, intlPhone, upiLink } from "@/lib/utils";

const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
const MODE: Record<string, string> = { cash: "Cash", upi: "UPI", card: "Card" };

/**
 * A bill. "draft" = not paid yet (shown before marking paid): it says
 * "Amount due" and offers the UPI QR, instead of "Paid by …".
 */
type Props = { store: Store; invoice: Invoice; draft?: boolean; title?: string };

function header(inv: Invoice, draft: boolean, title?: string) {
  return draft ? title ?? "Bill" : `Bill #${inv.number}`;
}

/** WhatsApp message (uses *bold*). */
function whatsappText(store: Store, inv: Invoice, draft: boolean, title?: string) {
  const lines = cleanLines(inv.lines);
  const rows = lines.map((l) => `${l.qty} × ${l.name} — ${inr(l.price * l.qty)}`).join("\n");
  const pay = draft
    ? store.upi_id
      ? `*Amount due: ${inr(inv.total)}*\nPay by UPI: ${store.upi_id}`
      : `*Amount due: ${inr(inv.total)}*`
    : `*Total: ${inr(inv.total)}*\nPaid by ${MODE[inv.payment_mode] ?? inv.payment_mode} ✅`;
  return [
    `*${store.name}*`,
    `${header(inv, draft, title)} · ${when(inv.created_at)}`,
    inv.customer_name || null,
    "",
    rows,
    "────────────",
    `Subtotal: ${inr(inv.subtotal)}`,
    inv.discount ? `Discount: -${inr(inv.discount)}` : null,
    inv.tax ? `Tax (${store.tax_rate}%): ${inr(inv.tax)}` : null,
    pay,
    "",
    "Thank you! Visit again 🙏",
  ]
    .filter((x) => x !== null)
    .join("\n");
}

/** SMS (plain text, short). */
function smsText(store: Store, inv: Invoice, draft: boolean, title?: string) {
  const items = cleanLines(inv.lines).map((l) => `${l.qty}x ${l.name} ${inr(l.price * l.qty)}`).join(", ");
  const end = draft ? `Amount due: ${inr(inv.total)}${store.upi_id ? `. UPI: ${store.upi_id}` : ""}` : `Total: ${inr(inv.total)} (paid by ${MODE[inv.payment_mode] ?? inv.payment_mode})`;
  return `${store.name} - ${header(inv, draft, title)}\n${items}\n${end}\nThank you!`;
}

/** Printable receipt sized for 58/80 mm receipt printers (also fine on A4). */
export async function systemPrint(store: Store, inv: Invoice, draft: boolean, title?: string) {
  const w = window.open("", "_blank", "width=420,height=700");
  if (!w) return;
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const lines = cleanLines(inv.lines);
  const qr = draft && store.upi_id ? await QRCode.toDataURL(upiLink(store.upi_id, store.name, inv.total, `${store.name} bill`), { width: 240, margin: 1 }) : "";
  const rows = lines
    .map((l) => `<tr><td class="n" colspan="2">${esc(l.name)}</td></tr><tr><td class="q">${l.qty} × ${inr(l.price)}</td><td class="r">${inr(l.price * l.qty)}</td></tr>`)
    .join("");
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(header(inv, draft, title))} · ${esc(store.name)}</title><style>
    @page{margin:4mm}
    body{font-family:ui-monospace,"Courier New",Menlo,monospace;max-width:72mm;margin:0 auto;padding:6px;color:#000;font-size:12.5px;line-height:1.35}
    h1{font-size:16px;text-align:center;margin:0 0 2px;font-family:system-ui,sans-serif}
    p{margin:1px 0;text-align:center}
    .muted{color:#444;font-size:11.5px}
    hr{border:0;border-top:1px dashed #000;margin:7px 0}
    table{width:100%;border-collapse:collapse}
    td{padding:1px 0;vertical-align:top}
    td.n{font-weight:600;padding-top:4px}
    td.q{color:#333;padding-left:8px}
    td.r{text-align:right;white-space:nowrap}
    .tot td{font-size:15px;font-weight:800;padding-top:4px}
    .tag{display:inline-block;border:1.5px solid #000;padding:2px 8px;font-weight:800;margin-top:6px}
    img{display:block;margin:6px auto;width:38mm;height:38mm}
    @media print{.noprint{display:none}}
    .noprint{text-align:center;margin:10px 0} .noprint button{font:600 14px system-ui;padding:8px 18px;border-radius:8px;border:0;background:#7e22ce;color:#fff}
  </style></head><body>
  <div class="noprint"><button onclick="window.print()">Print</button></div>
  <h1>${esc(store.name)}</h1>
  ${store.address ? `<p class="muted">${esc(store.address)}</p>` : ""}
  ${store.phone ? `<p class="muted">Ph: ${esc(store.phone)}</p>` : ""}
  <hr>
  <p><b>${esc(header(inv, draft, title))}</b></p>
  <p class="muted">${when(inv.created_at)}</p>
  ${inv.customer_name ? `<p class="muted">${esc(inv.customer_name)}</p>` : ""}
  <hr>
  <table>${rows}</table>
  <hr>
  <table>
    <tr><td>Subtotal</td><td class="r">${inr(inv.subtotal)}</td></tr>
    ${inv.discount ? `<tr><td>Discount</td><td class="r">-${inr(inv.discount)}</td></tr>` : ""}
    ${inv.tax ? `<tr><td>Tax (${store.tax_rate}%)</td><td class="r">${inr(inv.tax)}</td></tr>` : ""}
    <tr class="tot"><td>${draft ? "AMOUNT DUE" : "TOTAL"}</td><td class="r">${inr(inv.total)}</td></tr>
  </table>
  <p>${draft ? `<span class="tag">NOT PAID YET</span>` : `<span class="tag">PAID · ${esc(MODE[inv.payment_mode] ?? inv.payment_mode)}</span>`}</p>
  ${qr ? `<img src="${qr}" alt=""><p class="muted">Scan to pay by UPI · ${esc(store.upi_id)}</p>` : ""}
  <hr>
  <p>Thank you! Visit again</p>
  <p class="muted" style="font-size:10px">Powered by ZappShop</p>
  <script>window.onload=()=>setTimeout(()=>window.print(),250)</script></body></html>`);
  w.document.close();
}

export function Receipt({ store, invoice, draft = false, title }: Props) {
  const lines = cleanLines(invoice.lines);
  const upi = draft && store.upi_id ? upiLink(store.upi_id, store.name, invoice.total, `${store.name} bill`) : "";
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
  const wa = `https://wa.me/${num}?text=${encodeURIComponent(whatsappText(store, invoice, draft, title))}`;
  const sms = `sms:${num ? "+" + num : ""}?&body=${encodeURIComponent(smsText(store, invoice, draft, title))}`;
  return (
    <div data-testid="receipt">
      <div className="rounded-2xl bg-zpink-50/60 p-4 text-sm ring-1 ring-zpink-soft/50 sm:p-5">
        <p className="text-center font-display text-lg font-bold">{store.name}</p>
        <p className="text-center text-xs text-ink/50">{header(invoice, draft, title)} · {when(invoice.created_at)}</p>
        {invoice.customer_name && <p className="text-center text-xs text-ink/50">{invoice.customer_name}</p>}
        <div className="my-3 border-t border-dashed border-ink/20" />
        <div className="space-y-1.5">
          {lines.map((l, i) => (
            <div key={i} className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-semibold leading-snug">{l.name}</p>
                <p className="text-xs text-ink/50">{l.qty} × {inr(l.price)}</p>
              </div>
              <span className="shrink-0 font-semibold tabular-nums">{inr(l.price * l.qty)}</span>
            </div>
          ))}
        </div>
        <div className="my-3 border-t border-dashed border-ink/20" />
        <div className="space-y-0.5 tabular-nums">
          <div className="flex justify-between text-ink/60"><span>Subtotal</span><span>{inr(invoice.subtotal)}</span></div>
          {invoice.discount > 0 && <div className="flex justify-between text-ink/60"><span>Discount</span><span>-{inr(invoice.discount)}</span></div>}
          {invoice.tax > 0 && <div className="flex justify-between text-ink/60"><span>Tax ({store.tax_rate}%)</span><span>{inr(invoice.tax)}</span></div>}
          <div className="mt-2 flex justify-between text-lg font-bold"><span>{draft ? "Amount due" : "Total"}</span><span className="text-zpurple">{inr(invoice.total)}</span></div>
        </div>
        <p className="mt-2 text-center">
          {draft ? (
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800">Not paid yet</span>
          ) : (
            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">Paid · {MODE[invoice.payment_mode] ?? invoice.payment_mode}</span>
          )}
        </p>
      </div>
      {upi && (
        <div className="mt-3 flex items-center gap-4 rounded-2xl bg-white p-3 ring-1 ring-ink/5">
          <QrImage text={upi} className="size-24 shrink-0" />
          <div className="min-w-0 text-sm">
            <p className="font-bold">Scan to pay by UPI</p>
            <p className="break-all text-ink/50">{store.upi_id}</p>
            <p className="font-bold text-zpurple">{inr(invoice.total)}</p>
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
      {bt && (
        <button onClick={fallback} className="mx-auto mt-1 block text-[11px] font-semibold text-zpurple hover:underline" data-testid="print-other">
          Other ways to print (Wi-Fi / USB / PDF)
        </button>
      )}
    </div>
  );
}
