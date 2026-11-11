"use client";
// DELVE platform admin console (SPEC §5 "Platform admin"): every tenant at a glance. Not linked from the tenant UI.
import Image from "next/image";
import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import type { Business, OrderStatus, PaymentMethod, Vertical } from "@/lib/types";
import { api, ApiRequestError, errMsg, fmtAge, fmtDateTime } from "@/lib/client";
import { formatTzs, METHOD_LABEL } from "@/lib/money";
import { plural, StatusBadge } from "./order-bits";
import { ThemePicker } from "./theme";
import { useNow } from "./store";
import { Badge, Button, Card, Confirm, cx, Empty, ErrorState, Field, Input, Loading, Modal, Notice, PageHeader, Select } from "./ui";

interface Row {
  id: string; code: string; name: string; vertical: Vertical; suspended: boolean; createdAt: number; staff: number; online: number;
  openOrders: number; ordersToday: number; grossToday: number; gross30d: number; lastActivityAt?: number;
}
interface Overview {
  serverTime: number;
  totals: { businesses: number; suspended: number; staff: number; online: number; openOrders: number; ordersToday: number; grossToday: number };
  businesses: Row[];
}
interface StaffRow { id: string; name: string; username: string; role: string; active: boolean; lastSeenAt?: number; online: boolean }
interface Detail {
  business: Row & { tin?: string; phone?: string; address?: string; vatRatePercent: number; paymentMethods: PaymentMethod[] };
  staff: StaffRow[];
  byDay: { date: string; orders: number; gross: number }[];
  byMethod: Record<string, number>;
  recentOrders: { id: string; number: number; status: OrderStatus; total: number; staffName: string; createdAt: number; methods: PaymentMethod[] }[];
}
type Auth = "in" | "out" | "disabled";

const REFRESH_MS = 15_000;
/** GET `path` now, every 15 s while the tab is visible, and when it becomes visible again. Keeps the last data on a failed refresh. */
function usePoll<T>(path: string | null, onDenied: (status: number) => void) {
  const [res, setRes] = useState<{ path: string; data?: T; error?: string }>();
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    if (!path) return;
    let stale = false;
    const load = () => api<T>(path).then(
      (data) => { if (!stale) setRes({ path, data }); },
      (e) => {
        if (stale) return;
        if (e instanceof ApiRequestError && (e.status === 401 || e.status === 403)) return onDenied(e.status);
        setRes((p) => ({ path, data: p?.path === path ? p.data : undefined, error: errMsg(e) }));
      },
    );
    const visible = () => { if (!document.hidden) load(); };
    load();
    const t = setInterval(visible, REFRESH_MS);
    document.addEventListener("visibilitychange", visible);
    return () => { stale = true; clearInterval(t); document.removeEventListener("visibilitychange", visible); };
  }, [path, nonce, onDenied]);
  const cur = res?.path === path ? res : undefined;
  return { data: cur?.data, error: cur?.error, reload: useCallback(() => setNonce((n) => n + 1), []) };
}

const ago = (now: number, at?: number) => (at == null ? "Never" : !now || now - at < 60_000 ? "Just now" : `${fmtAge(now - at)} ago`);
const StatusPill = ({ suspended }: { suspended: boolean }) => <Badge tone={suspended ? "crit" : "teal"}>{suspended ? "Suspended" : "Active"}</Badge>;

