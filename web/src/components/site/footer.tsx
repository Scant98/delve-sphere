import Image from "next/image";
import Link from "next/link";
import { PAGES } from "@/lib/site";
import { Container, PHONE, PHONE_HREF } from "./parts";

export function SiteFooter({ account }: { account: { href: string; label: string } | null }) {
  const links = [{ href: "/", title: "Home" }, ...PAGES, { href: "/hardware", title: "Hardware store" }, { href: "/developers", title: "Developers" }, ...(account ? [{ href: account.href, title: account.label }] : [])];
  return (
    <footer className="bg-ink text-fog">
      <Container className="py-14">
        <div className="grid gap-10 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] md:gap-16">
          <div>
            <Image src="/site/logo-light.png" alt="DELVE" width={642} height={96} className="h-6 w-auto" />
            <p className="mt-5 text-fog/80">WhatsApp or call <a href={PHONE_HREF} className="font-semibold whitespace-nowrap text-white underline decoration-white/30 underline-offset-4 hover:decoration-white">{PHONE}</a></p>
          </div>
          <ul className="grid grid-cols-2 gap-x-8 sm:grid-cols-3">
            {links.map((l) => <li key={l.href}><Link href={l.href} className="flex min-h-11 items-center text-fog/80 transition-colors hover:text-white">{l.title}</Link></li>)}
          </ul>
        </div>
        <div className="mt-10 flex flex-col gap-2 border-t border-white/10 pt-6 text-sm text-fog/70 md:flex-row md:justify-between">
          <p>© {new Date().getFullYear()} DELVE, a trademark of Smartbricks Engineering</p>
          <p>DELVE receipts are not TRA fiscal (EFD/VFD) receipts.</p>
        </div>
      </Container>
    </footer>
  );
}
