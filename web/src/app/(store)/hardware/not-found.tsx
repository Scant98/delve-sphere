import Link from "next/link";
export default function NotFound() { return <div className="s-wrap s-page"><h1 className="s-title">We could not find that</h1><p className="s-empty">The product or order is not here. <Link className="s-link" href="/hardware">Back to the store</Link></p></div>; }
