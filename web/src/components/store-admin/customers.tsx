"use client";
import { useState } from "react";
import { api, errMsg, fmtDateTime } from "@/lib/client";
import { waLink, type StoreCustomer } from "@/lib/store";
import { Button, Empty, Input, Modal, Notice, PageHeader } from "../ui";
import { useAdmin, Waiting } from "./console";

type Row = StoreCustomer & { createdAt: number; orders: number };
export function Customers() {
  const { data, error, reload } = useAdmin<{ customers: Row[] }>("/admin/store/customers");
  const [q, setQ] = useState(""), [link, setLink] = useState<{ c: Row; url: string }>(), [failed, setFailed] = useState("");
  if (!data) return <Waiting error={error} reload={reload} />;
  const list = data.customers.filter((c) => `${c.name} ${c.phone} ${c.email} ${c.city}`.toLowerCase().includes(q.trim().toLowerCase()));
  const reset = async (c: Row) => { setFailed(""); try { const { path } = await api<{ path: string }>(`/admin/store/customers/${c.id}/reset`, { method: "POST" }); setLink({ c, url: location.origin + path }); } catch (e) { setFailed(errMsg(e)); } };
  return (
    <>
      <PageHeader title="Customers" sub={`${data.customers.length} with an account`} />
      <div className="mb-4"><Input type="search" aria-label="Search customers" placeholder="Name, phone, email or town" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      {failed && <Notice tone="crit">{failed}</Notice>}
      {list.length === 0 ? <Empty>No customers here.</Empty> : <ul className="space-y-2">{list.map((c) => <li key={c.id} className="grid items-center gap-x-4 gap-y-1 rounded-2xl border border-line bg-surface p-4 sm:grid-cols-[1.4fr_1.4fr_1fr_auto]"><span className="min-w-0"><strong className="block truncate">{c.name}</strong><span className="text-sm text-signal">Joined {fmtDateTime(c.createdAt)}</span></span><span className="min-w-0 text-sm">+{c.phone}<span className="block truncate text-signal">{c.email}</span></span><span className="text-sm">{c.orders} {c.orders === 1 ? "order" : "orders"}<span className="block text-signal">{c.city}</span></span><Button small onClick={() => reset(c)}>Password link</Button></li>)}</ul>}
      {link && <Modal title="Password link" onClose={() => setLink(undefined)}><div className="space-y-4"><p className="text-sm text-signal">{link.c.name} can set a new password with this link once, within 48 hours. Send it only to their own number, +{link.c.phone}.</p><Input readOnly aria-label="Link" value={link.url} onFocus={(e) => e.target.select()} /><a className="inline-flex min-h-11 items-center rounded-xl bg-teal px-4 text-sm font-semibold text-on-accent" href={waLink(link.c.phone, `Hello ${link.c.name}, set your new DELVE store password here: ${link.url}`)} target="_blank" rel="noopener">Send on WhatsApp</a></div></Modal>}
    </>
  );
}
