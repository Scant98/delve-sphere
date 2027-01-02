// Delve AI's own answers: every figure is worked out here from the records. Reads only. Claude may ask for them, but never makes them.
import type { Answer } from "../lib/assistant.ts";
import { formatTzs as T, METHOD_LABEL } from "../lib/money.ts";
import { all } from "./db.ts";
import { summary } from "./reports.ts";
import { DAY, eatDayStart } from "./time.ts";
import type { BizRow, StaffRow } from "./auth.ts";
import { addDays, booksRow, monthOf, today } from "./books/ledger.ts";
import { stockView } from "./books/stock.ts";
import { deskReport } from "./desk.ts";
import { homeView, lastDays } from "./home.ts";

export type Lang = "en" | "sw";
export interface Ask { biz: BizRow; staff: StaffRow; lang: Lang; now: number }
type Make = (a: Ask) => Answer;

const WD = { en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], sw: ["Jumapili", "Jumatatu", "Jumanne", "Jumatano", "Alhamisi", "Ijumaa", "Jumamosi"] };
const wd = (d: string, lang: Lang) => WD[lang][new Date(`${d}T12:00:00Z`).getUTCDay()];
const sum = (l: number[]) => l.reduce((a, b) => a + b, 0);
const pct = (a: number, b: number) => (b ? (a / b - 1) * 100 : 0);
const p1 = (n: number) => `${Math.abs(n).toFixed(1)}%`;
const n0 = (n: number) => Math.round(n).toLocaleString("en-US");
const more = (n: number, en: boolean) => (en ? (n >= 0 ? "more" : "less") : n >= 0 ? "zaidi" : "pungufu");
const range = (biz: BizRow, from: string, to: string, now: number) => summary(biz, new URLSearchParams({ from, to }), now);
/** Sales of whole days that have ended, so a half day is never compared with a full one. */
const ended = (a: Ask, days: number, back = 0) => { const to = addDays(today(a.now), -1 - back); return range(a.biz, addDays(to, 1 - days), to, a.now); };

interface Sold { productId: string; name: string; qty: number; amount: number }
const products = (a: Ask, days: number, back = 0) => { const end = eatDayStart(a.now) - back * DAY; return all<Sold>(
  `SELECT i.productId, MAX(i.name) name, SUM(i.qty) qty, SUM(i.qty * i.unitPrice) amount FROM order_items i JOIN orders o ON o.id = i.orderId
   WHERE o.businessId = ? AND o.status = 'paid' AND o.closedAt >= ? AND o.closedAt < ? AND i.voided = 0 AND i.productId <> o.businessId GROUP BY i.productId ORDER BY amount DESC`, a.biz.id, end - days * DAY, end); };

/** The same weekday of the last weeks, the newest counting most, moved by how the last four weeks compare with the four before. */
export function forecast(biz: BizRow, now: number) {
  const days = lastDays(biz, 85, now).slice(0, -1).map((d) => d.gross), first = days.findIndex((d) => d > 0), have = first < 0 ? 0 : days.length - first;
  if (have < 21) return null;
  const guess = (until: number, ahead: number) => {                // `until` = index after the last day known
    const known = days.slice(first, until), at = known.length + ahead; let w = 0, v = 0;
    for (let k = 1; k <= 8; k++) { const i = at - 7 * k; if (i >= 0 && i < known.length && known[i] > 0) { const x = 0.75 ** k; w += x; v += x * known[i]; } }
    if (!w) return 0;
    const a = sum(known.slice(-28)), b = sum(known.slice(-56, -28)), trend = known.length >= 56 && b ? Math.min(1.15, Math.max(0.85, (a / b) ** 0.5)) : 1;
    return v / w * trend;
  };
  // How far off it would have been, day by day, over the last two to four weeks.
  const tests = Math.min(28, have - 14), miss: number[] = [];
  for (let i = days.length - tests; i < days.length; i++) if (days[i] > 0) miss.push(Math.abs(guess(i, 0) - days[i]) / days[i]);
  const err = miss.length ? sum(miss) / miss.length : 1, day = today(now);
  return { err, tests: miss.length, next: Array.from({ length: 7 }, (_, i) => { const x = Math.round(guess(days.length, i) / 100) * 100; return { date: addDays(day, i), expected: x, low: Math.round(x * (1 - err) / 100) * 100, high: Math.round(x * (1 + err) / 100) * 100 }; }) };
}

