import type { Metadata, Viewport } from "next";
import "./globals.css";
import { appFont } from "./fonts";

export const metadata: Metadata = {
  title: { default: "DELVE POS", template: "%s · DELVE POS" },
  description: "DELVE POS back-office",
  icons: { icon: "/delve-mark.png" },
};

export const viewport: Viewport = { themeColor: "#003b33", width: "device-width", initialScale: 1 };

// Runs before first paint so the saved theme never flashes. Keep in sync with components/theme.tsx.
const THEME_SCRIPT = `var d=document.documentElement;d.dataset.theme="delve";try{var t=localStorage.getItem("delve_theme");if(t==="system")t=matchMedia("(prefers-color-scheme: light)").matches?"delve":"carbon";if(t==="carbon")delete d.dataset.theme;else if(t==="deep"||t==="steel"||t==="mist")d.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={appFont} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} /></head>
      <body>{children}</body>
    </html>
  );
}
