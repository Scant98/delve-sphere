import type { Metadata } from "next";
import { ResetForm } from "@/components/shop/account";

export const metadata: Metadata = { title: "New password", robots: { index: false }, referrer: "no-referrer" };
export default async function ResetPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  return <div className="s-wrap s-page"><h1 className="s-title">Set a new password</h1><ResetForm token={String((await searchParams).token ?? "")} /></div>;
}
