"use client";

import { AnimatePresence, motion, useScroll, useTransform } from "framer-motion";
import { BellRing, CheckCircle2, ChefHat, ChevronDown, QrCode, Heart, ChevronLeft, ChevronRight, Clock, List, Loader2, MapPin, Minus, Phone, Plus, ShoppingBag, X } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { placeOrder, VISIT_ENDED } from "@/lib/api";
import type { Category, Item, Line, SectionId, Store, ThemeId, Variant } from "@/lib/types";
import { activePlan, cn, inr, lineFor, lineKey, spotFor, uid, variantsOf } from "@/lib/utils";
import { catOpen, fmt, happyNow } from "@/lib/pricing";
import { ItemPicker } from "@/components/pos/ItemPicker";
import { isLoose, settingsOf, storeBill } from "@/lib/gst";
import type { OrderType } from "@/lib/types";
import { BookTable, CallWaiter, FeedbackBox, PayOnline } from "./SiteExtras";
import { itemEmoji } from "./emoji";
import { itemPhoto } from "./photos";
import { lookOf, MenuItemCard } from "./MenuItemCard";
import { TrackerList, useOrderTracker } from "./OrderTracker";

const THEMES: Record<ThemeId, { bg: string; surface: string; text: string; muted: string; border: string; dark: boolean }> = {
  blush: { bg: "#fdf2f8", surface: "#ffffff", text: "#1e293b", muted: "rgba(30,41,59,.55)", border: "rgba(30,41,59,.07)", dark: false },
  violet: { bg: "#f3f4f6", surface: "#ffffff", text: "#1e293b", muted: "rgba(30,41,59,.55)", border: "rgba(30,41,59,.07)", dark: false },
  midnight: { bg: "#1e293b", surface: "#273449", text: "#f8fafc", muted: "rgba(248,250,252,.6)", border: "rgba(255,255,255,.08)", dark: true },
  minimal: { bg: "#ffffff", surface: "#f9fafb", text: "#111827", muted: "rgba(17,24,39,.55)", border: "rgba(17,24,39,.08)", dark: false },
};

export const THEME_LIST: { id: ThemeId; name: string; swatch: string[] }[] = [
  { id: "blush", name: "Blush", swatch: ["#fdf2f8", "#f472b6", "#9333ea"] },
  { id: "violet", name: "Violet", swatch: ["#f3f4f6", "#9333ea", "#f472b6"] },
  { id: "midnight", name: "Midnight", swatch: ["#1e293b", "#f472b6", "#d8b4fe"] },
  { id: "minimal", name: "Minimal", swatch: ["#ffffff", "#1e293b", "#f472b6"] },
];

/** Sample store only: a believable order number. */
function demoOrderNumber() {
  return 100 + Math.floor(Math.random() * 900);
}

const FONT = { sans: "font-sans", serif: "font-serif", modern: "font-display" } as const;

