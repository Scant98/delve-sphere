import type { Metadata, Viewport } from "next";
import { Glass } from "@/components/glass";
import { RiderPage } from "@/components/rider";

export const metadata: Metadata = { title: { absolute: "My deliveries" }, robots: { index: false, follow: false }, referrer: "no-referrer", formatDetection: { telephone: false } };
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };
export default function Page() { return <><RiderPage /><Glass /></>; }
