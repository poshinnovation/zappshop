import type { Metadata } from "next";
import { ContactBlock, LegalPage } from "@/components/LegalPage";
import { BUSINESS } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Refund & Cancellation Policy",
  description: "How cancellations and refunds work for ZappShop subscriptions.",
  alternates: { canonical: "/refund-policy" },
};

export default function RefundPolicy() {
  return (
    <LegalPage
      title="Refund & Cancellation Policy"
      intro={`${BUSINESS.brand} offers two plans, Starter and Pro, paid monthly, every 6 months or yearly. This policy covers all of them.`}
    >
      <h2>1. Cancelling</h2>
      <ul>
        <li>You can cancel a paid plan at any time from your dashboard (Settings → Subscription → Cancel autopay), in your UPI app, or by emailing us. No cancellation fee.</li>
        <li>After cancelling, you keep paid features until the end of the period you have already paid for. Your store is then paused until you renew; your menu, orders and bills are kept.</li>
        <li>You will not be charged again after cancelling.</li>
      </ul>

      <h2>2. Refunds</h2>
      <ul>
        <li>Subscription fees are paid in advance and are generally non-refundable for the period already started, including unused days.</li>
        <li>
          We give a <b>full refund</b> if: you were charged twice for the same period; you were charged after cancelling; or a payment went through but your plan was not
          activated and we could not fix it within 3 working days.
        </li>
        <li>Request a refund within 7 days of the charge by writing to <a href={`mailto:${BUSINESS.email}`}>{BUSINESS.email}</a> with your registered email and payment reference.</li>
        <li>Approved refunds are sent to the original payment method within 5 to 7 working days. Your bank may take a little longer to show it.</li>
      </ul>

      <h2>3. Payments between stores and their customers</h2>
      <p>
        Money that a store’s customers pay for food or goods (by UPI, cash or card) goes directly to that store. {BUSINESS.brand} does not receive or hold it, so
        refunds for those purchases must be requested from the store.
      </p>

      <ContactBlock />
    </LegalPage>
  );
}
