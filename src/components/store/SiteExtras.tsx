"use client";

import { AnimatePresence, motion } from "framer-motion";
import { BellRing, CalendarCheck, GlassWater, Loader2, Receipt, Star, X } from "lucide-react";
import { useState } from "react";
import { bookTable, callWaiter, giveFeedback, paymentLink } from "@/lib/pos";
import type { ServiceRequest, Store } from "@/lib/types";
import { cn } from "@/lib/utils";

export type SiteTheme = { bg: string; surface: string; text: string; muted: string; border: string };

const inputCls = "w-full rounded-xl px-3.5 py-2.5 text-sm outline-none";

function Sheet({ open, onClose, theme, children, fixed = true }: { open: boolean; onClose: () => void; theme: SiteTheme; children: React.ReactNode; fixed?: boolean }) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div className={cn("z-50 flex items-end justify-center sm:items-center", fixed ? "fixed inset-0" : "absolute inset-0")} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
          <motion.div initial={{ y: 80 }} animate={{ y: 0 }} exit={{ y: 80 }} className="relative max-h-[90%] w-full max-w-md overflow-y-auto rounded-t-3xl p-6 sm:rounded-3xl" style={{ background: theme.surface, color: theme.text }}>
            <button className="absolute right-4 top-4 rounded-full p-1.5" style={{ color: theme.muted }} onClick={onClose} aria-label="Close"><X className="size-5" /></button>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Floating "Call waiter" button on table QR pages. */
export function CallWaiter({ store, table, theme, gradient, raised }: { store: Store; table: string; theme: SiteTheme; gradient: string; raised: boolean }) {
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState<string>("");
  const [busy, setBusy] = useState("");
  async function call(kind: ServiceRequest["kind"], label: string) {
    setBusy(kind);
    try {
      await callWaiter(store.id, table, kind);
      setSent(label);
      setTimeout(() => { setOpen(false); setSent(""); }, 2500);
    } catch (e) {
      setSent(e instanceof Error ? e.message : "Could not call. Please wave to the staff.");
    } finally {
      setBusy("");
    }
  }
  return (
    <>
      <button onClick={() => setOpen(true)} className={cn("fixed left-4 z-20 flex items-center gap-1.5 rounded-full px-3.5 py-2.5 text-sm font-bold shadow-xl", raised ? "bottom-24" : "bottom-4")} style={{ background: theme.surface, color: theme.text, boxShadow: `0 0 0 1px ${theme.border}, 0 10px 30px -10px rgba(0,0,0,.35)` }} data-testid="call-waiter">
        <BellRing className="size-4" /> Call waiter
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} theme={theme}>
        <h3 className="text-xl font-bold">How can we help?</h3>
        {sent ? (
          <p className="mt-6 py-6 text-center text-lg font-semibold" data-testid="call-sent">✅ {sent}</p>
        ) : (
          <div className="mt-4 grid gap-2">
            {([["waiter", "Call the waiter", BellRing, "A waiter is coming"], ["water", "Water please", GlassWater, "Water is on the way"], ["bill", "Bring the bill", Receipt, "Your bill is coming"]] as const).map(([k, label, Icon, done]) => (
              <button key={k} disabled={!!busy} onClick={() => call(k, done)} className="flex items-center gap-3 rounded-2xl p-4 text-left font-semibold disabled:opacity-60" style={{ background: theme.bg, boxShadow: `inset 0 0 0 1px ${theme.border}` }} data-testid={`call-${k}`}>
                <span className="grid size-10 place-items-center rounded-xl text-white" style={{ background: gradient }}>{busy === k ? <Loader2 className="size-5 animate-spin" /> : <Icon className="size-5" />}</span>
                {label}
              </button>
            ))}
          </div>
        )}
      </Sheet>
    </>
  );
}

