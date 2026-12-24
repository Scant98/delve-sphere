import Image from "next/image";
import Link from "next/link";
import localFont from "next/font/local";
import "./delve.css";

const figtree = localFont({
  src: "../(site)/fonts/figtree-latin-wght-normal.woff2",
  weight: "300 900",
  display: "swap",
});

const SMARTBRICKS = "https://www.smartbricks.co.tz/";

export default function DelveLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`delve ${figtree.className}`}>
      <a className="delve-skip" href="#main-content">Skip to content</a>
      <header className="delve-header">
        <div className="delve-wrap delve-header-inner">
          <Link href="/" className="delve-logo" aria-label="DELVE home">
            <Image src="/site/logo-light.png" width={642} height={96} alt="DELVE" />
          </Link>
          <nav aria-label="DELVE">
            <Link href="/software">Software</Link>
            <Link href="/hardware">Hardware</Link>
          </nav>
          <a className="delve-company-link" href={SMARTBRICKS}>Smartbricks Engineering ↗</a>
        </div>
      </header>
      <main id="main-content">{children}</main>
      <footer className="delve-footer">
        <div className="delve-wrap delve-footer-inner">
          <div>
            <Link href="/" className="delve-logo" aria-label="DELVE home">
              <Image src="/site/logo-light.png" width={642} height={96} alt="DELVE" />
            </Link>
            <p>DELVE is a trademark of Smartbricks Engineering.</p>
            <p><a href="/delve/house/credits.txt">3D model credits</a></p>
          </div>
          <nav aria-label="Footer">
            <Link href="/software">DELVE POS</Link>
            <Link href="/hardware">Hardware store</Link>
            <a href={SMARTBRICKS}>Smartbricks Engineering ↗</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
