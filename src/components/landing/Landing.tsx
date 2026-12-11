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
  Flame,
  Globe,
  LayoutDashboard,
  Mail,
  Menu as MenuIcon,
  MessageCircle,
  Palette,
  Phone,
  QrCode,
  Receipt,
  ScanLine,
  ShieldCheck,
  Store,
  Users,
  X,
  Zap,
} from "lucide-react";
import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Logo } from "@/components/ui";
import { cn, PERIOD_IDS, PERIODS, periodSaving, planPrice, PLANS, type Period } from "@/lib/utils";
import { OFFER, offerPrice, useOffer } from "@/lib/offer";
import { BUSINESS, LEGAL_PAGES } from "@/lib/legal";
import { WhatsAppChat } from "@/components/WhatsAppChat";
import { FAQS } from "./content";
import { BoxTimer, OfferBar } from "./Offer";

const Scene3D = dynamic(() => import("./Scene3D"), { ssr: false });

const EASE = [0.22, 1, 0.36, 1] as const;

/* ------------------------------------------------------------------ */
/* Motion helpers                                                      */
/* ------------------------------------------------------------------ */

function Reveal({ children, delay = 0, className, y = 40 }: { children: ReactNode; delay?: number; className?: string; y?: number }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y, filter: "blur(8px)" }}
      whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }}
      viewport={{ once: true, margin: "-80px" }}
      transition={{ duration: 0.8, delay, ease: EASE }}
    >
      {children}
    </motion.div>
  );
}

/** Heading whose words slide up one after another. */
function SplitWords({ text, className, delay = 0, highlight = [] }: { text: string; className?: string; delay?: number; highlight?: string[] }) {
  return (
    <span className={className}>
      {text.split(" ").map((w, i) => (
        <span key={i} className="inline-block overflow-hidden pb-[0.12em] align-bottom">
          <motion.span
            className={cn("inline-block", highlight.includes(w.replace(/[.,]/g, "")) && "text-gradient-light")}
            initial={{ y: "110%" }}
            whileInView={{ y: "0%" }}
            viewport={{ once: true }}
            transition={{ duration: 0.8, delay: delay + i * 0.06, ease: EASE }}
          >
            {w}&nbsp;
          </motion.span>
        </span>
      ))}
    </span>
  );
}

/** Card that tilts in 3D toward the cursor, with a moving purple glare. */
function TiltCard({ children, className }: { children: ReactNode; className?: string }) {
  const mx = useMotionValue(0.5);
  const my = useMotionValue(0.5);
  const rx = useSpring(useTransform(my, [0, 1], [9, -9]), { stiffness: 200, damping: 18 });
  const ry = useSpring(useTransform(mx, [0, 1], [-11, 11]), { stiffness: 200, damping: 18 });
  const gx = useTransform(mx, (v) => `${v * 100}%`);
  const gy = useTransform(my, (v) => `${v * 100}%`);
  const glare = useMotionTemplate`radial-gradient(380px circle at ${gx} ${gy}, rgba(192,132,252,0.22), transparent 50%)`;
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
      className={cn("group relative", className)}
    >
      {children}
      <motion.div className="pointer-events-none absolute inset-0 rounded-[inherit] opacity-0 transition-opacity duration-300 group-hover:opacity-100" style={{ background: glare }} />
    </motion.div>
  );
}

/** Button that is gently pulled toward the cursor. */
function Magnetic({ children, className }: { children: ReactNode; className?: string }) {
  const x = useSpring(0, { stiffness: 250, damping: 15 });
  const y = useSpring(0, { stiffness: 250, damping: 15 });
  return (
    <motion.div
      className={cn("inline-block", className)}
      style={{ x, y }}
      onMouseMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        x.set((e.clientX - r.left - r.width / 2) * 0.25);
        y.set((e.clientY - r.top - r.height / 2) * 0.35);
      }}
      onMouseLeave={() => {
        x.set(0);
        y.set(0);
      }}
    >
      {children}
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

function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-zpurple-soft/20 bg-white/[0.04] px-3.5 py-1.5 text-xs font-semibold uppercase tracking-[0.18em] text-zpurple-soft">
      <span className="neon-dot size-1.5 rounded-full" />
      {children}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Navbar                                                              */
/* ------------------------------------------------------------------ */

