import Image from "next/image";
import type { CSSProperties, ReactNode } from "react";
import { GLYPH } from "./parts";

/* Motion-graphics scenes for the site's heroes (hero-reel.tsx, scene-hero.tsx). Each scene is built from real DELVE screenshots on a
   fixed 1000x460 design canvas; --u (globals.css, .reel-stage) is one design pixel, so scenes scale with their stage. Classes r-* are
   animated in globals.css only with no reduced-motion preference, and only inside an active (.reel-on) scene; without motion
   every scene shows its final frame. Keep text chips between x=160 and x=840 so they stay whole on a 375px phone. */

/** Design pixels -> CSS length. */
export const u = (n: number) => `calc(var(--u) * ${n})`;
export const at = (x: number, y: number, w?: number, extra: CSSProperties = {}): CSSProperties => ({ left: u(x), top: u(y), ...(w ? { width: u(w) } : {}), ...extra });
export const d = (s: number, extra: Record<string, string | number> = {}) => ({ "--d": `${s}s`, ...extra }) as CSSProperties;

export function Shot({ src, alt, x, y, w, rot = 0, delay = 0, priority = false, z = 10 }: { src: string; alt: string; x: number; y: number; w: number; rot?: number; delay?: number; priority?: boolean; z?: number }) {
  return (
    <div className="r-in r-float absolute" style={{ ...at(x, y, w), rotate: `${rot}deg`, zIndex: z, ...d(delay, { "--f": `${5 + (x % 3)}s` }) }}>
      <div className="bg-reef shadow-[0_2.5rem_4rem_-1.5rem_rgb(0_0_0/0.8)] ring-1 ring-white/10" style={{ padding: u(5), borderRadius: u(26) }}>
        <Image src={src} alt={alt} width={540} height={1200} priority={priority} sizes="(min-width: 1024px) 230px, 170px" className="h-auto w-full" style={{ borderRadius: u(21) }} />
      </div>
    </div>
  );
}

/** A floating UI chip (pill) that pops in. */
export function Chip({ x, y, delay, tone = "glass", icon, children, className = "r-pop" }: { x: number; y: number; delay: number; tone?: "glass" | "brand" | "warn" | "paper"; icon?: ReactNode; children: ReactNode; className?: string }) {
  const tones = {
    glass: "bg-white/12 text-white ring-1 ring-white/20 backdrop-blur-md",
    brand: "bg-brand text-ink",
    warn: "bg-[#d9a441] text-ink",
    paper: "bg-card text-ink",
  };
  return (
    <div className={`${className} absolute z-30 flex items-center whitespace-nowrap rounded-full font-semibold shadow-[0_1rem_2rem_-0.75rem_rgb(0_0_0/0.6)] ${tones[tone]}`}
      style={{ ...at(x, y), gap: u(8), padding: `${u(9)} ${u(16)}`, fontSize: u(15), ...d(delay) }}>
      {icon}{children}
    </div>
  );
}

export const ico = (path: string) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ width: u(18), height: u(18) }}><path d={path} /></svg>;
export const BELL = "M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 0 0 4 0";
export const WIFI_OFF = "M2 2l20 20M8.5 16.5a5 5 0 0 1 7 0M5 12.9a10 10 0 0 1 5.2-2.8M19 12.9a10 10 0 0 0-2.3-1.6M2 8.8a15 15 0 0 1 4.3-2.6M22 8.8A15 15 0 0 0 11 5M12 20h.01";
export const CLOUD = "M7 18a5 5 0 1 1 .9-9.9A6 6 0 0 1 19 9.5a4.5 4.5 0 0 1-.5 8.5z";

/** A dot (or card) travelling dx design px to the right along an arc of height `arc` (0 = straight). */
export function Flyer({ x, y, dx, arc = 0, t, delay, loop = false, children }: { x: number; y: number; dx: number; arc?: number; t: number; delay: number; loop?: boolean; children: ReactNode }) {
  return (
    <div className={`${loop ? "r-pulse" : "r-fly"} absolute z-40`} style={{ ...at(x, y), ...d(delay, { "--dx": u(dx), "--t": `${t}s` }) }}>
      <div style={{ "--arc": u(arc) } as CSSProperties}>{children}</div>
    </div>
  );
}
export const Dot = () => <span className="block rounded-full bg-brand-hi shadow-[0_0_1rem_0.25rem_rgb(25_181_184/0.7)]" style={{ width: u(10), height: u(10), marginLeft: u(-5), marginTop: u(-5) }} />;

