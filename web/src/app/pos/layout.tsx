import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: { absolute: "DELVE POS" }, description: "Take orders and payments in the browser", manifest: "/pos.webmanifest",
  icons: { icon: "/delve-mark.png", apple: "/pos/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "DELVE POS", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};
export const viewport: Viewport = { themeColor: "#f7f9f8", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function PosLayout({ children }: LayoutProps<"/pos">) { return children; }
