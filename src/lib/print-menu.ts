"use client";

import QRCode from "qrcode";
import { itemPhoto } from "@/components/store/photos";
import type { Category, Item, Store } from "./types";
import { spotFor, variantsOf } from "./utils";

export type PrintOptions = {
  design: "classic" | "modern" | "minimal";
  paper: "A4" | "A5" | "A3" | "Letter";
  columns: 1 | 2 | 3;
  compact: boolean;
  photos: boolean;
  descriptions: boolean;
  veg: boolean;
  qr: boolean;
};

export const DEFAULT_PRINT: PrintOptions = { design: "modern", paper: "A4", columns: 2, compact: false, photos: false, descriptions: true, veg: true, qr: true };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const rs = (n: number) => `₹${Number.isInteger(n) ? n : n.toFixed(2)}`;

/** Build the printable menu page (the owner saves it as PDF from the print dialog). */
export async function buildPrintMenu(store: Store, categories: Category[], items: Item[], o: PrintOptions): Promise<string> {
  const origin = window.location.origin;
  const d = store.design;
  const avail = items.filter((i) => i.available);
  const groups = [
    ...categories.map((c) => ({ name: c.name, items: avail.filter((i) => i.category_id === c.id) })),
    { name: "More", items: avail.filter((i) => !i.category_id) },
  ].filter((g) => g.items.length);

  const qr = o.qr ? await QRCode.toDataURL(`${origin}/s/${store.slug}`, { width: 360, margin: 1, color: { dark: o.design === "minimal" ? "#000000" : "#1e293b", light: "#ffffff" } }) : "";
  const P = o.design === "minimal" ? "#111111" : d.primary;
  const A = o.design === "minimal" ? "#111111" : d.accent;
  const base = o.compact ? (o.paper === "A5" ? 7.5 : 8.5) : o.paper === "A5" ? 9 : o.paper === "A3" ? 12.5 : 10.5;
  const photo = (it: Item) => {
    if (!o.photos) return "";
    const src = itemPhoto(it);
    return src ? `<img class="ph" src="${esc(src.startsWith("http") || src.startsWith("data:") ? src : origin + src)}" alt="">` : "";
  };
  const dot = (it: Item) => (o.veg && it.is_veg !== null ? `<span class="veg ${it.is_veg ? "v" : "nv"}"></span>` : "");
  const priceOf = (it: Item) => {
    const s = variantsOf(it);
    if (s.length > 1) return `<div class="sizes">${s.map((v) => `<span>${esc(v.name)} <b>${rs(v.price)}</b></span>`).join("")}</div>`;
    return "";
  };

  const body = groups
    .map(
      (g) => `<section class="cat">
  <h2><span>${esc(g.name)}</span></h2>
  ${g.items
    .map((it) => {
      const s = variantsOf(it);
      const single = s.length <= 1 ? rs(s[0]?.price ?? it.price) : "";
      return `<div class="it">${photo(it)}<div class="tx">
    <div class="row"><span class="nm">${dot(it)}${esc(it.name)}</span>${single ? `<span class="ld"></span><span class="pr">${single}</span>` : ""}</div>
    ${priceOf(it)}
    ${o.descriptions && it.description ? `<div class="ds">${esc(it.description)}</div>` : ""}
  </div></div>`;
    })
    .join("")}
</section>`,
    )
    .join("");

  const fonts =
    o.design === "classic"
      ? `'Georgia', 'Times New Roman', serif`
      : `'Plus Jakarta Sans', 'Segoe UI', system-ui, -apple-system, sans-serif`;

  const designCss =
    o.design === "classic"
      ? `.cat h2{display:flex;align-items:center;gap:10px;text-align:center;color:${P};font-style:italic;font-weight:700}
         .cat h2::before,.cat h2::after{content:"";flex:1;border-top:1.5px solid ${P}55}
         .ld{border-bottom:1.5px dotted #94a3b8}`
      : o.design === "modern"
        ? `.cat h2 span{display:inline-block;background:linear-gradient(120deg,${P},${A});color:#fff;padding:.25em .8em;border-radius:999px}
           .pr{color:${P}} .ld{border-bottom:1.5px dotted #cbd5e1}`
        : `.cat h2{text-transform:uppercase;letter-spacing:.14em;font-size:1em;border-bottom:1.5px solid #111;padding-bottom:.25em}
           .ld{border-bottom:1px dotted #999} body{color:#111}`;

  const head = `<header>
    ${d.logo ? `<img class="logo" src="${esc(d.logo)}" alt="">` : ""}
    <h1>${esc(store.name)}</h1>
    ${d.heroSubtitle && o.design !== "minimal" ? `<p class="tag">${esc(d.heroSubtitle)}</p>` : ""}
    <p class="meta">${[store.address, store.phone, d.hours].filter(Boolean).map(esc).join(" · ")}</p>
  </header>`;

  const foot = o.qr
    ? `<footer><img class="qr" src="${qr}" alt=""><div><b>Scan to order from your ${spotFor(store.business_type).noun}</b><br><span>${esc(origin.replace(/^https?:\/\//, ""))}/s/${esc(store.slug)}</span></div></footer>`
    : "";

  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(store.name)} menu</title><style>