export function Ripple({ x, y, delays }: { x: number; y: number; delays: number[] }) {
  return delays.map((s) => (
    <span key={s} aria-hidden="true" className="r-ring absolute z-0 rounded-full border-2 border-brand-hi" style={{ ...at(x - 90, y - 90, 180), height: u(180), ...d(s) }} />
  ));
}

export function Line({ x1, y1, x2, y2, delay, flow = false }: { x1: number; y1: number; x2: number; y2: number; delay: number; flow?: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 1000 460" className="absolute inset-0 z-0 size-full" preserveAspectRatio="none">
      <line x1={x1} y1={y1} x2={x2} y2={y2} pathLength={1} className={flow ? "r-draw r-dash" : "r-draw"} style={d(delay)} stroke="rgb(25 181 184 / 0.55)" strokeWidth={2} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/* ---------- the four scenes ---------- */

export function SceneSystem() {
  return (
    <>
      <Line x1={250} y1={250} x2={500} y2={250} delay={0.9} flow />
      <Line x1={500} y1={250} x2={750} y2={250} delay={1.1} flow />
      <Shot src="/site/waiter-floor-live.webp" alt="Waiter app floor plan with occupied tables and a ready order" x={150} y={70} w={160} rot={-6} delay={0.25} priority />
      <Shot src="/site/counter-cash-change.webp" alt="Counter taking cash and working out the change" x={410} y={40} w={180} delay={0} priority z={20} />
      <Shot src="/site/kitchen-new-ticket.webp" alt="Kitchen board with new tickets" x={690} y={70} w={160} rot={6} delay={0.45} priority />
      <Flyer x={310} y={250} dx={100} t={1.4} delay={1.6} loop><Dot /></Flyer>
      <Flyer x={590} y={250} dx={100} t={1.4} delay={2.1} loop><Dot /></Flyer>
      <Chip x={410} y={4} delay={1.2} icon={<span className="r-live block rounded-full bg-brand-hi" style={{ width: u(9), height: u(9) }} />}>Live on every screen</Chip>
      <Chip x={165} y={360} delay={1.7} tone="paper" icon={<span className="text-sea">{ico(GLYPH.check)}</span>}>T3 sent to kitchen</Chip>
      <Chip x={455} y={392} delay={2.2} tone="brand" icon={ico(GLYPH.check)}>Paid · change worked out</Chip>
      <Chip x={680} y={36} delay={2.7} tone="paper" icon={<span className="text-sea">{ico(BELL)}</span>}>New ticket</Chip>
    </>
  );
}

export function SceneKitchen() {
  return (
    <>
      <Shot src="/site/waiter-cart.webp" alt="Waiter app with an order for table T3 ready to send to the kitchen" x={190} y={40} w={175} rot={-4} delay={0} />
      <Ripple x={722} y={230} delays={[2.9, 3.5, 4.1]} />
      <Shot src="/site/kitchen-new-ticket.webp" alt="Kitchen board showing the new ticket" x={635} y={40} w={175} rot={4} delay={0.2} />
      <Flyer x={290} y={190} dx={380} arc={120} t={1.5} delay={1.3}>
        <div className="rounded-2xl bg-card text-ink shadow-[0_1.5rem_3rem_-1rem_rgb(0_0_0/0.7)]" style={{ width: u(170), padding: `${u(12)} ${u(14)}`, marginLeft: u(-85), marginTop: u(-35), fontSize: u(14) }}>
          <p className="font-semibold" style={{ fontSize: u(16) }}>Table T3</p>
          <p className="text-ink-soft">2 dishes · 1 note</p>
        </div>
      </Flyer>
      <Chip x={170} y={380} delay={1.0} tone="paper" icon={<span className="text-sea">{ico(GLYPH.check)}</span>}>Sent to kitchen</Chip>
      <Chip x={600} y={380} delay={2.9} tone="brand" icon={ico(BELL)}>Beep · new ticket</Chip>
    </>
  );
}

const PAY_CHIPS = [["Cash", 180, 95], ["M-Pesa", 160, 175], ["Tigo Pesa", 180, 255], ["Airtel Money", 640, 95], ["HaloPesa", 660, 175], ["Card", 640, 255]] as const;
export function ScenePay() {
  return (
    <>
      <Shot src="/site/pay-mpesa-split.webp" alt="Pay sheet taking part of a bill by M-Pesa with its transaction reference" x={412} y={36} w={176} delay={0} z={20} />
      {PAY_CHIPS.map(([m, x, y], i) => (
        <Chip key={m} x={x} y={y} delay={0.5 + i * 0.18} className={m === "Cash" || m === "M-Pesa" ? "r-pop r-hl" : "r-pop"}>{m}</Chip>
      ))}
      <Chip x={392} y={392} delay={2.7} tone="paper" icon={<span className="text-sea">{ico(GLYPH.check)}</span>}>Paid in full · M-Pesa + Cash</Chip>
    </>
  );
}

export function SceneOffline() {
  return (
    <>
      <Line x1={420} y1={240} x2={690} y2={240} delay={0.6} />
      <Shot src="/site/offline-pending.webp" alt="Waiter app marked offline with an order waiting to sync" x={240} y={40} w={175} rot={-3} delay={0} z={20} />
      <div className="r-pop absolute z-10 flex flex-col items-center justify-center rounded-full bg-reef text-brand-hi ring-1 ring-white/15" style={{ ...at(690, 170, 140), height: u(140), gap: u(4), ...d(0.4) }}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ width: u(44), height: u(44) }}><path d={CLOUD} /></svg>
        <span className="font-semibold text-white" style={{ fontSize: u(14) }}>Back office</span>
      </div>
      <Chip x={455} y={150} delay={0.9} tone="warn" icon={ico(WIFI_OFF)} className="r-blip">Offline · saved on the phone</Chip>
      <Chip x={470} y={150} delay={3.6} tone="brand" icon={ico(GLYPH.check)}>Back online · synced</Chip>
      <Flyer x={430} y={240} dx={250} t={1.1} delay={3.7} loop><Dot /></Flyer>
      <Flyer x={430} y={240} dx={250} t={1.1} delay={4.07} loop><Dot /></Flyer>
      <Flyer x={430} y={240} dx={250} t={1.1} delay={4.44} loop><Dot /></Flyer>
      <Chip x={680} y={330} delay={4.4} tone="paper" icon={<span className="text-sea">{ico(GLYPH.check)}</span>}>Nothing lost</Chip>
    </>
  );
}


