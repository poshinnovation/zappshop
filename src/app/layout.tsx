import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans, Playfair_Display, Space_Grotesk } from "next/font/google";
import { Toaster } from "@/components/ui";
import { NativePrinterPicker, PrintHelp, PrintStatus } from "@/components/PrintHelp";
import { PromoCapture } from "@/components/PromoCapture";
import { KEYWORDS, SITE } from "@/lib/site";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({ variable: "--font-jakarta", subsets: ["latin"] });
const playfair = Playfair_Display({ variable: "--font-playfair", subsets: ["latin"] });
const grotesk = Space_Grotesk({ variable: "--font-grotesk", subsets: ["latin"] });

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: { default: SITE.title, template: `%s | ${SITE.name}` },
  description: SITE.description,
  keywords: KEYWORDS,
  applicationName: SITE.name,
  category: "business",
  authors: [{ name: SITE.name, url: SITE.url }],
  creator: SITE.name,
  publisher: SITE.name,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    locale: SITE.locale,
    url: SITE.url,
    siteName: SITE.name,
    title: SITE.title,
    description: SITE.description,
  },
  twitter: {
    card: "summary_large_image",
    site: SITE.twitter,
    title: SITE.title,
    description: SITE.description,
  },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1 },
  },
  // Google Search Console ownership (HTML tag method; the HTML file in /public also verifies).
  verification: { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION || "WwdvefwPp3S_nSxHhWDAqx5MQmJB6ERsqceKtsnsA4Y" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#0b0716",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-IN" className={`${jakarta.variable} ${playfair.variable} ${grotesk.variable} h-full`}>
      <body className="min-h-full flex flex-col">
        {children}
        <Toaster />
        <PrintHelp />
        <PrintStatus />
        <NativePrinterPicker />
        <PromoCapture />
      </body>
    </html>
  );
}