@page{size:${o.paper};margin:${o.compact ? 8 : 12}mm}
*{box-sizing:border-box}
body{margin:0;font-family:${fonts};color:#1e293b;font-size:${base}pt;line-height:1.35;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.bar{position:sticky;top:0;display:flex;gap:12px;align-items:center;justify-content:center;padding:10px;background:#1e293b;color:#fff;font:600 14px system-ui}
.bar button{background:linear-gradient(120deg,${d.primary},${d.accent});color:#fff;border:0;border-radius:10px;padding:10px 18px;font:700 14px system-ui;cursor:pointer}
.page{max-width:${o.paper === "A5" ? 148 : o.paper === "A3" ? 297 : 210}mm;margin:0 auto;padding:${o.compact ? 4 : 8}mm}
header{text-align:center;margin-bottom:${o.compact ? 3 : 6}mm}
.logo{width:${o.compact ? 12 : 18}mm;height:${o.compact ? 12 : 18}mm;object-fit:cover;border-radius:50%}
h1{margin:.15em 0 0;font-size:2.2em;color:${o.design === "minimal" ? "#111" : P}}
.tag{margin:.1em 0;color:#64748b;font-style:italic}
.meta{margin:.2em 0 0;color:#64748b;font-size:.85em}
.cols{column-count:${o.columns};column-gap:${o.compact ? 5 : 8}mm}
.cat{margin-bottom:${o.compact ? 2.5 : 5}mm}
.cat h2{margin:0 0 ${o.compact ? 1.5 : 3}mm;font-size:1.25em;break-after:avoid}
.it{display:flex;gap:2.5mm;align-items:flex-start;break-inside:avoid;margin-bottom:${o.compact ? 1 : 2.2}mm}
.ph{width:${o.compact ? 9 : 13}mm;height:${o.compact ? 9 : 13}mm;object-fit:cover;border-radius:2mm;flex:none}
.tx{flex:1;min-width:0}
.row{display:flex;align-items:baseline;gap:4px}
.nm{font-weight:700}
.ld{flex:1;min-width:8px;transform:translateY(-.25em)}
.pr{font-weight:800;white-space:nowrap}
.sizes{display:flex;flex-wrap:wrap;gap:.2em .9em;font-size:.88em;color:#475569;margin-top:.1em}
.sizes b{color:${o.design === "minimal" ? "#111" : P}}
.ds{color:#64748b;font-size:.85em;margin-top:.1em}
.veg{display:inline-block;width:.7em;height:.7em;border-radius:2px;margin-right:.35em;vertical-align:.05em}
.veg.v{background:#10b981}.veg.nv{background:#ef4444}
footer{display:flex;align-items:center;gap:4mm;justify-content:center;margin-top:${o.compact ? 3 : 6}mm;padding-top:${o.compact ? 2 : 4}mm;border-top:1px solid #e2e8f0;break-inside:avoid}
.qr{width:${o.compact ? 16 : 22}mm;height:${o.compact ? 16 : 22}mm}
footer span{color:#64748b;font-size:.85em}
${designCss}
@media print{.bar{display:none}.page{padding:0;max-width:none}}
</style></head><body>
<div class="bar">Check the menu, then click → <button onclick="window.print()">Print / Save as PDF</button><span style="font-weight:400;opacity:.7">In the print window choose “Save as PDF”.</span></div>
<div class="page">${head}<div class="cols">${body}</div>${foot}</div>
</body></html>`;
}
