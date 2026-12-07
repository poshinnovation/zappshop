import type { Metadata } from "next";
import { DashboardGate } from "@/components/portal/DashboardGate";

export const metadata: Metadata = {
  title: "Dashboard",
  robots: { index: false, follow: false },
  manifest: "/dashboard/manifest.webmanifest",
  appleWebApp: { capable: true, title: "ZappShop", statusBarStyle: "default" },
};

// The portal waits for the signed-in user before rendering, so navigations into it may block.
export const instant = false;

/**
 * Runs as soon as the page starts loading: sets up the app helper and catches
 * Chrome's one-time "can install" signal so the "Install app" button works.
 */
const EARLY = `(function(){try{
if("serviceWorker" in navigator){navigator.serviceWorker.register("/kitchen-sw.js",{scope:"/dashboard"}).catch(function(){});}
window.addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.__zsInstall=e;window.dispatchEvent(new Event("zs-install"));});
window.addEventListener("appinstalled",function(){window.__zsInstall=null;try{localStorage.setItem("zappshop-owner-installed","1")}catch(_){}window.dispatchEvent(new Event("zs-install"));});
}catch(_){}})();`;

export default function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: EARLY }} />
      <DashboardGate>{children}</DashboardGate>
    </>
  );
}
