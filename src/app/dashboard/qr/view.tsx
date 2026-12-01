"use client";

import { motion } from "framer-motion";
import { Download, Plus, Printer, QrCode, Trash2 } from "lucide-react";
import QRCode from "qrcode";
import { useState } from "react";
import { useStore } from "@/components/portal/StoreContext";
import { QrImage, storeUrl } from "@/components/QR";
import { Button, Card, EmptyState, errMsg, Input, PageHeader, toast } from "@/components/ui";
import { deleteTable, listTables, saveTable } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import { PLANS } from "@/lib/utils";

export default function QrPage() {
  const { store } = useStore();
  const { data, reload } = useAsync(() => listTables(store.id), [store.id]);
  const [label, setLabel] = useState("");
  const tables = data ?? [];
  const limit = PLANS[store.plan].tables;
  const noun = store.business_type === "hotel" ? "room" : "table";

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const l = label.trim() || `${noun === "room" ? "R" : "T"}${tables.length + 1}`;
    if (tables.length >= limit) return toast.error(`Your ${PLANS[store.plan].name} plan allows ${limit} QR codes. Upgrade for more.`);
    if (tables.some((t) => t.label.toLowerCase() === l.toLowerCase())) return toast.error("That label already exists");
    try {
      await saveTable({ store_id: store.id, label: l });
      setLabel("");
      reload();
    } catch (err) {
      toast.error(errMsg(err));
    }
  }

  async function download(l: string) {
    const url = await QRCode.toDataURL(storeUrl(store.slug, l), { width: 1000, margin: 2, color: { dark: "#1e293b", light: "#ffffff" } });
    const a = document.createElement("a");
    a.href = url;
    a.download = `${store.slug}-${l}.png`;
    a.click();
  }

  function printAll() {
    const w = window.open("", "_blank");
    if (!w) return;
    Promise.all(tables.map((t) => QRCode.toDataURL(storeUrl(store.slug, t.label), { width: 500, margin: 1 }))).then((imgs) => {
      const cards = tables
        .map((t, i) => `<div class="c"><div class="h">${store.name.replace(/</g, "&lt;")}</div><img src="${imgs[i]}"/><div class="t">${noun === "room" ? "Room" : "Table"} ${t.label.replace(/</g, "&lt;")}</div><div class="s">Scan to see the menu & order</div></div>`)
        .join("");
      w.document.write(`<!doctype html><html><head><title>QR codes</title><style>
        body{font-family:system-ui,sans-serif;margin:0;padding:20px;display:grid;grid-template-columns:repeat(2,1fr);gap:20px}
        .c{border:3px solid #f472b6;border-radius:24px;padding:20px;text-align:center;page-break-inside:avoid}
        .h{font-weight:800;font-size:20px;color:#9333ea} img{width:220px;height:220px;margin:10px auto;display:block}
        .t{font-size:28px;font-weight:800;color:#1e293b} .s{color:#64748b;font-size:13px;margin-top:4px}
      </style></head><body>${cards}<script>window.onload=()=>window.print()</script></body></html>`);
      w.document.close();
    });
  }

  return (
    <div>
      <PageHeader
        title="QR codes"
        subtitle={`One QR per ${noun}. Guests scan it to open your menu with the ${noun} already filled in.`}
        actions={tables.length > 0 && <Button variant="dark" onClick={printAll}><Printer className="size-4" /> Print all</Button>}
      />
      <Card className="mb-6">
        <form onSubmit={add} className="flex flex-wrap items-center gap-2">
          <Input className="max-w-xs" value={label} onChange={(e) => setLabel(e.target.value)} placeholder={`${noun === "room" ? "Room" : "Table"} label, e.g. ${noun === "room" ? "101" : "T7"} (optional)`} />
          <Button type="submit"><Plus className="size-4" /> Add {noun}</Button>
          <span className="ml-auto text-sm text-ink/50">{tables.length} / {limit === Infinity ? "∞" : limit} used</span>
        </form>
      </Card>

      {tables.length === 0 ? (
        <EmptyState icon={<QrCode className="size-6" />} title={`No ${noun}s yet`} text={`Add your first ${noun} to generate its QR code.`} />
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {tables.map((t, i) => (
            <motion.div key={t.id} initial={{ opacity: 0, y: 20, rotateX: -15 }} animate={{ opacity: 1, y: 0, rotateX: 0 }} transition={{ delay: i * 0.05 }} style={{ transformPerspective: 800 }}>
              <Card className="group relative overflow-hidden p-0 text-center transition hover:-translate-y-1 hover:shadow-xl hover:shadow-zpurple/15">
                <div className="bg-brand px-4 py-3 text-sm font-bold text-white">{store.name}</div>
                <QrImage text={storeUrl(store.slug, t.label)} className="mx-auto mt-4 size-40" />
                <p className="mt-2 font-display text-2xl font-bold">{noun === "room" ? "Room" : "Table"} {t.label}</p>
                <p className="text-xs text-ink/45">Scan to order</p>
                <div className="mt-4 flex border-t border-ink/5">
                  <button onClick={() => download(t.label)} className="flex flex-1 items-center justify-center gap-1.5 py-3 text-xs font-semibold text-zpurple hover:bg-zpink-50"><Download className="size-3.5" /> PNG</button>
                  <a href={storeUrl(store.slug, t.label)} target="_blank" rel="noreferrer" className="flex flex-1 items-center justify-center gap-1.5 border-x border-ink/5 py-3 text-xs font-semibold text-ink/60 hover:bg-mist">Open</a>
                  <button
                    onClick={async () => {
                      if (!confirm(`Delete ${t.label}?`)) return;
                      await deleteTable(t.id);
                      reload();
                    }}
                    className="flex flex-1 items-center justify-center gap-1.5 py-3 text-xs font-semibold text-red-500 hover:bg-red-50"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </Card>
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
}
