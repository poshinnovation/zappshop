"use client";

import { MessageCircle, Printer } from "lucide-react";
import { QrImage } from "@/components/QR";
import { Button } from "@/components/ui";
import type { Invoice, Store } from "@/lib/types";
import { inr } from "@/lib/utils";

function receiptText(store: Store, inv: Invoice) {
  const lines = inv.lines.map((l) => `${l.qty} x ${l.name} — ${inr(l.price * l.qty)}`).join("\n");
  return `*${store.name}*\nBill #${inv.number} · ${new Date(inv.created_at).toLocaleString("en-IN")}\n\n${lines}\n\nSubtotal: ${inr(inv.subtotal)}${inv.discount ? `\nDiscount: -${inr(inv.discount)}` : ""}\nTax (${store.tax_rate}%): ${inr(inv.tax)}\n*Total: ${inr(inv.total)}*\nPaid by ${inv.payment_mode.toUpperCase()}\n\nThank you! 💖`;
}

function printReceipt(store: Store, inv: Invoice) {
  const w = window.open("", "_blank", "width=380,height=640");
  if (!w) return;
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const rows = inv.lines.map((l) => `<tr><td>${l.qty} × ${esc(l.name)}</td><td style="text-align:right">${inr(l.price * l.qty)}</td></tr>`).join("");
  w.document.write(`<!doctype html><html><head><title>Bill #${inv.number}</title><style>
    body{font-family:ui-monospace,Menlo,monospace;width:280px;margin:16px auto;color:#111;font-size:13px}
    h1{font-size:16px;text-align:center;margin:0 0 2px} p{margin:2px 0;text-align:center}
    table{width:100%;border-collapse:collapse;margin:10px 0} td{padding:3px 0}
    .t td{border-top:1px dashed #999;padding-top:6px} .big{font-size:16px;font-weight:700}
  </style></head><body>
  <h1>${esc(store.name)}</h1><p>${esc(store.address || "")}</p><p>${esc(store.phone || "")}</p>
  <p>Bill #${inv.number} · ${new Date(inv.created_at).toLocaleString("en-IN")}</p>
  ${inv.customer_name ? `<p>Customer: ${esc(inv.customer_name)}</p>` : ""}
  <table>${rows}
  <tr class="t"><td>Subtotal</td><td style="text-align:right">${inr(inv.subtotal)}</td></tr>
  ${inv.discount ? `<tr><td>Discount</td><td style="text-align:right">-${inr(inv.discount)}</td></tr>` : ""}
  <tr><td>Tax (${store.tax_rate}%)</td><td style="text-align:right">${inr(inv.tax)}</td></tr>
  <tr class="t big"><td>TOTAL</td><td style="text-align:right">${inr(inv.total)}</td></tr></table>
  <p>Paid by ${inv.payment_mode.toUpperCase()}</p><p style="margin-top:10px">Thank you! Visit again ♥</p><p style="font-size:10px;color:#888">Powered by ZappShop</p>
  <script>window.onload=()=>{window.print();}</script></body></html>`);
  w.document.close();
}

export function Receipt({ store, invoice }: { store: Store; invoice: Invoice }) {
  const upi = store.upi_id ? `upi://pay?pa=${encodeURIComponent(store.upi_id)}&pn=${encodeURIComponent(store.name)}&am=${invoice.total}&cu=INR&tn=${encodeURIComponent(`Bill ${invoice.number}`)}` : "";
  const wa = `https://wa.me/${invoice.customer_phone.replace(/\D/g, "")}?text=${encodeURIComponent(receiptText(store, invoice))}`;
  return (
    <div>
      <div className="rounded-2xl bg-zpink-50/60 p-5 font-mono text-sm ring-1 ring-zpink-soft/50">
        <p className="text-center font-sans text-lg font-bold">{store.name}</p>
        <p className="text-center text-xs text-ink/50">Bill #{invoice.number} · {new Date(invoice.created_at).toLocaleString("en-IN")}</p>
        <div className="my-3 border-t border-dashed border-ink/20" />
        {invoice.lines.map((l, i) => (
          <div key={i} className="flex justify-between py-0.5">
            <span>{l.qty} × {l.name}</span>
            <span>{inr(l.price * l.qty)}</span>
          </div>
        ))}
        <div className="my-3 border-t border-dashed border-ink/20" />
        <div className="flex justify-between text-ink/60"><span>Subtotal</span><span>{inr(invoice.subtotal)}</span></div>
        {invoice.discount > 0 && <div className="flex justify-between text-ink/60"><span>Discount</span><span>-{inr(invoice.discount)}</span></div>}
        <div className="flex justify-between text-ink/60"><span>Tax ({store.tax_rate}%)</span><span>{inr(invoice.tax)}</span></div>
        <div className="mt-2 flex justify-between text-lg font-bold"><span>Total</span><span className="text-zpurple">{inr(invoice.total)}</span></div>
      </div>
      {upi && (
        <div className="mt-4 flex items-center gap-4 rounded-2xl bg-white p-3 ring-1 ring-ink/5">
          <QrImage text={upi} className="size-24" />
          <div className="text-sm">
            <p className="font-bold">Scan to pay by UPI</p>
            <p className="text-ink/50">{store.upi_id} · {inr(invoice.total)}</p>
          </div>
        </div>
      )}
      <div className="mt-4 grid grid-cols-2 gap-2">
        <Button variant="dark" onClick={() => printReceipt(store, invoice)}>
          <Printer className="size-4" /> Print
        </Button>
        <a href={wa} target="_blank" rel="noreferrer">
          <Button variant="secondary" className="w-full bg-emerald-50 text-emerald-700 hover:bg-emerald-100">
            <MessageCircle className="size-4" /> WhatsApp
          </Button>
        </a>
      </div>
    </div>
  );
}