export function AdminConsole() {
  const [auth, setAuth] = useState<Auth>("in");   // optimistic: the first request decides
  const [sel, setSel] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const onDenied = useCallback((status: number) => setAuth(status === 401 ? "out" : "disabled"), []);
  const { data, error, reload } = usePoll<Overview>(auth === "in" ? "/admin/overview" : null, onDenied);
  const now = useNow();

  if (auth === "disabled") {
    return <Centered><Notice tone="warn">The admin console is disabled. Set <code>ADMIN_KEY</code> on the server and restart.</Notice></Centered>;
  }
  if (auth === "out") return <Centered><SignIn onDone={() => setAuth("in")} /></Centered>;
  if (!data) return error ? <Centered><ErrorState message={error} onRetry={reload} /></Centered> : <main className="grid min-h-dvh place-items-center"><Loading /></main>;

  const signOut = async () => { try { await api("/admin/logout", { method: "POST" }); } catch { /* cookie may already be gone */ } setSel(null); setAuth("out"); };
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-20 border-b border-line bg-surface">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-2 md:px-6">
          <button type="button" onClick={() => setSel(null)} className="flex min-h-11 min-w-0 items-center gap-3 rounded-xl text-left">
            <Image src="/delve-mark.png" alt="DELVE" width={499} height={373} className="h-8 w-auto" priority />
            <span className="min-w-0"><span className="block truncate text-sm font-semibold"><span className="max-sm:hidden">Platform </span>Admin</span><span className="block truncate text-xs text-signal max-sm:hidden">All businesses on DELVE POS</span></span>
          </button>
          <div className="flex shrink-0 items-center gap-2">
            <Button small variant="primary" onClick={() => setCreating(true)}>New business</Button>
            <Button small onClick={signOut}>Sign out</Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl p-4 md:p-6">
        {error && <Card className="mb-4 border-warn/40 text-warn">Showing the last data received. {error}</Card>}
        {sel
          ? <BusinessDetail key={sel} id={sel} now={now} onBack={() => setSel(null)} onChanged={reload} onDenied={onDenied} />
          : <OverviewView data={data} now={now} onOpen={setSel} />}
        <footer className="mt-8 border-t border-line pt-3"><details className="text-sm text-signal"><summary className="cursor-pointer py-1">Theme</summary><div className="mt-2 max-w-md"><ThemePicker compact /></div></details></footer>
      </main>
      {creating && <NewBusiness onClose={() => setCreating(false)} onCreated={reload} />}
    </div>
  );
}

function Centered({ children }: { children: ReactNode }) {
  return <main className="grid min-h-dvh place-items-center p-4"><div className="w-full max-w-sm">{children}</div></main>;
}

function SignIn({ onDone }: { onDone: () => void }) {
  const [key, setKey] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!key) return setErr("Enter the admin key");
    setBusy(true); setErr(null);
    try { await api("/admin/login", { method: "POST", body: { key } }); onDone(); }
    catch (x) { setErr(errMsg(x)); setBusy(false); }
  }
  return (
    <form onSubmit={submit} noValidate autoComplete="off" className="space-y-5 rounded-3xl border border-line bg-surface p-6">
      <div className="text-center">
        <Image src="/delve-mark.png" alt="DELVE" width={499} height={373} className="mx-auto h-14 w-auto" priority />
        <h1 className="mt-2 text-xl font-semibold">Platform admin</h1>
        <p className="text-sm text-signal">DELVE staff only.</p>
      </div>
      <Field label="Admin key" error={err ?? undefined}>{(id, d) => <Input id={id} aria-describedby={d} type="password" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" autoFocus />}</Field>
      <Button type="submit" variant="primary" busy={busy} className="w-full">Sign in</Button>
      <details className="text-sm text-signal"><summary className="cursor-pointer py-1">Theme</summary><div className="mt-2 max-w-md"><ThemePicker compact /></div></details>
    </form>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <Card>
      <p className="text-sm text-signal">{label}</p>
      <p className="tnum mt-1 text-lg font-semibold text-mist sm:text-2xl">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-signal">{sub}</p>}
    </Card>
  );
}

