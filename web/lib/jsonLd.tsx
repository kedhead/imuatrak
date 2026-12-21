/** schema.org structured data, so search results can show the app's details. */
export const appJsonLd = {
  "@context": "https://schema.org",
  "@type": "MobileApplication",
  name: "ImuaTrak",
  url: "https://imuatrak.app",
  applicationCategory: "SportsApplication",
  operatingSystem: "iOS, watchOS, Android",
  description:
    "Paddling tracker and club app for outrigger, dragon boat, surfski, SUP and V1: GPS, stroke rate and heart rate, plus club calendar, RSVPs, lineups and chat.",
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  installUrl: "https://apps.apple.com/us/app/imuatrak/id6774396124",
  sameAs: [
    "https://apps.apple.com/us/app/imuatrak/id6774396124",
    "https://play.google.com/store/apps/details?id=app.imuatrak",
  ],
};

export function JsonLd({ data }: { data: object }) {
  // JSON-LD must be inline. "<" is escaped so no string can close the tag.
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }}
    />
  );
}
