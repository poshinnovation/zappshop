import type { Metadata } from "next";
import { Plus_Jakarta_Sans, Playfair_Display, Space_Grotesk } from "next/font/google";
import { Toaster } from "@/components/ui";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({ variable: "--font-jakarta", subsets: ["latin"] });
const playfair = Playfair_Display({ variable: "--font-playfair", subsets: ["latin"] });
const grotesk = Space_Grotesk({ variable: "--font-grotesk", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "ZappShop — QR menus, billing & store management for every shop",
  description:
    "Create QR menus, take table orders, make bills in seconds and launch your store website. One dashboard for restaurants, hotels, retail and every kind of shop.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${jakarta.variable} ${playfair.variable} ${grotesk.variable} h-full`}>
      <body className="min-h-full flex flex-col">
        {children}
        <Toaster />
      </body>
    </html>
  );
}
