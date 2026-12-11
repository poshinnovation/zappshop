"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Send, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { BUSINESS } from "@/lib/legal";

/**
 * Floating "ZappShop Assistant" bubble (bottom-right). Visitors pick a quick
 * question or type their own; Send opens WhatsApp with the message ready,
 * addressed to BUSINESS.whatsapp, so it lands straight in your WhatsApp chats.
 */

const QUICK = [
  { label: "📋 Book a free demo", text: "Hi ZappShop! I’d like a free demo of the QR menu and billing app." },
  { label: "💰 Plans & pricing", text: "Hi ZappShop! Please tell me about your plans and pricing." },
  { label: "🛠️ Help with my store", text: "Hi ZappShop! I need help with my store." },
  { label: "🖨️ Printer / billing help", text: "Hi ZappShop! I need help with bill printing / Quick Bill." },
];

function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} fill="currentColor" aria-hidden="true">
      <path d="M16.004 3C8.837 3 3.004 8.832 3.004 16c0 2.293.6 4.533 1.74 6.507L3 29l6.65-1.712A12.94 12.94 0 0 0 16.004 29C23.17 29 29 23.168 29 16S23.17 3 16.004 3Zm0 23.636a10.6 10.6 0 0 1-5.4-1.478l-.388-.23-3.946 1.016 1.054-3.846-.252-.4A10.58 10.58 0 0 1 5.4 16c0-5.848 4.757-10.605 10.604-10.605C21.85 5.395 26.6 10.152 26.6 16s-4.75 10.636-10.596 10.636Zm5.815-7.94c-.319-.16-1.886-.93-2.178-1.037-.292-.106-.505-.16-.717.16-.213.318-.823 1.036-1.01 1.25-.185.212-.371.239-.69.08-.319-.16-1.346-.497-2.564-1.583-.948-.845-1.588-1.889-1.774-2.208-.186-.319-.02-.491.14-.65.143-.142.318-.371.478-.557.159-.186.212-.319.318-.531.107-.213.054-.399-.026-.558-.08-.16-.717-1.728-.983-2.366-.259-.62-.522-.536-.717-.546l-.611-.01a1.17 1.17 0 0 0-.85.398c-.292.32-1.116 1.091-1.116 2.66s1.142 3.085 1.302 3.298c.16.213 2.248 3.432 5.446 4.813.761.329 1.355.525 1.818.672.764.243 1.459.209 2.009.127.613-.092 1.886-.771 2.152-1.516.266-.744.266-1.382.186-1.515-.08-.133-.292-.213-.611-.372Z" />
    </svg>
  );
}

export function WhatsAppChat() {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [nudge, setNudge] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // A small "Need help?" hint after a few seconds, once per visit.
  useEffect(() => {
    if (sessionStorage.getItem("zs-chat-nudged")) return;
    const t = setTimeout(() => {
      setNudge(true);
      sessionStorage.setItem("zs-chat-nudged", "1");
    }, 6000);
    return () => clearTimeout(t);
  }, []);

  function toggle(next: boolean) {
    setOpen(next);
    setNudge(false);
    if (next) setTimeout(() => inputRef.current?.focus(), 250);
  }

  function send(message: string) {
    const msg = message.trim();
    if (!msg) return;
    const page = typeof window !== "undefined" ? window.location.href : "";
    const full = page ? `${msg}\n\n(sent from ${page})` : msg;
    window.open(`https://wa.me/${BUSINESS.whatsapp}?text=${encodeURIComponent(full)}`, "_blank", "noopener,noreferrer");
    setText("");
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    send(text);
  }

  return (
    <div className="fixed bottom-5 right-5 z-[60] flex flex-col items-end gap-3 print:hidden">
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 320, damping: 28 }}
            className="w-[min(22rem,calc(100vw-2.5rem))] origin-bottom-right overflow-hidden rounded-3xl bg-white text-ink shadow-2xl shadow-black/30 ring-1 ring-black/5"
            role="dialog"
            aria-label="Chat with ZappShop on WhatsApp"
          >
            <div className="flex items-center gap-3 bg-gradient-to-r from-zpurple-deep to-zpurple px-4 py-3.5 text-white">
              <span className="relative grid size-10 shrink-0 place-items-center rounded-full bg-white/15 text-lg font-bold">
                Z
                <span className="absolute bottom-0 right-0 size-3 rounded-full border-2 border-zpurple bg-emerald-400" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-bold leading-tight">ZappShop Assistant</p>
                <p className="text-xs text-white/75">Online · usually replies in a few minutes</p>
              </div>
              <button type="button" onClick={() => toggle(false)} className="grid size-8 place-items-center rounded-full hover:bg-white/15" aria-label="Close chat">
                <X className="size-5" />
              </button>
            </div>

            <div className="space-y-3 bg-[#efeae2] px-4 py-4">
              <div className="max-w-[85%] rounded-2xl rounded-tl-sm bg-white px-3.5 py-2.5 text-sm shadow-sm">
                👋 Hi! I’m the ZappShop assistant.
                <br />
                How can we help with your QR menu, orders or billing today?
              </div>
              <div className="flex flex-wrap gap-2">
                {QUICK.map((q) => (
                  <button
                    key={q.label}
                    type="button"
                    onClick={() => send(q.text)}
                    className="rounded-full border border-zpurple/25 bg-white px-3 py-1.5 text-xs font-semibold text-zpurple transition hover:bg-zpurple hover:text-white"
                  >
                    {q.label}
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={onSubmit} className="flex items-end gap-2 border-t border-ink/5 bg-white p-3">
              <textarea
                ref={inputRef}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    send(text);
                  }
                }}
                rows={1}
                maxLength={1000}
                placeholder="Type your message…"
                className="max-h-28 min-h-10 flex-1 resize-none rounded-2xl bg-mist px-3.5 py-2.5 text-sm outline-none placeholder:text-ink/40 focus:ring-2 focus:ring-zpurple-soft/60"
              />
              <button
                type="submit"
                disabled={!text.trim()}
                className="grid size-10 shrink-0 place-items-center rounded-full bg-[#25D366] text-white transition hover:brightness-95 disabled:opacity-40"
                aria-label="Send on WhatsApp"
              >
                <Send className="size-4" />
              </button>
            </form>
            <p className="bg-white pb-2.5 text-center text-[11px] text-ink/40">Opens WhatsApp to chat with our team</p>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="flex items-center gap-3">
        <AnimatePresence>
          {nudge && !open && (
            <motion.button
              type="button"
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 10 }}
              onClick={() => toggle(true)}
              className="rounded-2xl rounded-br-sm bg-white px-3.5 py-2 text-sm font-semibold text-ink shadow-xl shadow-black/20"
            >
              Need help? Chat with us 💬
            </motion.button>
          )}
        </AnimatePresence>
        <button
          type="button"
          onClick={() => toggle(!open)}
          className="relative grid size-14 place-items-center rounded-full bg-[#25D366] text-white shadow-[0_8px_30px_rgba(37,211,102,0.55)] transition hover:scale-105 active:scale-95"
          aria-label={open ? "Close chat" : "Chat with us on WhatsApp"}
          aria-expanded={open}
        >
          {!open && <span className="absolute inset-0 animate-ping rounded-full bg-[#25D366] opacity-30" />}
          {open ? <X className="relative size-6" /> : <WhatsAppIcon className="relative size-8" />}
        </button>
      </div>
    </div>
  );
}
