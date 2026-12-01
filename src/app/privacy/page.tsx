import type { Metadata } from "next";
import { ContactBlock, LegalPage } from "@/components/LegalPage";
import { BUSINESS } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "How ZappShop collects, uses and protects data for store owners and their customers.",
  alternates: { canonical: "/privacy" },
};

export default function Privacy() {
  return (
    <LegalPage
      title="Privacy Policy"
      intro={`This policy explains what information ${BUSINESS.brand} collects, why, and the choices you have. It follows the Information Technology Act, 2000 and the Digital Personal Data Protection Act, 2023.`}
    >
      <h2>1. Who we are</h2>
      <p>
        {BUSINESS.brand} is operated by {BUSINESS.legalName}. For the personal data of store owners, we decide how it is used. For data about a store’s
        own customers (for example, an order), we process it on behalf of that store.
      </p>

      <h2>2. What we collect</h2>
      <ul>
        <li><b>Store owners:</b> name, email, password (stored encrypted by our login provider), store name, address, phone, UPI ID and GST rate.</li>
        <li><b>Store content:</b> menu items, prices, photos, logo, website design and QR table names.</li>
        <li><b>Orders and bills:</b> items ordered, amounts, table, order status and payment status. Customers may optionally add a name, phone number and note.</li>
        <li><b>Subscription payments:</b> handled by Razorpay. We receive the payment status and reference, never your full card, UPI PIN or bank login.</li>
        <li><b>Technical data:</b> basic logs such as IP address, browser type and error reports, used to keep the service secure and working.</li>
      </ul>

      <h2>3. How we use it</h2>
      <ul>
        <li>To run the service: show menus, send orders to the store, track order status, create bills and show reports.</li>
        <li>To manage your account and subscription, and to send service messages (for example, password reset or plan reminders).</li>
        <li>To keep the service secure, prevent misuse and fix problems.</li>
        <li>To meet legal duties, such as tax records.</li>
      </ul>
      <p>We do not sell personal data, and we do not use your customers’ data for our own marketing.</p>

      <h2>4. Who we share it with</h2>
      <p>Only with trusted providers that help us run {BUSINESS.brand}, under strict terms:</p>
      <ul>
        <li>Supabase: secure database, login and file storage;</li>
        <li>Vercel: website hosting;</li>
        <li>Razorpay: subscription payments.</li>
      </ul>
      <p>We may also share data if required by law or by a valid order of a court or government authority.</p>

      <h2>5. Cookies and local storage</h2>
      <p>
        We use essential browser storage to keep you signed in, remember your cart, and let a customer’s phone track the orders it placed. We do not use
        advertising cookies.
      </p>

      <h2>6. How long we keep it</h2>
      <ul>
        <li>Account and store data: while your account is open, and up to 90 days after you ask us to close it.</li>
        <li>Bills and payment records: as long as Indian tax law requires (usually up to 8 years).</li>
        <li>Order tracking on a customer’s phone is cleared automatically once the visit is complete.</li>
      </ul>

      <h2>7. Security</h2>
      <p>
        Data is encrypted in transit (HTTPS). Every store’s data is separated by database access rules, so one store cannot see another’s. Kitchen access
        uses a code that the owner can change at any time.
      </p>

      <h2>8. Your rights</h2>
      <p>
        You can ask to see, correct, export or delete your personal data, or withdraw consent, by writing to us. A store’s customers can make requests through
        that store or contact us directly. We reply within 30 days.
      </p>

      <h2>9. Grievance officer</h2>
      <p>
        For privacy questions or complaints, contact our grievance officer, {BUSINESS.legalName}, at <a href={`mailto:${BUSINESS.email}`}>{BUSINESS.email}</a>.
      </p>

      <h2>10. Children</h2>
      <p>{BUSINESS.brand} is meant for businesses and is not directed at children under 18.</p>

      <h2>11. Changes</h2>
      <p>We will post any changes here with a new date, and tell store owners about important changes.</p>

      <ContactBlock />
    </LegalPage>
  );
}
