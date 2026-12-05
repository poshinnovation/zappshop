import type { Metadata } from "next";
import Link from "next/link";
import { ContactBlock, LegalPage } from "@/components/LegalPage";
import { BUSINESS } from "@/lib/legal";
import { PLANS, inr, PLAN_PRICES } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Terms & Conditions",
  description: "The terms for using ZappShop's QR menu, ordering, billing and store website service.",
  alternates: { canonical: "/terms" },
};

export default function Terms() {
  return (
    <LegalPage
      title="Terms & Conditions"
      intro={`These terms are an agreement between you and ${BUSINESS.legalName} ("we", "us"), which operates ${BUSINESS.brand} at zappshop.com. By creating an account or using ${BUSINESS.brand}, you agree to them.`}
    >
      <h2>1. The service</h2>
      <p>
        {BUSINESS.brand} is online software for shops and restaurants in India. It provides QR code menus, table and counter ordering, a kitchen
        screen, order tracking for customers, billing (Quick Bill), and a simple store website. It is provided as a subscription service
        (software as a service). We do not sell or deliver physical goods.
      </p>

      <h2>2. Your account</h2>
      <ul>
        <li>You must be at least 18 years old and able to enter a contract under Indian law.</li>
        <li>Give accurate details and keep your password safe. You are responsible for activity on your account, including on kitchen devices you sign in with your kitchen code.</li>
        <li>One account may run one store unless your plan says otherwise.</li>
      </ul>

      <h2>3. Plans, prices and payment</h2>
      <ul>
        <li>
          Plans: {PLANS.starter.name} ({inr(PLAN_PRICES.starter.monthly)} per month, {inr(PLAN_PRICES.starter.half)} per 6 months or {inr(PLAN_PRICES.starter.yearly)} per year) and{" "}
          {PLANS.pro.name} ({inr(PLAN_PRICES.pro.monthly)} per month, {inr(PLAN_PRICES.pro.half)} per 6 months or {inr(PLAN_PRICES.pro.yearly)} per year). Current prices and any limited-time offers are shown on our{" "}
          <Link href="/#pricing">pricing section</Link>. Prices are in Indian Rupees; applicable taxes are added where required by law.
        </li>
        <li>Paid plans are charged in advance for each billing period. Payments are processed securely by Razorpay; we never see or store your full card or bank details.</li>
        <li>
          If you turn on autopay (UPI AutoPay or card), your plan is charged at the start of every billing period (monthly, every 6 months or yearly, as you chose) until you turn it off in Settings or in your UPI app. You get a notice
          before each charge. Turning it off stops future charges; your plan stays on until the end of the period already paid.
        </li>
        <li>A paid plan is needed to use the dashboard and take orders. If a payment fails or a plan is not renewed, your store is paused until you renew. Your data is kept.</li>
        <li>We may change prices with at least 15 days’ notice by email or in your dashboard. Changes apply from your next billing period.</li>
        <li>Refunds and cancellations are covered by our <Link href="/refund-policy">Refund &amp; Cancellation Policy</Link>.</li>
      </ul>

      <h2>4. Your store, your customers</h2>
      <ul>
        <li>You are responsible for your menu, prices, taxes (including GST), the food or goods you sell, and your dealings with your customers.</li>
        <li>
          When your customers pay you by UPI or cash, the money goes directly to you. {BUSINESS.brand} is not a party to those sales and does not hold,
          collect or refund your customers’ money.
        </li>
        <li>You own the content you add (menu, photos, logo). You give us permission to store and display it only to run the service for you.</li>
        <li>You must have the right to use any photos, names or logos you upload.</li>
      </ul>

      <h2>5. Acceptable use</h2>
      <p>You agree not to:</p>
      <ul>
        <li>use {BUSINESS.brand} for anything illegal, or to sell items that are banned under Indian law;</li>
        <li>upload content that is false, offensive or infringes someone else’s rights;</li>
        <li>try to access other stores’ data, overload or attack the service, or copy or resell it.</li>
      </ul>
      <p>We may suspend accounts that break these rules. Where reasonable, we will tell you first and give you a chance to fix the problem.</p>

      <h2>6. Availability and changes</h2>
      <p>
        We work to keep {BUSINESS.brand} running smoothly, but it is provided “as is” and we cannot promise it will be uninterrupted or error-free.
        We may improve, change or remove features over time. Planned maintenance will be announced where possible.
      </p>

      <h2>7. Limitation of liability</h2>
      <p>
        To the extent allowed by law, we are not liable for indirect losses such as lost profit, lost sales or lost data. Our total liability for any
        claim is limited to the amount you paid us in the 3 months before the claim.
      </p>

      <h2>8. Ending your account</h2>
      <p>
        You can stop using {BUSINESS.brand} at any time. We may close accounts that break these terms or stay without an active plan for over 12 months,
        after giving notice. You can ask us to export or delete your data; see our <Link href="/privacy">Privacy Policy</Link>.
      </p>

      <h2>9. Governing law</h2>
      <p>
        These terms are governed by the laws of India. Disputes will first be discussed in good faith; if unresolved, the courts at {BUSINESS.jurisdiction}, India will have jurisdiction.
      </p>

      <h2>10. Changes to these terms</h2>
      <p>We may update these terms. We will show the new date above and tell you about important changes by email or in your dashboard.</p>

      <ContactBlock />
    </LegalPage>
  );
}
