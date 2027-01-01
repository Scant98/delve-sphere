import type { Metadata } from "next";
import { connection } from "next/server";
import { GetApp } from "@/components/get-app";

export const metadata: Metadata = { title: "Get the app", description: "DELVE POS for Android, iPhone, iPad and computers" };

export default async function Page() {
  await connection();   // the app file belongs to the running release, not to the build
  return (
    <main className="mx-auto max-w-xl px-4 pt-8 pb-12">
      <span role="img" aria-label="DELVE" className="brand-logo h-6" />
      <h1 className="mt-8 mb-5 text-[1.75rem] leading-tight font-medium tracking-tight">Get DELVE POS</h1>
      <GetApp />
    </main>
  );
}
