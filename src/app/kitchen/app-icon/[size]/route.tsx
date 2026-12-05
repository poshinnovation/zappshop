import { ImageResponse } from "next/og";

/** Kitchen app icons at the sizes Chrome needs before it offers "Install app" (192 and 512). */
export async function GET(_req: Request, { params }: { params: Promise<{ size: string }> }) {
  const n = (await params).size === "512" ? 512 : 192;
  const glyph = Math.round(n * 0.52);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "linear-gradient(135deg, #6d28d9, #9333ea 55%, #a855f7)" }}>
        <svg width={glyph} height={glyph} viewBox="0 0 24 24" fill="white">
          <path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z" />
        </svg>
      </div>
    ),
    { width: n, height: n, headers: { "Cache-Control": "public, max-age=86400, immutable" } },
  );
}
