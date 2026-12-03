import Image from "next/image";
import Link from "next/link";
import { PLATFORM, PRODUCTS, SOLUTIONS } from "@/lib/site";
import { Container, DEMO_HREF } from "./parts";

export function SiteFooter({ account }: { account: { href: string; label: string } | null }) {
  return (
    <footer className="bg-ink text-fog">
      <Container className="grid gap-12 py-16 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_repeat(4,minmax(0,1fr))]">
        <div>
          <Image src="/site/logo-light.png" alt="DELVE" width={642} height={96} className="h-6 w-auto" />
          <p className="mt-5 max-w-[34ch] leading-relaxed text-fog/70">Point of sale and books for restaurants and shops in Tanzania.</p>
        </div>
        <FooterLinks title="Products" links={PRODUCTS.map((p) => [p.title, p.href])} />
        <FooterLinks title="Businesses" links={SOLUTIONS.map((s) => [s.title, s.href])} />
        <FooterLinks title="Platform" links={PLATFORM.map((p) => [p.title, p.href])} />
        <FooterLinks title="Get started" links={[...(account ? [[account.label, account.href] as [string, string]] : []), ["Book a demo", DEMO_HREF]]} />
      </Container>
      <Container>
        <div className="flex flex-col gap-3 border-t border-white/10 py-8 text-sm text-fog/60 md:flex-row md:justify-between">
          <p>© {new Date().getFullYear()} DELVE</p>
          <p>DELVE receipts are not TRA fiscal (EFD/VFD) receipts.</p>
        </div>
      </Container>
    </footer>
  );
}

function FooterLinks({ title, links }: { title: string; links: [string, string][] }) {
  return (
    <div>
      <h2 className="text-sm font-semibold text-white">{title}</h2>
      <ul className="mt-4 space-y-3">
        {links.map(([label, href]) => (
          <li key={label}>{href.startsWith("/") ? <Link href={href} className="text-fog/70 transition-colors hover:text-white">{label}</Link> : <a href={href} className="text-fog/70 transition-colors hover:text-white">{label}</a>}</li>
        ))}
      </ul>
    </div>
  );
}
