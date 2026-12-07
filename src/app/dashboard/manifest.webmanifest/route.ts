/** Install manifest for the owner dashboard ("Install app" → ZappShop app on the home screen). */
export function GET() {
  return Response.json(
    {
      name: "ZappShop",
      short_name: "ZappShop",
      description: "Your shop: Quick Bill, orders, menu and QR codes.",
      id: "/dashboard",
      start_url: "/dashboard",
      scope: "/dashboard",
      display: "standalone",
      orientation: "any",
      background_color: "#ffffff",
      theme_color: "#9333ea",
      icons: [
        { src: "/kitchen/app-icon/192", sizes: "192x192", type: "image/png", purpose: "any" },
        { src: "/kitchen/app-icon/512", sizes: "512x512", type: "image/png", purpose: "any" },
        { src: "/kitchen/app-icon/512", sizes: "512x512", type: "image/png", purpose: "maskable" },
        { src: "/apple-icon", sizes: "180x180", type: "image/png" },
      ],
      shortcuts: [
        { name: "Quick Bill", url: "/dashboard/billing" },
        { name: "Live orders", url: "/dashboard/orders" },
      ],
    },
    { headers: { "Content-Type": "application/manifest+json", "Cache-Control": "public, max-age=3600" } },
  );
}
