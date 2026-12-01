"use client";

import {
  animate,
  motion,
  useInView,
  useMotionTemplate,
  useMotionValue,
  useScroll,
  useSpring,
  useTransform,
  type MotionValue,
} from "framer-motion";
import {
  ArrowRight,
  BarChart3,
  Bell,
  Check,
  ChevronDown,
  Globe,
  LayoutDashboard,
  Menu as MenuIcon,
  MessageCircle,
  Palette,
  QrCode,
  Receipt,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Store,
  Users,
  X,
  Zap,
} from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Logo } from "@/components/ui";
import { cn, PLANS } from "@/lib/utils";

const Scene3D = dynamic(() => import("./Scene3D"), { ssr: false });

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function Reveal({ children, delay = 0, className, y = 40 }: { children: ReactNode; delay?: number; className?: string; y?: number }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-80px" }}
      transition={{ duration: 0.7, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}

/** Card that tilts in 3D toward the cursor, with a moving glare. */
function TiltCard({ children, className }: { children: ReactNode; className?: string }) {
  const mx = useMotionValue(0.5);
  const my = useMotionValue(0.5);
  const rx = useSpring(useTransform(my, [0, 1], [10, -10]), { stiffness: 200, damping: 18 });
  const ry = useSpring(useTransform(mx, [0, 1], [-12, 12]), { stiffness: 200, damping: 18 });
  const glareX = useTransform(mx, (v) => `${v * 100}%`);
  const glareY = useTransform(my, (v) => `${v * 100}%`);
  const glare = useMotionTemplate`radial-gradient(420px circle at ${glareX} ${glareY}, rgba(255,255,255,0.55), transparent 45%)`;
  return (
    <motion.div
      style={{ rotateX: rx, rotateY: ry, transformPerspective: 900, transformStyle: "preserve-3d" }}
      onMouseMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        mx.set((e.clientX - r.left) / r.width);
        my.set((e.clientY - r.top) / r.height);
      }}
      onMouseLeave={() => {
        mx.set(0.5);
        my.set(0.5);
      }}
      className={cn("relative", className)}
    >
      {children}
      <motion.div className="pointer-events-none absolute inset-0 rounded-[inherit] opacity-70 mix-blend-soft-light" style={{ background: glare }} />
    </motion.div>
  );
}