function need(a: Ask) {
  if (!booksRow(a.biz.id).booksFrom) return null;
  const items = stockView(a.biz, new URLSearchParams(), a.now).items.filter((i) => i.active), per = new Map(products(a, 28).map((p) => [p.productId, p.qty / 28]));
  return items.map((i) => { const day = i.productId ? (per.get(i.productId) ?? 0) * i.perSale / 1000 : 0, on = i.onHand / 1000; return { ...i, on, day, days: day > 0 ? Math.max(0, on / day) : null, buy: Math.max(0, Math.ceil(day * 7 + (i.reorder ?? 0) / 1000 - on)) }; });
}
const noBooks = (a: Ask): Answer => a.lang === "en" ? { text: "Stock is not counted in DELVE yet. Set up the books, then add your stock items.", go: { href: "/books", label: "Set up the books" } } : { text: "Bidhaa bado hazihesabiwi kwenye DELVE. Anzisha vitabu, kisha ongeza bidhaa.", go: { href: "/books", label: "Anzisha vitabu" } };

const money = (a: Ask, s: ReturnType<typeof summary>, before: ReturnType<typeof summary>, what: [string, string], than: [string, string]): Answer => {
  const en = a.lang === "en", d = pct(s.gross, before.gross);
  if (!s.orders) return { text: en ? `No paid orders ${what[0]}.` : `Hakuna oda zilizolipwa ${what[1]}.`, go: { href: "/reports", label: en ? "Open Reports" : "Fungua Ripoti" } };
  return {
    text: (en ? `You took ${T(s.gross)} ${what[0]}, VAT included.` : `Uliingiza ${T(s.gross)} ${what[1]}, pamoja na VAT.`) + (before.gross ? en ? ` That is ${p1(d)} ${more(d, true)} than ${than[0]}.` : ` Hiyo ni ${p1(d)} ${more(d, false)} kuliko ${than[1]}.` : ""),
    figures: [[en ? "Taken" : "Mapato", T(s.gross)], [en ? "Paid orders" : "Oda zilizolipwa", n0(s.orders)], [en ? "Average order" : "Wastani wa oda", T(Math.round(s.gross / s.orders))]].map(([label, value]) => ({ label, value })),
    bars: Object.entries(s.byMethod).filter(([, v]) => v > 0).sort((x, y) => y[1] - x[1]).map(([m, v]) => ({ label: METHOD_LABEL[m] ?? m, value: v, text: T(v) })),
    source: en ? "Paid orders, after discounts" : "Oda zilizolipwa, baada ya punguzo", go: { href: "/reports", label: en ? "Open Reports" : "Fungua Ripoti" },
  };
};

