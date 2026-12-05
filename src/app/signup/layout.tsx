import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Create your QR menu & billing account",
  description: "Sign up, pick Starter or Pro, and set up your QR code menu, table ordering, billing and store website in under 5 minutes.",
  alternates: { canonical: "/signup" },
};

export default function Layout({ children }: LayoutProps<"/signup">) {
  return children;
}
