import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Create your free QR menu & billing account",
  description: "Sign up free and set up your QR code menu, table ordering, billing and store website in under 5 minutes. No credit card needed.",
  alternates: { canonical: "/signup" },
};

export default function Layout({ children }: LayoutProps<"/signup">) {
  return children;
}