export const TOPICS: Record<string, { name: string; what: string; make: Make }> = {
  now: { name: "Needs attention", what: "what an owner or manager should do next, worst first", make: (a) => {
    const en = a.lang === "en", l = homeView(a.biz, a.staff, a.now).attention;
    return l.length ? { text: en ? `${l.length} ${l.length === 1 ? "thing needs" : "things need"} you. Start with: ${l[0].title}. ${l[0].detail}` : `Mambo ${l.length} yanakuhitaji. Anza na: ${l[0].title}. ${l[0].detail}`, table: { head: [en ? "What" : "Jambo", en ? "When" : "Lini"], rows: l.map((x) => [x.title, { critical: en ? "Urgent" : "Haraka", warn: en ? "Soon" : "Karibuni", info: en ? "When you can" : "Ukipata nafasi" }[x.tone]]) }, source: en ? "Till, books and stock" : "Till, vitabu na bidhaa", go: { href: l[0].href, label: en ? "Open the first one" : "Fungua la kwanza" } } : { text: en ? "Nothing needs you right now." : "Hakuna kinachokuhitaji sasa." };
  } },
  today: { name: "Today", what: "takings so far today, against the same weekday last week up to the same time", make: (a) => {
    const en = a.lang === "en", day = today(a.now), s = range(a.biz, day, day, a.now), b = summary(a.biz, new URLSearchParams({ from: String(eatDayStart(a.now) - 7 * DAY), to: String(a.now - 7 * DAY) }), a.now);
    return { ...money(a, s, b, ["so far today", "leo hadi sasa"], [`last ${wd(day, "en")} by this time`, `${wd(day, "sw")} iliyopita muda huu`]), go: { href: "/live", label: en ? "Open Live" : "Fungua Live" } };
  } },
  yesterday: { name: "Yesterday", what: "yesterday's takings against the same weekday a week before", make: (a) => { const d = addDays(today(a.now), -1), b = addDays(d, -7); return money(a, range(a.biz, d, d, a.now), range(a.biz, b, b, a.now), ["yesterday", "jana"], [`the ${wd(d, "en")} before`, `${wd(d, "sw")} iliyotangulia`]); } },
  week: { name: "Last 7 days", what: "takings of the last 7 full days against the 7 before", make: (a) => money(a, ended(a, 7), ended(a, 7, 7), ["in the last 7 full days", "siku 7 kamili zilizopita"], ["the 7 before", "7 zilizotangulia"]) },
  month: { name: "Last 30 days", what: "takings of the last 30 full days against the 30 before", make: (a) => money(a, ended(a, 30), ended(a, 30, 30), ["in the last 30 full days", "siku 30 kamili zilizopita"], ["the 30 before", "30 zilizotangulia"]) },
  why: { name: "Sales change", what: "what moved sales in the last 7 full days: orders, average order, days and dishes", make: (a) => {
    const en = a.lang === "en", s = ended(a, 7), b = ended(a, 7, 7), to = addDays(today(a.now), -1), g = (x: typeof s, d: string) => x.byDay.find((y) => y.date === d)?.gross ?? 0;
    if (!s.orders || !b.orders) return { text: en ? "There are not two weeks of sales to compare yet." : "Bado hakuna mauzo ya wiki mbili ya kulinganisha." };
    const pairs = Array.from({ length: 7 }, (_, i) => { const d = addDays(to, i - 6); return { label: wd(d, a.lang).slice(0, 3), day: wd(d, a.lang), now: g(s, d), before: g(b, addDays(d, -7)) }; }), big = pairs.reduce((x, y) => (Math.abs(y.now - y.before) > Math.abs(x.now - x.before) ? y : x)), dg = pct(s.gross, b.gross), dn = pct(s.orders, b.orders), da = pct(s.gross / s.orders, b.gross / b.orders);
    const was = new Map(products(a, 7, 7).map((p) => [p.productId, p])), moved = products(a, 7).map((p) => ({ name: p.name, d: p.amount - (was.get(p.productId)?.amount ?? 0) })).sort((x, y) => Math.abs(y.d) - Math.abs(x.d)).slice(0, 3);
    return { text: en ? `Sales of the last 7 full days are ${p1(dg)} ${dg >= 0 ? "up" : "down"}. Orders moved ${dn >= 0 ? "+" : "−"}${p1(dn)} and the average order ${da >= 0 ? "+" : "−"}${p1(da)}, so it is mostly ${Math.abs(dn) > Math.abs(da) ? "the number of orders" : "how much each guest spent"}. ${big.day} made the biggest difference, ${T(Math.abs(big.now - big.before))}. The records show what changed, not why guests came or stayed away.`
      : `Mauzo ya siku 7 kamili ${dg >= 0 ? "yamepanda" : "yameshuka"} kwa ${p1(dg)}. Idadi ya oda ${dn >= 0 ? "+" : "−"}${p1(dn)}, wastani wa oda ${da >= 0 ? "+" : "−"}${p1(da)}, hivyo ni zaidi ${Math.abs(dn) > Math.abs(da) ? "idadi ya oda" : "kiasi alichotumia kila mgeni"}. ${big.day} ilileta tofauti kubwa, ${T(Math.abs(big.now - big.before))}. Rekodi zinaonyesha kilichobadilika, si sababu za wageni.`,
      pairs: pairs.map(({ label, now, before }) => ({ label, now, before })), table: moved.length ? { head: [en ? "Moved most" : "Zilizobadilika zaidi", "TZS"], rows: moved.map((m) => [m.name, `${m.d >= 0 ? "+" : "−"}${n0(Math.abs(m.d))}`]) } : undefined, source: en ? "14 days of paid orders" : "Oda zilizolipwa za siku 14", go: { href: "/reports", label: en ? "Open Reports" : "Fungua Ripoti" } };
  } },
  best: { name: "Best sellers", what: "what brought in the most in 28 days, with quantities", make: (a) => dishes(a, false) },
  worst: { name: "Slow sellers", what: "what brought in the least in 28 days, including items on sale that nobody bought", make: (a) => dishes(a, true) },
  staff: { name: "Sales by staff", what: "sales by member of staff in the last 7 full days", make: (a) => { const en = a.lang === "en", l = ended(a, 7).byStaff; return l.length ? { text: en ? `${l[0].name} served the most in the last 7 full days: ${T(l[0].gross)}. Sales also depend on shifts and tables, so read this together with the schedule.` : `${l[0].name} amehudumia zaidi siku 7 kamili: ${T(l[0].gross)}. Mauzo hutegemea pia zamu na meza.`, bars: l.slice(0, 8).map((x) => ({ label: x.name, value: x.gross, text: T(x.gross) })), source: en ? "Paid orders by who opened them" : "Oda zilizolipwa kwa aliyezifungua", go: { href: "/reports", label: en ? "Open Reports" : "Fungua Ripoti" } } : { text: en ? "No paid orders in the last 7 full days." : "Hakuna oda zilizolipwa siku 7 zilizopita." }; } },
  hours: { name: "Busy hours", what: "orders by hour of the day over 28 days", make: (a) => {
    const en = a.lang === "en", end = eatDayStart(a.now), h = new Map<number, number>();
    for (const o of all<{ t: number }>("SELECT createdAt t FROM orders WHERE businessId = ? AND status = 'paid' AND createdAt >= ? AND createdAt < ?", a.biz.id, end - 28 * DAY, end)) { const k = new Date(o.t + 3 * 3600_000).getUTCHours(); h.set(k, (h.get(k) ?? 0) + 1); }
    const l = [...h].sort((x, y) => x[0] - y[0]), T0 = sum(l.map((x) => x[1])); if (!T0) return { text: en ? "No orders in the last 28 days." : "Hakuna oda siku 28 zilizopita." };
    const top = l.reduce((x, y) => (y[1] > x[1] ? y : x)), hh = (k: number) => `${String(k).padStart(2, "0")}:00`;
    return { text: en ? `The busiest hour is ${hh(top[0])} to ${hh((top[0] + 1) % 24)}: ${Math.round(top[1] / T0 * 100)}% of the day's orders, about ${(top[1] / 28).toFixed(1)} a day.` : `Saa yenye kazi zaidi ni ${hh(top[0])} hadi ${hh((top[0] + 1) % 24)}: ${Math.round(top[1] / T0 * 100)}% ya oda za siku, takriban ${(top[1] / 28).toFixed(1)} kwa siku.`, bars: l.map(([k, v]) => ({ label: hh(k), value: v, text: `${(v / 28).toFixed(1)}` })), source: en ? "Orders a day, average of 28 days" : "Oda kwa siku, wastani wa siku 28", go: a.staff.role === "accountant" ? undefined : { href: "/schedule", label: en ? "Plan shifts" : "Panga zamu" } };
  } },
  forecast: { name: "Forecast", what: "expected sales for today and the next 6 days, with how far off the method has been", make: (a) => {
    const en = a.lang === "en", f = forecast(a.biz, a.now); if (!f) return { text: en ? "A forecast needs at least three weeks of sales." : "Makadirio yanahitaji angalau wiki tatu za mauzo." };
    const t = sum(f.next.map((x) => x.expected)), top = f.next.reduce((x, y) => (y.expected > x.expected ? y : x));
    return { text: en ? `I expect about ${T(t)} over 7 days, today included. ${wd(top.date, "en")} should be the busiest. Over the last ${f.tests} days this method was off by ${p1(f.err * 100)} a day on average. It does not know about weather, holidays or bookings.` : `Nategemea takriban ${T(t)} kwa siku 7, pamoja na leo. ${wd(top.date, "sw")} inatarajiwa kuwa na kazi zaidi. Kwa siku ${f.tests} zilizopita njia hii ilikosea ${p1(f.err * 100)} kwa siku kwa wastani. Haijui hali ya hewa, sikukuu wala booking.`, table: { head: [en ? "Day" : "Siku", en ? "Expected" : "Makadirio", en ? "Likely range" : "Wigo"], rows: f.next.map((x) => [wd(x.date, a.lang), n0(x.expected), `${n0(x.low)}–${n0(x.high)}`]) }, source: en ? "Same weekday of up to 8 weeks, newest first" : "Siku hiyo hiyo kwa hadi wiki 8" };
  } },
  stock: { name: "Stock running out", what: "stock items by days left at the pace of the last 28 days", make: (a) => {
    const en = a.lang === "en", l = need(a); if (!l) return noBooks(a); if (!l.length) return { text: en ? "No stock items yet." : "Hakuna bidhaa bado.", go: { href: "/stock", label: en ? "Open Stock" : "Fungua Bidhaa" } };
    const s = l.filter((i) => i.low || (i.days !== null && i.days <= 7)).sort((x, y) => (x.days ?? (x.low ? 0 : 99)) - (y.days ?? (y.low ? 0 : 99)));
    return { text: s.length ? en ? `${s.length} ${s.length === 1 ? "item runs" : "items run"} low within a week. First: ${s[0].name}, ${n0(s[0].on)} ${s[0].unit} left.` : `Bidhaa ${s.length} zitapungua ndani ya wiki. Ya kwanza: ${s[0].name}, zimebaki ${n0(s[0].on)} ${s[0].unit}.` : en ? "Nothing runs out within a week at this pace." : "Hakuna kitakachoisha ndani ya wiki kwa mwendo huu.", table: { head: [en ? "Item" : "Bidhaa", en ? "Left" : "Zilizobaki", en ? "Days" : "Siku"], rows: (s.length ? s : l).slice(0, 12).map((i) => [i.name, `${n0(i.on)} ${i.unit}`, i.days === null ? "–" : n0(i.days)]) }, source: en ? "Stock on hand and 28 days of sales. Items not linked to a dish show no days." : "Bidhaa zilizopo na mauzo ya siku 28", go: { href: "/stock", label: en ? "Open Stock" : "Fungua Bidhaa" } };
  } },
  buy: { name: "What to buy", what: "quantities to buy for the next 7 days plus the reorder level, at the last cost", make: (a) => {
    const en = a.lang === "en", l = need(a)?.filter((i) => i.buy > 0).sort((x, y) => (x.days ?? 99) - (y.days ?? 99)); if (!l) return noBooks(a);
    const cost = sum(l.map((i) => i.buy * i.cost));
    return l.length ? { text: en ? `For the next 7 days, buy ${l.length} ${l.length === 1 ? "item" : "items"}${cost ? ` for about ${T(cost)}` : ""}. Start with ${l[0].name}: ${n0(l[0].buy)} ${l[0].unit}.` : `Kwa siku 7 zijazo, nunua bidhaa ${l.length}${cost ? ` kwa takriban ${T(cost)}` : ""}. Anza na ${l[0].name}: ${n0(l[0].buy)} ${l[0].unit}.`, table: { head: [en ? "Item" : "Bidhaa", en ? "Buy" : "Nunua", "TZS"], rows: l.map((i) => [i.name, `${n0(i.buy)} ${i.unit}`, i.cost ? n0(i.buy * i.cost) : "–"]) }, source: en ? "7 days of use + reorder level − stock on hand" : "Matumizi ya siku 7 + kiwango cha kuagiza − zilizopo", go: { href: "/suppliers", label: en ? "Open Suppliers" : "Fungua Wasambazaji" } } : { text: en ? "You have enough for the next 7 days." : "Una bidhaa za kutosha kwa siku 7 zijazo.", go: { href: "/stock", label: en ? "Open Stock" : "Fungua Bidhaa" } };
  } },
  checks: { name: "Checks", what: "voided orders and discounts of the last 7 full days by member of staff, against the 28 days before", make: (a) => {
    const en = a.lang === "en", end = eatDayStart(a.now), q = (from: number, to: number) => all<{ name: string; voids: number; lost: number; off: number; cut: number; n: number }>(
      `SELECT s.name, SUM(o.status = 'void') voids, SUM(CASE WHEN o.status = 'void' THEN o.total ELSE 0 END) lost, SUM(o.status = 'paid' AND o.discount > 0) off, SUM(CASE WHEN o.status = 'paid' THEN o.discount ELSE 0 END) cut, COUNT(*) n
       FROM orders o JOIN staff s ON s.id = o.staffId WHERE o.businessId = ? AND o.closedAt >= ? AND o.closedAt < ? AND o.status IN ('paid','void') GROUP BY o.staffId`, a.biz.id, from, to);
    const w = q(end - 7 * DAY, end), b = new Map(q(end - 35 * DAY, end - 7 * DAY).map((x) => [x.name, x])), flag = w.filter((x) => x.voids >= 3 && x.voids / x.n > 2 * ((b.get(x.name)?.voids ?? 0) / Math.max(1, b.get(x.name)?.n ?? 1)) + 0.01).sort((x, y) => y.lost - x.lost), l = w.filter((x) => x.voids || x.off).sort((x, y) => y.lost + y.cut - x.lost - x.cut);
    return { text: flag.length ? en ? `${flag.map((x) => x.name).join(" and ")} had more voided orders than usual: ${flag[0].voids} in 7 days, worth ${T(flag[0].lost)}. This is a reason to look at the orders and ask, not proof that anyone did wrong.` : `${flag.map((x) => x.name).join(" na ")}: oda zilizofutwa ni nyingi kuliko kawaida, ${flag[0].voids} kwa siku 7, zenye thamani ya ${T(flag[0].lost)}. Hii ni sababu ya kuangalia na kuuliza, si ushahidi wa kosa.` : en ? "Voids and discounts are within their usual range." : "Ufutaji na punguzo viko katika hali ya kawaida.", table: l.length ? { head: [en ? "Staff" : "Mfanyakazi", en ? "Voided" : "Zilizofutwa", en ? "Discounts" : "Punguzo"], rows: l.map((x) => [x.name, `${x.voids} · ${n0(x.lost)}`, `${x.off} · ${n0(x.cut)}`]) } : undefined, source: en ? "7 full days against the 28 before. Number and TZS." : "Siku 7 dhidi ya 28 zilizotangulia", go: { href: "/orders", label: en ? "Open Orders" : "Fungua Oda" } };
  } },
  costs: { name: "Costs", what: "costs in the books this month against last month", make: (a) => {
    const en = a.lang === "en"; if (!booksRow(a.biz.id).booksFrom) return noBooks(a);
    const day = today(a.now), cur = monthOf(day), prev = monthOf(addDays(`${cur}-01`, -1)), by = (m: string) => new Map(all<{ name: string; s: number }>("SELECT c.name, SUM(l.amount) s FROM entry_lines l JOIN entries e ON e.id = l.entryId JOIN accounts c ON c.businessId = l.businessId AND c.code = l.code WHERE l.businessId = ? AND c.type = 'EXPENSE' AND e.date LIKE ? GROUP BY c.code", a.biz.id, `${m}-%`).map((x) => [x.name, x.s])), c = by(cur), p = by(prev), l = [...new Set([...c.keys(), ...p.keys()])].map((k) => [k, c.get(k) ?? 0, p.get(k) ?? 0] as const).filter((x) => x[1] || x[2]).sort((x, y) => y[1] - x[1] || y[2] - x[2]);
    return l.length ? { text: en ? `Costs in the books so far this month are ${T(sum(l.map((x) => x[1])))}, and ${T(sum(l.map((x) => x[2])))} for all of last month. This month is not over, and only what was recorded is here.` : `Gharama zilizorekodiwa mwezi huu ni ${T(sum(l.map((x) => x[1])))}, na ${T(sum(l.map((x) => x[2])))} mwezi wote uliopita.`, table: { head: [en ? "Cost" : "Gharama", en ? "This month" : "Mwezi huu", en ? "Last month" : "Uliopita"], rows: l.slice(0, 12).map((x) => [x[0], n0(x[1]), n0(x[2])]) }, source: en ? "The books" : "Vitabu", go: { href: "/statements", label: en ? "Open Statements" : "Fungua Taarifa" } } : { text: en ? "No costs are recorded this month or last month." : "Hakuna gharama zilizorekodiwa mwezi huu wala uliopita.", go: { href: "/money", label: en ? "Record a cost" : "Rekodi gharama" } };
  } },
  guests: { name: "Guest problems", what: "problems guests reported in 30 days: how many, how fast they were answered, which dishes", make: (a) => { const en = a.lang === "en", r = deskReport(a.biz, a.now); return r.total ? { text: en ? `${r.total} ${r.total === 1 ? "problem" : "problems"} in 30 days, ${r.open} still open.${r.solve !== undefined ? ` Solving one usually takes ${r.solve} minutes.` : ""}` : `Matatizo ${r.total} kwa siku 30, ${r.open} bado wazi.`, table: r.dishes.length ? { head: [en ? "Dish" : "Chakula", en ? "Times" : "Mara"], rows: r.dishes.map((d) => [d.name, String(d.count)]) } : undefined, source: en ? "Service Desk" : "Service Desk", go: { href: "/live", label: en ? "Open Live" : "Fungua Live" } } : { text: en ? "No guest has reported a problem in the last 30 days." : "Hakuna mgeni aliyeripoti tatizo siku 30 zilizopita." }; } },
  report: { name: "Weekly report", what: "the main figures of the last 7 full days in one list", make: (a) => {
    const en = a.lang === "en", s = ended(a, 7), b = ended(a, 7, 7), f = forecast(a.biz, a.now), at = homeView(a.biz, a.staff, a.now).attention, d = pct(s.gross, b.gross);
    return { text: en ? `Your week, ${addDays(today(a.now), -7)} to ${addDays(today(a.now), -1)}.` : `Wiki yako, ${addDays(today(a.now), -7)} hadi ${addDays(today(a.now), -1)}.`, table: { head: [en ? "Weekly report" : "Ripoti ya wiki", ""], rows: [[en ? "Taken, VAT included" : "Mapato, pamoja na VAT", T(s.gross)], [en ? "Against the week before" : "Dhidi ya wiki iliyotangulia", b.gross ? `${d >= 0 ? "+" : "−"}${p1(d)}` : "–"], [en ? "Paid orders" : "Oda zilizolipwa", n0(s.orders)], [en ? "Discounts" : "Punguzo", T(s.discounts)], [en ? "Best sellers" : "Zinazouzwa zaidi", s.topProducts.slice(0, 3).map((p) => p.name as string).join(", ") || "–"], [en ? "Next 7 days, expected" : "Siku 7 zijazo, makadirio", f ? T(sum(f.next.map((x) => x.expected))) : "–"], [en ? "Needs you" : "Yanakuhitaji", at.map((x) => x.title).join("; ") || "–"]] }, source: en ? "7 full days of paid orders" : "Oda zilizolipwa za siku 7 kamili", go: { href: "/reports", label: en ? "Open Reports" : "Fungua Ripoti" } };
  } },
};
function dishes(a: Ask, slow: boolean): Answer {
  const en = a.lang === "en", sold = products(a, 28); if (!sold.length) return { text: en ? "Nothing was sold in the last 28 days." : "Hakuna kilichouzwa siku 28 zilizopita." };
  const seen = new Set(sold.map((p) => p.productId)), none = all<{ id: string; name: string }>("SELECT id, name FROM products WHERE businessId = ? AND active = 1 AND available = 1", a.biz.id).filter((p) => !seen.has(p.id)).map((p) => ({ name: p.name, qty: 0, amount: 0 })), l = slow ? [...none, ...[...sold].reverse()] : sold, x = l[0];
  return { text: slow ? en ? `${x.name} brought in the least in 28 days: ${T(x.amount)} from ${n0(x.qty)} sold.` : `${x.name} imeingiza kidogo zaidi kwa siku 28: ${T(x.amount)} kutoka ${n0(x.qty)}.` : en ? `${x.name} brings in the most: ${T(x.amount)} in 28 days from ${n0(x.qty)} sold.` : `${x.name} inaingiza zaidi: ${T(x.amount)} kwa siku 28 kutoka ${n0(x.qty)}.`,
    table: { head: [en ? "Item" : "Bidhaa", en ? "Sold" : "Zimeuzwa", "TZS"], rows: l.slice(0, 8).map((p) => [p.name, n0(p.qty), n0(p.amount)]) }, source: en ? "28 full days of paid orders. DELVE does not know what each dish costs to make, so this is sales, not profit." : "Oda zilizolipwa za siku 28. DELVE haijui gharama ya kila chakula, hivyo haya ni mauzo, si faida.", go: { href: "/reports", label: en ? "Open Reports" : "Fungua Ripoti" } };
}
/** Which of our own answers a question is about. The first that fits. */
const MATCH: [string, RegExp][] = [
  ["now", /needs? me|need my attention|to ?do (now|today)|kinanihitaji|yananihitaji|nifanye nini leo/], ["checks", /unusual|discount|refund|void|cancel|fraud|theft|suspicious|punguzo|marejesho|futa|wizi/], ["buy", /(how much|what).*(buy|purchase|order|stock)|reorder|purchase|ninunue|kununua|manunuzi/],
  ["stock", /run(ning)? out|low stock|in stock|ingredient|kuisha|itaisha|zitaisha|viungo/], ["forecast", /forecast|expect|predict|next (7|week|days)|tomorrow|makadirio|tarajia|kesho|wiki ijayo/], ["hours", /busy|busiest|peak|what (time|hour)|how many (waiters|staff)|saa (gani|ngapi)|wahudumu wangapi/],
  ["guests", /complain|guest problem|unhappy|malalamiko|tatizo la mgeni/], ["staff", /employee|staff|waiter|who sells|mfanyakazi|wafanyakazi|nani (anauza|ameuza)|mhudumu/], ["why", /why|declin|drop|fell|chang|kwa nini|zimeshuka|yameshuka|yamebadilika/], ["report", /weekly report|report|ripoti/],
  ["worst", /poor|worst|least|slow|weak|not selling|vibaya|haiuzi|haziuzi/], ["best", /best.?sell|sell(s|ing)? (the )?best|popular|top (dish|item|product|seller)|sells? (the )?most|most sold|profitable|faida zaidi|vinavyouzwa|inauzwa|kinauzwa/], ["costs", /expense|cost|spend|spent|gharama|matumizi/],
  ["month", /month|30 days|mwezi|siku 30/], ["week", /this week|last week|7 days|wiki/], ["yesterday", /yesterday|jana/], ["today", /today|so far|right now|leo|sasa hivi|\bsales\b|taking|revenue|mauzo|mapato/],
];
export const topicOf = (q: string) => { const l = q.toLowerCase(); return MATCH.find(([, re]) => re.test(l))?.[0]; };
