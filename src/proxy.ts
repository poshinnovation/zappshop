import { NextResponse, type NextRequest } from "next/server";

/**
 * Subdomain routing:
 *   zappshop.com / www.zappshop.com → marketing site
 *   app.zappshop.com               → store owner portal (/dashboard)
 *   admin.zappshop.com             → super admin portal (/admin)
 *   <store>.zappshop.com           → that store's public website (/s/<store>)
 * Locally the same works with e.g. http://chai-co.localhost:3005
 */
const ROOT = (process.env.NEXT_PUBLIC_ROOT_DOMAIN ?? "localhost:3005").toLowerCase();

export function proxy(req: NextRequest) {
  const host = (req.headers.get("host") ?? "").toLowerCase();
  const { pathname } = req.nextUrl;

  if (host === ROOT || host === `www.${ROOT}` || !host.endsWith(`.${ROOT}`)) return NextResponse.next();

  const sub = host.slice(0, -(ROOT.length + 1));

  if (sub === "app") {
    if (pathname === "/") return NextResponse.redirect(new URL("/dashboard", req.url));
    return NextResponse.next();
  }
  if (sub === "admin") {
    if (pathname === "/") return NextResponse.redirect(new URL("/admin", req.url));
    return NextResponse.next();
  }
  // Store pages: / (website), /token (order number screen), /board (TV menu)
  if (pathname === "/" || pathname === "/token" || pathname === "/board") {
    const url = req.nextUrl.clone();
    url.pathname = `/s/${sub}${pathname === "/" ? "" : pathname}`;
    return NextResponse.rewrite(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next|api|favicon.ico|.*\\..*).*)"],
};