/** A back-office screenshot (1120x860 crop of the web app) in a browser window. */
export function Screen({ src, alt, x, y, w, delay = 0, path, priority = false, z = 10 }: { src: string; alt: string; x: number; y: number; w: number; delay?: number; path: string; priority?: boolean; z?: number }) {
  return (
    <div className="r-in absolute overflow-hidden bg-reef shadow-[0_2.5rem_5rem_-1.5rem_rgb(0_0_0/0.85)] ring-1 ring-white/12" style={{ ...at(x, y, w), zIndex: z, borderRadius: u(14), ...d(delay) }}>
      <div className="flex items-center bg-[#0d3335]" style={{ height: u(26), gap: u(6), paddingInline: u(12) }}>
        {[0, 1, 2].map((i) => <span key={i} className="rounded-full bg-white/25" style={{ width: u(8), height: u(8) }} />)}
        <span className="ml-auto mr-auto rounded-full bg-white/10 text-white/60" style={{ fontSize: u(11), padding: `${u(2)} ${u(14)}` }}>delve · {path}</span>
      </div>
      <Image src={src} alt={alt} width={1120} height={860} priority={priority} sizes="(min-width: 1024px) 640px, 90vw" className="block h-auto w-full" />
    </div>
  );
}

const tick = <span className="text-sea">{ico(GLYPH.check)}</span>;

/** Three chips stacking up on the left (what was recorded), the screen it lands in, and a closing chip. */
function StackScene({ screen, alt, path, chips, finale }: { screen: string; alt: string; path: string; chips: string[]; finale: string }) {
  return (
    <>
      <Screen src={screen} alt={alt} path={path} x={330} y={16} w={520} delay={0} priority />
      {chips.map((c, i) => <Chip key={c} x={165} y={110 + i * 70} delay={0.7 + i * 0.45} tone="paper" icon={tick}>{c}</Chip>)}
      <Chip x={470} y={390} delay={2.6} tone="brand" icon={ico(GLYPH.check)}>{finale}</Chip>
    </>
  );
}

export const SceneBooks = () => <StackScene screen="/site/bo-statements.webp" alt="Profit and loss for November in the DELVE back office" path="statements"
  chips={["Sales · 30 Nov", "Supplier bill · KFP-105", "Payroll · November"]} finale="Statements always up to date" />;