/** "Book a table" form (requests show up in Bookings for the shop to confirm). */
export function BookTable({ store, theme, gradient, open, onClose, services = [] }: { store: Store; theme: SiteTheme; gradient: string; open: boolean; onClose: () => void; services?: { name: string; price: number }[] }) {
  const salon = store.business_type === "salon";
  const [service, setService] = useState("");
  const [stylist, setStylist] = useState("");
  const [f, setF] = useState(() => {
    const tomorrow = new Date(Date.now() + 86_400_000);
    tomorrow.setHours(20, 0, 0, 0);
    const at = new Date(tomorrow.getTime() - tomorrow.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    return { name: "", phone: "", party: "2", at, note: "" };
  });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState("");
  async function submit() {
    setErr("");
    if (!f.name.trim()) return setErr("Please add your name");
    if (f.phone.replace(/\D/g, "").length < 10) return setErr("Please add your mobile number");
    const at = new Date(f.at);
    if (isNaN(at.getTime()) || at.getTime() < Date.now()) return setErr("Pick a time in the future");
    setBusy(true);
    try {
      if (salon && services.length && !service) { setBusy(false); return setErr("Pick a service"); }
      await bookTable(store.id, { name: f.name.trim(), phone: f.phone.trim(), party: Math.max(1, Number(f.party) || 1), at: at.toISOString(), note: f.note.trim(), service, staff: stylist.trim() });
      setDone(true);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not book");
    } finally {
      setBusy(false);
    }
  }
  const style = { background: theme.bg, color: theme.text, boxShadow: `inset 0 0 0 1px ${theme.border}` };
  return (
    <Sheet open={open} onClose={onClose} theme={theme}>
      {done ? (
        <div className="py-8 text-center" data-testid="booked">
          <CalendarCheck className="mx-auto size-14" />
          <h3 className="mt-3 text-2xl font-bold">Request sent!</h3>
          <p className="mt-1" style={{ color: theme.muted }}>{store.name} will confirm on {f.phone}.</p>
        </div>
      ) : (
        <>
          <h3 className="text-xl font-bold">{salon ? "Book an appointment" : "Book a table"}</h3>
          {salon && services.length > 0 && (
            <div className="mt-4 space-y-2">
              <select className={inputCls} style={style} value={service} onChange={(e) => setService(e.target.value)} data-testid="book-service">
                <option value="">Choose a service…</option>
                {services.map((s) => <option key={s.name} value={s.name}>{s.name} · ₹{s.price}</option>)}
              </select>
              <input className={inputCls} style={style} placeholder="Preferred stylist (optional)" value={stylist} onChange={(e) => setStylist(e.target.value)} />
            </div>
          )}
          <div className="mt-4 space-y-2">
            <input className={inputCls} style={style} placeholder="Your name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} data-testid="book-name" />
            <input className={inputCls} style={style} type="tel" placeholder="Mobile number" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} data-testid="book-phone" />
            <div className="grid grid-cols-[1fr_90px] gap-2">
              <input className={inputCls} style={style} type="datetime-local" value={f.at} onChange={(e) => setF({ ...f, at: e.target.value })} />
              <input className={inputCls} style={style} type="number" min="1" max="50" aria-label="Guests" value={f.party} onChange={(e) => setF({ ...f, party: e.target.value })} />
            </div>
            <input className={inputCls} style={style} placeholder="Anything we should know? (optional)" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
          </div>
          {err && <p className="mt-3 text-sm text-red-500">{err}</p>}
          <button onClick={submit} disabled={busy} className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 font-bold text-white disabled:opacity-60" style={{ background: gradient }} data-testid="book-submit">
            {busy && <Loader2 className="size-4 animate-spin" />} Request booking
          </button>
        </>
      )}
    </Sheet>
  );
}

/** Star rating + comment after the visit. */
export function FeedbackBox({ store, theme, gradient, orderId }: { store: Store; theme: SiteTheme; gradient: string; orderId?: string | null }) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [state, setState] = useState<"" | "busy" | "done">("");
  if (state === "done") {
    const review = store.settings?.googleReview;
    return (
      <div className="mt-6 space-y-3" data-testid="feedback-done">
        <p className="text-sm font-semibold">Thanks for your feedback 💛</p>
        {review && rating >= 4 && (
          <a href={review} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold text-white" style={{ background: gradient }} data-testid="google-review-link">
            <Star className="size-4 fill-white" /> Share it on Google
          </a>
        )}
      </div>
    );
  }
  return (
    <div className="mt-6 rounded-2xl p-4 text-sm" style={{ background: theme.surface, boxShadow: `0 0 0 1px ${theme.border}` }} data-testid="feedback">
      <p className="font-semibold">How was everything?</p>
      <div className="mt-2 flex justify-center gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} onClick={() => setRating(n)} aria-label={`${n} stars`} data-testid={`star-${n}`}>
            <Star className={cn("size-8", n <= rating ? "fill-amber-400 text-amber-400" : "")} style={n <= rating ? undefined : { color: theme.border }} />
          </button>
        ))}
      </div>
      {rating > 0 && (
        <>
          <textarea rows={2} className="mt-3 w-full rounded-xl px-3 py-2 outline-none" style={{ background: theme.bg, color: theme.text, boxShadow: `inset 0 0 0 1px ${theme.border}` }} placeholder={rating >= 4 ? "What did you love? (optional)" : "What can we do better? (optional)"} value={comment} onChange={(e) => setComment(e.target.value)} />
          <button disabled={state === "busy"} onClick={async () => { setState("busy"); try { await giveFeedback(store.id, { rating, comment: comment.trim(), orderId }); } catch { /* still thank them */ } setState("done"); }} className="mt-2 w-full rounded-xl py-2.5 font-bold text-white" style={{ background: gradient }} data-testid="feedback-send">
            Send
          </button>
        </>
      )}
    </div>
  );
}

/** "Pay online" on the customer's phone: opens the shop's Razorpay page; the bill is made by itself when paid. */
export function PayOnline({ storeId, orderIds, amount, gradient }: { storeId: string; orderIds: string[]; amount: number; gradient: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  if (!orderIds.length) return null;
  return (
    <div className="mb-4">
      <button
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setErr("");
          try {
            const r = await paymentLink(storeId, orderIds);
            window.location.href = r.url;
          } catch (e) {
            setErr(e instanceof Error ? e.message : "Could not open payment");
            setBusy(false);
          }
        }}
        className="flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 font-bold text-white shadow-lg disabled:opacity-60"
        style={{ background: gradient }}
        data-testid="pay-online"
      >
        {busy && <Loader2 className="size-4 animate-spin" />} Pay ₹{amount.toFixed(2)} online (UPI / card)
      </button>
      {err && <p className="mt-2 text-sm text-red-500">{err}</p>}
    </div>
  );
}
