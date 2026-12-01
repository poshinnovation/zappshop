import Landing from "@/components/landing/Landing";
import { FAQS } from "@/components/landing/content";
import { SITE } from "@/lib/site";
import { PLANS } from "@/lib/utils";

/** Structured data so Google understands the business, the product and the FAQ. */
function jsonLd() {
  return [
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: SITE.name,
      url: SITE.url,
      logo: `${SITE.url}/apple-icon`,
      email: SITE.email,
      areaServed: "IN",
    },
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: SITE.name,
      url: SITE.url,
      inLanguage: "en-IN",
    },
    {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: SITE.name,
      url: SITE.url,
      description: SITE.description,
      applicationCategory: "BusinessApplication",
      applicationSubCategory: "Restaurant & retail point of sale",
      operatingSystem: "Web, Android, iOS",
      image: `${SITE.url}/opengraph-image`,
      offers: (["free", "starter", "pro"] as const).map((id) => ({
        "@type": "Offer",
        name: `${PLANS[id].name} plan`,
        price: PLANS[id].price,
        priceCurrency: "INR",
        category: id === "free" ? "free" : "subscription",
      })),
      featureList: [
        "QR code menu",
        "QR table ordering",
        "Live order screen",
        "GST billing with WhatsApp receipts",
        "UPI payment QR on bills",
        "Store website builder",
        "Hotel room-service QR",
      ],
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: FAQS.map(([q, a]) => ({
        "@type": "Question",
        name: q,
        acceptedAnswer: { "@type": "Answer", text: a },
      })),
    },
  ];
}

export default function Home() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd()).replace(/</g, "\\u003c") }} />
      <Landing />
    </>
  );
}
