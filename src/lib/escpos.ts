/**
 * Builds a bill in ESC/POS — the command language almost every Bluetooth
 * receipt printer understands (58 mm and 80 mm). Plain English text is sent as
 * printer text (fast). Anything the printer's font can't show (₹ is turned into
 * "Rs.", but Hindi / Punjabi names etc.) is drawn as a small picture instead,
 * and so is the UPI QR code.
 */
import QRCode from "qrcode";
import { billTitle, footerText, infoLines, lineDetail, loyaltyText, paymentText, shopLines, showBranding, totalRows, TYPE_LABEL } from "./bill-format";
import { dueOf, qtyLabel } from "./gst";
import { drawerOn, forStation, getStation } from "./station";
import type { Invoice, Line, Store } from "./types";
import { cleanLines, upiLink } from "./utils";

export type PaperWidth = 58 | 80;

const ESC = 0x1b;
const GS = 0x1d;

/** Characters per line with the normal 12×24 font. */
export const COLS: Record<PaperWidth, number> = { 58: 32, 80: 48 };
/** Printable dots across. */
const DOTS: Record<PaperWidth, number> = { 58: 384, 80: 576 };

const money = (n: number) => {
  const v = Math.round((Number(n) || 0) * 100) / 100;
  return "Rs." + v.toLocaleString("en-IN", { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 });
};
const when = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }).replace(/ /g, " ");

/** Text the printer's own font can show (₹ → Rs., fancy quotes/dashes → plain). */
function plain(s: string) {
  return s
    .replace(/₹\s?/g, "Rs.")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/[  ]/g, " ")
    .replace(/[•·]/g, "-");
}
const isAscii = (s: string) => /^[\x20-\x7e]*$/.test(s);

/** Split text into lines of at most `w` characters, on spaces where possible. */
function wrap(s: string, w: number): string[] {
  const out: string[] = [];
  for (const para of s.split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      let wd = word;
      while (wd.length > w) {
        if (line) { out.push(line); line = ""; }
        out.push(wd.slice(0, w));
        wd = wd.slice(w);
      }
      if (!line) line = wd;
      else if (line.length + 1 + wd.length <= w) line += " " + wd;
      else { out.push(line); line = wd; }
    }
    if (line) out.push(line);
  }
  return out.length ? out : [""];
}

class Builder {
  private parts: number[] = [];
  constructor(public width: PaperWidth) {}
  get cols() { return COLS[this.width]; }
  raw(...b: number[]) { this.parts.push(...b); return this; }
  init() { return this.raw(ESC, 0x40); }
  align(a: "left" | "center" | "right") { return this.raw(ESC, 0x61, a === "left" ? 0 : a === "center" ? 1 : 2); }
  bold(on: boolean) { return this.raw(ESC, 0x45, on ? 1 : 0); }
  /** 0 = normal, 1 = double height, 2 = double width + height. */
  size(n: 0 | 1 | 2) { return this.raw(GS, 0x21, n === 0 ? 0 : n === 1 ? 0x01 : 0x11); }
  feed(n = 1) { return this.raw(ESC, 0x64, n); }
  /** Partial cut (printers without a cutter just ignore it). */
  cut() { return this.raw(GS, 0x56, 0x42, 0x00); }
  text(s: string) {
    for (const ch of s) {
      const c = ch.charCodeAt(0);
      this.parts.push(c >= 0x20 && c <= 0x7e ? c : 0x3f);
    }
    return this;
  }
  line(s = "") { return this.text(s).raw(0x0a); }
  rule(ch = "-") { return this.line(ch.repeat(this.cols)); }
  /** Left text and right text on one line (wraps the left part if needed). */
  row(left: string, right: string, cols = this.cols) {
    const room = cols - right.length - 1;
    const ls = wrap(left, Math.max(8, room));
    ls.slice(0, -1).forEach((l) => this.line(l));
    const last = ls[ls.length - 1];
    if (last.length + 1 + right.length <= cols) this.line(last + " ".repeat(cols - last.length - right.length) + right);
    else { this.line(last); this.line(right.padStart(cols)); }
    return this;
  }
  /** A 1-bit picture (GS v 0). `bits` is row-major, `w` must be a multiple of 8. */
  image(bits: Uint8Array, w: number, h: number) {
    const bw = w / 8;
    // Send in bands of 128 rows so small printer buffers keep up.
    for (let y0 = 0; y0 < h; y0 += 128) {
      const rows = Math.min(128, h - y0);
      this.raw(GS, 0x76, 0x30, 0x00, bw & 0xff, bw >> 8, rows & 0xff, rows >> 8);
      for (let i = y0 * bw; i < (y0 + rows) * bw; i++) this.parts.push(bits[i]);
    }
    return this;
  }
  bytes() { return new Uint8Array(this.parts); }
}

