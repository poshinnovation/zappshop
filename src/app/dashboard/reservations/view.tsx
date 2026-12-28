"use client";

import { BellRing, CalendarCheck, CalendarPlus, CheckCheck, Copy, MessageCircle, Phone, Users } from "lucide-react";
import { useState } from "react";
import { storeUrl } from "@/components/QR";
import { useStore } from "@/components/portal/StoreContext";
import { Badge, Button, Card, EmptyState, errMsg, Field, Input, Modal, PageHeader, Spinner, toast } from "@/components/ui";
import { settingsOf } from "@/lib/gst";
import { useAsync, useLive } from "@/lib/hooks";
import { deleteReservation, listRequests, listReservations, requestDone, saveReservation } from "@/lib/pos";
import type { Reservation, ServiceRequest } from "@/lib/types";
import { cn, spotFor, timeAgo } from "@/lib/utils";

const STATUS: Record<Reservation["status"], { label: string; tone: "amber" | "green" | "purple" | "gray" | "red" }> = {
  requested: { label: "New request", tone: "amber" },
  confirmed: { label: "Confirmed", tone: "green" },
  seated: { label: "Seated", tone: "purple" },
  cancelled: { label: "Cancelled", tone: "gray" },
  no_show: { label: "No-show", tone: "red" },
};
const KIND: Record<ServiceRequest["kind"], string> = { waiter: "Calling waiter", water: "Wants water", bill: "Wants the bill" };

const startOfDay = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const localInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

