import { ImageResponse } from "next/og";

// The preview image shown when the site is shared on WhatsApp, Facebook, LinkedIn, X, etc.
export const alt = "ZappShop — QR code menu, ordering and billing software for restaurants and shops in India";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 72, color: "white", background: "radial-gradient(circle at 80% 20%, #6d28d9 0%, #2a0f55 35%, #0b0716 70%)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <div style={{ width: 72, height: 72, borderRadius: 20, display: "flex", alignItems: "center", justifyContent: "center", background: "linear-gradient(135deg, #6d28d9, #a855f7)", boxShadow: "0 0 40px rgba(168,85,247,0.8)" }}>
            <svg width="42" height="42" viewBox="0 0 24 24" fill="white">
              <path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z" />
            </svg>
          </div>
          <div style={{ fontSize: 44, fontWeight: 800 }}>ZappShop</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 68, fontWeight: 800, lineHeight: 1.05, maxWidth: 980 }}>QR menu, ordering & billing for every shop</div>
          <div style={{ marginTop: 22, fontSize: 30, color: "#d8b4fe" }}>Restaurants · Cafés · Hotels · Kirana · Retail · Salons</div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 28 }}>
          <div style={{ width: 14, height: 14, borderRadius: 99, background: "#f472b6", boxShadow: "0 0 18px #f472b6" }} />
          Plans from ₹999/month · Made in India · zappshop.com
        </div>
      </div>
    ),
    size,
  );
}
