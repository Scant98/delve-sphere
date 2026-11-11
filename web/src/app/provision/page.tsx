import type { Metadata } from "next";
import { ProvisionForm } from "@/components/provision";

export const metadata: Metadata = { title: "Provision a business" };
export default function Page() {
  return <ProvisionForm />;
}
