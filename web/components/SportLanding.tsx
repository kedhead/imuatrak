import Link from "next/link";
import type { Metadata } from "next";
import { Faq, FeatureGrid, StoreButtons } from "@/components/Landing";
import { SPORTS, sportBySlug, type Sport } from "@/lib/sports";
import { JsonLd, appJsonLd } from "@/lib/jsonLd";

export function sportMetadata(slug: string): Metadata {
  const s = sportBySlug(slug);
  return {
    title: s.title,
    description: s.description,
    alternates: { canonical: `/${s.slug}` },
    openGraph: { title: s.title, description: s.description, url: `/${s.slug}`, type: "website", siteName: "ImuaTrak" },
    twitter: { card: "summary_large_image", title: s.title, description: s.description },
  };
}

/** A landing page for one sport. Same look as the home page. */
export function SportLanding({ slug }: { slug: string }) {
  const s: Sport = sportBySlug(slug);
  const faqLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: s.faqs.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };
  return (
    <main className="lp">
      <JsonLd data={appJsonLd} />
      <JsonLd data={faqLd} />
      <section className="lp-hero">
        <div className="lp-wrap">
          <p className="lp-eyebrow">{s.eyebrow}</p>
          <h1>
            {s.headline}
            <br />
            <span className="lp-accent">{s.accent}</span>
          </h1>
          <p className="lp-lede">{s.lede}</p>
          <StoreButtons />
          <p className="lp-note">Free on iPhone, Apple Watch and Android.</p>
        </div>
      </section>

      <section className="lp-section">
        <div className="lp-wrap">
          <FeatureGrid items={s.features} />
        </div>
      </section>

      <section className="lp-section lp-section-alt">
        <div className="lp-wrap">
          <div className="lp-head">
            <p className="lp-eyebrow">FAQ</p>
            <h2>Questions from the beach.</h2>
          </div>
          <div className="lp-faq">
            {s.faqs.map((f) => (
              <Faq key={f.q} q={f.q}>
                {f.a}
              </Faq>
            ))}
          </div>
        </div>
      </section>

      <div className="lp-wrap">
        <section className="lp-final">
          <h2>Get your crew on ImuaTrak.</h2>
          <p style={{ margin: "0 0 24px" }}>Free on the App Store and Google Play.</p>
          <div style={{ display: "flex", justifyContent: "center" }}>
            <StoreButtons />
          </div>
        </section>
        <footer className="lp-footer">
          <span>
            <Link href="/">ImuaTrak home</Link>
          </span>
          <span style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
            {SPORTS.filter((x) => x.slug !== s.slug).map((x) => (
              <Link key={x.slug} href={`/${x.slug}`}>
                {x.label}
              </Link>
            ))}
          </span>
        </footer>
      </div>
    </main>
  );
}