/** Draw text the printer font can't show (e.g. हिन्दी) as a picture line. */
function textPicture(left: string, right: string, width: PaperWidth, opts: { bold?: boolean; center?: boolean; big?: boolean } = {}) {
  if (typeof document === "undefined") return null;
  const w = DOTS[width];
  const px = opts.big ? 34 : 24;
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  const font = `${opts.bold ? "700" : "500"} ${px}px system-ui, "Noto Sans", "Noto Sans Devanagari", "Noto Sans Gurmukhi", sans-serif`;
  ctx.font = font;
  const rightW = right ? ctx.measureText(right).width + 12 : 0;
  // Wrap the left text to fit.
  const lines: string[] = [];
  let cur = "";
  for (const word of left.split(/\s+/).filter(Boolean)) {
    const t = cur ? cur + " " + word : word;
    if (ctx.measureText(t).width <= w - rightW || !cur) cur = t;
    else { lines.push(cur); cur = word; }
  }
  lines.push(cur);
  const lh = Math.round(px * 1.35);
  const h = lh * lines.length + 4;
  c.width = w;
  c.height = h;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#000";
  ctx.font = font;
  ctx.textBaseline = "top";
  lines.forEach((l, i) => {
    const lw = ctx.measureText(l).width;
    ctx.fillText(l, opts.center ? Math.max(0, (w - lw) / 2) : 0, 2 + i * lh);
  });
  if (right) {
    ctx.textAlign = "right";
    ctx.fillText(right, w, 2 + (lines.length - 1) * lh);
  }
  const data = ctx.getImageData(0, 0, w, h).data;
  const bits = new Uint8Array((w / 8) * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (data[i] + data[i + 1] + data[i + 2] < 384) bits[y * (w / 8) + (x >> 3)] |= 0x80 >> (x & 7);
    }
  return { bits, w, h };
}

/** UPI QR as a printer picture (works on printers without built-in QR). */
function qrPicture(text: string, width: PaperWidth) {
  const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
  const n = qr.modules.size;
  const quiet = 2;
  const target = width === 58 ? 240 : 300;
  const scale = Math.max(3, Math.floor(target / (n + quiet * 2)));
  const side = (n + quiet * 2) * scale;
  const w = DOTS[width];
  const off = Math.floor((w - side) / 2);
  const bits = new Uint8Array((w / 8) * side);
  for (let y = 0; y < side; y++) {
    const my = Math.floor(y / scale) - quiet;
    for (let x = 0; x < side; x++) {
      const mx = Math.floor(x / scale) - quiet;
      if (mx >= 0 && my >= 0 && mx < n && my < n && qr.modules.get(mx, my)) {
        const X = x + off;
        bits[y * (w / 8) + (X >> 3)] |= 0x80 >> (X & 7);
      }
    }
  }
  return { bits, w, h: side };
}

/** Print a line as text if the printer can show it, else as a picture. */
function smartRow(b: Builder, left: string, right: string, opts: { bold?: boolean } = {}) {
  const l = plain(left);
  const r = plain(right);
  if (isAscii(l) && isAscii(r)) {
    if (opts.bold) b.bold(true);
    b.row(l, r);
    if (opts.bold) b.bold(false);
    return;
  }
  const pic = textPicture(l, r, b.width, opts);
  if (pic) b.image(pic.bits, pic.w, pic.h);
  else b.row(l.replace(/[^\x20-\x7e]/g, "?"), r);
}

function smartCenter(b: Builder, s: string, opts: { bold?: boolean; big?: boolean } = {}) {
  const t = plain(s);
  if (isAscii(t)) {
    b.align("center");
    if (opts.big) b.size(t.length <= b.cols / 2 ? 2 : 1);
    if (opts.bold) b.bold(true);
    wrap(t, opts.big && t.length <= b.cols / 2 ? b.cols / 2 : b.cols).forEach((l) => b.line(l));
    b.bold(false).size(0).align("left");
    return;
  }
  const pic = textPicture(t, "", b.width, { ...opts, center: true });
  if (pic) b.image(pic.bits, pic.w, pic.h);
}

