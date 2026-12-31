import type { Metadata } from "next";
import Image from "next/image";
import { connection } from "next/server";
import { Glass } from "@/components/glass";
import { GetApp } from "@/components/get-app";

export const metadata: Metadata = { title: "Get the app", description: "DELVE POS for Android, iPhone, iPad and computers" };

export default async function Page() {
  await connection();   // the app file belongs to the running release, not to the build
  return (
    <main className="mx-auto max-w-xl space-y-5 p-5 pb-12">
      <Image src="/delve-wordmark.png" alt="DELVE" width={887} height={539} priority className="brand-wordmark mx-auto h-24 w-auto" />
      <h1 className="text-center text-2xl font-semibold">Get DELVE POS</h1>
      <GetApp />
      <Glass />
    </main>
  );
}