function Counter({ to, suffix = "", prefix = "" }: { to: number; suffix?: string; prefix?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const [val, setVal] = useState(0);
  useEffect(() => {
    if (!inView) return;
    const c = animate(0, to, { duration: 2, ease: "easeOut", onUpdate: (v) => setVal(Math.round(v)) });
    return () => c.stop();
  }, [inView, to]);
  return (
    <span ref={ref}>
      {prefix}
      {val.toLocaleString("en-IN")}
      {suffix}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Navbar                                                              */
/* ------------------------------------------------------------------ */

function Navbar() {
  const [open, setOpen] = useState(false);
  const { scrollY } = useScroll();
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => scrollY.on("change", (v) => setScrolled(v > 20)), [scrollY]);
  const links = [
    ["Features", "#features"],
    ["How it works", "#how"],
    ["For every shop", "#shops"],
    ["Pricing", "#pricing"],
    ["FAQ", "#faq"],
  ];
  return (
    <motion.header
      initial={{ y: -80 }}
      animate={{ y: 0 }}
      transition={{ type: "spring", stiffness: 120, damping: 20 }}
      className="fixed inset-x-0 top-0 z-40 px-4 pt-4"
    >
      <nav
        className={cn(
          "mx-auto flex max-w-6xl items-center justify-between rounded-2xl px-4 py-2.5 transition-all duration-300",
          scrolled ? "glass shadow-lg shadow-zpurple/10 ring-1 ring-white/60" : "bg-transparent",
        )}
      >
        <Logo />
        <div className="hidden items-center gap-1 md:flex">
          {links.map(([label, href]) => (
            <a key={href} href={href} className="rounded-lg px-3 py-2 text-sm font-medium text-ink/70 transition hover:bg-white/70 hover:text-ink">
              {label}
            </a>
          ))}
        </div>
        <div className="hidden items-center gap-2 md:flex">
          <Link href="/login" className="rounded-xl px-4 py-2 text-sm font-semibold text-ink/80 hover:text-ink">
            Log in
          </Link>
          <Link href="/signup" className="rounded-xl bg-ink px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-ink/20 transition hover:-translate-y-0.5 hover:bg-ink/90">
            Start free
          </Link>
        </div>
        <button className="rounded-lg p-2 md:hidden" onClick={() => setOpen(!open)} aria-label="Menu">
          {open ? <X /> : <MenuIcon />}
        </button>
      </nav>
      {open && (
        <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="glass mx-auto mt-2 max-w-6xl rounded-2xl p-4 shadow-xl md:hidden">
          {links.map(([label, href]) => (
            <a key={href} href={href} onClick={() => setOpen(false)} className="block rounded-lg px-3 py-2.5 font-medium text-ink/80">
              {label}
            </a>
          ))}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Link href="/login" className="rounded-xl border border-ink/10 py-2.5 text-center font-semibold">Log in</Link>
            <Link href="/signup" className="rounded-xl bg-brand py-2.5 text-center font-semibold text-white">Start free</Link>
          </div>
        </motion.div>
      )}
    </motion.header>
  );
}

/* ------------------------------------------------------------------ */
/* Hero                                                                */
/* ------------------------------------------------------------------ */

function PhoneMockup() {
  const items = [
    ["☕", "Masala Chai", "₹40"],
    ["🥪", "Club Sandwich", "₹150"],
    ["🥭", "Mango Lassi", "₹110"],
    ["🍫", "Walnut Brownie", "₹130"],
  ];
  return (
    <div className="relative mx-auto w-[260px] rounded-[2.6rem] bg-ink p-2.5 shadow-[0_40px_80px_-20px_rgba(147,51,234,0.55)] ring-1 ring-white/10">
      <div className="absolute left-1/2 top-3 z-10 h-5 w-20 -translate-x-1/2 rounded-full bg-ink" />
      <div className="overflow-hidden rounded-[2.1rem] bg-zpink-50">
        <div className="bg-brand px-5 pb-6 pt-10 text-white">
          <p className="text-[11px] font-medium opacity-80">Table T4 · Chai & Co.</p>
          <p className="font-display text-xl font-bold">What are you craving?</p>
          <div className="mt-3 flex gap-1.5">
            {["All", "Hot", "Cold", "Snacks"].map((c, i) => (
              <span key={c} className={cn("rounded-full px-2.5 py-1 text-[10px] font-semibold", i === 0 ? "bg-white text-zpurple" : "bg-white/20")}>
                {c}
              </span>
            ))}
          </div>
        </div>
        <div className="-mt-3 space-y-2 px-3 pb-4">
          {items.map(([e, n, p], i) => (
            <motion.div
              key={n}
              initial={{ opacity: 0, x: 30 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.9 + i * 0.12, type: "spring", stiffness: 160, damping: 18 }}
              className="flex items-center gap-3 rounded-2xl bg-white p-2.5 shadow-sm"
            >
              <span className="grid size-10 place-items-center rounded-xl bg-zpink-50 text-xl">{e}</span>
              <div className="flex-1">
                <p className="text-xs font-bold text-ink">{n}</p>
                <p className="text-[11px] font-semibold text-zpurple">{p}</p>
              </div>
              <span className="grid size-7 place-items-center rounded-lg bg-brand text-sm font-bold text-white">+</span>
            </motion.div>
          ))}
          <div className="mt-1 flex items-center justify-between rounded-2xl bg-ink px-4 py-3 text-white">
            <span className="text-xs font-medium">2 items · ₹190</span>
            <span className="text-xs font-bold">Place order →</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function FloatingChip({ children, className, delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.6 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ delay, type: "spring", stiffness: 200, damping: 15 }}
      className={cn("absolute z-20", className)}
    >
      <div className="animate-float glass flex items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-sm shadow-xl shadow-zpurple/15 ring-1 ring-white/70" style={{ animationDelay: `${delay}s` }}>
        {children}
      </div>
    </motion.div>
  );
}

function Hero() {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const yScene = useTransform(scrollYProgress, [0, 1], ["0%", "35%"]);
  const yText = useTransform(scrollYProgress, [0, 1], ["0%", "60%"]);
  const yPhone = useTransform(scrollYProgress, [0, 1], ["0%", "-18%"]);
  const opacity = useTransform(scrollYProgress, [0, 0.8], [1, 0]);

  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const rotY = useSpring(useTransform(mx, [-0.5, 0.5], [-14, 14]), { stiffness: 120, damping: 16 });
  const rotX = useSpring(useTransform(my, [-0.5, 0.5], [10, -10]), { stiffness: 120, damping: 16 });

  const words = ["restaurant", "hotel", "café", "boutique", "kirana", "salon"];
  const [w, setW] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setW((x) => (x + 1) % words.length), 2200);
    return () => clearInterval(t);
  }, [words.length]);

  return (
    <section
      ref={ref}
      onMouseMove={(e) => {
        mx.set(e.clientX / window.innerWidth - 0.5);
        my.set(e.clientY / window.innerHeight - 0.5);
      }}
      className="relative min-h-[100svh] overflow-hidden bg-gradient-to-b from-zpink-50 via-white to-white pt-28"
    >
      <div className="grid-bg absolute inset-0 [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)]" />
      <motion.div style={{ y: yScene }} className="absolute -right-24 -top-24 size-[520px] rounded-full bg-zpink-soft/50 blur-3xl" />
      <motion.div style={{ y: yScene }} className="absolute -left-32 top-40 size-[440px] rounded-full bg-zpurple-soft/50 blur-3xl" />

      <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-6 pb-20 lg:grid-cols-[1.15fr_1fr]">
        <motion.div style={{ y: yText, opacity }}>
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="inline-flex items-center gap-2 rounded-full bg-white/80 px-3 py-1.5 text-xs font-semibold text-zpurple shadow-sm ring-1 ring-zpurple-soft/60">
            <Sparkles className="size-3.5" /> QR menus · Billing · Websites — in one app
          </motion.div>
          <motion.h1
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1, duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
            className="mt-6 font-display text-5xl font-bold leading-[1.02] tracking-tight text-ink sm:text-6xl lg:text-7xl"
          >
            Run your
            <br />
            <span className="relative inline-block h-[1.1em] overflow-hidden align-bottom">
              <span className="invisible">restaurant</span>
              <motion.span key={w} initial={{ y: "100%" }} animate={{ y: "0%" }} exit={{ y: "-100%" }} transition={{ type: "spring", stiffness: 140, damping: 18 }} className="text-gradient absolute left-0 whitespace-nowrap">
                {words[w]}
              </motion.span>
            </span>
            <br />
            at the speed of a <span className="text-gradient">zap.</span>
          </motion.h1>
          <motion.p initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 }} className="mt-6 max-w-xl text-lg leading-relaxed text-ink/65">
            Create a QR menu in minutes, take orders straight from tables, print bills in one tap and launch your own store website. Built for every kind of shop.
          </motion.p>
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.4 }} className="mt-8 flex flex-wrap gap-3">
            <Link href="/signup" className="group inline-flex h-13 items-center gap-2 rounded-2xl bg-brand px-7 py-3.5 font-semibold text-white shadow-xl shadow-zpurple/30 transition hover:-translate-y-0.5 hover:shadow-2xl hover:shadow-zpink/40">
              Create your store — free <ArrowRight className="size-4 transition group-hover:translate-x-1" />
            </Link>
            <Link href="/s/chai-co?table=T4" className="inline-flex items-center gap-2 rounded-2xl bg-white px-6 py-3.5 font-semibold text-ink shadow-md ring-1 ring-ink/10 transition hover:-translate-y-0.5 hover:ring-zpurple/40">
              <QrCode className="size-4 text-zpurple" /> See a live menu
            </Link>
          </motion.div>
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.6 }} className="mt-8 flex flex-wrap items-center gap-5 text-sm text-ink/55">
            {["No credit card", "Setup in 5 minutes", "Works on any phone"].map((t) => (
              <span key={t} className="inline-flex items-center gap-1.5">
                <Check className="size-4 text-zpink" /> {t}
              </span>
            ))}
          </motion.div>
        </motion.div>

        <motion.div style={{ y: yPhone }} className="relative h-[560px] [perspective:1200px]">
          <motion.div style={{ y: yScene }} className="absolute -left-8 -right-32 -inset-y-12 hidden lg:block">
            <Scene3D />
          </motion.div>
          <motion.div style={{ rotateX: rotX, rotateY: rotY, transformStyle: "preserve-3d" }} initial={{ opacity: 0, y: 60, rotateZ: -4 }} animate={{ opacity: 1, y: 0, rotateZ: 0 }} transition={{ delay: 0.3, duration: 1, ease: [0.22, 1, 0.36, 1] }} className="relative mx-auto mt-4 w-fit">
            <PhoneMockup />
          </motion.div>
          <FloatingChip className="left-0 top-10 lg:-left-20" delay={1.2}>
            <span className="grid size-8 place-items-center rounded-xl bg-brand text-white"><Bell className="size-4" /></span>
            <div>
              <p className="text-xs font-bold text-ink">New order · T4</p>
              <p className="text-[11px] text-ink/55">2 items · just now</p>
            </div>
          </FloatingChip>
          <FloatingChip className="right-0 top-36 lg:-right-24" delay={1.5}>
            <span className="grid size-8 place-items-center rounded-xl bg-ink text-white"><BarChart3 className="size-4" /></span>
            <div>
              <p className="text-xs font-bold text-ink">₹12,480 today</p>
              <p className="text-[11px] text-emerald-600">▲ 18% vs yesterday</p>
            </div>
          </FloatingChip>
          <FloatingChip className="bottom-2 left-0 lg:-left-16" delay={1.8}>
            <span className="grid size-8 place-items-center rounded-xl bg-zpurple text-white"><Receipt className="size-4" /></span>
            <p className="text-xs font-bold text-ink">Bill sent on WhatsApp ✓</p>
          </FloatingChip>
        </motion.div>
      </div>

      <motion.a href="#features" style={{ opacity }} className="absolute bottom-6 left-1/2 hidden -translate-x-1/2 flex-col items-center gap-1 text-xs font-medium text-ink/40 md:flex">
        Scroll
        <motion.span animate={{ y: [0, 6, 0] }} transition={{ repeat: Infinity, duration: 1.6 }}>
          <ChevronDown className="size-4" />
        </motion.span>
      </motion.a>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Marquee                                                             */
