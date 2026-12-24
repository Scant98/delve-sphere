import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Profile, SignInOrJoin } from "@/components/shop/account";
import { fmtDateTime } from "@/lib/client";
import { statusLabel, tzs, waLink } from "@/lib/store";
import { settings } from "@/server/store/catalog";
import { emailReady } from "@/server/store/email";
import { orderList } from "@/server/store/orders";
import { currentShopper, safeNext } from "@/server/store/session";

export const metadata: Metadata = { title: "Your account", robots: { index: false } };
export default async function AccountPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const next = safeNext((await searchParams).next), c = await currentShopper();
  if (!c) return <div className="s-wrap s-page"><h1 className="s-title">{next === "/hardware/checkout" ? "Sign in to finish your order" : "Your account"}</h1><p className="s-sub">Keep your invoices and follow every order until it reaches you.</p><SignInOrJoin next={next} byEmail={emailReady()} whatsappHref={waLink(settings().whatsapp, "Hello, I forgot the password of my DELVE store account.")} /></div>;
  if (next !== "/hardware/account") redirect(next);
  const orders = orderList(c.id);
  return (
    <div className="s-wrap s-page">
      <h1 className="s-title">Hello, {c.name}</h1>
      <div className="s-checkout">
        <section><h2 className="s-small-title">Your orders</h2>
          {orders.length === 0 ? <p className="s-empty">No orders yet. <Link className="s-link" href="/hardware">Start shopping</Link></p>
            : <ul className="s-orders">{orders.map((o) => <li key={o.invoice}><Link href={`/hardware/orders/${o.invoice}`}><span><strong>{o.invoice}</strong><small>{fmtDateTime(o.createdAt)}</small></span><span>{o.firstItem}{o.itemCount > 1 && ` and ${o.itemCount - 1} more`}</span><span className="s-status" data-status={o.status}>{statusLabel(o.status, o.fulfilment)}</span><span className="s-price">{o.total === null ? "To confirm" : tzs(o.total)}</span></Link></li>)}</ul>}
        </section>
        <aside><Profile customer={c} /></aside>
      </div>
    </div>
  );
}