type SortKey = "name" | "grossToday" | "gross30d" | "lastActivityAt";
function OverviewView({ data, now, onOpen }: { data: Overview; now: number; onOpen: (id: string) => void }) {
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<SortKey>("grossToday");
  const t = data.totals;
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const l = data.businesses.filter((b) => !needle || b.name.toLowerCase().includes(needle) || b.code.toLowerCase().includes(needle));
    return sort === "name" ? l : [...l].sort((a, b) => (b[sort] ?? 0) - (a[sort] ?? 0));   // server order is by name
  }, [data.businesses, q, sort]);

  return (
    <>
      <PageHeader title="Businesses" sub={`Updated ${fmtDateTime(data.serverTime)} · refreshes every 15 s`} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Businesses" value={String(t.businesses)} sub={t.suspended ? `${t.suspended} suspended` : "All active"} />
        <Stat label="Staff online now" value={String(t.online)} sub={`of ${plural(t.staff, "active account")}`} />
        <Stat label="Sales today" value={formatTzs(t.grossToday)} sub={plural(t.ordersToday, "paid order")} />
        <Stat label="Open orders" value={String(t.openOrders)} sub="Across all businesses" />
      </div>
      <div className="mb-3 grid gap-3 sm:grid-cols-[1fr_14rem]">
        <Input type="search" aria-label="Search businesses" placeholder="Search by name or code" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
          <option value="grossToday">Sort: sales today</option>
          <option value="gross30d">Sort: sales 30 days</option>
          <option value="lastActivityAt">Sort: last activity</option>
          <option value="name">Sort: name</option>
        </Select>
      </div>
      {!list.length ? <Empty>{data.businesses.length ? "No business matches your search." : "No businesses yet. Create the first one with “New business”."}</Empty> : (
        <>
          {/* Phones: cards */}
          <ul className="space-y-3 md:hidden">
            {list.map((b) => (
              <li key={b.id}>
                <button type="button" onClick={() => onOpen(b.id)} className="w-full rounded-2xl border border-line bg-surface p-4 text-left hover:border-teal">
                  <span className="flex items-start justify-between gap-3">
                    <span className="min-w-0"><span className="block truncate font-semibold">{b.name}</span><span className="block text-xs text-signal">{b.code} · {b.vertical}</span></span>
                    <StatusPill suspended={b.suspended} />
                  </span>
                  <span className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                    <span className="text-signal">Today</span><span className="tnum text-right">{formatTzs(b.grossToday)}</span>
                    <span className="text-signal">30 days</span><span className="tnum text-right">{formatTzs(b.gross30d)}</span>
                    <span className="text-signal">Online / staff</span><span className="tnum text-right">{b.online} / {b.staff}</span>
                    <span className="text-signal">Open · paid today</span><span className="tnum text-right">{b.openOrders} · {b.ordersToday}</span>
                    <span className="text-signal">Last activity</span><span className="text-right">{ago(now, b.lastActivityAt)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {/* Tablets and up: table */}
          <div className="hidden overflow-x-auto rounded-2xl border border-line bg-surface md:block">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-signal">
                <tr className="border-b border-line">
                  {["Business", "Status", "Staff", "Online", "Open", "Paid today", "Sales today", "Sales 30 d", "Last activity"].map((h, i) => (
                    <th key={h} scope="col" className={cx("px-3 py-2.5 font-medium whitespace-nowrap", i >= 2 && i <= 7 && "text-right")}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {list.map((b) => (
                  <tr key={b.id} className="border-b border-line last:border-0 hover:bg-raised">
                    <td className="px-3 py-2">
                      <button type="button" onClick={() => onOpen(b.id)} className="block min-h-9 max-w-64 rounded-lg text-left">
                        <span className="block truncate font-medium text-teal-hi">{b.name}</span><span className="block text-xs text-signal">{b.code} · {b.vertical}</span>
                      </button>
                    </td>
                    <td className="px-3 py-2"><StatusPill suspended={b.suspended} /></td>
                    <td className="tnum px-3 py-2 text-right">{b.staff}</td>
                    <td className={cx("tnum px-3 py-2 text-right", b.online ? "text-teal-hi" : "text-signal")}>{b.online}</td>
                    <td className="tnum px-3 py-2 text-right">{b.openOrders}</td>
                    <td className="tnum px-3 py-2 text-right">{b.ordersToday}</td>
                    <td className="tnum px-3 py-2 text-right whitespace-nowrap">{formatTzs(b.grossToday)}</td>
                    <td className="tnum px-3 py-2 text-right whitespace-nowrap">{formatTzs(b.gross30d)}</td>
                    <td className="px-3 py-2 whitespace-nowrap text-signal">{ago(now, b.lastActivityAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}

function BusinessDetail({ id, now, onBack, onChanged, onDenied }: { id: string; now: number; onBack: () => void; onChanged: () => void; onDenied: (s: number) => void }) {
  const { data, error, reload } = usePoll<Detail>(`/admin/businesses/${id}`, onDenied);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pinFor, setPinFor] = useState<StaffRow | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const back = <Button small variant="ghost" onClick={onBack} className="mb-3">← All businesses</Button>;
  if (!data) return <>{back}{error ? <ErrorState message={error} onRetry={reload} /> : <Loading />}</>;
  const b = data.business;

  async function suspend(suspended: boolean) {
    setBusy(true); setErr(null);
    try { await api(`/admin/businesses/${id}`, { method: "PATCH", body: { suspended } }); setConfirm(false); reload(); onChanged(); }
    catch (e) { setErr(errMsg(e)); }
    setBusy(false);
  }
  const maxDay = Math.max(1, ...data.byDay.map((d) => d.gross));
  const methods = Object.entries(data.byMethod).sort((a, c) => c[1] - a[1]);
  const methodTotal = methods.reduce((n, [, v]) => n + v, 0);

  return (
    <>
      {back}
      <PageHeader
        title={b.name}
        sub={`Code ${b.code} · ${b.vertical} · since ${fmtDateTime(b.createdAt)}`}
        actions={<>
          <StatusPill suspended={b.suspended} />
          {b.suspended
            ? <Button variant="primary" busy={busy} onClick={() => suspend(false)}>Reactivate</Button>
            : <Button onClick={() => { setErr(null); setConfirm(true); }}>Suspend</Button>}
        </>}
      />
      {b.suspended && <div className="mb-4"><Notice tone="crit">Suspended: nobody at this business can sign in or use the POS. Their data is kept.</Notice></div>}
      {err && !confirm && <div className="mb-4"><Notice tone="crit">{err}</Notice></div>}
      {note && <div className="mb-4"><Notice tone="teal">{note}</Notice></div>}

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Sales today" value={formatTzs(b.grossToday)} sub={plural(b.ordersToday, "paid order")} />
        <Stat label="Sales 30 days" value={formatTzs(b.gross30d)} />
        <Stat label="Open orders" value={String(b.openOrders)} />
        <Stat label="Staff online" value={`${b.online} / ${b.staff}`} sub={`Last activity: ${ago(now, b.lastActivityAt).toLowerCase()}`} />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <h2 className="mb-3 font-semibold">Sales, last 14 days</h2>
          <ol className="flex h-40 items-end gap-1" aria-label="Sales per day">
            {data.byDay.map((d) => (
              <li key={d.date} className="flex h-full min-w-0 flex-1 flex-col justify-end" title={`${d.date}: ${formatTzs(d.gross)} · ${plural(d.orders, "order")}`}>
                <span className="sr-only">{d.date}: {formatTzs(d.gross)}, {plural(d.orders, "order")}</span>
                <span className={cx("block rounded-t-md", d.gross ? "bg-teal" : "bg-line")} style={{ height: d.gross ? `${Math.max(3, (d.gross / maxDay) * 100)}%` : "2px" }} />
              </li>
            ))}
          </ol>
          <div className="mt-2 flex justify-between text-xs text-signal"><span>{data.byDay[0].date}</span><span>Peak {formatTzs(maxDay === 1 ? 0 : maxDay)}</span><span>{data.byDay[13].date}</span></div>
        </Card>

        <Card>
          <h2 className="mb-3 font-semibold">Takings by payment method, 30 days</h2>
          {!methods.length ? <p className="text-sm text-signal">No payments in the last 30 days.</p> : (
            <ul className="space-y-3">
              {methods.map(([m, v]) => (
                <li key={m} className="space-y-1">
                  <div className="flex justify-between gap-3 text-sm"><span className="truncate">{METHOD_LABEL[m] ?? m}</span><span className="tnum shrink-0 text-signal">{formatTzs(v)} · {methodTotal ? Math.round((v / methodTotal) * 100) : 0}%</span></div>
                  <div className="h-2 rounded-full bg-line" role="presentation"><div className="h-2 rounded-full bg-teal" style={{ width: `${methodTotal ? Math.max(2, (v / methodTotal) * 100) : 0}%` }} /></div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <h2 className="mb-3 font-semibold">Staff</h2>
          <ul className="divide-y divide-line">
            {data.staff.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{s.name} <span className="font-normal text-signal">@{s.username}</span></p>
                  <p className="text-xs text-signal">{s.role} · {s.online ? "online now" : s.lastSeenAt == null ? "not seen yet" : `last seen ${ago(now, s.lastSeenAt).toLowerCase()}`}</p>
                </div>
                <div className="flex items-center gap-2">
                  {!s.active ? <Badge tone="crit">Inactive</Badge> : s.online ? <Badge tone="teal">Online</Badge> : <Badge>Offline</Badge>}
                  <Button small onClick={() => { setNote(null); setPinFor(s); }}>Reset PIN</Button>
                </div>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <h2 className="mb-3 font-semibold">Profile</h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            {([["TIN", b.tin], ["Phone", b.phone], ["Address", b.address], ["VAT rate", `${b.vatRatePercent}%`],
              ["Payment channels", b.paymentMethods.map((m) => METHOD_LABEL[m] ?? m).join(", ")]] as const).map(([k, v]) => (
              <div key={k} className="contents"><dt className="text-signal">{k}</dt><dd className="min-w-0 break-words">{v || "—"}</dd></div>
            ))}
          </dl>
        </Card>

        <Card className="lg:col-span-2">
          <h2 className="mb-3 font-semibold">Recent orders</h2>
          {!data.recentOrders.length ? <p className="text-sm text-signal">No orders yet.</p> : (
            <ul className="divide-y divide-line">
              {data.recentOrders.map((o) => (
                <li key={o.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5 text-sm">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="tnum w-12 shrink-0 font-medium">#{o.number}</span>
                    <StatusBadge status={o.status} />
                    <span className="truncate text-signal">{o.staffName} · {fmtDateTime(o.createdAt)}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    {o.methods.length > 0 && <span className="text-xs text-signal">{o.methods.map((m) => METHOD_LABEL[m] ?? m).join(" + ")}</span>}
                    <span className="tnum font-medium">{formatTzs(o.total)}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {confirm && <Confirm title={`Suspend ${b.name}?`} message="Everyone at this business is signed out of the POS and back-office and cannot sign in until you reactivate it. No data is deleted." action="Suspend business" busy={busy} error={err} onConfirm={() => suspend(true)} onClose={() => setConfirm(false)} />}
      {pinFor && <ResetPin businessId={id} staff={pinFor} onClose={() => setPinFor(null)} onDone={() => { setNote(`New PIN set for ${pinFor.name}. They have been signed out everywhere.`); setPinFor(null); }} />}
    </>
  );
}

const PIN_RE = /^\d{4,8}$/;
const pinInput = (v: string) => v.replace(/\D/g, "").slice(0, 8);

function ResetPin({ businessId, staff, onClose, onDone }: { businessId: string; staff: StaffRow; onClose: () => void; onDone: () => void }) {
  const [pin, setPin] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!PIN_RE.test(pin)) return setErr("PIN must be 4 to 8 digits");
    setBusy(true); setErr(null);
    try { await api(`/admin/businesses/${businessId}/staff/${staff.id}/pin`, { method: "POST", body: { pin } }); onDone(); }
    catch (x) { setErr(errMsg(x)); setBusy(false); }
  }
  return (
    <Modal title={`Reset PIN for ${staff.name}`} onClose={onClose}>
      <form onSubmit={submit} noValidate autoComplete="off" className="space-y-4">
        <p className="text-sm text-signal">Sets a new PIN for @{staff.username} ({staff.role}) and signs them out on every device. Give them the PIN over a trusted channel.</p>
        <Field label="New PIN (4–8 digits)" error={err ?? undefined}>{(id, d) => <Input id={id} aria-describedby={d} type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(pinInput(e.target.value))} autoComplete="new-password" />}</Field>
        <div className="flex gap-2"><Button type="submit" variant="primary" busy={busy}>Set new PIN</Button><Button onClick={onClose}>Cancel</Button></div>
      </form>
    </Modal>
  );
}

function NewBusiness({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [f, setF] = useState({ name: "", vertical: "restaurant" as Vertical, ownerName: "", username: "owner", pin: "", sample: true });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formErr, setFormErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<Business | null>(null);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (!f.name.trim()) er.name = "Business name is required";
    if (!f.ownerName.trim()) er.ownerName = "Owner name is required";
    if (!/^[a-z0-9._-]{3,32}$/i.test(f.username.trim())) er.username = "3–32 letters, digits, . _ -";
    if (!PIN_RE.test(f.pin)) er.pin = "PIN must be 4 to 8 digits";
    setErrors(er); setFormErr(null);
    if (Object.keys(er).length) return;
    setBusy(true);
    try {
      const r = await api<{ business: Business }>("/admin/businesses", { method: "POST", body: {
        name: f.name.trim(), vertical: f.vertical, owner: { name: f.ownerName.trim(), username: f.username.trim().toLowerCase(), pin: f.pin }, sampleData: f.sample } });
      setCreated(r.business); onCreated();
    } catch (x) { setFormErr(errMsg(x)); }
    setBusy(false);
  }

  return (
    <Modal title="New business" onClose={onClose}>
      {created ? (
        <div className="space-y-4 text-center">
          <Notice tone="teal">Business created.</Notice>
          <div>
            <p className="text-sm text-signal">Business code</p>
            <p className="tnum select-all text-4xl font-bold tracking-widest text-teal-hi" data-testid="business-code">{created.code}</p>
          </div>
          <p className="text-sm text-signal">{created.name} · {created.vertical}. The owner signs in with this code, the username “{f.username.trim().toLowerCase()}” and their PIN.</p>
          <Button variant="primary" onClick={onClose}>Done</Button>
        </div>
      ) : (
        <form onSubmit={submit} noValidate autoComplete="off" className="space-y-4">
          {formErr && <Notice tone="crit">{formErr}</Notice>}
          <Field label="Business name" error={errors.name}>{(id, d) => <Input id={id} aria-describedby={d} value={f.name} onChange={(e) => set("name", e.target.value)} maxLength={100} />}</Field>
          <Field label="Type">{(id) => <Select id={id} value={f.vertical} onChange={(e) => set("vertical", e.target.value as Vertical)}><option value="restaurant">Restaurant (tables, waiters, kitchen)</option><option value="retail">Retail (counter only)</option></Select>}</Field>
          <Field label="Owner name" error={errors.ownerName}>{(id, d) => <Input id={id} aria-describedby={d} value={f.ownerName} onChange={(e) => set("ownerName", e.target.value)} maxLength={60} />}</Field>
          <Field label="Owner username" error={errors.username}>{(id, d) => <Input id={id} aria-describedby={d} value={f.username} onChange={(e) => set("username", e.target.value)} autoCapitalize="none" spellCheck={false} />}</Field>
          <Field label="Owner PIN (4–8 digits)" error={errors.pin}>{(id, d) => <Input id={id} aria-describedby={d} type="password" inputMode="numeric" value={f.pin} onChange={(e) => set("pin", pinInput(e.target.value))} autoComplete="new-password" />}</Field>
          <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" checked={f.sample} onChange={(e) => set("sample", e.target.checked)} className="size-5 accent-teal" /> Add sample menu{f.vertical === "restaurant" ? " and tables" : ""}</label>
          <div className="flex gap-2"><Button type="submit" variant="primary" busy={busy}>Create business</Button><Button onClick={onClose}>Cancel</Button></div>
        </form>
      )}
    </Modal>
  );
}