/** The whole bill, ready to send to the printer. */
export function receiptBytes(store: Store, inv: Invoice, opts: { draft?: boolean; title?: string; width?: PaperWidth } = {}) {
  const width = opts.width ?? 58;
  const draft = !!opts.draft;
  const b = new Builder(width).init();
  const lines = cleanLines(inv.lines);

  // Open the cash drawer (connected to the printer) for cash payments.
  if (!draft && drawerOn() && inv.status !== "void" && (inv.payments ?? [{ mode: inv.payment_mode }]).some((p) => p.mode === "cash")) b.raw(ESC, 0x70, 0x00, 0x19, 0xfa);

  smartCenter(b, store.name, { bold: true, big: true });
  for (const l of shopLines(store)) wrap(plain(l), b.cols).forEach((x) => smartCenter(b, x));
  b.rule();
  if (inv.status === "void") b.align("center").size(2).bold(true).line("VOID").size(0).bold(false).align("left");
  b.bold(true);
  smartRow(b, billTitle(store, inv, draft, opts.title), "", { bold: true });
  b.bold(false);
  b.line(when(inv.created_at));
  for (const l of infoLines(inv)) smartRow(b, l, "");
  b.rule();

  for (const l of lines) {
    smartRow(b, `${qtyLabel(l)} x ${l.name}`, money(l.price * l.qty));
    const d = lineDetail(store, l);
    if (d) wrap(plain(d), b.cols - 4).forEach((x) => smartRow(b, `    ${x}`, ""));
    if (l.qty !== 1) b.line(`    ${money(l.price)} each`);
  }
  b.rule();
  for (const r of totalRows(store, inv, draft)) {
    if (r.bold) b.size(1).bold(true).row(r.label, money(inv.total)).bold(false).size(0);
    else smartRow(b, r.label, plain(r.value).replace(/₹/g, "Rs."));
  }
  b.feed(1).align("center").bold(true);
  b.line(draft ? "** NOT PAID YET **" : plain(paymentText(inv)).replace(/₹/g, "Rs.").toUpperCase());
  b.bold(false).align("left");
  const loyal = loyaltyText(inv);
  if (loyal) b.align("center").line(plain(loyal)).align("left");

  const due = draft ? inv.total : dueOf(inv);
  if (due > 0 && store.upi_id && inv.status !== "void") {
    b.feed(1);
    const qr = qrPicture(upiLink(store.upi_id, store.name, due, `${store.name} bill`), width);
    b.image(qr.bits, qr.w, qr.h);
    b.align("center").line("Scan to pay by UPI").line(plain(store.upi_id)).align("left");
  }

  b.rule();
  wrap(plain(footerText(store)), b.cols).forEach((x) => smartCenter(b, x));
  if (showBranding(store)) b.align("center").line("Powered by ZappShop").align("left");
  b.feed(4).cut();
  return b.bytes();
}

/** A short test page. */
export function testPageBytes(width: PaperWidth) {
  const b = new Builder(width).init();
  b.align("center").size(2).bold(true).line("ZappShop").size(0).bold(false);
  b.line("Printer connected!").line(`Paper: ${width} mm`).align("left");
  b.rule();
  b.row("1 x Masala Chai", "Rs.20");
  b.row("2 x Samosa", "Rs.40");
  b.rule();
  b.bold(true).row("TOTAL", "Rs.60").bold(false);
  b.feed(4).cut();
  return b.bytes();
}

/** Dishes of an order for this device's kitchen section ("" = all). */
export function kotLines(lines: unknown, station = getStation()): Line[] {
  return cleanLines(lines).filter((l) => forStation(l.station, station));
}

/** Kitchen ticket (KOT): big order number and table, items in large text, the note. No prices. */
export function kotBytes(
  order: { number: number; table_label: string | null; customer_name?: string; note?: string; lines: unknown; created_at: string; order_type?: string; staff_name?: string },
  opts: { noun?: string; storeName?: string; width?: PaperWidth; station?: string } = {},
) {
  const width = opts.width ?? 58;
  const station = opts.station ?? getStation();
  const b = new Builder(width).init();
  const lines = kotLines(order.lines, station);
  if (opts.storeName) smartCenter(b, opts.storeName);
  b.align("center").size(2).bold(true).line(`#${order.number}`).size(1);
  const where = order.table_label ? `${opts.noun ?? "Table"} ${order.table_label}` : order.order_type && order.order_type !== "dine_in" ? TYPE_LABEL[order.order_type] ?? "Takeaway" : "Counter / takeaway";
  smartCenter(b, where, { bold: true, big: true });
  b.size(0).bold(false).align("center").line(when(order.created_at));
  if (station) b.bold(true).line(`[ ${plain(station).toUpperCase()} ]`).bold(false);
  b.align("left");
  if (order.customer_name) smartRow(b, `Customer: ${order.customer_name}`, "");
  if (order.staff_name) smartRow(b, `Captain: ${order.staff_name}`, "");
  b.rule("=");
  b.size(1);
  for (const l of lines) {
    const name = `${qtyLabel(l)} x ${l.name}`;
    if (isAscii(plain(name))) {
      b.bold(true);
      wrap(plain(name), b.cols).forEach((x) => b.line(x));
      b.bold(false);
    } else {
      const pic = textPicture(plain(name), "", width, { bold: true, big: true });
      if (pic) b.image(pic.bits, pic.w, pic.h);
    }
    const extra = [l.combo?.map((c) => `${c.qty > 1 ? c.qty + "x " : ""}${c.name}`).join(", "), l.addons?.map((a) => `+ ${a.name}`).join(", "), l.note ? `NOTE: ${l.note}` : ""].filter(Boolean).join("  ");
    if (extra) {
      b.size(0);
      wrap(plain(extra), b.cols - 2).forEach((x) => smartRow(b, `  ${x}`, "", { bold: true }));
      b.size(1);
    }
  }
  b.size(0);
  if (order.note) {
    b.rule();
    smartRow(b, `NOTE: ${order.note}`, "", { bold: true });
  }
  b.rule("=");
  b.align("center").line("KITCHEN COPY").align("left");
  b.feed(4).cut();
  return b.bytes();
}