export default function ReservationsPage() {
  const { store } = useStore();
  const noun = spotFor(store.business_type).Noun;
  const salon = store.business_type === "salon";
  const [days, setDays] = useState(7);
  const from = startOfDay();
  const to = new Date(from.getTime() + days * 86_400_000);
  const res = useAsync(() => listReservations(store.id, from, to), [store.id, days, from.getTime()]);
  const calls = useAsync(() => listRequests(store.id), [store.id]);
  useLive(store.id, () => { res.reload(); calls.reload(); });
  const [edit, setEdit] = useState<Partial<Reservation> | null>(null);
  const s = settingsOf(store);
  const link = `${storeUrl(store.slug)}?book=1`;

  async function setStatus(r: Reservation, status: Reservation["status"]) {
    try {
      await saveReservation({ ...r, status });
      res.reload();
    } catch (e) {
      toast.error(errMsg(e));
    }
  }

  const rows = res.data ?? [];
  /** Same stylist, overlapping time (default 30 min). */
  const clash = (r: Reservation) => {
    if (!r.staff_name || r.status === "cancelled") return null;
    const a0 = new Date(r.at).getTime(), a1 = a0 + (r.duration || 30) * 60000;
    return rows.find((x) => x.id !== r.id && x.status !== "cancelled" && (x.staff_name ?? "").toLowerCase() === r.staff_name!.toLowerCase() && new Date(x.at).getTime() < a1 && new Date(x.at).getTime() + (x.duration || 30) * 60000 > a0) ?? null;
  };
  const byDay = rows.reduce<Record<string, Reservation[]>>((m, r) => {
    const k = new Date(r.at).toDateString();
    (m[k] ??= []).push(r);
    return m;
  }, {});

  return (
    <div>
      <PageHeader
        title={salon ? "Appointments" : "Bookings & calls"}
        subtitle={salon ? "Appointments from your website or phone, with service, stylist and time. Double bookings are flagged." : "Table bookings from your website or phone, and customers calling a waiter from the QR menu."}
        actions={<Button onClick={() => { const d = new Date(); d.setHours(d.getHours() + 1, 0, 0, 0); setEdit({ party: 2, at: d.toISOString(), status: "confirmed", source: "phone" }); }} data-testid="new-booking"><CalendarPlus className="size-4" /> New booking</Button>}
      />

      <div className="mb-4 grid gap-4 lg:grid-cols-[1fr_320px]">
        <div>
          <div className="mb-3 flex gap-1.5">
            {[[1, "Today"], [7, "7 days"], [30, "30 days"]].map(([n, l]) => (
              <button key={n} onClick={() => setDays(n as number)} className={cn("rounded-full px-3 py-1.5 text-xs font-bold ring-1", days === n ? "bg-ink text-white ring-ink" : "bg-white text-ink/60 ring-ink/10")}>{l}</button>
            ))}
          </div>
          {res.loading && !res.data ? <div className="grid place-items-center py-12"><Spinner /></div> : res.error ? (
            <EmptyState icon={<CalendarCheck className="size-6" />} title="Bookings aren't ready" text={res.error} />
          ) : rows.length === 0 ? (
            <EmptyState icon={<CalendarCheck className="size-6" />} title="No bookings" text={s.reservations ? "Share your booking link, or add bookings that come by phone." : "Add bookings that come by phone. Turn on online booking in Settings → Features."} />
          ) : (
            <div className="space-y-4" data-testid="booking-list">
              {Object.entries(byDay).map(([day, list]) => (
                <div key={day}>
                  <p className="mb-2 text-xs font-bold uppercase tracking-wide text-ink/45">{new Date(day).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short" })} · {list.reduce((a, r) => a + (r.status === "cancelled" ? 0 : r.party), 0)} guests</p>
                  <div className="space-y-2">
                    {list.map((r) => (
                      <Card key={r.id} className={cn("flex flex-wrap items-center gap-3 p-3", r.status === "cancelled" && "opacity-50")}>
                        <div className="w-16 text-center">
                          <p className="font-display text-lg font-bold">{new Date(r.at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}</p>
                        </div>
                        <button className="min-w-0 flex-1 text-left" onClick={() => setEdit(r)}>
                          <p className="font-semibold">{r.name} <span className="text-ink/45"><Users className="inline size-3.5" /> {r.party}</span> {r.table_label && <span className="text-ink/45">· {noun} {r.table_label}</span>}</p>
                          {(r.service || r.staff_name) && <p className="text-sm">{r.service}{r.staff_name && <span className="text-ink/55"> with {r.staff_name}</span>}{r.duration ? <span className="text-ink/45"> · {r.duration} min</span> : null}</p>}
                          <p className="text-xs text-ink/50">{r.phone}{r.note && ` · ${r.note}`}{r.source === "website" && " · online"}</p>
                          {clash(r) && <p className="text-xs font-semibold text-red-600">⚠ {r.staff_name} already has {clash(r)!.name} at this time</p>}
                        </button>
                        <Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge>
                        <div className="flex gap-1">
                          {r.status === "requested" && <Button size="sm" onClick={() => setStatus(r, "confirmed")}>Confirm</Button>}
                          {(r.status === "confirmed" || r.status === "requested") && <Button size="sm" variant="secondary" onClick={() => setStatus(r, "seated")}>Seated</Button>}
                          {r.status === "confirmed" && new Date(r.at) < new Date() && <Button size="sm" variant="ghost" onClick={() => setStatus(r, "no_show")}>No-show</Button>}
                          {r.phone && (
                            <a className="grid size-8 place-items-center rounded-lg text-emerald-700 hover:bg-emerald-50" aria-label="WhatsApp" target="_blank" rel="noreferrer" href={`https://wa.me/91${r.phone.replace(/\D/g, "").slice(-10)}?text=${encodeURIComponent(`Hi ${r.name}, your table for ${r.party} at ${store.name} is confirmed for ${new Date(r.at).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}. See you!`)}`}>
                              <MessageCircle className="size-4" />
                            </a>
                          )}
                          {r.phone && <a className="grid size-8 place-items-center rounded-lg text-ink/50 hover:bg-mist" aria-label="Call" href={`tel:${r.phone}`}><Phone className="size-4" /></a>}
                        </div>
                      </Card>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-4">
          <Card className="p-4">
            <h2 className="mb-2 flex items-center gap-2 font-display font-bold"><BellRing className="size-4 text-amber-500" /> Waiter calls</h2>
            {!(calls.data ?? []).length ? (
              <p className="text-sm text-ink/45">{s.callWaiter ? "No one is calling right now." : "Turn on 'Call waiter' in Settings → Features to show the button on your QR menu."}</p>
            ) : (
              <div className="space-y-2" data-testid="call-list">
                {(calls.data ?? []).map((c) => (
                  <div key={c.id} className="flex items-center justify-between rounded-xl bg-amber-50 px-3 py-2 text-sm">
                    <span><b>{noun} {c.table_label}</b> · {KIND[c.kind]} <span className="text-xs text-ink/45">{timeAgo(c.created_at)}</span></span>
                    <button onClick={async () => { await requestDone(c.id).catch((e) => toast.error(errMsg(e))); calls.reload(); }} className="rounded-lg p-1 text-emerald-600 hover:bg-white" aria-label="Done"><CheckCheck className="size-4" /></button>
                  </div>
                ))}
              </div>
            )}
          </Card>
          <Card className="p-4 text-sm">
            <h2 className="mb-1 font-display font-bold">Online booking link</h2>
            {s.reservations ? (
              <>
                <p className="mb-2 text-ink/55">Put it on Google, Instagram or WhatsApp. Requests appear here to confirm.</p>
                <div className="flex gap-2"><Input readOnly value={link} className="text-xs" /><Button size="sm" variant="secondary" onClick={() => { navigator.clipboard.writeText(link); toast.success("Copied"); }}><Copy className="size-4" /></Button></div>
              </>
            ) : <p className="text-ink/55">Switch on &quot;Table booking&quot; in Settings → Features to let customers book from your website.</p>}
          </Card>
        </div>
      </div>

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "Booking" : "New booking"}>
        {edit && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <Field label="Name"><Input value={edit.name ?? ""} onChange={(e) => setEdit({ ...edit, name: e.target.value })} autoFocus data-testid="bk-name" /></Field>
              <Field label="Mobile"><Input type="tel" value={edit.phone ?? ""} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} data-testid="bk-phone" /></Field>
              <Field label="When"><Input type="datetime-local" value={edit.at ? localInput(new Date(edit.at)) : ""} onChange={(e) => e.target.value && setEdit({ ...edit, at: new Date(e.target.value).toISOString() })} /></Field>
              <Field label="Guests"><Input type="number" min="1" value={edit.party ?? 2} onChange={(e) => setEdit({ ...edit, party: Math.max(1, Number(e.target.value) || 1) })} /></Field>
              <Field label={noun}><Input value={edit.table_label ?? ""} onChange={(e) => setEdit({ ...edit, table_label: e.target.value })} /></Field>
              <Field label="Status"><select className="h-11 w-full rounded-xl border border-ink/10 bg-white px-3" value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value as Reservation["status"] })}>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></Field>
            </div>
            <div className="grid grid-cols-[1fr_1fr_90px] gap-2">
              <Field label="Service"><Input placeholder={salon ? "Haircut, facial…" : "(optional)"} value={edit.service ?? ""} onChange={(e) => setEdit({ ...edit, service: e.target.value })} data-testid="bk-service" /></Field>
              <Field label={salon ? "Stylist" : "Staff"}><Input value={edit.staff_name ?? ""} onChange={(e) => setEdit({ ...edit, staff_name: e.target.value })} data-testid="bk-staff" /></Field>
              <Field label="Minutes"><Input type="number" min="0" value={edit.duration ?? ""} onChange={(e) => setEdit({ ...edit, duration: Math.max(0, Number(e.target.value) || 0) })} /></Field>
            </div>
            <Field label="Note"><Input placeholder={salon ? "Hair length, allergies…" : "Birthday, window seat…"} value={edit.note ?? ""} onChange={(e) => setEdit({ ...edit, note: e.target.value })} /></Field>
            <div className="flex gap-2">
              <Button className="flex-1" data-testid="bk-save" onClick={async () => {
                if (!edit.name?.trim()) return toast.error("Add the guest's name");
                try { await saveReservation({ service: "", staff_name: "", duration: 0, ...edit, name: edit.name.trim(), store_id: store.id }); setEdit(null); res.reload(); } catch (e) { toast.error(errMsg(e)); }
              }}>Save</Button>
              {edit.id && <Button variant="danger" onClick={async () => { if (!confirm("Delete this booking?")) return; try { await deleteReservation(edit.id!); setEdit(null); res.reload(); } catch (e) { toast.error(errMsg(e)); } }}>Delete</Button>}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
