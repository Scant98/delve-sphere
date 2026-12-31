// The café's local relay (relay/README.md): how tills reach each other while the internet is down.
// A device passes on the commands it could not send yet. The others lay them over what they know, until the server has them. Nobody sends another device's work to the server
// unless a cashier or manager asks for it, and every command keeps its id, so the server records each one once.
import type { Order, RelayPass, Role } from "../types.ts";
import { applyOp, type Op } from "./ops.ts";

/** Another device's command that the server is not known to have. `done` = the server's time when it accepted it. */
export interface Peer { n: number; id: string; name: string; role: Role; op: Op; at: number; done?: number; ack?: boolean }
export interface Mark { k: "done" | "gone" | "ack"; id: string; when?: number }
interface Kept { device: string; epoch: string; seq: number; peers: Peer[]; marks: Mark[] }
type Row = { n: number; at: number; device: string } & ({ k: "op"; id: string; name: string; role: Role; op: Op } | Mark);
export type LocalState = "off" | "connecting" | "live" | "down";

interface Host {
  fetch: typeof fetch;
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem">;
  newId: () => string;
  /** This device's commands to pass on now. */
  out: () => { id: string; op: Op }[];
  /** The relay's news about this device's own commands. True when the id is one of them. */
  own: (row: Row) => boolean;
  /** A new relay knows nothing yet. */
  fresh: () => void;
  changed: () => void;
}
const KEY = "delve_pos_local", OLD = 48 * 3600_000;

export class LocalLink {
  state: LocalState = "off";
  private h: Host; private k: Kept; private pass: RelayPass | null = null;
  private life = 0; private pause = 500; private idle: AbortController | null = null; private nap: (() => void) | null = null; private board = false;

  constructor(h: Host) {
    this.h = h;
    let was: Partial<Kept> = {};
    try { was = JSON.parse(h.storage.getItem(KEY) ?? "{}"); } catch { /* start afresh */ }
    this.k = { device: was.device ?? h.newId(), epoch: was.epoch ?? "", seq: was.seq ?? 0, peers: was.peers ?? [], marks: was.marks ?? [] };
  }
  private save() { try { this.h.storage.setItem(KEY, JSON.stringify(this.k)); return true; } catch { return false; } }
  peers = () => this.k.peers;

  use(pass: RelayPass | undefined) {
    if (!pass) return this.stop();
    const same = this.pass && this.state !== "off" && this.pass.url === pass.url && this.pass.v === pass.v;
    this.pass = pass;
    if (same) return;
    this.life++; this.state = "connecting"; this.idle?.abort(); this.nap?.();
    void this.loop(this.life);
  }
  stop() { this.life++; this.pass = null; this.state = "off"; this.idle?.abort(); this.nap?.(); }
  /** Someone else, or another business: what this device heard is no longer theirs. */
  forget() { this.stop(); this.k = { ...this.k, epoch: "", seq: 0, peers: [] }; this.save(); }   // what is still to be told is told
  /** There is something to pass on, or the network may be back. */
  kick() { this.idle?.abort(); this.nap?.(); }
  tell(marks: Mark[]) { if (!marks.length) return; this.k.marks.push(...marks); this.save(); this.kick(); }
  /** A kitchen screen is open here, so what arrives has really been received by the kitchen. */
  kitchen(on: boolean) { this.board = on; if (on && this.receive()) this.kick(); }
  private receive() {
    const news = this.board ? this.k.peers.filter((p) => !p.ack && !p.done) : [];
    if (!news.length || !this.save()) return false;   // not kept = not received
    news.forEach((p) => { p.ack = true; });
    this.k.marks.push(...news.map((p) => ({ k: "ack" as const, id: p.id }))); this.save();
    return true;
  }
  take(ids: string[]) { this.k.peers = this.k.peers.filter((p) => !ids.includes(p.id)); this.save(); }

