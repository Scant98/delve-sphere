import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "DELVE POS", template: "%s · DELVE POS" },
  description: "DELVE POS back-office",
  icons: { icon: "/delve-mark.png" },
};

export const viewport: Viewport = { themeColor: "#f7f9f8", width: "device-width", initialScale: 1 };

// Runs before first paint so the saved theme never flashes. Keep in sync with components/theme.tsx.
const THEME_SCRIPT = `try{var t=localStorage.getItem("delve_theme"),d=document.documentElement;if(t==="system")t=matchMedia("(prefers-color-scheme: light)").matches?"mist":"carbon";if(t==="carbon"||t==="deep"||t==="steel")d.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} /></head>
      <body>{children}</body>
    </html>
  );
}
