import type { Metadata } from "next";
import { ContactBlock, LegalPage } from "@/components/LegalPage";
import { BUSINESS } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Shipping & Delivery Policy",
  description: "ZappShop is an online software service. Here is how and when you get access after paying.",
  alternates: { canonical: "/shipping-policy" },
};

export default function ShippingPolicy() {
  return (
    <LegalPage title="Shipping & Delivery Policy" intro={`${BUSINESS.brand} is an online software service. Nothing physical is shipped.`}>
      <h2>1. How you receive the service</h2>
      <ul>
        <li>Everything is delivered online through your account at zappshop.com. There are no shipping charges.</li>
        <li>Your plan is active immediately after a successful payment.</li>
        <li>Paid plans (Starter and Pro) are activated on your account as soon as your payment is confirmed, normally within a few minutes and at most within 24 hours.</li>
        <li>Your plan and its renewal date are shown under Settings in your dashboard. A payment receipt is sent to your registered email.</li>
      </ul>

      <h2>2. QR codes and printing</h2>
      <p>
        QR codes are provided as downloadable images and a print-ready page. You can print them yourself or at any local printer. We do not print or courier
        physical QR stands or cards.
      </p>

      <h2>3. If you don’t get access</h2>
      <p>
        If your plan is not active within 24 hours of a successful payment, contact us with your registered email and payment reference. We will activate it or
        refund you as described in our Refund &amp; Cancellation Policy.
      </p>

      <ContactBlock />
    </LegalPage>
  );
}
