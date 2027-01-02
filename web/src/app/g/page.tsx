import type { Metadata, Viewport } from "next";
import { Glass } from "@/components/glass";
import { GuestPage } from "@/components/guest";
import { guestFonts } from "./fonts";

export const metadata: Metadata = { title: { absolute: "Menu and order" }, robots: { index: false, follow: false }, referrer: "no-referrer", formatDetection: { telephone: false } };
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#f4f4f2" };
export default function Page() { return <div className={guestFonts}><GuestPage /><Glass /></div>; }
