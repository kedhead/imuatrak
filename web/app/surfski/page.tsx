import { SportLanding, sportMetadata } from "@/components/SportLanding";

export const metadata = sportMetadata("surfski");

export default function Page() {
  return <SportLanding slug="surfski" />;
}
