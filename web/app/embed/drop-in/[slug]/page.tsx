import type { Metadata } from "next";
import DropInForm from "../../../drop-in/[slug]/DropInForm";

interface Props {
  params: Promise<{ slug: string }>;
}

export const metadata: Metadata = {
  title: "Drop in for a practice",
  robots: { index: false },
};

/**
 * The drop-in sign-up form for embedding in a club's own website (iframe).
 * No ImuaTrak nav bar, light theme unless ?theme=dark, and it reports its
 * height to the parent page so the embed code can size the iframe. See
 * dropInEmbedCode in src/models/dropIns.ts for the snippet clubs paste.
 */
export default async function EmbeddedDropInPage({ params }: Props) {
  const { slug } = await params;
  return <DropInForm club={slug} embedded />;
}
