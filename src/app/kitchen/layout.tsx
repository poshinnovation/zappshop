import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "Kitchen screen",
  robots: { index: false, follow: false },
  manifest: "/kitchen/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Kitchen", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: "#0b0716",
  viewportFit: "cover",
};

/**
 * Runs as soon as the page starts loading (before the app itself): sets up the
 * app helper and catches Chrome's one-time "can install" signal, which often
 * comes before the kitchen screen has finished loading and was being missed.
 */
const EARLY = `(function(){try{
if("serviceWorker" in navigator){navigator.serviceWorker.register("/kitchen-sw.js",{scope:"/kitchen"}).catch(function(){});}
window.addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.__zsInstall=e;window.dispatchEvent(new Event("zs-install"));});
window.addEventListener("appinstalled",function(){window.__zsInstall=null;try{localStorage.setItem("zappshop-kitchen-installed","1")}catch(_){}window.dispatchEvent(new Event("zs-install"));});
}catch(_){}})();`;

export default function Layout({ children }: LayoutProps<"/kitchen">) {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: EARLY }} />
      {children}
    </>
  );
}
