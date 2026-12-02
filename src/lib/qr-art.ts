"use client";

import QRCode from "qrcode";
import type { QrDesign } from "./types";

/** Defaults for stores that haven't designed their QR yet. */
export function qrDesignOf(q: Partial<QrDesign> | undefined): QrDesign {
  return {
    template: "classic",
    dots: "rounded",
    eyes: "rounded",
    colorMode: "brand",
    fg: "#1e293b",
    bg: "#ffffff",
    logoCenter: true,
    showHeader: true,
    showLabel: true,
    headline: "Scan to see the menu & order",
    footer: "",
    ...q,
  };
}

type CardInput = {
  url: string;
  storeName: string;
  label: string | null; // "Table T1", or null for the main QR
  logo: string;
  primary: string;
  accent: string;
  design: QrDesign;
};

const imgCache = new Map<string, Promise<HTMLImageElement | null>>();
function loadImage(src: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  if (!imgCache.has(src)) {
    imgCache.set(
      src,
      new Promise((resolve) => {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = src;
      }),
    );
  }
  return imgCache.get(src)!;
}

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

/** Draw a styled QR code (no quiet zone) into a square at x,y of the given size. */
function drawQr(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, d: QrDesign, primary: string, accent: string, logo: HTMLImageElement | null, bg: string) {
  const qr = QRCode.create(text, { errorCorrectionLevel: d.logoCenter ? "H" : "M" });
  const n = qr.modules.size;
  const cell = size / n;
  const ink: string | CanvasGradient =
    d.colorMode === "brand"
      ? (() => {
          const g = ctx.createLinearGradient(x, y, x + size, y + size);
          g.addColorStop(0, primary);
          g.addColorStop(1, accent);
          return g;
        })()
      : d.fg;
  ctx.fillStyle = ink;

  const inEye = (r: number, c: number) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
  // Leave the middle clear for the logo (error correction H covers it).
  const hole = d.logoCenter && logo ? Math.ceil(n * 0.22) | 1 : 0;
  const h0 = (n - hole) / 2;
  const inHole = (r: number, c: number) => hole > 0 && r >= h0 - 0.5 && r < h0 + hole - 0.5 && c >= h0 - 0.5 && c < h0 + hole - 0.5;

  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!qr.modules.get(r, c) || inEye(r, c) || inHole(r, c)) continue;
      const px = x + c * cell;
      const py = y + r * cell;
      if (d.dots === "dots") {
        ctx.beginPath();
        ctx.arc(px + cell / 2, py + cell / 2, cell * 0.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (d.dots === "rounded") {
        rr(ctx, px + cell * 0.04, py + cell * 0.04, cell * 0.92, cell * 0.92, cell * 0.38);
        ctx.fill();
      } else {
        ctx.fillRect(px, py, cell + 0.5, cell + 0.5);
      }
    }
  }

  // Finder "eyes"
  const eye = (r: number, c: number) => {
    const ex = x + c * cell;
    const ey = y + r * cell;
    const s7 = cell * 7;
    const s3 = cell * 3;
    ctx.save();
    if (d.eyes === "circle") {
      ctx.beginPath();
      ctx.arc(ex + s7 / 2, ey + s7 / 2, s7 / 2, 0, Math.PI * 2);
      ctx.arc(ex + s7 / 2, ey + s7 / 2, s7 / 2 - cell, 0, Math.PI * 2, true);
      ctx.fill("evenodd");
      ctx.beginPath();
      ctx.arc(ex + s7 / 2, ey + s7 / 2, s3 / 2 + cell * 0.1, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const ro = d.eyes === "rounded" ? cell * 2.2 : 0;
      const ri = d.eyes === "rounded" ? cell * 1.4 : 0;
      rr(ctx, ex, ey, s7, s7, ro);
      ctx.fill();
      ctx.fillStyle = bg;
      rr(ctx, ex + cell, ey + cell, s7 - 2 * cell, s7 - 2 * cell, ro * 0.6);
      ctx.fill();
      ctx.fillStyle = ink;
      rr(ctx, ex + cell * 2, ey + cell * 2, s3, s3, ri);
      ctx.fill();
    }
    ctx.restore();
  };
  eye(0, 0);
  eye(0, n - 7);
  eye(n - 7, 0);

  if (hole && logo) {
    const ls = hole * cell;
    const lx = x + (size - ls) / 2;
    const ly = y + (size - ls) / 2;
    ctx.save();
    rr(ctx, lx, ly, ls, ls, ls * 0.22);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    rr(ctx, lx + ls * 0.08, ly + ls * 0.08, ls * 0.84, ls * 0.84, ls * 0.18);
    ctx.clip();
    drawCover(ctx, logo, lx + ls * 0.08, ly + ls * 0.08, ls * 0.84, ls * 0.84);
    ctx.restore();
  }
}

function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const s = Math.max(w / img.width, h / img.height);
  const iw = img.width * s;
  const ih = img.height * s;
  ctx.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
}

/** Single line of text, shrunk to fit the width. */
function text(ctx: CanvasRenderingContext2D, str: string, cx: number, y: number, maxW: number, size: number, weight: number, color: string) {
  if (!str) return;
  let s = size;
  do {
    ctx.font = `${weight} ${s}px "Plus Jakarta Sans", system-ui, -apple-system, "Segoe UI", sans-serif`;
    s -= 2;
  } while (ctx.measureText(str).width > maxW && s > 12);
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(str, cx, y);
}

