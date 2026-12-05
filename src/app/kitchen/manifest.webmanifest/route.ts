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
        { src: "/kitchen/app-icon/192", sizes: "192x192", type: "image/png", purpose: "any" },
        { src: "/kitchen/app-icon/512", sizes: "512x512", type: "image/png", purpose: "any" },
        { src: "/kitchen/app-icon/512", sizes: "512x512", type: "image/png", purpose: "maskable" },
        { src: "/apple-icon", sizes: "180x180", type: "image/png" },
      ],
    },
    { headers: { "Content-Type": "application/manifest+json", "Cache-Control": "public, max-age=3600" } },
  );
}