export function StoreSite({
  store,
  categories,
  items,
  tableLabel = null,
  preview = false,
  demo = false,
  kiosk = false,
  book = false,
}: {
  store: Store;
  categories: Category[];
  items: Item[];
  tableLabel?: string | null;
  preview?: boolean;
  /** Sample store on the marketing site: orders are simulated, nothing is saved. */
  demo?: boolean;
  /** Self-order kiosk on a tablet: no visit lock, resets after each order. */
  kiosk?: boolean;
  /** Open the "Book a table" form straight away (?book=1). */
  book?: boolean;
}) {
  const d = store.design;
  const t = THEMES[d.theme] ?? THEMES.blush;
  const scrollRef = useRef<HTMLDivElement>(null);
  const { scrollY } = useScroll(preview ? { container: scrollRef } : undefined);
  const coverY = useTransform(scrollY, [0, 400], [0, 120]);
  const heroOpacity = useTransform(scrollY, [0, 300], [1, 0.3]);

  const [activeCat, setActiveCat] = useState<string>("all");
  const [cart, setCart] = useState<Line[]>([]);
  const [checkout, setCheckout] = useState(false);
  const [form, setForm] = useState({ name: "", phone: "", note: "" });
  const [placing, setPlacing] = useState(false);
  const [placed, setPlaced] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [trackOpen, setTrackOpen] = useState(false);
  const [sizeFor, setSizeFor] = useState<Item | null>(null);
  const [pick, setPick] = useState<Item | null>(null);
  const ss = settingsOf(store);
  const [type, setType] = useState<OrderType>(tableLabel ? "dine_in" : ss.takeaway ? "takeaway" : "dine_in");
  const [address, setAddress] = useState("");
  const [booking, setBooking] = useState(book && !!ss.reservations);
  const [lastOrder, setLastOrder] = useState<string | null>(null);
  const tracker = useOrderTracker(store, { demo, disabled: preview });

  // ---- One visit per phone page (tab) ----
  // Each page gets a private visit id. When the visit is finished (served/billed
  // and paid) the page shows "Thank you" and the menu is locked: refreshing or
  // going back keeps it locked. To order again the customer scans the QR again
  // (a new page = a new visit). The server also refuses orders from a finished visit.
  const visitKey = `zappshop-visit-${store.id}`;
  const closedKey = `zappshop-visit-closed-${store.id}`;
  const orderedKey = `zappshop-visit-ordered-${store.id}`;
  const [visit, setVisit] = useState("");
  const [ended, setEnded] = useState(false);
  useEffect(() => {
    if (preview) return;
    let v = sessionStorage.getItem(visitKey);
    if (!v) {
      v = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : uid() + uid();
      sessionStorage.setItem(visitKey, v);
    }
    // Read this page's visit once (browser-only storage).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setVisit(v);
    if (sessionStorage.getItem(closedKey) === v) setEnded(true);
  }, [preview, visitKey, closedKey]);
  const endVisit = () => {
    if (preview || demo) return;
    if (visit) sessionStorage.setItem(closedKey, visit);
    setEnded(true);
    setCart([]);
    setCheckout(false);
    setTrackOpen(false);
    setPlaced(null);
    // Take the table out of this page's address, so this page can't be reused for the table.
    const url = new URL(window.location.href);
    url.searchParams.delete("table");
    window.history.replaceState(null, "", url.pathname + url.search);
  };
  // Visit finished → Thank you. Only once the SHOP has confirmed payment (not just
  // the customer tapping "I've paid"), and the food was served or the bill asked for.
  const visitDone =
    tracker.orders.length > 0 &&
    tracker.orders.every((o) => o.status === "cancelled" || (o.payment_status === "paid" && (o.status === "served" || !!o.bill_requested_at)));
  useEffect(() => {
    // Only the page that placed the orders ends (a fresh scan in a new page stays open).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!kiosk && visitDone && !ended && visit && sessionStorage.getItem(orderedKey) === visit) endVisit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visitDone, visit]);

  // Menu timings: categories served only at certain times are hidden outside them.
  const visibleItems = items.filter((i) => (i.available || preview) && (preview || catOpen(ss, i.category_id)));
  const happy = happyNow(ss);
  const cats = categories.filter((c) => visibleItems.some((i) => i.category_id === c.id));
  const uncategorised = visibleItems.filter((i) => !i.category_id);
  const allGroups = [
    ...cats.map((c) => ({ id: c.id, name: c.name, items: visibleItems.filter((i) => i.category_id === c.id) })),
    ...(uncategorised.length ? [{ id: "other", name: "More", items: uncategorised }] : []),
  ];
  const groups = allGroups.filter((g) => activeCat === "all" || g.id === activeCat);
  // Category slides: pages of the menu book. Every page holds the same number
  // of dishes; small categories share a page, big ones continue on the next.
  const perPage = d.perPage ?? 12;
  type Chunk = { g: (typeof allGroups)[number]; items: Item[]; cont: boolean };
  const pages: Chunk[][] = [];
  {
    let cur: Chunk[] = [];
    let n = 0;
    for (const g of allGroups) {
      let i = 0;
      while (i < g.items.length) {
        // A category title takes about as much room as one dish, so a page with
        // more categories holds slightly fewer dishes. Keeps pages the same height.
        if (cur.length) n += 1;
        if (n >= perPage - 1) {
          if (cur.length) pages.push(cur);
          cur = [];
          n = 0;
        }
        const take = g.items.slice(i, i + (perPage - n));
        cur.push({ g, items: take, cont: i > 0 });
        n += take.length;
        i += take.length;
      }
    }
    if (cur.length) pages.push(cur);
  }
  const pageOf = (catId: string) => Math.max(0, pages.findIndex((pg) => pg.some((c) => c.g.id === catId)));
  const pageName = (pg: Chunk[] | undefined) => (pg ? pg[0].g.name + (pg.length > 1 ? ` +${pg.length - 1}` : "") : "");
  // Full pages all hold the same number of dishes, so they're naturally about the
  // same height (no forced padding = no empty space). Only the last, shorter page
  // is given the height of a full page so the book doesn't suddenly shrink.
  const pageSig = [d.menuStyle, d.cardSize, d.columns, perPage, d.showDesc, d.showImages].join("-");
  const [pageH, setPageH] = useState({ sig: "", h: 0 });
  /** Remember the height of a full page's contents (measured, not the padded box). */
  const measurePage = (el: HTMLDivElement | null) => {
    if (!el || (slideIdx === pages.length - 1 && pages.length > 1)) return;
    const h = el.offsetHeight;
    if (pageH.sig !== pageSig || Math.abs(h - pageH.h) > 2) setPageH({ sig: pageSig, h });
  };
  const [detail, setDetail] = useState<Item | null>(null);
  const [slide, setSlide] = useState({ i: 0, dir: 1 });
  const slideIdx = Math.min(slide.i, Math.max(0, pages.length - 1));
  const [turned, setTurned] = useState(false);
  const goSlide = (i: number) => {
    if (i < 0 || i >= pages.length) return;
    setSlide({ i, dir: i > slideIdx ? 1 : -1 });
    setTurned(true);
    document.getElementById(`chip-${store.id}-${pages[i][0].g.id}`)?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
    const book = document.getElementById(`book-${store.id}`);
    if (book && book.getBoundingClientRect().top < 0) book.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  /** Open the page with this category, then scroll to it on the page. */
  const goToCat = (catId: string) => {
    const k = pageOf(catId);
    if (k !== slideIdx) goSlide(k);
    setTimeout(() => document.getElementById(`pgcat-${store.id}-${catId}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), k !== slideIdx ? 700 : 0);
  };
  // Folding categories: which are open (first one by default).
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [catSheet, setCatSheet] = useState(false);
  const [jumped, setJumped] = useState<string | null>(null);
  const isOpen = (id: string, k: number) => open[id] ?? k === 0;

  const count = cart.reduce((s, l) => s + l.qty, 0);
  const orderType: OrderType = tableLabel ? "dine_in" : type;
  const sum = storeBill(store, cart, { type: orderType });
  const typeChoices: { id: OrderType; label: string }[] = tableLabel ? [] : [
    { id: "dine_in" as OrderType, label: "Eat here" },
    ...(ss.takeaway ? [{ id: "takeaway" as OrderType, label: "Takeaway" }] : []),
    ...(ss.delivery ? [{ id: "delivery" as OrderType, label: "Delivery" }] : []),
  ];
  /** Items with extras or sold by weight open the full picker. */
  const fancy = (it: Item) => (it.addons ?? []).some((g) => g.options?.length) || isLoose(it.unit);
  // Orders only while the store is active and has a paid plan.
  const canOrder = store.status === "active" && (demo || activePlan(store) !== "free");

  /** Add or remove one of an item (in a given size, if it has sizes). */
  function addToCart(it: Item, delta: number, v?: Variant | null) {
    const line = lineFor(it, v, [], ss);
    const key = lineKey(line);
    setCart((c) => {
      const ex = c.find((l) => lineKey(l) === key);
      if (!ex) return delta > 0 ? [...c, line] : c;
      return c.map((l) => (lineKey(l) === key ? { ...l, qty: l.qty + delta } : l)).filter((l) => l.qty > 0);
    });
  }
  /** ADD / + on the menu card: items with 2+ sizes open the size picker. */
  function tapAdd(it: Item) {
    const sizes = variantsOf(it);
    if (fancy(it)) setPick(it);
    else if (sizes.length > 1) setSizeFor(it);
    else addToCart(it, 1, sizes[0]);
  }
  const qtyOf = (id: string) => cart.filter((l) => l.item_id === id).reduce((n, l) => n + l.qty, 0);
  const qtyOfSize = (id: string, size: string) => cart.find((l) => l.item_id === id && l.variant === size)?.qty ?? 0;
  const changeLine = (l: Line, delta: number) =>
    setCart((c) => c.map((x) => (lineKey(x) === lineKey(l) ? { ...x, qty: x.qty + delta } : x)).filter((x) => x.qty > 0));

  async function submit() {
    if (preview) return;
    setError("");
    if (orderType === "delivery") {
      if (!address.trim()) return setError("Please add your delivery address.");
      if (form.phone.replace(/\D/g, "").length < 10) return setError("Please add your mobile number for delivery.");
      if (ss.minDelivery && sum.subtotal < ss.minDelivery) return setError(`Minimum order for delivery is ${inr(ss.minDelivery)}.`);
    }
    setPlacing(true);
    try {
      const tracked = { table_label: tableLabel, lines: cart, subtotal: sum.subtotal, tax: sum.tax, total: sum.total, order_type: orderType, status: "new" as const, payment_status: "unpaid" as const, created_at: new Date().toISOString() };
      if (demo) {
        await new Promise((r) => setTimeout(r, 700));
        const number = demoOrderNumber();
        tracker.add({ ...tracked, id: uid(), number });
        setPlaced(number);
        setCart([]);
        return;
      }
      const res = await placeOrder({ storeId: store.id, tableLabel, customerName: form.name, customerPhone: form.phone, note: form.note, lines: cart, visit: kiosk ? undefined : visit || undefined, orderType, address: orderType === "delivery" ? address.trim() : "" });
      if (res.id && !kiosk) tracker.add({ ...tracked, id: res.id, number: res.number });
      if (visit && !kiosk) sessionStorage.setItem(orderedKey, visit);
      setLastOrder(res.id);
      setPlaced(res.number);
      setCart([]);
      if (kiosk) {
        setForm({ name: "", phone: "", note: "" });
        setTimeout(() => { setPlaced(null); setCheckout(false); }, 10_000);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Could not place order";
      if (msg === VISIT_ENDED) endVisit();
      else setError(msg);
    } finally {
      setPlacing(false);
    }
  }

  function closeSheet() {
    setCheckout(false);
    setPlaced(null);
    setTrackOpen(false);
    if (tracker.allDone) tracker.clearDone();
  }

  const latest = tracker.orders[0];
  const STATUS_SHORT = { new: "Order received", preparing: "Being prepared", ready: "Ready!", served: "Served", cancelled: "Cancelled" } as const;

  const style = { "--p": d.primary, "--a": d.accent, background: t.bg, color: t.text } as CSSProperties;
  const gradient = `linear-gradient(120deg, ${d.primary}, ${d.accent})`;
  const look = lookOf(d);
  const wide = !preview;
  const COLS = { 1: "grid-cols-1", 2: "grid-cols-2", 3: "grid-cols-3" } as const;
  const WIDE_COLS = { 1: "md:grid-cols-2", 2: "md:grid-cols-3", 3: "md:grid-cols-4" } as const;
  const gridCls = cn(
    COLS[look.columns],
    wide && WIDE_COLS[look.columns],
    look.menuStyle === "strip" ? "gap-0" : look.size === "sm" || look.columns === 3 ? "gap-2" : look.size === "lg" ? "gap-5" : "gap-3",
    look.imageShape === "circle" && (look.menuStyle === "grid" || look.menuStyle === "showcase") && "gap-y-4",
  );
  const priceColor = t.dark ? (d.accent === "#9333ea" ? "#d8b4fe" : d.accent) : d.accent;
  const logoCls = cn(
    d.logoSize === "xl" ? "size-28" : d.logoSize === "lg" ? "size-20" : "size-16",
    d.logoShape === "circle" ? "rounded-full" : d.logoShape === "square" ? "rounded-md" : "rounded-2xl",
  );
  const center = d.heroAlign === "center";

  const renderCard = (it: Item, i: number) => {
    const q = qtyOf(it.id);
    const multi = variantsOf(it).length > 1 || fancy(it);
    const strip = look.menuStyle === "strip";
    const btn = strip ? "rounded-lg px-2 py-1 text-[10px]" : look.size === "sm" ? "rounded-lg px-2.5 py-1 text-[11px]" : "rounded-xl px-3.5 py-1.5 text-xs";
    const action = !it.available ? (
      <span className="text-xs font-semibold" style={{ color: t.muted }}>Sold out</span>
    ) : canOrder && q === 0 ? (
      <motion.button
        whileTap={{ scale: 0.85 }}
        onClick={() => tapAdd(it)}
        className={cn("font-bold", strip ? "min-w-12" : "text-white shadow-md", btn)}
        style={strip ? { color: priceColor, boxShadow: `inset 0 0 0 1.5px ${d.primary}`, background: t.surface } : { background: gradient, transform: "translateZ(40px)" }}
        data-testid="add-item"
      >
        ADD{multi && <span className="ml-0.5 font-semibold opacity-80">+</span>}
      </motion.button>
    ) : canOrder && multi ? (
      <motion.button whileTap={{ scale: 0.9 }} onClick={() => (fancy(it) ? setPick(it) : setSizeFor(it))} className={cn("flex items-center gap-1.5 font-bold text-white shadow-md", btn)} style={{ background: gradient }}>
        {q} added <Plus className="size-3.5" />
      </motion.button>
    ) : canOrder ? (
      <div className={cn("flex items-center rounded-xl px-1 py-0.5 text-white", strip ? "gap-0.5" : "gap-2")} style={{ background: gradient }}>
        <button className={strip ? "p-0.5" : "p-1"} onClick={() => addToCart(it, -1, variantsOf(it)[0])} aria-label="Remove one"><Minus className={strip ? "size-3" : "size-3.5"} /></button>
        <motion.span key={q} initial={{ scale: 1.5 }} animate={{ scale: 1 }} className={cn("w-4 text-center font-bold", strip ? "text-xs" : "text-sm")}>{q}</motion.span>
        <button className={strip ? "p-0.5" : "p-1"} onClick={() => addToCart(it, 1, variantsOf(it)[0])} aria-label="Add one"><Plus className={strip ? "size-3" : "size-3.5"} /></button>
      </div>
    ) : null;
    return (
      <MenuItemCard
        key={it.id}
        it={it}
        index={i}
        photo={itemPhoto(it)}
        emoji={itemEmoji(it.name)}
        price={d.showPrices ? priceNode(it) : <span />}
        showVeg={d.showVeg !== false}
        showDesc={d.showDesc !== false}
        onOpen={() => setDetail(it)}
        action={action}
        look={look}
        t={t}
        primary={d.primary}
        fontClass={FONT[d.font]}
        root={preview ? scrollRef : undefined}
        showImages={d.showImages}
      />
    );
  };

  const priceNode = (it: Item) => {
    const sizes = variantsOf(it);
    const from = sizes.length > 1;
    const amount = from ? Math.min(...sizes.map((v) => v.price)) : (sizes[0]?.price ?? it.price);
    return (
      <span className={cn("font-bold", look.size === "sm" && "text-[13px]")} style={{ color: priceColor }}>
        {from && <span className="text-[0.7em] font-medium opacity-75">from </span>}
        {inr(amount)}
      </span>
    );
  };

  /* ---- Category picker: chips · dropdown · grid ---- */
  const picker = d.catPicker ?? "chips";
  // With dropdown / grid, "scroll all" shows every category and the picker jumps to it.
  const jumpTo = (id: string) => {
    setJumped(id);
    setCatSheet(false);
    document.getElementById(`sec-${store.id}-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const sheetEl = (current: { id: string; name: string } | undefined, choose: (id: string, k: number) => void) => (
        <AnimatePresence>
            {catSheet && (
              <motion.div className={cn("z-50 flex items-end justify-center sm:items-center", preview ? "absolute inset-0" : "fixed inset-0")} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                <div className="absolute inset-0 bg-black/45 backdrop-blur-sm" onClick={() => setCatSheet(false)} />
                <motion.div
                  initial={{ y: 60 }}
                  animate={{ y: 0 }}
                  exit={{ y: 60 }}
                  className="relative max-h-[80%] w-full max-w-md overflow-y-auto rounded-t-3xl p-5 sm:rounded-3xl"
                  style={{ background: t.surface, color: t.text }}
                  data-testid="cat-sheet"
                >
                  <p className={cn("mb-3 text-lg font-bold", FONT[d.font])}>Categories</p>
                  <div className="grid grid-cols-2 gap-2">
                    {allGroups.map((g, k) => (
                      <button
                        key={g.id}
                        onClick={() => { setCatSheet(false); choose(g.id, k); }}
                        className="flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-semibold"
                        style={current?.id === g.id ? { background: gradient, color: "#fff" } : { background: t.bg, boxShadow: `inset 0 0 0 1px ${t.border}` }}
                      >
                        <span className="min-w-0 truncate">{g.name}</span>
                        <span className="shrink-0 text-xs opacity-70">{g.items.length}</span>
                      </button>
                    ))}
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>
  );
  const pickerBar = (current: { id: string; name: string } | undefined, choose: (id: string, k: number) => void) => {
    if (picker === "dropdown") {
      return (
        <>
        <div className="sticky top-0 z-10 -mx-4 mb-4 px-4 py-3" style={{ background: t.bg }}>
          <button
            onClick={() => setCatSheet(true)}
            className="flex w-full items-center gap-2 rounded-2xl px-4 py-3 text-left font-bold shadow-sm"
            style={{ background: t.surface, boxShadow: `0 0 0 1px ${t.border}, 0 8px 20px -14px ${d.primary}66` }}
            data-testid="cat-dropdown"
          >
            <span className="grid size-7 place-items-center rounded-lg text-white" style={{ background: gradient }}>☰</span>
            <span className={cn("min-w-0 flex-1 truncate", FONT[d.font])}>{current?.name ?? "Categories"}</span>
            <span className="text-xs font-semibold" style={{ color: t.muted }}>{allGroups.length} categories</span>
            <ChevronDown className="size-4" style={{ color: t.muted }} />
          </button>
        </div>
        {sheetEl(current, choose)}
        </>
      );
    }
    if (picker === "grid") {
      return (
        <div className="mb-5 flex flex-wrap gap-2" data-testid="cat-grid">
          {allGroups.map((g, k) => (
            <button
              key={g.id}
              onClick={() => choose(g.id, k)}
              className="rounded-full px-3 py-1.5 text-xs font-semibold"
              style={current?.id === g.id ? { background: gradient, color: "#fff" } : { background: t.surface, boxShadow: `inset 0 0 0 1px ${t.border}` }}
            >
              {g.name} <span className="opacity-60">{g.items.length}</span>
            </button>
          ))}
        </div>
      );
    }
    return null;
  };
  const nextLink = (k: number, go: () => void) =>
    k < allGroups.length - 1 ? (
      <button onClick={go} className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-semibold" style={{ background: t.surface, boxShadow: `inset 0 0 0 1px ${t.border}`, color: priceColor }} data-testid="next-section">
        Next: {allGroups[k + 1].name} <ChevronRight className="size-4" />
      </button>
    ) : null;

  const chip = (c: { id: string; name: string }, on: boolean, onClick: () => void, n?: number) => (
    <button
      key={c.id}
      id={`chip-${store.id}-${c.id}`}
      onClick={onClick}
      className={cn("relative shrink-0 whitespace-nowrap px-3 pb-3 pt-3 text-[13px] transition-colors", on ? "font-bold" : "font-semibold")}
      style={{ color: on ? t.text : t.muted }}
      data-testid="cat-tab"
    >
      {c.name}
      {n !== undefined && <span className="ml-1 align-top text-[10px] font-medium" style={{ color: t.muted }}>{n}</span>}
      {on && <motion.span layoutId={`tab-${store.id}-${preview}`} className="absolute inset-x-2.5 bottom-0 h-[3px] rounded-t-full" style={{ background: gradient }} />}
    </button>
  );
  /** Sticky category tabs with soft edges and a ☰ button listing every category. */
  const chipBar = (children: React.ReactNode, current?: { id: string; name: string }, choose?: (id: string, k: number) => void) => (
    <>
      <div className="sticky top-0 z-10 -mx-4 mb-4 flex items-stretch border-b shadow-[0_6px_16px_-14px_rgba(0,0,0,.35)]" style={{ background: t.bg, borderColor: t.border }} data-testid="cat-chips">
        <div className="flex min-w-0 flex-1 overflow-x-auto px-2 scrollbar-none" style={{ maskImage: "linear-gradient(90deg, transparent 0, #000 14px, #000 calc(100% - 28px), transparent 100%)", WebkitMaskImage: "linear-gradient(90deg, transparent 0, #000 14px, #000 calc(100% - 28px), transparent 100%)" }}>
          {children}
        </div>
        {choose && (
          <button onClick={() => setCatSheet(true)} className="flex shrink-0 items-center gap-1 border-l px-3 text-xs font-bold" style={{ borderColor: t.border, color: t.text }} aria-label="All categories" data-testid="cat-all">
            <List className="size-4" />
          </button>
        )}
      </div>
      {choose && sheetEl(current, choose)}
    </>
  );
  const heading = (g: { name: string; items: Item[] }) => (
    <h2 className={cn("mb-3 flex items-baseline gap-2 text-xl font-bold", FONT[d.font])}>
      {g.name}
      <span className="text-sm font-semibold" style={{ color: t.muted }}>{g.items.length}</span>
    </h2>
  );
  const empty = <p className="py-16 text-center" style={{ color: t.muted }}>The menu is being prepared. Check back soon!</p>;
  const ROW_W = { sm: "w-32", md: "w-40", lg: "w-52" } as const;

  let menuBody: React.ReactNode;
  if (allGroups.length === 0) {
    menuBody = empty;
  } else if (look.catNav === "slides") {
    const pg = pages[slideIdx];
    const nextPg = pages[slideIdx + 1];
    const prevPg = pages[slideIdx - 1];
    menuBody = (
      <>
        {picker === "chips"
          ? chipBar(allGroups.map((c) => chip(c, pg.some((x) => x.g.id === c.id), () => goToCat(c.id), c.items.length)), pg[0].g, (id) => goToCat(id))
          : pickerBar(pg[0].g, (id) => goToCat(id))}
        <div id={`book-${store.id}`} className="relative scroll-mt-20 pr-3" style={{ perspective: 1600 }} data-testid="cat-slides">
          {/* Edges of the next pages, stacked like a book */}
          {[2, 1].map((n) =>
            slideIdx + n < pages.length ? (
              <div
                key={n}
                aria-hidden
                className="absolute inset-y-0 rounded-2xl"
                style={{ left: n * 5, right: 12 - n * 5, top: n * 4, bottom: n * 4, background: t.surface, boxShadow: `0 0 0 1px ${t.border}, 0 6px 16px -10px rgba(0,0,0,.25)`, zIndex: 0 }}
              />
            ) : null,
          )}
          {/* Bookmark tab with the next category, peeking out on the right */}
          {nextPg && (
            <button
              onClick={() => goSlide(slideIdx + 1)}
              className="absolute -right-1 top-6 z-20 flex max-h-40 items-center rounded-l-lg rounded-r-md px-1 py-2 text-[10px] font-bold text-white shadow-lg"
              style={{ background: gradient, writingMode: "vertical-rl" }}
              aria-label={`Next page: ${nextPg[0].g.name}`}
            >
              <span className="truncate">{nextPg[0].g.name}</span>
            </button>
          )}
          <AnimatePresence mode="popLayout" initial={false} custom={slide.dir}>
            <motion.div
              key={`p${slideIdx}-${pageSig}`}
              custom={slide.dir}
              variants={{
                enter: (dir: number) => (dir > 0 ? { opacity: 0.5, scale: 0.97, rotateY: 0, zIndex: 1 } : { rotateY: -105, opacity: 1, scale: 1, zIndex: 3 }),
                center: { rotateY: 0, opacity: 1, scale: 1, zIndex: 2, transition: { duration: 0.65, ease: [0.25, 0.8, 0.3, 1] } },
                exit: (dir: number) =>
                  dir > 0 ? { rotateY: -105, zIndex: 3, transition: { duration: 0.65, ease: [0.45, 0, 0.55, 1] } } : { opacity: 0, scale: 0.97, zIndex: 1, transition: { duration: 0.35 } },
              }}
              initial="enter"
              animate="center"
              exit="exit"
              drag="x"
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={0.18}
              dragDirectionLock
              onDragEnd={(_, info) => {
                if (info.offset.x < -60 || info.velocity.x < -380) goSlide(slideIdx + 1);
                else if (info.offset.x > 60 || info.velocity.x > 380) goSlide(slideIdx - 1);
              }}
              className="relative rounded-2xl p-3 pb-10"
              style={{
                transformOrigin: "left center",
                backfaceVisibility: "hidden",
                touchAction: "pan-y",
                background: t.surface,
                boxShadow: `0 0 0 1px ${t.border}, 0 18px 40px -20px rgba(0,0,0,.35)`,
                // Only the last, shorter page is held at the height of a full page
                minHeight: pageH.sig === pageSig && pageH.h && slideIdx === pages.length - 1 && pages.length > 1 ? pageH.h + 52 : undefined,
              }}
              data-testid="book-page"
            >
              {/* Spine shading on the left edge */}
              <span aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-5 rounded-l-2xl" style={{ background: "linear-gradient(90deg, rgba(0,0,0,.10), transparent)" }} />
              <div ref={measurePage}>
              <div className="mb-1 flex items-center justify-between text-[11px] font-semibold" style={{ color: t.muted }}>
                <span>Page {slideIdx + 1} of {pages.length}</span>
                {nextPg && <span className="truncate pl-2">Next: {pageName(nextPg)} →</span>}
              </div>
              {pg.map((x, j) => (
                <div key={x.g.id} data-chunk id={x.cont ? undefined : `pgcat-${store.id}-${x.g.id}`} className={cn("scroll-mt-16", j > 0 && (look.menuStyle === "strip" ? "mt-4" : "mt-4 border-t pt-3"))} style={{ borderColor: t.border }}>
                  <h2 className={cn("mb-2 flex items-baseline gap-2 text-lg font-bold", FONT[d.font])}>
                    {x.g.name}
                    <span className="text-xs font-semibold" style={{ color: t.muted }}>{x.cont ? "(continued)" : x.g.items.length}</span>
                  </h2>
                  <div className={cn("grid", gridCls)}>{x.items.map(renderCard)}</div>
                </div>
              ))}
              </div>
              {/* Turned-up corner: tap to turn the page */}
              {nextPg && (
                <button
                  onClick={() => goSlide(slideIdx + 1)}
                  aria-label="Turn page"
                  className="absolute bottom-0 right-0 size-9 rounded-br-2xl"
                  style={{ background: `linear-gradient(315deg, ${t.bg} 45%, ${d.primary}55 50%, ${t.surface} 56%)`, filter: "drop-shadow(-2px -2px 3px rgba(0,0,0,.12))" }}
                />
              )}
            </motion.div>
          </AnimatePresence>
          {/* First-time hint: there are more pages */}
          {!turned && slideIdx === 0 && pages.length > 1 && (
            <motion.button
              onClick={() => goSlide(1)}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, x: [0, -10, 0] }}
              transition={{ opacity: { delay: 0.6 }, x: { repeat: Infinity, duration: 1.4, ease: "easeInOut" } }}
              className="absolute bottom-3 right-6 z-30 flex items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-bold text-white shadow-xl"
              style={{ background: "rgba(15,23,42,.85)" }}
              data-testid="swipe-hint"
            >
              <ChevronLeft className="size-3.5" /> Swipe for {pages[1][0].cont ? "more" : pages[1][0].g.name}
            </motion.button>
          )}
        </div>
        <div className="mt-5 flex items-center justify-between gap-2">
          <button
            onClick={() => goSlide(slideIdx - 1)}
            disabled={slideIdx === 0}
            className="flex min-w-0 items-center gap-1 rounded-full px-3 py-2 text-sm font-semibold disabled:opacity-30"
            style={{ background: t.surface, boxShadow: `inset 0 0 0 1px ${t.border}` }}
          >
            <ChevronLeft className="size-4 shrink-0" /> <span className="truncate">{prevPg ? prevPg[0].g.name : "Start"}</span>
          </button>
          <span className="shrink-0 text-xs font-semibold" style={{ color: t.muted }}>{slideIdx + 1} / {pages.length}</span>
          <button
            onClick={() => goSlide(slideIdx + 1)}
            disabled={!nextPg}
            className="flex min-w-0 items-center gap-1 rounded-full px-3 py-2 text-sm font-bold text-white disabled:opacity-30"
            style={{ background: gradient }}
            data-testid="next-cat"
          >
            <span className="truncate">{nextPg ? nextPg[0].g.name : "End"}</span> <ChevronRight className="size-4 shrink-0" />
          </button>
        </div>
      </>
    );
  } else if (look.catNav === "accordion") {
    menuBody = (
      <div className="space-y-2.5" data-testid="cat-accordion">
        {allGroups.map((g, k) => {
          const on = isOpen(g.id, k);
          return (
            <div key={g.id} className="overflow-hidden rounded-2xl" style={{ background: t.surface, boxShadow: `0 0 0 1px ${t.border}` }}>
              <button onClick={() => setOpen((o) => ({ ...o, [g.id]: !on }))} className="flex w-full items-center gap-3 px-4 py-3.5 text-left" data-testid="cat-toggle">
                <span className={cn("flex-1 text-lg font-bold", FONT[d.font])}>{g.name}</span>
                <span className="rounded-full px-2 py-0.5 text-xs font-bold text-white" style={{ background: gradient }}>{g.items.length}</span>
                <motion.span animate={{ rotate: on ? 180 : 0 }}><ChevronDown className="size-5" style={{ color: t.muted }} /></motion.span>
              </button>
              <AnimatePresence initial={false}>
                {on && (
                  <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.25 }} className="overflow-hidden">
                    <div className={cn("grid px-3 pb-3", gridCls)} style={{ background: t.bg }}>
                      <div className="col-span-full h-3" />
                      {g.items.map(renderCard)}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          );
        })}
      </div>
    );
  } else if (look.catNav === "rows") {
    menuBody = (
      <>
        {picker === "chips"
          ? chipBar(
              allGroups.map((c) => chip(c, jumped === c.id, () => { setJumped(c.id); document.getElementById(`row-${store.id}-${c.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }); })),
              allGroups.find((g) => g.id === jumped),
              (id) => { setJumped(id); document.getElementById(`row-${store.id}-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }); },
            )
          : pickerBar(allGroups.find((g) => g.id === jumped), (id) => { setJumped(id); document.getElementById(`row-${store.id}-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }); })}
        {allGroups.map((g) => (
          <div key={g.id} id={`row-${store.id}-${g.id}`} className="mb-6 scroll-mt-16" data-testid="cat-row">
            <div className="flex items-center justify-between">
              {heading(g)}
              {g.items.length > 2 && <span className="mb-3 flex items-center text-xs font-semibold" style={{ color: t.muted }}>Swipe <ChevronRight className="size-3.5" /></span>}
            </div>
            <div className={cn("-mx-4 flex snap-x snap-mandatory overflow-x-auto px-4 pb-3 scrollbar-none", look.size === "sm" ? "gap-2" : "gap-3", look.imageShape === "circle" && look.menuStyle !== "classic" && look.menuStyle !== "strip" && "pt-2")}>
              {g.items.map((it, i) => (
                <div key={it.id} className={cn("shrink-0 snap-start", look.menuStyle === "classic" || look.menuStyle === "strip" || look.menuStyle === "compact" ? "w-[80%] max-w-xs" : ROW_W[look.size])}>
                  {renderCard(it, i)}
                </div>
              ))}
            </div>
          </div>
        ))}
      </>
    );
  } else {
    menuBody = (
      <>
        {picker === "chips"
          ? chipBar(
              [{ id: "all", name: "All" }, ...cats, ...(uncategorised.length ? [{ id: "other", name: "More" }] : [])].map((c) => chip(c, activeCat === c.id, () => setActiveCat(c.id))),
              allGroups.find((g) => g.id === activeCat),
              (id) => setActiveCat(id),
            )
          : pickerBar(allGroups.find((g) => g.id === jumped) ?? allGroups[0], (id) => jumpTo(id))}
        {(picker === "chips" ? groups : allGroups).map((g) => {
          const k = allGroups.findIndex((x) => x.id === g.id);
          return (
            <div key={g.id} id={`sec-${store.id}-${g.id}`} className={cn("scroll-mt-20", look.menuStyle === "strip" ? "mb-6" : "mb-8")}>
              {heading(g)}
              <div className={cn("grid", gridCls)}>{g.items.map(renderCard)}</div>
              {picker === "chips" && activeCat !== "all" && nextLink(k, () => setActiveCat(allGroups[k + 1].id))}
              {picker !== "chips" && nextLink(k, () => jumpTo(allGroups[k + 1].id))}
            </div>
          );
        })}
      </>
    );
  }

  const sections: Record<SectionId, React.ReactNode> = {
    hero: (
      <section key="hero" className="relative overflow-hidden">
        <motion.div style={{ y: coverY, background: d.coverImage ? undefined : gradient }} className="absolute inset-0 -bottom-32">
          {d.coverImage && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={d.coverImage} alt="" className="size-full object-cover" />
          )}
          <div className="absolute inset-0 bg-gradient-to-b from-black/10 via-black/20 to-black/50" />
        </motion.div>
        {!d.coverImage && (
          <>
            <motion.div animate={{ y: [0, -14, 0], rotate: [0, 8, 0] }} transition={{ repeat: Infinity, duration: 7 }} className="absolute -right-10 -top-10 size-48 rounded-[3rem] bg-white/15" />
            <motion.div animate={{ y: [0, 12, 0] }} transition={{ repeat: Infinity, duration: 5 }} className="absolute -bottom-12 left-6 size-32 rounded-full bg-white/10" />
          </>
        )}
        <motion.div style={{ opacity: heroOpacity }} className={cn("relative px-6 pb-14 text-white", preview ? "pt-12" : "pt-20")}>
          <div className={cn("mx-auto max-w-3xl", center && "flex flex-col items-center text-center")} style={{ perspective: 600 }}>
            <motion.div
              initial={{ rotateY: -35, opacity: 0, scale: 0.8 }}
              animate={{ rotateY: 0, opacity: 1, scale: 1, y: [0, -6, 0] }}
              transition={{ rotateY: { type: "spring", stiffness: 120, damping: 12 }, opacity: { duration: 0.4 }, scale: { duration: 0.4 }, y: { repeat: Infinity, duration: 4, ease: "easeInOut" } }}
              className="mb-4 w-fit"
              data-testid="store-logo"
            >
              {d.logo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={d.logo} alt="" className={cn("object-cover shadow-[0_18px_30px_-10px_rgba(0,0,0,.5)] ring-4 ring-white/50", logoCls)} />
              ) : (
                <span className={cn("grid place-items-center bg-white/20 font-bold backdrop-blur ring-1 ring-white/40", logoCls, d.logoSize === "xl" ? "text-5xl" : d.logoSize === "lg" ? "text-3xl" : "text-2xl")}>{store.name[0]}</span>
              )}
            </motion.div>
            {tableLabel && <span className="mb-3 inline-block rounded-full bg-white/25 px-3 py-1 text-xs font-bold backdrop-blur">📍 {spotFor(store.business_type).Noun} {tableLabel}</span>}
            <h1 className={cn("text-4xl font-bold leading-tight drop-shadow sm:text-5xl", FONT[d.font])}>{d.heroTitle || store.name}</h1>
            <p className="mt-2 max-w-xl text-white/90">{d.heroSubtitle}</p>
          </div>
        </motion.div>
      </section>
    ),
    menu: (
      <section key="menu" className="mx-auto max-w-3xl px-4 py-6">
        {happy && (
          <p className="mb-4 rounded-2xl px-4 py-3 text-sm font-bold text-white shadow-sm" style={{ background: gradient }} data-testid="happy-banner">
            🎉 {happy.name}: {happy.pct}% off{happy.cats.length ? " selected dishes" : ""} till {fmt(happy.to)}. Prices drop in your cart.
          </p>
        )}
        {menuBody}
      </section>
    ),
    about: (
      <section key="about" className="mx-auto max-w-3xl px-4 py-6">
        <div className="rounded-3xl p-6" style={{ background: t.surface, boxShadow: `0 0 0 1px ${t.border}` }}>
          <h2 className={cn("text-xl font-bold", FONT[d.font])}>About us</h2>
          <p className="mt-2 whitespace-pre-line leading-relaxed" style={{ color: t.muted }}>{d.about}</p>
        </div>
      </section>
    ),
    gallery: (
      <section key="gallery" className="mx-auto max-w-3xl px-4 py-6">
        <h2 className={cn("mb-3 text-xl font-bold", FONT[d.font])}>Gallery</h2>
        <div className="grid grid-cols-3 gap-2">
          {(items.filter((i) => i.image_url).length >= 3 ? items.filter((i) => i.image_url) : items.filter((i) => itemPhoto(i)).length ? items.filter((i) => itemPhoto(i)) : items).slice(0, 6).map((it, i) => (
            <motion.div key={it.id} whileHover={{ scale: 1.04, rotate: i % 2 ? 1.5 : -1.5 }} className="aspect-square overflow-hidden rounded-2xl" style={{ background: `${d.primary}22` }}>
              {itemPhoto(it) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={itemPhoto(it)!} alt={it.name} loading="lazy" className="size-full object-cover" />
              ) : (
                <span className="grid size-full place-items-center text-4xl">{itemEmoji(it.name)}</span>
              )}
            </motion.div>
          ))}
        </div>
      </section>
    ),
    hours: (
      <section key="hours" className="mx-auto max-w-3xl px-4 py-3">
        <div className="flex items-center gap-3 rounded-2xl p-4" style={{ background: t.surface, boxShadow: `0 0 0 1px ${t.border}` }}>
          <span className="grid size-10 place-items-center rounded-xl text-white" style={{ background: gradient }}><Clock className="size-5" /></span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: t.muted }}>Opening hours</p>
            <p className="font-semibold">{d.hours}</p>
          </div>
        </div>
      </section>
    ),
    contact: (
      <section key="contact" className="mx-auto max-w-3xl px-4 py-3 pb-8">
        <div className="grid gap-3 sm:grid-cols-2">
          {store.phone && (
            <a href={`tel:${store.phone}`} className="flex items-center gap-3 rounded-2xl p-4" style={{ background: t.surface, boxShadow: `0 0 0 1px ${t.border}` }}>
              <span className="grid size-10 place-items-center rounded-xl text-white" style={{ background: gradient }}><Phone className="size-5" /></span>
              <span className="font-semibold">{store.phone}</span>
            </a>
          )}
          {store.address && (
            <a href={`https://maps.google.com/?q=${encodeURIComponent(store.address)}`} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-2xl p-4" style={{ background: t.surface, boxShadow: `0 0 0 1px ${t.border}` }}>
              <span className="grid size-10 place-items-center rounded-xl text-white" style={{ background: gradient }}><MapPin className="size-5" /></span>
              <span className="font-semibold">{store.address}</span>
            </a>
          )}
        </div>
      </section>
    ),
  };

  // Finished visit: only the Thank you page (no menu, no ordering).
  if (ended) {
    return (
      <div style={style} className="grid min-h-screen place-items-center px-6 py-12 text-center" data-testid="visit-ended">
        <motion.div initial={{ opacity: 0, y: 20, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: "spring", stiffness: 160, damping: 18 }} className="w-full max-w-sm">
          {d.logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={d.logo} alt="" className="mx-auto size-20 rounded-full object-cover shadow-xl" />
          ) : (
            <span className="mx-auto grid size-20 place-items-center rounded-full text-3xl font-bold text-white shadow-xl" style={{ background: gradient }}>{store.name[0]}</span>
          )}
          <motion.div initial={{ scale: 0 }} animate={{ scale: [0, 1.2, 1] }} transition={{ delay: 0.3, duration: 0.6 }} className="mx-auto -mt-4 grid size-10 place-items-center rounded-full bg-white shadow-lg">
            <Heart className="size-5 fill-current" style={{ color: d.accent }} />
          </motion.div>
          <h1 className={cn("mt-5 text-3xl font-bold", FONT[d.font])}>Thank you!</h1>
          <p className="mt-2 text-base" style={{ color: t.muted }}>We hope you enjoyed your visit to <b style={{ color: t.text }}>{store.name}</b>. Your bill is settled.</p>
          <div className="mt-6 rounded-2xl p-4 text-sm" style={{ background: t.surface, boxShadow: `0 0 0 1px ${t.border}` }}>
            <QrCode className="mx-auto size-7" style={{ color: d.primary }} />
            <p className="mt-2 font-semibold">Want to order again?</p>
            <p className="mt-0.5" style={{ color: t.muted }}>Please scan the QR code on your table.</p>
          </div>
          {ss.feedback && <FeedbackBox store={store} theme={t} gradient={gradient} orderId={tracker.orders[0]?.id ?? lastOrder} />}
          <p className="mt-6 text-xs" style={{ color: t.muted }}>You can close this page now.</p>
        </motion.div>
      </div>
    );
  }

  return (
    <div ref={scrollRef} style={style} className={cn("relative", preview ? "h-full overflow-y-auto scrollbar-none" : "min-h-screen")}>
      {!canOrder && <div className="bg-red-500 px-4 py-2 text-center text-sm font-semibold text-white">This store is not taking orders right now.</div>}
      {d.sections.filter((s) => s.enabled).map((s) => sections[s.id])}
      <footer className="px-4 pb-28 pt-4 text-center text-xs" style={{ color: t.muted }}>
        Powered by <b>ZappShop</b> ⚡
      </footer>

      <AnimatePresence>
        {tracker.readyAlert !== null && (
          <motion.button
            initial={{ y: -80 }}
            animate={{ y: 0 }}
            exit={{ y: -80 }}
            onClick={() => { tracker.dismissReady(); setTrackOpen(true); }}
            className={cn("inset-x-0 top-0 z-40 flex items-center justify-center gap-2 py-3 text-sm font-bold text-white shadow-lg", preview ? "absolute" : "fixed")}
            style={{ background: gradient }}
          >
            <BellRing className="size-4" /> Order #{tracker.readyAlert} is ready! Tap to view
          </motion.button>
        )}
      </AnimatePresence>

      {!kiosk && tableLabel && ss.callWaiter && canOrder && !preview && <CallWaiter store={store} table={tableLabel} theme={t} gradient={gradient} raised={count > 0} />}
      {ss.reservations && !tableLabel && !kiosk && !preview && (
        <button onClick={() => setBooking(true)} className={cn("fixed left-4 z-20 rounded-full px-3.5 py-2.5 text-sm font-bold shadow-xl", count > 0 ? "bottom-24" : "bottom-4")} style={{ background: t.surface, color: t.text, boxShadow: `0 0 0 1px ${t.border}, 0 10px 30px -10px rgba(0,0,0,.35)` }} data-testid="book-open">
          📅 {store.business_type === "salon" ? "Book appointment" : "Book a table"}
        </button>
      )}
      <BookTable store={store} theme={t} gradient={gradient} open={booking} onClose={() => setBooking(false)} services={store.business_type === "salon" ? items.filter((i) => i.available).map((i) => ({ name: i.name, price: i.price })) : []} />
      <ItemPicker item={pick} onClose={() => setPick(null)} onAdd={(l) => setCart((c) => { const k = lineKey(l); const ex = c.find((x) => lineKey(x) === k && x.price === l.price); return ex ? c.map((x) => (x === ex ? { ...x, qty: Math.round((x.qty + l.qty) * 1000) / 1000 } : x)) : [...c, l]; })} accent={d.primary} settings={ss} />
      {!kiosk && tracker.orders.length > 0 && !checkout && placed === null && !trackOpen && (
        <div className={cn("sticky z-20 mx-auto max-w-3xl px-4", count > 0 ? "bottom-24" : "bottom-4")}>
          <motion.button
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            onClick={() => setTrackOpen(true)}
            className="ml-auto flex items-center gap-2 rounded-full py-2 pl-2 pr-4 text-sm font-bold shadow-xl"
            style={{ background: t.surface, color: t.text, boxShadow: `0 0 0 1px ${t.border}, 0 10px 30px -10px rgba(0,0,0,.35)` }}
            data-testid="track-pill"
          >
            <span className="grid size-8 place-items-center rounded-full text-white" style={{ background: gradient }}>
              <ChefHat className="size-4" />
            </span>
            {tracker.allDone ? "All done · thank you!" : tracker.due > 0 && tracker.orders.some((o) => o.status === "served" && o.payment_status === "unpaid") ? `Bill ${inr(tracker.due)} · Pay now` : `#${latest.number} · ${STATUS_SHORT[latest.status]}`}
            {tracker.active.length > 1 && <span className="text-xs font-semibold" style={{ color: t.muted }}>+{tracker.active.length - 1} more</span>}
          </motion.button>
        </div>
      )}

      <AnimatePresence>
        {count > 0 && (
          <motion.div initial={{ y: 100, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 100, opacity: 0 }} className="sticky bottom-4 z-20 mx-auto max-w-3xl px-4">
            <button onClick={() => setCheckout(true)} className="flex w-full items-center justify-between rounded-2xl px-5 py-4 text-white shadow-2xl" style={{ background: "#1e293b" }}>
              <span className="flex items-center gap-2 text-sm font-semibold">
                <ShoppingBag className="size-5" /> {count} item{count > 1 ? "s" : ""} · {inr(sum.total)}
              </span>
              <span className="rounded-xl px-3 py-1.5 text-sm font-bold" style={{ background: gradient }}>View cart →</span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {(checkout || placed !== null || trackOpen) && (
          <motion.div className={cn("z-50 flex items-end justify-center sm:items-center", preview ? "absolute inset-0" : "fixed inset-0")} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={closeSheet} />
            <motion.div initial={{ y: 80 }} animate={{ y: 0 }} exit={{ y: 80 }} transition={{ type: "spring", stiffness: 300, damping: 30 }} className="relative max-h-[90%] w-full max-w-md overflow-y-auto rounded-t-3xl p-6 sm:rounded-3xl" style={{ background: t.surface, color: t.text }}>
              <button className="absolute right-4 top-4 rounded-full p-1.5" style={{ color: t.muted }} onClick={closeSheet} aria-label="Close"><X className="size-5" /></button>
              {placed !== null ? (
                <div className="py-6 text-center">
                  <motion.div initial={{ scale: 0, rotate: -90 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 200, damping: 12 }}>
                    <CheckCircle2 className="mx-auto size-20" style={{ color: d.primary }} />
                  </motion.div>
                  <h3 className={cn("mt-4 text-2xl font-bold", FONT[d.font])}>Order placed!</h3>
                  <p className="mt-1" style={{ color: t.muted }}>Your order number is</p>
                  <p className="mt-2 text-5xl font-bold" style={{ color: d.accent }}>#{placed}</p>
                  <p className="mt-4 text-sm" style={{ color: t.muted }}>We’ve sent it to the kitchen. Track it live below ✨</p>
                  {kiosk && <p className="mt-3 text-sm font-semibold">Please pay at the counter and collect when your number is called.</p>}
                  {!kiosk && tracker.orders.length > 0 && (
                    <div className="mt-5 text-left">
                      <TrackerList store={store} orders={tracker.orders} allDone={tracker.allDone} due={tracker.due} onClaim={tracker.claim} onAskBill={tracker.askBill} onOrderMore={closeSheet} theme={t} primary={d.primary} accent={d.accent} />
                    </div>
                  )}
                </div>
              ) : trackOpen ? (
                <>
                  <h3 className={cn("mb-4 text-xl font-bold", FONT[d.font])}>Your orders{tableLabel ? ` · ${spotFor(store.business_type).Noun} ${tableLabel}` : ""}</h3>
                  {ss.onlinePay && !demo && tracker.due > 0 && <PayOnline storeId={store.id} orderIds={tracker.orders.filter((o) => o.status !== "cancelled" && o.payment_status !== "paid").map((o) => o.id)} amount={tracker.due} gradient={gradient} />}
                  <TrackerList store={store} orders={tracker.orders} allDone={tracker.allDone} due={tracker.due} onClaim={tracker.claim} onAskBill={tracker.askBill} onOrderMore={closeSheet} theme={t} primary={d.primary} accent={d.accent} />
                </>
              ) : (
                <>
                  <h3 className={cn("text-xl font-bold", FONT[d.font])}>Your order{tableLabel ? ` · ${spotFor(store.business_type).Noun} ${tableLabel}` : ""}</h3>
                  <div className="mt-4 space-y-2">
                    {cart.map((l) => (
                      <div key={lineKey(l)} className="flex items-center justify-between gap-2 text-sm">
                        <span className="min-w-0 flex-1">{l.name}{l.addons?.length ? <span className="block text-xs" style={{ color: t.muted }}>+ {l.addons.map((a) => a.name).join(", ")}</span> : null}{l.note ? <span className="block text-xs" style={{ color: t.muted }}>“{l.note}”</span> : null}</span>
                        <span className="flex items-center gap-1 rounded-lg px-1" style={{ boxShadow: `inset 0 0 0 1px ${t.border}` }}>
                          <button className="p-1" onClick={() => changeLine(l, -1)} aria-label="Remove one"><Minus className="size-3" /></button>
                          <b className="min-w-4 text-center">{l.unit && l.unit !== "pcs" ? `${l.qty}${l.unit}` : l.qty}</b>
                          <button className="p-1" onClick={() => changeLine(l, 1)} aria-label="Add one"><Plus className="size-3" /></button>
                        </span>
                        <span className="w-16 text-right font-semibold">{inr(l.price * l.qty)}</span>
                      </div>
                    ))}
                  </div>
                  <div className="my-4 space-y-1 border-t pt-3 text-sm" style={{ borderColor: t.border }}>
                    <div className="flex justify-between" style={{ color: t.muted }}><span>Subtotal</span><span>{inr(sum.subtotal)}</span></div>
                    {sum.service_charge > 0 && <div className="flex justify-between" style={{ color: t.muted }}><span>Service charge</span><span>{inr(sum.service_charge)}</span></div>}
                    {sum.packaging > 0 && <div className="flex justify-between" style={{ color: t.muted }}><span>Packaging</span><span>{inr(sum.packaging)}</span></div>}
                    {sum.delivery_charge > 0 && <div className="flex justify-between" style={{ color: t.muted }}><span>Delivery</span><span>{inr(sum.delivery_charge)}</span></div>}
                    {sum.tax > 0 && <div className="flex justify-between" style={{ color: t.muted }}><span>GST{ss.taxInclusive ? " (included)" : ""}</span><span>{inr(sum.tax)}</span></div>}
                    {sum.round_off !== 0 && <div className="flex justify-between" style={{ color: t.muted }}><span>Round off</span><span>{inr(sum.round_off)}</span></div>}
                    <div className="flex justify-between text-lg font-bold"><span>Total</span><span>{inr(sum.total)}</span></div>
                  </div>
                  {typeChoices.length > 1 && (
                    <div className="mb-3 grid gap-1 rounded-xl p-1" style={{ background: t.bg, gridTemplateColumns: `repeat(${typeChoices.length}, 1fr)` }} data-testid="site-order-type">
                      {typeChoices.map((c) => (
                        <button key={c.id} onClick={() => setType(c.id)} className="rounded-lg py-2 text-sm font-bold" style={type === c.id ? { background: gradient, color: "#fff" } : { color: t.muted }} data-testid={`site-type-${c.id}`}>{c.label}</button>
                      ))}
                    </div>
                  )}
                  {orderType === "delivery" && (
                    <textarea rows={2} value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Full delivery address" className="mb-2 w-full rounded-xl px-3.5 py-2.5 text-sm outline-none" style={{ background: t.bg, color: t.text, boxShadow: `inset 0 0 0 1px ${t.border}` }} data-testid="site-address" />
                  )}
                  {orderType === "delivery" && !!ss.minDelivery && sum.subtotal < ss.minDelivery && <p className="mb-2 text-xs" style={{ color: t.muted }}>Minimum order for delivery: {inr(ss.minDelivery)}</p>}
                  <div className="space-y-2">
                    {(["name", "phone", "note"] as const).map((k) => (
                      <input
                        key={k}
                        value={form[k]}
                        onChange={(e) => setForm({ ...form, [k]: e.target.value })}
                        placeholder={k === "name" ? (orderType === "dine_in" ? "Your name (optional)" : "Your name") : k === "phone" ? (orderType === "delivery" ? "Mobile number (needed)" : "Phone / WhatsApp (optional)") : "Any special request?"}
                        className="w-full rounded-xl px-3.5 py-2.5 text-sm outline-none"
                        style={{ background: t.bg, color: t.text, boxShadow: `inset 0 0 0 1px ${t.border}` }}
                      />
                    ))}
                  </div>
                  {error && <p className="mt-3 text-sm text-red-500">{error}</p>}
                  <button
                    disabled={placing || preview}
                    onClick={submit}
                    className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 font-bold text-white shadow-lg disabled:opacity-60"
                    style={{ background: gradient }}
                  >
                    {placing && <Loader2 className="size-4 animate-spin" />}
                    {preview ? "Ordering is off in preview" : `Place order · ${inr(sum.total)}`}
                  </button>
                </>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {detail && (
          <motion.div className={cn("z-50 flex items-end justify-center sm:items-center", preview ? "absolute inset-0" : "fixed inset-0")} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setDetail(null)} />
            <motion.div
              initial={{ y: 80 }}
              animate={{ y: 0 }}
              exit={{ y: 80 }}
              transition={{ type: "spring", stiffness: 300, damping: 30 }}
              className="relative max-h-[90%] w-full max-w-md overflow-y-auto rounded-t-3xl sm:rounded-3xl"
              style={{ background: t.surface, color: t.text }}
              data-testid="dish-detail"
            >
              <button className="absolute right-3 top-3 z-10 rounded-full bg-black/40 p-1.5 text-white" onClick={() => setDetail(null)} aria-label="Close"><X className="size-5" /></button>
              {itemPhoto(detail) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={itemPhoto(detail)!} alt="" className="aspect-[16/10] w-full object-cover" />
              ) : (
                <div className="grid aspect-[16/10] w-full place-items-center text-7xl" style={{ background: `${d.primary}18` }}>{itemEmoji(detail.name)}</div>
              )}
              <div className="p-5">
                <h3 className={cn("text-xl font-bold", FONT[d.font])}>
                  {d.showVeg !== false && detail.is_veg !== null && <span className={cn("mr-2 inline-block size-3 rounded-sm align-middle", detail.is_veg ? "bg-emerald-500" : "bg-red-500")} />}
                  {detail.name}
                </h3>
                {detail.description && <p className="mt-1.5 text-sm leading-relaxed" style={{ color: t.muted }}>{detail.description}</p>}
                {variantsOf(detail).length > 1 ? (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {variantsOf(detail).map((v) => (
                      <span key={v.name} className="rounded-xl px-3 py-1.5 text-sm font-semibold" style={{ background: t.bg, boxShadow: `inset 0 0 0 1px ${t.border}` }}>
                        {v.name} <b style={{ color: priceColor }}>{inr(v.price)}</b>
                      </span>
                    ))}
                  </div>
                ) : (
                  d.showPrices && <p className="mt-3 text-lg font-bold" style={{ color: priceColor }}>{inr(variantsOf(detail)[0]?.price ?? detail.price)}</p>
                )}
                {canOrder && detail.available && (
                  <button
                    onClick={() => { const it = detail; setDetail(null); tapAdd(it); }}
                    className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl py-3 font-bold text-white shadow-lg"
                    style={{ background: gradient }}
                    data-testid="detail-add"
                  >
                    <Plus className="size-4" /> Add to order{qtyOf(detail.id) > 0 ? ` · ${qtyOf(detail.id)} in cart` : ""}
                  </button>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {sizeFor && (
          <motion.div className={cn("z-50 flex items-end justify-center sm:items-center", preview ? "absolute inset-0" : "fixed inset-0")} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setSizeFor(null)} />
            <motion.div
              initial={{ y: 80 }}
              animate={{ y: 0 }}
              exit={{ y: 80 }}
              transition={{ type: "spring", stiffness: 300, damping: 30 }}
              className="relative w-full max-w-md rounded-t-3xl p-6 sm:rounded-3xl"
              style={{ background: t.surface, color: t.text }}
              data-testid="size-picker"
            >
              <button className="absolute right-4 top-4 rounded-full p-1.5" style={{ color: t.muted }} onClick={() => setSizeFor(null)} aria-label="Close"><X className="size-5" /></button>
              <h3 className={cn("pr-8 text-xl font-bold", FONT[d.font])}>{sizeFor.name}</h3>
              <p className="mt-0.5 text-sm" style={{ color: t.muted }}>Choose a size</p>
              <div className="mt-4 space-y-2">
                {variantsOf(sizeFor).map((v) => {
                  const n = qtyOfSize(sizeFor.id, v.name);
                  return (
                    <div key={v.name} className="flex items-center justify-between rounded-2xl p-3" style={{ background: t.bg, boxShadow: n ? `inset 0 0 0 2px ${d.primary}` : `inset 0 0 0 1px ${t.border}` }}>
                      <div>
                        <p className="font-semibold">{v.name}</p>
                        <p className="text-sm font-bold" style={{ color: t.dark ? "#d8b4fe" : d.accent }}>{inr(v.price)}</p>
                      </div>
                      {n === 0 ? (
                        <button onClick={() => addToCart(sizeFor, 1, v)} className="rounded-xl px-4 py-1.5 text-xs font-bold text-white" style={{ background: gradient }} data-testid="size-add">
                          ADD
                        </button>
                      ) : (
                        <div className="flex items-center gap-2 rounded-xl px-1 py-0.5 text-white" style={{ background: gradient }}>
                          <button className="p-1" onClick={() => addToCart(sizeFor, -1, v)} aria-label="Remove one"><Minus className="size-3.5" /></button>
                          <span className="w-4 text-center text-sm font-bold">{n}</span>
                          <button className="p-1" onClick={() => addToCart(sizeFor, 1, v)} aria-label="Add one"><Plus className="size-3.5" /></button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              <button onClick={() => setSizeFor(null)} className="mt-5 w-full rounded-2xl py-3 font-bold text-white" style={{ background: gradient }} data-testid="size-done">
                Done{count > 0 ? ` · ${count} item${count > 1 ? "s" : ""} in cart` : ""}
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
