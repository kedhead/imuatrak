import { SportLanding, sportMetadata } from "@/components/SportLanding";

export const metadata = sportMetadata("outrigger");

export default function Page() {
  return <SportLanding slug="outrigger" />;
}