export const SceneStock = () => <StackScene screen="/site/bo-stock.webp" alt="Stock register with quantities, average cost and value" path="stock"
  chips={["Received · chicken 40 kg", "Counted · 30 Nov", "Valued at average cost"]} finale="Stock on the balance sheet" />;
export const ScenePeople = () => <StackScene screen="/site/bo-people.webp" alt="People and pay: five staff with salaries and deductions" path="people & pay"
  chips={["Payroll · November", "PAYE · NSSF · WCF · SDL", "Paid from the bank"]} finale="Posted to the books" />;

export function SceneLive() {
  return (
    <>
      <Screen src="/site/bo-live.webp" alt="Live back office: today's sales, the floor and open orders" path="live" x={300} y={16} w={540} delay={0} priority />
      <Shot src="/site/waiter-floor-live.webp" alt="Waiter app floor plan" x={160} y={95} w={140} rot={-6} delay={0.35} z={20} />
      <Flyer x={300} y={250} dx={120} t={1.1} delay={1.3} loop><Dot /></Flyer>
      <Flyer x={300} y={250} dx={120} t={1.1} delay={1.85} loop><Dot /></Flyer>
      <Chip x={430} y={0} delay={1.0} icon={<span className="r-live block rounded-full bg-brand-hi" style={{ width: u(9), height: u(9) }} />}>Updates as it happens</Chip>
      <Chip x={640} y={170} delay={1.7} tone="paper" icon={tick}>Table V1 · TZS 27,000</Chip>
      <Chip x={600} y={392} delay={2.4} tone="brand" icon={ico(GLYPH.check)}>Paid · M-Pesa</Chip>
    </>
  );
}

export function SceneKitchenBoard() {
  return (
    <>
      <Line x1={330} y1={240} x2={670} y2={240} delay={0.8} flow />
      <Shot src="/site/kitchen-new-ticket.webp" alt="Kitchen board: new tickets" x={170} y={48} w={160} rot={-5} delay={0} />
      <Shot src="/site/kitchen-preparing.webp" alt="Kitchen board: a ticket being prepared" x={420} y={28} w={160} delay={0.2} z={20} />
      <Shot src="/site/kitchen-ready.webp" alt="Kitchen board: a ticket ready for the waiter" x={670} y={48} w={160} rot={5} delay={0.4} />
      <Ripple x={250} y={240} delays={[1.0, 1.6]} />
      <Flyer x={330} y={240} dx={90} t={0.9} delay={1.6} loop><Dot /></Flyer>
      <Flyer x={580} y={240} dx={90} t={0.9} delay={2.2} loop><Dot /></Flyer>
      <Chip x={185} y={392} delay={1.0} tone="brand" icon={ico(BELL)}>New</Chip>
      <Chip x={440} y={392} delay={1.8} tone="paper">Preparing</Chip>
      <Chip x={690} y={392} delay={2.6} tone="paper" icon={tick}>Ready</Chip>
    </>
  );
}

export function SceneCounter() {
  return (
    <>
      <Shot src="/site/counter-quick-sale.webp" alt="Counter building a quick sale" x={230} y={40} w={175} rot={-4} delay={0} />
      <Shot src="/site/pay-cash-change.webp" alt="Counter taking cash and showing the change" x={595} y={40} w={175} rot={4} delay={0.25} />
      <Flyer x={330} y={200} dx={360} arc={90} t={1.4} delay={1.3}>
        <div className="rounded-2xl bg-card text-ink shadow-[0_1.5rem_3rem_-1rem_rgb(0_0_0/0.7)]" style={{ width: u(150), padding: `${u(10)} ${u(14)}`, marginLeft: u(-75), marginTop: u(-30), fontSize: u(14) }}>
          <p className="font-semibold" style={{ fontSize: u(16) }}>TZS 7,500</p>
          <p className="text-ink-soft">2 items</p>
        </div>
      </Flyer>
      <Chip x={180} y={385} delay={0.9} tone="paper" icon={tick}>Quick sale</Chip>
      <Chip x={575} y={385} delay={2.8} tone="brand" icon={ico(GLYPH.check)}>Change TZS 2,500</Chip>
    </>
  );
}