function logoBadge(ctx: CanvasRenderingContext2D, logo: HTMLImageElement | null, initial: string, cx: number, cy: number, r: number, ring: string, fill: string | CanvasGradient, initialColor: string) {
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,.25)";
  ctx.shadowBlur = r * 0.4;
  ctx.shadowOffsetY = r * 0.12;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = ring;
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.88, 0, Math.PI * 2);
  ctx.clip();
  if (logo) drawCover(ctx, logo, cx - r, cy - r, r * 2, r * 2);
  else {
    ctx.fillStyle = fill;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    text(ctx, initial, cx, cy + r * 0.04, r * 1.4, r * 1.05, 800, initialColor);
  }
  ctx.restore();
}

export const QR_CARD = { w: 1000, h: 1400 };

/** Render a full printable QR card (1000×1400) and return the canvas. */
export async function renderQrCard(input: CardInput): Promise<HTMLCanvasElement> {
  const { w: W, h: H } = QR_CARD;
  const d = input.design;
  const logo = await loadImage(input.logo);
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, input.primary);
  grad.addColorStop(1, input.accent);
  const initial = (input.storeName.trim()[0] ?? "Z").toUpperCase();
  const qrBg = d.colorMode === "custom" ? d.bg : "#ffffff";

  const t = d.template;
  const dark = t === "dark";
  const bold = t === "bold";
  const minimal = t === "minimal";

  // Background
  if (bold) {
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = "#fff";
    ctx.beginPath(); ctx.arc(W * 0.9, H * 0.08, 260, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(W * 0.05, H * 0.95, 200, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  } else if (dark) {
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(0, 0, W, H);
    ctx.lineWidth = 14;
    ctx.strokeStyle = grad;
    ctx.shadowColor = input.accent;
    ctx.shadowBlur = 40;
    rr(ctx, 30, 30, W - 60, H - 60, 70);
    ctx.stroke();
    ctx.shadowBlur = 0;
  } else {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);
    if (!minimal) {
      ctx.lineWidth = 10;
      ctx.strokeStyle = grad;
      rr(ctx, 24, 24, W - 48, H - 48, 64);
      ctx.stroke();
    }
  }

  const light = bold || dark;
  const textMain = light ? "#ffffff" : "#1e293b";
  const textSoft = light ? "rgba(255,255,255,.78)" : "#64748b";

  let y = minimal ? 90 : 80;

  // Header: logo + name
  if (d.showHeader) {
    if (t === "classic") {
      ctx.save();
      rr(ctx, 24, 24, W - 48, 330, 64);
      ctx.clip();
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, 360);
      ctx.restore();
      logoBadge(ctx, logo, initial, W / 2, 150, 82, "#ffffff", grad, "#ffffff");
      text(ctx, input.storeName, W / 2, 285, W - 160, 58, 800, "#ffffff");
      y = 400;
    } else {
      logoBadge(ctx, logo, initial, W / 2, y + 70, minimal ? 60 : 78, light ? "rgba(255,255,255,.95)" : "#ffffff", input.primary, "#ffffff");
      text(ctx, input.storeName, W / 2, y + 190, W - 160, minimal ? 46 : 56, 800, minimal ? "#1e293b" : textMain);
      y += 250;
    }
  } else {
    y = minimal ? 110 : 120;
  }

  // Headline
  if (d.headline) {
    text(ctx, d.headline, W / 2, y + 20, W - 180, 40, 700, textSoft);
    y += 70;
  }

  // QR panel
  const label = d.showLabel ? input.label : null;
  const room = H - y - (label ? 250 : 120) - (d.footer ? 70 : 0) - 60;
  const qrSize = Math.max(380, Math.min(minimal ? 680 : 600, room - 80));
  const pad = qrSize * 0.09;
  const px = (W - qrSize) / 2;
  const py = y + 10;
  ctx.save();
  ctx.shadowColor = light ? "rgba(0,0,0,.35)" : "rgba(147,51,234,.25)";
  ctx.shadowBlur = 50;
  ctx.shadowOffsetY = 18;
  rr(ctx, px - pad, py, qrSize + pad * 2, qrSize + pad * 2, 48);
  ctx.fillStyle = qrBg;
  ctx.fill();
  ctx.restore();
  drawQr(ctx, input.url, px, py + pad, qrSize, d, input.primary, input.accent, logo, qrBg);
  y = py + qrSize + pad * 2 + 30;

  // Label (e.g. Table T4)
  if (label) {
    if (minimal) {
      text(ctx, label, W / 2, y + 70, W - 160, 110, 800, "#1e293b");
    } else {
      const lw = Math.min(W - 200, 160 + label.length * 52);
      ctx.save();
      rr(ctx, (W - lw) / 2, y + 10, lw, 130, 65);
      ctx.fillStyle = light ? "#ffffff" : grad;
      ctx.fill();
      ctx.restore();
      text(ctx, label, W / 2, y + 77, lw - 60, 84, 800, light ? input.primary : "#ffffff");
    }
    y += 170;
  }

  // Footer
  if (d.footer) {
    text(ctx, d.footer, W / 2, y + 30, W - 160, 34, 600, textSoft);
  }

  text(ctx, "Powered by ZappShop", W / 2, H - (minimal ? 50 : 70), W - 200, 22, 600, light ? "rgba(255,255,255,.55)" : "#94a3b8");
  return c;
}

export async function qrCardDataUrl(input: CardInput, scale = 1): Promise<string> {
  const c = await renderQrCard(input);
  if (scale === 1) return c.toDataURL("image/png");
  const s = document.createElement("canvas");
  s.width = Math.round(c.width * scale);
  s.height = Math.round(c.height * scale);
  s.getContext("2d")!.drawImage(c, 0, 0, s.width, s.height);
  return s.toDataURL("image/png");
}
