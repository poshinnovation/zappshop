"use client";

import QRCode from "qrcode";
import { useEffect, useState } from "react";

export function useQr(text: string, dark = "#1e293b") {
  const [src, setSrc] = useState("");
  useEffect(() => {
    if (!text) return;
    QRCode.toDataURL(text, { width: 600, margin: 1, color: { dark, light: "#ffffff" }, errorCorrectionLevel: "M" }).then(setSrc);
  }, [text, dark]);
  return src;
}

export function QrImage({ text, className, dark }: { text: string; className?: string; dark?: string }) {
  const src = useQr(text, dark);
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img src={src} alt={`QR code for ${text}`} className={className} /> : <div className={className} />;
}

export function storeUrl(slug: string, table?: string) {
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  return `${origin}/s/${slug}${table ? `?table=${encodeURIComponent(table)}` : ""}`;
}
