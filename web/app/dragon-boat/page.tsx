import { SportLanding, sportMetadata } from "@/components/SportLanding";

export const metadata = sportMetadata("dragon-boat");

export default function Page() {
  return <SportLanding slug="dragon-boat" />;
}