function Navbar({ offset = false }: { offset?: boolean }) {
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
    <motion.header initial={{ y: -80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.8, ease: EASE }} className={cn("fixed inset-x-0 z-40 px-4 pt-4", offset ? "top-10" : "top-0")}>
      <nav className={cn("mx-auto flex max-w-6xl items-center justify-between rounded-2xl px-4 py-2.5 transition-all duration-500", scrolled ? "glass-dark shadow-2xl shadow-black/40" : "border border-transparent")}>
        <Logo light />
        <div className="hidden items-center gap-1 md:flex">
          {links.map(([label, href]) => (
            <a key={href} href={href} className="group relative rounded-lg px-3 py-2 text-sm font-medium text-white/65 transition hover:text-white">
              {label}
              <span className="absolute inset-x-3 -bottom-0.5 h-px origin-left scale-x-0 bg-gradient-to-r from-zpurple-mid to-zpink transition-transform duration-300 group-hover:scale-x-100" />
            </a>
          ))}
        </div>
        <div className="hidden items-center gap-2 md:flex">
          <Link href="/login" className="rounded-xl px-4 py-2 text-sm font-semibold text-white/75 hover:text-white">
            Log in
          </Link>
          <Link href="/signup" className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white shadow-[0_0_24px_rgba(147,51,234,0.55)] transition hover:shadow-[0_0_36px_rgba(168,85,247,0.8)]">
            Get started
          </Link>
        </div>
        <button className="rounded-lg p-2 text-white md:hidden" onClick={() => setOpen(!open)} aria-label="Menu">
          {open ? <X /> : <MenuIcon />}
        </button>
      </nav>
      {open && (
        <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="glass-dark mx-auto mt-2 max-w-6xl rounded-2xl p-4 md:hidden">
          {links.map(([label, href]) => (
            <a key={href} href={href} onClick={() => setOpen(false)} className="block rounded-lg px-3 py-2.5 font-medium text-white/80">
              {label}
            </a>
          ))}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Link href="/login" className="rounded-xl border border-white/15 py-2.5 text-center font-semibold text-white">Log in</Link>
            <Link href="/signup" className="rounded-xl bg-brand py-2.5 text-center font-semibold text-white">Get started</Link>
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
    <div className="neon-border relative mx-auto w-[262px] rounded-[2.7rem]">
      <div className="relative rounded-[2.6rem] bg-night p-2.5">
        <div className="absolute left-1/2 top-3.5 z-10 h-5 w-20 -translate-x-1/2 rounded-full bg-black" />
        <div className="overflow-hidden rounded-[2.1rem] bg-[#130b24]">
          <div className="relative overflow-hidden px-5 pb-6 pt-11 text-white">
            <Image src="/images/cafe-counter.jpg" alt="" fill sizes="260px" className="object-cover opacity-40" />
            <div className="absolute inset-0 bg-gradient-to-b from-zpurple-deep/70 via-zpurple/60 to-[#130b24]" />
            <div className="relative">
              <p className="text-[11px] font-medium text-white/75">📍 Table T4 · Chai & Co.</p>
              <p className="font-display text-xl font-bold">What are you craving?</p>
              <div className="mt-3 flex gap-1.5">
                {["All", "Hot", "Cold", "Snacks"].map((c, i) => (
                  <span key={c} className={cn("rounded-full px-2.5 py-1 text-[10px] font-semibold", i === 0 ? "bg-white text-zpurple" : "bg-white/15")}>
                    {c}
                  </span>
                ))}
              </div>
            </div>
          </div>
          <div className="space-y-2 px-3 pb-4">
            {items.map(([e, n, p], i) => (
              <motion.div
                key={n}
                initial={{ opacity: 0, x: 30 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 1 + i * 0.12, type: "spring", stiffness: 160, damping: 18 }}
                className="flex items-center gap-3 rounded-2xl border border-white/5 bg-white/[0.05] p-2.5"
              >
                <span className="grid size-10 place-items-center rounded-xl bg-zpurple/20 text-xl">{e}</span>
                <div className="flex-1">
                  <p className="text-xs font-bold text-white">{n}</p>
                  <p className="text-[11px] font-semibold text-zpurple-soft">{p}</p>
                </div>
                <span className="grid size-7 place-items-center rounded-lg bg-brand text-sm font-bold text-white shadow-[0_0_12px_rgba(168,85,247,0.7)]">+</span>
              </motion.div>
            ))}
            <div className="mt-1 flex items-center justify-between rounded-2xl bg-brand px-4 py-3 text-white shadow-[0_0_24px_rgba(147,51,234,0.6)]">
              <span className="text-xs font-medium">2 items · ₹190</span>
              <span className="text-xs font-bold">Place order →</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function FloatingChip({ children, className, delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  return (
    <motion.div initial={{ opacity: 0, scale: 0.6, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={{ delay, type: "spring", stiffness: 180, damping: 15 }} className={cn("absolute z-20", className)}>
      <div className="animate-float glass-dark flex items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-sm shadow-[0_10px_40px_-10px_rgba(147,51,234,0.6)]" style={{ animationDelay: `${delay}s` }}>
        {children}
      </div>
    </motion.div>
  );
}

function Hero() {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const yScene = useTransform(scrollYProgress, [0, 1], ["0%", "30%"]);
  const yText = useTransform(scrollYProgress, [0, 1], ["0%", "45%"]);
  const yPhone = useTransform(scrollYProgress, [0, 1], ["0%", "-15%"]);
  const opacity = useTransform(scrollYProgress, [0, 0.75], [1, 0]);

  // Cursor spotlight + phone tilt
  const sx = useMotionValue(50);
  const sy = useMotionValue(30);
  const spotlight = useMotionTemplate`radial-gradient(600px circle at ${sx}% ${sy}%, rgba(147,51,234,0.22), transparent 60%)`;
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
        const r = e.currentTarget.getBoundingClientRect();
        sx.set(((e.clientX - r.left) / r.width) * 100);
        sy.set(((e.clientY - r.top) / r.height) * 100);
        mx.set(e.clientX / window.innerWidth - 0.5);
        my.set(e.clientY / window.innerHeight - 0.5);
      }}
      className="relative min-h-[100svh] overflow-hidden bg-night pt-36 text-white"
    >
      {/* Aurora */}
      <motion.div animate={{ x: [0, 80, -40, 0], y: [0, -40, 30, 0], scale: [1, 1.15, 0.95, 1] }} transition={{ duration: 18, repeat: Infinity, ease: "easeInOut" }} className="absolute -left-40 top-0 size-[640px] rounded-full bg-zpurple-deep/40 blur-[120px]" />
      <motion.div animate={{ x: [0, -60, 40, 0], y: [0, 50, -20, 0] }} transition={{ duration: 22, repeat: Infinity, ease: "easeInOut" }} className="absolute -right-32 top-20 size-[560px] rounded-full bg-zpurple/35 blur-[120px]" />
      <motion.div animate={{ opacity: [0.25, 0.45, 0.25] }} transition={{ duration: 8, repeat: Infinity }} className="absolute bottom-10 left-1/3 size-[300px] rounded-full bg-zpink/20 blur-[110px]" />
      <motion.div className="pointer-events-none absolute inset-0" style={{ background: spotlight }} />

      {/* Synthwave grid floor */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[45%] [perspective:500px]">
        <div className="grid-neon animate-grid absolute inset-x-[-50%] bottom-[-40%] h-[160%] origin-bottom [transform:rotateX(68deg)] [mask-image:linear-gradient(to_top,black_10%,transparent_75%)]" />
      </div>

      <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-6 pb-24 lg:grid-cols-[1.15fr_1fr]">
        <motion.div style={{ y: yText, opacity }}>
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>
            <h1 className="inline-flex items-center gap-2 rounded-full border border-zpurple-soft/20 bg-white/[0.04] px-3.5 py-1.5 text-xs font-semibold text-zpurple-soft sm:text-sm">
              <span className="neon-dot size-1.5 shrink-0 rounded-full" />
              QR Menu, Ordering &amp; Billing Software for Every Shop in India
            </h1>
          </motion.div>
          <p className="mt-7 font-display text-5xl font-bold leading-[1.02] tracking-tight sm:text-6xl lg:text-7xl">
            <motion.span initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1, duration: 0.8, ease: EASE }} className="block">
              Run your
            </motion.span>
            <span className="relative block h-[1.1em] overflow-hidden">
              <motion.span key={w} initial={{ y: "45%", opacity: 0 }} animate={{ y: "0%", opacity: 1 }} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }} className="neon-text absolute left-0 whitespace-nowrap">
                {words[w]}
              </motion.span>
            </span>
            <motion.span initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25, duration: 0.8, ease: EASE }} className="block">
              at the speed of a <span className="neon-pink animate-flicker">zap.</span>
            </motion.span>
          </p>
          <motion.p initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.4 }} className="mt-6 max-w-xl text-lg leading-relaxed text-white/60">
            Make a QR code menu in minutes, take orders straight from tables, create GST bills in one tap and launch your own store website — for restaurants, cafés, hotels, kirana and retail shops.
          </motion.p>
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.55 }} className="mt-9 flex flex-wrap gap-3">
            <Magnetic>
              <Link href="/signup" className="group inline-flex items-center gap-2 rounded-2xl bg-brand px-7 py-4 font-semibold text-white shadow-[0_0_30px_rgba(147,51,234,0.6)] transition hover:shadow-[0_0_50px_rgba(168,85,247,0.85)]">
                Create your store <ArrowRight className="size-4 transition group-hover:translate-x-1" />
              </Link>
            </Magnetic>
            <Magnetic>
              <Link href="/demo" className="inline-flex items-center gap-2 rounded-2xl border border-white/15 bg-white/[0.04] px-6 py-4 font-semibold text-white backdrop-blur transition hover:border-zpurple-soft/50 hover:bg-white/[0.08]">
                <ScanLine className="size-4 text-zpurple-soft" /> See a live menu
              </Link>
            </Magnetic>
          </motion.div>
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.75 }} className="mt-9 flex flex-wrap items-center gap-5 text-sm text-white/50">
            {["No credit card", "Setup in 5 minutes", "Works on any phone"].map((t) => (
              <span key={t} className="inline-flex items-center gap-1.5">
                <Check className="size-4 text-zpurple-soft" /> {t}
              </span>
            ))}
          </motion.div>
        </motion.div>

        <motion.div style={{ y: yPhone }} className="relative h-[580px] [perspective:1200px]">
          <motion.div style={{ y: yScene }} className="absolute -left-10 -right-20 -inset-y-12 hidden [mask-image:radial-gradient(ellipse_at_center,black_55%,transparent_78%)] lg:block">
            <Scene3D />
          </motion.div>
          <motion.div style={{ rotateX: rotX, rotateY: rotY, transformStyle: "preserve-3d" }} initial={{ opacity: 0, y: 80, rotateZ: -6 }} animate={{ opacity: 1, y: 0, rotateZ: 0 }} transition={{ delay: 0.35, duration: 1.1, ease: EASE }} className="relative mx-auto mt-2 w-fit">
            <PhoneMockup />
          </motion.div>
          <FloatingChip className="left-0 top-10 lg:-left-20" delay={1.3}>
            <span className="grid size-8 place-items-center rounded-xl bg-brand text-white shadow-[0_0_14px_rgba(168,85,247,0.8)]"><Bell className="size-4" /></span>
            <div>
              <p className="text-xs font-bold text-white">New order · T4</p>
              <p className="text-[11px] text-white/55">2 items · just now</p>
            </div>
          </FloatingChip>
          <FloatingChip className="right-0 top-36 lg:-right-24" delay={1.6}>
            <span className="grid size-8 place-items-center rounded-xl bg-white/10 text-zpurple-soft"><BarChart3 className="size-4" /></span>
            <div>
              <p className="text-xs font-bold text-white">₹12,480 today</p>
              <p className="text-[11px] text-emerald-400">▲ 18% vs yesterday</p>
            </div>
          </FloatingChip>
          <FloatingChip className="bottom-2 left-0 lg:-left-16" delay={1.9}>
            <span className="neon-dot size-2 rounded-full" />
            <p className="text-xs font-bold text-white">Bill sent on WhatsApp ✓</p>
          </FloatingChip>
        </motion.div>
      </div>

      <motion.a href="#shops-strip" style={{ opacity }} className="absolute bottom-6 left-1/2 hidden -translate-x-1/2 flex-col items-center gap-1 text-xs font-medium text-white/40 md:flex">
        Scroll
        <motion.span animate={{ y: [0, 6, 0] }} transition={{ repeat: Infinity, duration: 1.6 }}>
          <ChevronDown className="size-4" />
        </motion.span>
      </motion.a>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Photo marquee                                                       */