export function SceneShop() {
  return (
    <>
      <Shot src="/site/shop-counter.webp" alt="Shop counter with product search and grocery items" x={250} y={40} w={175} rot={-4} delay={0} />
      <Shot src="/site/duka-receipt.webp" alt="A paid shop sale with its receipt" x={575} y={40} w={175} rot={4} delay={0.3} />
      <Flyer x={430} y={230} dx={140} t={1.0} delay={1.4} loop><Dot /></Flyer>
      <Chip x={170} y={90} delay={0.8} tone="paper" icon={tick}>Search or tap</Chip>
      <Chip x={420} y={392} delay={1.6} tone="brand" icon={ico(GLYPH.check)}>Paid in full · Cash</Chip>
      <Chip x={650} y={110} delay={2.4} tone="paper" icon={tick}>Receipt shared</Chip>
    </>
  );
}

const ROLE_CHIPS = [["Owner", 190, 110], ["Manager", 170, 190], ["Cashier", 190, 270], ["Waiter", 650, 110], ["Kitchen", 660, 190], ["Your PIN only", 640, 270]] as const;
export function SceneRoles() {
  return (
    <>
      <Shot src="/site/roles.webp" alt="Owner choosing between the waiter, counter and kitchen modules" x={412} y={36} w={176} delay={0} z={20} />
      {ROLE_CHIPS.map(([r, x, y], i) => <Chip key={r} x={x} y={y} delay={0.5 + i * 0.18} className={i === 5 ? "r-pop r-hl" : "r-pop"}>{r}</Chip>)}
      <Chip x={380} y={392} delay={2.7} tone="paper" icon={tick}>Every change on the record</Chip>
    </>
  );
}

const CODE = [
  ["POST", "https://your-system/delve"],
  ["X-Delve-Event", "order.upserted"],
  ["X-Delve-Signature", "sha256=9f2c…e41a"],
  ["", ""],
  ["type", "\"order.upserted\""],
  ["action", "\"paid\""],
  ["seq", "1842"],
  ["data", "{ number: 702, total: 27000 … }"],
] as const;

/** A signed webhook: the request writes itself out line by line, travels to "your system", and is checked and accepted. */
export function SceneWebhook() {
  return (
    <>
      <Line x1={520} y1={230} x2={650} y2={230} delay={1.9} flow />
      <div className="r-in absolute z-20 overflow-hidden bg-[#06292b] font-mono text-white shadow-[0_2.5rem_5rem_-1.5rem_rgb(0_0_0/0.85)] ring-1 ring-white/12"
        style={{ ...at(165, 60, 355), borderRadius: u(16), fontSize: u(13.5), ...d(0) }}>
        <div className="flex items-center bg-[#0d3335]" style={{ height: u(26), gap: u(6), paddingInline: u(12) }}>
          {[0, 1, 2].map((i) => <span key={i} className="rounded-full bg-white/25" style={{ width: u(8), height: u(8) }} />)}
          <span className="ml-auto text-white/50" style={{ fontSize: u(11) }}>webhook delivery</span>
        </div>
        <div style={{ padding: `${u(14)} ${u(16)}`, lineHeight: 1.75 }}>
          {CODE.map(([k, v], i) => k === "" ? <div key={i} style={{ height: u(10) }} /> : (
            <div key={i} className="r-pop truncate" style={{ ...d(0.35 + i * 0.16), transformOrigin: "left center" }}>
              <span className={i === 0 ? "font-bold text-brand-hi" : "text-brand-hi/80"}>{k}{i > 0 ? ":" : ""}</span>{" "}
              <span className={i > 3 ? "text-[#f3d28a]" : "text-white/85"}>{v}</span>
            </div>
          ))}
        </div>
      </div>
      <Flyer x={525} y={230} dx={120} t={0.9} delay={2.1} loop><Dot /></Flyer>
      <Flyer x={525} y={230} dx={120} t={0.9} delay={2.4} loop><Dot /></Flyer>
      <div className="r-pop absolute z-10 flex flex-col items-center justify-center rounded-3xl bg-reef text-brand-hi ring-1 ring-white/15" style={{ ...at(655, 150, 170), height: u(160), gap: u(8), ...d(1.6) }}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ width: u(40), height: u(40) }}><path d="M4 5h16v10H4zM8 19h8M12 15v4" /></svg>
        <span className="font-semibold text-white" style={{ fontSize: u(14) }}>Your system</span>
      </div>
      <Chip x={600} y={60} delay={2.6} tone="paper" icon={tick}>Signature checked</Chip>
      <Chip x={630} y={390} delay={3.1} tone="brand" icon={ico(GLYPH.check)}>200 OK · delivered</Chip>
      <Chip x={170} y={395} delay={3.6}>Retried if it fails</Chip>
    </>
  );
}
