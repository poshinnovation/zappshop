/** Install manifest for the kitchen screen ("Add to Home screen" → ZappShop Kitchen app). */
export function GET() {
  return Response.json(
    {
      name: "ZappShop Kitchen",
      short_name: "Kitchen",
      description: "Live kitchen order screen with sound alerts.",
      id: "/kitchen",
      start_url: "/kitchen",
      scope: "/kitchen",
      display: "standalone",
      orientation: "any",
      background_color: "#0b0716",
      theme_color: "#0b0716",
      icons: [
        { src: "/apple-icon", sizes: "180x180", type: "image/png", purpose: "any" },
        { src: "/icon", sizes: "64x64", type: "image/png" },
      ],
    },
    { headers: { "Content-Type": "application/manifest+json", "Cache-Control": "public, max-age=3600" } },
  );
}