/* ------------------------------------------------------------------ */

function Marquee() {
  const list = ["🍽️ Restaurants", "☕ Cafés", "🏨 Hotels", "🛍️ Boutiques", "🛒 Kirana stores", "💇 Salons", "💊 Pharmacies", "🍰 Bakeries", "🍹 Juice bars", "🧁 Cloud kitchens"];
  return (
    <div className="relative -rotate-1 overflow-hidden bg-ink py-5">
      <div className="animate-marquee flex w-max gap-10 whitespace-nowrap">
        {[...list, ...list].map((t, i) => (
          <span key={i} className="flex items-center gap-10 font-display text-xl font-semibold text-white/90">
            {t} <Zap className="size-4 fill-zpink text-zpink" />
          </span>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Features (bento with tilt)                                          */
/* ------------------------------------------------------------------ */

function Features() {
  const features = [
    { icon: QrCode, title: "QR table ordering", text: "Every table gets its own QR. Guests scan, browse and order — no app, no waiting.", span: "md:col-span-2", tone: "from-zpink to-zpurple", dark: true },
    { icon: Palette, title: "Menu designer", text: "Themes, colours, fonts and sections with a live phone preview.", span: "", tone: "from-zpink-50 to-white" },
    { icon: Receipt, title: "Quick Bill", text: "Bill with or without a product list. Print or share on WhatsApp.", span: "", tone: "from-purple-50 to-white" },
    { icon: Bell, title: "Live order screen", text: "Orders pop up instantly for the kitchen: new → preparing → ready.", span: "", tone: "from-white to-zpink-50" },
    { icon: Globe, title: "Your own website", text: "A beautiful store site at yourname.zappshop.com — or your own domain.", span: "md:col-span-2", tone: "from-ink to-ink", dark: true },
    { icon: BarChart3, title: "Sales insights", text: "Today’s revenue, best sellers and payment modes at a glance.", span: "", tone: "from-white to-purple-50" },
    { icon: Users, title: "Staff & roles", text: "Owner, manager, cashier — everyone sees just what they need.", span: "", tone: "from-zpink-50 to-white" },
    { icon: ShieldCheck, title: "Safe by design", text: "Each store’s data is locked to its owner with row-level security.", span: "", tone: "from-purple-50 to-white" },
    { icon: MessageCircle, title: "WhatsApp-first", text: "Send bills, order updates and payment reminders straight to your customers on WhatsApp.", span: "md:col-span-2", tone: "from-zpurple to-zpink", dark: true },
  ];
  return (
    <section id="features" className="relative mx-auto max-w-6xl scroll-mt-24 px-6 py-28">
      <Reveal className="mx-auto max-w-2xl text-center">
        <p className="text-sm font-bold uppercase tracking-[0.2em] text-zpurple">Everything in one place</p>
        <h2 className="mt-3 font-display text-4xl font-bold tracking-tight text-ink sm:text-5xl">
          One dashboard. <span className="text-gradient">Every tool</span> your shop needs.
        </h2>
      </Reveal>
      <div className="mt-16 grid gap-5 md:grid-cols-4">
        {features.map((f, i) => (
          <Reveal key={f.title} delay={(i % 4) * 0.08} className={f.span}>
            <TiltCard className={cn("h-full rounded-3xl bg-gradient-to-br p-7 shadow-lg ring-1 ring-ink/5", f.tone, f.dark ? "text-white shadow-zpurple/20" : "text-ink shadow-ink/5")}>
              <div style={{ transform: "translateZ(40px)" }}>
                <div className={cn("grid size-12 place-items-center rounded-2xl", f.dark ? "bg-white/15" : "bg-brand text-white shadow-lg shadow-zpink/30")}>
                  <f.icon className="size-6" />
                </div>
                <h3 className="mt-5 font-display text-xl font-bold">{f.title}</h3>
                <p className={cn("mt-2 text-sm leading-relaxed", f.dark ? "text-white/75" : "text-ink/60")}>{f.text}</p>
              </div>
            </TiltCard>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Sticky 3D stack                                                     */
/* ------------------------------------------------------------------ */

function StackCard({ i, total, progress, title, text, icon: Icon, color }: { i: number; total: number; progress: MotionValue<number>; title: string; text: string; icon: typeof Store; color: string }) {
  const start = i / total;
  const scale = useTransform(progress, [start, 1], [1, 1 - (total - i) * 0.05]);
  const rotateX = useTransform(progress, [start, start + 0.25], [0, 8]);
  return (
    <div className="sticky top-28 flex h-[70vh] items-start justify-center" style={{ paddingTop: i * 28 }}>
      <motion.div style={{ scale, rotateX, transformPerspective: 1200 }} className={cn("relative w-full max-w-4xl origin-top overflow-hidden rounded-[2rem] p-8 shadow-2xl sm:p-12", color)}>
        <div className="grid items-center gap-8 md:grid-cols-2">
          <div>
            <span className="inline-grid size-14 place-items-center rounded-2xl bg-white/20 text-white backdrop-blur"><Icon className="size-7" /></span>
            <h3 className="mt-6 font-display text-3xl font-bold text-white sm:text-4xl">{title}</h3>
            <p className="mt-3 text-white/80">{text}</p>
          </div>
          <div className="relative hidden h-56 md:block">
            {[0, 1, 2].map((k) => (
              <motion.div key={k} className="absolute inset-x-6 rounded-2xl bg-white/90 p-4 shadow-xl" style={{ top: k * 46, rotate: (k - 1) * 3 }} whileHover={{ y: -6 }}>
                <div className="flex items-center gap-3">
                  <span className="size-9 rounded-xl bg-brand" />
                  <div className="flex-1 space-y-1.5">
                    <div className="h-2.5 w-2/3 rounded-full bg-ink/15" />
                    <div className="h-2 w-1/3 rounded-full bg-zpurple-soft" />
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
        <span className="pointer-events-none absolute -right-6 -bottom-10 font-display text-[10rem] font-black leading-none text-white/10">0{i + 1}</span>
      </motion.div>
    </div>
  );
}

function HowItWorks() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const steps = [
    { title: "Create your store", text: "Pick your business type, add your logo and you’re live with a free store link.", icon: Store, color: "bg-gradient-to-br from-zpink to-pink-500" },
    { title: "Design your menu", text: "Add categories and items, choose a theme and watch your phone preview update live.", icon: Palette, color: "bg-gradient-to-br from-fuchsia-500 to-zpurple" },
    { title: "Print your QR codes", text: "One QR per table or room. Stick it, and orders start flowing to your dashboard.", icon: QrCode, color: "bg-gradient-to-br from-zpurple to-indigo-600" },
    { title: "Bill & grow", text: "Close bills in one tap, share them on WhatsApp and track sales every day.", icon: LayoutDashboard, color: "bg-gradient-to-br from-ink to-slate-700" },
  ];
  return (
    <section id="how" className="relative scroll-mt-24 bg-gradient-to-b from-white via-zpink-50/60 to-white px-6 pt-20">
      <Reveal className="mx-auto max-w-2xl text-center">
        <p className="text-sm font-bold uppercase tracking-[0.2em] text-zpurple">How it works</p>
        <h2 className="mt-3 font-display text-4xl font-bold tracking-tight text-ink sm:text-5xl">From zero to taking orders in <span className="text-gradient">4 steps</span></h2>
      </Reveal>
      <div ref={ref} className="relative mx-auto mt-10 max-w-4xl pb-24">
        {steps.map((s, i) => (
          <StackCard key={s.title} i={i} total={steps.length} progress={scrollYProgress} {...s} />
        ))}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Horizontal scroll: business types                                   */
/* ------------------------------------------------------------------ */

function Shops() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const x = useTransform(scrollYProgress, [0, 1], ["2%", "-62%"]);
  const shops = [
    { e: "🍽️", t: "Restaurants", d: "QR table ordering, kitchen screen, split bills.", c: "from-zpink to-rose-400" },
    { e: "🏨", t: "Hotels", d: "Room-service QR, orders added to the room bill.", c: "from-zpurple to-indigo-500" },
    { e: "☕", t: "Cafés", d: "Fast counter billing and a menu guests love.", c: "from-amber-400 to-zpink" },
    { e: "🛍️", t: "Retail & boutiques", d: "Catalog with variants, barcode billing, online store.", c: "from-fuchsia-500 to-zpurple" },
    { e: "🛒", t: "Kirana & grocery", d: "Quick Bill without a catalog, credit book, reminders.", c: "from-emerald-400 to-teal-500" },
    { e: "💇", t: "Salons & spas", d: "Services menu, packages and booking link.", c: "from-pink-400 to-zpurple" },
  ];
  return (
    <section id="shops" ref={ref} className="relative h-[300vh] scroll-mt-0 bg-ink">
      <div className="sticky top-0 flex h-screen flex-col justify-center overflow-hidden">
        <div className="absolute -left-40 top-1/3 size-[500px] rounded-full bg-zpurple/30 blur-3xl" />
        <div className="absolute -right-40 bottom-0 size-[500px] rounded-full bg-zpink/20 blur-3xl" />
        <div className="relative mx-auto mb-12 w-full max-w-6xl px-6">
          <p className="text-sm font-bold uppercase tracking-[0.2em] text-zpink-soft">Built for every shop</p>
          <h2 className="mt-3 max-w-2xl font-display text-4xl font-bold tracking-tight text-white sm:text-5xl">One platform that adapts to <span className="text-gradient">your business</span></h2>
        </div>
        <motion.div style={{ x }} className="relative flex gap-6 pl-6">
          {shops.map((s) => (
            <TiltCard key={s.t} className="w-[300px] shrink-0 rounded-[2rem] sm:w-[360px]">
              <div className={cn("flex h-[380px] flex-col justify-between rounded-[2rem] bg-gradient-to-br p-8 text-white shadow-2xl", s.c)}>
                <span className="text-7xl drop-shadow-lg" style={{ transform: "translateZ(60px)" }}>{s.e}</span>
                <div style={{ transform: "translateZ(30px)" }}>
                  <h3 className="font-display text-3xl font-bold">{s.t}</h3>
                  <p className="mt-2 text-white/85">{s.d}</p>
                </div>
              </div>
            </TiltCard>
          ))}
        </motion.div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Stats                                                               */
/* ------------------------------------------------------------------ */

function Stats() {
  const stats = [
    { to: 5, suffix: " min", label: "to set up your store" },
    { to: 0, prefix: "₹", label: "to get started" },
    { to: 3, suffix: " sec", label: "to make a bill" },
    { to: 8, suffix: "+", label: "business types supported" },
  ];
  return (
    <section className="relative mx-auto max-w-6xl px-6 py-24">
      <div className="grid gap-6 rounded-[2rem] bg-white p-10 shadow-xl shadow-zpurple/10 ring-1 ring-ink/5 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s, i) => (
          <Reveal key={s.label} delay={i * 0.1} className="text-center">
            <p className="font-display text-5xl font-bold text-gradient">
              <Counter to={s.to} suffix={s.suffix} prefix={s.prefix} />
            </p>
            <p className="mt-2 text-sm font-medium text-ink/55">{s.label}</p>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Pricing                                                             */
/* ------------------------------------------------------------------ */

function Pricing() {
  const [yearly, setYearly] = useState(false);
  const ids = ["free", "starter", "pro"] as const;
  return (
    <section id="pricing" className="relative scroll-mt-24 overflow-hidden px-6 py-28">
      <div className="absolute inset-x-0 top-20 mx-auto h-96 max-w-4xl rounded-full bg-zpurple-soft/30 blur-3xl" />
      <Reveal className="relative mx-auto max-w-2xl text-center">
        <p className="text-sm font-bold uppercase tracking-[0.2em] text-zpurple">Pricing</p>
        <h2 className="mt-3 font-display text-4xl font-bold tracking-tight text-ink sm:text-5xl">Start free. <span className="text-gradient">Upgrade when you grow.</span></h2>
        <div className="mt-8 inline-flex rounded-2xl bg-white p-1 shadow ring-1 ring-ink/5">
          {["Monthly", "Yearly (2 months free)"].map((l, i) => (
            <button key={l} onClick={() => setYearly(i === 1)} className={cn("relative rounded-xl px-4 py-2 text-sm font-semibold transition", (i === 1) === yearly ? "text-white" : "text-ink/60")}>
              {(i === 1) === yearly && <motion.span layoutId="billing-pill" className="absolute inset-0 rounded-xl bg-ink" transition={{ type: "spring", stiffness: 400, damping: 30 }} />}
              <span className="relative">{l}</span>
            </button>
          ))}
        </div>
      </Reveal>
      <div className="relative mx-auto mt-14 grid max-w-5xl gap-6 md:grid-cols-3">
        {ids.map((id, i) => {
          const p = PLANS[id];
          const featured = id === "starter";
          const price = yearly ? p.price * 10 : p.price;
          return (
            <Reveal key={id} delay={i * 0.1}>
              <TiltCard className="h-full rounded-[2rem]">
                <div className={cn("flex h-full flex-col rounded-[2rem] p-8", featured ? "bg-ink text-white shadow-2xl shadow-zpurple/30 ring-2 ring-zpink" : "bg-white text-ink shadow-xl shadow-ink/5 ring-1 ring-ink/5")}>
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-xl font-bold">{p.name}</h3>
                    {featured && <span className="rounded-full bg-brand px-3 py-1 text-xs font-bold text-white">Most popular</span>}
                  </div>
                  <p className="mt-6 font-display text-5xl font-bold">
                    ₹{price.toLocaleString("en-IN")}
                    <span className={cn("ml-1 text-base font-medium", featured ? "text-white/60" : "text-ink/45")}>/{yearly ? "year" : "month"}</span>
                  </p>
                  <ul className="mt-8 flex-1 space-y-3">
                    {p.features.map((f) => (
                      <li key={f} className="flex items-start gap-2.5 text-sm">
                        <span className={cn("mt-0.5 grid size-5 shrink-0 place-items-center rounded-full", featured ? "bg-zpink" : "bg-zpink-50 text-zpurple")}>
                          <Check className="size-3" />
                        </span>
                        <span className={featured ? "text-white/85" : "text-ink/70"}>{f}</span>
                      </li>
                    ))}
                  </ul>
                  <Link href="/signup" className={cn("mt-8 rounded-2xl py-3.5 text-center font-semibold transition hover:-translate-y-0.5", featured ? "bg-brand text-white shadow-lg shadow-zpink/30" : "bg-mist text-ink hover:bg-zpink-50")}>
                    {id === "free" ? "Start free" : `Choose ${p.name}`}
                  </Link>
                </div>
              </TiltCard>
            </Reveal>
          );
        })}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* FAQ                                                                 */
/* ------------------------------------------------------------------ */

function FAQ() {
  const faqs = [
    ["Do my customers need to install an app?", "No. Guests just scan the QR with their phone camera and the menu opens in the browser."],
    ["Can I make bills without adding products?", "Yes. Quick Bill lets you type any item and price on the spot — perfect for small shops and services."],
    ["Does it work for shops that aren’t restaurants?", "Absolutely. Retail, grocery, salons, pharmacies and more — you pick your business type and ZappShop adapts."],
    ["Can I use my own domain?", "Every store gets a free link like yourstore.zappshop.com. Custom domains are available on the Pro plan."],
    ["Is my data safe?", "Each store’s data is isolated with database row-level security, and payments go through trusted gateways."],
  ];
  const [open, setOpen] = useState<number | null>(0);
  return (
    <section id="faq" className="mx-auto max-w-3xl scroll-mt-24 px-6 pb-28">
      <Reveal className="text-center">
        <h2 className="font-display text-4xl font-bold tracking-tight text-ink">Questions? <span className="text-gradient">Answered.</span></h2>
      </Reveal>
      <div className="mt-10 space-y-3">
        {faqs.map(([q, a], i) => (
          <Reveal key={q} delay={i * 0.05}>
            <div className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-ink/5">
              <button onClick={() => setOpen(open === i ? null : i)} className="flex w-full items-center justify-between gap-4 px-6 py-5 text-left font-semibold text-ink">
                {q}
                <motion.span animate={{ rotate: open === i ? 180 : 0 }}>
                  <ChevronDown className="size-5 text-zpurple" />
                </motion.span>
              </button>
              <motion.div initial={false} animate={{ height: open === i ? "auto" : 0, opacity: open === i ? 1 : 0 }} className="overflow-hidden">
                <p className="px-6 pb-5 text-ink/60">{a}</p>
              </motion.div>
            </div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* CTA + Footer                                                        */
/* ------------------------------------------------------------------ */

function CTA() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const rotate = useTransform(scrollYProgress, [0, 1], [-8, 8]);
  const scale = useTransform(scrollYProgress, [0, 0.5], [0.9, 1]);
  return (
    <section className="px-6 pb-20">
      <motion.div ref={ref} style={{ scale }} className="relative mx-auto max-w-6xl overflow-hidden rounded-[2.5rem] bg-brand px-8 py-20 text-center shadow-2xl shadow-zpurple/30">
        <motion.div style={{ rotate }} className="absolute -left-20 -top-20 size-80 rounded-[4rem] border-[30px] border-white/10" />
        <motion.div style={{ rotate }} className="absolute -bottom-24 -right-16 size-96 rounded-full border-[40px] border-white/10" />
        <div className="relative">
          <Smartphone className="mx-auto size-12 text-white/90" />
          <h2 className="mx-auto mt-6 max-w-2xl font-display text-4xl font-bold tracking-tight text-white sm:text-6xl">Your shop, online in 5 minutes.</h2>
          <p className="mx-auto mt-4 max-w-lg text-lg text-white/80">Free forever plan. No credit card. Cancel anytime.</p>
          <Link href="/signup" className="mt-10 inline-flex items-center gap-2 rounded-2xl bg-white px-8 py-4 font-bold text-zpurple shadow-xl transition hover:-translate-y-1 hover:shadow-2xl">
            Create my store <ArrowRight className="size-5" />
          </Link>
        </div>
      </motion.div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-t border-ink/5 bg-white px-6 py-12">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-6 md:flex-row">
        <Logo />
        <div className="flex flex-wrap justify-center gap-6 text-sm text-ink/55">
          <a href="#features" className="hover:text-zpurple">Features</a>
          <a href="#pricing" className="hover:text-zpurple">Pricing</a>
          <Link href="/login" className="hover:text-zpurple">Log in</Link>
          <Link href="/admin" className="hover:text-zpurple">Admin</Link>
        </div>
        <p className="text-sm text-ink/40">© ZappShop. Made in India.</p>
      </div>
    </footer>
  );
}

/* ------------------------------------------------------------------ */

export default function Landing() {
  const { scrollYProgress } = useScroll();
  const progress = useSpring(scrollYProgress, { stiffness: 120, damping: 24 });
  return (
    <main className="relative overflow-x-clip bg-white">
      <motion.div style={{ scaleX: progress }} className="fixed inset-x-0 top-0 z-50 h-1 origin-left bg-brand" />
      <Navbar />
      <Hero />
      <Marquee />
      <Features />
      <HowItWorks />
      <Shops />
      <Stats />
      <Pricing />
      <FAQ />
      <CTA />
      <Footer />
    </main>
  );
}
