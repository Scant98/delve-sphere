import type { Metadata } from "next";
import { connection } from "next/server";
import { GetApp } from "@/components/get-app";
import { PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Get the app" };

export default async function Page() {
  await connection();
  return <div className="max-w-2xl"><PageHeader title="Get the app" sub="DELVE POS for waiters, the counter and the kitchen" /><GetApp share /></div>;
}
