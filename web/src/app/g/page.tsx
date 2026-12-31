import type { Metadata, Viewport } from "next";
import { Glass } from "@/components/glass";
import { GuestPage } from "@/components/guest";

export const metadata: Metadata = { title: { absolute: "Menu and order" }, robots: { index: false, follow: false }, referrer: "no-referrer", formatDetection: { telephone: false } };
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };
export default function Page() { return <><GuestPage /><Glass /></>; }