  /** Lets go of what the server's own version already contains. `mine` = the first place of this device's own waiting work per order; `known` = the server's clock up to which this device has heard everything. */
  clean(orders: Order[], mine: Map<string, number>, known: number, rate: number, now: number) {
    const behind = new Set<string>(), before = this.k.peers.length;
    this.k.peers = this.k.peers.filter((p) => {
      const o = orders.find((x) => x.id === p.op.orderId);
      if (now - p.at > OLD || (p.done && (known > p.done || (o && o.updatedAt >= p.done)))) return false;
      // Laid over the server's version it changes nothing, and nothing before it is still missing: it has arrived.
      if (!p.done && o && !behind.has(o.id) && p.n < (mine.get(o.id) ?? Infinity) && !(p.op.t === "status" && !o.items.some((i) => i.id === (p.op as { itemId: string }).itemId))) {
        let there = false;
        try { there = JSON.stringify(applyOp(o, p.op, rate)) === JSON.stringify(applyOp(o, { t: "add", orderId: o.id, items: [] }, rate)); } catch { /* keep it */ }
        if (there) return false;
      }
      behind.add(p.op.orderId);
      return true;
    });
    if (before !== this.k.peers.length) this.save();
    return before !== this.k.peers.length;
  }

  private async loop(life: number) {
    while (life === this.life && this.pass) {
      const ops = this.h.out().slice(0, 50).map(({ id, op }) => ({ id, op })), marks = this.k.marks.slice(0, 200), cut = new AbortController(), quiet = !ops.length && !marks.length && this.state === "live";
      let late = false;
      const timer = setTimeout(() => { late = true; cut.abort(); }, quiet ? 40_000 : 8000);
      if (quiet) this.idle = cut;   // only a request that carries nothing may be cut short
      try {
        const r = await this.h.fetch(`${this.pass.url}/sync`, { method: "POST", signal: cut.signal, credentials: "omit", cache: "no-store", headers: { "content-type": "application/json", authorization: `Bearer ${this.pass.token}` },
          body: JSON.stringify({ device: this.k.device, epoch: this.k.epoch, since: this.k.seq, ops, marks, wait: quiet }) });
        if (life !== this.life) return;
        if (r.status !== 200) throw new Error(String(r.status));
        const a = await r.json() as { epoch: string; seq: number; rows: Row[] };
        if (life !== this.life) return;
        this.k.marks = this.k.marks.filter((m) => !marks.includes(m));
        const news = this.state !== "live" || a.rows.length > 0;
        this.state = "live"; this.pause = 500;
        if (a.epoch !== this.k.epoch) { this.k.epoch = a.epoch; this.h.fresh(); }
        for (const x of a.rows) this.hear(x);
        this.k.seq = a.seq;
        this.receive(); this.save();
        if (news) this.h.changed();
      } catch {
        if (life !== this.life) return;
        if (quiet && cut.signal.aborted && !late) continue;   // we have something to say
        if (this.state !== "down") { this.state = "down"; this.h.changed(); }
        await new Promise<void>((ok) => { const t = setTimeout(ok, this.pause); this.nap = () => { clearTimeout(t); ok(); }; });
        this.nap = null; this.pause = Math.min(10_000, this.pause * 2);
      } finally { clearTimeout(timer); if (this.idle === cut) this.idle = null; }
    }
  }
  private hear(x: Row) {
    if (this.h.own(x)) return;
    const l = this.k.peers, at = l.findIndex((p) => p.id === x.id);
    if (x.k === "op") {
      if (x.device === this.k.device) return;   // ours, and the server already has it
      const p: Peer = { ...l[at], n: x.n, id: x.id, name: x.name, role: x.role, op: x.op, at: x.at };
      if (at < 0) l.push(p); else l[at] = p;
      l.sort((a, b) => a.n - b.n);
    } else if (at >= 0 && x.k === "gone") l.splice(at, 1);
    else if (at >= 0 && x.k === "done") l[at].done = x.when ?? 1;
  }
}
