import { SportLanding, sportMetadata } from "@/components/SportLanding";

export const metadata = sportMetadata("sup");

export default function Page() {
  return <SportLanding slug="sup" />;
}
