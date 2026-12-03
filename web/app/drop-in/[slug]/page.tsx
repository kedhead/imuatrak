import type { Metadata } from "next";
import { getClubByIdOrSlug } from "@/lib/firebase";
import DropInForm from "./DropInForm";

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  // The title is a nicety: never let a slow lookup hold up the page.
  const club = await Promise.race([
    getClubByIdOrSlug(slug).catch(() => null),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 2000)),
  ]);
  const name = club?.name ?? "an outrigger club";
  return {
    title: `Drop in with ${name} — ImuaTrak`,
    description: `Sign up as a guest paddler for a practice with ${name}.`,
    openGraph: {
      title: `Drop in with ${name}`,
      description: "Pick a practice, sign the waiver, and come paddle.",
    },
  };
}

/** Public: guest paddlers sign up for a practice. No account needed. */
export default async function DropInPage({ params }: Props) {
  const { slug } = await params;
  return <DropInForm club={slug} />;
}