/* ------------------------------------------------------------------ */

const PHOTOS = [
  { src: "/images/restaurant.jpg", label: "Restaurants" },
  { src: "/images/barista.jpg", label: "Cafés" },
  { src: "/images/hotel.jpg", label: "Hotels" },
  { src: "/images/boutique.jpg", label: "Boutiques" },
  { src: "/images/kirana.jpg", label: "Kirana stores" },
  { src: "/images/salon.jpg", label: "Salons" },
  { src: "/images/sweets.jpg", label: "Sweet shops" },
  { src: "/images/cafe-counter.jpg", label: "Bakeries" },
];

function PhotoMarquee() {
  const row = (list: typeof PHOTOS, reverse = false) => (
    <div className={cn("flex w-max gap-5", reverse ? "animate-marquee-reverse" : "animate-marquee")}>
      {[...list, ...list].map((p, i) => (
        <div key={i} className="group relative h-44 w-72 shrink-0 overflow-hidden rounded-3xl border border-white/10 sm:h-52 sm:w-80">
          <Image src={p.src} alt={p.label} fill sizes="320px" className="object-cover transition duration-700 group-hover:scale-110" />
          <div className="absolute inset-0 bg-gradient-to-t from-night via-night/30 to-transparent" />
          <div className="absolute inset-0 bg-zpurple/20 opacity-0 mix-blend-color transition group-hover:opacity-100" />
          <span className="absolute bottom-4 left-5 font-display text-lg font-bold text-white">{p.label}</span>
        </div>
      ))}
    </div>
  );
  return (
    <section id="shops-strip" className="pause-on-hover relative overflow-hidden bg-night py-20">
      <Reveal className="mx-auto mb-10 max-w-6xl px-6 text-center">
        <p className="text-sm font-medium text-white/50">One app for every counter in India</p>
      </Reveal>
      <div className="space-y-5 [mask-image:linear-gradient(to_right,transparent,black_10%,black_90%,transparent)]">
        {row(PHOTOS)}
        {row([...PHOTOS].reverse(), true)}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Scan story: parallax photo + floating UI                            */
/* ------------------------------------------------------------------ */

function ScanStory() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const imgY = useTransform(scrollYProgress, [0, 1], ["-12%", "12%"]);
  const cardY1 = useTransform(scrollYProgress, [0, 1], [120, -120]);
  const cardY2 = useTransform(scrollYProgress, [0, 1], [60, -200]);
  const clip = useTransform(scrollYProgress, [0, 0.35], ["inset(18% 18% 18% 18% round 48px)", "inset(0% 0% 0% 0% round 32px)"]);
  const steps = [
    { icon: ScanLine, t: "Guest scans the table QR", d: "Your menu opens instantly in the phone’s browser — no app to install." },
    { icon: Receipt, t: "Orders land in your dashboard", d: "The kitchen sees it live, with the table number already filled in." },
    { icon: MessageCircle, t: "Bill on WhatsApp in one tap", d: "Close the bill, accept UPI, and send a receipt to the customer." },
  ];
  return (
    <section ref={ref} className="relative overflow-hidden bg-night px-6 py-28 text-white">
      <div className="absolute right-0 top-1/3 size-[500px] rounded-full bg-zpurple/20 blur-[140px]" />
      <div className="relative mx-auto grid max-w-6xl items-center gap-16 lg:grid-cols-2">
        <div>
          <Eyebrow>Scan · Order · Done</Eyebrow>
          <h2 className="mt-6 font-display text-4xl font-bold leading-tight tracking-tight sm:text-5xl">
            <SplitWords text="Your customers order. You just serve." highlight={["serve"]} />
          </h2>
          <div className="mt-10 space-y-3">
            {steps.map((s, i) => (
              <Reveal key={s.t} delay={i * 0.12}>
                <div className="group flex gap-4 rounded-2xl border border-white/5 bg-white/[0.03] p-5 transition hover:border-zpurple-soft/30 hover:bg-white/[0.06]">
                  <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-brand shadow-[0_0_20px_rgba(147,51,234,0.5)] transition group-hover:shadow-[0_0_30px_rgba(168,85,247,0.8)]">
                    <s.icon className="size-5" />
                  </span>
                  <div>
                    <h3 className="font-display text-lg font-bold">{s.t}</h3>
                    <p className="mt-1 text-sm text-white/55">{s.d}</p>
                  </div>
                </div>
              </Reveal>
            ))}
          </div>
        </div>

        <div className="relative h-[560px]">
          <motion.div style={{ clipPath: clip }} className="absolute inset-0 overflow-hidden">
            <motion.div style={{ y: imgY }} className="absolute -inset-y-[15%] inset-x-0">
              <Image src="/images/phone-cafe.jpg" alt="A guest using her phone at a café table" fill sizes="(min-width:1024px) 560px, 100vw" className="object-cover" />
            </motion.div>
            <div className="absolute inset-0 bg-gradient-to-t from-night/90 via-zpurple-deep/20 to-transparent" />
            <div className="absolute inset-0 shadow-[inset_0_0_0_1px_rgba(192,132,252,0.25)]" style={{ borderRadius: "inherit" }} />
          </motion.div>
          <motion.div style={{ y: cardY1 }} className="glass-dark absolute -left-6 top-16 w-60 rounded-2xl p-4 shadow-2xl sm:-left-10">
            <div className="flex items-center gap-2 text-xs font-semibold text-zpurple-soft">
              <QrCode className="size-4" /> Table T6 scanned
            </div>
            <p className="mt-2 font-display text-lg font-bold">Order #214</p>
            <p className="text-xs text-white/55">2× Cappuccino · 1× Croissant</p>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
              <motion.div initial={{ width: "0%" }} whileInView={{ width: "70%" }} transition={{ duration: 1.6, ease: EASE }} className="h-full rounded-full bg-brand shadow-[0_0_10px_rgba(168,85,247,0.9)]" />
            </div>
          </motion.div>
          <motion.div style={{ y: cardY2 }} className="glass-dark absolute -right-4 bottom-10 w-56 rounded-2xl p-4 shadow-2xl sm:-right-8">
            <p className="text-xs text-white/55">Paid via UPI</p>
            <p className="font-display text-3xl font-bold text-white">₹486</p>
            <p className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
              <Check className="size-3.5" /> Receipt sent on WhatsApp
            </p>
          </motion.div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Features bento                                                      */
/* ------------------------------------------------------------------ */

function Features() {
  const small = [
    { icon: Palette, title: "Menu designer", text: "Themes, colours, fonts and sections with a live phone preview." },
    { icon: Receipt, title: "Quick Bill", text: "Bill with or without a product list. Print or share on WhatsApp." },
    { icon: Bell, title: "Live order screen", text: "New → preparing → ready, updated instantly for your kitchen." },
    { icon: BarChart3, title: "Sales insights", text: "Today’s revenue, best sellers and payment modes at a glance." },
    { icon: Users, title: "Staff & roles", text: "Owner, manager, cashier — everyone sees just what they need." },
    { icon: ShieldCheck, title: "Safe by design", text: "Each store’s data is locked to its owner with row-level security." },
  ];
  return (
    <section id="features" className="relative scroll-mt-24 bg-night px-6 py-28 text-white">
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-zpurple-soft/30 to-transparent" />
      <div className="mx-auto max-w-6xl">
        <div className="mx-auto max-w-2xl text-center">
          <Reveal><Eyebrow>Everything in one place</Eyebrow></Reveal>
          <h2 className="mt-6 font-display text-4xl font-bold tracking-tight sm:text-5xl">
            <SplitWords text="One dashboard. Every tool your shop needs." highlight={["Every", "tool"]} />
          </h2>
        </div>

        <div className="mt-16 grid gap-5 md:grid-cols-6">
          {/* Big photo card */}
          <Reveal className="md:col-span-4 md:row-span-2">
            <TiltCard className="h-full min-h-[420px] overflow-hidden rounded-3xl border border-white/10">
              <Image src="/images/barista.jpg" alt="Barista preparing drinks at a café counter" fill sizes="(min-width:768px) 66vw, 100vw" className="object-cover transition duration-700 group-hover:scale-105" />
              <div className="absolute inset-0 bg-gradient-to-t from-night via-night/60 to-zpurple-deep/20" />
              <div className="relative flex h-full flex-col justify-end p-8" style={{ transform: "translateZ(40px)" }}>
                <span className="grid size-12 place-items-center rounded-2xl bg-brand shadow-[0_0_24px_rgba(147,51,234,0.7)]"><QrCode className="size-6" /></span>
                <h3 className="mt-5 font-display text-3xl font-bold">QR table ordering</h3>
                <p className="mt-2 max-w-md text-white/70">Every table and room gets its own QR. Guests scan, browse and order — and you never miss an order again.</p>
              </div>
            </TiltCard>
          </Reveal>
          <Reveal delay={0.1} className="md:col-span-2">
            <TiltCard className="neon-border h-full rounded-3xl">
              <div className="h-full rounded-3xl bg-night-2 p-7">
                <span className="grid size-12 place-items-center rounded-2xl bg-white/10 text-zpurple-soft"><Globe className="size-6" /></span>
                <h3 className="mt-5 font-display text-xl font-bold">Your own website</h3>
                <p className="mt-2 text-sm text-white/60">A beautiful store site at yourname.zappshop.com — or your own domain.</p>
              </div>
            </TiltCard>
          </Reveal>
          <Reveal delay={0.2} className="md:col-span-2">
            <TiltCard className="h-full overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-zpurple-deep to-zpurple p-7">
              <span className="grid size-12 place-items-center rounded-2xl bg-white/15"><MessageCircle className="size-6" /></span>
              <h3 className="mt-5 font-display text-xl font-bold">WhatsApp-first</h3>
              <p className="mt-2 text-sm text-white/80">Bills, order updates and payment reminders, straight to your customers.</p>
            </TiltCard>
          </Reveal>
          {small.map((f, i) => (
            <Reveal key={f.title} delay={(i % 3) * 0.08} className="md:col-span-2">
              <TiltCard className="h-full rounded-3xl border border-white/[0.07] bg-white/[0.03] p-7 transition-colors hover:border-zpurple-soft/30">
                <span className="grid size-11 place-items-center rounded-xl bg-zpurple/15 text-zpurple-soft ring-1 ring-zpurple-soft/20 transition group-hover:shadow-[0_0_20px_rgba(168,85,247,0.5)]">
                  <f.icon className="size-5" />
                </span>
                <h3 className="mt-5 font-display text-lg font-bold">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-white/55">{f.text}</p>
              </TiltCard>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* How it works: sticky 3D stack with photos                           */
/* ------------------------------------------------------------------ */

function StackCard({ i, total, progress, title, text, icon: Icon, img }: { i: number; total: number; progress: MotionValue<number>; title: string; text: string; icon: typeof Store; img: string }) {
  const start = i / total;
  const scale = useTransform(progress, [start, 1], [1, 1 - (total - i) * 0.05]);
  const rotateX = useTransform(progress, [start, start + 0.25], [0, 6]);
  const brightness = useTransform(progress, [start, 1], [1, 0.6]);
  const filter = useMotionTemplate`brightness(${brightness})`;
  return (
    <div className="sticky top-24 flex h-[78vh] items-start justify-center" style={{ paddingTop: i * 30 }}>
      <motion.div style={{ scale, rotateX, filter, transformPerspective: 1200 }} className="neon-border relative w-full max-w-5xl origin-top rounded-[2rem]">
        <div className="grid overflow-hidden rounded-[2rem] bg-night-2 md:grid-cols-2">
          <div className="relative z-10 p-8 sm:p-12">
            <span className="font-display text-sm font-bold text-zpurple-soft">STEP 0{i + 1}</span>
            <span className="mt-4 grid size-14 place-items-center rounded-2xl bg-brand shadow-[0_0_24px_rgba(147,51,234,0.6)]"><Icon className="size-7" /></span>
            <h3 className="mt-6 font-display text-3xl font-bold text-white sm:text-4xl">{title}</h3>
            <p className="mt-3 text-white/60">{text}</p>
          </div>
          <div className="relative min-h-60 md:min-h-[420px]">
            <Image src={img} alt="" fill sizes="(min-width:768px) 50vw, 100vw" className="object-cover" />
            <div className="absolute inset-0 bg-gradient-to-r from-night-2 via-night-2/30 to-transparent" />
            <div className="absolute inset-0 bg-zpurple/15 mix-blend-color" />
          </div>
        </div>
      </motion.div>
    </div>
  );
}

function HowItWorks() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const steps = [
    { title: "Create your store", text: "Pick your business type, add your logo and you’re live with your own store link.", icon: Store, img: "/images/boutique.jpg" },
    { title: "Design your menu", text: "Add items and photos, pick a theme and watch your phone preview update live.", icon: Palette, img: "/images/sweets.jpg" },
    { title: "Print your QR codes", text: "One QR per table or room. Stick it on, and orders start flowing to your dashboard.", icon: QrCode, img: "/images/restaurant.jpg" },
    { title: "Bill & grow", text: "Close bills in one tap, share them on WhatsApp and watch your sales every day.", icon: LayoutDashboard, img: "/images/kirana.jpg" },
  ];
  return (
    <section id="how" className="relative scroll-mt-24 bg-night px-6 pt-24 text-white">
      <div className="mx-auto max-w-2xl text-center">
        <Reveal><Eyebrow>How it works</Eyebrow></Reveal>
        <h2 className="mt-6 font-display text-4xl font-bold tracking-tight sm:text-5xl">
          <SplitWords text="From zero to taking orders in 4 steps" highlight={["4", "steps"]} />
        </h2>
      </div>
      <div ref={ref} className="relative mx-auto mt-10 max-w-5xl pb-24">
        {steps.map((s, i) => (
          <StackCard key={s.title} i={i} total={steps.length} progress={scrollYProgress} {...s} />
        ))}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Horizontal scroll: business types with photos                       */
/* ------------------------------------------------------------------ */

function ShopCard({ s, progress, index }: { s: { img: string; t: string; d: string; e: string }; progress: MotionValue<number>; index: number }) {
  const imgScale = useTransform(progress, [0, 1], [1.25 - index * 0.02, 1.02]);
  return (
    <TiltCard className="h-[440px] w-[300px] shrink-0 overflow-hidden rounded-[2rem] border border-white/10 sm:w-[360px]">
      <motion.div style={{ scale: imgScale }} className="absolute inset-0">
        <Image src={s.img} alt={s.t} fill sizes="360px" className="object-cover" />
      </motion.div>
      <div className="absolute inset-0 bg-gradient-to-t from-night via-night/40 to-transparent" />
      <div className="absolute inset-0 bg-zpurple-deep/25 mix-blend-multiply" />
      <div className="absolute inset-x-0 bottom-0 p-7" style={{ transform: "translateZ(40px)" }}>
        <span className="text-4xl drop-shadow-lg">{s.e}</span>
        <h3 className="mt-3 font-display text-3xl font-bold text-white">{s.t}</h3>
        <p className="mt-2 text-sm text-white/75">{s.d}</p>
      </div>
    </TiltCard>
  );
}

function Shops() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const x = useTransform(scrollYProgress, [0, 1], ["2%", "-64%"]);
  const shops = [
    { img: "/images/restaurant.jpg", e: "🍽️", t: "Restaurants", d: "QR table ordering, kitchen screen, split bills." },
    { img: "/images/hotel.jpg", e: "🏨", t: "Hotels", d: "Room-service QR, orders added to the room bill." },
    { img: "/images/barista.jpg", e: "☕", t: "Cafés", d: "Fast counter billing and a menu guests love." },
    { img: "/images/boutique.jpg", e: "🛍️", t: "Boutiques", d: "Catalog, quick billing and an online store." },
    { img: "/images/kirana.jpg", e: "🛒", t: "Kirana & grocery", d: "Quick Bill without a catalog, credit book, reminders." },
    { img: "/images/salon.jpg", e: "💇", t: "Salons & spas", d: "Services menu, packages and a booking link." },
    { img: "/images/sweets.jpg", e: "🍬", t: "Sweet shops", d: "Weigh, bill and share festive offers on WhatsApp." },
  ];
  return (
    <section id="shops" ref={ref} className="relative h-[320vh] bg-night">
      <div className="sticky top-0 flex h-screen flex-col justify-center overflow-hidden">
        <div className="absolute -left-40 top-1/3 size-[520px] rounded-full bg-zpurple/25 blur-[130px]" />
        <div className="relative mx-auto mb-12 w-full max-w-6xl px-6 text-white">
          <Eyebrow>Built for every shop</Eyebrow>
          <h2 className="mt-6 max-w-2xl font-display text-4xl font-bold tracking-tight sm:text-5xl">
            One platform that adapts to <span className="text-gradient-light">your business</span>
          </h2>
        </div>
        <motion.div style={{ x }} className="relative flex gap-6 pl-6">
          {shops.map((s, i) => (
            <ShopCard key={s.t} s={s} index={i} progress={scrollYProgress} />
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
    <section className="relative bg-night px-6 py-24 text-white">
      <div className="mx-auto grid max-w-6xl gap-px overflow-hidden rounded-[2rem] border border-white/10 bg-white/10 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s, i) => (
          <Reveal key={s.label} delay={i * 0.1} className="bg-night-2 p-10 text-center">
            <p className="neon-text font-display text-5xl font-bold">
              <Counter to={s.to} suffix={s.suffix} prefix={s.prefix} />
            </p>
            <p className="mt-3 text-sm font-medium text-white/50">{s.label}</p>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Pricing                                                             */
/* ------------------------------------------------------------------ */

function Pricing({ offer }: { offer: ReturnType<typeof useOffer> }) {
  const ids = ["starter", "pro"] as const;
  const [period, setPeriod] = useState<Period>("monthly");
  const on = offer.active && period === "monthly";
  return (
    <section id="pricing" className="relative scroll-mt-24 overflow-hidden bg-night px-6 py-28 text-white">
      <div className="absolute inset-x-0 top-24 mx-auto h-96 max-w-4xl rounded-full bg-zpurple/25 blur-[140px]" />
      <div className="relative mx-auto max-w-2xl text-center">
        <Reveal><Eyebrow>Pricing</Eyebrow></Reveal>
        <h2 className="mt-6 font-display text-4xl font-bold tracking-tight sm:text-5xl">
          <SplitWords text="Two simple plans. Pick yours." highlight={["simple", "plans."]} />
        </h2>
        <p className="mt-5 text-white/60">Pay monthly, every 6 months or yearly. Renews automatically by UPI AutoPay or card, cancel anytime.</p>
        <div className="mt-8 inline-flex rounded-2xl border border-white/10 bg-white/[0.04] p-1" data-testid="landing-periods">
          {PERIOD_IDS.map((p) => {
            const best = Math.max(periodSaving("starter", p).percent, periodSaving("pro", p).percent);
            return (
              <button key={p} onClick={() => setPeriod(p)} className={cn("relative rounded-xl px-3 py-2 text-sm font-semibold transition sm:px-5", period === p ? "text-white" : "text-white/50")} data-testid={`landing-period-${p}`}>
                {period === p && <motion.span layoutId="billing-pill" className="absolute inset-0 rounded-xl bg-brand shadow-[0_0_20px_rgba(147,51,234,0.6)]" transition={{ type: "spring", stiffness: 400, damping: 30 }} />}
                <span className="relative">{PERIODS[p].label}</span>
                {best > 0 && <span className="relative ml-1.5 rounded-full bg-emerald-400/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">-{best}%</span>}
              </button>
            );
          })}
        </div>
        {offer.active && (
          <Reveal className="mt-10">
            <div className="relative overflow-hidden rounded-3xl border border-zpink/30 bg-gradient-to-br from-zpurple-deep/40 via-night-2 to-zpurple/30 px-5 py-6 shadow-[0_0_40px_-10px_rgba(244,114,182,0.5)]">
              <p className="flex items-center justify-center gap-2 text-sm font-semibold uppercase tracking-[0.2em] text-zpurple-soft">
                <Flame className="size-4 fill-zpink text-zpink" /> {OFFER.label}
              </p>
              <p className="mt-2 font-display text-4xl font-extrabold sm:text-5xl">
                <span className="neon-pink">{OFFER.percent}% OFF</span> <span className="text-white">your first month</span>
              </p>
              <p className="mb-5 mt-2 text-sm text-white/60">On monthly plans. Offer ends 8 December, 11:59 PM IST.</p>
              <BoxTimer left={offer.left} />
            </div>
          </Reveal>
        )}
      </div>
      <div className="relative mx-auto mt-14 grid max-w-4xl gap-6 md:grid-cols-2">
        {ids.map((id, i) => {
          const p = PLANS[id];
          const featured = id === "starter";
          const full = planPrice(id, period);
          const save = periodSaving(id, period);
          const price = on ? offerPrice(full) : full;
          return (
            <Reveal key={id} delay={i * 0.1}>
              <TiltCard className={cn("h-full rounded-[2rem]", featured && "neon-border")}>
                <div className={cn("flex h-full flex-col rounded-[2rem] p-8", featured ? "bg-night-2" : "border border-white/10 bg-white/[0.03]")}>
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-xl font-bold">{p.name}</h3>
                    <div className="flex gap-1.5">
                      {(on || save.percent > 0) && (
                        <motion.span animate={{ scale: [1, 1.08, 1] }} transition={{ repeat: Infinity, duration: 1.8 }} className={cn("rounded-full px-2.5 py-1 text-xs font-extrabold text-night", on ? "bg-zpink shadow-[0_0_16px_rgba(244,114,182,0.8)]" : "bg-emerald-400 shadow-[0_0_16px_rgba(52,211,153,0.6)]")}>
                          {on ? `${OFFER.percent}% OFF` : `SAVE ${save.percent}%`}
                        </motion.span>
                      )}
                      {featured && <span className="rounded-full bg-brand px-3 py-1 text-xs font-bold shadow-[0_0_16px_rgba(147,51,234,0.7)]">Most popular</span>}
                    </div>
                  </div>
                  {on || save.amount > 0 ? (
                    <p className="mt-5 text-lg font-semibold text-white/40 line-through decoration-zpink decoration-2">₹{(on ? full : save.full).toLocaleString("en-IN")}</p>
                  ) : (
                    <p className="mt-5 text-lg">&nbsp;</p>
                  )}
                  <p className="font-display text-5xl font-extrabold" data-testid={`landing-price-${id}`}>
                    <motion.span key={`${period}-${price}`} initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className={cn("inline-block", (on || save.amount > 0) && "neon-text")}>
                      ₹{price.toLocaleString("en-IN")}
                    </motion.span>
                    <span className="ml-1 text-base font-medium text-white/45">/{PERIODS[period].per}</span>
                  </p>
                  <p className="mt-2 min-h-5 text-sm font-bold text-zpink-soft">
                    {on
                      ? `First month, then ₹${full.toLocaleString("en-IN")}/month`
                      : save.amount > 0
                        ? `You save ₹${save.amount.toLocaleString("en-IN")} · about ₹${Math.round(full / PERIODS[period].months).toLocaleString("en-IN")}/month`
                        : ""}
                  </p>
                  <ul className="mt-8 flex-1 space-y-3">
                    {p.features.map((f) => (
                      <li key={f} className="flex items-start gap-2.5 text-sm">
                        <span className={cn("mt-0.5 grid size-5 shrink-0 place-items-center rounded-full", featured ? "bg-brand" : "bg-zpurple/20 text-zpurple-soft")}>
                          <Check className="size-3" />
                        </span>
                        <span className="text-white/75">{f}</span>
                      </li>
                    ))}
                  </ul>
                  <Link href="/signup" className={cn("mt-8 rounded-2xl py-3.5 text-center font-semibold transition hover:-translate-y-0.5", featured ? "bg-brand shadow-[0_0_24px_rgba(147,51,234,0.6)]" : "border border-white/15 bg-white/[0.04] hover:border-zpurple-soft/40")}>
                    {on ? `Get ${OFFER.percent}% off ${p.name}` : `Choose ${p.name}`}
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

/* ------------------------------------------------------------------ */
/* SEO content: plain-language explanation using the words people search */
/* ------------------------------------------------------------------ */

function SeoContent() {
  const blocks = [
    {
      h: "QR code menu for restaurants & cafés",
      p: "Replace printed menu cards with a digital menu card your guests open by scanning a QR code. Update prices, mark dishes sold out and add photos any time — the QR code never changes. Guests can scan and order from the table, and orders reach your kitchen instantly.",
    },
    {
      h: "Billing software for shops & kirana stores",
      p: "Quick Bill is simple billing software for small shops: type any item, add GST, take cash, UPI or card, then print a receipt or send the bill on WhatsApp. No product list needed — or add your catalogue for even faster billing.",
    },
    {
      h: "Room-service QR codes for hotels",
      p: "Put a QR code in every room. Guests browse your room-service menu and order from their phone, and every order shows up on your live order screen with the room number filled in.",
    },
    {
      h: "Store website builder for every business",
      p: "Every ZappShop store gets its own mobile-friendly website with your menu or products, photos, opening hours, location and contact — designed in minutes with themes, colours and a live preview.",
    },
  ];
  const steps = [
    "Sign up, choose your business type and pick a plan.",
    "Add categories, items, prices and photos.",
    "Pick a theme for your digital menu and store website.",
    "Add your tables or rooms and print the QR codes.",
  ];
  return (
    <section id="qr-menu-billing-software" className="relative bg-night px-6 pb-28 text-white">
      <div className="mx-auto max-w-6xl">
        <Reveal className="mx-auto max-w-3xl text-center">
          <Eyebrow>Why ZappShop</Eyebrow>
          <h2 className="mt-6 font-display text-3xl font-bold tracking-tight sm:text-4xl">
            The all-in-one <span className="text-gradient-light">QR menu, ordering and billing software</span> for Indian businesses
          </h2>
          <p className="mt-4 text-white/55">
            ZappShop brings together a QR code menu, table ordering system, GST billing software and a store website builder — so restaurants, cafés, hotels, kirana stores, retail shops and salons can run everything from one simple dashboard.
          </p>
        </Reveal>
        <div className="mt-14 grid gap-5 md:grid-cols-2">
          {blocks.map((b, i) => (
            <Reveal key={b.h} delay={(i % 2) * 0.1}>
              <article className="h-full rounded-3xl border border-white/[0.07] bg-white/[0.03] p-7 transition hover:border-zpurple-soft/30">
                <h3 className="font-display text-xl font-bold">{b.h}</h3>
                <p className="mt-3 leading-relaxed text-white/60">{b.p}</p>
              </article>
            </Reveal>
          ))}
        </div>
        <Reveal className="mt-5">
          <article className="rounded-3xl border border-zpurple-soft/20 bg-gradient-to-br from-zpurple-deep/30 to-transparent p-7 sm:p-9">
            <h3 className="font-display text-2xl font-bold">How to make a QR code menu for your restaurant</h3>
            <ol className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {steps.map((s, i) => (
                <li key={s} className="flex gap-3">
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand text-sm font-bold shadow-[0_0_14px_rgba(147,51,234,0.6)]">{i + 1}</span>
                  <span className="text-white/70">{s}</span>
                </li>
              ))}
            </ol>
          </article>
        </Reveal>
      </div>
    </section>
  );
}

function FAQ() {
  const faqs = FAQS;
  const [open, setOpen] = useState<number | null>(0);
  return (
    <section id="faq" className="scroll-mt-24 bg-night px-6 pb-28 text-white">
      <div className="mx-auto max-w-3xl">
        <Reveal className="text-center">
          <h2 className="font-display text-4xl font-bold tracking-tight">Questions? <span className="text-gradient-light">Answered.</span></h2>
        </Reveal>
        <div className="mt-10 space-y-3">
          {faqs.map(([q, a], i) => (
            <Reveal key={q} delay={i * 0.05}>
              <div className={cn("overflow-hidden rounded-2xl border transition-colors", open === i ? "border-zpurple-soft/40 bg-white/[0.05]" : "border-white/10 bg-white/[0.02]")}>
                <button onClick={() => setOpen(open === i ? null : i)} className="flex w-full items-center justify-between gap-4 px-6 py-5 text-left font-semibold">
                  {q}
                  <motion.span animate={{ rotate: open === i ? 180 : 0 }}>
                    <ChevronDown className="size-5 text-zpurple-soft" />
                  </motion.span>
                </button>
                <motion.div initial={false} animate={{ height: open === i ? "auto" : 0, opacity: open === i ? 1 : 0 }} className="overflow-hidden">
                  <p className="px-6 pb-5 text-white/60">{a}</p>
                </motion.div>
              </div>
            </Reveal>
          ))}
        </div>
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
  const imgY = useTransform(scrollYProgress, [0, 1], ["-15%", "15%"]);
  const scale = useTransform(scrollYProgress, [0, 0.45], [0.88, 1]);
  return (
    <section className="bg-night px-6 pb-20">
      <motion.div ref={ref} style={{ scale }} className="neon-border relative mx-auto max-w-6xl rounded-[2.5rem]">
        <div className="relative overflow-hidden rounded-[2.5rem] px-8 py-24 text-center">
          <motion.div style={{ y: imgY }} className="absolute -inset-y-[20%] inset-x-0">
            <Image src="/images/restaurant.jpg" alt="" fill sizes="100vw" className="object-cover" />
          </motion.div>
          <div className="absolute inset-0 bg-gradient-to-br from-zpurple-deep/90 via-night/85 to-zpurple/80" />
          <div className="relative text-white">
            <Zap className="mx-auto size-12 fill-zpurple-soft text-zpurple-soft drop-shadow-[0_0_16px_rgba(192,132,252,0.9)]" />
            <h2 className="mx-auto mt-6 max-w-2xl font-display text-4xl font-bold tracking-tight sm:text-6xl">
              Your shop, online in <span className="neon-pink">5 minutes.</span>
            </h2>
            <p className="mx-auto mt-4 max-w-lg text-lg text-white/70">Plans from ₹999/month. UPI AutoPay or card. Cancel anytime.</p>
            <Magnetic className="mt-10">
              <Link href="/signup" className="inline-flex items-center gap-2 rounded-2xl bg-white px-8 py-4 font-bold text-zpurple shadow-[0_0_40px_rgba(216,180,254,0.6)] transition hover:shadow-[0_0_60px_rgba(216,180,254,0.9)]">
                Create my store <ArrowRight className="size-5" />
              </Link>
            </Magnetic>
          </div>
        </div>
      </motion.div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-t border-white/10 bg-night px-6 py-12 text-white">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-6 md:flex-row">
        <Logo light />
        <div className="flex flex-wrap justify-center gap-6 text-sm text-white/50">
          <a href="#features" className="hover:text-zpurple-soft">Features</a>
          <a href="#pricing" className="hover:text-zpurple-soft">Pricing</a>
          <Link href="/login" className="hover:text-zpurple-soft">Log in</Link>
          <Link href="/signup" className="hover:text-zpurple-soft">Sign up</Link>
          <Link href="/contact#message" className="hover:text-zpurple-soft">Contact</Link>
        </div>
        <p className="text-sm text-white/35">© ZappShop. Made in India · Photos: Unsplash</p>
      </div>
      <div className="mx-auto mt-8 flex max-w-6xl flex-wrap items-center justify-center gap-x-8 gap-y-3 text-sm text-white/60">
        <a href={`tel:+${BUSINESS.whatsapp}`} className="inline-flex items-center gap-2 hover:text-zpurple-soft">
          <Phone className="size-4 text-zpurple-soft" /> {BUSINESS.phone}
        </a>
        <a href={`https://wa.me/${BUSINESS.whatsapp}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 hover:text-zpurple-soft">
          <MessageCircle className="size-4 text-zpurple-soft" /> WhatsApp us
        </a>
        <a href={`mailto:${BUSINESS.email}`} className="inline-flex items-center gap-2 hover:text-zpurple-soft">
          <Mail className="size-4 text-zpurple-soft" /> {BUSINESS.email}
        </a>
      </div>
      <nav className="mx-auto mt-8 flex max-w-6xl flex-wrap justify-center gap-x-6 gap-y-2 border-t border-white/5 pt-6 text-xs text-white/40" aria-label="Legal">
        {LEGAL_PAGES.map((p) => (
          <Link key={p.href} href={p.href} className="hover:text-zpurple-soft">{p.title}</Link>
        ))}
      </nav>
    </footer>
  );
}

/* ------------------------------------------------------------------ */

export default function Landing() {
  const { scrollYProgress } = useScroll();
  const progress = useSpring(scrollYProgress, { stiffness: 120, damping: 24 });
  const offer = useOffer();
  return (
    <main className="relative overflow-x-clip bg-night">
      {offer.active && <OfferBar left={offer.left} />}
      <motion.div style={{ scaleX: progress }} className={cn("fixed inset-x-0 z-50 h-[3px] origin-left bg-gradient-to-r from-zpurple-deep via-zpurple-mid to-zpink shadow-[0_0_12px_rgba(168,85,247,0.9)]", offer.active ? "top-10" : "top-0")} />
      <Navbar offset={offer.active} />
      <Hero />
      <PhotoMarquee />
      <ScanStory />
      <Features />
      <HowItWorks />
      <Shops />
      <Stats />
      <Pricing offer={offer} />
      <FAQ />
      <SeoContent />
      <CTA />
      <Footer />
      <WhatsAppChat />
    </main>
  );
}
