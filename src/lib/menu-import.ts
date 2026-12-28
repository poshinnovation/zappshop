import type { MenuImportRow } from "./api";

/**
 * Menu file (CSV — opens in Excel / Google Sheets). First row = headings:
 *
 *   category,name,price,description,veg,sizes
 *   Pizza,Margherita,,Classic cheese,veg,Small:199 | Medium:299 | Large:399
 *   Drinks,Masala Chai,30,,veg,
 *
 * - price: leave empty when the item has sizes
 * - veg: veg / non-veg / empty
 * - sizes: Name:Price separated by |
 * - optional columns: gst (5, 12, 18…), hsn, code, barcode, unit (pcs / kg / l…), mrp, cost, stock, section
 */
export const MENU_TEMPLATE = [
  "category,name,price,description,veg,sizes",
  "Pizza,Margherita,,Classic cheese and tomato,veg,Small:199 | Medium:299 | Large:399",
  "Pizza,Chicken Tikka Pizza,,Spicy chicken tikka,non-veg,Regular:249 | Large:449",
  "Main course,Dal Makhani,,Slow-cooked black lentils,veg,Half:140 | Full:240",
  "Drinks,Masala Chai,30,,veg,",
].join("\n");

/** Split CSV text into rows of cells (handles "quoted, cells" and "" escapes). */
function cells(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cur); cur = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cur); rows.push(row); row = []; cur = "";
    } else cur += ch;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}

const num = (s: string) => Number(String(s).replace(/[₹,\s]|rs\.?/gi, ""));

/** Optional columns: GST, codes, unit, MRP, cost, stock, kitchen section. */
function extra(r: string[], get: (r: string[], name: string) => string) {
  const out: Partial<MenuImportRow> = {};
  const gst = get(r, "gst") || get(r, "gst %") || get(r, "tax");
  if (gst !== "" && num(gst.replace("%", "")) >= 0) out.tax_rate = num(gst.replace("%", ""));
  const hsn = get(r, "hsn") || get(r, "hsn/sac") || get(r, "sac");
  if (hsn) out.hsn = hsn.replace(/\D/g, "").slice(0, 8);
  if (get(r, "code")) out.code = get(r, "code").slice(0, 12);
  if (get(r, "barcode")) out.barcode = get(r, "barcode").slice(0, 40);
  if (get(r, "unit")) out.unit = get(r, "unit").toLowerCase();
  if (get(r, "mrp") && num(get(r, "mrp")) >= 0) out.mrp = num(get(r, "mrp"));
  if (get(r, "cost") && num(get(r, "cost")) >= 0) out.cost = num(get(r, "cost"));
  if (get(r, "stock") !== "" && num(get(r, "stock")) >= 0) { out.track_stock = true; out.stock = num(get(r, "stock")); }
  if (get(r, "section")) out.station = get(r, "section");
  return out;
}

export function parseMenuCsv(text: string): { rows: MenuImportRow[]; errors: string[] } {
  const all = cells(text.replace(/^﻿/, ""));
  const errors: string[] = [];
  if (!all.length) return { rows: [], errors: ["The file is empty."] };
  const head = all[0].map((h) => h.trim().toLowerCase());
  const col = (name: string) => head.indexOf(name);
  const iName = col("name");
  if (iName < 0) return { rows: [], errors: ['The first row must have headings, including "name". Download the sample file to see the format.'] };
  const get = (r: string[], name: string) => (col(name) >= 0 ? (r[col(name)] ?? "").trim() : "");

  const rows: MenuImportRow[] = [];
  all.slice(1).forEach((r, k) => {
    const line = k + 2;
    const name = get(r, "name");
    if (!name) return;
    const sizesText = get(r, "sizes");
    const variants = sizesText
      ? sizesText.split("|").map((part) => {
          const m = part.trim().match(/^(.*?)[\s:=-]+₹?\s*([\d.,]+)$/);
          return m ? { name: m[1].trim(), price: num(m[2]) } : null;
        })
      : [];
    if (variants.some((v) => !v || !v.name || !(v.price >= 0))) {
      errors.push(`Row ${line} (${name}): sizes should look like "Small:199 | Large:349".`);
      return;
    }
    const sizes = variants as { name: string; price: number }[];
    const price = sizes.length ? Math.min(...sizes.map((v) => v.price)) : num(get(r, "price"));
    if (!(price >= 0) || (get(r, "price") === "" && !sizes.length)) {
      errors.push(`Row ${line} (${name}): add a price or sizes.`);
      return;
    }
    const veg = get(r, "veg").toLowerCase().replace(/[\s_]/g, "-");
    rows.push({
      category: get(r, "category"),
      name,
      price,
      description: get(r, "description"),
      is_veg: veg === "veg" || veg === "v" ? true : veg === "non-veg" || veg === "nonveg" || veg === "nv" ? false : null,
      variants: sizes,
      ...extra(r, get),
    });
  });
  return { rows, errors };
}
