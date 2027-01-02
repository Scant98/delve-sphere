import localFont from "next/font/local";
import { cookies } from "next/headers";
import { SiteFooter } from "@/components/site/footer";
import { SiteHeader } from "@/components/site/header";
import { RevealOnScroll } from "@/components/site/reveal";
import { siteOnly } from "@/lib/site";

const figtree = localFont({ src: "./fonts/figtree-latin-wght-normal.woff2", weight: "300 900", display: "swap" });

/** The public website: shared header, footer and scroll reveals around every marketing page. */
export default async function SiteLayout({ children }: LayoutProps<"/">) {
  const signedIn = (await cookies()).has("delve_session");
  // SITE_ONLY=1: public website preview with the POS switched off, so there is nothing to log in to.
  const account = siteOnly() ? null : signedIn ? { href: "/live", label: "Open back office" } : { href: "/login", label: "Log in" };
  return (
    <div className={`site min-h-dvh bg-paper text-ink ${figtree.className}`}>
      <RevealOnScroll />
      <SiteHeader account={account} />
      <main>{children}</main>
      <SiteFooter account={account} />
    </div>
  );
}
