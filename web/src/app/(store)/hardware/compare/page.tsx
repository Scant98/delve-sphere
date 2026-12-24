import type { Metadata } from "next";
import Link from "next/link";
import { Price, ProductPicture } from "@/components/shop/cards";
import { categoryName, specsOf, summaryOf } from "@/lib/store";
import { productsByIds } from "@/server/store/catalog";

export const metadata: Metadata = { title: "Compare", robots: { index: false } };
export default async function ComparePage({ searchParams }: { searchParams: Promise<{ ids?: string | string[] }> }) {
  const raw = (await searchParams).ids, items = productsByIds([...new Set(String(raw ?? "").split(","))].slice(0, 3));
  if (items.length < 2) return <div className="s-wrap s-page"><h1 className="s-title">Compare</h1><p className="s-empty">Tick two or three products in a department to compare them. <Link className="s-link" href="/hardware">See all departments</Link></p></div>;
  const specs = items.map((p) => new Map([["Department", categoryName(p.category)], ["Summary", summaryOf(p.description)], ...(p.power ? [["PoE budget", p.power] as const] : []), ...specsOf(p).rows]));
  const keys = [...new Set(specs.flatMap((m) => [...m.keys()]))];
  return (
    <div className="s-wrap s-page">
      <h1 className="s-title">Compare</h1>
      <div className="s-scroll"><table className="s-table s-compare-table">
        <thead><tr><td />{items.map((p) => <th key={p.id} scope="col"><span className="s-compare-photo"><ProductPicture picture={p.pictures[0]} alt="" /></span><Link href={`/hardware/p/${p.id}`}>{p.model}</Link><Price product={p} /></th>)}</tr></thead>
        <tbody>{keys.map((k) => <tr key={k}><th scope="row">{k}</th>{specs.map((m, i) => <td key={i}>{m.get(k) ?? "Not stated"}</td>)}</tr>)}</tbody>
      </table></div>
    </div>
  );
}
